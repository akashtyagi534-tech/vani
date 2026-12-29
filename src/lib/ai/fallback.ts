import { PROVIDER_IDS, type ProviderId } from './catalog';

export type FallbackCandidate = { provider: ProviderId; key: string };

/** Lightweight non-reversible FNV-1a key fingerprint so updating a key automatically un-skips a 402 provider without storing raw secrets. */
function keyFingerprint(key: string): string {
  const s = key.trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

// Session-only set of `${provider}:${keyFingerprint}` entries that returned HTTP 402 / insufficient credits.
const exhaustedCredits = new Set<string>();

export function markProviderCreditsExhausted(provider: ProviderId, key: string): void {
  const k = key.trim();
  if (!k) return;
  exhaustedCredits.add(`${provider}:${keyFingerprint(k)}`);
}

export function isProviderCreditsExhausted(provider: ProviderId, key: string): boolean {
  const k = key.trim();
  if (!k) return false;
  return exhaustedCredits.has(`${provider}:${keyFingerprint(k)}`);
}

export function clearProviderCreditsExhausted(provider: ProviderId): void {
  const prefix = `${provider}:`;
  for (const entry of Array.from(exhaustedCredits)) {
    if (entry.startsWith(prefix)) exhaustedCredits.delete(entry);
  }
}

export function resetCreditsExhaustedForTests(): void {
  exhaustedCredits.clear();
}

/**
 * Returns an ordered failover chain starting with `primary`, followed by any other
 * core providers that have a non-empty user-supplied API key in secure storage.
 * Providers that returned HTTP 402 / insufficient credits for the current key are
 * hard-skipped for the rest of the session until the user updates their key.
 */
export function buildFallbackChain(
  primary: ProviderId,
  secrets: Partial<Record<ProviderId, string>>,
): FallbackCandidate[] {
  const ordered: ProviderId[] = [primary, ...PROVIDER_IDS.filter((p) => p !== primary)];
  const out: FallbackCandidate[] = [];
  for (const p of ordered) {
    const k = (secrets[p] ?? '').trim();
    if (!k) continue;
    if (isProviderCreditsExhausted(p, k)) continue;
    out.push({ provider: p, key: k });
  }
  return out;
}

/** Transient / quota / billing error codes eligible for automatic provider fallback. */
export function isFallbackEligibleError(code?: string): boolean {
  return (
    code === 'rate_limit'
    || code === 'server'
    || code === 'timeout'
    || code === 'network'
    || code === 'billing'
    || code === 'credits'
  );
}
