import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VoiceError, cleanVoiceLangPref, getTtsSnapshot, idleTimeoutMs, mapSpeechErrorCode, matchWake, normalizeSpeech,
  resolveVoiceLang, setSpeechEngineForTests, setTtsEngineForTests, speakText, speechErrorMessage, stopSpeaking,
  subscribeTts, ttsErrorMessage, type SpeechEvent, type SpeechEngine, type SpeakOptions, type TtsEngine,
  type TtsEvent, type TtsSnapshot,
} from '../src/lib/voice';
import { createNativeSpeechEngine } from '../src/lib/voice/speech';
import { createNativeTtsEngine } from '../src/lib/voice/tts';
import type {
  NativeSpeechEvent, NativeSpeechPermissionMap, NativeTtsEvent, NativeTtsVoice, VaniSpeechPlugin, VaniTtsPlugin,
} from '../src/lib/native';

afterEach(() => {
  setSpeechEngineForTests(null);
  setTtsEngineForTests(null);
});

/* ─────────────────────────── wake word ─────────────────────────── */

describe('wake word matching', () => {
  it('normalizes case, punctuation and spacing', () => {
    expect(normalizeSpeech('  Hey,   VANI!!  ')).toBe('hey vani');
    expect(normalizeSpeech('नमस्ते वाणी')).toBe('नमस्ते वाणी');
  });

  it('matches the phrase at the start and returns the trailing command', () => {
    expect(matchWake('Hey Vani, aaj ka plan banao', 'Hey Vani')).toEqual({ matched: true, rest: 'aaj ka plan banao' });
    expect(matchWake('Hey Vani', 'Hey Vani')).toEqual({ matched: true, rest: '' });
  });

  it('is tolerant of common Hinglish / speech-engine spellings', () => {
    expect(matchWake('hai vaani ek kahani sunao', 'Hey Vani')).toEqual({ matched: true, rest: 'ek kahani sunao' });
    expect(matchWake('Hay Vanni, chai banao', 'Hey Vani')).toEqual({ matched: true, rest: 'chai banao' });
    expect(matchWake('अरे नहीं, हे वाणी समय क्या है', 'Hey Vani')).toEqual({ matched: true, rest: 'समय क्या है' });
    expect(matchWake('Wani kuch bolo', 'Vani')).toEqual({ matched: true, rest: 'kuch bolo' });
  });

  it('does not match partial words, missing phrases or empty phrases', () => {
    expect(matchWake('Hey Vaniya kuch bolo', 'Hey Vani').matched).toBe(false);
    expect(matchWake('Vani kuch bolo', 'Hey Vani').matched).toBe(false);
    expect(matchWake('kuch bhi nahi', 'Hey Vani').matched).toBe(false);
    expect(matchWake('Hey Vani kuch bolo', '   ').matched).toBe(false);
    expect(matchWake('', 'Hey Vani').matched).toBe(false);
  });

  it('supports a custom phrase', () => {
    expect(matchWake('Oye Jaan, time kya hua', 'Oye Jaan')).toEqual({ matched: true, rest: 'time kya hua' });
  });
});

/* ─────────────────────────── language + errors ─────────────────────────── */

describe('voice language helpers', () => {
  it('resolves saved language preferences and falls back safely', () => {
    expect(resolveVoiceLang('hi-IN')).toBe('hi-IN');
    expect(resolveVoiceLang('en-IN')).toBe('en-IN');
    expect(resolveVoiceLang('en-US')).toBe('en-US');
    expect(resolveVoiceLang('en-GB')).toBe('en-GB');
    expect(resolveVoiceLang('fr-FR')).toBe('hi-IN');
    expect(resolveVoiceLang(undefined)).toBe('hi-IN');
    expect(resolveVoiceLang('auto')).toBe(resolveVoiceLang('auto'));
    expect(resolveVoiceLang('auto').length).toBeGreaterThanOrEqual(2);
  });

  it('keeps auto as a stored preference and cleans junk', () => {
    expect(cleanVoiceLangPref('auto')).toBe('auto');
    expect(cleanVoiceLangPref(' en-IN ')).toBe('en-IN');
    expect(cleanVoiceLangPref('klingon')).toBe('hi-IN');
    expect(cleanVoiceLangPref(42)).toBe('hi-IN');
  });

  it('clamps voice idle timeout seconds to a sane range', () => {
    expect(idleTimeoutMs(undefined)).toBe(12000);
    expect(idleTimeoutMs('6')).toBe(6000);
    expect(idleTimeoutMs(0)).toBe(12000);
    expect(idleTimeoutMs(-5)).toBe(12000);
    expect(idleTimeoutMs(99)).toBe(40000);
    expect(idleTimeoutMs(1)).toBe(4000);
    expect(idleTimeoutMs('abc', 9)).toBe(9000);
  });

  it('maps engine errors to friendly Hinglish messages', () => {
    expect(mapSpeechErrorCode('not-allowed')).toBe('permission');
    expect(mapSpeechErrorCode('service-not-allowed')).toBe('permission');
    expect(mapSpeechErrorCode('no-speech')).toBe('no_match');
    expect(mapSpeechErrorCode('network')).toBe('network');
    expect(mapSpeechErrorCode('language-not-supported')).toBe('language');
    expect(mapSpeechErrorCode('too_many_requests')).toBe('rate_limit');
    expect(mapSpeechErrorCode('aborted')).toBe('cancelled');
    expect(mapSpeechErrorCode('weird')).toBe('unknown');
    expect(mapSpeechErrorCode(undefined)).toBe('unknown');
    expect(mapSpeechErrorCode('permission')).toBe('permission');

    expect(speechErrorMessage('permission')).toContain('Microphone');
    expect(speechErrorMessage('unsupported')).toContain('Android app');
    expect(speechErrorMessage('network')).toContain('on-device');
    expect(speechErrorMessage('no_match')).toContain('dobara');
    expect(ttsErrorMessage('tts_unavailable')).toContain('TTS engine');
    expect(ttsErrorMessage('tts_failed')).toContain('Awaaz nahi nikli');
    expect(ttsErrorMessage(undefined)).toContain('Awaaz');
  });
});

/* ─────────────────────────── native speech driver ─────────────────────────── */

function fakeSpeechPlugin(opts: { available?: boolean; onDevice?: boolean; permission?: NativeSpeechPermissionMap | 'reject' | 'request-deny' | 'request-grant' } = {}) {
  const listeners = new Set<(ev: NativeSpeechEvent) => void>();
  let perm: NativeSpeechPermissionMap = opts.permission === 'reject' || opts.permission === 'request-deny' || opts.permission === 'request-grant'
    ? { microphone: 'prompt' }
    : (opts.permission ?? { microphone: 'prompt' });
  let requestCalls = 0;
  const startCalls: Record<string, unknown>[] = [];
  let stopCalls = 0;
  let cancelCalls = 0;
  let startError: (Error & { code?: string }) | null = null;
  const plugin: VaniSpeechPlugin = {
    async available() {
      return { available: opts.available ?? true, onDevice: opts.onDevice ?? true };
    },
    async checkPermissions() {
      if (opts.permission === 'reject') throw new Error('no bridge');
      return perm;
    },
    async requestPermissions() {
      requestCalls += 1;
      if (opts.permission === 'request-deny') {
        perm = { microphone: 'denied' };
        return perm;
      }
      perm = { microphone: 'granted' };
      return perm;
    },
    async start(options) {
      startCalls.push(options);
      if (startError) throw startError;
      return { started: true };
    },
    async stop() {
      stopCalls += 1;
      return { stopped: true };
    },
    async cancel() {
      cancelCalls += 1;
      return { cancelled: true };
    },
    async addListener(_event, listener) {
      listeners.add(listener);
      return { remove: async () => { listeners.delete(listener); } };
    },
  };
  return {
    plugin,
    startCalls,
    emit: (ev: NativeSpeechEvent) => { for (const l of Array.from(listeners)) l(ev); },
    counts: () => ({ requestCalls, stopCalls, cancelCalls }),
    setStartError: (err: (Error & { code?: string }) | null) => { startError = err; },
  };
}

describe('native speech engine driver (VaniSpeech)', () => {
  it('reports availability and maps permission states', async () => {
    const fake = fakeSpeechPlugin({ available: true, permission: { microphone: 'prompt-with-rationale' } });
    const engine = createNativeSpeechEngine(fake.plugin);
    expect(engine.kind).toBe('native');
    expect(await engine.available()).toBe(true);
    expect(await engine.permission()).toBe('prompt');
    expect(await engine.requestPermission()).toBe('granted');
    expect(fake.counts().requestCalls).toBe(1);

    const missing = createNativeSpeechEngine(fakeSpeechPlugin({ available: false }).plugin);
    expect(await missing.available()).toBe(false);
  });

  it('throws permission errors from plugin.start() and maps unavailable', async () => {
    const fake = fakeSpeechPlugin();
    const engine = createNativeSpeechEngine(fake.plugin);
    const err = new Error('permission denied') as Error & { code?: string };
    err.code = 'permission_denied';
    fake.setStartError(err);
    await expect(engine.start()).rejects.toMatchObject({ name: 'VoiceError', code: 'permission' });

    const err2 = new Error('no service') as Error & { code?: string };
    err2.code = 'unavailable';
    fake.setStartError(err2);
    await expect(engine.start()).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('passes session ids and drops events from stale sessions', async () => {
    const fake = fakeSpeechPlugin();
    const engine = createNativeSpeechEngine(fake.plugin);
    const seen: SpeechEvent[] = [];
    engine.subscribe((ev) => seen.push(ev));

    await engine.start({ lang: 'en-IN', preferOffline: true, maxResults: 3 });
    expect(fake.startCalls[0]).toMatchObject({ lang: 'en-IN', preferOffline: true, partialResults: true, maxResults: 3 });
    const session1 = fake.startCalls[0].id as string;
    expect(session1).toBeTruthy();

    // Events without a session or from another session are ignored.
    fake.emit({ type: 'partial', text: 'ghost' });
    fake.emit({ type: 'partial', session: 'other', text: 'ghost' });
    fake.emit({ type: 'ready', session: session1 });
    fake.emit({ type: 'speech_start', session: session1 });
    fake.emit({ type: 'rms', session: session1, value: 0.42 });
    fake.emit({ type: 'rms', session: session1, value: 9 });
    fake.emit({ type: 'partial', session: session1, text: 'hey vani' });
    fake.emit({ type: 'final', session: session1, text: 'hey vani chai banao' });
    expect(seen).toEqual([
      { type: 'ready' },
      { type: 'speech_start' },
      { type: 'rms', value: 0.42 },
      { type: 'rms', value: 1 },
      { type: 'partial', text: 'hey vani' },
      { type: 'final', text: 'hey vani chai banao' },
    ]);

    // A new start() gets a fresh session; the old session's late events are dropped.
    await engine.start({ lang: 'hi-IN' });
    const session2 = fake.startCalls[1].id as string;
    expect(session2).not.toBe(session1);
    fake.emit({ type: 'final', session: session1, text: 'late' });
    fake.emit({ type: 'error', session: session2, code: 'no_match', message: '' });
    fake.emit({ type: 'error', session: session2, code: 'permission_denied', message: 'mic band hai' });
    expect(seen.slice(-2)).toEqual([
      { type: 'error', code: 'no_match', message: undefined },
      { type: 'error', code: 'permission', message: 'mic band hai' },
    ]);

    // cancel() clears the accepted session and forwards to the plugin.
    await engine.cancel();
    expect(fake.counts().cancelCalls).toBe(1);
    const before = seen.length;
    fake.emit({ type: 'final', session: session2, text: 'after cancel' });
    expect(seen.length).toBe(before);
  });
});

/* ─────────────────────────── native TTS driver ─────────────────────────── */

function fakeTtsPlugin() {
  const listeners = new Set<(ev: NativeTtsEvent) => void>();
  const voices: NativeTtsVoice[] = [
    { name: 'hi-in-x-hie-local', label: 'Hindi · hi-in-x-hie-local', locale: 'hi-IN', network: false },
    { name: 'en-in-x-ene-network', label: 'English (India) · en-in-x-ene-network', locale: 'en-IN', network: true },
  ];
  const spoken: Record<string, unknown>[] = [];
  let stopCalls = 0;
  let initError: Error | null = null;
  const plugin: VaniTtsPlugin = {
    async init() {
      if (initError) throw initError;
      return { ready: true, engine: 'com.example.tts', voices };
    },
    async getVoices() {
      return { voices };
    },
    async speak(options) {
      spoken.push(options);
      return { started: true };
    },
    async stop() {
      stopCalls += 1;
      return { stopped: true };
    },
    async addListener(_event, listener) {
      listeners.add(listener);
      return { remove: async () => { listeners.delete(listener); } };
    },
  };
  return {
    plugin, spoken,
    emit: (ev: NativeTtsEvent) => { for (const l of Array.from(listeners)) l(ev); },
    stopCalls: () => stopCalls,
    failInit: (err: Error | null) => { initError = err; },
  };
}

describe('native TTS engine driver (VaniTts)', () => {
  it('initializes, lists mapped voices and forwards speak / stop / events', async () => {
    const fake = fakeTtsPlugin();
    const engine = createNativeTtsEngine(fake.plugin);
    expect(engine.kind).toBe('native');

    const init = await engine.init();
    expect(init).toEqual({
      ready: true,
      engine: 'com.example.tts',
      voices: [
        { id: 'hi-in-x-hie-local', label: 'Hindi · hi-in-x-hie-local', locale: 'hi-IN', network: false },
        { id: 'en-in-x-ene-network', label: 'English (India) · en-in-x-ene-network', locale: 'en-IN', network: true },
      ],
    });
    expect((await engine.listVoices()).map((v) => v.id)).toEqual(['hi-in-x-hie-local', 'en-in-x-ene-network']);

    const events: TtsEvent[] = [];
    engine.subscribe((ev) => events.push(ev));
    await engine.speak({ text: 'Namaste', id: 'u1', lang: 'hi-IN', rate: 9, pitch: 0.01, voice: 'hi-in-x-hie-local' });
    expect(fake.spoken[0]).toMatchObject({
      text: 'Namaste', id: 'u1', lang: 'hi-IN', rate: 3, pitch: 0.3, voice: 'hi-in-x-hie-local',
    });
    await engine.speak({ text: 'Hello', id: 'u2' });
    expect(fake.spoken[1]).toMatchObject({ text: 'Hello', id: 'u2', lang: 'hi-IN', rate: 1, pitch: 1 });
    expect(fake.spoken[1].voice).toBeUndefined();

    fake.emit({ type: 'start', id: 'u1' });
    fake.emit({ type: 'done', id: 'u1' });
    fake.emit({ type: 'error', id: 'u2', code: 'tts_failed', message: 'boom' });
    expect(events).toEqual([
      { type: 'start', id: 'u1' },
      { type: 'done', id: 'u1' },
      { type: 'error', id: 'u2', code: 'tts_failed', message: 'boom' },
    ]);

    await engine.stop();
    expect(fake.stopCalls()).toBe(1);

    fake.failInit(new Error('no tts'));
    await expect(engine.init()).rejects.toMatchObject({ name: 'VoiceError', code: 'tts_unavailable' });
  });
});

/* ─────────────────────────── TTS playback controller ─────────────────────────── */

class FakeTtsEngine implements TtsEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: TtsEvent) => void>();
  spoken: SpeakOptions[] = [];
  stopCalls = 0;
  failNext: VoiceError | null = null;
  autoDone = false;

  async init() {
    return { ready: true, voices: [] };
  }
  async listVoices() {
    return [];
  }
  async speak(opts: SpeakOptions) {
    this.spoken.push(opts);
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = null;
      throw err;
    }
    if (this.autoDone) {
      this.emit({ type: 'start', id: opts.id });
      this.emit({ type: 'done', id: opts.id });
    }
  }
  async stop() {
    this.stopCalls += 1;
  }
  subscribe(listener: (ev: TtsEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit(ev: TtsEvent) {
    for (const l of Array.from(this.listeners)) l(ev);
  }
}

describe('TTS playback controller', () => {
  it('tracks speaking state across engine start/done events and ignores stale ids', async () => {
    const engine = new FakeTtsEngine();
    setTtsEngineForTests(engine);
    const seen: TtsSnapshot[] = [];
    const off = subscribeTts((s) => seen.push(s));
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null, error: null, engine: 'native' });

    await speakText({ text: 'Namaste dost', id: 'u1', lang: 'hi-IN', rate: 1.1, pitch: 0.9, voice: 'v1' });
    expect(engine.spoken[0]).toEqual({ text: 'Namaste dost', id: 'u1', lang: 'hi-IN', rate: 1.1, pitch: 0.9, voice: 'v1' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: true, speakingId: 'u1', error: null });

    engine.emit({ type: 'start', id: 'u1' });
    expect(getTtsSnapshot().speaking).toBe(true);

    // Starting another utterance stops the previous one first and swaps the id.
    await speakText({ text: 'Doosra', id: 'u2' });
    expect(engine.stopCalls).toBe(1);
    expect(getTtsSnapshot()).toMatchObject({ speaking: true, speakingId: 'u2' });

    // Done for the old id must not clear the new one.
    engine.emit({ type: 'done', id: 'u1' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: true, speakingId: 'u2' });

    engine.emit({ type: 'done', id: 'u2' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null, error: null });

    // Engine-reported error publishes a friendly Hinglish message.
    await speakText({ text: 'Teesra', id: 'u3' });
    engine.emit({ type: 'error', id: 'u3', code: 'tts_failed' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null });
    expect(getTtsSnapshot().error).toContain('Awaaz nahi nikli');

    // stopSpeaking() clears state immediately and forwards stop to the engine.
    await speakText({ text: 'Chautha', id: 'u4' });
    const stopsBefore = engine.stopCalls;
    stopSpeaking();
    expect(engine.stopCalls).toBe(stopsBefore + 1);
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null, error: null });
    engine.emit({ type: 'done', id: 'u4' });
    expect(getTtsSnapshot().speaking).toBe(false);

    expect(seen.length).toBeGreaterThan(3);
    off();
  });

  it('surfaces immediate speak failures and clears state', async () => {
    const engine = new FakeTtsEngine();
    setTtsEngineForTests(engine);
    engine.failNext = new VoiceError('tts_unavailable');
    await expect(speakText({ text: 'Namaste', id: 'fail1' })).rejects.toMatchObject({ code: 'tts_unavailable', name: 'VoiceError' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null });
    expect(getTtsSnapshot().error).toContain('TTS engine');

    // Empty text is a no-op (does not touch the engine or state).
    const before = engine.spoken.length;
    await speakText({ text: '   ', id: 'empty' });
    expect(engine.spoken.length).toBe(before);
    expect(getTtsSnapshot().speaking).toBe(false);
  });

  it('settles to idle when an engine emits start + done synchronously', async () => {
    const engine = new FakeTtsEngine();
    engine.autoDone = true;
    setTtsEngineForTests(engine);
    await speakText({ text: 'Turant khatam', id: 'quick' });
    expect(getTtsSnapshot()).toMatchObject({ speaking: false, speakingId: null, error: null });
  });

  it('exposes a fake engine kind and resets when restored', () => {
    const engine = new FakeTtsEngine();
    setTtsEngineForTests(engine);
    expect(getTtsSnapshot().engine).toBe('native');
    setTtsEngineForTests(null);
    expect(getTtsSnapshot().speaking).toBe(false);
  });
});

// Keep unused import check happy for type-only imports used in annotations above.
void (null as unknown as SpeechEngine);
void vi;
