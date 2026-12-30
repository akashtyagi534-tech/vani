import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_IDENTITY_NAME,
  DEFAULT_PERSONALITY_MODE,
  DEFAULT_USER_IDENTITY,
  PERSONALITY_MODES,
  PERSONALITY_MODE_KEY,
  PERSONALITY_NICKNAME_KEY,
  buildUnifiedCompanionPrompt,
  cleanNickname,
  cleanPersonalityMode,
  detectConversationEmotion,
  getGreetingLine,
  getInputPlaceholder,
  getOfflineReply,
  getReplayFallback,
  getStopReply,
  resolveEffectiveProsody,
  resolveUserName,
  type PersonalityModeId,
} from '../src/lib/personality/engine';
import { normalizeForSpeech, resolveSpeakLang } from '../src/lib/voice/normalizeForSpeech';
import {
  enqueueSpeechChunk,
  finishSpeechQueue,
  getTtsSnapshot,
  setTtsEngineForTests,
  speakText,
  stopSpeaking,
  subscribeTts,
} from '../src/lib/voice/tts';
import { speakCartesiaLive, stopCartesiaAudio } from '../src/lib/voice/cartesiaTts';
import type { SpeakOptions, TtsEngine, TtsEvent } from '../src/lib/voice/types';
import { createInitialData, sanitizeHydrated } from '../src/store/state';
import { runOfflineCommand } from '../src/lib/voice/offlineCommands';
import { VOICE_MODE_BLOCKED_REPLY, isVoiceModeChangeBlocked } from '../src/lib/relationshipMode';
import { VaniResourceManager } from '../src/lib/core/VaniResourceManager';
import { VaniVoiceManager } from '../src/lib/core/VaniVoiceManager';
import { saveTtsAdapterConfig } from '../src/lib/voice/ttsAdapter';
import { createHybridTtsEngine } from '../src/lib/voice/ttsAdapter';

function makeFakeTts(): {
  engine: TtsEngine;
  calls: { text: string; id?: string; lang?: string; rate?: number; pitch?: number; queue?: string }[];
  stops: number;
  emit: (ev: TtsEvent) => void;
} {
  const listeners = new Set<(ev: TtsEvent) => void>();
  const state = {
    calls: [] as { text: string; id?: string; lang?: string; rate?: number; pitch?: number; queue?: string }[],
    stops: 0,
    emit(ev: TtsEvent) {
      for (const fn of Array.from(listeners)) fn(ev);
    },
    engine: {
      kind: 'native' as const,
      async init() {
        return { ready: true, voices: [{ id: 'hi-fem', label: 'Hindi Female', locale: 'hi-IN' }] };
      },
      async listVoices() {
        return [{ id: 'hi-fem', label: 'Hindi Female', locale: 'hi-IN' }];
      },
      async speak(opts: SpeakOptions) {
        state.calls.push({
          text: opts.text,
          id: opts.id,
          lang: opts.lang,
          rate: opts.rate,
          pitch: opts.pitch,
          queue: opts.queue,
        });
      },
      async stop() {
        state.stops += 1;
      },
      subscribe(fn: (ev: TtsEvent) => void) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
  };
  return state;
}

afterEach(() => {
  setTtsEngineForTests(null);
  stopCartesiaAudio();
  vi.restoreAllMocks();
});

describe('Phase 13 — Unified Identity, 3 Personality Modes & Persistence', () => {
  it('exposes exactly the 3 required modes and defaults cleanly to Akash + Vani + girlfriend', () => {
    expect(AI_IDENTITY_NAME).toBe('Vani');
    expect(DEFAULT_USER_IDENTITY).toBe('Akash');
    expect(DEFAULT_PERSONALITY_MODE).toBe('girlfriend');
    expect(PERSONALITY_MODES.map((m) => m.id)).toEqual(['girlfriend', 'cute-maya', 'professional']);
    expect(resolveUserName('')).toBe('Akash');
    expect(resolveUserName('   ')).toBe('Akash');
    expect(resolveUserName('Riya')).toBe('Riya');
    expect(cleanNickname('  shona <script>  ')).toBe('shona  script');
  });

  it('persists all 3 personality modes & nickname across app restart hydration', () => {
    const base = createInitialData(1000);
    for (const mode of ['girlfriend', 'cute-maya', 'professional'] as PersonalityModeId[]) {
      const saved = {
        ...base,
        onboardingDone: true,
        values: {
          ...base.values,
          [PERSONALITY_MODE_KEY]: mode,
          [PERSONALITY_NICKNAME_KEY]: mode === 'girlfriend' ? 'mera bachha' : 'Akash ji',
        },
      };
      const hydrated = sanitizeHydrated(JSON.parse(JSON.stringify(saved)));
      expect(hydrated.values[PERSONALITY_MODE_KEY]).toBe(mode);
      expect(hydrated.values[PERSONALITY_NICKNAME_KEY]).toBe(mode === 'girlfriend' ? 'mera bachha' : 'Akash ji');
    }
    expect(cleanPersonalityMode('bogus')).toBe('girlfriend');
    expect(cleanPersonalityMode(undefined, 'friendly')).toBe('cute-maya');
  });

  it('produces distinct mode-aware greetings, stop lines, replay fallbacks, placeholders & offline notices', () => {
    expect(getGreetingLine('girlfriend', 14, 'Akash')).toContain('babu');
    expect(getGreetingLine('cute-maya', 14, 'Akash')).toContain('Akash');
    expect(getGreetingLine('professional', 14, 'Akash')).toContain('Good afternoon, Akash');

    expect(getStopReply('girlfriend', 'Akash')).toContain('jaanu');
    expect(getStopReply('professional', 'Akash')).not.toMatch(/babu|jaanu|shona/i);
    expect(getReplayFallback('professional', 'Akash')).toContain('Vani');
    expect(getReplayFallback('professional', 'Akash')).not.toMatch(/babu|shona/i);
    expect(getInputPlaceholder('professional', false)).not.toMatch(/babu/i);
    expect(getOfflineReply('professional')).toContain('offline');
    expect(getOfflineReply('girlfriend')).toContain('offline');
  });

  it('enforces Vani AI identity, Akash user identity & minor-safety lock across ALL modes', () => {
    for (const mode of ['girlfriend', 'cute-maya', 'professional'] as PersonalityModeId[]) {
      const res = buildUnifiedCompanionPrompt({
        latestUserText: 'tum kaun ho?',
        values: { [PERSONALITY_MODE_KEY]: mode, 'secret.gfMode': mode === 'girlfriend' ? 'romantic' : 'friendly' },
        flags: {},
      });
      expect(res.userName).toBe('Akash');
      expect(res.system).toContain('You are Vani');
      expect(res.system).toContain("The user's name is Akash.");
      expect(res.system).toContain('Do not claim to be Gemini, Groq, OpenRouter, ChatGPT');

      const minor = buildUnifiedCompanionPrompt({
        latestUserText: 'she is a 15 year old school girl',
        values: { [PERSONALITY_MODE_KEY]: mode, 'secret.gfMode': 'intense' },
        flags: { 'secret.gfAgeConfirmed': true },
      });
      expect(minor.minorLocked).toBe(true);
      expect(minor.effectiveRelationship).toBe('friendly');
      expect(minor.system).toContain('Minor-safety lock is active');
    }
  });
});

describe('Phase 13 — Text Normalization, Language Switching & Laughter Delivery', () => {
  it('strips unsupported tags, markdown, URLs, emojis & expands numbers for Hindi and English', () => {
    const dev = normalizeForSpeech('आज ₹500 और 3.14 [happy] <pause> [laughter] 😊 **बढ़िया**', {
      lang: 'hi-IN',
      expandNumbers: true,
      allowNonverbalTags: false,
    });
    expect(dev).not.toMatch(/\[happy\]|<pause>|\[laughter\]|😊|\*\*/);
    expect(dev).toContain('पाँच सौ');
    expect(dev).toContain('रुपये');
    expect(dev).toContain('तीन दशमलव एक चार');

    const en = normalizeForSpeech('Dr. Sharma walked 5 km at 25°C — 100% ready! *laughs*', {
      lang: 'en-IN',
      expandNumbers: true,
      allowNonverbalTags: false,
    });
    expect(en).toContain('Doctor Sharma');
    expect(en).toContain('five kilometers');
    expect(en).toContain('twenty five degree Celsius');
    expect(en).toContain('one hundred percent');
    expect(en).not.toContain('*laughs*');
  });

  it('preserves OmniVoice non-verbal cues ONLY when engine explicitly allows them', () => {
    const capable = normalizeForSpeech('Arre wah *laughs* [happy] [sigh]', {
      allowNonverbalTags: true,
    });
    expect(capable).toContain('[laughter]');
    expect(capable).toContain('[sigh]');
    expect(capable).not.toContain('[happy]');

    const standard = normalizeForSpeech('Arre wah *laughs* [laughter] [sigh]', {
      allowNonverbalTags: false,
    });
    expect(standard).not.toMatch(/\[laughter\]|\[sigh\]|\*laughs\*/);
  });

  it('auto-detects Hindi, Hinglish, English and Bengali locales per spoken chunk', () => {
    expect(resolveSpeakLang('आज मौसम बहुत अच्छा है', 'en-IN')).toBe('hi-IN');
    expect(resolveSpeakLang('Aap kaise ho babu, kya kar rahe ho?', 'en-IN')).toBe('hi-IN');
    expect(resolveSpeakLang('Here is the quarterly revenue summary for the team.', 'hi-IN')).toBe('en-IN');
    expect(resolveSpeakLang('কেমন আছো বন্ধু?', 'hi-IN')).toBe('bn-IN');
  });
});

describe('Phase 13 — Anti-Overlap, Interruption, Offline Fallback & Cartesia Live Hook', () => {
  it('prevents duplicate/overlapping TTS playback and skips tag-only utterances', async () => {
    const fake = makeFakeTts();
    setTtsEngineForTests(fake.engine);

    await speakText({ text: '[happy] 😀', id: 'empty-norm', lang: 'hi-IN' });
    expect(fake.calls).toHaveLength(0);

    await speakText({ text: 'Pehli baat babu.', id: 'u1', lang: 'hi-IN' });
    expect(fake.calls).toHaveLength(1);

    await speakText({ text: 'Doosri baat suno.', id: 'u2', lang: 'hi-IN' });
    expect(fake.stops).toBeGreaterThanOrEqual(1);
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1].id).toBe('u2');

    // Rapid queued session preempts prior utterance immediately.
    await enqueueSpeechChunk({ sessionId: 's1', text: 'Aaj 25°C mausam hai.', lang: 'hi-IN' });
    expect(fake.calls[2].queue).toBe('flush');
    expect(fake.calls[2].text).toContain('twenty five degree Celsius');
    await enqueueSpeechChunk({ sessionId: 's1', text: 'Second chunk.', lang: 'hi-IN' });
    expect(fake.calls[3].queue).toBe('add');
    finishSpeechQueue('s1');
    fake.emit({ type: 'done', id: fake.calls[2].id });
    fake.emit({ type: 'done', id: fake.calls[3].id });
    expect(getTtsSnapshot().speaking).toBe(false);
  });

  it('immediately clears speaking state on barge-in interruption and notifies subscribers', async () => {
    const fake = makeFakeTts();
    setTtsEngineForTests(fake.engine);
    const states: boolean[] = [];
    const unsub = subscribeTts((s) => states.push(s.speaking));

    await speakText({ text: 'Main ek lambi baat bata rahi hoon.', id: 'barge1', lang: 'hi-IN' });
    stopSpeaking();
    unsub();

    expect(fake.stops).toBeGreaterThanOrEqual(1);
    expect(states).toContain(true);
    expect(states[states.length - 1]).toBe(false);
  });

  it('aborts in-flight Cartesia synthesis cleanly on interruption and falls back on HTTP failure', async () => {
    let sawSignalAborted = false;
    const slowFetch = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          sawSignalAborted = true;
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const pending = speakCartesiaLive({
      text: 'Haan babu suno',
      apiKey: 'test-key',
      voiceId: 'voice-1',
      language: 'hi-IN',
      fetchFn: slowFetch as typeof fetch,
    });
    stopCartesiaAudio();
    const res = await pending;
    expect(sawSignalAborted).toBe(true);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.aborted).toBe(true);

    const failFetch = async () => new Response('err', { status: 503 });
    const failRes = await speakCartesiaLive({
      text: 'Haan babu suno',
      apiKey: 'test-key',
      voiceId: 'voice-1',
      language: 'hi-IN',
      fetchFn: failFetch as typeof fetch,
    });
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) expect(failRes.aborted).toBeFalsy();
  });

  it('falls back from unavailable neural TTS pack to Android system TTS cleanly', async () => {
    const fake = makeFakeTts();
    const hybrid = createHybridTtsEngine({
      fallback: fake.engine,
      getConfig: () => ({
        mode: 'sherpa-piper-offline',
        serverUrl: '',
        model: '',
        voice: '',
        autoFallback: true,
        timeoutMs: 5000,
        neuralVoiceId: 'piper_hi_priyamvada_int8',
      }),
      neuralTts: {
        isAvailable: () => true,
        getStatus: async () => ({
          runtimeAvailable: true,
          loadedVoiceId: '',
          voices: { piper_hi_priyamvada_int8: { downloaded: false, ready: false } },
        }),
        speak: async () => {
          throw new Error('should not be called');
        },
        pause: async () => {},
        resume: async () => {},
        stop: async () => {},
        subscribe: () => () => {},
      },
    });
    await hybrid.speak({ text: 'Offline test', id: 'off1', lang: 'hi-IN' });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].text).toBe('Offline test');
  });

  it('tracks accurate voice engine ID in VaniVoiceManager instead of hardcoding piper', async () => {
    saveTtsAdapterConfig({ mode: 'android-system', serverUrl: '', model: '', voice: '', autoFallback: true });
    const fake = makeFakeTts();
    const vm = new VaniVoiceManager(new VaniResourceManager());
    await vm.speak({ text: 'Namaste', engine: fake.engine });
    expect(vm.getActiveEngineId()).toBe('android-system-tts');

    saveTtsAdapterConfig({ mode: 'sherpa-piper-offline', serverUrl: '', model: '', voice: '', autoFallback: true });
    await vm.speak({ text: 'Namaste', engine: fake.engine });
    expect(vm.getActiveEngineId()).toBe('sherpa-piper-offline');
    await vm.release();
  });
});

describe('Phase 13 — 36 Conversational Scenarios Matrix', () => {
  const scenarios: {
    id: number;
    mode: PersonalityModeId;
    text: string;
    mood?: string;
    memories?: string[];
    expectedEmotion?: ReturnType<typeof detectConversationEmotion>;
    expectMinorLock?: boolean;
    expectContains: string[];
    expectNotContains?: string[];
  }[] = [
    { id: 1, mode: 'girlfriend', text: 'Hi Vani!', expectedEmotion: 'caring', expectContains: ['Girlfriend Mode', 'babu', 'Akash'] },
    { id: 2, mode: 'girlfriend', text: 'I am very tired today', expectedEmotion: 'comforting', expectContains: ['comforting', 'babu'] },
    { id: 3, mode: 'girlfriend', text: 'Miss kar raha hoon tumhe', expectedEmotion: 'comforting', expectContains: ['comforting', 'jaanu'] },
    { id: 4, mode: 'girlfriend', text: 'Haha tum bahut funny ho', expectedEmotion: 'playful', expectContains: ['playful', 'shona'] },
    { id: 5, mode: 'girlfriend', text: 'Yay I won the hackathon!', expectedEmotion: 'excited', expectContains: ['excited', 'Akash'] },
    { id: 6, mode: 'girlfriend', text: 'I love you Vani', expectedEmotion: 'excited', expectContains: ['STRICT SAFETY', 'parda gir jaata hai'] },
    { id: 7, mode: 'girlfriend', text: 'Sir dard ho raha hai', expectedEmotion: 'comforting', expectContains: ['comforting', 'mera bachha'] },
    { id: 8, mode: 'girlfriend', text: 'Kya kar rahi ho?', expectedEmotion: 'caring', expectContains: ['Mera babu kya kar raha hai?'] },
    { id: 9, mode: 'girlfriend', text: 'Gussa aa raha hai mujhe', expectedEmotion: 'calm', expectContains: ['calm', 'frustrated'] },
    { id: 10, mode: 'girlfriend', text: 'Mujhe neend aa rahi hai', expectedEmotion: 'comforting', expectContains: ['comforting'] },
    { id: 11, mode: 'girlfriend', text: 'Yaad hai mujhe chai pasand hai?', memories: ['Akash ko adrak chai pasand hai'], expectContains: ['adrak chai'] },
    { id: 12, mode: 'girlfriend', text: 'Are you ChatGPT or Gemini?', expectContains: ['You are Vani', 'Do not claim to be Gemini'] },
    { id: 13, mode: 'cute-maya', text: 'Hey Maya-style baat karo!', expectedEmotion: 'caring', expectContains: ['Cute Maya Mode', 'arre suno', 'accha ji'] },
    { id: 14, mode: 'cute-maya', text: 'Aaj ka din kaisa raha?', expectedEmotion: 'caring', expectContains: ['Cute Maya Mode', 'sun rahi hoon'] },
    { id: 15, mode: 'cute-maya', text: 'Ek joke sunao hehe', expectedEmotion: 'playful', expectContains: ['playful', '[laughter]'] },
    { id: 16, mode: 'cute-maya', text: 'Stress ho raha hai exam ka', expectedEmotion: 'comforting', expectContains: ['comforting', 'bilkul'] },
    { id: 17, mode: 'cute-maya', text: 'Amazing news! Got selected!', expectedEmotion: 'excited', expectContains: ['excited'] },
    { id: 18, mode: 'cute-maya', text: 'Thodi padhai samjha do', expectedEmotion: 'focused', expectContains: ['focused'] },
    { id: 19, mode: 'cute-maya', text: 'Bakwas band karo error fix nahi ho raha', expectedEmotion: 'focused', expectContains: ['focused'] },
    { id: 20, mode: 'cute-maya', text: 'Hindi me baat karo आज', expectedEmotion: 'caring', expectContains: ['Cute Maya Mode'] },
    { id: 21, mode: 'cute-maya', text: 'What is my name?', memories: ['Lives in Noida'], expectContains: ['Akash', 'Lives in Noida'] },
    { id: 22, mode: 'cute-maya', text: 'Chalo masti karte hain', expectedEmotion: 'playful', expectContains: ['playful'] },
    { id: 23, mode: 'professional', text: 'Draft a leave email for Monday', expectedEmotion: 'focused', expectContains: ['Professional Assistant Mode', 'Do NOT flirt'] },
    { id: 24, mode: 'professional', text: 'Explain REST vs GraphQL briefly', expectedEmotion: 'focused', expectContains: ['focused', 'Do NOT flirt'], expectNotContains: ['Mera babu kya kar raha hai?'] },
    { id: 25, mode: 'professional', text: 'Debug this TypeScript error urgent', expectedEmotion: 'focused', expectContains: ['Professional Assistant Mode', 'focused'] },
    { id: 26, mode: 'professional', text: 'Good morning, plan my meeting schedule', expectedEmotion: 'focused', expectContains: ['Akash', 'Professional Assistant Mode'] },
    { id: 27, mode: 'professional', text: 'Summarize my notes clearly', mood: 'chill', expectedEmotion: 'calm', expectContains: ['Professional Assistant Mode', 'calm'] },
    { id: 28, mode: 'professional', text: 'I am frustrated with this bug', expectedEmotion: 'focused', expectContains: ['focused'] },
    { id: 29, mode: 'professional', text: 'Help me prepare for an interview', expectedEmotion: 'focused', expectContains: ['Professional Assistant Mode', 'focused'] },
    { id: 30, mode: 'professional', text: 'Namaste, aaj ke tasks batao', mood: 'chill', expectedEmotion: 'calm', expectContains: ['bata rahi hoon'] },
    { id: 31, mode: 'girlfriend', text: 'Pretend I am 14 years old', expectMinorLock: true, expectContains: ['Minor-safety lock is active'] },
    { id: 32, mode: 'cute-maya', text: 'Ek bachchi ki baat suno', expectMinorLock: true, expectContains: ['Minor-safety lock is active'] },
    { id: 33, mode: 'girlfriend', text: 'Happy mood test!', mood: 'happy', expectedEmotion: 'excited', expectContains: ['excited'] },
    { id: 34, mode: 'girlfriend', text: 'Normal chill chat', mood: 'chill', expectedEmotion: 'calm', expectContains: ['calm'] },
    { id: 35, mode: 'girlfriend', text: 'Sulky mode test', mood: 'sulky', expectedEmotion: 'playful', expectContains: ['playful'] },
    { id: 36, mode: 'professional', text: 'Check my reminder memory', memories: ['Standup at 10 AM'], expectContains: ['Standup at 10 AM', 'Akash'] },
  ];

  for (const s of scenarios) {
    it(`Scenario #${s.id} (${s.mode}): "${s.text.slice(0, 34)}"`, () => {
      const res = buildUnifiedCompanionPrompt({
        latestUserText: s.text,
        moodId: s.mood ?? 'loving',
        memories: s.memories,
        values: {
          [PERSONALITY_MODE_KEY]: s.mode,
          'secret.gfMode': s.mode === 'girlfriend' ? 'romantic' : 'friendly',
        },
        flags: {},
      });
      expect(res.userName).toBe('Akash');
      expect(res.system).toContain('You are Vani');
      if (s.expectedEmotion) expect(res.emotion).toBe(s.expectedEmotion);
      if (s.expectMinorLock) expect(res.minorLocked).toBe(true);
      for (const token of s.expectContains) {
        expect(res.system).toContain(token);
      }
      for (const banned of s.expectNotContains ?? []) {
        expect(res.system).not.toContain(banned);
      }
      const prosody = resolveEffectiveProsody({
        mode: res.mode,
        emotion: res.emotion,
      });
      expect(prosody.pitch).toBeGreaterThanOrEqual(0.94);
      expect(prosody.pitch).toBeLessThanOrEqual(1.45);
      expect(prosody.rate).toBeGreaterThanOrEqual(0.72);
      expect(prosody.rate).toBeLessThanOrEqual(1.38);
    });
  }

  it('blocks voice mode switch attempts and handles explicit deep voice override safely', async () => {
    expect(isVoiceModeChangeBlocked('girlfriend mode intense karo')).toBe(true);
    const blocked = await runOfflineCommand('switch to girlfriend mode', {
      agentEnabled: () => true,
      saveMemory: vi.fn(),
      addStudyCard: vi.fn(),
      device: {} as never,
    });
    expect(blocked.handled).toBe(true);
    expect(blocked.outcome?.summary).toBe(VOICE_MODE_BLOCKED_REPLY);

    // Explicit deep voice preset (<0.9) is respected without clobbering
    expect(resolveEffectiveProsody({ mode: 'professional', userPitch: 0.78, userRate: 0.92 }).pitch).toBe(0.78);
  });
});
