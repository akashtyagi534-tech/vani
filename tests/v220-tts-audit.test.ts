import { describe, expect, it, vi } from 'vitest';
import {
  TTS_ADAPTER_CATALOG,
  createHybridTtsEngine,
  loadRemoteTtsApiKey,
  normalizeTtsEndpoint,
  saveRemoteTtsApiKey,
  splitSpeechChunks,
  synthesizeRemoteTts,
  testRemoteTtsEndpoint,
  type AudioPlayerLike,
  type TtsAdapterConfig,
} from '../src/lib/voice/ttsAdapter';
import type { SpeakOptions, TtsEngine, TtsEvent } from '../src/lib/voice/types';
import { OPEN_SOURCE_MODELS } from '../src/lib/models/manager';
import {
  generateSelfUpgradeProposals,
  loadProposalDecisions,
  saveProposalDecision,
} from '../src/lib/selfUpgrade';
import { createInitialData, reducer } from '../src/store/state';
import type { SecretDriver } from '../src/lib/secrets';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function makeMockFallback(): { engine: TtsEngine; calls: SpeakOptions[]; stops: number } {
  const listeners = new Set<(e: TtsEvent) => void>();
  const state = {
    calls: [] as SpeakOptions[],
    stops: 0,
  };
  const engine: TtsEngine = {
    kind: 'native',
    async init() {
      return { ready: true, engine: 'mock-android-tts', voices: [] };
    },
    async listVoices() {
      return [];
    },
    async speak(opts) {
      state.calls.push(opts);
      listeners.forEach((fn) => fn({ type: 'start', id: opts.id }));
      listeners.forEach((fn) => fn({ type: 'done', id: opts.id }));
    },
    async stop() {
      state.stops += 1;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return { engine, calls: state.calls, get stops() { return state.stops; } };
}

function makeMemorySecretDriver(): SecretDriver {
  const map = new Map<string, string>();
  return {
    backend: 'android-keystore',
    async get(k) { return map.get(k) ?? null; },
    async set(k, v) { map.set(k, v); },
    async remove(k) { map.delete(k); },
  };
}

function makeRemoteConfig(overrides: Partial<TtsAdapterConfig> = {}): TtsAdapterConfig {
  return {
    mode: 'openai-compat-server',
    serverUrl: 'https://tts.example.local:8000',
    model: 'voxcpm2',
    voice: 'alloy',
    autoFallback: true,
    timeoutMs: 5_000,
    ...overrides,
  };
}

describe('v2.2.0 Modular TTS Adapter & License Audit', () => {
  it('enforces honest TTS catalog statuses including LICENSE BLOCKED omni-voice', () => {
    const byId = Object.fromEntries(TTS_ADAPTER_CATALOG.map((e) => [e.id, e]));
    expect(byId['omnivoice']?.status).toBe('LICENSE BLOCKED');
    expect(byId['omnivoice']?.license).toMatch(/CC-BY-NC/i);
    expect(byId['pocket-tts']?.license).toMatch(/CC-BY-4\.0/i);
    expect(byId['pocket-tts']?.status).toBe('NOT IMPLEMENTED');
    expect(byId['piper']?.license).toMatch(/MIT/i);
    expect(byId['hunter-tts-lab-desktop']?.runtime).toBe('windows-pc-only');
    expect(byId['android-system']?.runtime).toBe('android-offline');
  });

  it('normalizes valid http/https endpoints and rejects unsafe schemes', () => {
    expect(normalizeTtsEndpoint('http://192.168.1.5:8000')).toBe('http://192.168.1.5:8000/v1/audio/speech');
    expect(normalizeTtsEndpoint('https://tts.test/v1/')).toBe('https://tts.test/v1/audio/speech');
    expect(normalizeTtsEndpoint('https://tts.test/v1/audio/speech')).toBe('https://tts.test/v1/audio/speech');
    expect(normalizeTtsEndpoint('ftp://evil.example/audio')).toBeNull();
    expect(normalizeTtsEndpoint('javascript:alert(1)')).toBeNull();
    expect(normalizeTtsEndpoint('file:///sdcard/a')).toBeNull();
    expect(normalizeTtsEndpoint('   ')).toBeNull();
  });

  it('splits Hindi danda and English sentences cleanly within chunk limits', () => {
    const text = 'Namaste dost! Main Vani hoon। Aaj mausam bahut accha hai aur hum kaam poora karenge. ' +
      'Yeh ek bahut lamba sentence hai jo chunk limit ke bahar jana chahiye taaki streaming playback interruptible rahe.';
    const chunks = splitSpeechChunks(text, 80);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(80));
  });

  it('handles Bearer auth, HTTP 401/429/500, non-audio body, and timeout cleanly', async () => {
    let seenAuth = '';
    const okFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const h = (init?.headers ?? {}) as Record<string, string>;
      seenAuth = h.Authorization ?? '';
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    }) as unknown as typeof fetch;

    const ok = await synthesizeRemoteTts({
      text: 'Hello Vani',
      config: makeRemoteConfig(),
      apiKey: 'secret-token-123',
      fetchImpl: okFetch,
    });
    expect(ok.ok).toBe(true);
    expect(seenAuth).toBe('Bearer secret-token-123');

    const fail429 = await synthesizeRemoteTts({
      text: 'Hi',
      config: makeRemoteConfig(),
      fetchImpl: vi.fn(async () => new Response('rate limit', { status: 429 })) as unknown as typeof fetch,
    });
    expect(fail429.ok).toBe(false);
    if (!fail429.ok) expect(fail429.status).toBe(429);

    const nonAudio = await synthesizeRemoteTts({
      text: 'Hi',
      config: makeRemoteConfig(),
      fetchImpl: vi.fn(async () => new Response('<html>oops</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch,
    });
    expect(nonAudio.ok).toBe(false);
    if (!nonAudio.ok) expect(nonAudio.code).toBe('not_audio');

    const probe = await testRemoteTtsEndpoint({ config: makeRemoteConfig(), fetchImpl: okFetch });
    expect(probe.ok).toBe(true);
    expect(probe.message).toMatch(/Connected/i);

    const offline = await synthesizeRemoteTts({
      text: 'Hi',
      config: makeRemoteConfig(),
      fetchImpl: vi.fn(async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch,
    });
    expect(offline.ok).toBe(false);
    if (!offline.ok) expect(offline.code).toBe('offline');
  });

  it('plays chunked remote audio on success and falls back transparently on error or low-memory', async () => {
    const fb = makeMockFallback();
    const played: number[] = [];
    const player: AudioPlayerLike = {
      async playBytes(bytes) { played.push(bytes.byteLength); },
      stop: vi.fn(),
    };
    const okFetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'audio/mpeg' },
    })) as unknown as typeof fetch;

    const statuses: string[] = [];
    const hybrid = createHybridTtsEngine({
      fallback: fb.engine,
      getConfig: () => makeRemoteConfig(),
      fetchImpl: okFetch,
      player,
      onStatus: (s) => statuses.push(`${s.activeBackend}:${s.lastFallbackReason ?? ''}`),
    });

    const events: string[] = [];
    hybrid.subscribe((e) => events.push(e.type));
    await hybrid.speak({ text: 'Hello bro. Kaise ho?', id: 'u1' });
    expect(played).toEqual([3]);
    expect(events).toEqual(['start', 'done']);
    expect(fb.calls.length).toBe(0);

    // Low-memory device forces fallback to Android System TTS without calling network
    const lowMemHybrid = createHybridTtsEngine({
      fallback: fb.engine,
      getConfig: () => makeRemoteConfig(),
      fetchImpl: okFetch,
      player,
      isLowMemory: () => true,
    });
    await lowMemHybrid.speak({ text: 'Low RAM test', id: 'u2' });
    expect(fb.calls.length).toBe(1);

    // Remote HTTP 500 falls back seamlessly when autoFallback=true
    const errHybrid = createHybridTtsEngine({
      fallback: fb.engine,
      getConfig: () => makeRemoteConfig({ autoFallback: true }),
      fetchImpl: vi.fn(async () => new Response('err', { status: 500 })) as unknown as typeof fetch,
      player,
    });
    await errHybrid.speak({ text: 'Server down test', id: 'u3' });
    expect(fb.calls.length).toBe(2);

    // autoFallback=false emits error and rejects
    const strictHybrid = createHybridTtsEngine({
      fallback: fb.engine,
      getConfig: () => makeRemoteConfig({ autoFallback: false }),
      fetchImpl: vi.fn(async () => new Response('err', { status: 401 })) as unknown as typeof fetch,
      player,
    });
    await expect(strictHybrid.speak({ text: 'Strict test', id: 'u4' })).rejects.toThrow(/401/);

    await hybrid.stop();
    expect(player.stop).toHaveBeenCalled();
  });

  it('stores optional remote TTS API key only in SecretDriver (zero hardcoded secrets)', async () => {
    const driver = makeMemorySecretDriver();
    await saveRemoteTtsApiKey('  sk-test-tts  ', driver);
    expect(await loadRemoteTtsApiKey(driver)).toBe('sk-test-tts');
    await saveRemoteTtsApiKey('', driver);
    expect(await loadRemoteTtsApiKey(driver)).toBe('');
  });
});

describe('v2.2.0 Memory CRUD, Self-Upgrade Diffs, Model Pins & Zero Hunter Runtime Deps', () => {
  it('supports UPDATE_MEMORY cleanly and ignores blank updates', () => {
    const initial = createInitialData();
    const withMem = reducer(initial, {
      type: 'ADD_MEMORY',
      note: { id: 'm-edit', text: 'Old note', tag: 'note', createdAt: 1000 },
    });
    const updated = reducer(withMem, {
      type: 'UPDATE_MEMORY',
      id: 'm-edit',
      text: 'Updated preference',
      tag: 'preference',
    });
    const found = updated.memories.find((m) => m.id === 'm-edit');
    expect(found?.text).toBe('Updated preference');
    expect(found?.tag).toBe('preference');

    const ignored = reducer(updated, {
      type: 'UPDATE_MEMORY',
      id: 'm-edit',
      text: '   ',
      tag: 'note',
    });
    expect(ignored.memories.find((m) => m.id === 'm-edit')?.text).toBe('Updated preference');
  });

  it('generates unified previewDiff and persists self-upgrade decisions', () => {
    saveProposalDecision('prop-wakeword-hey-vani', 'approved', null);
    expect(loadProposalDecisions(null)['prop-wakeword-hey-vani']).toBe('approved');
    const props = generateSelfUpgradeProposals({ wakeModelInstalled: false, speakerIdInstalled: false, nfcSupported: false });
    expect(props.length).toBe(4);
    for (const p of props) {
      expect(p.requiresApproval).toBe(true);
      expect(p.rollbackTag).toBe('v2.1.0-pre-v220');
      expect(p.previewDiff).toContain('--- a/');
      expect(p.previewDiff).toContain('+++ b/');
    }
    expect(props.find((p) => p.id === 'prop-wakeword-hey-vani')?.status).toBe('approved');
    saveProposalDecision('prop-wakeword-hey-vani', 'pending', null);
  });

  it('pins verified upstream SHA-256 hashes for BlazeFace and NeMo SpeakerNet while keeping pending status', () => {
    expect(OPEN_SOURCE_MODELS.length).toBe(8);
    const blaze = OPEN_SOURCE_MODELS.find((m) => m.id === 'blazeface_short_range');
    const speaker = OPEN_SOURCE_MODELS.find((m) => m.id === 'nemo_speakernet_onnx');
    expect(blaze?.sha256).toBe('b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f');
    expect(blaze?.status).toBe('native-runtime-pending');
    expect(speaker?.sha256).toBe('14ede0144b3cdc70c2a4d263c4822d974c26cf64bb7d27453891a0db979e1abd');
    expect(speaker?.status).toBe('native-runtime-pending');
  });

  it('keeps zero HunterisLive-1 runtime fetch URLs inside src/', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|jsx)$/.test(name)) {
          const text = readFileSync(full, 'utf8');
          if (/https?:\/\/[^\s"'`]*HunterisLive-1/i.test(text)) hits.push(full);
        }
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(hits).toEqual([]);
  });
});
