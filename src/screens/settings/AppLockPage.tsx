import { useEffect, useState } from 'react';
import { Fingerprint, Grid3x3, KeyRound, Lock, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { SettingsPageShell } from './Page';
import { Section, ToggleRow } from '../../ui/kit';
import { PatternPad } from '../../ui/PatternPad';
import { VaniBiometric, isNativeAndroid } from '../../lib/native';
import {
  FAILED_ATTEMPTS_KEY,
  LOCK_UNTIL_KEY,
  MAX_PIN_ATTEMPTS,
  PATTERN_HASH_KEY,
  PATTERN_MIN,
  PATTERN_SALT_KEY,
  PIN_HASH_KEY,
  PIN_HASH_ROUNDS,
  PIN_LENGTH_KEY,
  PIN_MAX,
  PIN_MIN,
  PIN_SALT_KEY,
  announceUnlock,
  hashPattern,
  hashPin,
  hasAppLockPattern,
  hasAppLockPin,
  isAppLockArmed,
  isValidPin,
  makeSalt,
  normalisePin,
  requestLock,
} from '../../lib/lock/appLock';

const EMPTY_BIO = { available: false, deviceSecure: false };

export function AppLockPage() {
  const { data, dispatch, setFlag } = useApp();
  const native = isNativeAndroid();
  const hasPin = hasAppLockPin(data);
  const hasPattern = hasAppLockPattern(data);
  const armed = isAppLockArmed(data);

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pattern, setPattern] = useState<number[]>([]);
  const [pendingPattern, setPendingPattern] = useState<number[] | null>(null);
  const [patternError, setPatternError] = useState('');
  const [notice, setNotice] = useState('');
  const [tone, setTone] = useState<'ok' | 'warn'>('ok');
  const [bio, setBio] = useState(EMPTY_BIO);
  const [confirmRemove, setConfirmRemove] = useState<'pin' | 'pattern' | null>(null);

  useEffect(() => {
    if (!native) return;
    let alive = true;
    void VaniBiometric.isAvailable()
      .then((res) => {
        if (alive) setBio({ available: res.available, deviceSecure: res.deviceSecure });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [native]);

  const say = (message: string, nextTone: 'ok' | 'warn' = 'ok') => {
    setNotice(message);
    setTone(nextTone);
  };

  const clearAttemptState = () => {
    dispatch({ type: 'SET_VALUE', id: FAILED_ATTEMPTS_KEY, value: 0 });
    dispatch({ type: 'SET_VALUE', id: LOCK_UNTIL_KEY, value: 0 });
  };

  const savePin = () => {
    if (!isValidPin(pin)) {
      say(`PIN ${PIN_MIN} se ${PIN_MAX} digits ka hona chahiye (sirf numbers).`, 'warn');
      return;
    }
    if (pin !== confirmPin) {
      say('Dono PIN match nahi kar rahe. Dobara likho.', 'warn');
      return;
    }
    const wasSet = hasPin;
    const salt = makeSalt();
    dispatch({ type: 'SET_VALUE', id: PIN_SALT_KEY, value: salt });
    dispatch({ type: 'SET_VALUE', id: PIN_HASH_KEY, value: hashPin(pin, salt) });
    dispatch({ type: 'SET_VALUE', id: PIN_LENGTH_KEY, value: pin.length });
    clearAttemptState();
    setFlag('safety.appLock', true);
    announceUnlock();
    setPin('');
    setConfirmPin('');
    say(wasSet ? 'PIN badal gaya. App Lock ON hai — agli baar app kholte hi PIN maangega.' : 'PIN set ho gaya aur App Lock ON hai. Ab app kholte hi PIN maangega.');
  };

  const resetPatternDraft = () => {
    setPattern([]);
    setPendingPattern(null);
    setPatternError('');
  };

  const handlePatternComplete = (nodes: number[]) => {
    if (nodes.length < PATTERN_MIN) {
      setPattern([]);
      setPatternError(`Pattern kam se kam ${PATTERN_MIN} dots ka hona chahiye.`);
      return;
    }
    if (!pendingPattern) {
      setPendingPattern(nodes);
      setPattern([]);
      setPatternError('');
      return;
    }
    if (pendingPattern.length !== nodes.length || pendingPattern.some((node, index) => node !== nodes[index])) {
      resetPatternDraft();
      setPatternError('Dono pattern match nahi kiye. Pehle se dobara banao.');
      return;
    }
    const wasSet = hasPattern;
    const salt = makeSalt();
    dispatch({ type: 'SET_VALUE', id: PATTERN_SALT_KEY, value: salt });
    dispatch({ type: 'SET_VALUE', id: PATTERN_HASH_KEY, value: hashPattern(nodes, salt) });
    clearAttemptState();
    setFlag('safety.appLock', true);
    announceUnlock();
    resetPatternDraft();
    say(
      wasSet
        ? 'Pattern badal gaya. App Lock ON hai — agli baar lock screen par pattern draw karke kholo.'
        : 'Pattern set ho gaya aur App Lock ON hai. Lock screen par pattern draw karke Vani kholo.',
    );
  };

  const removePattern = () => {
    dispatch({ type: 'SET_VALUE', id: PATTERN_SALT_KEY, value: '' });
    dispatch({ type: 'SET_VALUE', id: PATTERN_HASH_KEY, value: '' });
    clearAttemptState();
    if (!hasPin) setFlag('safety.appLock', false);
    setConfirmRemove(null);
    resetPatternDraft();
    say(hasPin ? 'Pattern hata diya — ab App Lock PIN se khulega.' : 'Pattern hata diya aur App Lock OFF ho gaya.');
  };

  const toggleLock = (on: boolean) => {
    if (on && !hasPin && !hasPattern) {
      say('Pehle niche 4–6 digit PIN ya 3×3 pattern set karo, phir App Lock ON hoga.', 'warn');
      return;
    }
    setFlag('safety.appLock', on);
    if (on) announceUnlock();
    say(on ? 'App Lock ON — background jaate hi lock ho jayega.' : 'App Lock OFF — ab bina PIN/pattern ke app khulegi.');
  };

  const removePin = () => {
    dispatch({ type: 'SET_VALUE', id: PIN_SALT_KEY, value: '' });
    dispatch({ type: 'SET_VALUE', id: PIN_HASH_KEY, value: '' });
    dispatch({ type: 'SET_VALUE', id: PIN_LENGTH_KEY, value: 0 });
    clearAttemptState();
    if (!hasPattern) setFlag('safety.appLock', false);
    setConfirmRemove(null);
    setPin('');
    setConfirmPin('');
    say(hasPattern ? 'PIN hata diya — ab App Lock pattern se khulega.' : 'PIN hata diya aur App Lock OFF ho gaya.');
  };

  const lockNow = () => {
    requestLock();
    say('Lock ho gaya — pattern ya PIN daal kar wapas kholo.');
  };

  const testBiometric = async () => {
    if (!native) {
      say('Biometric test sirf Android app me chalta hai.', 'warn');
      return;
    }
    try {
      const result = await VaniBiometric.authenticate({ title: 'Vani App Lock', subtitle: 'Biometric unlock test karo' });
      say(result.authenticated ? 'Biometric ne verify kar liya — ye unlock ke liye ready hai.' : 'Biometric cancel ho gaya.', result.authenticated ? 'ok' : 'warn');
    } catch (err) {
      say(err instanceof Error ? err.message : 'Biometric available nahi hai.', 'warn');
    }
  };

  return (
    <SettingsPageShell title="App Lock">
      <div className="card flex items-start gap-3" style={{ background: 'linear-gradient(150deg, var(--accent-soft), transparent 75%)' }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
          <Lock size={19} />
        </span>
        <div className="min-w-0">
          <div className="font-bold text-[0.95rem]">Asli App Lock — PIN aur pattern dono device par hashed rehte hain</div>
          <p className="sub mt-1">
            PIN ya 3×3 pattern kabhi plaintext me save nahi hota: random salt + {MAX_PIN_ATTEMPTS} galat koshishon par 30 second ka lockout. App background
            jaate hi session unlock bhool jaati hai, isliye wapas aane par wahi credential maangta hai.
          </p>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap mt-3">
        <span className={armed ? 'pill pill-ok' : 'pill pill-warn'}>
          <ShieldCheck size={13} /> App Lock: {armed ? 'ON' : 'OFF'}
        </span>
        <span className={hasPin ? 'pill pill-ok' : 'pill pill-warn'}>
          <KeyRound size={13} /> PIN: {hasPin ? 'Set hai' : 'Set nahi'}
        </span>
        <span className={hasPattern ? 'pill pill-ok' : 'pill pill-warn'}>
          <Grid3x3 size={13} /> Pattern: {hasPattern ? 'Set hai' : 'Set nahi'}
        </span>
        <span className={bio.available || !native ? 'pill' : 'pill pill-warn'}>
          <Fingerprint size={13} /> Biometric: {native ? (bio.available ? 'Available' : 'Nahi hai') : 'Sirf Android app'}
        </span>
      </div>

      {notice && (
        <div className="card card-tight mt-3 tiny" role="status" style={{ color: tone === 'warn' ? 'var(--warn)' : 'var(--ok)' }}>
          {notice}
        </div>
      )}

      <Section title={hasPin ? 'PIN badlo' : 'PIN set karo'} hint={`${PIN_MIN}–${PIN_MAX} digits, sirf numbers. PIN ka koi hint save nahi hota.`}>
        <div className="card grid gap-2.5">
          <label className="grid gap-1.5">
            <span className="tiny font-semibold">Naya PIN</span>
            <input
              className="input"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={PIN_MAX}
              placeholder="••••"
              value={pin}
              onChange={(e) => setPin(normalisePin(e.target.value))}
              aria-label="Naya PIN"
            />
          </label>
          <label className="grid gap-1.5">
            <span className="tiny font-semibold">PIN dobara likho</span>
            <input
              className="input"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={PIN_MAX}
              placeholder="••••"
              value={confirmPin}
              onChange={(e) => setConfirmPin(normalisePin(e.target.value))}
              aria-label="PIN confirm karo"
            />
          </label>
          <button type="button" className="btn btn-primary" onClick={savePin}>
            <KeyRound size={15} /> {hasPin ? 'Naya PIN save karo' : 'PIN set karo aur App Lock ON karo'}
          </button>
          <p className="tiny muted">
            Salted + {PIN_HASH_ROUNDS}× iterated SHA-256 hash local state me rehta hai. Bhool gaye? Backup restore ya app data clear karna padega — isliye PIN yaad rakho.
          </p>
        </div>
      </Section>

      <Section
        title={hasPattern ? 'Pattern badlo' : 'Pattern set karo'}
        hint={`3×3 grid par kam se kam ${PATTERN_MIN} dots drag karke banao. Pattern ka sequence save nahi hota — sirf salted hash.`}
      >
        <div className="card grid gap-2.5">
          <p className="tiny" style={{ color: 'var(--muted)' }}>
            {pendingPattern
              ? 'Ab wahi pattern dobara draw karo confirm karne ke liye.'
              : hasPattern
                ? 'Naya 3×3 pattern draw karo (4 se 9 dots tak).'
                : 'Pehla 3×3 pattern draw karo — ungli dabaye rakho aur dots se guzaro.'}
          </p>
          <PatternPad
            value={pattern}
            onChange={(nodes) => {
              setPattern(nodes);
              if (patternError) setPatternError('');
            }}
            onComplete={handlePatternComplete}
            label={pendingPattern ? 'Pattern confirm karo' : 'Naya pattern banao'}
            size="sm"
          />
          {patternError && (
            <div className="tiny" role="alert" style={{ color: 'var(--danger)' }}>
              {patternError}
            </div>
          )}
          {pendingPattern && (
            <button type="button" className="btn btn-sm" onClick={resetPatternDraft}>
              Pattern dobara shuru karo
            </button>
          )}
          <p className="tiny muted">
            Pattern bhi random salt + {PIN_HASH_ROUNDS}× iterated SHA-256 hash ke roop me save hota hai. Pattern bhool gaye to PIN ya biometric se kholo.
          </p>
        </div>
      </Section>

      <Section title="Lock behaviour">
        <div className="list">
          <ToggleRow
            icon={<Lock size={17} />}
            title="App Lock ON"
            sub={hasPin || hasPattern ? 'Vani kholne par pattern ya PIN maango' : 'Pehle upar PIN ya pattern set karo'}
            on={Boolean(data.flags['safety.appLock'])}
            onChange={toggleLock}
          />
          <ToggleRow
            icon={<Fingerprint size={17} />}
            title="Fingerprint / face se bhi kholo"
            sub="Lock screen par biometric button dikhega (Android)"
            on={data.flags['applock.biometric'] !== false}
            onChange={(v) => setFlag('applock.biometric', v)}
          />
          <ToggleRow
            icon={<RefreshCw size={17} />}
            title="App background jaate hi lock karo"
            sub="Off karne par sirf cold start par pattern/PIN maangega"
            on={data.flags['applock.lockOnBackground'] !== false}
            onChange={(v) => setFlag('applock.lockOnBackground', v)}
          />
        </div>
      </Section>

      <Section title="Actions">
        <div className="card grid gap-2">
          <button type="button" className="btn" onClick={lockNow} disabled={!armed}>
            <Lock size={15} /> Abhi lock karo
          </button>
          <button type="button" className="btn" onClick={() => void testBiometric()} disabled={!native || !bio.available}>
            <Fingerprint size={15} /> Biometric test karo
          </button>
          {hasPin && confirmRemove !== 'pin' && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmRemove('pin')}>
              <Trash2 size={15} /> PIN hatao
            </button>
          )}
          {hasPin && confirmRemove === 'pin' && (
            <div className="grid gap-2">
              <p className="tiny" style={{ color: 'var(--danger)' }}>
                {hasPattern ? 'Pakka? PIN hatne ke baad App Lock sirf pattern se khulega.' : 'Pakka? PIN hatne ke baad App Lock OFF ho jayega.'}
              </p>
              <div className="flex gap-2">
                <button type="button" className="btn flex-1" onClick={() => setConfirmRemove(null)}>Rehne do</button>
                <button type="button" className="btn btn-danger flex-1" onClick={removePin}>Haan, hatao</button>
              </div>
            </div>
          )}
          {hasPattern && confirmRemove !== 'pattern' && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmRemove('pattern')}>
              <Trash2 size={15} /> Pattern hatao
            </button>
          )}
          {hasPattern && confirmRemove === 'pattern' && (
            <div className="grid gap-2">
              <p className="tiny" style={{ color: 'var(--danger)' }}>
                {hasPin ? 'Pakka? Pattern hatne ke baad App Lock sirf PIN se khulega.' : 'Pakka? Pattern hatne ke baad App Lock OFF ho jayega.'}
              </p>
              <div className="flex gap-2">
                <button type="button" className="btn flex-1" onClick={() => setConfirmRemove(null)}>Rehne do</button>
                <button type="button" className="btn btn-danger flex-1" onClick={removePattern}>Haan, hatao</button>
              </div>
            </div>
          )}
        </div>
      </Section>
    </SettingsPageShell>
  );
}
