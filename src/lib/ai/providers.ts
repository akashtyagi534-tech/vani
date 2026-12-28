import type { ProviderId } from './catalog';
import { AiError, statusToAiError, compactDetail } from './errors';
import type { HttpRequest } from './transport';

export type ChatTurn = { role: 'user' | 'vani'; text: string };

type Json = Record<string, unknown>;

function asObj(v: unknown): Json | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null;
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/**
 * Build the system prompt Vani sends with each request. Memories live only on-device and are
 * included only when the user added them in Settings → Memory.
 */
export function buildSystemPrompt(input: { userName?: string; memories?: string[]; moodHint?: string }): string {
  const lines = [
    'You are Vani, a warm, sharp voice-first AI assistant living on the user\'s Android phone.',
    'Reply in the same language and style the user writes in (Hinglish / Roman Hindi, Hindi, or English). Keep answers easy to read aloud; use short paragraphs or tight bullets for lists.',
    'Be honest about what you can do: right now you can only chat and answer questions. You cannot yet hear voice, play music, open apps, make calls, send messages or control the phone — if asked for those, say that is coming in a later update instead of pretending.',
    'Never ask for or repeat API keys, passwords or one-time codes. Do not claim to be Gemini, Groq, OpenRouter, ChatGPT or any other assistant; you are Vani.',
  ];
  if (input.userName?.trim()) lines.push(`The user's name is ${input.userName.trim()}.`);
  if (input.moodHint?.trim()) lines.push(`Preferred tone for replies: ${input.moodHint.trim()}.`);
  const memories = (input.memories ?? []).map((m) => m.trim()).filter(Boolean).slice(0, 12);
  if (memories.length) {
    lines.push('Things the user asked you to remember (use only when relevant):\n' + memories.map((m) => `- ${m}`).join('\n'));
  }
  return lines.join('\n');
}

/** Merge consecutive same-role turns and drop blank text so every provider gets clean history. */
function normalizeTurns(messages: ChatTurn[]): { role: 'user' | 'vani'; text: string }[] {
  const out: { role: 'user' | 'vani'; text: string }[] = [];
  for (const m of messages) {
    const text = m.text.trim();
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.text += `\n\n${text}`;
    else out.push({ role: m.role, text });
  }
  return out;
}

export type BuildChatRequestOptions = {
  provider: ProviderId;
  key: string;
  model: string;
  messages: ChatTurn[];
  system?: string;
  temperature?: number;
  stream: boolean;
  maxTokens?: number;
};

/**
 * Translate one chat completion into the exact HTTP request for the chosen provider.
 * API keys only ever live in request headers for the selected provider — never in URLs.
 */
export function buildChatRequest(o: BuildChatRequestOptions): HttpRequest {
  const temperature = typeof o.temperature === 'number' && Number.isFinite(o.temperature) ? o.temperature : 0.7;
  const turns = normalizeTurns(o.messages);
  const timeoutMs = o.stream ? 90_000 : 60_000;
  // Chat history sent to any provider must start with a user turn; consecutive turns were merged.
  while (turns.length && turns[0].role !== 'user') turns.shift();

  if (o.provider === 'gemini') {
    const model = o.model.trim().replace(/^models\//, '');
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:` +
      (o.stream ? 'streamGenerateContent?alt=sse' : 'generateContent');
    const contents = turns.map((t) => ({
      role: t.role === 'user' ? 'user' : 'model',
      parts: [{ text: t.text }],
    }));
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature,
        ...(o.maxTokens ? { maxOutputTokens: o.maxTokens } : {}),
      },
    };
    if (o.system?.trim()) body.system_instruction = { parts: [{ text: o.system.trim() }] };
    return {
      url,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': o.key.trim() },
      body: JSON.stringify(body),
      timeoutMs,
    };
  }

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  if (o.system?.trim()) messages.push({ role: 'system', content: o.system.trim() });
  for (const t of turns) messages.push({ role: t.role === 'user' ? 'user' : 'assistant', content: t.text });
  const body: Record<string, unknown> = {
    model: o.model.trim(),
    messages,
    temperature,
    stream: o.stream,
  };
  if (o.maxTokens) body.max_tokens = o.maxTokens;

  if (o.provider === 'groq') {
    return {
      url: 'https://api.groq.com/openai/v1/chat/completions',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${o.key.trim()}` },
      body: JSON.stringify(body),
      timeoutMs,
    };
  }

  return {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${o.key.trim()}`,
      'HTTP-Referer': 'https://github.com/akashtyagi534-tech/vani',
      'X-Title': 'Vani',
    },
    body: JSON.stringify(body),
    timeoutMs,
  };
}

function rawContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        const p = asObj(part);
        return p && typeof p.text === 'string' ? p.text : '';
      })
      .join('');
  }
  return '';
}

function geminiPartsText(candidate: Json | null): string {
  const content = asObj(candidate?.content);
  return asArr(content?.parts)
    .map((p) => {
      const part = asObj(p);
      // Skip "thought" summaries emitted by thinking models — only show the actual answer.
      return part && part.thought !== true && typeof part.text === 'string' ? part.text : '';
    })
    .join('');
}

/** Extract the assistant text from a full (non-streaming) provider response. */
export function extractFullText(provider: ProviderId, json: unknown): string {
  const root = asObj(json);
  if (!root) return '';
  if (provider === 'gemini') return geminiPartsText(asObj(asArr(root.candidates)[0])).trim();
  const choice = asObj(asArr(root.choices)[0]);
  return rawContentText(asObj(choice?.message)?.content).trim();
}

/** Extract one streaming delta. Whitespace is preserved exactly as sent by the provider. */
export function extractStreamDelta(provider: ProviderId, json: unknown): string {
  const root = asObj(json);
  if (!root) return '';
  if (provider === 'gemini') return geminiPartsText(asObj(asArr(root.candidates)[0]));
  const choice = asObj(asArr(root.choices)[0]);
  return rawContentText(asObj(choice?.delta)?.content);
}

function statusFromErrorCode(code: unknown): number | null {
  if (typeof code === 'number' && code >= 400 && code <= 599) return code;
  if (typeof code !== 'string') return null;
  switch (code.toUpperCase()) {
    case 'RESOURCE_EXHAUSTED':
      return 429;
    case 'UNAUTHENTICATED':
      return 401;
    case 'PERMISSION_DENIED':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'INVALID_ARGUMENT':
    case 'FAILED_PRECONDITION':
      return 400;
    case 'INTERNAL':
    case 'UNAVAILABLE':
      return 500;
    default:
      return null;
  }
}

/**
 * Some providers report errors inside an HTTP 200 payload or SSE data event. Returns the
 * equivalent HTTP status when the payload carries an error object, otherwise null.
 */
export function providerErrorStatus(json: unknown): number | null {
  const root = asObj(json);
  if (!root) return null;
  const errObj = asObj(root.error);
  if (errObj) {
    return statusFromErrorCode(errObj.code) ?? statusFromErrorCode(errObj.status) ?? 400;
  }
  if (typeof root.error === 'string' && root.error.trim()) return 400;
  return null;
}

/** Gemini safety / policy blocks arrive as a normal response with promptFeedback or finishReason. */
export function providerSafetyError(provider: ProviderId, json: unknown): AiError | null {
  if (provider !== 'gemini') return null;
  const root = asObj(json);
  if (!root) return null;
  const feedback = asObj(root.promptFeedback);
  const block = typeof feedback?.blockReason === 'string' ? feedback.blockReason : '';
  if (block) {
    return new AiError(
      'safety',
      `Gemini ne ye request safety policy (${block}) ki wajah se block kar di. Sawal thoda badal kar try karo.`,
    );
  }
  const candidate = asObj(asArr(root.candidates)[0]);
  const finish = typeof candidate?.finishReason === 'string' ? candidate.finishReason : '';
  if (finish && finish !== 'STOP' && finish !== 'MAX_TOKENS') {
    return new AiError(
      'safety',
      `Gemini ne jawab safety policy (${finish}) ki wajah se rok diya. Sawal alag tarah se poochho.`,
    );
  }
  return null;
}

/** Throws a clear AiError if a response payload (full or one SSE event) carries an error. */
export function checkPayloadError(
  json: unknown,
  provider: ProviderId,
  providerName: string,
  isWeb: boolean,
): void {
  const status = providerErrorStatus(json);
  if (status !== null) {
    const root = asObj(json);
    const detail = root ? compactDetail(JSON.stringify(root)) : undefined;
    throw statusToAiError(status, JSON.stringify({ error: { message: detail } }), null, providerName, isWeb);
  }
  const safety = providerSafetyError(provider, json);
  if (safety) throw safety;
}
