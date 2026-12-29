// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { detectSpeechLanguage } from '../src/lib/voice/language';
import {
  DEFAULT_TTS_ADAPTER_CONFIG,
  createHybridTtsEngine,
  type HybridEngineStatus,
  type NeuralTtsDriverLike,
} from '../src/lib/voice/ttsAdapter';
import { createVoskSpeechEngine, loadSttMode, saveSttMode } from '../src/lib/voice/speech';
import type { SpeechEngine, SpeechEvent, TtsEngine, TtsEvent } from '../src/lib/voice/types';
import type { VaniVoskEvent, VaniVoskPlugin } from '../src/lib/native';
import {
  estimateTokens,
  loadUsageLedger,
  recordAiUsage,
  resetUsageLedger,
  summarizeUsage,
} from '../src/lib/ai/usage';
import { runWebResearch } from '../src/lib/tools/webSearch';
import type { HttpTransport } from '../src/lib/ai/transport';

function makeFallbackTts(): TtsEngine & { spoken: string[] } {
  const ls = new Set<(ev: TtsEvent) => void>();
  const spoken: string[] = [];
  return {
    kind: 'native',
    spoken,
    async init() { return { ready: true, voices: [] }; },
    async listVoices() { return []; },
    async speak(o) { spoken.push(o.text); },
    async stop() {},
    subscribe(fn) { ls.add(fn); return () => { ls.delete(fn); }; },
  };
}

function makeNeural(readyMap: Record<string, boolean>): NeuralTtsDriverLike & { picked: string[] } {
  const ls = new Set<(ev: TtsEvent) => void>();
  const picked: string[] = [];
  return {
    picked,
    isAvailable: () => true,
    async getStatus() {
      return {
        voices: {
          piper_hi_priyamvada_int8: { ready: Boolean(readyMap.piper_hi_priyamvada_int8) },
          piper_hi_pratham_int8: { ready: Boolean(readyMap.piper_hi_pratham_int8) },
          piper_en_lessac_int8: { ready: Boolean(readyMap.piper_en_lessac_int8) },
        },
      };
    },
    async speak(o) { picked.push(o.voiceId); return { started: true }; },
    async pause() { return { paused: true }; },
    async resume() { return { resumed: true }; },
    async stop() { return { stopped: true }; },
    subscribe(fn) { ls.add(fn); return () => { ls.delete(fn); }; },
  };
}

describe('Vani Ultra v2.7.0 integrations', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('detects Devanagari, Hinglish, and English accurately for Piper voice switching', () => {
    expect(detectSpeechLanguage('नमस्ते, मैं वाणी हूँ।')).toBe('hi');
    expect(detectSpeechLanguage('Namaste bhai, aaj mausam kaisa hai?')).toBe('hi');
    expect(detectSpeechLanguage('The battery is currently at eighty percent charge.')).toBe('en');
    expect(detectSpeechLanguage('')).toBe('hi');
  });

  it('auto-switches extracted HI/EN Piper packs and cascades Remote -> Piper -> Android TTS', async () => {
    const fb = makeFallbackTts();
    const neural = makeNeural({ piper_hi_priyamvada_int8: true, piper_en_lessac_int8: true });
    const engine = createHybridTtsEngine({
      fallback: fb,
      neuralTts: neural,
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        neuralVoiceId: 'piper_hi_priyamvada_int8',
        autoSwitchNeuralLang: true,
      }),
    });
    await engine.speak({ text: 'Please open the settings menu now.' });
    await engine.speak({ text: 'Aaj ka weather bahut accha hai dost.' });
    expect(neural.picked).toEqual(['piper_en_lessac_int8', 'piper_hi_priyamvada_int8']);

    // Respect autoSwitchNeuralLang: false
    const fixedNeural = makeNeural({ piper_hi_priyamvada_int8: true, piper_en_lessac_int8: true });
    const fixedEngine = createHybridTtsEngine({
      fallback: makeFallbackTts(),
      neuralTts: fixedNeural,
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'sherpa-piper-offline',
        neuralVoiceId: 'piper_hi_priyamvada_int8',
        autoSwitchNeuralLang: false,
      }),
    });
    await fixedEngine.speak({ text: 'This sentence is purely English.' });
    expect(fixedNeural.picked).toEqual(['piper_hi_priyamvada_int8']);

    // Remote failure cascades to ready local Piper before Android System TTS
    const statuses: HybridEngineStatus[] = [];
    const cascadeFb = makeFallbackTts();
    const cascadeNeural = makeNeural({ piper_hi_priyamvada_int8: true });
    const cascadeEngine = createHybridTtsEngine({
      fallback: cascadeFb,
      neuralTts: cascadeNeural,
      fetchImpl: (async () => { throw new Error('PC offline'); }) as unknown as typeof fetch,
      getConfig: () => ({
        ...DEFAULT_TTS_ADAPTER_CONFIG,
        mode: 'hunter-tts-lab',
        serverUrl: 'https://pc.example.com:8443',
        autoFallback: true,
      }),
      onStatus: (s) => { statuses.push(s); },
    });
    await cascadeEngine.speak({ text: 'Namaste dost' });
    expect(cascadeNeural.picked).toEqual(['piper_hi_priyamvada_int8']);
    expect(cascadeFb.spoken).toEqual([]);
    expect(statuses[statuses.length - 1]?.lastFallbackReason).toContain('local Piper');
  });

  it('wires offline Vosk STT with fallback to Android SpeechRecognizer when pack missing', async () => {
    saveSttMode('vosk-offline');
    expect(loadSttMode()).toBe('vosk-offline');

    const listeners: ((ev: VaniVoskEvent) => void)[] = [];
    const started: string[] = [];
    let hiReady = true;
    const fakeVosk = {
      getStatus: async () => ({
        runtimeAvailable: true,
        hiZipDownloaded: hiReady,
        hiReady,
        enInZipDownloaded: false,
        enInReady: false,
        listening: false,
        loadedLang: '',
      }),
      startListening: async (o: { lang?: string }) => {
        started.push(o.lang || '');
        listeners.forEach((fn) => fn({ type: 'state', text: 'listening' }));
        listeners.forEach((fn) => fn({ type: 'partial', text: 'namaste' }));
        listeners.forEach((fn) => fn({ type: 'final', text: 'namaste vani' }));
        return { listening: true };
      },
      stopListening: async () => ({ listening: false }),
      extractModel: async () => ({ ready: true, modelId: 'vosk_small_hi', path: 'x' }),
      deleteModel: async () => ({ deleted: true, modelId: 'vosk_small_hi' }),
      addListener: async (_n: 'voskEvent', fn: (ev: VaniVoskEvent) => void) => {
        listeners.push(fn);
        return { remove: async () => {} };
      },
    } as unknown as VaniVoskPlugin;

    let fallbackStarts = 0;
    const fallbackSpeech: SpeechEngine = {
      kind: 'native',
      available: async () => true,
      permission: async () => 'granted',
      requestPermission: async () => 'granted',
      start: async () => { fallbackStarts += 1; },
      stop: async () => {},
      cancel: async () => {},
      subscribe: () => () => {},
    };

    const stt = createVoskSpeechEngine(fakeVosk, fallbackSpeech);
    const events: SpeechEvent[] = [];
    stt.subscribe((e) => events.push(e));
    await stt.start({ lang: 'hi-IN' });
    expect(started).toEqual(['hi-IN']);
    expect(fallbackStarts).toBe(0);
    expect(events.map((e) => e.type)).toContain('final');

    hiReady = false;
    await stt.start({ lang: 'en-IN' });
    expect(fallbackStarts).toBe(1);
  });

  it('tracks AI token/usage stats across all 6 providers and returns honest web research citations', async () => {
    expect(estimateTokens('12345678')).toBe(2);
    recordAiUsage({ provider: 'gemini', ok: true, promptTokens: 40, completionTokens: 60 });
    recordAiUsage({ provider: 'openai', ok: false, offline: true, promptTokens: 10, error: 'Offline' });
    recordAiUsage({ provider: 'deepseek', ok: true, promptTokens: 20, completionTokens: 30 });
    const summary = summarizeUsage(loadUsageLedger());
    expect(summary).toEqual({ totalRequests: 3, totalErrors: 1, totalTokens: 160 });
    expect(loadUsageLedger().openai.offlineBlocked).toBe(1);
    resetUsageLedger();
    expect(summarizeUsage(loadUsageLedger()).totalRequests).toBe(0);

    const fakeTransport: HttpTransport = {
      kind: 'web',
      async request(req) {
        if (req.url.includes('wikipedia.org')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify([
              'Kotlin',
              ['Kotlin (programming language)'],
              ['Cross-platform JVM language.'],
              ['https://en.wikipedia.org/wiki/Kotlin_(programming_language)'],
            ]),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            Heading: 'Kotlin',
            AbstractText: 'Statically typed language.',
            AbstractURL: 'javascript:alert(1)',
          }),
        };
      },
      async stream() { return { status: 200, headers: {} }; },
    };

    const res = await runWebResearch('Kotlin', { transport: fakeTransport });
    expect(res.ok).toBe(true);
    expect(res.citations).toHaveLength(1);
    expect(res.citations[0].url).toBe('https://en.wikipedia.org/wiki/Kotlin_(programming_language)');

    const offlineTransport: HttpTransport = {
      kind: 'web',
      async request() { throw new Error('offline'); },
      async stream() { throw new Error('offline'); },
    };
    const off = await runWebResearch('Kotlin', { transport: offlineTransport });
    expect(off.ok).toBe(false);
    expect(off.summary).toContain('offline');
  });

  it('passes native AudioFocus/pause-resume, manifest exported audit, and AAB pipeline checks', () => {
    const root = resolve(__dirname, '..');
    const ntts = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniNeuralTtsPlugin.java'), 'utf8');
    expect(ntts).toContain('AudioFocusRequest');
    expect(ntts).toContain('public void pause(PluginCall call)');
    expect(ntts).toContain('public void resume(PluginCall call)');

    const manifest = readFileSync(resolve(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    // Unprotected receivers/providers must stay exported="false"
    expect(manifest).toMatch(/VaniReminderReceiver"[\s\S]{0,80}exported="false"/);
    expect(manifest).toMatch(/VaniBootReceiver"[\s\S]{0,80}exported="false"/);
    expect(manifest).toMatch(/FileProvider"[\s\S]{0,160}exported="false"/);

    const localBuild = readFileSync(resolve(root, 'scripts/build-android-local.sh'), 'utf8');
    expect(localBuild).toContain('bundleRelease');

    const ci = readFileSync(resolve(root, '.github/workflows/android.yml'), 'utf8');
    expect(ci).toContain('bundleRelease');
    expect(ci).toContain('jarsigner -verify');
  });
});
