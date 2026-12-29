import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Bell, BookOpen, Check, CloudSun, GraduationCap, Menu, Music, Paperclip, Send, Sparkles, TriangleAlert,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Orb } from '../ui/Orb';
import { Waveform } from '../ui/Waveform';
import { AppDrawer } from '../ui/AppDrawer';
import { consumePendingMicToggle, emitMicListening } from '../ui/BottomNav';
import { Sheet } from '../ui/kit';
import { ORB_STATE_LABEL, ORB_STYLES, type OrbState } from '../lib/orbs';
import { MOODS, getMood, type MoodId } from '../lib/moods';
import { THEMES } from '../lib/themes';
import { makeId } from '../store/state';
import {
  idleTimeoutMs,
  playWakeBeep,
  resolveVoiceLang,
  stopSpeaking,
  useDictation,
  useTts,
  useWakeWord,
  type WakeController,
} from '../lib/voice';

const QUICK_PILLS = [
  { label: 'Gaane', icon: Music, action: 'chat:Ek badhiya mood playlist suggest karo' },
  { label: 'Padhai', icon: GraduationCap, action: 'route:tools/study' },
  { label: 'Journal', icon: BookOpen, action: 'route:tools/files' },
];

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

export function HomeScreen() {
  const { data, navigate, setSetting, dispatch } = useApp();
  const { settings, flags, values } = data;
  const [orbSheet, setOrbSheet] = useState(false);
  const [moodSheet, setMoodSheet] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dancing, setDancing] = useState(false);
  const [draft, setDraft] = useState('');
  const [commandMode, setCommandMode] = useState(false);
  const mood = getMood(settings.mood);
  const nowDate = useMemo(() => new Date(), []);
  const hour = nowDate.getHours();
  const displayName = settings.userName || 'Dost';

  const voiceLang = resolveVoiceLang(values['voice.lang']);
  const preferOffline = Boolean(flags['voice.preferOfflineStt']);
  const showTranscript = flags['voice.showTranscript'] !== false;
  const tts = useTts();
  const wakeRef = useRef<WakeController | null>(null);

  const pushToChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (/dance karo|nachho|naacho/i.test(trimmed)) {
      setDancing(true);
      window.setTimeout(() => setDancing(false), 5500);
    }
    let convId = data.activeConversationId;
    const now = Date.now();
    if (!convId || !data.conversations.some((c) => c.id === convId)) {
      convId = makeId('conv', now);
      dispatch({ type: 'NEW_CONVERSATION', id: convId, now });
    }
    dispatch({ type: 'ADD_MESSAGE', conversationId: convId, message: { id: makeId('msg', now), role: 'user', text: trimmed, ts: now } });
    setDraft('');
    navigate('chat');
  };

  const dictation = useDictation({
    lang: voiceLang,
    preferOffline,
    idleTimeoutMs: idleTimeoutMs(values['beh.voiceIdle']),
    onFinal: (text) => {
      setCommandMode(false);
      pushToChat(text);
    },
    onEnd: (reason) => {
      if (reason === 'error' || reason === 'empty' || reason === 'cancelled') {
        setCommandMode(false);
        wakeRef.current?.resume();
      }
    },
  });

  const wake = useWakeWord({
    enabled: settings.wakeEnabled,
    phrase: settings.wakeWord,
    lang: voiceLang,
    preferOffline,
    onWake: (command) => {
      if (tts.speaking) {
        if (!settings.bargeIn) {
          wakeRef.current?.resume();
          return;
        }
        stopSpeaking();
      }
      if (flags['voice.wakeBeep'] !== false) playWakeBeep();
      const rest = command.trim();
      if (rest) {
        pushToChat(rest);
        return;
      }
      setCommandMode(true);
      void dictation.start();
    },
  });
  wakeRef.current = wake;

  // Listen for the center circular mic FAB on BottomNav (including handoff from another tab).
  const toggleRef = useRef<() => void>(() => {});
  useEffect(() => {
    const handler = () => toggleRef.current();
    window.addEventListener('vani:toggle-mic', handler);
    if (consumePendingMicToggle()) toggleRef.current();
    return () => window.removeEventListener('vani:toggle-mic', handler);
  }, []);

  // Sync live dictation state back to BottomNav's center mic FAB.
  useEffect(() => {
    emitMicListening(dictation.listening);
  }, [dictation.listening]);

  // Leaving Home (navigate to Chat/Play/Settings) frees the microphone and stops playback.
  useEffect(() => {
    return () => {
      emitMicListening(false);
      setCommandMode(false);
      stopSpeaking();
    };
  }, []);

  const toggleDictation = () => {
    if (dictation.listening) {
      dictation.stop();
      return;
    }
    if (dictation.state === 'error') dictation.clearError();
    if (tts.speaking) {
      if (!settings.bargeIn) return;
      stopSpeaking();
    }
    setCommandMode(false);
    wake.pause();
    void dictation.start().then((started) => {
      if (!started && wakeRef.current?.status === 'paused') wakeRef.current.resume();
    });
  };
  toggleRef.current = toggleDictation;

  const orbState: OrbState = dictation.listening
    ? 'listening'
    : tts.speaking
      ? 'speaking'
      : dictation.state === 'error'
        ? 'error'
        : 'idle';

  const orbHint =
    orbState === 'listening'
      ? dictation.state === 'stopping'
        ? 'Ruk rahi hoon…'
        : 'Bol rahe ho… sun rahi hoon'
      : orbState === 'speaking'
        ? 'Bol rahi hoon…'
        : orbState === 'error'
          ? 'Awaaz samajh nahi aayi'
          : 'Orb pe tap karo ya neeche likho';

  const wakeLabel = !settings.wakeEnabled
    ? 'Wake off'
    : wake.status === 'listening' || wake.status === 'starting'
      ? `“${settings.wakeWord}” sun rahi hoon`
      : wake.status === 'paused'
        ? 'Wake paused'
        : wake.status === 'blocked'
          ? 'Wake: mic permission chahiye'
          : wake.status === 'unsupported'
            ? 'Wake yahan available nahi'
            : 'Wake on ho raha hai…';
  const wakeTone =
    settings.wakeEnabled && (wake.status === 'listening' || wake.status === 'starting') ? 'accent' : 'muted';

  const wakeDot =
    settings.wakeEnabled && (wake.status === 'listening' || wake.status === 'starting');

  const speakNotice = dictation.error ?? tts.error ?? '';

  return (
    <div className="screen screen-with-nav flex flex-col">
      {/* Top bar matching reference UI */}
      <header className="flex items-center gap-3">
        <button type="button" className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label="Menu">
          <Menu size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-[1.22rem] tracking-tight">Vani</span>
          </div>
          <button
            type="button"
            onClick={() => setSetting('wakeEnabled', !settings.wakeEnabled)}
            aria-label={settings.wakeEnabled ? 'Wake word band karo' : 'Wake word on karo'}
            aria-pressed={settings.wakeEnabled}
            className="tiny truncate flex items-center gap-1.5"
            style={{ color: wakeTone === 'accent' ? 'var(--accent)' : undefined, background: 'none', border: 0, padding: 0, cursor: 'pointer', maxWidth: '100%' }}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${wakeDot ? 'pulse' : ''}`}
              style={{ background: wakeDot ? 'var(--accent)' : 'var(--faint)' }}
            />
            <span className="truncate">{wakeLabel}</span>
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={() => navigate('notifications')} aria-label="Notifications">
          <Bell size={19} />
        </button>
      </header>

      {/* Free BYOK status banner (no lockwall) */}
      <button
        type="button"
        className="card card-tight mt-3 flex items-center justify-between gap-2 w-full text-left"
        style={{ borderRadius: 18, padding: '10px 14px', cursor: 'pointer' }}
        onClick={() => navigate('settings/brain')}
      >
        <div className="min-w-0">
          <div className="text-[0.78rem] font-bold truncate">BYOK mode · {settings.provider.toUpperCase()}</div>
          <div className="tiny truncate">22 skills · 8 plugins · ONNX + LiteRT ready</div>
        </div>
        <span className="text-[0.76rem] font-bold accent shrink-0">Setup →</span>
      </button>

      {settings.wakeEnabled && wake.error && (
        <div className="mt-2 flex items-start gap-2" role="alert">
          <TriangleAlert size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
          <p className="tiny" style={{ color: 'var(--text)' }}>
            {wake.error}
            {wake.status === 'blocked' && (
              <button
                type="button"
                className="btn btn-ghost btn-sm ml-1"
                style={{ height: 24, padding: '0 6px' }}
                onClick={() => wake.retry()}
              >
                Dobara try karo
              </button>
            )}
          </p>
        </div>
      )}

      {/* Greeting + Mood pill */}
      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="h1" style={{ fontSize: '1.55rem', fontWeight: 800 }}>
            {greeting(hour)},<br />{displayName}
          </h1>
          <button
            type="button"
            onClick={toggleDictation}
            className="tiny mt-1 text-left"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: dictation.listening ? 'var(--accent)' : 'var(--muted)' }}
          >
            {dictation.listening ? 'Sun rahi hoon… bol do' : 'Mic mute hai — unmute ke liye tap karo'}
          </button>
        </div>
        <button
          type="button"
          className="card card-tight shrink-0 text-center"
          onClick={() => setMoodSheet(true)}
          style={{ cursor: 'pointer', padding: '8px 12px', borderRadius: 16 }}
        >
          <div className="text-[0.75rem] font-bold accent flex items-center gap-1">
            <Sparkles size={12} /> {mood.emojiFree}
          </div>
          <div className="tiny font-semibold">{mood.name}</div>
        </button>
      </div>

      {/* Centerpiece Vani Orb stage */}
      <div className="relative flex-1 flex flex-col items-center justify-center min-h-[245px]">
        <button
          type="button"
          onClick={toggleDictation}
          className={`relative rounded-full outline-none active:scale-[0.97] transition-transform ${dancing ? 'orb-dance' : ''}`}
          aria-label={`Vani orb, ${orbState}. Tap to ${dictation.listening ? 'stop listening' : 'start listening'}`}
        >
          <Orb state={orbState} styleId={settings.orbStyle} size={230} />
        </button>
        <div className="text-center -mt-2 relative z-10 pointer-events-none px-4 max-w-[320px]">
          <div className="font-bold text-[0.9rem]">
            {orbState === 'idle' ? `Ready, ${displayName}` : ORB_STATE_LABEL[orbState]}
          </div>
          <div className="tiny">{orbHint}</div>
          {dictation.listening && showTranscript && dictation.partial && (
            <div className="mt-1 text-[0.86rem] leading-snug" style={{ color: 'var(--text)' }} aria-live="polite" data-testid="home-partial">
              “{dictation.partial}”
            </div>
          )}
        </div>
        <div className="w-[200px] mt-1.5 h-8">
          <Waveform active={dictation.listening || tts.speaking} level={dictation.listening ? dictation.rms : null} height={32} />
        </div>
        {speakNotice && !dictation.listening && (
          <p className="tiny text-center mt-1" role="alert" style={{ color: dictation.error ? 'var(--danger)' : 'var(--muted)' }}>
            {commandMode ? 'Wake word ke baad kuch sunai nahi diya — dobara bolo.' : speakNotice}
          </p>
        )}
      </div>

      {/* 3 Quick pills: Gaane, Padhai, Journal */}
      <div className="grid grid-cols-3 gap-2">
        {QUICK_PILLS.map((q) => {
          const Icon = q.icon;
          return (
            <button
              key={q.label}
              type="button"
              className="chip justify-center"
              onClick={() => {
                if (q.action.startsWith('route:')) navigate(q.action.slice(6));
                else pushToChat(q.action.slice(5));
              }}
            >
              <Icon size={14} className="accent" /> {q.label}
            </button>
          );
        })}
      </div>

      {/* 3 Mini info cards: Mausam, Aaj, Mood */}
      <div className="grid grid-cols-3 gap-2.5 mt-2.5">
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '10px 11px' }}
          onClick={() => pushToChat('Aaj ka mausam batao')}
        >
          <div className="tiny flex items-center gap-1"><CloudSun size={12} className="accent" /> Mausam</div>
          <div className="font-bold text-[0.9rem] mt-0.5">Live</div>
          <div className="tiny">Tap karo</div>
        </button>
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '10px 11px' }}
          onClick={() => navigate('settings/skills')}
        >
          <div className="tiny">Aaj</div>
          <div className="font-extrabold text-[1rem] mt-0.5">{nowDate.getDate()}</div>
          <div className="tiny">{nowDate.toLocaleDateString('en-IN', { weekday: 'short', month: 'short' })}</div>
        </button>
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '10px 11px' }}
          onClick={() => navigate('settings/persona')}
        >
          <div className="tiny">Mood</div>
          <div className="font-bold text-[0.9rem] mt-0.5 truncate">{mood.name}</div>
          <div className="tiny">Persona →</div>
        </button>
      </div>

      {/* Docked neumorphic input bar matching reference UI */}
      <form
        className="mt-2.5 flex items-center gap-2"
        onSubmit={(e) => { e.preventDefault(); pushToChat(draft); }}
      >
        <div className="relative flex-1 flex items-center">
          <button
            type="button"
            className="absolute left-2.5 grid place-items-center"
            style={{ width: 32, height: 32, border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}
            onClick={() => navigate('scan')}
            aria-label="Scan or attach image"
          >
            <Paperclip size={17} />
          </button>
          <input
            className="input"
            style={{ height: 46, borderRadius: 999, paddingLeft: 42, paddingRight: 48 }}
            placeholder={dictation.listening ? 'Sun rahi hoon… bol do' : 'Vani se kuch bhi poochho…'}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Message Vani"
            enterKeyHint="send"
          />
          <button
            type="submit"
            className="absolute right-1.5 grid place-items-center rounded-full"
            style={{
              width: 34, height: 34, border: 0, cursor: 'pointer',
              background: draft.trim() ? 'linear-gradient(135deg, var(--accent), var(--accent-2))' : 'var(--surface-3)',
              color: draft.trim() ? '#fff' : 'var(--faint)',
            }}
            aria-label="Send"
            disabled={!draft.trim()}
          >
            {draft.trim() ? <Send size={15} /> : <ArrowUp size={16} />}
          </button>
        </div>
      </form>

      <AppDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <OrbSheet open={orbSheet} onClose={() => setOrbSheet(false)} />
      <Sheet open={moodSheet} onClose={() => setMoodSheet(false)} title="Aaj ka mood">
        <p className="sub mb-3">Mood se Vani ke replies ka tone badalta hai (system prompt me jaata hai).</p>
        <div className="grid grid-cols-2 gap-2.5">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="card card-tight text-left"
              onClick={() => { setSetting('mood', m.id as MoodId); setMoodSheet(false); }}
              style={{ borderColor: settings.mood === m.id ? 'var(--accent)' : undefined, cursor: 'pointer' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[0.9rem]">{m.name}</span>
                {settings.mood === m.id && <Check size={16} className="accent" />}
              </div>
              <p className="tiny mt-1">{m.hint}</p>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

export function OrbSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, setSetting } = useApp();
  return (
    <Sheet open={open} onClose={onClose} title="Orb style">
      <p className="sub mb-3">8 styles — koi bhi chuno, turant badal jayega.</p>
      <div className="grid grid-cols-2 gap-2.5">
        {ORB_STYLES.map((s) => {
          const selected = data.settings.orbStyle === s.id;
          return (
            <button
              key={s.id}
              type="button"
              className="card-tight card text-center"
              onClick={() => setSetting('orbStyle', s.id)}
              style={{
                cursor: 'pointer',
                borderColor: selected ? 'var(--accent)' : 'var(--border)',
                background: selected ? 'var(--accent-soft)' : undefined,
              }}
            >
              <div className="mx-auto" style={{ width: 112, height: 112 }}>
                <Orb styleId={s.id} state="idle" size={112} intensity={1.1} ariaLabel={`${s.name} preview`} />
              </div>
              <div className="font-semibold text-[0.86rem] mt-1">{s.name}</div>
              <div className="tiny mt-0.5 leading-snug">{s.tagline}</div>
            </button>
          );
        })}
      </div>
      <div className="mt-4">
        <p className="eyebrow mb-2">Theme</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSetting('theme', t.id)}
              className="shrink-0 rounded-full flex items-center gap-1.5 pr-3 pl-1.5 py-1"
              style={{
                border: `1.5px solid ${data.settings.theme === t.id ? 'var(--accent)' : 'var(--border)'}`,
                background: 'var(--surface-2)', color: 'var(--text)', fontSize: '0.76rem', cursor: 'pointer',
              }}
            >
              <span className="flex -space-x-1.5">
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: t.swatch[0], border: '1px solid rgba(255,255,255,0.25)' }} />
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: t.swatch[1], border: '1px solid rgba(255,255,255,0.25)' }} />
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: t.swatch[2], border: '1px solid rgba(255,255,255,0.25)' }} />
              </span>
              {t.name}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
