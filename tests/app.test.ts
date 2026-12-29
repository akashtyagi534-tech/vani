import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { defaultModel } from '../src/lib/ai/catalog';
import { THEMES, THEME_IDS, getTheme, isThemeId } from '../src/lib/themes';
import { ORB_STYLES, ORB_STYLE_IDS, ORB_STATE_ENERGY, ORB_STATE_LABEL, getOrbStyle, isOrbStyleId, type OrbState } from '../src/lib/orbs';
import { AGENTS, MOODS } from '../src/lib/moods';
import {
  DEFAULT_FLAGS, DEFAULT_SETTINGS, DEFAULT_VALUES, PROVIDERS, STORAGE_KEY, STATE_VERSION, createInitialData, dummyReply, keyLooksValid,
  loadData, makeId, maskKey, reducer, sanitizeHydrated, saveData, takeLegacySecrets, type AppData,
} from '../src/store/state';
import { buildBackup, parseBackup } from '../src/lib/backup';
import { PAGES, PAGE_ROWS, GENERIC_PAGES, GROUPS, type SimpleRowSpec } from '../src/screens/settings/registry';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, '../src/index.css'), 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => { map.delete(key); },
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
  } as Storage;
}

describe('themes', () => {
  it('ships exactly 12 themes with unique ids', () => {
    expect(THEMES).toHaveLength(12);
    expect(new Set(THEME_IDS).size).toBe(12);
  });

  it('defines matching CSS token blocks for every theme', () => {
    for (const id of THEME_IDS) {
      expect(css).toContain(`[data-theme='${id}']`);
    }
  });

  it('has dark and light options, with light ones readable', () => {
    const light = THEMES.filter((t) => t.mode === 'light').map((t) => t.id);
    expect(light.length).toBeGreaterThanOrEqual(2);
    expect(THEMES.filter((t) => t.mode === 'dark').length).toBeGreaterThanOrEqual(7);
  });

  it('validates ids and falls back safely', () => {
    expect(isThemeId('frost')).toBe(true);
    expect(isThemeId('cyber')).toBe(true);
    expect(isThemeId('maya-pink')).toBe(false);
    expect(getTheme('nope').id).toBe('frost');
    expect(getTheme(null).id).toBe('frost');
  });
});

describe('orb styles', () => {
  it('ships exactly 8 unique styles', () => {
    expect(ORB_STYLES).toHaveLength(8);
    expect(new Set(ORB_STYLE_IDS).size).toBe(8);
  });

  it('has an energy value and label for all six states', () => {
    const states: OrbState[] = ['idle', 'listening', 'thinking', 'speaking', 'error', 'connecting'];
    for (const s of states) {
      expect(ORB_STATE_ENERGY[s]).toBeGreaterThan(0);
      expect(ORB_STATE_ENERGY[s]).toBeLessThanOrEqual(1);
      expect(ORB_STATE_LABEL[s].length).toBeGreaterThan(2);
    }
    expect(ORB_STATE_ENERGY.speaking).toBeGreaterThan(ORB_STATE_ENERGY.idle);
  });

  it('validates ids and falls back safely', () => {
    expect(isOrbStyleId('nebula')).toBe(true);
    expect(isOrbStyleId('quantum')).toBe(true);
    expect(isOrbStyleId('maya-orb')).toBe(false);
    expect(getOrbStyle(undefined).id).toBe('nebula');
    expect(getOrbStyle('prism').name).toBe('Prism Shard');
  });
});

describe('agents & moods', () => {
  it('offers moods and agents without duplicate ids', () => {
    expect(MOODS.length).toBe(6);
    expect(new Set(MOODS.map((m) => m.id)).size).toBe(MOODS.length);
    expect(AGENTS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(AGENTS.map((a) => a.id)).size).toBe(AGENTS.length);
  });

  it('has a default agent switch for every agent', () => {
    for (const a of AGENTS) expect(typeof createInitialData().agents[a.id]).toBe('boolean');
  });
});

describe('state reducer', () => {
  it('starts fresh with onboarding incomplete and local seed data', () => {
    const s = createInitialData(1000);
    expect(s.onboardingDone).toBe(false);
    expect(s.conversations.length).toBe(1);
    expect(s.memories.length).toBeGreaterThan(0);
    expect(s.secrets).toEqual({ gemini: '', groq: '', openrouter: '' });
    expect(s.settings.theme).toBe('frost');
    expect(s.settings.orbStyle).toBe('nebula');
    expect(STORAGE_KEY).toBe('vani.app.v1');
  });

  it('completes onboarding with a trimmed name fallback', () => {
    const s = reducer(createInitialData(), { type: 'COMPLETE_ONBOARDING', userName: '   ' });
    expect(s.onboardingDone).toBe(true);
    expect(s.settings.userName).toBe('Dost');
    const s2 = reducer(createInitialData(), { type: 'COMPLETE_ONBOARDING', userName: '  Aakash ' });
    expect(s2.settings.userName).toBe('Aakash');
  });

  it('updates settings, flags, values, permissions and agents immutably', () => {
    const base = createInitialData();
    const s1 = reducer(base, { type: 'SET_SETTING', key: 'theme', value: 'ember' });
    expect(s1.settings.theme).toBe('ember');
    expect(base.settings.theme).toBe('frost');
    const s2 = reducer(s1, { type: 'SET_FLAG', id: 'safety.sos', value: true });
    expect(s2.flags['safety.sos']).toBe(true);
    const s3 = reducer(s2, { type: 'SET_VALUE', id: 'beh.sensitivity', value: 80 });
    expect(s3.values['beh.sensitivity']).toBe(80);
    const s4 = reducer(s3, { type: 'SET_PERMISSION', id: 'mic', value: true });
    expect(s4.permissions.mic).toBe(true);
    const s5 = reducer(s4, { type: 'SET_AGENT', id: 'coding', value: false });
    expect(s5.agents.coding).toBe(false);
    const s6 = reducer(s5, { type: 'SET_SECRET', provider: 'groq', value: 'gsk_example_key_123456' });
    expect(s6.secrets.groq).toBe('gsk_example_key_123456');
  });

  it('runs the chat lifecycle: new, add, title, select, clear, delete', () => {
    let s: AppData = createInitialData();
    s = reducer(s, { type: 'NEW_CONVERSATION', id: 'c1', now: 5000 });
    expect(s.activeConversationId).toBe('c1');
    expect(s.conversations[0].id).toBe('c1');
    s = reducer(s, { type: 'ADD_MESSAGE', conversationId: 'c1', message: { id: 'm1', role: 'user', text: 'Aaj ka plan banao please', ts: 5001 } });
    expect(s.conversations[0].title).toBe('Aaj ka plan banao please');
    s = reducer(s, { type: 'ADD_MESSAGE', conversationId: 'c1', message: { id: 'm2', role: 'vani', text: 'Theek hai', ts: 5002 } });
    expect(s.conversations[0].messages.length).toBe(2);
    expect(s.conversations[0].title).toBe('Aaj ka plan banao please');
    s = reducer(s, { type: 'CLEAR_CONVERSATION', id: 'c1' });
    expect(s.conversations[0].messages).toEqual([]);
    expect(s.conversations[0].title).toBe('Nayi baat');
    s = reducer(s, { type: 'SELECT_CONVERSATION', id: 'conv-seed-1' });
    expect(s.activeConversationId).toBe('conv-seed-1');
    s = reducer(s, { type: 'DELETE_CONVERSATION', id: 'conv-seed-1' });
    expect(s.conversations.some((c) => c.id === 'conv-seed-1')).toBe(false);
    expect(s.activeConversationId).toBe('c1');
  });

  it('clears all chats without touching memory or settings', () => {
    const base: AppData = { ...createInitialData(), settings: { ...DEFAULT_SETTINGS, userName: 'Aakash' } };
    const s = reducer(base, { type: 'CLEAR_ALL_CHATS' });
    expect(s.conversations).toEqual([]);
    expect(s.activeConversationId).toBeNull();
    expect(s.memories.length).toBe(base.memories.length);
    expect(s.settings.userName).toBe('Aakash');
  });

  it('adds, deletes and clears memories', () => {
    let s = createInitialData();
    const before = s.memories.length;
    s = reducer(s, { type: 'ADD_MEMORY', note: { id: 'mx', text: 'Test yaad', tag: 'note', createdAt: 1 } });
    expect(s.memories.length).toBe(before + 1);
    s = reducer(s, { type: 'DELETE_MEMORY', id: 'mx' });
    expect(s.memories.length).toBe(before);
    s = reducer(s, { type: 'CLEAR_MEMORY' });
    expect(s.memories).toEqual([]);
  });

  it('runs the streaming reply lifecycle: begin, append, end, truncate, hydrate secrets', () => {
    let s: AppData = createInitialData();
    expect(s.settings.models).toEqual({ gemini: '', groq: '', openrouter: '' });
    expect(defaultModel(s.settings.provider)).toBe('gemini-2.5-flash');
    s = reducer(s, { type: 'NEW_CONVERSATION', id: 'c1', now: 1000 });
    s = reducer(s, { type: 'ADD_MESSAGE', conversationId: 'c1', message: { id: 'u1', role: 'user', text: 'hi', ts: 1001 } });
    s = reducer(s, {
      type: 'BEGIN_REPLY', conversationId: 'c1',
      message: { id: 'a1', role: 'vani', text: '', ts: 1002, provider: 'groq', model: 'llama-3.3-70b-versatile', pending: true },
    });
    let last = s.conversations[0].messages[s.conversations[0].messages.length - 1];
    expect(last.role).toBe('vani');
    expect(last.pending).toBe(true);
    expect(last.provider).toBe('groq');
    s = reducer(s, { type: 'APPEND_REPLY', conversationId: 'c1', messageId: 'a1', delta: 'Hel' });
    s = reducer(s, { type: 'APPEND_REPLY', conversationId: 'c1', messageId: 'a1', delta: 'lo' });
    s = reducer(s, { type: 'APPEND_REPLY', conversationId: 'c1', messageId: 'missing', delta: 'x' });
    last = s.conversations[0].messages[1];
    expect(last.text).toBe('Hello');
    expect(last.pending).toBe(true);
    s = reducer(s, { type: 'END_REPLY', conversationId: 'c1', messageId: 'a1', patch: { stopped: true } });
    last = s.conversations[0].messages[1];
    expect(last.pending).toBe(false);
    expect(last.stopped).toBe(true);
    expect(last.text).toBe('Hello');

    s = reducer(s, {
      type: 'HYDRATE_SECRETS', secrets: { gemini: 'AIzaTestHydratedKey0001', groq: '', openrouter: 'sk-or-v1-test-hydrate' },
    });
    expect(s.secrets).toEqual({ gemini: 'AIzaTestHydratedKey0001', groq: '', openrouter: 'sk-or-v1-test-hydrate' });
    s = reducer(s, { type: 'HYDRATE_SECRETS', secrets: { gemini: '', groq: '', openrouter: '' } });
    expect(s.secrets).toEqual({ gemini: '', groq: '', openrouter: '' });

    s = reducer(s, { type: 'TRUNCATE_AFTER_LAST_USER', conversationId: 'c1' });
    expect(s.conversations[0].messages.map((m) => m.id)).toEqual(['u1']);
    const untouched = reducer(s, { type: 'TRUNCATE_AFTER_LAST_USER', conversationId: 'nope' });
    expect(untouched.conversations[0].messages).toHaveLength(1);
  });

  it('unlocks and locks secret settings, and resets everything', () => {
    let s = reducer(createInitialData(), { type: 'UNLOCK_SECRET' });
    expect(s.secretUnlocked).toBe(true);
    s = reducer(s, { type: 'LOCK_SECRET' });
    expect(s.secretUnlocked).toBe(false);
    s = reducer(reducer(s, { type: 'SET_SETTING', key: 'theme', value: 'cherry' }), { type: 'RESET_ALL' });
    expect(s.settings.theme).toBe('frost');
    expect(s.secretUnlocked).toBe(false);
    expect(s.onboardingDone).toBe(false);
  });
});

describe('hydration & safety', () => {
  it('repairs bad values from storage', () => {
    const dirty = {
      onboardingDone: true,
      settings: {
        ...DEFAULT_SETTINGS, theme: 'not-a-theme', orbStyle: 'nope', mood: 'bogus', font: 'comic', scale: 99, radius: -5,
        ttsRate: 50, pitch: 0, temperature: -3, provider: 'evil', userName: 'Riya',
      },
      flags: { 'safety.sos': true },
      values: { 'beh.sensitivity': 20 },
      secrets: { gemini: 'AIzaabcdefghijklmnop' },
      agents: { coding: false },
      conversations: 'broken',
      memories: undefined,
      permissions: { mic: true },
    } as unknown as Partial<AppData>;
    const s = sanitizeHydrated(dirty);
    expect(s.settings.theme).toBe('frost');
    expect(s.settings.orbStyle).toBe('nebula');
    expect(s.settings.mood).toBe('chill');
    expect(s.settings.font).toBe('grotesk');
    expect(s.settings.scale).toBe(1.25);
    expect(s.settings.radius).toBe(8);
    expect(s.settings.ttsRate).toBe(1.6);
    expect(s.settings.pitch).toBe(0.6);
    expect(s.settings.temperature).toBe(0);
    expect(s.settings.provider).toBe('gemini');
    expect(s.settings.userName).toBe('Riya');
    expect(s.flags['safety.sos']).toBe(true);
    expect(s.flags['safety.appLock']).toBe(DEFAULT_FLAGS['safety.appLock']);
    expect(s.values['beh.sensitivity']).toBe(20);
    expect(s.values['beh.idleTimeout']).toBe(DEFAULT_VALUES['beh.idleTimeout']);
    expect(s.secrets.gemini).toBe('AIzaabcdefghijklmnop');
    expect(s.secrets.groq).toBe('');
    expect(s.agents.coding).toBe(false);
    expect(s.permissions.mic).toBe(true);
    expect(s.conversations.length).toBeGreaterThan(0);
    expect(s.activeConversationId).toBe(s.conversations[0].id);
    expect(Array.isArray(s.memories)).toBe(true);
    expect(s.onboardingDone).toBe(true);
  });

  it('keeps an explicitly empty chat list and memory list after a clear + reload', () => {
    const cleared = reducer(createInitialData(), { type: 'CLEAR_ALL_CHATS' });
    const clearedMem = reducer(cleared, { type: 'CLEAR_MEMORY' });
    const hydrated = sanitizeHydrated(JSON.parse(JSON.stringify(clearedMem)) as Partial<AppData>);
    expect(hydrated.conversations).toEqual([]);
    expect(hydrated.activeConversationId).toBeNull();
    expect(hydrated.memories).toEqual([]);
  });

  it('returns fresh defaults for garbage input', () => {
    expect(sanitizeHydrated(null as unknown as Partial<AppData>).onboardingDone).toBe(false);
    expect(sanitizeHydrated({} as Partial<AppData>).settings.theme).toBe('frost');
  });

  it('ships Phase 3 voice defaults and migrates legacy wake-word state to opt-in', () => {
    const fresh = createInitialData();
    expect(fresh.version).toBe(3);
    expect(fresh.settings.wakeEnabled).toBe(false);
    expect(fresh.values['voice.lang']).toBe('hi-IN');
    expect(fresh.values['voice.ttsVoice']).toBe('');
    expect(fresh.flags['voice.preferOfflineStt']).toBe(false);

    // Phase 2 saves had wakeEnabled defaulted to true without ever asking the user.
    // Upgrading turns the foreground wake loop off until it is chosen again.
    const legacy = sanitizeHydrated({
      version: 2,
      onboardingDone: true,
      settings: { ...DEFAULT_SETTINGS, wakeEnabled: true },
      values: { 'voice.lang': 'klingon', 'voice.ttsVoice': '  hi-in-x-hie-local  ', 'beh.voiceIdle': 99 },
      flags: { 'voice.preferOfflineStt': true },
    } as unknown as Partial<AppData>);
    expect(legacy.version).toBe(3);
    expect(legacy.settings.wakeEnabled).toBe(false);
    expect(legacy.values['voice.lang']).toBe('hi-IN');
    expect(legacy.values['voice.ttsVoice']).toBe('hi-in-x-hie-local');
    expect(legacy.values['beh.voiceIdle']).toBe(40);
    expect(legacy.flags['voice.preferOfflineStt']).toBe(true);

    // A version 3 state keeps the user's explicit wake-word choice and 'auto' language.
    const current = sanitizeHydrated({
      version: 3,
      onboardingDone: true,
      settings: { ...DEFAULT_SETTINGS, wakeEnabled: true },
      values: { 'voice.lang': 'auto', 'beh.voiceIdle': 2 },
    } as unknown as Partial<AppData>);
    expect(current.settings.wakeEnabled).toBe(true);
    expect(current.values['voice.lang']).toBe('auto');
    expect(current.values['beh.voiceIdle']).toBe(4);

    // Round-tripping through saveData + sanitizeHydrated keeps wake enabled on v3.
    vi.stubGlobal('localStorage', fakeStorage());
    saveData(current);
    const reloaded = loadData();
    expect(reloaded.settings.wakeEnabled).toBe(true);
  });

  it('migrates the legacy single settings.model into per-provider models', () => {
    const legacy = {
      settings: { ...DEFAULT_SETTINGS, provider: 'groq', model: '  custom/groq-model  ' },
    } as unknown as Partial<AppData>;
    const s = sanitizeHydrated(legacy);
    expect(s.settings.provider).toBe('groq');
    expect(s.settings.models).toEqual({ gemini: '', groq: 'custom/groq-model', openrouter: '' });
    expect('model' in (s.settings as unknown as Record<string, unknown>)).toBe(false);
    expect(s.version).toBe(STATE_VERSION);

    const explicit = {
      settings: {
        ...DEFAULT_SETTINGS, provider: 'groq', model: 'legacy-ignored',
        models: { gemini: '  gemini-custom  ', groq: 'g'.repeat(300), openrouter: 42 },
      },
    } as unknown as Partial<AppData>;
    const s2 = sanitizeHydrated(explicit);
    expect(s2.settings.models.gemini).toBe('gemini-custom');
    expect(s2.settings.models.groq.length).toBe(160);
    expect(s2.settings.models.openrouter).toBe('');
    // Legacy field only fills the blank active provider.
    const s3 = sanitizeHydrated({
      settings: { ...DEFAULT_SETTINGS, provider: 'gemini', model: 'legacy-gem', models: { gemini: 'kept-gem' } },
    } as unknown as Partial<AppData>);
    expect(s3.settings.models.gemini).toBe('kept-gem');
  });

  it('settles replies that were mid-stream when the app closed and drops malformed messages', () => {
    const data = createInitialData();
    data.conversations = [
      {
        id: 'c1', title: 'Half done', createdAt: 1, updatedAt: 2,
        messages: [
          { id: 'u1', role: 'user', text: 'question', ts: 1 },
          { id: 'a1', role: 'vani', text: 'partial answer', ts: 2, pending: true, provider: 'groq', model: 'm' },
        ],
      },
      {
        id: 'c2', title: 'No text yet', createdAt: 1, updatedAt: 2,
        messages: [
          { id: 'u2', role: 'user', text: 'hello', ts: 1 },
          { id: 'a2', role: 'vani', text: '', ts: 2, pending: true, provider: 'gemini', model: 'gemini-2.5-flash' },
          { id: 'bad-role', role: 'system', text: 'nope', ts: 3 } as unknown as (typeof data.conversations)[0]['messages'][0],
          { role: 'user', text: 'no id', ts: 4 } as unknown as (typeof data.conversations)[0]['messages'][0],
        ],
      },
    ];
    data.activeConversationId = 'c2';
    const s = sanitizeHydrated(JSON.parse(JSON.stringify(data)) as Partial<AppData>);
    const a1 = s.conversations[0].messages[1];
    expect(a1.pending).toBe(false);
    expect(a1.text).toBe('partial answer');
    expect(a1.stopped).toBe(true);
    expect(a1.error).toBeUndefined();
    expect(s.conversations[1].messages.map((m) => m.id)).toEqual(['u2', 'a2']);
    const a2 = s.conversations[1].messages[1];
    expect(a2.pending).toBe(false);
    expect(a2.errorCode).toBe('interrupted');
    expect(a2.error).toBeTruthy();
  });

  it('never persists API keys and hands legacy localStorage keys to the migration stash', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    takeLegacySecrets();

    const legacy = createInitialData();
    legacy.settings = { ...legacy.settings, provider: 'groq' };
    legacy.secrets = { gemini: 'AIzaLegacySavedKey00001', groq: 'gsk_legacy_saved_key_0001', openrouter: '' };
    storage.setItem(STORAGE_KEY, JSON.stringify(legacy));

    const loaded = loadData();
    expect(loaded.secrets).toEqual({ gemini: '', groq: '', openrouter: '' });
    expect(loaded.settings.provider).toBe('groq');
    expect(takeLegacySecrets()).toEqual({
      gemini: 'AIzaLegacySavedKey00001', groq: 'gsk_legacy_saved_key_0001', openrouter: '',
    });
    expect(takeLegacySecrets()).toBeNull();

    // Saving strips any in-memory secrets and writes the new state version.
    const dirty: AppData = {
      ...createInitialData(),
      secrets: { gemini: 'AIzaDirtyStateKey000001', groq: 'gsk_dirty_state_key_0001', openrouter: 'sk-or-v1-dirty-key-0001' },
    };
    saveData(dirty);
    const raw = storage.getItem(STORAGE_KEY)!;
    expect(raw).not.toContain('AIzaDirtyStateKey000001');
    expect(raw).not.toContain('gsk_dirty_state_key_0001');
    expect(raw).not.toContain('sk-or-v1-dirty-key-0001');
    const saved = JSON.parse(raw) as AppData;
    expect(saved.secrets).toEqual({ gemini: '', groq: '', openrouter: '' });
    expect(saved.version).toBe(STATE_VERSION);

    // A second load of cleaned state has nothing to migrate.
    loadData();
    expect(takeLegacySecrets()).toBeNull();
  });
});

describe('BYOK key helpers', () => {
  it('validates provider key shapes', () => {
    expect(keyLooksValid('gemini', 'AIzaSyExampleKey12345')).toBe(true);
    expect(keyLooksValid('gemini', 'AQ.Ab8RN6ExampleKey123')).toBe(true);
    expect(keyLooksValid('gemini', 'gsk_1234567890abcdef')).toBe(false);
    expect(keyLooksValid('groq', 'gsk_1234567890abcdef')).toBe(true);
    expect(keyLooksValid('groq', 'AIzaSyExampleKey12345')).toBe(false);
    expect(keyLooksValid('openrouter', 'sk-or-v1-1234567890abcdef')).toBe(true);
    expect(keyLooksValid('openrouter', 'sk-1234567890abcdef')).toBe(false);
    expect(keyLooksValid('groq', 'short')).toBe(false);
    expect(keyLooksValid('gemini', '')).toBe(false);
  });

  it('never ships hardcoded API keys', () => {
    const s = createInitialData();
    for (const p of PROVIDERS) expect(s.secrets[p.id]).toBe('');
  });

  it('masks keys without revealing the middle', () => {
    const masked = maskKey('AIzaSyExampleSecretValue99');
    expect(masked.startsWith('AIza')).toBe(true);
    expect(masked.endsWith('ue99')).toBe(true);
    expect(masked).not.toContain('Example');
    expect(maskKey('')).toBe('');
    expect(maskKey('12345')).toBe('•••••');
  });
});

describe('dummy replies & ids', () => {
  it('always returns a non-empty local reply with varied intent handling', () => {
    const inputs = ['chai banao', 'meeting yaad dilao', 'mausam kaisa hai?', 'hello', 'kuch bhi', 'random question?'];
    const replies = inputs.map((i) => dummyReply(i));
    for (const r of replies) expect(r.length).toBeGreaterThan(10);
    expect(new Set(replies).size).toBeGreaterThan(3);
  });

  it('creates unique prefixed ids', () => {
    const a = makeId('msg');
    const b = makeId('msg');
    expect(a.startsWith('msg-')).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe('backup & restore', () => {
  it('strips API keys unless includeKeys is true', () => {
    const data = createInitialData();
    data.secrets.gemini = 'AIzaSyExampleKey12345';
    const safe = buildBackup(data, false, new Date('2026-01-02T03:04:05Z'));
    expect(safe.app).toBe('vani');
    expect(safe.exportedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(safe.data.secrets.gemini).toBe('');
    const full = buildBackup(data, true);
    expect(full.data.secrets.gemini).toBe('AIzaSyExampleKey12345');
  });

  it('round-trips through parseBackup', () => {
    const data = createInitialData();
    data.onboardingDone = true;
    data.settings = { ...data.settings, userName: 'Aakash', theme: 'aurora', orbStyle: 'solar' };
    const json = JSON.stringify(buildBackup(data, true));
    const res = parseBackup(json);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.settings.userName).toBe('Aakash');
      expect(res.data.settings.theme).toBe('aurora');
      expect(res.data.settings.orbStyle).toBe('solar');
      expect(res.data.onboardingDone).toBe(true);
    }
  });

  it('accepts a raw AppData object too', () => {
    const data = createInitialData();
    const res = parseBackup(JSON.stringify(data));
    expect(res.ok).toBe(true);
  });

  it('rejects invalid or foreign backups cleanly', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup('[]').ok).toBe(false);
    expect(parseBackup('{"hello":"world"}').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'other', data: createInitialData() })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'vani', data: { settings: 'nope' } })).ok).toBe(false);
  });
});

describe('settings registry', () => {
  it('has 35 unique pages across four groups', () => {
    expect(PAGES).toHaveLength(35);
    expect(new Set(PAGES.map((p) => p.id)).size).toBe(35);
    expect(GROUPS).toHaveLength(4);
    for (const g of GROUPS) expect(PAGES.some((p) => p.group === g.id)).toBe(true);
  });

  it('routes every non-custom page to either intro text or generic rows', () => {
    for (const p of PAGES) {
      if (p.custom) continue;
      expect(Boolean(GENERIC_PAGES[p.id]) || Array.isArray(PAGE_ROWS[p.id])).toBe(true);
      expect(Array.isArray(PAGE_ROWS[p.id])).toBe(true);
    }
  });

  it('keeps generic page rows consistent with default state keys', () => {
    for (const [pageId, rows] of Object.entries(PAGE_ROWS)) {
      expect(PAGES.some((p) => p.id === pageId)).toBe(true);
      for (const row of rows as SimpleRowSpec[]) {
        if (row.kind === 'toggle') {
          expect(row.id in DEFAULT_FLAGS || typeof row.def === 'boolean').toBe(true);
        } else if (row.kind === 'slider') {
          expect(row.id in DEFAULT_VALUES || typeof row.def === 'number').toBe(true);
          expect(row.min).toBeLessThan(row.max);
          expect(row.def).toBeGreaterThanOrEqual(row.min);
          expect(row.def).toBeLessThanOrEqual(row.max);
        } else if (row.kind === 'select') {
          expect(row.options.length).toBeGreaterThan(1);
          expect(row.options.some((o) => o.value === row.def)).toBe(true);
        } else if (row.kind === 'text') {
          expect(row.title.length).toBeGreaterThan(0);
        } else if (row.kind === 'info') {
          expect(row.body.length).toBeGreaterThan(10);
        } else if (row.kind === 'action') {
          expect(['clear-chats', 'clear-memory']).toContain(row.id);
        }
      }
    }
  });
});
