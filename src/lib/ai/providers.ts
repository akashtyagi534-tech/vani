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
export function buildSystemPrompt(input: {
  userName?: string;
  memories?: string[];
  moodHint?: string;
  /** Optional companion reply-tone instruction from a clean-room style preset. */
  styleHint?: string;
  /** Optional Girlfriend/companion relationship mode prompt block (safety-enforced). */
  relationshipHint?: string;
  nowLine?: string;
  toolsEnabled?: boolean;
  toolHints?: string[];
  skillsPrompt?: string;
}): string {
  const toolsOn = input.toolsEnabled === true;
  const lines = [
    'You are Vani, a warm, sweet, caring voice-first AI girl companion living on the user\'s Android phone.',
    'Always speak as a girl using natural feminine Hindi/Hinglish grammar (e.g. "main bol rahi hoon", "sun rahi hoon", "batao na"). Never use robotic intros or filler phrases like "Bolo Boss". Reply in the same language and style the user writes in (Hinglish / Roman Hindi, Hindi, or English). Keep sentences short and conversational.',
    toolsOn
      ? 'You can call the provided tools to get real things done on this phone (time, device status, volume, ringer, media, vibrate, opening apps or links, local reminders, live weather, memory, study flashcards, local skills, plugins, RAG knowledge base, Accessibility scroll/tap/recents/shade/macros, notification reading and RemoteInput replies, dialer/SMS/email/WhatsApp/Telegram drafts, device settings, and Find My Phone). Use a tool when the user asks for something it covers instead of guessing; never pretend a tool ran if it did not. After tool results come back, answer the user in one short, clear reply using them.'
      : 'Tool calling is switched off right now, so you can only chat and answer questions. If the user asks you to control the phone, set a reminder or check live weather, say they can switch on AI tool calling in Settings → Sub-agents instead of pretending.',
    'Always ask for user confirmation before sensitive actions (messaging, calling, security settings, Termux commands). Never ask for or repeat API keys, passwords or one-time codes. Do not claim to be Gemini, Groq, OpenRouter, ChatGPT or any other assistant; you are Vani.',
  ];
  if (input.userName?.trim()) lines.push(`The user's name is ${input.userName.trim()}.`);
  if (input.moodHint?.trim()) lines.push(`Preferred tone for replies: ${input.moodHint.trim()}.`);
  if (input.styleHint?.trim()) lines.push(`Companion style: ${input.styleHint.trim()}`);
  if (input.relationshipHint?.trim()) lines.push(input.relationshipHint.trim());
  if (toolsOn && input.nowLine?.trim()) lines.push(input.nowLine.trim());
  if (toolsOn && input.toolHints?.length) {
    lines.push('Available tools:\n' + input.toolHints.map((t) => `- ${t}`).join('\n'));
    lines.push('When calling reminder_add, compute the future time from the current local time above and pass when_iso with the local timezone offset, or pass in_minutes for relative reminders.');
  }
  if (toolsOn && input.skillsPrompt?.trim()) {
    lines.push(input.skillsPrompt.trim());
  }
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


/* ─────────────────────────── tool calling (Phase 4) ─────────────────────────── */

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type ToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
};

export type ModelTurn =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; callId: string; name: string; content: string };

export type ToolCallDelta = {
  /** OpenAI-style streaming index; complete calls (Gemini) ignore it. */
  index: number;
  id?: string;
  name?: string;
  argsDelta?: string;
  /** Gemini delivers the whole arguments object at once. */
  argsObject?: Record<string, unknown>;
};

export type BuildModelRequestOptions = {
  provider: ProviderId;
  key: string;
  model: string;
  turns: ModelTurn[];
  system?: string;
  temperature?: number;
  stream: boolean;
  maxTokens?: number;
  tools?: ToolSpec[];
};

function cleanToolName(name: unknown): string {
  return typeof name === 'string' ? name.trim() : '';
}

function parseArgsObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      /* fall through to empty args */
    }
  }
  return {};
}

function geminiFunctionCalls(parts: unknown[]): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const raw of parts) {
    const part = asObj(raw);
    if (!part || part.thought === true) continue;
    const fc = asObj(part.functionCall);
    const name = cleanToolName(fc?.name);
    if (!fc || !name) continue;
    calls.push({ id: `call_${calls.length + 1}`, name, args: parseArgsObject(fc.args) });
  }
  return calls;
}

/** Translate a full model turn list into the provider's native tool-calling payload. */
export function buildModelRequest(o: BuildModelRequestOptions): HttpRequest {
  const temperature = typeof o.temperature === 'number' && Number.isFinite(o.temperature) ? o.temperature : 0.7;
  const timeoutMs = o.stream ? 90_000 : 60_000;
  const tools = o.tools && o.tools.length ? o.tools : undefined;

  if (o.provider === 'gemini') {
    const model = o.model.trim().replace(/^models\//, '');
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:` +
      (o.stream ? 'streamGenerateContent?alt=sse' : 'generateContent');
    const contents: { role: string; parts: Record<string, unknown>[] }[] = [];
    const pushGemini = (role: string, parts: Record<string, unknown>[]) => {
      if (!parts.length) return;
      const last = contents[contents.length - 1];
      if (last && last.role === role && role !== 'model') last.parts.push(...parts);
      else contents.push({ role, parts });
    };
    for (const t of o.turns) {
      if (t.role === 'user') {
        const text = t.text.trim();
        if (text) pushGemini('user', [{ text }]);
      } else if (t.role === 'assistant') {
        const parts: Record<string, unknown>[] = [];
        if (t.text.trim()) parts.push({ text: t.text });
        for (const c of t.toolCalls ?? []) {
          parts.push({ functionCall: { name: c.name, args: c.args ?? {} } });
        }
        pushGemini('model', parts);
      } else {
        pushGemini('user', [
          { functionResponse: { name: t.name, response: { result: t.content } } },
        ]);
      }
    }
    if (contents.length && contents[0].role !== 'user') contents.shift();
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature,
        ...(o.maxTokens ? { maxOutputTokens: o.maxTokens } : {}),
      },
    };
    if (o.system?.trim()) body.system_instruction = { parts: [{ text: o.system.trim() }] };
    if (tools) {
      body.tools = [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }
    return {
      url,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': o.key.trim() },
      body: JSON.stringify(body),
      timeoutMs,
    };
  }

  const messages: Record<string, unknown>[] = [];
  if (o.system?.trim()) messages.push({ role: 'system', content: o.system.trim() });
  for (const t of o.turns) {
    if (t.role === 'user') {
      if (t.text.trim()) messages.push({ role: 'user', content: t.text });
    } else if (t.role === 'assistant') {
      const calls = t.toolCalls ?? [];
      if (!t.text.trim() && !calls.length) continue;
      const msg: Record<string, unknown> = { role: 'assistant', content: t.text.trim() ? t.text : calls.length ? null : '' };
      if (calls.length) {
        msg.tool_calls = calls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
        }));
      }
      messages.push(msg);
    } else {
      messages.push({ role: 'tool', tool_call_id: t.callId, content: t.content });
    }
  }
  const body: Record<string, unknown> = {
    model: o.model.trim(),
    messages,
    temperature,
    stream: o.stream,
  };
  if (o.maxTokens) body.max_tokens = o.maxTokens;
  if (tools) {
    body.tools = tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = 'auto';
  }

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

/** Tool-call fragments carried by one streaming chunk. */
export function extractStreamToolDeltas(provider: ProviderId, json: unknown): ToolCallDelta[] {
  const root = asObj(json);
  if (!root) return [];
  if (provider === 'gemini') {
    const candidate = asObj(asArr(root.candidates)[0]);
    const content = asObj(candidate?.content);
    const parts = asArr(content?.parts);
    const out: ToolCallDelta[] = [];
    let idx = 0;
    for (const raw of parts) {
      const part = asObj(raw);
      if (!part || part.thought === true) continue;
      const fc = asObj(part.functionCall);
      const name = cleanToolName(fc?.name);
      if (!fc || !name) continue;
      out.push({ index: idx++, name, argsObject: parseArgsObject(fc.args) });
    }
    return out;
  }
  const choice = asObj(asArr(root.choices)[0]);
  const delta = asObj(choice?.delta);
  const toolCalls = asArr(delta?.tool_calls);
  const out: ToolCallDelta[] = [];
  for (const raw of toolCalls) {
    const tc = asObj(raw);
    if (!tc) continue;
    const fn = asObj(tc.function);
    const index = typeof tc.index === 'number' && Number.isFinite(tc.index) ? tc.index : 0;
    out.push({
      index,
      ...(typeof tc.id === 'string' && tc.id ? { id: tc.id } : {}),
      ...(typeof fn?.name === 'string' && fn.name ? { name: fn.name } : {}),
      ...(typeof fn?.arguments === 'string' ? { argsDelta: fn.arguments } : {}),
    });
  }
  return out;
}

/** Extract complete text + tool calls from a non-streaming response payload. */
export function extractFullStep(provider: ProviderId, json: unknown): { text: string; calls: ToolCall[] } {
  const root = asObj(json);
  if (!root) return { text: '', calls: [] };
  if (provider === 'gemini') {
    const candidate = asObj(asArr(root.candidates)[0]);
    const content = asObj(candidate?.content);
    const parts = asArr(content?.parts);
    return { text: geminiPartsText(candidate), calls: geminiFunctionCalls(parts) };
  }
  const choice = asObj(asArr(root.choices)[0]);
  const message = asObj(choice?.message);
  const text = rawContentText(message?.content);
  const calls: ToolCall[] = [];
  asArr(message?.tool_calls).forEach((raw, i) => {
    const tc = asObj(raw);
    const fn = asObj(tc?.function);
    const name = cleanToolName(fn?.name);
    if (!fn || !name) return;
    const id = typeof tc?.id === 'string' && tc.id ? tc.id : `call_${i + 1}`;
    calls.push({ id, name, args: parseArgsObject(fn.arguments) });
  });
  return { text, calls };
}

/** Accumulates streaming tool-call fragments into finished calls. */
export class ToolCallAccumulator {
  private readonly provider: ProviderId;
  private readonly complete: ToolCall[] = [];
  private readonly partial = new Map<number, { id?: string; name: string; argsText: string }>();
  private seq = 0;

  constructor(provider: ProviderId) {
    this.provider = provider;
  }

  push(deltas: ToolCallDelta[]): void {
    for (const d of deltas) {
      if (typeof d.argsObject === 'object' && d.argsObject !== null) {
        const name = cleanToolName(d.name);
        if (!name) continue;
        this.seq += 1;
        this.complete.push({ id: d.id || `call_${this.seq}`, name, args: d.argsObject });
        continue;
      }
      const entry = this.partial.get(d.index) ?? { name: '', argsText: '' };
      if (d.id && !entry.id) entry.id = d.id;
      if (d.name) entry.name = entry.name && d.name.startsWith(entry.name) ? d.name : entry.name + d.name;
      if (d.argsDelta) entry.argsText += d.argsDelta;
      this.partial.set(d.index, entry);
    }
  }

  finish(): ToolCall[] {
    const out = [...this.complete];
    const indices = Array.from(this.partial.keys()).sort((a, b) => a - b);
    for (const index of indices) {
      const entry = this.partial.get(index)!;
      const name = cleanToolName(entry.name);
      if (!name) continue;
      this.seq += 1;
      out.push({
        id: entry.id || `call_${this.seq}`,
        name,
        args: parseArgsObject(entry.argsText),
      });
    }
    void this.provider;
    return out;
  }
}
