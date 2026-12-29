import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MODEL_CATALOG, PROVIDER_IDS, PROVIDER_LABELS, cleanModelId, defaultModel, isProviderId, resolveModel,
} from '../src/lib/ai/catalog';
import {
  buildChatRequest, buildSystemPrompt, checkPayloadError, extractFullText, extractStreamDelta, providerErrorStatus,
} from '../src/lib/ai/providers';
import { AiError, compactDetail, statusToAiError, toAiError } from '../src/lib/ai/errors';
import {
  HttpError, createNativeTransport, createWebTransport, parseRetryAfter,
  type HttpRequest, type HttpResponse, type HttpTransport, type StreamHandlers,
} from '../src/lib/ai/transport';
import { streamChat, testConnection, type StreamChatOptions } from '../src/lib/ai/client';
import type { NativeHttpEvent, VaniHttpPlugin } from '../src/lib/native';

// Non-real placeholder keys (short, not matching any provider's real key format/length).
const GEMINI_KEY = 'AIzaFakeTestKey0000000001';
const GROQ_KEY = 'gsk_test_fake_key_0001';
const OPENROUTER_KEY = 'sk-or-v1-test-fake-key-0001';

const sse = (events: string[]) => events.join('\n') + '\n';

function geminiDelta(text: string) {
  return `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}`;
}

function openaiDelta(text: string) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`;
}

type FakeTransport = HttpTransport & {
  requests: HttpRequest[];
  streams: HttpRequest[];
};

function makeFakeTransport(opts: {
  kind?: 'web' | 'native';
  requestImpl?: (req: HttpRequest, signal?: AbortSignal) => Promise<HttpResponse>;
  streamImpl?: (req: HttpRequest, handlers: StreamHandlers, signal?: AbortSignal) => Promise<{ status: number }>;
}): FakeTransport {
  const fake: FakeTransport = {
    kind: opts.kind ?? 'web',
    requests: [],
    streams: [],
    async request(req, signal) {
      fake.requests.push(req);
      if (opts.requestImpl) return opts.requestImpl(req, signal);
      return { status: 200, headers: {}, body: '' };
    },
    async stream(req, handlers, signal) {
      fake.streams.push(req);
      if (opts.streamImpl) return opts.streamImpl(req, handlers, signal);
      return { status: 200 };
    },
  };
  return fake;
}

function streamFromLines(lines: string[], status = 200) {
  return async (_req: HttpRequest, handlers: StreamHandlers) => {
    handlers.onStatus?.(status, {});
    for (const line of lines) handlers.onLine(line);
    return { status };
  };
}

function mockResponse(opts: { status?: number; headers?: Record<string, string>; body?: string; stream?: ReadableStream<Uint8Array> }) {
  const status = opts.status ?? 200;
  const headers = opts.headers ?? {};
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      forEach: (cb: (value: string, key: string) => void) => {
        for (const [k, v] of Object.entries(headers)) cb(v, k);
      },
    },
    body: opts.stream ?? null,
    text: async () => opts.body ?? '',
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ai catalog', () => {
  it('lists three providers with unique curated models and defaults', () => {
    expect(PROVIDER_IDS).toEqual(['gemini', 'groq', 'openrouter']);
    expect(isProviderId('gemini')).toBe(true);
    expect(isProviderId('openai')).toBe(false);
    expect(PROVIDER_LABELS.gemini).toBe('Google Gemini');
    for (const p of PROVIDER_IDS) {
      const ids = MODEL_CATALOG[p].map((m) => m.id);
      expect(ids.length).toBeGreaterThanOrEqual(4);
      expect(new Set(ids).size).toBe(ids.length);
      expect(defaultModel(p)).toBe(ids[0]);
    }
  });

  it('resolves per-provider models with custom override and blank fallback', () => {
    expect(resolveModel(undefined, 'gemini')).toBe('gemini-2.5-flash');
    expect(resolveModel({}, 'groq')).toBe('llama-3.3-70b-versatile');
    expect(resolveModel({ groq: '  my-custom-model  ' }, 'groq')).toBe('my-custom-model');
    expect(resolveModel({ groq: '   ' }, 'groq')).toBe(defaultModel('groq'));
    expect(resolveModel({ groq: 'x' }, 'openrouter')).toBe(defaultModel('openrouter'));
    expect(cleanModelId('  abc  ')).toBe('abc');
    expect(cleanModelId('x'.repeat(300)).length).toBe(160);
    expect(cleanModelId(42)).toBe('');
  });
});

describe('provider request builders', () => {
  const messages = [
    { role: 'vani' as const, text: 'orphan greeting' },
    { role: 'user' as const, text: 'hi' },
    { role: 'vani' as const, text: 'hello' },
    { role: 'vani' as const, text: 'again' },
    { role: 'user' as const, text: 'plan do' },
  ];

  it('builds Gemini streaming requests with system prompt and merged turns', () => {
    const req = buildChatRequest({
      provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash', messages, system: 'SYS', stream: true,
    });
    expect(req.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
    expect(req.url).not.toContain(GEMINI_KEY);
    expect(req.method).toBe('POST');
    expect(req.headers['x-goog-api-key']).toBe(GEMINI_KEY);
    expect(req.headers.Authorization).toBeUndefined();
    const body = JSON.parse(req.body!) as {
      system_instruction: { parts: { text: string }[] };
      contents: { role: string; parts: { text: string }[] }[];
      generationConfig: { temperature: number; maxOutputTokens?: number };
    };
    expect(body.system_instruction.parts[0].text).toBe('SYS');
    expect(body.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(body.contents[1].parts[0].text).toBe('hello\n\nagain');
    expect(body.contents[2].parts[0].text).toBe('plan do');
    expect(body.generationConfig.temperature).toBe(0.7);
    expect(body.generationConfig.maxOutputTokens).toBeUndefined();
  });

  it('builds Gemini non-stream requests and strips a models/ prefix', () => {
    const req = buildChatRequest({
      provider: 'gemini', key: GEMINI_KEY, model: 'models/gemini-2.5-pro', messages: [{ role: 'user', text: 'hi' }],
      stream: false, maxTokens: 32,
    });
    expect(req.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent');
    const body = JSON.parse(req.body!) as { generationConfig: { maxOutputTokens: number }; contents: { role: string }[] };
    expect(body.generationConfig.maxOutputTokens).toBe(32);
    // A history starting with an assistant turn is trimmed so Gemini sees a user first.
    expect(body.contents[0].role).toBe('user');
  });

  it('builds Groq and OpenRouter OpenAI-style requests with bearer auth', () => {
    const groq = buildChatRequest({ provider: 'groq', key: GROQ_KEY, model: 'llama-3.3-70b-versatile', messages, system: 'SYS', stream: true, temperature: 0.2 });
    expect(groq.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(groq.headers.Authorization).toBe(`Bearer ${GROQ_KEY}`);
    const gb = JSON.parse(groq.body!) as { model: string; stream: boolean; temperature: number; messages: { role: string; content: string }[]; max_tokens?: number };
    expect(gb.model).toBe('llama-3.3-70b-versatile');
    expect(gb.stream).toBe(true);
    expect(gb.temperature).toBe(0.2);
    expect(gb.max_tokens).toBeUndefined();
    expect(gb.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(gb.messages[2].content).toBe('hello\n\nagain');

    const or = buildChatRequest({ provider: 'openrouter', key: OPENROUTER_KEY, model: 'deepseek/deepseek-chat', messages: [{ role: 'user', text: 'hey' }], stream: false });
    expect(or.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(or.headers.Authorization).toBe(`Bearer ${OPENROUTER_KEY}`);
    expect(or.headers['HTTP-Referer']).toBe('https://github.com/akashtyagi534-tech/vani');
    expect(or.headers['X-Title']).toBe('Vani');
    expect(JSON.parse(or.body!).stream).toBe(false);
  });

  it('builds a system prompt that stays honest about current abilities', () => {
    const prompt = buildSystemPrompt({ userName: 'Aakash', moodHint: 'Calm', memories: ['Likes chai', '  ', 'Lives in Delhi'] });
    expect(prompt).toContain('You are Vani');
    expect(prompt).toContain("user's name is Aakash");
    expect(prompt).toContain('Calm');
    expect(prompt).toContain('- Likes chai');
    expect(prompt).not.toContain('- \n');
    expect(prompt).toContain('Tool calling is switched off right now');
    expect(buildSystemPrompt({})).not.toContain("user's name");
  });
});

describe('provider response parsing', () => {
  it('extracts Gemini full text and skips thought parts', () => {
    const json = {
      candidates: [{ content: { parts: [{ text: 'hidden thinking', thought: true }, { text: 'Hello ' }, { text: 'dost' }] } }],
    };
    expect(extractFullText('gemini', json)).toBe('Hello dost');
    expect(extractFullText('gemini', { candidates: [] })).toBe('');
  });

  it('extracts OpenAI-style full text and streaming deltas', () => {
    expect(extractFullText('groq', { choices: [{ message: { content: ' Namaste ' } }] })).toBe('Namaste');
    expect(extractFullText('openrouter', { choices: [{ message: { content: [{ type: 'text', text: 'A' }, { text: 'B' }] } }] })).toBe('AB');
    expect(extractStreamDelta('groq', { choices: [{ delta: { content: 'Nam' } }] })).toBe('Nam');
    expect(extractStreamDelta('groq', { choices: [{ delta: { content: ' ' } }] })).toBe(' ');
    expect(extractStreamDelta('groq', { choices: [{}] })).toBe('');
    expect(extractStreamDelta('gemini', { candidates: [{ content: { parts: [{ text: 'x' }] } }] })).toBe('x');
  });

  it('detects in-payload provider errors and maps to HTTP status', () => {
    expect(providerErrorStatus({ error: { code: 'RESOURCE_EXHAUSTED' } })).toBe(429);
    expect(providerErrorStatus({ error: { code: 401 } })).toBe(401);
    expect(providerErrorStatus({ error: { status: 'UNAUTHENTICATED' } })).toBe(401);
    expect(providerErrorStatus({ error: { status: 'PERMISSION_DENIED' } })).toBe(403);
    expect(providerErrorStatus({ error: { code: 'NOT_FOUND' } })).toBe(404);
    expect(providerErrorStatus({ error: { message: 'bad' } })).toBe(400);
    expect(providerErrorStatus({ error: 'plain error' })).toBe(400);
    expect(providerErrorStatus({ candidates: [] })).toBeNull();
    expect(() => checkPayloadError({ error: { code: 401, message: 'bad key' } }, 'groq', 'Groq', false)).toThrowError(AiError);
  });

  it('surfaces Gemini safety blocks as safety errors', () => {
    expect(() => checkPayloadError({ promptFeedback: { blockReason: 'SAFETY' } }, 'gemini', 'Google Gemini', false)).toThrowError(
      expect.objectContaining({ code: 'safety' }) as Error,
    );
    expect(() => checkPayloadError({ candidates: [{ finishReason: 'PROHIBITED_CONTENT' }] }, 'gemini', 'Google Gemini', false)).toThrowError(
      expect.objectContaining({ code: 'safety' }) as Error,
    );
    expect(() => checkPayloadError({ candidates: [{ finishReason: 'STOP' }] }, 'gemini', 'Google Gemini', false)).not.toThrow();
  });
});

describe('error mapping', () => {
  const isWeb = false;

  it('maps 401/403 to an auth error and 402 to billing', () => {
    const e401 = statusToAiError(401, '{"error":{"message":"API key not valid"}}', null, 'Google Gemini', isWeb);
    expect(e401.code).toBe('auth');
    expect(e401.status).toBe(401);
    expect(e401.message).toContain('Google Gemini');
    expect(e401.message).toContain('Brain');
    expect(e401.detail).toBe('API key not valid');
    expect(statusToAiError(403, '', null, 'Groq', isWeb).code).toBe('auth');
    const e402 = statusToAiError(402, '', null, 'OpenRouter', isWeb);
    expect(e402.code).toBe('billing');
    expect(e402.message).toContain('credits');
  });

  it('maps 429 to rate_limit with Retry-After seconds', () => {
    const withWait = statusToAiError(429, '{"error":{"message":"quota exceeded"}}', 30_000, 'Groq', isWeb);
    expect(withWait.code).toBe('rate_limit');
    expect(withWait.retryAfterMs).toBe(30_000);
    expect(withWait.message).toContain('30 second');
    expect(withWait.message).toContain('quota exceeded');
    const noWait = statusToAiError(429, '', null, 'Groq', isWeb);
    expect(noWait.message).toContain('Thodi der baad');
    expect(noWait.retryAfterMs).toBeNull();
  });

  it('maps missing models, bad requests, server errors and unknown statuses', () => {
    expect(statusToAiError(404, '', null, 'Gemini', isWeb).code).toBe('model_not_found');
    expect(statusToAiError(400, '{"error":{"message":"The model does not exist"}}', null, 'Gemini', isWeb).code).toBe('model_not_found');
    expect(statusToAiError(400, '{"error":{"message":"bad temperature"}}', null, 'Gemini', isWeb).code).toBe('bad_request');
    expect(statusToAiError(503, '', null, 'Gemini', isWeb).code).toBe('server');
    expect(statusToAiError(418, '', null, 'Gemini', isWeb).code).toBe('unknown');
  });

  it('compacts and redacts long tokens from provider details', () => {
    expect(compactDetail('{"error":{"message":"  invalid   key  "}}')).toBe('invalid key');
    expect(compactDetail('{"error":"plain"}')).toBe('plain');
    expect(compactDetail('')).toBeUndefined();
    const longToken = 'sk-or-v1-abcdefghijklmnopqrstuvwxyz0123456789';
    const detail = compactDetail(`bad key ${longToken} sorry`)!;
    expect(detail).not.toContain(longToken);
    expect(detail).toContain('…');
    expect(compactDetail('x'.repeat(400), 50)!.length).toBeLessThanOrEqual(50);
  });

  it('passes AiError through and wraps unknown errors', () => {
    const original = new AiError('timeout', 'slow');
    expect(toAiError(original, 'Groq')).toBe(original);
    const wrapped = toAiError(new Error('boom'), 'Groq');
    expect(wrapped.code).toBe('unknown');
    expect(wrapped.message).toContain('Groq');
    expect(toAiError('nope').code).toBe('unknown');
  });

  it('parses Retry-After as seconds or HTTP date with a cap', () => {
    expect(parseRetryAfter('12')).toBe(12_000);
    expect(parseRetryAfter(' 0 ')).toBe(0);
    expect(parseRetryAfter('9999')).toBe(120_000);
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(parseRetryAfter('Thu, 01 Jan 2026 00:00:20 GMT', now)).toBe(20_000);
    expect(parseRetryAfter('garbage')).toBeNull();
    expect(parseRetryAfter(undefined)).toBeNull();
  });
});

describe('web transport (fetch)', () => {
  it('streams SSE lines from a string body and passes headers + signal', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return mockResponse({ body: 'data: one\r\n\r\ndata: two\n\ndata: three' });
    }) as unknown as typeof fetch;
    const transport = createWebTransport(fetchImpl);
    expect(transport.kind).toBe('web');
    const lines: string[] = [];
    const statuses: number[] = [];
    const ctrl = new AbortController();
    const res = await transport.stream(
      { url: 'https://example.test/stream', method: 'POST', headers: { Authorization: 'Bearer x' }, body: '{"a":1}', timeoutMs: 5000 },
      { onStatus: (s) => statuses.push(s), onLine: (l) => lines.push(l) },
      ctrl.signal,
    );
    expect(res.status).toBe(200);
    expect(statuses).toEqual([200]);
    expect(lines).toEqual(['data: one', '', 'data: two', '', 'data: three']);
    expect(calls[0].url).toBe('https://example.test/stream');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.body).toBe('{"a":1}');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer x');
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it('handles chunked byte streams split mid-line', async () => {
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(enc.encode('data: a\n\ndata: '));
        controller.enqueue(enc.encode('b\n\ndata: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchImpl = (async () => mockResponse({ stream })) as unknown as typeof fetch;
    const transport = createWebTransport(fetchImpl);
    const lines: string[] = [];
    await transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: (l) => lines.push(l) });
    expect(lines).toEqual(['data: a', '', 'data: b', '', 'data: [DONE]', '']);
  });

  it('maps HTTP errors with Retry-After and network failures', async () => {
    const fetch429 = (async () =>
      mockResponse({
        status: 429,
        headers: {},
        body: '{"error":{"message":"slow down"}}',
      })) as unknown as typeof fetch;
    // Use a real Headers instance on the response to exercise case-insensitive lookup.
    const realHeaders = new Headers({ 'Retry-After': '7', 'Content-Type': 'application/json' });
    const fetchWithHeaders = (async () =>
      ({
        ok: false, status: 429, headers: realHeaders, body: null,
        text: async () => '{"error":{"message":"slow down"}}',
      }) as unknown as Response) as unknown as typeof fetch;
    void fetch429;
    const transport = createWebTransport(fetchWithHeaders);
    await expect(
      transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} }),
    ).rejects.toMatchObject({ kind: 'http', status: 429, retryAfterMs: 7000, body: '{"error":{"message":"slow down"}}' });
    // One-shot requests return non-2xx responses as data; streamChat turns them into AiErrors.
    const raw = await transport.request({ url: 'https://x.test', method: 'POST', headers: {} });
    expect(raw.status).toBe(429);
    expect(raw.headers['retry-after']).toBe('7');
    expect(raw.body).toContain('slow down');

    const offline = createWebTransport((async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch);
    await expect(offline.request({ url: 'https://x.test', method: 'GET', headers: {} })).rejects.toMatchObject({ kind: 'network' });
  });

  it('supports abort before/during a request and times out', async () => {
    const never = (async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })) as unknown as typeof fetch;
    const transport = createWebTransport(never);

    const pre = new AbortController();
    pre.abort();
    await expect(transport.request({ url: 'https://x.test', method: 'GET', headers: {} }, pre.signal)).rejects.toMatchObject({ kind: 'aborted' });

    const ctrl = new AbortController();
    const pending = transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} }, ctrl.signal);
    await Promise.resolve();
    ctrl.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });

    const slow = createWebTransport(never);
    await expect(slow.request({ url: 'https://x.test', method: 'GET', headers: {}, timeoutMs: 15 })).rejects.toMatchObject({ kind: 'timeout' });
  });
});

function makeNativePlugin() {
  const listeners = new Set<(event: NativeHttpEvent) => void>();
  const request = vi.fn(async () => ({ status: 200, headers: { 'x-test': '1' }, body: 'ok' }));
  const stream = vi.fn(async (_opts: unknown) => ({ started: true }));
  const abort = vi.fn(async (_opts: { id: string }) => ({ aborted: true }));
  const addListener = vi.fn(async (_name: 'httpEvent', fn: (event: NativeHttpEvent) => void) => {
    listeners.add(fn);
    return { remove: async () => { listeners.delete(fn); } };
  });
  const plugin = { request, stream, abort, addListener } as unknown as VaniHttpPlugin;
  const emit = (event: NativeHttpEvent) => {
    for (const listener of [...listeners]) listener(event);
  };
  return { plugin, emit, request, stream, abort, addListener };
}

describe('native transport (VaniHttp bridge)', () => {
  it('performs one-shot requests and maps native error codes', async () => {
    const { plugin, request } = makeNativePlugin();
    const transport = createNativeTransport(plugin);
    expect(transport.kind).toBe('native');
    const res = await transport.request({ url: 'https://x.test', method: 'POST', headers: { A: 'b' }, body: '{}', timeoutMs: 1234 });
    expect(res).toEqual({ status: 200, headers: { 'x-test': '1' }, body: 'ok' });
    expect(request).toHaveBeenCalledWith({ url: 'https://x.test', method: 'POST', headers: { A: 'b' }, body: '{}', timeoutMs: 1234 });

    request.mockRejectedValueOnce({ code: 'timeout', message: 'Request timed out' });
    await expect(transport.request({ url: 'https://x.test', method: 'GET', headers: {} })).rejects.toMatchObject({ kind: 'timeout' });
    request.mockRejectedValueOnce({ code: 'network', message: 'No route' });
    await expect(transport.request({ url: 'https://x.test', method: 'GET', headers: {} })).rejects.toMatchObject({ kind: 'network', message: 'No route' });

    const aborted = new AbortController();
    aborted.abort();
    await expect(transport.request({ url: 'https://x.test', method: 'GET', headers: {} }, aborted.signal)).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('streams httpEvent lines, status and completion', async () => {
    const { plugin, emit, addListener, stream } = makeNativePlugin();
    const transport = createNativeTransport(plugin);
    const lines: string[] = [];
    const statuses: number[] = [];
    const pending = transport.stream(
      { url: 'https://x.test/stream', method: 'POST', headers: { H: 'v' }, body: '{}' },
      { onStatus: (s) => statuses.push(s), onLine: (l) => lines.push(l) },
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(addListener).toHaveBeenCalledWith('httpEvent', expect.any(Function));
    expect(stream).toHaveBeenCalledTimes(1);
    const id = (stream.mock.calls[0] as unknown as [{ id: string }])[0].id;
    expect(typeof id).toBe('string');
    emit({ id, type: 'start', status: 200, headers: { 'Retry-After': '3' } });
    emit({ id, type: 'line', line: 'data: one' });
    emit({ id, type: 'line', line: '' });
    emit({ id, type: 'line', line: 'data: two' });
    emit({ id, type: 'done', status: 200 });
    await expect(pending).resolves.toEqual({ status: 200 });
    expect(statuses).toEqual([200]);
    expect(lines).toEqual(['data: one', '', 'data: two']);
  });

  it('rejects HTTP error streams with status, body and Retry-After from the start event', async () => {
    const { plugin, emit, stream } = makeNativePlugin();
    const transport = createNativeTransport(plugin);
    const pending = transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} });
    await new Promise((r) => setTimeout(r, 0));
    const id = (stream.mock.calls[0] as unknown as [{ id: string }])[0].id;
    const assertion = expect(pending).rejects.toMatchObject({ kind: 'http', status: 429, body: 'slow down', retryAfterMs: 5000 });
    emit({ id, type: 'start', status: 429, headers: { 'retry-after': '5' } });
    emit({ id, type: 'done', status: 429, errorBody: 'slow down' });
    await assertion;
  });

  it('rejects on timeout/error events and aborts active streams through the plugin', async () => {
    const { plugin, emit, stream, abort } = makeNativePlugin();
    const transport = createNativeTransport(plugin);

    const p1 = transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} });
    await new Promise((r) => setTimeout(r, 0));
    const id1 = (stream.mock.calls[0] as unknown as [{ id: string }])[0].id;
    const a1 = expect(p1).rejects.toMatchObject({ kind: 'timeout' });
    emit({ id: id1, type: 'error', code: 'timeout', message: 'Request timed out' });
    await a1;

    const ctrl = new AbortController();
    const p2 = transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} }, ctrl.signal);
    await new Promise((r) => setTimeout(r, 0));
    const id2 = (stream.mock.calls[1] as unknown as [{ id: string }])[0].id;
    ctrl.abort();
    await expect(p2).rejects.toMatchObject({ kind: 'aborted' });
    expect(abort).toHaveBeenCalledWith({ id: id2 });
    // Late native events for an already-aborted stream are ignored.
    emit({ id: id2, type: 'aborted' });
    emit({ id: id2, type: 'error', code: 'network', message: 'disconnected' });

    const pre = new AbortController();
    pre.abort();
    await expect(transport.stream({ url: 'https://x.test', method: 'POST', headers: {} }, { onLine: () => {} }, pre.signal)).rejects.toMatchObject({ kind: 'aborted' });
    expect(abort).toHaveBeenCalledTimes(1);
  });
});

describe('streamChat client', () => {
  it('streams a Gemini reply and reports deltas in order', async () => {
    const transport = makeFakeTransport({
      streamImpl: streamFromLines([
        '', 'data: {"candidates":[{"content":{"parts":[{"text":"Namaste "}]}}]}', '',
        'data: {"candidates":[{"content":{"parts":[{"text":"dost"}]}}]}', '', 'data: [DONE]', '',
      ]),
    });
    const deltas: string[] = [];
    const res = await streamChat({
      provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash', messages: [{ role: 'user', text: 'hi' }],
      system: 'SYS', signal: new AbortController().signal, transport, onDelta: (d) => deltas.push(d),
    });
    expect(res.text).toBe('Namaste dost');
    expect(deltas).toEqual(['Namaste ', 'dost']);
    expect(transport.streams).toHaveLength(1);
    expect(transport.streams[0].url).toContain(':streamGenerateContent?alt=sse');
    expect(transport.streams[0].headers['x-goog-api-key']).toBe(GEMINI_KEY);
    expect(transport.requests).toHaveLength(0);
  });

  it('streams Groq and OpenRouter SSE including comments and [DONE]', async () => {
    const groq = makeFakeTransport({
      streamImpl: streamFromLines(['', openaiDelta('Chai '), '', openaiDelta('banao'), '', 'data: [DONE]', '']),
    });
    const deltas: string[] = [];
    const res = await streamChat({
      provider: 'groq', key: GROQ_KEY, model: 'llama-3.3-70b-versatile', messages: [{ role: 'user', text: 'chai' }],
      transport: groq, onDelta: (d) => deltas.push(d),
    });
    expect(res.text).toBe('Chai banao');
    expect(deltas).toEqual(['Chai ', 'banao']);
    expect(groq.streams[0].headers.Authorization).toBe(`Bearer ${GROQ_KEY}`);

    const or = makeFakeTransport({
      streamImpl: streamFromLines([': OPENROUTER PROCESSING', '', 'data: {"choices":[{"delta":{"content":"Haan"}}]}', '', 'data: {"choices":[{"delta":{"content":" ji"}}]}', '', 'data: [DONE]']),
    });
    const orDeltas: string[] = [];
    const orRes = await streamChat({
      provider: 'openrouter', key: OPENROUTER_KEY, model: 'openrouter/auto', messages: [{ role: 'user', text: 'hello' }],
      transport: or, onDelta: (d) => orDeltas.push(d),
    });
    expect(orRes.text).toBe('Haan ji');
    expect(orDeltas).toEqual(['Haan', ' ji']);
    expect(or.streams[0].headers['X-Title']).toBe('Vani');
  });

  it('turns in-stream error payloads into clear AiErrors', async () => {
    const limited = makeFakeTransport({
      streamImpl: streamFromLines([
        'data: {"error":{"code":429,"message":"Rate limit reached for model"}}',
      ]),
    });
    await expect(
      streamChat({ provider: 'openrouter', key: OPENROUTER_KEY, model: 'openrouter/auto', messages: [{ role: 'user', text: 'hi' }], transport: limited }),
    ).rejects.toMatchObject({ code: 'rate_limit', status: 429 });

    const auth = makeFakeTransport({
      streamImpl: streamFromLines(['data: {"error":{"code":"UNAUTHENTICATED","message":"bad key"}}']),
    });
    await expect(
      streamChat({ provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash', messages: [{ role: 'user', text: 'hi' }], transport: auth }),
    ).rejects.toMatchObject({ code: 'auth' });

    // Deltas after an in-stream failure are not emitted.
    const partial = makeFakeTransport({
      streamImpl: streamFromLines([
        openaiDelta('partial'),
        'data: {"error":{"code":401,"message":"revoked"}}',
        openaiDelta('ignored'),
      ]),
    });
    const deltas: string[] = [];
    await expect(
      streamChat({ provider: 'groq', key: GROQ_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: partial, onDelta: (d) => deltas.push(d) }),
    ).rejects.toMatchObject({ code: 'auth' });
    expect(deltas).toEqual(['partial']);
  });

  it('handles plain JSON returned on a streaming request and falls back when no SSE arrives', async () => {
    const jsonOnly = makeFakeTransport({
      streamImpl: streamFromLines([JSON.stringify({ choices: [{ message: { content: 'Full answer' } }] })]),
    });
    const deltas: string[] = [];
    const r1 = await streamChat({
      provider: 'groq', key: GROQ_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: jsonOnly,
      onDelta: (d) => deltas.push(d),
    });
    expect(r1.text).toBe('Full answer');
    expect(deltas).toEqual(['Full answer']);
    expect(jsonOnly.requests).toHaveLength(0);

    const noSse = makeFakeTransport({
      streamImpl: streamFromLines(['', ': keep alive', '']),
      requestImpl: async () => ({ status: 200, headers: {}, body: JSON.stringify({ choices: [{ message: { content: 'Fallback text' } }] }) }),
    });
    const fbDeltas: string[] = [];
    const r2 = await streamChat({
      provider: 'groq', key: GROQ_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: noSse,
      onDelta: (d) => fbDeltas.push(d),
    });
    expect(r2.text).toBe('Fallback text');
    expect(fbDeltas).toEqual(['Fallback text']);
    expect(noSse.requests).toHaveLength(1);
    expect(noSse.requests[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(JSON.parse(noSse.requests[0].body!).stream).toBe(false);
  });

  it('can skip streaming explicitly and reports empty answers', async () => {
    const transport = makeFakeTransport({
      requestImpl: async (req) => {
        if (req.url.includes(':generateContent')) {
          return { status: 200, headers: {}, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Direct' }] } }] }) };
        }
        return { status: 200, headers: {}, body: '' };
      },
    });
    const res = await streamChat({
      provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash', messages: [{ role: 'user', text: 'hi' }], transport, stream: false,
    });
    expect(res.text).toBe('Direct');
    expect(transport.streams).toHaveLength(0);

    const empty = makeFakeTransport({
      streamImpl: streamFromLines(['', 'data: {"choices":[{"delta":{}}]}', '', 'data: [DONE]']),
    });
    await expect(
      streamChat({ provider: 'groq', key: GROQ_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: empty }),
    ).rejects.toMatchObject({ code: 'empty' });

    const safety = makeFakeTransport({
      streamImpl: streamFromLines(['data: {"promptFeedback":{"blockReason":"SAFETY"}}']),
    });
    await expect(
      streamChat({ provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash', messages: [{ role: 'user', text: 'hi' }], transport: safety }),
    ).rejects.toMatchObject({ code: 'safety' });
  });

  it('validates inputs and maps transport failures (401/402/429/timeout/abort/network)', async () => {
    const ok = makeFakeTransport({});

    await expect(
      streamChat({ provider: 'gemini', key: '   ', model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: ok }),
    ).rejects.toMatchObject({ code: 'missing_key' });
    expect(ok.streams).toHaveLength(0);

    await expect(
      streamChat({ provider: 'gemini', key: GEMINI_KEY, model: 'm', messages: [{ role: 'user', text: '   ' }], transport: ok }),
    ).rejects.toMatchObject({ code: 'bad_request' });

    const pre = new AbortController();
    pre.abort();
    await expect(
      streamChat({ provider: 'gemini', key: GEMINI_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }], transport: ok, signal: pre.signal }),
    ).rejects.toMatchObject({ code: 'aborted' });

    const rejecting = (err: Error) => makeFakeTransport({ streamImpl: async () => { throw err; } });
    const base: StreamChatOptions = { provider: 'groq', key: GROQ_KEY, model: 'm', messages: [{ role: 'user', text: 'hi' }] };

    await expect(streamChat({ ...base, transport: rejecting(new HttpError('http', 'HTTP 401', { status: 401, body: '{"error":{"message":"invalid api key"}}' })) }))
      .rejects.toMatchObject({ code: 'auth', status: 401 });
    await expect(streamChat({ ...base, transport: rejecting(new HttpError('http', 'HTTP 402', { status: 402, body: 'insufficient credits' })) }))
      .rejects.toMatchObject({ code: 'billing' });
    await expect(streamChat({ ...base, transport: rejecting(new HttpError('http', 'HTTP 429', { status: 429, body: '', retryAfterMs: 9000 })) }))
      .rejects.toMatchObject({ code: 'rate_limit', retryAfterMs: 9000 });
    await expect(streamChat({ ...base, transport: rejecting(new HttpError('timeout', 'timed out')) }))
      .rejects.toMatchObject({ code: 'timeout' });
    await expect(streamChat({ ...base, transport: rejecting(new HttpError('aborted', 'Aborted')) }))
      .rejects.toMatchObject({ code: 'aborted', message: 'Reply rok diya.' });
    const offlineWeb = await streamChat({ ...base, transport: rejecting(new HttpError('network', 'Failed to fetch')) }).catch((e: unknown) => e);
    expect(offlineWeb).toMatchObject({ code: 'offline' });
    expect((offlineWeb as AiError).message).toContain('CORS');

    const nativeNet = makeFakeTransport({ kind: 'native', streamImpl: async () => { throw new HttpError('network', 'No internet'); } });
    await expect(streamChat({ ...base, transport: nativeNet })).rejects.toMatchObject({ code: 'offline', message: expect.stringContaining('Internet') });

    vi.stubGlobal('navigator', { onLine: false });
    await expect(streamChat({ ...base, transport: rejecting(new HttpError('network', 'offline')) }))
      .rejects.toMatchObject({ code: 'offline', message: expect.stringContaining('Internet offline') });
  });
});

describe('testConnection', () => {
  it('sends a tiny non-streaming prompt and reports timing', async () => {
    const transport = makeFakeTransport({
      requestImpl: async () => ({
        status: 200, headers: {},
        body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      }),
    });
    const res = await testConnection({ provider: 'gemini', key: GEMINI_KEY, model: 'gemini-2.5-flash-lite', transport });
    expect(res.model).toBe('gemini-2.5-flash-lite');
    expect(res.ms).toBeGreaterThanOrEqual(0);
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent');
    expect(transport.requests[0].headers['x-goog-api-key']).toBe(GEMINI_KEY);
    // No maxOutputTokens cap: thinking models may spend tokens before answering.
    expect(JSON.parse(transport.requests[0].body!).generationConfig.maxOutputTokens).toBeUndefined();
    expect(transport.requests[0].timeoutMs).toBe(25_000);
  });

  it('throws friendly errors for bad keys, missing models and empty replies', async () => {
    await expect(testConnection({ provider: 'groq', key: '', model: 'm', transport: makeFakeTransport({}) }))
      .rejects.toMatchObject({ code: 'missing_key' });

    const unauthorized = makeFakeTransport({
      requestImpl: async () => ({ status: 401, headers: {}, body: '{"error":{"message":"Invalid API Key"}}' }),
    });
    await expect(testConnection({ provider: 'groq', key: GROQ_KEY, model: 'm', transport: unauthorized }))
      .rejects.toMatchObject({ code: 'auth', status: 401 });

    const badModel = makeFakeTransport({
      requestImpl: async () => ({ status: 404, headers: {}, body: '{"error":{"message":"model not found"}}' }),
    });
    await expect(testConnection({ provider: 'openrouter', key: OPENROUTER_KEY, model: 'nope/nope', transport: badModel }))
      .rejects.toMatchObject({ code: 'model_not_found' });

    const empty = makeFakeTransport({
      requestImpl: async () => ({ status: 200, headers: {}, body: JSON.stringify({ choices: [{ message: { content: '' } }] }) }),
    });
    await expect(testConnection({ provider: 'groq', key: GROQ_KEY, model: 'm', transport: empty }))
      .rejects.toMatchObject({ code: 'empty' });

    const garbage = makeFakeTransport({
      requestImpl: async () => ({ status: 200, headers: {}, body: '<html>not json</html>' }),
    });
    await expect(testConnection({ provider: 'groq', key: GROQ_KEY, model: 'm', transport: garbage }))
      .rejects.toMatchObject({ code: 'parse' });

    const timeout = makeFakeTransport({
      requestImpl: async () => { throw new HttpError('timeout', 'timed out'); },
    });
    await expect(testConnection({ provider: 'groq', key: GROQ_KEY, model: 'm', transport: timeout }))
      .rejects.toMatchObject({ code: 'timeout' });
  });
});
