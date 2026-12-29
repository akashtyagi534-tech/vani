import { PROVIDER_IDS, type ProviderId } from './catalog';

export type FallbackCandidate = { provider: ProviderId; key: string };

/**
 * Returns an ordered failover chain starting with `primary`, followed by any other
 * core providers that have a non-empty user-supplied API key in secure storage.
 */
export function buildFallbackChain(
  primary: ProviderId,
  secrets: Partial<Record<ProviderId, string>>,
): FallbackCandidate[] {
  const ordered: ProviderId[] = [primary, ...PROVIDER_IDS.filter((p) => p !== primary)];
  const out: FallbackCandidate[] = [];
  for (const p of ordered) {
    const k = (secrets[p] ?? '').trim();
    if (k) out.push({ provider: p, key: k });
  }
  return out;
}

/** Transient / quota error codes eligible for automatic provider fallback. */
export function isFallbackEligibleError(code?: string): boolean {
  return code === 'rate_limit' || code === 'server' || code === 'timeout' || code === 'network' || code === 'credits';
}
