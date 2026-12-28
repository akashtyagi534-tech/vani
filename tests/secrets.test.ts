import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WEB_SECRETS_KEY, clearSecrets, createNativeDriver, createWebDriver, emptySecrets, loadSecrets, migrateLegacySecrets,
  saveSecret, setSecretDriverForTests, type SecretDriver,
} from '../src/lib/secrets';
import type { VaniSecurePlugin } from '../src/lib/native';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  key(index: number) { return Array.from(this.map.keys())[index] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
}

const GEMINI_KEY = 'AIzaFakeTestKey0000000001';
const GROQ_KEY = 'gsk_test_fake_key_0001';
const OPENROUTER_KEY = 'sk-or-v1-test-fake-key-0001';

afterEach(() => {
  setSecretDriverForTests(null);
});

describe('web secret driver (browser preview / jsdom tests)', () => {
  it('stores provider secrets in a separate vault key, not in app state', async () => {
    const storage = new MemoryStorage();
    const driver = createWebDriver(storage as unknown as Storage);
    expect(driver.backend).toBe('browser-local');
    expect(await driver.get('apikey.gemini')).toBeNull();
    await driver.set('apikey.gemini', GEMINI_KEY);
    await driver.set('apikey.groq', GROQ_KEY);
    expect(await driver.get('apikey.gemini')).toBe(GEMINI_KEY);
    expect(await driver.get('apikey.groq')).toBe(GROQ_KEY);
    expect(await driver.get('apikey.openrouter')).toBeNull();
    const raw = storage.getItem(WEB_SECRETS_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!)).toEqual({ 'apikey.gemini': GEMINI_KEY, 'apikey.groq': GROQ_KEY });
    await driver.remove('apikey.gemini');
    expect(await driver.get('apikey.gemini')).toBeNull();
    expect(JSON.parse(storage.getItem(WEB_SECRETS_KEY)!)).toEqual({ 'apikey.groq': GROQ_KEY });
    await driver.remove('apikey.groq');
    expect(storage.getItem(WEB_SECRETS_KEY)).toBeNull();
  });

  it('ignores corrupt vault contents and falls back to memory without storage', async () => {
    const storage = new MemoryStorage();
    storage.setItem(WEB_SECRETS_KEY, 'not-json');
    const driver = createWebDriver(storage as unknown as Storage);
    expect(await driver.get('apikey.gemini')).toBeNull();
    await driver.set('apikey.gemini', GEMINI_KEY);
    expect(await driver.get('apikey.gemini')).toBe(GEMINI_KEY);

    storage.setItem(WEB_SECRETS_KEY, '["array","not","object"]');
    expect(await driver.get('apikey.gemini')).toBeNull();

    const memoryDriver = createWebDriver(null as unknown as Storage);
    await memoryDriver.set('apikey.groq', GROQ_KEY);
    expect(await memoryDriver.get('apikey.groq')).toBe(GROQ_KEY);
    await memoryDriver.remove('apikey.groq');
    expect(await memoryDriver.get('apikey.groq')).toBeNull();
  });
});

function makeSecurePlugin() {
  const store = new Map<string, string>();
  const plugin = {
    get: vi.fn(async ({ key }: { key: string }) => {
      const value = store.get(key);
      return value === undefined ? {} : { value };
    }),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
      return { ok: true };
    }),
    remove: vi.fn(async ({ key }: { key: string }) => {
      store.delete(key);
      return { ok: true };
    }),
  };
  return { plugin: plugin as unknown as VaniSecurePlugin, raw: plugin, store };
}

describe('native secret driver (Android Keystore plugin)', () => {
  it('reads, writes and removes secrets through VaniSecure', async () => {
    const { plugin, raw, store } = makeSecurePlugin();
    const driver = createNativeDriver(plugin);
    expect(driver.backend).toBe('android-keystore');

    await saveSecret('gemini', `  ${GEMINI_KEY}  `, driver);
    expect(store.get('apikey.gemini')).toBe(GEMINI_KEY);
    expect(raw.set).toHaveBeenCalledWith({ key: 'apikey.gemini', value: GEMINI_KEY });
    expect(await loadSecrets(driver)).toEqual({ ...emptySecrets(), gemini: GEMINI_KEY });

    await saveSecret('groq', GROQ_KEY, driver);
    await saveSecret('openrouter', OPENROUTER_KEY, driver);
    expect(await loadSecrets(driver)).toEqual({ gemini: GEMINI_KEY, groq: GROQ_KEY, openrouter: OPENROUTER_KEY });

    await saveSecret('groq', '   ', driver);
    expect(raw.remove).toHaveBeenCalledWith({ key: 'apikey.groq' });
    expect(await driver.get('apikey.groq')).toBeNull();

    await clearSecrets(driver);
    expect(store.size).toBe(0);
    expect(await loadSecrets(driver)).toEqual(emptySecrets());
  });

  it('wraps native failures into readable errors', async () => {
    const failing = {
      get: vi.fn(async () => { throw { code: 'secure_storage_error', message: 'Keystore unavailable' }; }),
      set: vi.fn(async () => { throw { message: 'Could not encrypt secret' }; }),
      remove: vi.fn(async () => { throw { code: 'boom' }; }),
    } as unknown as VaniSecurePlugin;
    const driver = createNativeDriver(failing);
    await expect(driver.get('apikey.gemini')).rejects.toThrow('Keystore unavailable');
    await expect(driver.set('apikey.gemini', GEMINI_KEY)).rejects.toThrow('Could not encrypt secret');
    await expect(driver.remove('apikey.gemini')).rejects.toThrow('boom');
  });
});

describe('legacy Phase 1 key migration', () => {
  it('moves legacy keys into secure storage without overwriting existing ones', async () => {
    const { plugin, raw } = makeSecurePlugin();
    const driver = createNativeDriver(plugin);
    await driver.set('apikey.gemini', 'AIzaExistingSecureKey0001');

    const result = await migrateLegacySecrets(
      { gemini: GEMINI_KEY, groq: ` ${GROQ_KEY} `, openrouter: '' },
      driver,
    );
    expect(result).toEqual({ gemini: 'AIzaExistingSecureKey0001', groq: GROQ_KEY, openrouter: '' });
    // Existing secure key wins, missing groq key is imported, blank openrouter is ignored.
    const written = raw.set.mock.calls.map((c) => (c[0] as { key: string }).key);
    expect(written).toEqual(['apikey.gemini', 'apikey.groq']);
  });

  it('is a plain load when there are no legacy keys', async () => {
    const storage = new MemoryStorage();
    const driver = createWebDriver(storage as unknown as Storage);
    await driver.set('apikey.openrouter', OPENROUTER_KEY);
    expect(await migrateLegacySecrets(null, driver)).toEqual({ ...emptySecrets(), openrouter: OPENROUTER_KEY });
    expect(await migrateLegacySecrets({}, driver)).toEqual({ ...emptySecrets(), openrouter: OPENROUTER_KEY });
    expect(await loadSecrets(driver)).toEqual({ ...emptySecrets(), openrouter: OPENROUTER_KEY });
  });

  it('supports injecting a test driver', async () => {
    const store = new Map<string, string>();
    const driver: SecretDriver = {
      backend: 'browser-local',
      get: async (key) => store.get(key) ?? null,
      set: async (key, value) => { store.set(key, value); },
      remove: async (key) => { store.delete(key); },
    };
    setSecretDriverForTests(driver);
    await saveSecret('groq', GROQ_KEY);
    expect(store.get('apikey.groq')).toBe(GROQ_KEY);
    expect((await loadSecrets()).groq).toBe(GROQ_KEY);
  });
});
