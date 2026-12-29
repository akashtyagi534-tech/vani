import { sha256Hex } from './sha256';

/**
 * Real in-app lock helpers (Maya-style "App Lock" flow, clean-room Vani implementation).
 *
 * Security model:
 *  - The PIN is never stored in plain text. Only a random salt + iterated SHA-256 digest live in
 *    app state; the legacy `applock.pin` plaintext value is cleared on save / hydration.
 *  - Session unlock is kept in sessionStorage so a cold start always asks for the PIN again,
 *    and is cleared whenever the app goes to the background (if "lock on background" is ON).
 *  - Brute force is throttled: after MAX_PIN_ATTEMPTS wrong tries the keypad locks for 30 s.
 *  - Optional 3×3 pattern unlock stores only its own random salt + iterated digest (domain
 *    separated from PIN hashes); the drawn node sequence is never persisted.
 */

export const PIN_MIN = 4;
export const PIN_MAX = 6;
export const MAX_PIN_ATTEMPTS = 5;
export const LOCKOUT_MS = 30_000;
export const PIN_HASH_ROUNDS = 400;

export const PATTERN_GRID = 9;
export const PATTERN_MIN = 4;
export const PATTERN_MAX = PATTERN_GRID;
export const PATTERN_HASH_ROUNDS = PIN_HASH_ROUNDS;

export const PATTERN_SALT_KEY = 'applock.patternSalt';
export const PATTERN_HASH_KEY = 'applock.patternHash';

export const PIN_SALT_KEY = 'applock.pinSalt';
export const PIN_HASH_KEY = 'applock.pinHash';
export const PIN_LENGTH_KEY = 'applock.pinLength';
export const FAILED_ATTEMPTS_KEY = 'applock.failedAttempts';
export const LOCK_UNTIL_KEY = 'applock.lockUntil';
export const LEGACY_PLAIN_PIN_KEY = 'applock.pin';
export const SESSION_KEY = 'vani.applock.session';
export const LOCK_EVENT = 'vani:applock-lock';
export const UNLOCK_EVENT = 'vani:applock-unlock';

export type LockableState = {
  flags: Record<string, boolean>;
  values: Record<string, string | number>;
};

export function normalisePin(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_MAX);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

/** 128-bit hex salt from crypto.getRandomValues when present, Math.random otherwise. */
export function makeSalt(): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis.crypto as Crypto | undefined) : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = '';
  while (out.length < 32) out += Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return out.slice(0, 32);
}

/** Iterated salted SHA-256. Deterministic across JS runtimes (pure TS, no WebCrypto). */
export function hashPin(pin: string, salt: string): string {
  let digest = `${salt}:${pin}`;
  for (let round = 0; round < PIN_HASH_ROUNDS; round += 1) {
    digest = sha256Hex(`${salt}:${round}:${digest}`);
  }
  return digest;
}

export function verifyPin(pin: string, salt: string, expectedHash: string): boolean {
  if (!isValidPin(pin) || !salt || !expectedHash) return false;
  const actual = hashPin(pin, salt);
  if (actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  return diff === 0;
}

export function hasAppLockPin(data: Pick<LockableState, 'values'>): boolean {
  const hash = data.values[PIN_HASH_KEY];
  const salt = data.values[PIN_SALT_KEY];
  return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) && typeof salt === 'string' && salt.length >= 8;
}

/** Normalise a drawn 3×3 pattern: keep integers 0..8, drop repeats, cap at 9 nodes. */
export function normalisePattern(input: readonly number[] | string): number[] {
  const raw: readonly (number | string)[] = typeof input === 'string' ? input.split(/[^0-9]+/) : input;
  const out: number[] = [];
  for (const item of raw) {
    const node = typeof item === 'number' ? item : Number(item);
    if (!Number.isInteger(node) || node < 0 || node >= PATTERN_GRID) continue;
    if (out.includes(node)) continue;
    out.push(node);
    if (out.length >= PATTERN_MAX) break;
  }
  return out;
}

export function isValidPattern(nodes: readonly number[]): boolean {
  if (nodes.length < PATTERN_MIN || nodes.length > PATTERN_MAX) return false;
  const seen = new Set<number>();
  for (const node of nodes) {
    if (!Number.isInteger(node) || node < 0 || node >= PATTERN_GRID || seen.has(node)) return false;
    seen.add(node);
  }
  return true;
}

/** Iterated salted SHA-256 over the node sequence, domain-separated from PIN hashes. */
export function hashPattern(nodes: readonly number[], salt: string): string {
  let digest = `pattern:${salt}:${nodes.join('-')}`;
  for (let round = 0; round < PATTERN_HASH_ROUNDS; round += 1) {
    digest = sha256Hex(`pattern:${salt}:${round}:${digest}`);
  }
  return digest;
}

export function verifyPattern(nodes: readonly number[], salt: string, expectedHash: string): boolean {
  if (!isValidPattern(nodes) || !salt || !expectedHash) return false;
  const actual = hashPattern(nodes, salt);
  if (actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  return diff === 0;
}

export function hasAppLockPattern(data: Pick<LockableState, 'values'>): boolean {
  const hash = data.values[PATTERN_HASH_KEY];
  const salt = data.values[PATTERN_SALT_KEY];
  return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) && typeof salt === 'string' && salt.length >= 8;
}

export function hasAppLockCredential(data: Pick<LockableState, 'values'>): boolean {
  return hasAppLockPin(data) || hasAppLockPattern(data);
}

export function isAppLockArmed(data: LockableState): boolean {
  return Boolean(data.flags['safety.appLock']) && hasAppLockCredential(data);
}

export function pinLength(data: Pick<LockableState, 'values'>): number {
  const raw = Number(data.values[PIN_LENGTH_KEY]);
  return Number.isInteger(raw) && raw >= PIN_MIN && raw <= PIN_MAX ? raw : PIN_MIN;
}

export function lockoutRemainingMs(data: Pick<LockableState, 'values'>, now = Date.now()): number {
  const until = Number(data.values[LOCK_UNTIL_KEY]);
  if (!Number.isFinite(until) || until <= now) return 0;
  return Math.min(LOCKOUT_MS, until - now);
}

export function failedAttempts(data: Pick<LockableState, 'values'>): number {
  const raw = Number(data.values[FAILED_ATTEMPTS_KEY]);
  return Number.isFinite(raw) && raw > 0 ? Math.min(MAX_PIN_ATTEMPTS, Math.floor(raw)) : 0;
}

export type WrongPinOutcome = {
  failed: number;
  lockUntil: number;
  attemptsLeft: number;
  lockedOut: boolean;
};

/** Pure brute-force throttle: 5th consecutive miss triggers a 30 s lockout and resets the counter. */
export function registerWrongPin(previousFailed: number, now = Date.now()): WrongPinOutcome {
  const failed = Math.max(0, Math.min(MAX_PIN_ATTEMPTS - 1, Math.floor(previousFailed))) + 1;
  if (failed >= MAX_PIN_ATTEMPTS) {
    return { failed: 0, lockUntil: now + LOCKOUT_MS, attemptsLeft: 0, lockedOut: true };
  }
  return { failed, lockUntil: 0, attemptsLeft: MAX_PIN_ATTEMPTS - failed, lockedOut: false };
}

export function markSessionUnlocked(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_KEY, '1');
  } catch {
    /* storage unavailable — the gate keeps its in-memory unlocked state */
  }
}

export function clearSessionUnlock(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function isSessionUnlocked(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/** Mark this session as unlocked (after PIN setup / biometric / correct PIN) and tell the gate. */
export function announceUnlock(): void {
  markSessionUnlocked();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(UNLOCK_EVENT));
}

/** Lock right now (clears the session flag) and tell the gate to show the lock screen. */
export function requestLock(): void {
  clearSessionUnlock();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCK_EVENT));
}
