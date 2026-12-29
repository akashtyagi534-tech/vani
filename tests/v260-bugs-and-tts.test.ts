// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TTS_ADAPTER_CONFIG,
  createHybridTtsEngine,
  loadTtsAdapterConfig,
  saveTtsAdapterConfig,
  type HybridEngineStatus,
  type NeuralTtsDriverLike,
  type TtsAdapterConfig,
} from '../src/lib/voice/ttsAdapter';
import { VoiceError, type TtsEngine, type TtsEvent } from '../src/lib/voice/types';

function makeFallback(): TtsEngine & { spoken: string[]; stopped: number } {
  const listeners = new Set<(ev: TtsEvent) => void>();
  const spoken: string[] = [];
  const engine: TtsEngine & { spoken: string[]; stopped: number } = {
    kind: 'native',
    spoken,
    stopped: 0,
    async init() { return { ready: true, voices: [] }; },
    async listVoices() { return []; },
    async speak(o) {
      spoken.push(o.text);
      listeners.forEach((fn) => fn({ type: 'start', id: o.id }));
      listeners.forEach((fn) => fn({ type: 'done', id: o.id }));
    },
    async stop() { engine.stopped += 1; },
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
  return engine;
}

function makeNeuralDriver(opts: { available?: boolean; ready?: boolean; fail?: boolean } = {}): NeuralTtsDriverLike & {
  calls: { text: string; voiceId: string; id: string; speed?: number; queue?: 'flush' | 'add' }[];
  stopped: number;
  emitEvent: (ev: TtsEvent) => void;
} {
  const listeners = new Set<(ev: TtsEvent) => void>();
  const calls: { text: string; voiceId: string; id: string; speed?: number; queue?: 'flush' | 'add' }[] = [];
  const driver: NeuralTtsDriverLike & {
    calls: { text: string; voiceId: string; id: string; speed?: number; queue?: 'flush' | 'add' }[];
    stopped: number;
    emitEvent: (ev: TtsEvent) => void;
  } = {
    calls,
    stopped: 0,
    isAvailable: () => opts.available ?? true,
    async getStatus() {
      return {
        voices: {
          piper_hi_priyamvada_int8: { ready: opts.ready ?? true },
          piper_hi_pratham_int8: { ready: false },
          piper_en_lessac_int8: { ready: false },
        },
      };
    },
    async speak(o) {
      if (opts.fail) throw new Error('Synthetic synthesis failure');
      calls.push(o);
      listeners.forEach((fn) => fn({ type: 'start', id: o.id }));
      listeners.forEach((fn) => fn({ type: 'done', id: o.id }));
      return { started: true };
    },
    async stop() { driver.stopped += 1; },
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    emitEvent(ev) {
      listeners.forEach((fn) => fn(ev));
    },
  };
  return driver;
}

describe('Vani Ultra v2.6.0 — offline Piper TTS routing & bug fixes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists sherpa-piper-offline mode and neuralVoiceId safely', () => {
    saveTtsAdapterConfig({
      ...DEFAULT_TTS_ADAPTER_CONFIG,
      mode: 'sherpa-piper-offline',
      neuralVoiceId: 'piper_hi_pratham_int8',
    });
    const loaded = loadTtsAdapterConfig();
    expect(loaded.mode).toBe('sherpa-piper-offline');
    expect(loaded.neuralVoiceId).toBe('piper_hi_pratham_int8');

    localStorage.setItem('vani.tts.adapter.v1', JSON.stringify({
      mode: 'sherpa-piper-offline',
      neuralVoiceId: 'unknown-voice',
    }));
    expect(loadTtsAdapterConfig().neuralVoiceId).toBe('piper_hi_priyamvada_int8');
  });

  it('routes ready Piper voice with speed & queue:add and forwards events', async () => {
    const fallback = makeFallback();
    const neural = makeNeuralDriver({ available: true, ready: true });
    let lastStatus: HybridEngineStatus | null = null;
    const cfg: TtsAdapterConfig = {
      ...DEFAULT_TTS_ADAPTER_CONFIG,
      mode: 'sherpa-piper-offline',
      neuralVoiceId: 'piper_hi_priyamvada_int8',
    };
    const engine = createHybridTtsEngine({
      fallback,
      neuralTts: neural,
      getConfig: () => cfg,
      onStatus: (s) => { lastStatus = s; },
    });
    const events: TtsEvent[] = [];
    engine.subscribe((ev) => events.push(ev));

    await engine.speak({ text: 'Namaste dost!', id: 's1', rate: 1.15, queue: 'add' });
    expect(fallback.spoken).toEqual([]);
    expect(neural.calls).toEqual([
      { text: 'Namaste dost!', voiceId: 'piper_hi_priyamvada_int8', id: 's1', speed: 1.15, queue: 'add' },
    ]);
    expect(lastStatus).toEqual({
      activeBackend: 'sherpa-piper-offline',
      online: false,
      lowMemory: false,
      lastFallbackReason: null,
    });
    expect(events.map((e) => e.type)).toEqual(['start', 'done']);

    await engine.stop();
    expect(neural.stopped).toBe(1);
    expect(fallback.stopped).toBe(1);
  });

  it('falls back to Android System TTS when pack is unextracted or low-memory', async () => {
    const fallback = makeFallback();
    const neural = makeNeuralDriver({ available: true, ready: false });
    const statuses: HybridEngineStatus[] = [];
    const engine = createHybridTtsEngine({
      fallback,
      neuralTts: neural,
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        neuralVoiceId: 'piper_hi_priyamvada_int8',
        autoFallback: true,
      }),
      onStatus: (s) => { statuses.push(s); },
    });

    await engine.speak({ text: 'Fallback test' });
    expect(neural.calls).toHaveLength(0);
    expect(fallback.spoken).toEqual(['Fallback test']);
    expect(statuses[statuses.length - 1]?.activeBackend).toBe('android-system');
    expect(statuses[statuses.length - 1]?.lastFallbackReason).toContain('not downloaded/extracted');

    const lowMemEngine = createHybridTtsEngine({
      fallback,
      neuralTts: makeNeuralDriver({ available: true, ready: true }),
      isLowMemory: () => true,
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        autoFallback: true,
      }),
      onStatus: (s) => { statuses.push(s); },
    });
    await lowMemEngine.speak({ text: 'Low RAM test' });
    expect(statuses[statuses.length - 1]?.lowMemory).toBe(true);
    expect(statuses[statuses.length - 1]?.lastFallbackReason).toContain('Low-memory');
  });

  it('rejects cleanly when autoFallback is false and offline pack is missing or fails', async () => {
    const fallback = makeFallback();
    const events: TtsEvent[] = [];
    const onError = vi.fn((ev: TtsEvent) => events.push(ev));

    const missingPack = createHybridTtsEngine({
      fallback,
      neuralTts: makeNeuralDriver({ available: true, ready: false }),
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        autoFallback: false,
      }),
    });
    missingPack.subscribe(onError);
    await expect(missingPack.speak({ text: 'Strict missing', id: 'm1' })).rejects.toBeInstanceOf(VoiceError);
    expect(fallback.spoken).toEqual([]);
    expect(events.some((e) => e.type === 'error' && e.id === 'm1')).toBe(true);

    const failingPack = createHybridTtsEngine({
      fallback,
      neuralTts: makeNeuralDriver({ available: true, ready: true, fail: true }),
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        autoFallback: false,
      }),
    });
    await expect(failingPack.speak({ text: 'Strict fail' })).rejects.toThrow('Synthetic synthesis failure');
  });

  it('ships native NFC UTF-8 fix, Piper queue support, R8 keep rules, and pycache hygiene', () => {
    const root = resolve(__dirname, '..');
    const hce = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniHceService.java'), 'utf8');
    expect(hce).toContain('truncateUtf8(payload, 240)');
    expect(hce).toContain('(full[end] & 0xC0) == 0x80');

    const ntts = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniNeuralTtsPlugin.java'), 'utf8');
    expect(ntts).toContain('boolean append = "add".equals(call.getString("queue", "flush"));');
    expect(ntts).toContain('if (!append) stopTrackImmediate();');

    const pg = readFileSync(resolve(root, 'android/app/proguard-rules.pro'), 'utf8');
    expect(pg).toContain('-keep class org.apache.commons.compress.compressors.bzip2.** { *; }');
    expect(pg).toContain('-keep class org.apache.commons.compress.archivers.tar.** { *; }');

    const gi = readFileSync(resolve(root, '.gitignore'), 'utf8');
    expect(gi).toContain('__pycache__/');
    expect(gi).toContain('*.py[cod]');

    const collector = readFileSync(resolve(root, 'scripts/wakeword/collect_dataset.py'), 'utf8');
    expect(collector).toContain('--consent-confirmed');
    expect(collector).toContain('dataset_manifest.json');
  });
});
