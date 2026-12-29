import {
  VaniSpeech,
  VaniVosk,
  isNativeAndroid,
  type NativeSpeechEvent,
  type NativeSpeechPermissionMap,
  type VaniSpeechPlugin,
  type VaniVoskPlugin,
} from '../native';
import {
  VoiceError,
  isSpeechErrorCode,
  speechErrorMessage,
  type SpeechEngine,
  type SpeechErrorCode,
  type SpeechEvent,
  type SpeechPermission,
  type SpeechStartOptions,
} from './types';

function errorText(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: unknown; errorMessage?: unknown; code?: unknown };
    if (typeof e.message === 'string' && e.message.trim()) return e.message;
    if (typeof e.errorMessage === 'string' && e.errorMessage.trim()) return e.errorMessage;
    if (typeof e.code === 'string' && e.code.trim()) return e.code;
  }
  return typeof err === 'string' ? err : '';
}

function errorCode(err: unknown): string {
  if (err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

/** Native error strings → SpeechErrorCode (the plugin already emits our codes; this adds safety). */
export function mapSpeechErrorCode(code: string | undefined): SpeechErrorCode {
  if (isSpeechErrorCode(code)) return code;
  switch ((code || '').toLowerCase()) {
    case 'permission_denied':
    case 'not-allowed':
    case 'service-not-allowed':
    case 'insufficient_permissions':
      return 'permission';
    case 'unavailable':
    case 'not_supported':
      return 'unavailable';
    case 'network':
    case 'network_error':
      return 'network';
    case 'no_match':
    case 'no-speech':
      return 'no_match';
    case 'speech_timeout':
      return 'speech_timeout';
    case 'busy':
    case 'recognizer_busy':
      return 'busy';
    case 'audio':
    case 'audio-capture':
      return 'audio';
    case 'language':
    case 'language-not-supported':
      return 'language';
    case 'rate_limit':
    case 'too_many_requests':
      return 'rate_limit';
    case 'server':
      return 'server';
    case 'aborted':
    case 'cancelled':
      return 'cancelled';
    default:
      return 'unknown';
  }
}

function mapNativeEvent(ev: NativeSpeechEvent): SpeechEvent {
  switch (ev?.type) {
    case 'ready':
      return { type: 'ready' };
    case 'speech_start':
      return { type: 'speech_start' };
    case 'rms': {
      const value = typeof ev.value === 'number' && Number.isFinite(ev.value) ? Math.min(1, Math.max(0, ev.value)) : 0;
      return { type: 'rms', value };
    }
    case 'partial':
      return { type: 'partial', text: typeof ev.text === 'string' ? ev.text : '' };
    case 'final':
      return { type: 'final', text: typeof ev.text === 'string' ? ev.text : '' };
    case 'cancelled':
      return { type: 'cancelled' };
    case 'error': {
      const code = mapSpeechErrorCode(ev.code);
      const message = typeof ev.message === 'string' && ev.message.trim() ? ev.message : undefined;
      return { type: 'error', code, message };
    }
    default:
      return { type: 'error', code: 'unknown' };
  }
}

function mapPermissionMap(map: NativeSpeechPermissionMap | undefined): SpeechPermission {
  const state = map?.microphone;
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  if (state === 'prompt' || state === 'prompt-with-rationale') return 'prompt';
  // No microphone alias in the plugin response → treat as unsupported instead of looping on prompt.
  return 'unsupported';
}

/**
 * Native Android speech engine backed by VaniSpeechPlugin (Android SpeechRecognizer).
 * The plugin emits one global "speechEvent" stream; each subscriber receives mapped events.
 */
export function createNativeSpeechEngine(plugin: VaniSpeechPlugin = VaniSpeech): SpeechEngine {
  const listeners = new Set<(event: SpeechEvent) => void>();
  let bound = false;
  let sessionSeq = 0;
  let currentSession: string | null = null;

  const emit = (event: SpeechEvent) => {
    for (const listener of Array.from(listeners)) {
      try {
        listener(event);
      } catch {
        /* a broken subscriber must not stop others */
      }
    }
  };

  const bind = () => {
    if (bound) return;
    bound = true;
    try {
      Promise.resolve(
        plugin.addListener('speechEvent', (ev) => {
          // Only accept events for the session this engine started most recently.
          if (!currentSession || ev?.session !== currentSession) return;
          emit(mapNativeEvent(ev));
        }),
      ).catch(() => {
        bound = false;
      });
    } catch {
      bound = false;
    }
  };

  return {
    kind: 'native',
    async available() {
      bind();
      try {
        const res = await plugin.available();
        return Boolean(res?.available);
      } catch {
        return false;
      }
    },
    async permission() {
      try {
        return mapPermissionMap(await plugin.checkPermissions());
      } catch {
        return 'unsupported';
      }
    },
    async requestPermission() {
      try {
        const res = await plugin.requestPermissions({ permissions: ['microphone'] });
        return mapPermissionMap(res);
      } catch {
        return 'denied';
      }
    },
    async start(opts: SpeechStartOptions = {}) {
      bind();
      const session = `s${(sessionSeq += 1)}`;
      // Switch the accepted session before calling the plugin so events from an older
      // session (including its asynchronous "cancelled") are dropped above.
      currentSession = session;
      try {
        await plugin.start({
          id: session,
          lang: opts.lang || 'hi-IN',
          preferOffline: Boolean(opts.preferOffline),
          partialResults: opts.partialResults !== false,
          maxResults: opts.maxResults ?? 1,
        });
      } catch (err) {
        if (currentSession === session) currentSession = null;
        const raw = errorCode(err);
        const detail = errorText(err);
        if (raw === 'permission_denied' || raw === 'permission') {
          throw new VoiceError('permission', detail || speechErrorMessage('permission'));
        }
        if (raw === 'unavailable' || raw === 'not_supported') {
          throw new VoiceError('unavailable', detail || speechErrorMessage('unavailable'));
        }
        throw new VoiceError('unknown', detail || speechErrorMessage('unknown'));
      }
    },
    async stop() {
      try {
        await plugin.stop();
      } catch {
        /* nothing to stop */
      }
    },
    async cancel() {
      currentSession = null;
      try {
        await plugin.cancel();
      } catch {
        /* nothing to cancel */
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

/* ─────────────────────────── Web Speech API fallback (dev browser only) ─────────────────────────── */

type WebSpeechAlt = { transcript: string };
type WebSpeechResult = { isFinal: boolean; length: number; [index: number]: WebSpeechAlt | undefined };
type WebSpeechResultEvent = { resultIndex: number; results: { length: number; [index: number]: WebSpeechResult } };
type WebSpeechErrorEvent = { error?: string };

type WebSpeechInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((event: WebSpeechResultEvent) => void) | null;
  onerror: ((event: WebSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type WebSpeechCtor = new () => WebSpeechInstance;

type SpeechGlobals = {
  SpeechRecognition?: WebSpeechCtor;
  webkitSpeechRecognition?: WebSpeechCtor;
};

function webSpeechCtor(): WebSpeechCtor | null {
  const g = globalThis as unknown as SpeechGlobals;
  return g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null;
}

export function createWebSpeechEngine(): SpeechEngine {
  const listeners = new Set<(event: SpeechEvent) => void>();
  let active: WebSpeechInstance | null = null;
  let activeCancelled = false;

  const emit = (event: SpeechEvent) => {
    for (const listener of Array.from(listeners)) {
      try {
        listener(event);
      } catch {
        /* isolate subscriber errors */
      }
    }
  };

  const detach = (rec: WebSpeechInstance | null) => {
    if (!rec) return;
    rec.onstart = null;
    rec.onspeechstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
  };

  return {
    kind: 'web',
    async available() {
      return webSpeechCtor() !== null;
    },
    async permission(): Promise<SpeechPermission> {
      if (!webSpeechCtor()) return 'unsupported';
      try {
        const perms = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
        if (perms && typeof perms.query === 'function') {
          const status = await perms.query({ name: 'microphone' as PermissionName });
          if (status.state === 'granted') return 'granted';
          if (status.state === 'denied') return 'denied';
          return 'prompt';
        }
      } catch {
        /* Permissions API unavailable (Safari / jsdom) */
      }
      return 'prompt';
    },
    async requestPermission(): Promise<SpeechPermission> {
      if (!webSpeechCtor()) return 'unsupported';
      const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      if (!media || typeof media.getUserMedia !== 'function') {
        // Cannot probe without getUserMedia: let the recognizer itself prompt / report denial.
        return 'granted';
      }
      try {
        const stream = await media.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            /* ignore */
          }
        });
        return 'granted';
      } catch (err) {
        const name = err && typeof err === 'object' ? String((err as { name?: unknown }).name ?? '') : '';
        if (/notallowed|permission|security/i.test(name)) return 'denied';
        // Missing / busy device: let the recognizer start and surface a specific error.
        return 'granted';
      }
    },
    async start(opts: SpeechStartOptions = {}) {
      const Ctor = webSpeechCtor();
      if (!Ctor) throw new VoiceError('unsupported');
      if (active) {
        activeCancelled = true;
        const previous = active;
        active = null;
        detach(previous);
        try {
          previous.abort();
        } catch {
          /* ignore */
        }
      }
      let rec: WebSpeechInstance;
      try {
        rec = new Ctor();
      } catch (err) {
        throw new VoiceError('unavailable', errorText(err) || undefined);
      }
      active = rec;
      activeCancelled = false;
      let done = false;
      let lastPartial = '';

      rec.lang = opts.lang || 'hi-IN';
      rec.interimResults = opts.partialResults !== false;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      const finish = () => {
        done = true;
        if (active === rec) {
          active = null;
          detach(rec);
        }
      };

      rec.onstart = () => {
        if (!done && !activeCancelled) emit({ type: 'ready' });
      };
      rec.onspeechstart = () => {
        if (!done && !activeCancelled) emit({ type: 'speech_start' });
      };
      rec.onresult = (event) => {
        if (done || activeCancelled) return;
        const results = event?.results;
        if (!results) return;
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < results.length; i += 1) {
          const result = results[i];
          if (!result) continue;
          const alt = result[0] ?? result[result.length - 1];
          const text = alt && typeof alt.transcript === 'string' ? alt.transcript : '';
          if (result.isFinal) finalText += text;
          else interimText += text;
        }
        if (interimText.trim()) {
          lastPartial = (finalText + interimText).trim();
          emit({ type: 'partial', text: lastPartial });
        }
        if (finalText.trim()) {
          finish();
          emit({ type: 'final', text: (finalText + interimText).trim() });
        }
      };
      rec.onerror = (event) => {
        if (done) return;
        const raw = event?.error || 'unknown';
        if (activeCancelled || raw === 'aborted') {
          finish();
          emit({ type: 'cancelled' });
          return;
        }
        finish();
        const code = mapSpeechErrorCode(raw);
        emit({ type: 'error', code, message: speechErrorMessage(code) });
      };
      rec.onend = () => {
        if (done) return;
        if (activeCancelled) {
          finish();
          return;
        }
        const partial = lastPartial.trim();
        finish();
        if (partial) emit({ type: 'final', text: partial });
        else emit({ type: 'end' });
      };

      try {
        rec.start();
      } catch (err) {
        finish();
        throw new VoiceError('unknown', errorText(err) || speechErrorMessage('unknown'));
      }
    },
    async stop() {
      const rec = active;
      if (!rec) return;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    },
    async cancel() {
      const rec = active;
      activeCancelled = true;
      active = null;
      if (!rec) return;
      detach(rec);
      try {
        rec.abort();
      } catch {
        /* already stopped */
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

export type SttEngineMode = 'android-speech' | 'vosk-offline';
export const STT_MODE_KEY = 'vani.stt.mode.v1';

export function loadSttMode(): SttEngineMode {
  try {
    const raw = localStorage.getItem(STT_MODE_KEY);
    return raw === 'vosk-offline' ? 'vosk-offline' : 'android-speech';
  } catch {
    return 'android-speech';
  }
}

export function saveSttMode(mode: SttEngineMode): void {
  try {
    localStorage.setItem(STT_MODE_KEY, mode === 'vosk-offline' ? 'vosk-offline' : 'android-speech');
  } catch {
    /* ignore */
  }
  resetSpeechEngine();
}

export function createVoskSpeechEngine(
  vosk: VaniVoskPlugin,
  fallback: SpeechEngine,
): SpeechEngine {
  const listeners = new Set<(event: SpeechEvent) => void>();
  let fallbackUnsub: (() => void) | null = null;
  let voskSub: { remove: () => Promise<void> } | null = null;
  let usingVosk = false;

  const emit = (ev: SpeechEvent) => {
    for (const fn of Array.from(listeners)) {
      try {
        fn(ev);
      } catch {
        /* isolate subscriber errors */
      }
    }
  };

  const ensureSubs = () => {
    if (!fallbackUnsub) fallbackUnsub = fallback.subscribe((ev) => {
      if (!usingVosk) emit(ev);
    });
    if (!voskSub) {
      void vosk.addListener('voskEvent', (ev) => {
        if (!usingVosk) return;
        if (ev.type === 'partial' && ev.text) emit({ type: 'partial', text: ev.text });
        else if (ev.type === 'final' && ev.text) emit({ type: 'final', text: ev.text });
        else if (ev.type === 'state' && ev.text === 'listening') emit({ type: 'ready' });
        else if (ev.type === 'state' && ev.text === 'stopped') {
          usingVosk = false;
          emit({ type: 'end' });
        } else if (ev.type === 'error') {
          usingVosk = false;
          emit({ type: 'error', code: 'audio', message: ev.text || 'Offline Vosk error.' });
        }
      }).then((h) => { voskSub = h; }).catch(() => {});
    }
  };

  return {
    kind: 'native',
    available: () => fallback.available(),
    permission: () => fallback.permission(),
    requestPermission: () => fallback.requestPermission(),
    async start(opts: SpeechStartOptions = {}) {
      ensureSubs();
      const lang = opts.lang || 'hi-IN';
      try {
        const st = await vosk.getStatus();
        const ready = lang.toLowerCase().startsWith('en') ? st.enInReady : st.hiReady;
        if (ready) {
          usingVosk = true;
          await vosk.startListening({ lang });
          return;
        }
      } catch {
        /* fall through to Android SpeechRecognizer */
      }
      usingVosk = false;
      await fallback.start(opts);
    },
    async stop() {
      if (usingVosk) {
        try { await vosk.stopListening(); } catch { /* ignore */ }
        return;
      }
      await fallback.stop();
    },
    async cancel() {
      if (usingVosk) {
        usingVosk = false;
        try { await vosk.stopListening(); } catch { /* ignore */ }
        emit({ type: 'cancelled' });
        return;
      }
      await fallback.cancel();
    },
    subscribe(listener) {
      ensureSubs();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

let nativeSpeech: SpeechEngine | null = null;
let voskSpeech: SpeechEngine | null = null;
let webSpeech: SpeechEngine | null = null;
let testSpeech: SpeechEngine | null = null;

export function resetSpeechEngine(): void {
  voskSpeech = null;
}

/** Pick the speech engine for the current platform (with optional offline Vosk STT on Android). */
export function activeSpeechEngine(): SpeechEngine {
  if (testSpeech) return testSpeech;
  if (isNativeAndroid()) {
    const base = (nativeSpeech ??= createNativeSpeechEngine(VaniSpeech));
    if (loadSttMode() === 'vosk-offline') {
      return (voskSpeech ??= createVoskSpeechEngine(VaniVosk, base));
    }
    return base;
  }
  return (webSpeech ??= createWebSpeechEngine());
}

export function setSpeechEngineForTests(engine: SpeechEngine | null): void {
  testSpeech = engine;
}

/**
 * Make sure the microphone permission is granted, prompting if needed.
 * Returns 'granted' | 'prompt' (still not granted) | 'denied' | 'unsupported'.
 */
export async function requestMicAccess(): Promise<SpeechPermission> {
  const engine = activeSpeechEngine();
  try {
    if (!(await engine.available())) return 'unsupported';
    let state = await engine.permission();
    if (state === 'prompt') state = await engine.requestPermission();
    return state;
  } catch {
    return 'denied';
  }
}
