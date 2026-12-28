import { useCallback, useEffect, useRef, useState } from 'react';
import { activeSpeechEngine } from './speech';
import {
  VoiceError,
  isSpeechErrorCode,
  speechErrorMessage,
  type SpeechErrorCode,
  type SpeechEvent,
} from './types';

export type DictationState = 'idle' | 'starting' | 'listening' | 'stopping' | 'error';
export type DictationEndReason = 'final' | 'error' | 'empty' | 'cancelled';

export type UseDictationOptions = {
  /** BCP-47 tag for recognition (e.g. 'hi-IN'). */
  lang: string;
  preferOffline?: boolean;
  /** Auto-stop after this much silence (ms). 0 / undefined disables the timer. */
  idleTimeoutMs?: number;
  onFinal: (text: string) => void;
  onError?: (code: SpeechErrorCode, message: string) => void;
  /** Fired when a session ends without producing text (so callers can resume wake listening etc.). */
  onEnd?: (reason: Exclude<DictationEndReason, 'final'>) => void;
};

export type Dictation = {
  state: DictationState;
  /** True while the microphone session is starting, listening or stopping. */
  listening: boolean;
  partial: string;
  /** Normalized 0..1 input level, or null when the engine does not report one. */
  rms: number | null;
  error: string | null;
  errorCode: SpeechErrorCode | null;
  supported: boolean | null;
  /** Resolves true when the session actually started listening. */
  start: () => Promise<boolean>;
  /** Ask the engine to finish; partial text is kept and finalized after a short fallback delay. */
  stop: () => void;
  /** Abort immediately without emitting a final transcript. */
  cancel: () => void;
  clearError: () => void;
};

const STOP_FALLBACK_MS = 900;

/**
 * One-tap / hands-free dictation state machine on top of the active SpeechEngine.
 * Owns its own partial transcript, input level, permission flow, idle timeout and error state.
 */
export function useDictation(options: UseDictationOptions): Dictation {
  const optsRef = useRef(options);
  optsRef.current = options;

  const [state, setState] = useState<DictationState>('idle');
  const [partial, setPartial] = useState('');
  const [rms, setRms] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<SpeechErrorCode | null>(null);
  const [supported, setSupported] = useState<boolean | null>(null);

  const activeRef = useRef(false);
  const stateRef = useRef<DictationState>('idle');
  const partialRef = useRef('');
  const manualStopRef = useRef(false);
  const sessionRef = useRef(0);
  const idleTimerRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const handlerRef = useRef<(ev: SpeechEvent) => void>(() => {});
  const stopImplRef = useRef<() => void>(() => {});

  const setStateBoth = useCallback((next: DictationState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current != null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current != null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const resetIdleTimer = useCallback(() => {
    clearIdleTimer();
    const ms = optsRef.current.idleTimeoutMs ?? 0;
    if (!activeRef.current || ms <= 0) return;
    idleTimerRef.current = window.setTimeout(() => {
      idleTimerRef.current = null;
      if (activeRef.current) stopImplRef.current();
    }, ms);
  }, [clearIdleTimer]);

  /** Reset all per-session refs/timers. Does not change React state except clearing transient UI values. */
  const cleanupSession = useCallback(() => {
    activeRef.current = false;
    sessionRef.current += 1;
    manualStopRef.current = false;
    clearIdleTimer();
    clearStopTimer();
    partialRef.current = '';
    setPartial('');
    setRms(null);
  }, [clearIdleTimer, clearStopTimer]);

  const finishWithText = useCallback((text: string) => {
    const clean = text.trim();
    cleanupSession();
    setError(null);
    setErrorCode(null);
    setStateBoth('idle');
    optsRef.current.onFinal(clean);
  }, [cleanupSession, setStateBoth]);

  const finishQuiet = useCallback((reason: 'empty' | 'cancelled') => {
    cleanupSession();
    setStateBoth('idle');
    optsRef.current.onEnd?.(reason);
  }, [cleanupSession, setStateBoth]);

  const finishError = useCallback((code: SpeechErrorCode) => {
    cleanupSession();
    const message = speechErrorMessage(code);
    setStateBoth('error');
    setError(message);
    setErrorCode(code);
    optsRef.current.onError?.(code, message);
    optsRef.current.onEnd?.('error');
  }, [cleanupSession, setStateBoth]);

  // Latest event handler (re-created each render, read through handlerRef by the subscription).
  handlerRef.current = (ev: SpeechEvent) => {
    if (!activeRef.current) return;
    switch (ev.type) {
      case 'ready':
      case 'speech_start':
        if (stateRef.current === 'starting') setStateBoth('listening');
        resetIdleTimer();
        break;
      case 'rms':
        setRms(ev.value);
        resetIdleTimer();
        break;
      case 'partial': {
        partialRef.current = ev.text;
        setPartial(ev.text);
        resetIdleTimer();
        break;
      }
      case 'final': {
        const text = (ev.text || '').trim() || partialRef.current.trim();
        if (text) finishWithText(text);
        else if (manualStopRef.current) finishQuiet('empty');
        else finishError('no_match');
        break;
      }
      case 'end': {
        const p = partialRef.current.trim();
        if (p) finishWithText(p);
        else if (manualStopRef.current) finishQuiet('empty');
        else finishError('no_match');
        break;
      }
      case 'cancelled':
        finishQuiet('cancelled');
        break;
      case 'error': {
        if (ev.code === 'cancelled') {
          finishQuiet('cancelled');
          break;
        }
        const p = partialRef.current.trim();
        if (manualStopRef.current && p) {
          finishWithText(p);
          break;
        }
        if (manualStopRef.current && (ev.code === 'no_match' || ev.code === 'speech_timeout' || ev.code === 'unknown')) {
          finishQuiet('empty');
          break;
        }
        finishError(ev.code);
        break;
      }
      default:
        break;
    }
  };

  const stop = useCallback(() => {
    if (!activeRef.current) return;
    if (manualStopRef.current) return;
    manualStopRef.current = true;
    clearIdleTimer();
    setStateBoth('stopping');
    const engine = activeSpeechEngine();
    try {
      void engine.stop().catch(() => undefined);
    } catch {
      /* ignore */
    }
    clearStopTimer();
    stopTimerRef.current = window.setTimeout(() => {
      stopTimerRef.current = null;
      if (!activeRef.current) return;
      const p = partialRef.current.trim();
      if (p) finishWithText(p);
      else finishQuiet('empty');
    }, STOP_FALLBACK_MS);
  }, [clearIdleTimer, clearStopTimer, finishQuiet, finishWithText, setStateBoth]);
  stopImplRef.current = stop;

  const cancel = useCallback(() => {
    const wasActive = activeRef.current;
    cleanupSession();
    setError(null);
    setErrorCode(null);
    setStateBoth('idle');
    if (wasActive) {
      try {
        void activeSpeechEngine().cancel().catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
  }, [cleanupSession, setStateBoth]);

  const clearError = useCallback(() => {
    setError(null);
    setErrorCode(null);
    if (stateRef.current === 'error') setStateBoth('idle');
  }, [setStateBoth]);

  /** Collected into a stable function via refs so start() can stay useCallback([]). */
  const startRef = useRef<() => Promise<boolean>>(async () => false);
  startRef.current = async () => {
    if (activeRef.current) return true;
    const engine = activeSpeechEngine();
    const session = (sessionRef.current += 1);
    activeRef.current = true;
    manualStopRef.current = false;
    clearStopTimer();
    clearIdleTimer();
    partialRef.current = '';
    setPartial('');
    setRms(null);
    setError(null);
    setErrorCode(null);
    setStateBoth('starting');

    const stillCurrent = () => activeRef.current && sessionRef.current === session;
    const fail = (code: SpeechErrorCode) => {
      if (!stillCurrent()) return false;
      // finishError() clears activeRef, so only the newest start can report an error.
      finishError(code);
      return false;
    };

    try {
      const ok = await engine.available();
      if (!stillCurrent()) return false;
      setSupported(ok);
      if (!ok) return fail('unsupported');

      let perm = await engine.permission();
      if (!stillCurrent()) return false;
      if (perm === 'prompt') {
        perm = await engine.requestPermission();
        if (!stillCurrent()) return false;
      }
      if (perm !== 'granted') {
        if (perm === 'unsupported') return fail('unsupported');
        return fail('permission');
      }

      await engine.start({
        lang: optsRef.current.lang,
        preferOffline: Boolean(optsRef.current.preferOffline),
        partialResults: true,
        maxResults: 1,
      });
      if (!stillCurrent()) {
        // Cancelled while the engine was starting — make sure the mic is released.
        try {
          void engine.cancel().catch(() => undefined);
        } catch {
          /* ignore */
        }
        return false;
      }
      if (stateRef.current === 'starting') setStateBoth('listening');
      resetIdleTimer();
      return true;
    } catch (err) {
      const code: SpeechErrorCode =
        err instanceof VoiceError && isSpeechErrorCode(err.code) ? err.code : 'unknown';
      return fail(code);
    }
  };

  const start = useCallback(() => startRef.current(), []);

  // Subscribe once to the platform engine (or the test engine injected before mount).
  useEffect(() => {
    const engine = activeSpeechEngine();
    const off = engine.subscribe((ev) => handlerRef.current(ev));
    return () => {
      off();
      const wasActive = activeRef.current;
      cleanupSession();
      setError(null);
      setErrorCode(null);
      stateRef.current = 'idle';
      if (wasActive) {
        try {
          void engine.cancel().catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    };
  }, [cleanupSession]);

  return {
    state,
    listening: state === 'starting' || state === 'listening' || state === 'stopping',
    partial,
    rms,
    error,
    errorCode,
    supported,
    start,
    stop,
    cancel,
    clearError,
  };
}
