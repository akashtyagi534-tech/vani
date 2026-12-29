/**
 * Local per-provider AI usage & token monitor (zero secrets, persistent).
 * Tracks requests, errors, retries, offline blocks, and prompt/completion token
 * counts (real API usage when reported, else ~4 chars/token estimate).
 */
export type UsageProviderId = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'deepseek' | 'custom';

export type ProviderUsageStats = {
  requests: number;
  errors: number;
  offlineBlocked: number;
  promptTokens: number;
  completionTokens: number;
  lastUsedAt: number | null;
  lastError: string | null;
};

export type UsageLedger = Record<UsageProviderId, ProviderUsageStats>;

export const USAGE_STORAGE_KEY = 'vani.ai.usage.v1';

const ALL_IDS: UsageProviderId[] = ['gemini', 'groq', 'openrouter', 'openai', 'deepseek', 'custom'];

function emptyEntry(): ProviderUsageStats {
  return {
    requests: 0,
    errors: 0,
    offlineBlocked: 0,
    promptTokens: 0,
    completionTokens: 0,
    lastUsedAt: null,
    lastError: null,
  };
}

export function emptyUsageLedger(): UsageLedger {
  return {
    gemini: emptyEntry(),
    groq: emptyEntry(),
    openrouter: emptyEntry(),
    openai: emptyEntry(),
    deepseek: emptyEntry(),
    custom: emptyEntry(),
  };
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function estimateTokens(text: string): number {
  const s = (text || '').trim();
  if (!s) return 0;
  return Math.max(1, Math.ceil(s.length / 4));
}

export function loadUsageLedger(storage: Storage | null = safeStorage()): UsageLedger {
  const base = emptyUsageLedger();
  if (!storage) return base;
  try {
    const raw = storage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Record<UsageProviderId, Partial<ProviderUsageStats>>>;
    for (const id of ALL_IDS) {
      const e = parsed[id];
      if (!e || typeof e !== 'object') continue;
      base[id] = {
        requests: typeof e.requests === 'number' && Number.isFinite(e.requests) ? Math.max(0, Math.round(e.requests)) : 0,
        errors: typeof e.errors === 'number' && Number.isFinite(e.errors) ? Math.max(0, Math.round(e.errors)) : 0,
        offlineBlocked: typeof e.offlineBlocked === 'number' && Number.isFinite(e.offlineBlocked) ? Math.max(0, Math.round(e.offlineBlocked)) : 0,
        promptTokens: typeof e.promptTokens === 'number' && Number.isFinite(e.promptTokens) ? Math.max(0, Math.round(e.promptTokens)) : 0,
        completionTokens: typeof e.completionTokens === 'number' && Number.isFinite(e.completionTokens) ? Math.max(0, Math.round(e.completionTokens)) : 0,
        lastUsedAt: typeof e.lastUsedAt === 'number' && Number.isFinite(e.lastUsedAt) ? e.lastUsedAt : null,
        lastError: typeof e.lastError === 'string' ? e.lastError.slice(0, 160) : null,
      };
    }
  } catch {
    /* corrupt ledger resets cleanly */
  }
  return base;
}

export function recordAiUsage(
  event: {
    provider: UsageProviderId;
    ok: boolean;
    offline?: boolean;
    promptTokens?: number;
    completionTokens?: number;
    error?: string;
    at?: number;
  },
  storage: Storage | null = safeStorage(),
): UsageLedger {
  const ledger = loadUsageLedger(storage);
  const entry = ledger[event.provider];
  entry.requests += 1;
  entry.lastUsedAt = event.at ?? Date.now();
  if (event.promptTokens && event.promptTokens > 0) entry.promptTokens += Math.round(event.promptTokens);
  if (event.completionTokens && event.completionTokens > 0) entry.completionTokens += Math.round(event.completionTokens);
  if (!event.ok) {
    entry.errors += 1;
    if (event.offline) entry.offlineBlocked += 1;
    if (event.error) entry.lastError = event.error.slice(0, 160);
  }
  if (storage) {
    try {
      storage.setItem(USAGE_STORAGE_KEY, JSON.stringify(ledger));
    } catch {
      /* ignore quota errors */
    }
  }
  return ledger;
}

export function resetUsageLedger(storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(USAGE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function summarizeUsage(ledger: UsageLedger = loadUsageLedger()): {
  totalRequests: number;
  totalErrors: number;
  totalTokens: number;
} {
  let totalRequests = 0;
  let totalErrors = 0;
  let totalTokens = 0;
  for (const id of ALL_IDS) {
    totalRequests += ledger[id].requests;
    totalErrors += ledger[id].errors;
    totalTokens += ledger[id].promptTokens + ledger[id].completionTokens;
  }
  return { totalRequests, totalErrors, totalTokens };
}
