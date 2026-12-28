import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Accessibility, AlarmClock, BatteryCharging, Bell, Bluetooth, BrainCircuit, Camera, Check, ChevronRight,
  Eye, EyeOff, Image as ImageIcon, KeyRound, Layers, ListChecks, MapPin, MessageCircle, MessageSquare, Mic,
  MonitorPlay, Music2, Phone, ShieldCheck, Smartphone, Users,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Logo, Sheet, Toggle } from '../ui/kit';
import { PROVIDERS, keyLooksValid, type ProviderId } from '../store/state';
import { resolveModel } from '../lib/ai/catalog';
import { testConnection } from '../lib/ai/client';
import { toAiError } from '../lib/ai/errors';
import { requestMicAccess } from '../lib/voice';

const CAPABILITIES = [
  { icon: AlarmClock, label: 'Alarms' },
  { icon: Phone, label: 'Calls' },
  { icon: Music2, label: 'Music' },
  { icon: Smartphone, label: 'Phone control' },
  { icon: ListChecks, label: 'Reminders' },
  { icon: MessageCircle, label: 'WhatsApp' },
  { icon: MonitorPlay, label: 'YouTube' },
];

const PERMS: { id: string; icon: typeof Mic; title: string; why: string; required?: boolean }[] = [
  { id: 'mic', icon: Mic, title: 'Microphone', why: 'Awaaz sunne ke liye — iske bina baat shuru hi nahi hoti', required: true },
  { id: 'notifications', icon: Bell, title: 'Notifications', why: 'Reminders aur status updates ke liye' },
  { id: 'calls', icon: Phone, title: 'Calls', why: 'Call aaye to Vani ko pata chale, aur tum bolo to utha de' },
  { id: 'sms', icon: MessageSquare, title: 'SMS', why: 'Message padh kar jawab draft karne ke liye' },
  { id: 'contacts', icon: Users, title: 'Contacts', why: '“Rahul ko message karo” jaise commands ke liye' },
  { id: 'location', icon: MapPin, title: 'Location', why: 'Mausam aur raaste ke jawab ke liye' },
  { id: 'camera', icon: Camera, title: 'Camera', why: '“Yeh kya hai?” poochhne par dekhne ke liye' },
  { id: 'media', icon: ImageIcon, title: 'Media', why: 'Photos aur screenshots samajhne ke liye' },
  { id: 'bluetooth', icon: Bluetooth, title: 'Bluetooth', why: 'Earbuds aur car ke saath judne ke liye' },
];

const RELIABILITY: { id: string; icon: typeof Mic; title: string; sub: string; steps: string[] }[] = [
  {
    id: 'accessibility',
    icon: Accessibility,
    title: 'Accessibility service',
    sub: 'Isse Vani tumhare phone par khud tap kar sakti hai',
    steps: ['Settings → Accessibility kholo', 'Downloaded apps me Vani chuno', 'Switch ON karo aur Allow dabao'],
  },
  {
    id: 'notificationAccess',
    icon: Bell,
    title: 'Notification access',
    sub: 'Aane wale messages aur alerts ka summary',
    steps: ['Special app access kholo', 'Notification access me Vani chuno', 'Allow dabao'],
  },
  {
    id: 'batteryUnrestricted',
    icon: BatteryCharging,
    title: 'Battery: unrestricted',
    sub: 'Taaki Android background me Vani ko na sula de',
    steps: ['Settings → Apps → Vani kholo', 'Battery → Unrestricted chuno', 'Ab Vani background me zinda rahegi'],
  },
  {
    id: 'overlay',
    icon: Layers,
    title: 'Display over other apps',
    sub: 'Floating orb aur in-call mini bar ke liye',
    steps: ['Settings → Apps → Special access', 'Display over other apps me Vani chuno', 'Switch ON karo'],
  },
];

export function Onboarding() {
  const { data, setSetting, setSecret, setPermission, setFlag, dispatch, navigate } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(data.settings.userName);
  const [provider, setProvider] = useState<ProviderId>(data.settings.provider);
  const [key, setKey] = useState(data.secrets[provider] ?? '');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tested, setTested] = useState(false);
  const [testError, setTestError] = useState('');
  const [guide, setGuide] = useState<(typeof RELIABILITY)[number] | null>(null);
  const [micBusy, setMicBusy] = useState(false);
  const [micError, setMicError] = useState('');
  const alive = useRef(true);

  const steps = useMemo(
    () => [
      { key: 'welcome', label: 'Welcome' },
      { key: 'brain', label: 'Brain' },
      { key: 'perms', label: 'Permissions' },
      { key: 'reliability', label: 'Reliability' },
      { key: 'done', label: 'Done' },
    ],
    [],
  );

  const next = () => setStep((s) => Math.min(steps.length - 1, s + 1));
  const prev = () => setStep((s) => Math.max(0, s - 1));

  const pickProvider = (id: ProviderId) => {
    setProvider(id);
    setKey(data.secrets[id] ?? '');
    setTested(false);
    setTestError('');
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Save the key into secure storage and make this provider active. Returns true on success. */
  const persistKey = async (): Promise<boolean> => {
    const trimmed = key.trim();
    try {
      await setSecret(provider, trimmed);
      setSetting('provider', provider);
      return true;
    } catch (err) {
      setTested(false);
      setTestError(err instanceof Error ? err.message : 'Key save nahi ho payi.');
      return false;
    }
  };

  const testAndSave = async () => {
    setTestError('');
    if (!keyLooksValid(provider, key)) {
      setTested(false);
      setTestError('Key ka format theek nahi lag raha. Poori key dobara paste karo.');
      return;
    }
    setTesting(true);
    try {
      await testConnection({ provider, key: key.trim(), model: resolveModel(data.settings.models, provider) });
      if (!alive.current) return;
      const saved = await persistKey();
      if (!alive.current) return;
      if (saved) setTested(true);
    } catch (err) {
      if (!alive.current) return;
      setTested(false);
      setTestError(toAiError(err, providerMeta.name).message);
    } finally {
      if (alive.current) setTesting(false);
    }
  };

  const saveWithoutTest = async () => {
    setTestError('');
    if (!key.trim()) return;
    setSaving(true);
    try {
      const saved = await persistKey();
      if (alive.current && saved) setTested(true);
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setKey(text.trim());
    } catch {
      setTestError('Clipboard se padha nahi ja saka — manually paste karo.');
    }
  };

  /** Ask Android for the real RECORD_AUDIO permission; preview/tests without a mic API fall back to a demo allow. */
  const allowMic = async () => {
    if (micBusy) return;
    setMicBusy(true);
    setMicError('');
    const result = await requestMicAccess();
    if (!alive.current) return;
    setMicBusy(false);
    if (result === 'granted' || result === 'unsupported') {
      setPermission('mic', true);
      setMicError('');
      return;
    }
    setPermission('mic', false);
    setMicError(
      result === 'denied'
        ? 'Mic permission deny ho gayi. Android Settings → Apps → Vani → Permissions se microphone allow karo, phir dobara try karo.'
        : 'Mic permission nahi mili — dobara Allow mic dabao.',
    );
  };

  const micGranted = data.permissions.mic;
  const grantedCount = Object.values(data.permissions).filter(Boolean).length;
  const providerMeta = PROVIDERS.find((p) => p.id === provider)!;
  const savedKey = data.secrets[provider];

  const finish = () => {
    setSetting('userName', name.trim() || 'Dost');
    dispatch({ type: 'COMPLETE_ONBOARDING', userName: name.trim() || 'Dost' });
    navigate('home', { replace: true });
  };

  return (
    <>
      <div className="screen flex flex-col" style={{ paddingBottom: 22 }}>
        {/* progress */}
        <div className="flex items-center gap-3 pt-1">
          <Logo size={30} />
          <div className="flex-1 flex gap-1.5">
            {steps.map((s, i) => (
              <span
                key={s.key}
                className="h-1.5 flex-1 rounded-full transition-all"
                style={{ background: i <= step ? 'var(--accent)' : 'var(--surface-3)' }}
              />
            ))}
          </div>
          <span className="mono-label shrink-0">STEP {step + 1}/{steps.length}</span>
        </div>

        <div className="flex-1 flex flex-col pt-6" key={step}>
          {step === 0 && (
            <div className="rise flex flex-col h-full">
              <p className="eyebrow">Milte hain</p>
              <h1 className="h1 mt-2">Namaste, main<br />Vani hoon.</h1>
              <p className="sub mt-3 max-w-[34ch]">
                Ek voice-first assistant jo tumhari bhasha bolti hai, tumhara phone chalati hai, aur tumhari baatein yaad rakhti hai.
              </p>

              <div className="flex flex-wrap gap-2 mt-5">
                {CAPABILITIES.map(({ icon: Icon, label }) => (
                  <span key={label} className="chip" style={{ cursor: 'default' }}>
                    <Icon size={14} className="accent" /> {label}
                  </span>
                ))}
              </div>

              <div className="card mt-6">
                <label htmlFor="onb-name" className="eyebrow">Vani tumhe kya bulaye?</label>
                <input
                  id="onb-name"
                  className="input mt-2.5"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tumhara naam (e.g. Aakash)"
                  maxLength={28}
                  autoComplete="off"
                />
                <p className="tiny mt-2">Sirf is phone par rehta hai. Kabhi bahar nahi jaata.</p>
              </div>

              <div className="mt-auto pt-6">
                <button type="button" className="btn btn-primary btn-block" onClick={next}>
                  Shuru karo <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="rise">
              <p className="eyebrow">Dimaag</p>
              <h1 className="h1 mt-2">Ek chhoti si chaabi,<br />poori samajh.</h1>
              <p className="sub mt-3">
                Vani apna AI dimaag tumhare apne provider se leti hai. Key sirf is phone par rehti hai — hardcode kahin nahi hoti.
              </p>

              <div className="grid gap-2.5 mt-5">
                {PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickProvider(p.id)}
                    className="card card-tight flex items-center gap-3 text-left"
                    style={{
                      borderColor: provider === p.id ? 'var(--accent)' : 'var(--border)',
                      background: provider === p.id ? 'var(--accent-soft)' : undefined,
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      className="w-9 h-9 rounded-xl grid place-items-center shrink-0"
                      style={{ background: 'var(--surface-2)', color: provider === p.id ? 'var(--accent)' : 'var(--muted)' }}
                    >
                      {p.id === 'gemini' ? <BrainCircuit size={18} /> : p.id === 'groq' ? <KeyRound size={18} /> : <Layers size={18} />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[0.94rem] font-semibold">{p.name}</span>
                      <span className="block text-[0.76rem] muted truncate">{p.blurb}</span>
                    </span>
                    <span
                      className="w-5 h-5 rounded-full grid place-items-center shrink-0"
                      style={{ border: `1.5px solid ${provider === p.id ? 'var(--accent)' : 'var(--border-strong)'}` }}
                    >
                      {provider === p.id && <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--accent)' }} />}
                    </span>
                  </button>
                ))}
              </div>

              <div className="card mt-4">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="onb-key" className="eyebrow">{providerMeta.name} key</label>
                  {savedKey ? <span className="pill pill-ok">Saved</span> : <span className="pill">Not saved</span>}
                </div>
                <div className="relative mt-2.5">
                  <input
                    id="onb-key"
                    className="input pr-12 font-mono text-[0.82rem]"
                    type={showKey ? 'text' : 'password'}
                    value={key}
                    onChange={(e) => { setKey(e.target.value); setTested(false); setTestError(''); }}
                    placeholder={providerMeta.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="tiny mt-2">{providerMeta.keyHint}</p>
                {testError && <p className="text-[0.8rem] danger mt-2">{testError}</p>}
                {tested && (
                  <p className="text-[0.8rem] ok mt-2 flex items-center gap-1.5">
                    <Check size={15} /> Key save ho gayi. Dimaag taiyaar hai.
                  </p>
                )}
                <div className="flex gap-2 mt-3">
                  <button type="button" className="btn btn-sm" onClick={pasteFromClipboard} disabled={testing || saving}>Paste</button>
                  <button type="button" className="btn btn-sm btn-primary flex-1" onClick={() => { void testAndSave(); }} disabled={testing || saving || !key.trim()}>
                    {testing ? 'Provider se check ho raha hai…' : tested ? 'Tested & saved' : 'Test & save'}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm w-full mt-2"
                  onClick={() => { void saveWithoutTest(); }}
                  disabled={testing || saving || !key.trim() || tested}
                >
                  {saving ? 'Save ho rahi hai…' : tested ? 'Key saved hai' : 'Bina test ke save karo'}
                </button>
                <p className="tiny mt-2.5">
                  Test me Vani provider ko ek chhota sa "OK" reply maangti hai. Key kahan se milegi? {providerMeta.name} ke console se — free tier me bhi milti hai. Baad me Settings → Brain se badal sakte ho.
                </p>
              </div>

              <div className="flex gap-2 mt-5">
                <button type="button" className="btn btn-ghost" onClick={prev}>Peeche</button>
                <button type="button" className="btn btn-primary flex-1" onClick={next}>
                  {tested || savedKey ? 'Aage badho' : 'Abhi skip karo'} <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rise">
              <p className="eyebrow">Permissions</p>
              <h1 className="h1 mt-2">Sunne do, phir<br />main sambhal lungi.</h1>
              <p className="sub mt-3">Sirf wahi maang rahi hoon jo kaam ke liye chahiye. Mic ke bina baat shuru nahi ho sakti.</p>

              <div className="list mt-5">
                {PERMS.map((p) => {
                  const Icon = p.icon;
                  const on = Boolean(data.permissions[p.id]);
                  return (
                    <div className="list-row" key={p.id} style={{ cursor: 'default' }}>
                      <span className="row-icon"><Icon size={17} /></span>
                      <span className="row-body">
                        <span className="row-title" style={{ display: 'block' }}>
                          {p.title} {p.required && <span className="accent">*</span>}
                        </span>
                        <span className="row-sub" style={{ display: 'block', whiteSpace: 'normal' }}>{p.why}</span>
                      </span>
                      {on ? (
                        <button type="button" className="pill pill-ok" onClick={() => setPermission(p.id, false)} style={{ cursor: 'pointer' }}>
                          <Check size={13} /> Allowed
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={p.id === 'mic' && micBusy}
                          onClick={() => {
                            if (p.id === 'mic') void allowMic();
                            else setPermission(p.id, true);
                          }}
                        >
                          {p.id === 'mic' ? (micBusy ? 'Permission…' : 'Allow mic') : 'Allow'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {micError && <p className="tiny mt-3" role="alert" style={{ color: 'var(--danger)' }}>{micError}</p>}
              {!micGranted && !micError && <p className="tiny mt-3 accent">Microphone allow karna zaroori hai — tabhi main tumhe sun paungi.</p>}
              <p className="tiny mt-2">
                “Allow mic” dabane par Android ka asli permission dialog aata hai. Baaki switches abhi app ke andar yaad rehte hain — unke system dialogs agle phase me aayenge.
              </p>

              <div className="flex gap-2 mt-5">
                <button type="button" className="btn btn-ghost" onClick={prev}>Peeche</button>
                <button type="button" className="btn btn-primary flex-1" onClick={next} disabled={!micGranted}>
                  {micGranted ? 'Aage badho' : 'Pehle mic do'} <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="rise">
              <p className="eyebrow">Reliability</p>
              <h1 className="h1 mt-2">Taaki phone Vani<br />ko na sulaye.</h1>
              <p className="sub mt-3">
                Android background me apps ko band kar deta hai. Ye char switches ON kar doge to Vani har waqt taiyaar rahegi.
              </p>

              <div className="list mt-5">
                {RELIABILITY.map((item) => {
                  const Icon = item.icon;
                  const on = Boolean(data.flags[`perm.${item.id}`]);
                  return (
                    <div className="list-row" key={item.id} style={{ cursor: 'default' }}>
                      <span className="row-icon"><Icon size={17} /></span>
                      <button type="button" className="row-body text-left" style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit', cursor: 'pointer' }} onClick={() => setGuide(item)}>
                        <span className="row-title" style={{ display: 'block' }}>{item.title}</span>
                        <span className="row-sub" style={{ display: 'block', whiteSpace: 'normal' }}>{item.sub}</span>
                      </button>
                      <Toggle on={on} onChange={(v) => setFlag(`perm.${item.id}`, v)} label={item.title} />
                    </div>
                  );
                })}
              </div>
              <p className="tiny mt-3">Abhi ye switches app ke andar yaad rehte hain — asli system settings ke deep-links agle phase me aayenge.</p>

              <div className="flex gap-2 mt-5">
                <button type="button" className="btn btn-ghost" onClick={prev}>Peeche</button>
                <button type="button" className="btn btn-primary flex-1" onClick={next}>
                  Aage badho <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="rise flex flex-col h-full">
              <p className="eyebrow">Taiyaar</p>
              <h1 className="h1 mt-2">Sab set hai,<br />{name.trim() || 'Dost'}.</h1>
              <p className="sub mt-3">Ek nazar daal lo — phir Vani se baat shuru karte hain.</p>

              <div className="card mt-5">
                <SummaryRow label="Naam" value={name.trim() || 'Dost'} ok />
                <SummaryRow label="Dimaag" value={savedKey ? `${providerMeta.name} · key saved` : `${providerMeta.name} · key baad me`} ok={Boolean(savedKey)} />
                <SummaryRow label="Permissions" value={`${grantedCount} allowed`} ok={micGranted} />
                <SummaryRow
                  label="Reliability"
                  value={`${RELIABILITY.filter((r) => data.flags[`perm.${r.id}`]).length} of ${RELIABILITY.length} ON`}
                  ok={RELIABILITY.some((r) => data.flags[`perm.${r.id}`])}
                />
                <SummaryRow label="Theme" value="Midnight · Nebula Core" ok />
              </div>

              <p className="tiny mt-4">
                Aage Settings me 10 themes, 8 orb styles, sub-agents aur bahut kuch hai. Sab kuch is phone par local rehta hai.
              </p>

              <div className="mt-auto pt-6 flex gap-2">
                <button type="button" className="btn btn-ghost" onClick={prev}>Peeche</button>
                <button type="button" className="btn btn-primary flex-1" onClick={finish}>
                  Vani kholo <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Sheet open={Boolean(guide)} onClose={() => setGuide(null)} title={guide?.title}>
        {guide && (
          <>
            <p className="sub mb-4">{guide.sub}. Ye steps follow karo:</p>
            <ol className="grid gap-2.5">
              {guide.steps.map((s, i) => (
                <li key={s} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg grid place-items-center shrink-0 font-mono text-[0.72rem]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{i + 1}</span>
                  <span className="text-[0.9rem] leading-snug pt-0.5">{s}</span>
                </li>
              ))}
            </ol>
            <button type="button" className="btn btn-primary btn-block mt-5" onClick={() => {
              if (guide) setFlag(`perm.${guide.id}`, true);
              setGuide(null);
            }}>
              <ShieldCheck size={17} /> Demo me ON kar do
            </button>
            <p className="tiny mt-3">Agle phase me ye button seedha phone ki settings kholenge. Tab tak toggle se yaad rakh sakte ho.</p>
          </>
        )}
      </Sheet>
    </>
  );
}

function SummaryRow({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <span className="w-6 h-6 rounded-full grid place-items-center shrink-0" style={{ background: ok ? 'color-mix(in srgb, var(--ok) 16%, transparent)' : 'var(--surface-2)', color: ok ? 'var(--ok)' : 'var(--faint)' }}>
        {ok ? <Check size={14} /> : <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--faint)' }} />}
      </span>
      <span className="flex-1 text-[0.86rem] muted">{label}</span>
      <span className="text-[0.86rem] font-medium text-right">{value}</span>
    </div>
  );
}

export function IconWrap({ children }: { children: ReactNode }) {
  return <span className="row-icon">{children}</span>;
}
