/**
 * Extended OpenAI-compatible AI providers (OpenAI, DeepSeek, Local/Ollama/Custom)
 * keeping core ProviderId ('gemini' | 'groq' | 'openrouter') fully backward-compatible.
 * API keys are NEVER hardcoded and live only inside VaniSecure (Android Keystore).
 */
import type { HttpTransport } from './transport';
import { getTransport } from './transport';
import type { ChatTurn } from './providers';
import { estimateTokens, recordAiUsage } from './usage';

export type ExtendedProviderId = 'openai' | 'deepseek' | 'custom';

export type ExtendedProviderSpec = {
  id: ExtendedProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
};

export const EXTENDED_PROVIDERS: Record<ExtendedProviderId, ExtendedProviderSpec> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
    requiresKey: true,
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    requiresKey: true,
  },
  custom: {
    id: 'custom',
    label: 'Local / Custom (OpenAI API)',
    baseUrl: 'http://127.0.0.1:11434/v1/chat/completions',
    defaultModel: 'llama3.2',
    models: ['llama3.2', 'qwen2.5:3b', 'gemma3:4b'],
    requiresKey: false,
  },
};

export async function callExtendedProvider(opts: {
  provider: ExtendedProviderId;
  baseUrl?: string;
  key?: string;
  model?: string;
  messages: ChatTurn[];
  system?: string;
  temperature?: number;
  transport?: HttpTransport;
}): Promise<{ ok: boolean; text?: string; error?: string; status?: number }> {
  const spec = EXTENDED_PROVIDERS[opts.provider];
  const url = (opts.baseUrl?.trim() || spec.baseUrl);
  if (spec.requiresKey && !(opts.key ?? '').trim()) {
    return { ok: false, error: `${spec.label} API key saved nahi hai.` };
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if ((opts.key ?? '').trim()) headers.Authorization = `Bearer ${opts.key!.trim()}`;

  const msgs: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  if (opts.system?.trim()) msgs.push({ role: 'system', content: opts.system.trim() });
  for (const m of opts.messages) {
    if (!m.text.trim()) continue;
    msgs.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text.trim() });
  }
  const promptEst = estimateTokens((opts.system ?? '') + ' ' + msgs.map((m) => m.content).join(' '));
  try {
    const res = await (opts.transport ?? getTransport()).request({
      url,
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: opts.model?.trim() || spec.defaultModel,
        messages: msgs,
        temperature: opts.temperature ?? 0.7,
        stream: false,
      }),
      timeoutMs: 45_000,
    });
    if (res.status < 200 || res.status >= 300) {
      const error = `${spec.label} HTTP ${res.status}`;
      recordAiUsage({ provider: opts.provider, ok: false, promptTokens: promptEst, error });
      return { ok: false, status: res.status, error };
    }
    const parsed = JSON.parse(res.body) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = parsed.choices?.[0]?.message?.content?.trim() ?? '';
    recordAiUsage({
      provider: opts.provider,
      ok: Boolean(text),
      promptTokens: parsed.usage?.prompt_tokens ?? promptEst,
      completionTokens: parsed.usage?.completion_tokens ?? estimateTokens(text),
      error: text ? undefined : 'Empty reply received.',
    });
    return text ? { ok: true, text, status: res.status } : { ok: false, error: 'Empty reply received.' };
  } catch (err) {
    const error = err instanceof Error ? err.message : `${spec.label} request failed.`;
    recordAiUsage({ provider: opts.provider, ok: false, offline: /offline|network|failed to fetch/i.test(error), promptTokens: promptEst, error });
    return { ok: false, error };
  }
}
