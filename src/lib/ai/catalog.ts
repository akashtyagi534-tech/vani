export type ProviderId = 'gemini' | 'groq' | 'openrouter';

export const PROVIDER_IDS: readonly ProviderId[] = ['gemini', 'groq', 'openrouter'] as const;

export function isProviderId(value: unknown): value is ProviderId {
  return value === 'gemini' || value === 'groq' || value === 'openrouter';
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
};

export type ModelOption = { id: string; label: string; note?: string };

/**
 * Curated starting models per provider. Users are never locked to this list — a custom
 * model ID can be typed in Brain & Providers or the Chat model picker.
 */
export const PINNED_GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'] as const;

export const MODEL_CATALOG: Record<ProviderId, ModelOption[]> = {
  gemini: [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Pinned)', note: 'Default · Fast · Free tier' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', note: 'Lightest · fastest' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Smartest · slower' },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', note: 'Stable fallback' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B', note: 'Best all-round' },
    { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant', note: 'Fastest' },
    { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', note: 'Reasoning' },
    { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', note: 'Light reasoning' },
    { id: 'qwen/qwen3-32b', label: 'Qwen3 32B', note: 'Multilingual' },
  ],
  openrouter: [
    { id: 'openrouter/auto', label: 'OpenRouter Auto', note: 'Auto picks a model' },
    { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'via OpenRouter' },
    { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat', note: 'Strong Hinglish' },
    { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B', note: 'Open weights' },
    { id: 'qwen/qwen3-coder:free', label: 'Qwen3 Coder (free)', note: 'Free tier model' },
  ],
};

export function defaultModel(provider: ProviderId): string {
  return MODEL_CATALOG[provider][0]?.id ?? '';
}

/** Resolve the model to use: per-provider override when set, otherwise the first catalog entry. */
export function resolveModel(models: Partial<Record<ProviderId, string>> | undefined, provider: ProviderId): string {
  const custom = models?.[provider]?.trim();
  return custom ? custom : defaultModel(provider);
}

export function cleanModelId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 160) : '';
}
