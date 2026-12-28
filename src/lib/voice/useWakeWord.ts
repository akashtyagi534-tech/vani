import { useCallback, useEffect, useRef, useState } from 'react';
import { activeSpeechEngine } from './speech';
import { matchWake } from './wake';
import {
  VoiceError,
  isSpeechErrorCode,
  speechErrorMessage,
  type SpeechErrorCode,
  type SpeechEvent,
} from './types';

export type WakeStatus = 'off' | 'starting' | 'listening' | 'paused' | 'blocked' | 'unsupported';

export type UseWakeWordOptions = {
  enabled: boolean;
  phrase: string;
  lang: string;
  preferOffline?: boolean;
  /** Called when the wake phrase is heard. `command` is whatever followed the phrase ('' when bare). */
  onWake: (command: string) => void;
};

export type WakeController = {
  status: WakeStatus;
  error: string | null;
  /** Cancel the current session immediately and stop auto-restarting until resume(). */
  pause: () => void;
  /** Resume after pause() (or after a wake trigger), re-checking permission first. */
  resume: () => void;
  /** Re-check availability + permission — used when the user grants permission and taps retry. */
  retry: () => void;
};

/**
 * Foreground wake-word listener. It runs a rolling SpeechRecognizer session while the owning
 * screen is mounted and visible: every partial/final transcript is checked against the wake
 * phrase; a hit cancels the session (freeing the mic) and calls onWake. When no wake phrase is
 * heard, the engine ends and the loop restarts after a short, error-aware backoff.
 *
 * True background wake needs a foreground service, which is intentionally out of scope here —
 * leaving the app (visibilitychange → hidden) pauses the loop and frees the microphone.
 */
export function useWakeWord(options: UseWakeWordOptions): WakeController {
  const optsRef = useRef(options);
  optsRef.current = options;

  const [status, setStatus] = useState<WakeStatus>(options.enabled ? 'starting' : 'off');
  const [error, setError] = useState<string | null>(null);

  const aliveRef = useRef(true);
  const enabledRef = useRef(options.enabled);
  const statusRef = useRef<WakeStatus>(status);
  const pausedRef = useRef(false);
  const selfPausedRef = useRef(false);
  const blockedRef = useRef(false);
  const hiddenRef = useRef(typeof document !== 'undefined' && document.visibilityState === 'hidden');

  const sessionActiveRef = useRef(false);
  const sessionSeqRef = useRef(0);
  const bootSeqRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const attemptsRef = useRef(0);

  const setStatusBoth = useCallback((next: WakeStatus) => {
    statusRef.current = next;
    if (aliveRef.current) setStatus(next);
  }, []);

  const clearRestart = useCallback(() => {
    if (restartTimerRef.current != null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const isAllowed = () =>
    enabledRef.current &&
    !pausedRef.current &&
    !selfPausedRef.current &&
    !blockedRef.current &&
    !hiddenRef.current;

  const stopSession = useCallback(() => {
    const hadSession = sessionActiveRef.current;
    sessionActiveRef.current = false;
    sessionSeqRef.current += 1;
    clearRestart();
    if (hadSession) {
      try {
        void activeSpeechEngine().cancel().catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
  }, [clearRestart]);

  const startSessionRef = useRef<() => void>(() => {});
  const scheduleRestartRef = useRef<(delayMs: number) => void>(() => {});
  const onSessionErrorRef = useRef<(code: SpeechErrorCode) => void>(() => {});
  const bootRef = useRef<() => Promise<void>>(async () => {});

  scheduleRestartRef.current = (delayMs: number) => {
    if (!isAllowed()) return;
    clearRestart();
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      startSessionRef.current();
    }, Math.max(0, delayMs));
  };

  onSessionErrorRef.current = (code: SpeechErrorCode) => {
    if (code === 'permission') {
      blockedRef.current = true;
      if (aliveRef.current) {
        setError(speechErrorMessage('permission'));
        setStatusBoth('blocked');
      }
      return;
    }
    if (code === 'unsupported' || code === 'unavailable') {
      blockedRef.current = true;
      if (aliveRef.current) {
        setError(speechErrorMessage(code));
        setStatusBoth('unsupported');
      }
      return;
    }
    attemptsRef.current = Math.min(6, attemptsRef.current + 1);
    let delay = 350 + attemptsRef.current * 120;
    if (code === 'network') delay = 2500;
    else if (code === 'busy' || code === 'rate_limit' || code === 'server') delay = 1400;
    scheduleRestartRef.current(Math.min(3000, delay));
  };

  startSessionRef.current = () => {
    if (!isAllowed() || sessionActiveRef.current) return;
    const engine = activeSpeechEngine();
    const session = (sessionSeqRef.current += 1);
    sessionActiveRef.current = true;
    if (statusRef.current !== 'listening') setStatusBoth('starting');

    void (async () => {
      try {
        await engine.start({
          lang: optsRef.current.lang,
          preferOffline: Boolean(optsRef.current.preferOffline),
          partialResults: true,
          maxResults: 1,
        });
        if (!aliveRef.current || session !== sessionSeqRef.current || !sessionActiveRef.current) return;
        if (statusRef.current === 'starting' || statusRef.current === 'paused') setStatusBoth('listening');
      } catch (err) {
        if (!aliveRef.current || session !== sessionSeqRef.current) return;
        sessionActiveRef.current = false;
        const raw = err instanceof VoiceError ? err.code : 'unknown';
        const code: SpeechErrorCode = isSpeechErrorCode(raw) ? raw : 'unknown';
        onSessionErrorRef.current(code);
      }
    })();
  };

  const triggerWakeRef = useRef<(command: string) => void>(() => {});
  triggerWakeRef.current = (command: string) => {
    selfPausedRef.current = true;
    sessionActiveRef.current = false;
    sessionSeqRef.current += 1;
    clearRestart();
    try {
      void activeSpeechEngine().cancel().catch(() => undefined);
    } catch {
      /* ignore */
    }
    if (enabledRef.current) setStatusBoth('paused');
    try {
      optsRef.current.onWake(command);
    } catch {
      /* consumer error must not stall the hook */
    }
  };

  const handlerRef = useRef<(ev: SpeechEvent) => void>(() => {});
  handlerRef.current = (ev: SpeechEvent) => {
    if (!aliveRef.current || !sessionActiveRef.current) return;
    if (!isAllowed()) return;
    switch (ev.type) {
      case 'ready':
      case 'speech_start':
        if (statusRef.current !== 'listening') setStatusBoth('listening');
        break;
      case 'rms':
        break;
      case 'partial':
      case 'final': {
        const text = typeof ev.text === 'string' ? ev.text : '';
        if (text.trim()) {
          const hit = matchWake(text, optsRef.current.phrase);
          if (hit.matched) {
            attemptsRef.current = 0;
            triggerWakeRef.current(hit.rest);
            return;
          }
        }
        if (ev.type === 'final') {
          sessionActiveRef.current = false;
          attemptsRef.current = 0;
          scheduleRestartRef.current(220);
        }
        break;
      }
      case 'error': {
        sessionActiveRef.current = false;
        if (ev.code === 'cancelled') {
          scheduleRestartRef.current(220);
          return;
        }
        onSessionErrorRef.current(ev.code);
        break;
      }
      case 'end':
      case 'cancelled':
        sessionActiveRef.current = false;
        scheduleRestartRef.current(260);
        break;
      default:
        break;
    }
  };

  bootRef.current = async () => {
    const token = (bootSeqRef.current += 1);
    stopSession();
    attemptsRef.current = 0;
    if (!aliveRef.current) return;
    if (!enabledRef.current) {
      setError(null);
      setStatusBoth('off');
      return;
    }
    if (hiddenRef.current) {
      setStatusBoth('paused');
      return;
    }
    const engine = activeSpeechEngine();
    setStatusBoth('starting');
    try {
      const ok = await engine.available();
      if (!aliveRef.current || token !== bootSeqRef.current) return;
      if (!ok) {
        blockedRef.current = true;
        setError(speechErrorMessage('unsupported'));
        setStatusBoth('unsupported');
        return;
      }
      let perm = await engine.permission();
      if (!aliveRef.current || token !== bootSeqRef.current) return;
      if (perm === 'prompt') {
        perm = await engine.requestPermission();
        if (!aliveRef.current || token !== bootSeqRef.current) return;
      }
      if (perm !== 'granted') {
        blockedRef.current = true;
        const unsupported = perm === 'unsupported';
        setError(speechErrorMessage(unsupported ? 'unsupported' : 'permission'));
        setStatusBoth(unsupported ? 'unsupported' : 'blocked');
        return;
      }
      blockedRef.current = false;
      setError(null);
      if (!isAllowed()) {
        setStatusBoth('paused');
        return;
      }
      startSessionRef.current();
    } catch {
      if (!aliveRef.current || token !== bootSeqRef.current) return;
      blockedRef.current = true;
      setError(speechErrorMessage('unknown'));
      setStatusBoth('blocked');
    }
  };

  // Subscribe first so the enabled effect below never starts a session before we are listening.
  useEffect(() => {
    aliveRef.current = true;
    const off = activeSpeechEngine().subscribe((ev) => handlerRef.current(ev));
    return () => {
      off();
    };
  }, []);

  useEffect(() => {
    enabledRef.current = options.enabled;
    if (!options.enabled) {
      bootSeqRef.current += 1;
      pausedRef.current = false;
      selfPausedRef.current = false;
      blockedRef.current = false;
      stopSession();
      if (aliveRef.current) {
        setError(null);
        setStatusBoth('off');
      }
      return;
    }
    selfPausedRef.current = false;
    pausedRef.current = false;
    blockedRef.current = false;
    void bootRef.current();
    return () => {
      bootSeqRef.current += 1;
      stopSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.enabled]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      hiddenRef.current = document.visibilityState === 'hidden';
      if (!aliveRef.current || !enabledRef.current) return;
      if (hiddenRef.current) {
        stopSession();
        if (statusRef.current !== 'blocked' && statusRef.current !== 'unsupported') setStatusBoth('paused');
      } else if (!blockedRef.current && !pausedRef.current && !selfPausedRef.current) {
        void bootRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [setStatusBoth, stopSession]);

  useEffect(() => {
    return () => {
      aliveRef.current = false;
      bootSeqRef.current += 1;
      sessionActiveRef.current = false;
      clearRestart();
    };
  }, [clearRestart]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    stopSession();
    if (enabledRef.current && aliveRef.current) setStatusBoth('paused');
  }, [setStatusBoth, stopSession]);

  const resume = useCallback(() => {
    if (!enabledRef.current || !aliveRef.current) return;
    pausedRef.current = false;
    selfPausedRef.current = false;
    blockedRef.current = false;
    void bootRef.current();
  }, []);

  const retry = useCallback(() => {
    if (!enabledRef.current || !aliveRef.current) return;
    pausedRef.current = false;
    selfPausedRef.current = false;
    blockedRef.current = false;
    void bootRef.current();
  }, []);

  return { status, error, pause, resume, retry };
}
