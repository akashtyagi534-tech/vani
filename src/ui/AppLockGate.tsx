import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { VaniBiometric, isNativeAndroid } from '../lib/native';
import {
  FAILED_ATTEMPTS_KEY,
  LOCKOUT_MS,
  LOCK_EVENT,
  LOCK_UNTIL_KEY,
  PATTERN_HASH_KEY,
  PATTERN_MIN,
  PATTERN_SALT_KEY,
  PIN_HASH_KEY,
  PIN_SALT_KEY,
  UNLOCK_EVENT,
  clearSessionUnlock,
  failedAttempts,
  hasAppLockPattern,
  hasAppLockPin,
  isAppLockArmed,
  isSessionUnlocked,
  isValidPattern,
  lockoutRemainingMs,
  markSessionUnlocked,
  normalisePin,
  pinLength,
  registerWrongPin,
  verifyPattern,
  verifyPin,
} from '../lib/lock/appLock';
import { Logo } from './kit';
import { PatternPad } from './PatternPad';

const PAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
type UnlockMethod = 'pattern' | 'pin';

/**
 * Full-screen lock gate rendered above the app whenever Settings → App Lock is armed.
 * Keeps the underlying screen mounted (so an in-progress chat is not lost) while covering it.
 * Supports a 4–6 digit PIN, an optional 3×3 pattern and Android biometrics; the user can switch
 * between pattern and PIN on the lock screen when both are configured.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const { data, dispatch } = useApp();
  const native = isNativeAndroid();
  const armed = isAppLockArmed(data);
  const hasPin = hasAppLockPin(data);
  const hasPattern = hasAppLockPattern(data);
  const lockOnBackground = data.flags['applock.lockOnBackground'] !== false;
  const biometricEnabled = native && data.flags['applock.biometric'] !== false;

  const [unlocked, setUnlocked] = useState<boolean>(() => !armed || isSessionUnlocked());
  const [method, setMethod] = useState<UnlockMethod>(() => (hasPattern ? 'pattern' : 'pin'));
  const [pin, setPin] = useState('');
  const [pattern, setPattern] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [bioNote, setBioNote] = useState('');
  const [bioBusy, setBioBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const locked = armed && !unlocked;
  const remaining = locked ? lockoutRemainingMs(data, now) : 0;
  const pinLen = pinLength(data);
  // If the selected method is not configured (e.g. pattern removed in another tab), fall back.
  const activeMethod: UnlockMethod =
    method === 'pattern' ? (hasPattern ? 'pattern' : 'pin') : hasPin ? 'pin' : hasPattern ? 'pattern' : 'pin';

  const resetInput = useCallback(() => {
    setPin('');
    setPattern([]);
    setError('');
    setBioNote('');
    setMethod(hasPattern ? 'pattern' : 'pin');
  }, [hasPattern]);

  // Arm / disarm: switching the lock off or adding the first credential updates the gate immediately.
  useEffect(() => {
    if (!armed) {
      setUnlocked(true);
      resetInput();
    } else if (!isSessionUnlocked()) {
      setUnlocked(false);
    }
  }, [armed, resetInput]);

  // Explicit lock (Settings → "Abhi lock karo") and unlock (PIN/pattern setup / biometric) events.
  useEffect(() => {
    const onLock = () => {
      setNow(Date.now());
      setUnlocked(false);
      resetInput();
    };
    const onUnlock = () => {
      setUnlocked(true);
      resetInput();
    };
    window.addEventListener(LOCK_EVENT, onLock);
    window.addEventListener(UNLOCK_EVENT, onUnlock);
    return () => {
      window.removeEventListener(LOCK_EVENT, onLock);
      window.removeEventListener(UNLOCK_EVENT, onUnlock);
    };
  }, [resetInput]);

  // Auto-lock when the app goes to the background.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return;
      if (!armed || !lockOnBackground) return;
      clearSessionUnlock();
      setNow(Date.now());
      setUnlocked(false);
      resetInput();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [armed, lockOnBackground, resetInput]);

  // Countdown tick while a brute-force lockout is active.
  useEffect(() => {
    if (!locked || remaining <= 0) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [locked, remaining]);

  const succeed = useCallback(() => {
    dispatch({ type: 'SET_VALUE', id: FAILED_ATTEMPTS_KEY, value: 0 });
    dispatch({ type: 'SET_VALUE', id: LOCK_UNTIL_KEY, value: 0 });
    markSessionUnlocked();
    setUnlocked(true);
    resetInput();
  }, [dispatch, resetInput]);

  const registerFailure = useCallback(
    (kind: 'PIN' | 'pattern') => {
      const outcome = registerWrongPin(failedAttempts(data));
      dispatch({ type: 'SET_VALUE', id: FAILED_ATTEMPTS_KEY, value: outcome.failed });
      dispatch({ type: 'SET_VALUE', id: LOCK_UNTIL_KEY, value: outcome.lockUntil });
      setNow(Date.now());
      setError(
        outcome.lockedOut
          ? `Bahut baar galat ${kind}. ${Math.round(LOCKOUT_MS / 1000)} second baad try karo.`
          : `Galat ${kind}. ${outcome.attemptsLeft} koshish baaki.`,
      );
    },
    [data, dispatch],
  );

  const submitPin = useCallback(
    (candidate: string) => {
      const salt = String(data.values[PIN_SALT_KEY] ?? '');
      const hash = String(data.values[PIN_HASH_KEY] ?? '');
      if (verifyPin(candidate, salt, hash)) {
        succeed();
        return;
      }
      registerFailure('PIN');
      setPin('');
    },
    [data, registerFailure, succeed],
  );

  const submitPattern = useCallback(
    (nodes: number[]) => {
      if (!isValidPattern(nodes)) {
        setPattern([]);
        setError(`Pattern kam se kam ${PATTERN_MIN} dots ka hona chahiye.`);
        return;
      }
      const salt = String(data.values[PATTERN_SALT_KEY] ?? '');
      const hash = String(data.values[PATTERN_HASH_KEY] ?? '');
      if (verifyPattern(nodes, salt, hash)) {
        succeed();
        return;
      }
      registerFailure('pattern');
      setPattern([]);
    },
    [data, registerFailure, succeed],
  );

  const pressDigit = (digit: string) => {
    if (!locked || remaining > 0) return;
    const next = normalisePin(pin + digit);
    setError('');
    if (next.length >= pinLen) {
      setPin(next);
      submitPin(next);
      return;
    }
    setPin(next);
  };

  const unlockWithBiometric = async () => {
    if (!native) {
      setBioNote('Biometric sirf Android app me milta hai.');
      return;
    }
    setBioBusy(true);
    setBioNote('');
    try {
      const result = await VaniBiometric.authenticate({
        title: 'Vani kholo',
        subtitle: 'Fingerprint ya face se app unlock karo',
      });
      if (result.authenticated) {
        dispatch({ type: 'SET_VALUE', id: FAILED_ATTEMPTS_KEY, value: 0 });
        dispatch({ type: 'SET_VALUE', id: LOCK_UNTIL_KEY, value: 0 });
        markSessionUnlocked();
        setUnlocked(true);
        resetInput();
      } else {
        setBioNote('Biometric verify nahi hua — PIN ya pattern try karo.');
      }
    } catch (err) {
      setBioNote(err instanceof Error ? err.message : 'Biometric unavailable hai.');
    } finally {
      setBioBusy(false);
    }
  };

  const switchMethod = (next: UnlockMethod) => {
    setMethod(next);
    setError('');
    setBioNote('');
    setPin('');
    setPattern([]);
  };

  const lockSubtitle = remaining > 0
    ? `Keypad ${Math.ceil(remaining / 1000)} second ke liye locked hai.`
    : activeMethod === 'pattern'
      ? '3×3 pattern draw karke Vani kholo'
      : hasPin
        ? `${pinLen}-digit PIN daal kar Vani kholo`
        : 'Pattern draw karke Vani kholo';

  // Always render the same wrapper element (never a bare fragment) so toggling the lock on/off
  // does not remount the current screen and wipe its local state.
  return (
    <>
      <div
        className="flex-1 min-h-0 flex flex-col"
        data-locked={locked ? 'true' : undefined}
        aria-hidden={locked ? true : undefined}
        style={locked ? { pointerEvents: 'none', userSelect: 'none' } : undefined}
      >
        {children}
      </div>
      {locked && (
        <div className="applock-overlay" role="dialog" aria-modal="true" aria-label="Vani App Lock">
          <div className="applock-card">
            <div className="flex flex-col items-center text-center gap-2">
              <Logo size={48} withWord />
              <span className="w-12 h-12 rounded-2xl grid place-items-center" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <Lock size={22} />
              </span>
              <h2 className="h2">App lock ON</h2>
              <p className="sub">{lockSubtitle}</p>
            </div>

            {hasPin && hasPattern && (
              <div className="applock-method-switch" role="tablist" aria-label="Unlock method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMethod === 'pattern'}
                  data-active={activeMethod === 'pattern'}
                  onClick={() => switchMethod('pattern')}
                >
                  Pattern
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMethod === 'pin'}
                  data-active={activeMethod === 'pin'}
                  onClick={() => switchMethod('pin')}
                >
                  PIN
                </button>
              </div>
            )}

            {activeMethod === 'pattern' ? (
              <>
                <PatternPad
                  value={pattern}
                  onChange={(nodes) => {
                    setPattern(nodes);
                    if (error) setError('');
                  }}
                  onComplete={submitPattern}
                  disabled={remaining > 0}
                  label="App unlock pattern"
                  size="md"
                />
                {biometricEnabled && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label="Biometric se kholo"
                    disabled={bioBusy || remaining > 0}
                    onClick={() => void unlockWithBiometric()}
                  >
                    <Fingerprint size={16} /> Biometric se kholo
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="applock-dots" aria-label={`${pin.length} of ${pinLen} digits entered`}>
                  {Array.from({ length: pinLen }, (_, index) => (
                    <span key={index} className="applock-dot" data-filled={index < pin.length ? 'true' : 'false'} />
                  ))}
                </div>

                <div className="applock-pad">
                  {PAD_DIGITS.map((digit) => (
                    <button key={digit} type="button" className="applock-key" disabled={remaining > 0} onClick={() => pressDigit(digit)}>
                      {digit}
                    </button>
                  ))}
                  {biometricEnabled ? (
                    <button
                      type="button"
                      className="applock-key applock-key-ghost"
                      aria-label="Biometric se kholo"
                      disabled={bioBusy || remaining > 0}
                      onClick={() => void unlockWithBiometric()}
                    >
                      <Fingerprint size={21} />
                    </button>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  <button type="button" className="applock-key" disabled={remaining > 0} onClick={() => pressDigit('0')}>
                    0
                  </button>
                  <button
                    type="button"
                    className="applock-key applock-key-ghost"
                    aria-label="PIN mitao"
                    disabled={remaining > 0}
                    onClick={() => {
                      setPin('');
                      setError('');
                    }}
                  >
                    <Delete size={21} />
                  </button>
                </div>
              </>
            )}

            {error && (
              <div className="applock-msg" role="alert" data-tone="danger">
                {error}
              </div>
            )}
            {bioNote && (
              <div className="applock-msg" role="status">
                {bioNote}
              </div>
            )}

            <p className="tiny muted text-center">
              {activeMethod === 'pattern'
                ? `Pattern kam se kam ${PATTERN_MIN} dots ka ho — ungli dabaye rakho aur dots se guzaro.`
                : 'PIN device par salted SHA-256 hash ke roop me rehta hai — plaintext kabhi save ya upload nahi hota.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
