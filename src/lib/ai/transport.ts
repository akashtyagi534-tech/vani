import { isNativeAndroid, VaniHttp, type NativeHttpEvent, type VaniHttpPlugin } from '../native';

export class HttpError extends Error {
  kind: 'http' | 'network' | 'timeout' | 'aborted';
  status?: number;
  body?: string;
  retryAfterMs: number | null;

  constructor(
    kind: HttpError['kind'],
    message: string,
    extra: { status?: number; body?: string; retryAfterMs?: number | null } = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.kind = kind;
    this.status = extra.status;
    this.body = extra.body;
    this.retryAfterMs = extra.retryAfterMs ?? null;
  }
}

export type HttpRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

export type HttpResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

export type StreamHandlers = {
  onStatus?: (status: number, headers: Record<string, string>) => void;
  onLine: (line: string) => void;
};

export interface HttpTransport {
  kind: 'native' | 'web';
  request(req: HttpRequest, signal?: AbortSignal): Promise<HttpResponse>;
  stream(req: HttpRequest, handlers: StreamHandlers, signal?: AbortSignal): Promise<{ status: number }>;
}

export function headerValue(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const want = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === want) return headers[key];
  }
  return undefined;
}

/** Parse a Retry-After header (seconds or HTTP date) into a capped millisecond delay. */
export function parseRetryAfter(value: string | undefined, now = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Math.min(120_000, Math.max(0, Number(trimmed) * 1000));
  const date = Date.parse(trimmed);
  if (!Number.isNaN(date)) return Math.max(0, Math.min(120_000, date - now));
  return null;
}

function headersToObject(headers: Headers | undefined | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (typeof headers.forEach === 'function') {
    headers.forEach((value, key) => {
      out[key.toLowerCase()] = value;
    });
    return out;
  }
  const raw = headers as unknown as Record<string, string>;
  for (const key of Object.keys(raw)) out[key.toLowerCase()] = raw[key];
  return out;
}

function decodeBytes(bytes: Uint8Array, decoder: TextDecoder | null): string {
  if (decoder) return decoder.decode(bytes, { stream: true });
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function decodeChunk(value: unknown, decoder: TextDecoder | null): string {
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) return decodeBytes(value, decoder);
  if (value instanceof ArrayBuffer) return decodeBytes(new Uint8Array(value), decoder);
  if (ArrayBuffer.isView(value)) return decodeBytes(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), decoder);
  return '';
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string | number };
  return e.name === 'AbortError' || e.code === 'ABORT_ERR' || e.code === 20;
}

function mapFetchError(err: unknown, abortedByCaller: boolean, timedOut: boolean): HttpError {
  if (timedOut) return new HttpError('timeout', 'Request timed out');
  if (abortedByCaller || isAbortError(err)) return new HttpError('aborted', 'Aborted');
  const msg = err instanceof Error ? err.message : 'Network request failed';
  return new HttpError('network', msg);
}

function linkAbort(signal: AbortSignal | undefined, ctrl: AbortController): () => void {
  if (!signal) return () => {};
  if (signal.aborted) {
    ctrl.abort();
    return () => {};
  }
  const onAbort = () => ctrl.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  return () => signal.removeEventListener('abort', onAbort);
}

function defaultTimeout(req: HttpRequest, fallback = 30_000): number {
  return req.timeoutMs && req.timeoutMs > 0 ? req.timeoutMs : fallback;
}

/**
 * Browser / jsdom transport built on fetch(). Streaming works when the runtime exposes a
 * ReadableStream body; otherwise the full body is read and split into lines afterwards.
 */
export function createWebTransport(fetchImpl?: typeof fetch): HttpTransport {
  const doFetch: typeof fetch = (...args) => {
    const fn = fetchImpl ?? globalThis.fetch;
    if (typeof fn !== 'function') throw new TypeError('fetch is not available in this runtime');
    return fn(...args);
  };

  return {
    kind: 'web',

    async request(req, signal) {
      const ctrl = new AbortController();
      const unlink = linkAbort(signal, ctrl);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, defaultTimeout(req));
      try {
        if (signal?.aborted) throw new HttpError('aborted', 'Aborted');
        let res: Response;
        try {
          res = await doFetch(req.url, {
            method: req.method,
            headers: req.headers,
            body: req.body,
            signal: ctrl.signal,
            cache: 'no-store',
          });
        } catch (err) {
          throw mapFetchError(err, signal?.aborted ?? false, timedOut);
        }
        let body = '';
        try {
          body = await res.text();
        } catch (err) {
          throw mapFetchError(err, signal?.aborted ?? false, timedOut);
        }
        return { status: res.status, headers: headersToObject(res.headers), body };
      } finally {
        clearTimeout(timer);
        unlink();
      }
    },

    async stream(req, handlers, signal) {
      const ctrl = new AbortController();
      const unlink = linkAbort(signal, ctrl);
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, defaultTimeout(req));
      try {
        if (signal?.aborted) throw new HttpError('aborted', 'Aborted');
        let res: Response;
        try {
          res = await doFetch(req.url, {
            method: req.method,
            headers: req.headers,
            body: req.body,
            signal: ctrl.signal,
            cache: 'no-store',
          });
        } catch (err) {
          throw mapFetchError(err, signal?.aborted ?? false, timedOut);
        }
        const headers = headersToObject(res.headers);
        handlers.onStatus?.(res.status, headers);
        // The connect/response timeout only guards the wait for headers; long streams may run freely.
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (!res.ok) {
          let body = '';
          try {
            body = await res.text();
          } catch {
            /* body may be unreadable on errors */
          }
          throw new HttpError('http', `HTTP ${res.status}`, {
            status: res.status,
            body,
            retryAfterMs: parseRetryAfter(headerValue(headers, 'retry-after')),
          });
        }
        const bodyStream = res.body as ReadableStream<Uint8Array> | null | undefined;
        try {
          if (bodyStream && typeof (bodyStream as { getReader?: unknown }).getReader === 'function') {
            const reader = bodyStream.getReader();
            const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
            let buffer = '';
            try {
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decodeChunk(value, decoder);
                let idx = buffer.indexOf('\n');
                while (idx >= 0) {
                  let line = buffer.slice(0, idx);
                  if (line.endsWith('\r')) line = line.slice(0, -1);
                  buffer = buffer.slice(idx + 1);
                  handlers.onLine(line);
                  idx = buffer.indexOf('\n');
                }
              }
              if (decoder) buffer += decoder.decode();
            } finally {
              try {
                reader.releaseLock();
              } catch {
                /* already released */
              }
            }
            if (buffer.length) {
              let last = buffer;
              if (last.endsWith('\r')) last = last.slice(0, -1);
              handlers.onLine(last);
            }
          } else {
            const text = await res.text();
            for (const line of text.split(/\r?\n/)) handlers.onLine(line);
          }
        } catch (err) {
          if (err instanceof HttpError) throw err;
          throw mapFetchError(err, signal?.aborted ?? false, false);
        }
        return { status: res.status };
      } finally {
        if (timer) clearTimeout(timer);
        unlink();
      }
    },
  };
}

type NativeStreamEntry = {
  handlers: StreamHandlers;
  resolve: (value: { status: number }) => void;
  reject: (err: HttpError) => void;
  cleanup: () => void;
  settled: boolean;
  status: number;
  retryAfterMs: number | null;
};

function mapNativeError(err: unknown): HttpError {
  const e = (err ?? {}) as { code?: string; message?: string };
  if (e.code === 'timeout') return new HttpError('timeout', e.message || 'Request timed out');
  if (e.code === 'aborted') return new HttpError('aborted', 'Aborted');
  return new HttpError('network', e.message || 'Network request failed');
}

/**
 * Capacitor native transport backed by VaniHttpPlugin.java. Calls leave the WebView through
 * Android's HttpURLConnection, so there is no CORS and API keys never enter a browser fetch.
 */
export function createNativeTransport(plugin: VaniHttpPlugin): HttpTransport {
  const streams = new Map<string, NativeStreamEntry>();
  let seq = 0;
  let listenerReady: Promise<void> | null = null;

  const settle = (entry: NativeStreamEntry) => {
    if (entry.settled) return;
    entry.settled = true;
    entry.cleanup();
  };

  const handleEvent = (event: NativeHttpEvent) => {
    const entry = streams.get(event.id);
    if (!entry || entry.settled) return;
    if (event.type === 'start') {
      entry.status = event.status ?? 0;
      entry.retryAfterMs = parseRetryAfter(headerValue(event.headers, 'retry-after'));
      entry.handlers.onStatus?.(entry.status, event.headers ?? {});
      return;
    }
    if (event.type === 'line') {
      entry.handlers.onLine(event.line ?? '');
      return;
    }
    streams.delete(event.id);
    settle(entry);
    if (event.type === 'done') {
      const status = event.status ?? entry.status;
      if (status >= 400) {
        entry.reject(
          new HttpError('http', `HTTP ${status}`, {
            status,
            body: event.errorBody ?? '',
            retryAfterMs: entry.retryAfterMs,
          }),
        );
      } else {
        entry.resolve({ status });
      }
      return;
    }
    if (event.type === 'aborted') {
      entry.reject(new HttpError('aborted', 'Aborted'));
      return;
    }
    entry.reject(mapNativeError({ code: event.code, message: event.message }));
  };

  const ensureListener = (): Promise<void> => {
    if (!listenerReady) {
      listenerReady = plugin
        .addListener('httpEvent', handleEvent)
        .then(() => undefined)
        .catch((err) => {
          listenerReady = null;
          throw err;
        });
    }
    return listenerReady;
  };

  return {
    kind: 'native',

    async request(req, signal) {
      if (signal?.aborted) throw new HttpError('aborted', 'Aborted');
      try {
        const res = await plugin.request({
          url: req.url,
          method: req.method,
          headers: req.headers,
          body: req.body,
          timeoutMs: req.timeoutMs,
        });
        return { status: res.status, headers: res.headers ?? {}, body: res.body ?? '' };
      } catch (err) {
        throw mapNativeError(err);
      }
    },

    async stream(req, handlers, signal) {
      if (signal?.aborted) throw new HttpError('aborted', 'Aborted');
      try {
        await ensureListener();
      } catch (err) {
        throw mapNativeError(err);
      }
      const id = `vh-${Date.now().toString(36)}-${(seq += 1)}`;
      const promise = new Promise<{ status: number }>((resolve, reject) => {
        const onAbort = () => {
          const entry = streams.get(id);
          if (!entry) return;
          streams.delete(id);
          settle(entry);
          entry.reject(new HttpError('aborted', 'Aborted'));
          void plugin.abort({ id }).catch(() => undefined);
        };
        const entry: NativeStreamEntry = {
          handlers,
          resolve,
          reject,
          settled: false,
          status: 0,
          retryAfterMs: null,
          cleanup: () => signal?.removeEventListener('abort', onAbort),
        };
        streams.set(id, entry);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
      try {
        await plugin.stream({
          id,
          url: req.url,
          method: req.method,
          headers: req.headers,
          body: req.body,
          timeoutMs: req.timeoutMs,
        });
      } catch (err) {
        const entry = streams.get(id);
        if (entry) {
          streams.delete(id);
          settle(entry);
          entry.reject(mapNativeError(err));
        }
      }
      return promise;
    },
  };
}

const webTransport = createWebTransport();
const nativeTransport = createNativeTransport(VaniHttp);

let overrideTransport: HttpTransport | null = null;

/** Test hook: force a transport (or pass null to restore automatic selection). */
export function setTransportForTests(transport: HttpTransport | null): void {
  overrideTransport = transport;
}

export function getTransport(): HttpTransport {
  if (overrideTransport) return overrideTransport;
  return isNativeAndroid() ? nativeTransport : webTransport;
}
