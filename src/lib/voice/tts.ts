import {
  VaniNeuralTts,
  VaniTts,
  isNativeAndroid,
  type NativeTtsEvent,
  type NativeTtsVoice,
  type VaniTtsPlugin,
} from '../native';
import { loadCartesiaApiKey, loadCartesiaConfig, speakCartesiaLive, stopCartesiaAudio } from './cartesiaTts';
import { stopMayaAudioPreview } from './mayaVoices';
import { normalizeForSpeech, resolveSpeakLang } from './normalizeForSpeech';
import {
  createHybridTtsEngine,
  loadRemoteTtsApiKey,
  loadTtsAdapterConfig,
  type HybridEngineStatus,
} from './ttsAdapter';
import {
  VoiceError,
  ttsErrorMessage,
  type SpeakOptions,
  type TtsEngine,
  type TtsEngineKind,
  type TtsEvent,
  type TtsInitResult,
  type TtsVoice,
} from './types';

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const value = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, value));
}

function errorText(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: unknown; errorMessage?: unknown; code?: unknown };
    if (typeof e.message === 'string' && e.message.trim()) return e.message;
    if (typeof e.errorMessage === 'string' && e.errorMessage.trim()) return e.errorMessage;
    if (typeof e.code === 'string' && e.code.trim()) return e.code;
  }
  return typeof err === 'string' ? err : '';
}

function mapNativeVoice(v: NativeTtsVoice): TtsVoice {
  const name = typeof v?.name === 'string' ? v.name : '';
  const locale = typeof v?.locale === 'string' ? v.locale : '';
  const label = typeof v?.label === 'string' && v.label.trim() ? v.label : `${locale || 'voice'} · ${name}`;
  return { id: name, label, locale, network: Boolean(v?.network) };
}

function mapNativeTtsEvent(ev: NativeTtsEvent): TtsEvent {
  if (ev?.type === 'start') return { type: 'start', id: ev.id };
  if (ev?.type === 'done') return { type: 'done', id: ev.id };
  return { type: 'error', id: ev?.id, code: ev?.code || 'tts_failed', message: ev?.message };
}

/** Native Android TTS engine backed by VaniTtsPlugin (android.speech.tts.TextToSpeech). */
export function createNativeTtsEngine(plugin: VaniTtsPlugin = VaniTts): TtsEngine {
  const listeners = new Set<(event: TtsEvent) => void>();
  let bound = false;
  let cachedVoices: TtsVoice[] = [];

  const emit = (event: TtsEvent) => {
    for (const listener of Array.from(listeners)) {
      try {
        listener(event);
      } catch {
        /* isolate subscriber errors */
      }
    }
  };

  const bind = () => {
    if (bound) return;
    bound = true;
    try {
      Promise.resolve(plugin.addListener('ttsEvent', (ev) => emit(mapNativeTtsEvent(ev)))).catch(() => {
        bound = false;
      });
    } catch {
      bound = false;
    }
  };

  return {
    kind: 'native',
    async init() {
      bind();
      try {
        const res = await plugin.init();
        cachedVoices = Array.isArray(res?.voices) ? res.voices.map(mapNativeVoice).filter((v) => v.id) : [];
        return { ready: Boolean(res?.ready), engine: res?.engine || undefined, voices: cachedVoices };
      } catch (err) {
        throw new VoiceError('tts_unavailable', errorText(err) || ttsErrorMessage('tts_unavailable'));
      }
    },
    async listVoices() {
      bind();
      try {
        const res = await plugin.getVoices();
        cachedVoices = Array.isArray(res?.voices) ? res.voices.map(mapNativeVoice).filter((v) => v.id) : cachedVoices;
        return cachedVoices;
      } catch (err) {
        throw new VoiceError('tts_unavailable', errorText(err) || ttsErrorMessage('tts_unavailable'));
      }
    },
    async speak(opts: SpeakOptions) {
      bind();
      try {
        await plugin.speak({
          text: opts.text,
          id: opts.id,
          lang: opts.lang || 'hi-IN',
          rate: clamp(opts.rate, 0.3, 3, 1),
          pitch: clamp(opts.pitch, 0.3, 2.5, 1),
          voice: opts.voice || undefined,
          queue: opts.queue || 'flush',
        });
      } catch (err) {
        const message = errorText(err);
        throw new VoiceError('tts_failed', message || ttsErrorMessage('tts_failed'));
      }
    },
    async stop() {
      try {
        await plugin.stop();
      } catch {
        /* nothing playing */
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      bind();
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/* ─────────────────────────── Web Speech Synthesis fallback (dev browser only) ─────────────────────────── */

type WebVoiceLike = { voiceURI?: string; name: string; lang: string; localService?: boolean };
type WebUtteranceLike = {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: WebVoiceLike | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
};
type WebSynthLike = {
  getVoices(): WebVoiceLike[];
  speak(u: WebUtteranceLike): void;
  cancel(): void;
  speaking?: boolean;
  pending?: boolean;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
};
type WebSynthesisGlobals = {
  speechSynthesis?: WebSynthLike;
  SpeechSynthesisUtterance?: new (text: string) => WebUtteranceLike;
};

function webSynth(): WebSynthLike | null {
  const g = globalThis as unknown as WebSynthesisGlobals;
  return g.speechSynthesis && g.SpeechSynthesisUtterance ? g.speechSynthesis : null;
}

function webUtteranceCtor(): (new (text: string) => WebUtteranceLike) | null {
  const g = globalThis as unknown as WebSynthesisGlobals;
  return webSynth() ? (g.SpeechSynthesisUtterance ?? null) : null;
}

function mapWebVoices(voices: WebVoiceLike[]): TtsVoice[] {
  const seen = new Set<string>();
  const out: TtsVoice[] = [];
  for (const v of voices) {
    if (!v || typeof v.name !== 'string' || !v.name) continue;
    const id = typeof v.voiceURI === 'string' && v.voiceURI ? v.voiceURI : v.name;
    if (seen.has(id)) continue;
    seen.add(id);
    const locale = typeof v.lang === 'string' ? v.lang : '';
    out.push({ id, label: `${v.name} (${locale})`, locale, network: v.localService === false });
  }
  return out;
}

function pickPreferredWebFemaleVoice(voices: WebVoiceLike[], lang: string): WebVoiceLike | null {
  const targetLang = (lang || 'hi-IN').toLowerCase().split('-')[0];
  let best: WebVoiceLike | null = null;
  let bestScore = -400;
  for (const v of voices) {
    const vl = (v.lang || '').toLowerCase();
    const vLang = vl.split('-')[0];
    const name = `${v.name} ${v.voiceURI ?? ''}`.toLowerCase();
    let score = 0;
    if (vLang === targetLang) score += 60;
    else if (vLang === 'hi') score += 50;
    else if (vl.startsWith('en-in')) score += 35;
    else if (vLang === 'en') score += 15;
    else continue;

    if (/(female|woman|girl|swara|heera|kalpana|priya|neerja|lekha|aditi|samantha|zira|aria|jenny|sonia|karen|susan|hia|hie|hic|ena|enc|ene)/.test(name)) {
      score += 80;
    }
    if (/(male|man|boy|rishi|madhav|prabhat|david|mark|george|daniel|ryan|hid|hig|enb|end)/.test(name) && !name.includes('female')) {
      score -= 100;
    }
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

/** Browser SpeechSynthesis engine — used by `pnpm dev` and as a fallback on non-Android targets. */
export function createWebTtsEngine(): TtsEngine {
  const listeners = new Set<(event: TtsEvent) => void>();
  let seq = 0;

  const emit = (event: TtsEvent) => {
    for (const listener of Array.from(listeners)) {
      try {
        listener(event);
      } catch {
        /* isolate subscriber errors */
      }
    }
  };

  return {
    kind: 'web',
    async init() {
      const synth = webSynth();
      if (!synth) return { ready: false, voices: [] };
      let voices = mapWebVoices(safeVoices(synth));
      if (voices.length === 0 && typeof synth.addEventListener === 'function') {
        voices = await new Promise<TtsVoice[]>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            try {
              synth.removeEventListener?.('voiceschanged', done);
            } catch {
              /* ignore */
            }
            resolve(mapWebVoices(safeVoices(synth)));
          };
          try {
            synth.addEventListener?.('voiceschanged', done);
          } catch {
            /* ignore */
          }
          setTimeout(done, 700);
        });
      }
      return { ready: true, voices };
    },
    async listVoices() {
      const synth = webSynth();
      return synth ? mapWebVoices(safeVoices(synth)) : [];
    },
    async speak(opts: SpeakOptions) {
      const synth = webSynth();
      const Ctor = webUtteranceCtor();
      if (!synth || !Ctor) throw new VoiceError('tts_unavailable');
      const mySeq = opts.queue === 'add' ? seq : (seq += 1);
      const id = opts.id ?? `u${mySeq}`;
      if (opts.queue !== 'add') {
        try {
          if (synth.speaking || synth.pending) synth.cancel();
        } catch {
          /* ignore */
        }
      }
      let utterance: WebUtteranceLike;
      try {
        utterance = new Ctor(opts.text);
      } catch (err) {
        throw new VoiceError('tts_failed', errorText(err) || undefined);
      }
      utterance.lang = opts.lang || 'hi-IN';
      utterance.rate = clamp(opts.rate, 0.5, 2.5, 1);
      utterance.pitch = clamp(opts.pitch, 0.5, 2, 1);
      if (opts.voice) {
        const match = safeVoices(synth).find((v) => v.voiceURI === opts.voice || v.name === opts.voice || (v as WebVoiceLike).name === opts.voice);
        if (match) {
          utterance.voice = match;
          if (match.lang) utterance.lang = match.lang;
        }
      } else if (utterance.pitch >= 0.92) {
        const fem = pickPreferredWebFemaleVoice(safeVoices(synth), utterance.lang);
        if (fem) {
          utterance.voice = fem;
          if (fem.lang) utterance.lang = fem.lang;
        }
      }
      utterance.onstart = () => {
        if (mySeq !== seq) return;
        emit({ type: 'start', id });
      };
      utterance.onend = () => {
        if (mySeq !== seq) return;
        emit({ type: 'done', id });
      };
      utterance.onerror = (event) => {
        if (mySeq !== seq) return;
        const reason = event?.error || '';
        if (reason === 'interrupted' || reason === 'canceled') return;
        emit({ type: 'error', id, code: 'tts_failed', message: reason });
      };
      try {
        synth.speak(utterance);
      } catch (err) {
        if (mySeq === seq) emit({ type: 'error', id, code: 'tts_failed', message: errorText(err) });
        throw new VoiceError('tts_failed', errorText(err) || undefined);
      }
    },
    async stop() {
      seq += 1;
      try {
        webSynth()?.cancel();
      } catch {
        /* ignore */
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function safeVoices(synth: WebSynthLike): WebVoiceLike[] {
  try {
    const list = synth.getVoices();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

let nativeTts: TtsEngine | null = null;
let webTts: TtsEngine | null = null;
let hybridTts: TtsEngine | null = null;
let overrideTts: TtsEngine | null = null;
let lastHybridStatus: HybridEngineStatus | null = null;

/** Latest hybrid TTS adapter status (active backend, online/fallback state). */
export function getHybridTtsStatus(): HybridEngineStatus | null {
  return lastHybridStatus ? { ...lastHybridStatus } : null;
}

/** Reset cached hybrid engine after changing TTS adapter URL/mode settings. */
export function resetHybridTtsEngine(): void {
  hybridTts = null;
  lastHybridStatus = null;
  try {
    boundUnsub?.();
  } catch {
    /* ignore */
  }
  boundUnsub = null;
  boundEngine = null;
}

/** Pick the TTS engine for the current platform (with optional remote OpenAI-compat TTS adapter). */
export function activeTtsEngine(): TtsEngine {
  if (overrideTts) return overrideTts;
  const base = isNativeAndroid()
    ? (nativeTts ??= createNativeTtsEngine(VaniTts))
    : (webTts ??= createWebTtsEngine());
  if (loadTtsAdapterConfig().mode === 'android-system') return base;
  return (hybridTts ??= createHybridTtsEngine({
    fallback: base,
    getConfig: () => loadTtsAdapterConfig(),
    getApiKey: () => loadRemoteTtsApiKey(),
    neuralTts: {
      isAvailable: () => isNativeAndroid(),
      getStatus: () => VaniNeuralTts.getStatus(),
      speak: (o) => VaniNeuralTts.speak(o),
      pause: () => VaniNeuralTts.pause(),
      resume: () => VaniNeuralTts.resume(),
      stop: () => VaniNeuralTts.stop(),
      subscribe: (listener) => {
        let removed = false;
        let handle: { remove: () => Promise<void> } | null = null;
        void VaniNeuralTts.addListener('neuralTtsEvent', (ev) => {
          if (removed) return;
          if (ev.type === 'start' || ev.type === 'resumed') listener({ type: 'start', id: ev.id });
          else if (ev.type === 'done' || ev.type === 'paused') listener({ type: 'done', id: ev.id });
          else listener({ type: 'error', id: ev.id, code: 'tts_failed', message: ev.message });
        }).then((h) => { handle = h; }).catch(() => {});
        return () => {
          removed = true;
          void handle?.remove().catch(() => {});
        };
      },
    },
    onStatus: (s) => {
      lastHybridStatus = s;
    },
  }));
}

/* ─────────────────────────── Shared playback controller ─────────────────────────── */

export type TtsSnapshot = {
  speaking: boolean;
  speakingId: string | null;
  /** Last TTS failure message (friendly Hinglish); cleared on the next speak / stop. */
  error: string | null;
  engine: TtsEngineKind;
};

let snapshot: TtsSnapshot = { speaking: false, speakingId: null, error: null, engine: 'unsupported' };
let boundEngine: TtsEngine | null = null;
let boundUnsub: (() => void) | null = null;
let currentId: string | null = null;
let queueSessionId: string | null = null;
let queueChunkSeq = 0;
let queueStreamOpen = false;
const activeChunkIds = new Set<string>();
let speakSeq = 0;
let cartesiaChain: Promise<void> = Promise.resolve();
const ttsListeners = new Set<(snapshot: TtsSnapshot) => void>();

function shouldUseCartesiaLive(): boolean {
  if (overrideTts) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const cfg = loadCartesiaConfig();
  return cfg.enabled && Boolean(cfg.voiceId.trim());
}

async function trySpeakCartesia(opts: {
  text: string;
  lang: string;
  seq: number;
  id: string;
  onStart?: () => void;
}): Promise<'played' | 'aborted' | 'fallback'> {
  if (!shouldUseCartesiaLive()) return 'fallback';
  const cfg = loadCartesiaConfig();
  const key = await loadCartesiaApiKey().catch(() => '');
  if (!key || opts.seq !== speakSeq) return opts.seq !== speakSeq ? 'aborted' : 'fallback';
  const res = await speakCartesiaLive({
    text: opts.text,
    apiKey: key,
    voiceId: cfg.voiceId,
    language: opts.lang,
    onStart: opts.onStart,
  });
  if (res.ok) return 'played';
  if (res.aborted || opts.seq !== speakSeq) return 'aborted';
  return 'fallback';
}

function publish(next: { speaking: boolean; speakingId: string | null; error: string | null }) {
  snapshot = { ...next, engine: activeTtsEngine().kind };
  for (const listener of Array.from(ttsListeners)) {
    try {
      listener(snapshot);
    } catch {
      /* isolate subscriber errors */
    }
  }
}

function clearQueueState() {
  queueSessionId = null;
  queueStreamOpen = false;
  activeChunkIds.clear();
}

function ensureBound() {
  const engine = activeTtsEngine();
  if (boundEngine === engine) return;
  try {
    boundUnsub?.();
  } catch {
    /* ignore */
  }
  boundUnsub = null;
  boundEngine = engine;
  boundUnsub = engine.subscribe((ev) => {
    // Queued streaming TTS session (sentence-by-sentence)
    if (queueSessionId) {
      if (ev.id && !activeChunkIds.has(ev.id)) return;
      if (ev.type === 'start') {
        publish({ speaking: true, speakingId: queueSessionId, error: null });
        return;
      }
      if (ev.id) activeChunkIds.delete(ev.id);
      if (ev.type === 'error') {
        clearQueueState();
        currentId = null;
        publish({ speaking: false, speakingId: null, error: ttsErrorMessage(ev.code) });
        return;
      }
      if (activeChunkIds.size === 0 && !queueStreamOpen) {
        clearQueueState();
        currentId = null;
        publish({ speaking: false, speakingId: null, error: null });
      }
      return;
    }

    if (!currentId) return;
    if (ev.id && ev.id !== currentId) return;
    if (ev.type === 'start') {
      publish({ speaking: true, speakingId: currentId, error: null });
      return;
    }
    currentId = null;
    if (ev.type === 'error') {
      publish({ speaking: false, speakingId: null, error: ttsErrorMessage(ev.code) });
    } else {
      publish({ speaking: false, speakingId: null, error: null });
    }
  });
}

/** Snapshot of the global TTS playback state (syncs engine kind with the active platform). */
export function getTtsSnapshot(): TtsSnapshot {
  return { ...snapshot, engine: activeTtsEngine().kind };
}

export function subscribeTts(listener: (snapshot: TtsSnapshot) => void): () => void {
  ttsListeners.add(listener);
  try {
    listener(getTtsSnapshot());
  } catch {
    /* ignore */
  }
  return () => {
    ttsListeners.delete(listener);
  };
}

/**
 * Speak text through the active engine. Any utterance already playing is stopped first.
 * State is published optimistically; engine "start" / "done" / "error" events update it.
 */
export async function speakText(opts: {
  text: string;
  id: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  voice?: string;
  allowNonverbalTags?: boolean;
}): Promise<void> {
  const effectiveLang = resolveSpeakLang(opts.text ?? '', opts.lang, Boolean(opts.voice));
  const text = normalizeForSpeech(opts.text ?? '', {
    lang: effectiveLang,
    expandNumbers: true,
    allowNonverbalTags: Boolean(opts.allowNonverbalTags),
    naturalPauses: true,
  });
  if (!text) return;
  const engine = activeTtsEngine();
  ensureBound();
  const seq = (speakSeq += 1);
  stopCartesiaAudio();
  stopMayaAudioPreview();
  if (currentId || queueSessionId) {
    clearQueueState();
    try {
      await engine.stop();
    } catch {
      /* ignore */
    }
  }
  if (seq !== speakSeq) return;
  currentId = opts.id;
  publish({ speaking: true, speakingId: opts.id, error: null });

  const cartesiaOutcome = await trySpeakCartesia({
    text,
    lang: effectiveLang,
    seq,
    id: opts.id,
    onStart: () => {
      if (seq === speakSeq && currentId === opts.id) {
        publish({ speaking: true, speakingId: opts.id, error: null });
      }
    },
  });
  if (cartesiaOutcome === 'aborted' || seq !== speakSeq) return;
  if (cartesiaOutcome === 'played') {
    if (seq === speakSeq && currentId === opts.id) {
      currentId = null;
      publish({ speaking: false, speakingId: null, error: null });
    }
    return;
  }

  try {
    await engine.speak({
      text,
      id: opts.id,
      lang: effectiveLang,
      rate: opts.rate,
      pitch: opts.pitch,
      voice: opts.voice || undefined,
    });
  } catch (err) {
    if (seq === speakSeq && currentId === opts.id) {
      currentId = null;
      const code = err instanceof VoiceError ? err.code : 'tts_failed';
      const msg = ttsErrorMessage(code);
      publish({ speaking: false, speakingId: null, error: msg });
      throw new VoiceError(code === 'tts_unavailable' ? 'tts_unavailable' : 'tts_failed', msg);
    }
  }
}

/**
 * Queue one sentence chunk inside a logical streaming TTS session so speech starts
 * immediately on sentence 1 and keeps playing seamlessly through sentence N.
 */
export async function enqueueSpeechChunk(opts: {
  sessionId: string;
  text: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  voice?: string;
  allowNonverbalTags?: boolean;
}): Promise<void> {
  const effectiveLang = resolveSpeakLang(opts.text ?? '', opts.lang, Boolean(opts.voice));
  const text = normalizeForSpeech(opts.text ?? '', {
    lang: effectiveLang,
    expandNumbers: true,
    allowNonverbalTags: Boolean(opts.allowNonverbalTags),
    naturalPauses: true,
  });
  if (!text) return;
  const engine = activeTtsEngine();
  ensureBound();

  const isNewSession = queueSessionId !== opts.sessionId;
  const seq = isNewSession ? (speakSeq += 1) : speakSeq;
  if (isNewSession) {
    stopCartesiaAudio();
    stopMayaAudioPreview();
    cartesiaChain = Promise.resolve();
    if (currentId || queueSessionId) {
      clearQueueState();
      currentId = null;
      try {
        await engine.stop();
      } catch {
        /* ignore */
      }
    }
    if (seq !== speakSeq) return;
    queueSessionId = opts.sessionId;
    queueStreamOpen = true;
    activeChunkIds.clear();
  }

  queueChunkSeq += 1;
  const chunkId = `${opts.sessionId}#${queueChunkSeq}`;
  activeChunkIds.add(chunkId);
  currentId = opts.sessionId;
  publish({ speaking: true, speakingId: opts.sessionId, error: null });

  if (shouldUseCartesiaLive()) {
    const run = cartesiaChain.then(async () => {
      if (seq !== speakSeq || queueSessionId !== opts.sessionId) return;
      const outcome = await trySpeakCartesia({
        text,
        lang: effectiveLang,
        seq,
        id: chunkId,
        onStart: () => {
          if (seq === speakSeq && queueSessionId === opts.sessionId) {
            publish({ speaking: true, speakingId: opts.sessionId, error: null });
          }
        },
      });
      if (outcome === 'aborted' || seq !== speakSeq) return;
      if (outcome === 'played') {
        activeChunkIds.delete(chunkId);
        if (activeChunkIds.size === 0 && !queueStreamOpen && queueSessionId === opts.sessionId) {
          clearQueueState();
          currentId = null;
          publish({ speaking: false, speakingId: null, error: null });
        }
        return;
      }
      // Cartesia failed for this chunk — fall back seamlessly to local engine (Piper / Android TTS).
      await engine.speak({
        text,
        id: chunkId,
        lang: effectiveLang,
        rate: opts.rate,
        pitch: opts.pitch,
        voice: opts.voice || undefined,
        queue: 'add',
      });
    }).catch((err) => {
      activeChunkIds.delete(chunkId);
      if (seq === speakSeq && queueSessionId === opts.sessionId) {
        clearQueueState();
        currentId = null;
        const code = err instanceof VoiceError ? err.code : 'tts_failed';
        const msg = ttsErrorMessage(code);
        publish({ speaking: false, speakingId: null, error: msg });
      }
    });
    cartesiaChain = run;
    await run;
    return;
  }

  try {
    await engine.speak({
      text,
      id: chunkId,
      lang: effectiveLang,
      rate: opts.rate,
      pitch: opts.pitch,
      voice: opts.voice || undefined,
      queue: isNewSession ? 'flush' : 'add',
    });
  } catch (err) {
    activeChunkIds.delete(chunkId);
    if (seq === speakSeq && queueSessionId === opts.sessionId) {
      clearQueueState();
      currentId = null;
      const code = err instanceof VoiceError ? err.code : 'tts_failed';
      const msg = ttsErrorMessage(code);
      publish({ speaking: false, speakingId: null, error: msg });
      throw new VoiceError(code === 'tts_unavailable' ? 'tts_unavailable' : 'tts_failed', msg);
    }
  }
}

/** Mark the streaming reply finished so speaking flips false as soon as the final queued chunk ends. */
export function finishSpeechQueue(sessionId: string): void {
  if (queueSessionId !== sessionId) return;
  queueStreamOpen = false;
  if (activeChunkIds.size === 0) {
    clearQueueState();
    currentId = null;
    publish({ speaking: false, speakingId: null, error: null });
  }
}

/** Stop whatever is playing (or queued) and clear the speaking state immediately. */
export function stopSpeaking(): void {
  const engine = activeTtsEngine();
  ensureBound();
  speakSeq += 1;
  cartesiaChain = Promise.resolve();
  stopCartesiaAudio();
  stopMayaAudioPreview();
  const wasActive =
    currentId !== null || queueSessionId !== null || snapshot.speaking || snapshot.speakingId !== null || snapshot.error !== null;
  clearQueueState();
  currentId = null;
  if (wasActive) publish({ speaking: false, speakingId: null, error: null });
  try {
    void Promise.resolve(engine.stop()).catch(() => undefined);
  } catch {
    /* ignore */
  }
}

/** Test seam: inject a fake TTS engine (or null to restore the platform engine). */
export function setTtsEngineForTests(engine: TtsEngine | null): void {
  overrideTts = engine;
  try {
    boundUnsub?.();
  } catch {
    /* ignore */
  }
  boundUnsub = null;
  boundEngine = null;
  clearQueueState();
  currentId = null;
  speakSeq += 1;
  snapshot = { speaking: false, speakingId: null, error: null, engine: activeTtsEngine().kind };
  publish({ speaking: false, speakingId: null, error: null });
}
