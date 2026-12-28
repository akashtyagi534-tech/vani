import { PROVIDER_LABELS, type ProviderId } from './catalog';
import { AiError, missingKeyError, statusToAiError, toAiError } from './errors';
import {
  buildChatRequest,
  checkPayloadError,
  extractFullText,
  extractStreamDelta,
  type ChatTurn,
} from './providers';
import {
  getTransport,
  headerValue,
  HttpError,
  parseRetryAfter,
  type HttpRequest,
  type HttpTransport,
  type StreamHandlers,
} from './transport';

export type { ChatTurn };

export type StreamChatOptions = {
  provider: ProviderId;
  key: string;
  model: string;
  messages: ChatTurn[];
  system?: string;
  temperature?: number;
  signal?: AbortSignal;
  onDelta?: (delta: string) => void;
  transport?: HttpTransport;
  /** Pass false to skip SSE and use a plain one-shot request. */
  stream?: boolean;
};

function tryParseJson(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }
}

function mapTransportError(err: unknown, providerName: string, isWeb: boolean): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof HttpError) {
    if (err.kind === 'aborted') return new AiError('aborted', 'Reply rok diya.');
    if (err.kind === 'timeout') {
      return new AiError(
        'timeout',
        `${providerName} se jawab aane me bahut der lag rahi hai (timeout). Internet check karke dobara try karo.`,
      );
    }
    if (err.kind === 'http' && err.status && err.status >= 400) {
      return statusToAiError(err.status, err.body, err.retryAfterMs, providerName, isWeb);
    }
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offline) {
      return new AiError('offline', 'Internet offline lag raha hai. Wi-Fi ya mobile data on karke dobara try karo.');
    }
    if (isWeb) {
      return new AiError(
        'offline',
        `${providerName} tak pahunch nahi paya. Browser preview me provider CORS block kar sakta hai — Android app native bridge se seedha connect hota hai.`,
      );
    }
    return new AiError(
      'offline',
      `${providerName} tak pahunch nahi paya (network error). Internet check karke dobara try karo.`,
    );
  }
  return toAiError(err, providerName);
}

async function runOnce(
  transport: HttpTransport,
  req: HttpRequest,
  provider: ProviderId,
  providerName: string,
  isWeb: boolean,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');
  let res;
  try {
    res = await transport.request(req, signal);
  } catch (err) {
    throw mapTransportError(err, providerName, isWeb);
  }
  if (res.status >= 400) {
    throw statusToAiError(
      res.status,
      res.body,
      parseRetryAfter(headerValue(res.headers, 'retry-after')),
      providerName,
      isWeb,
    );
  }
  const json = tryParseJson(res.body);
  if (json === null) {
    throw new AiError('parse', `${providerName} se invalid jawab aaya (JSON parse nahi hua). Dobara try karo.`);
  }
  checkPayloadError(json, provider, providerName, isWeb);
  const text = extractFullText(provider, json);
  if (!text) {
    throw new AiError('empty', `${providerName} ne khali jawab bheja. Dobara try karo ya doosra model chuno.`);
  }
  return text;
}

/**
 * Send a chat request and stream the answer. Tries SSE first; if the endpoint ignores streaming
 * and returns a plain JSON completion it is handled transparently, and if the stream yields no
 * SSE data at all the request falls back to a clean non-streaming call.
 */
export async function streamChat(opts: StreamChatOptions): Promise<{ text: string }> {
  const key = opts.key.trim();
  const providerName = PROVIDER_LABELS[opts.provider];
  if (!key) throw missingKeyError(providerName);
  if (!opts.messages.some((m) => m.text.trim())) {
    throw new AiError('bad_request', 'Koi message nahi hai bhejne ke liye.');
  }
  if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');

  const transport = opts.transport ?? getTransport();
  const isWeb = transport.kind === 'web';
  const base = {
    provider: opts.provider,
    key,
    model: opts.model,
    messages: opts.messages,
    system: opts.system,
    temperature: opts.temperature,
  };

  if (opts.stream === false) {
    return { text: await runOnce(transport, buildChatRequest({ ...base, stream: false }), opts.provider, providerName, isWeb, opts.signal) };
  }

  const req = buildChatRequest({ ...base, stream: true });
  let text = '';
  let raw = '';
  let sawData = false;
  let streamedAny = false;
  let lineError: AiError | null = null;

  const handlers: StreamHandlers = {
    onLine: (line) => {
      if (lineError) return;
      raw += (raw ? '\n' : '') + line;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':')) return;
      if (!trimmed.startsWith('data:')) return;
      sawData = true;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let json: unknown;
      try {
        json = JSON.parse(payload) as unknown;
      } catch {
        return; // ignore keep-alive or partial non-JSON data lines
      }
      try {
        checkPayloadError(json, opts.provider, providerName, isWeb);
        const delta = extractStreamDelta(opts.provider, json);
        if (delta) {
          streamedAny = true;
          text += delta;
          if (!opts.signal?.aborted) opts.onDelta?.(delta);
        }
      } catch (err) {
        lineError = toAiError(err, providerName);
      }
    },
  };

  try {
    await transport.stream(req, handlers, opts.signal);
  } catch (err) {
    throw mapTransportError(err, providerName, isWeb);
  }
  if (lineError) throw lineError;
  if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');

  if (!streamedAny) {
    // The endpoint may have answered with a normal JSON completion instead of SSE.
    const parsed = tryParseJson(raw);
    if (parsed !== null) {
      checkPayloadError(parsed, opts.provider, providerName, isWeb);
      const full = extractFullText(opts.provider, parsed);
      if (full) {
        if (!opts.signal?.aborted) opts.onDelta?.(full);
        return { text: full };
      }
    }
    if (!sawData) {
      // Streaming unsupported or empty stream — clean non-streaming fallback.
      const body = await runOnce(transport, buildChatRequest({ ...base, stream: false }), opts.provider, providerName, isWeb, opts.signal);
      if (!opts.signal?.aborted) opts.onDelta?.(body);
      return { text: body };
    }
    throw new AiError('empty', `${providerName} ne khali jawab bheja. Dobara try karo ya doosra model chuno.`);
  }
  return { text };
}

/**
 * Real connectivity test for a provider key + model. Sends a tiny non-streaming request and
 * throws an AiError with a clear message for 401/429/network/timeout/missing-model failures.
 */
export async function testConnection(opts: {
  provider: ProviderId;
  key: string;
  model: string;
  transport?: HttpTransport;
}): Promise<{ model: string; ms: number }> {
  const providerName = PROVIDER_LABELS[opts.provider];
  const key = opts.key.trim();
  if (!key) throw missingKeyError(providerName);
  const transport = opts.transport ?? getTransport();
  const isWeb = transport.kind === 'web';
  const req = buildChatRequest({
    provider: opts.provider,
    key,
    model: opts.model,
    messages: [{ role: 'user', text: 'Reply with the single word: OK' }],
    temperature: 0,
    stream: false,
  });
  const started = Date.now();
  try {
    const res = await transport.request({ ...req, timeoutMs: 25_000 });
    if (res.status >= 400) {
      throw statusToAiError(
        res.status,
        res.body,
        parseRetryAfter(headerValue(res.headers, 'retry-after')),
        providerName,
        isWeb,
      );
    }
    const json = tryParseJson(res.body);
    if (json === null) throw new AiError('parse', `${providerName} se valid jawab nahi aaya.`);
    checkPayloadError(json, opts.provider, providerName, isWeb);
    const text = extractFullText(opts.provider, json);
    if (!text) throw new AiError('empty', `Connection ban gaya par ${providerName} ne khali jawab diya — model ID check karo.`);
    return { model: opts.model, ms: Date.now() - started };
  } catch (err) {
    throw mapTransportError(err, providerName, isWeb);
  }
}
