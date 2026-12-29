import { PROVIDER_LABELS, type ProviderId } from './catalog';
import { AiError, missingKeyError, statusToAiError, toAiError } from './errors';
import {
  isFallbackEligibleError,
  isProviderCreditsExhausted,
  markProviderCreditsExhausted,
  type FallbackCandidate,
} from './fallback';
import { estimateTokens, recordAiUsage } from './usage';
import {
  buildModelRequest,
  checkPayloadError,
  extractFullStep,
  extractStreamDelta,
  extractStreamToolDeltas,
  ToolCallAccumulator,
  type ChatTurn,
  type ModelTurn,
  type ToolCall,
  type ToolSpec,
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
import type { ToolOutcome } from '../tools/types';

export type AgentTool = ToolSpec & { label: string };

export type AgentOptions = {
  provider: ProviderId;
  key: string;
  model: string;
  messages: ChatTurn[];
  system?: string;
  temperature?: number;
  signal?: AbortSignal;
  transport?: HttpTransport;
  /** Pass false to skip SSE entirely. */
  stream?: boolean;
  /** Tools the model may call. Empty/omitted = plain chat (one step, no tools). */
  tools?: AgentTool[];
  /** Executes one tool call with validated args; never throws (returns a failed outcome instead). */
  runTool?: (name: string, args: Record<string, unknown>) => Promise<ToolOutcome>;
  /** Maximum model round-trips when tools are active (default 5). */
  maxSteps?: number;
  /** Optional transient retries for rate_limit/server/timeout errors (default 0 for deterministic callers). */
  maxRetries?: number;
  /** Optional failover providers tried automatically if the primary fails with an eligible error. */
  fallbackCandidates?: FallbackCandidate[];
  onDelta?: (delta: string) => void;
  onToolStart?: (call: ToolCall, label: string) => void;
  onToolEnd?: (call: ToolCall, label: string, outcome: ToolOutcome) => void;
};

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new AiError('aborted', 'Reply rok diya.')); return; }
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(new AiError('aborted', 'Reply rok diya.')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export type AgentResult = {
  text: string;
  /** Tool calls actually executed, in order. */
  tools: { name: string; label: string; ok: boolean }[];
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

function mapError(err: unknown, providerName: string, isWeb: boolean): AiError {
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

type StepResult = { text: string; calls: ToolCall[] };

async function runNonStream(
  transport: HttpTransport,
  req: HttpRequest,
  provider: ProviderId,
  providerName: string,
  isWeb: boolean,
  signal?: AbortSignal,
): Promise<StepResult> {
  if (signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');
  let res;
  try {
    res = await transport.request(req, signal);
  } catch (err) {
    throw mapError(err, providerName, isWeb);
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
  return extractFullStep(provider, json);
}

async function runStreamStep(
  transport: HttpTransport,
  req: HttpRequest,
  provider: ProviderId,
  providerName: string,
  isWeb: boolean,
  signal: AbortSignal | undefined,
  onDelta: (delta: string) => void,
): Promise<StepResult> {
  let text = '';
  let raw = '';
  let sawData = false;
  let sawContent = false;
  let lineError: AiError | null = null;

  const accumulator = new ToolCallAccumulator(provider);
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
        return;
      }
      try {
        checkPayloadError(json, provider, providerName, isWeb);
        const delta = extractStreamDelta(provider, json);
        if (delta) {
          sawContent = true;
          text += delta;
          if (!signal?.aborted) onDelta(delta);
        }
        const toolDeltas = extractStreamToolDeltas(provider, json);
        if (toolDeltas.length) {
          sawContent = true;
          accumulator.push(toolDeltas);
        }
      } catch (err) {
        lineError = toAiError(err, providerName);
      }
    },
  };

  try {
    await transport.stream(req, handlers, signal);
  } catch (err) {
    throw mapError(err, providerName, isWeb);
  }
  if (lineError) throw lineError;
  if (signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');

  if (!sawContent) {
    // Endpoint may have answered with a plain JSON completion instead of SSE.
    const parsed = tryParseJson(raw);
    if (parsed !== null) {
      checkPayloadError(parsed, provider, providerName, isWeb);
      const full = extractFullStep(provider, parsed);
      if (full.text && !signal?.aborted) onDelta(full.text);
      if (full.text || full.calls.length) return full;
    }
    if (!sawData) {
      // Streaming unsupported or empty stream — clean non-streaming fallback.
      return runNonStream(transport, { ...req, body: swapStreamFalse(req) }, provider, providerName, isWeb, signal);
    }
    throw new AiError('empty', `${providerName} ne khali jawab bheja. Dobara try karo ya doosra model chuno.`);
  }
  return { text, calls: accumulator.finish() };
}

/** Flip `"stream":true` to false in a JSON request body for the fallback call. */
function swapStreamFalse(req: HttpRequest): string | undefined {
  if (typeof req.body !== 'string') return req.body;
  try {
    const obj = JSON.parse(req.body) as Record<string, unknown>;
    obj.stream = false;
    return JSON.stringify(obj);
  } catch {
    return req.body;
  }
}

/**
 * Chat with real tool calling. Streams assistant text live via onDelta, executes any tool calls
 * the model asks for, feeds the results back and repeats until the model gives a final answer.
 * Without `tools` it behaves like a single streamChat call.
 */
export async function runChat(opts: AgentOptions): Promise<AgentResult> {
  const key = opts.key.trim();
  const providerName = PROVIDER_LABELS[opts.provider];
  if (!key) throw missingKeyError(providerName);
  if (isProviderCreditsExhausted(opts.provider, key)) {
    const alt = opts.fallbackCandidates?.find(
      (c) => c.provider !== opts.provider && c.key.trim() && !isProviderCreditsExhausted(c.provider, c.key),
    );
    if (alt) {
      return runChat({
        ...opts,
        provider: alt.provider,
        key: alt.key,
        fallbackCandidates: opts.fallbackCandidates?.filter((c) => c.provider !== opts.provider && c.provider !== alt.provider),
      });
    }
    throw new AiError('billing', `${providerName} ke credits khatam hain (402). Nayi key daalo ya doosra provider chuno.`);
  }
  if (!opts.messages.some((m) => m.text.trim())) {
    throw new AiError('bad_request', 'Koi message nahi hai bhejne ke liye.');
  }
  if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');

  const transport = opts.transport ?? getTransport();
  const isWeb = transport.kind === 'web';
  const useTools = Boolean(opts.tools && opts.tools.length && opts.runTool);
  const specs: ToolSpec[] | undefined = useTools
    ? opts.tools!.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }))
    : undefined;
  const labelOf = (name: string) => opts.tools?.find((t) => t.name === name)?.label ?? name;
  const maxSteps = useTools ? Math.max(1, Math.min(8, opts.maxSteps ?? 5)) : 1;
  const useStream = opts.stream !== false;

  const turns: ModelTurn[] = opts.messages.map((m) =>
    m.role === 'vani' ? { role: 'assistant', text: m.text } : { role: 'user', text: m.text },
  );
  let fullText = '';
  const ranTools: AgentResult['tools'] = [];

  for (let step = 0; step < maxSteps; step += 1) {
    if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');
    // On the last allowed step omit tools so the model must produce a final answer.
    const toolsThisStep = useTools && step < maxSteps - 1 ? specs : undefined;
    const req = buildModelRequest({
      provider: opts.provider,
      key,
      model: opts.model,
      turns,
      system: opts.system,
      temperature: opts.temperature,
      stream: useStream,
      tools: toolsThisStep,
    });
    const emit = (delta: string) => {
      if (!delta || opts.signal?.aborted) return;
      fullText += delta;
      opts.onDelta?.(delta);
    };
    const promptEst = estimateTokens((opts.system ?? '') + ' ' + turns.map((t) => (t.role === 'tool' ? t.content : t.text)).join(' '));
    const maxRetries = Math.max(0, Math.min(2, opts.maxRetries ?? 0));
    let result: StepResult | undefined;
    let lastStepErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        result = useStream
          ? await runStreamStep(transport, req, opts.provider, providerName, isWeb, opts.signal, emit)
          : await runNonStream(transport, req, opts.provider, providerName, isWeb, opts.signal);
        break;
      } catch (err) {
        lastStepErr = err;
        const mapped = err instanceof AiError ? err : toAiError(err, providerName);
        if (mapped.code === 'billing') {
          // Hard-skip depleted provider for the rest of the session (no retry stall!).
          markProviderCreditsExhausted(opts.provider, key);
        } else if (attempt < maxRetries && isFallbackEligibleError(mapped.code) && mapped.code !== 'offline' && !opts.signal?.aborted) {
          await sleepAbortable(Math.min(2500, 350 * (attempt + 1)), opts.signal);
          continue;
        }
        recordAiUsage({
          provider: opts.provider,
          ok: false,
          offline: mapped.code === 'offline',
          promptTokens: promptEst,
          error: mapped.message,
        });
        // Try alternate healthy provider once if primary has not streamed partial text yet.
        if (!fullText && opts.fallbackCandidates?.length && isFallbackEligibleError(mapped.code) && !opts.signal?.aborted) {
          const next = opts.fallbackCandidates.find(
            (c) => c.provider !== opts.provider && c.key.trim() && !isProviderCreditsExhausted(c.provider, c.key),
          );
          if (next) {
            return runChat({
              ...opts,
              provider: next.provider,
              key: next.key,
              fallbackCandidates: opts.fallbackCandidates.filter((c) => c.provider !== opts.provider && c.provider !== next.provider),
            });
          }
        }
        throw err;
      }
    }
    if (!result) throw lastStepErr ?? new AiError('server', 'No reply received.');
    recordAiUsage({
      provider: opts.provider,
      ok: true,
      promptTokens: promptEst,
      completionTokens: estimateTokens(result.text),
    });
    if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');

    if (!useTools || !toolsThisStep || result.calls.length === 0) {
      if (!useStream && result.text) emit(result.text);
      if (!fullText.trim() && ranTools.length === 0) {
        throw new AiError('empty', `${providerName} ne khali jawab bheja. Dobara try karo ya doosra model chuno.`);
      }
      // A turn that called tools but returned no final prose still needs a readable answer.
      if (!fullText.trim() && ranTools.length > 0) {
        const summary = ranTools.map((t) => (t.ok ? `${t.label} ho gaya` : `${t.label} nahi ho paya`)).join(', ');
        const fallback = `Tool result: ${summary}.`;
        fullText = fallback;
        opts.onDelta?.(fallback);
      }
      return { text: fullText, tools: ranTools };
    }

    turns.push({ role: 'assistant', text: result.text, toolCalls: result.calls });
    for (const call of result.calls) {
      if (opts.signal?.aborted) throw new AiError('aborted', 'Reply rok diya.');
      const label = labelOf(call.name);
      opts.onToolStart?.(call, label);
      let outcome: ToolOutcome;
      try {
        outcome = await opts.runTool!(call.name, call.args);
      } catch (err) {
        outcome = {
          ok: false,
          summary: err instanceof Error && err.message ? err.message : `${label} nahi ho paya.`,
        };
      }
      const ok = outcome.ok && !outcome.blocked;
      ranTools.push({ name: call.name, label, ok });
      opts.onToolEnd?.(call, label, outcome);
      turns.push({ role: 'tool', callId: call.id, name: call.name, content: outcome.summary });
    }
  }

  return { text: fullText, tools: ranTools };
}
