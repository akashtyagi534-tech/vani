import type { Secrets } from '../store/state';
import { PROVIDER_IDS, type ProviderId } from './ai/catalog';
import { isNativeAndroid, VaniSecure } from './native';

export type SecretBackend = 'android-keystore' | 'browser-local';

/** LocalStorage key used only by the browser / jsdom fallback driver (never on Android). */
export const WEB_SECRETS_KEY = 'vani.secrets.v1';
const NATIVE_PREFIX = 'apikey.';

export interface SecretDriver {
  backend: SecretBackend;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function emptySecrets(): Secrets {
  return { gemini: '', groq: '', openrouter: '' };
}

/**
 * Browser/jsdom fallback driver. Used for `pnpm dev`, desktop preview and tests only — the
 * Android build always selects the Keystore-backed native driver.
 */
export function createWebDriver(storage?: Storage): SecretDriver {
  let memory: Record<string, string> = {};
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);

  const read = (): Record<string, string> => {
    if (!store) return memory;
    try {
      const raw = store.getItem(WEB_SECRETS_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    } catch {
      return {};
    }
  };

  const write = (data: Record<string, string>) => {
    if (!store) {
      memory = { ...data };
      return;
    }
    try {
      if (Object.keys(data).length === 0) store.removeItem(WEB_SECRETS_KEY);
      else store.setItem(WEB_SECRETS_KEY, JSON.stringify(data));
    } catch {
      memory = { ...data };
    }
  };

  return {
    backend: 'browser-local',
    async get(key) {
      return read()[key] ?? null;
    },
    async set(key, value) {
      const data = read();
      data[key] = value;
      write(data);
    },
    async remove(key) {
      const data = read();
      if (!(key in data)) return;
      delete data[key];
      write(data);
    },
  };
}

function nativeError(err: unknown): Error {
  const e = (err ?? {}) as { message?: string; code?: string };
  return new Error(e.message || e.code || 'Android secure storage unavailable');
}

/**
 * Android driver: AES-256-GCM encryption/decryption happens inside VaniSecurePlugin using a
 * non-exportable key held by the Android Keystore. Only ciphertext touches SharedPreferences.
 */
export function createNativeDriver(plugin = VaniSecure): SecretDriver {
  return {
    backend: 'android-keystore',
    async get(key) {
      try {
        const res = await plugin.get({ key });
        return typeof res?.value === 'string' && res.value.length > 0 ? res.value : null;
      } catch (err) {
        throw nativeError(err);
      }
    },
    async set(key, value) {
      try {
        await plugin.set({ key, value });
      } catch (err) {
        throw nativeError(err);
      }
    },
    async remove(key) {
      try {
        await plugin.remove({ key });
      } catch (err) {
        throw nativeError(err);
      }
    },
  };
}

let cachedDriver: SecretDriver | null = null;

export function activeSecretDriver(): SecretDriver {
  if (cachedDriver) return cachedDriver;
  cachedDriver = isNativeAndroid() ? createNativeDriver() : createWebDriver();
  return cachedDriver;
}

/** Test hook: force a driver (or pass null to restore automatic selection). */
export function setSecretDriverForTests(driver: SecretDriver | null): void {
  cachedDriver = driver;
}

export function activeSecretBackend(): SecretBackend {
  return activeSecretDriver().backend;
}

export async function loadSecrets(driver: SecretDriver = activeSecretDriver()): Promise<Secrets> {
  const out = emptySecrets();
  for (const p of PROVIDER_IDS) {
    const value = await driver.get(NATIVE_PREFIX + p);
    if (typeof value === 'string' && value.length > 0) out[p] = value;
  }
  return out;
}

export async function saveSecret(
  provider: ProviderId,
  value: string,
  driver: SecretDriver = activeSecretDriver(),
): Promise<void> {
  const clean = value.trim();
  if (clean) await driver.set(NATIVE_PREFIX + provider, clean);
  else await driver.remove(NATIVE_PREFIX + provider);
}

export async function clearSecrets(driver: SecretDriver = activeSecretDriver()): Promise<void> {
  for (const p of PROVIDER_IDS) await driver.remove(NATIVE_PREFIX + p);
}

export type OptionalSecretId = 'googlePlaces' | 'tavily' | 'brave' | 'imageOpenai' | 'imageTogether' | 'cartesia';
const OPTIONAL_PREFIX = 'optional.';

export async function loadOptionalSecret(
  id: OptionalSecretId,
  driver: SecretDriver = activeSecretDriver(),
): Promise<string> {
  return (await driver.get(OPTIONAL_PREFIX + id)) ?? '';
}

export async function saveOptionalSecret(
  id: OptionalSecretId,
  value: string,
  driver: SecretDriver = activeSecretDriver(),
): Promise<void> {
  const clean = value.trim();
  if (clean) await driver.set(OPTIONAL_PREFIX + id, clean);
  else await driver.remove(OPTIONAL_PREFIX + id);
}

/**
 * Move Phase 1 keys (which lived in localStorage `vani.app.v1`) into the active secure store.
 * Missing providers are filled individually; keys already present in secure storage win.
 */
export async function migrateLegacySecrets(
  legacy: Partial<Record<ProviderId, string>> | null,
  driver: SecretDriver = activeSecretDriver(),
): Promise<Secrets> {
  if (legacy) {
    const existing = await loadSecrets(driver);
    for (const p of PROVIDER_IDS) {
      const incoming = typeof legacy[p] === 'string' ? legacy[p].trim() : '';
      if (incoming && !existing[p]) {
        await driver.set(NATIVE_PREFIX + p, incoming);
      }
    }
  }
  return loadSecrets(driver);
}
