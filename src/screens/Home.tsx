import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Check, Clock3, MessageCircle, Mic, MicOff, Palette, Send, Settings2, Sparkles, Square, Volume2,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Orb } from '../ui/Orb';
import { Waveform } from '../ui/Waveform';
import { Logo, Section, Sheet } from '../ui/kit';
import { ORB_STATE_LABEL, ORB_STYLES, type OrbState } from '../lib/orbs';
import { MOODS, getMood, type MoodId } from '../lib/moods';
import { THEMES } from '../lib/themes';
import { dummyReply, makeId } from '../store/state';

const QUICK_PROMPTS = [
  { label: 'Aaj ka plan banao', icon: Clock3 },
  { label: 'Ek chhoti si kahani sunao', icon: Sparkles },
  { label: 'Mera favourite gaana bajao', icon: Volume2 },
  { label: 'Focus timer lagao', icon: Clock3 },
];

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

export function HomeScreen() {
  const { data, navigate, setSetting, setFlag, dispatch } = useApp();
  const { settings } = data;
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [orbSheet, setOrbSheet] = useState(false);
  const [moodSheet, setMoodSheet] = useState(false);
  const [draft, setDraft] = useState('');
  const timers = useRef<number[]>([]);
  const mood = getMood(settings.mood);
  const hour = useMemo(() => new Date().getHours(), []);
  const displayName = settings.userName || 'Dost';

  const activeConv = data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0];
  const recent = activeConv?.messages.slice(-2) ?? [];

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  useEffect(() => clearTimers, []);

  const tapOrb = () => {
    clearTimers();
    if (orbState === 'listening') {
      setOrbState('thinking');
      timers.current.push(window.setTimeout(() => setOrbState('speaking'), 900));
      timers.current.push(window.setTimeout(() => setOrbState('idle'), 2800));
    } else if (orbState === 'idle') {
      setOrbState('listening');
    } else if (orbState === 'error') {
      setOrbState('idle');
    } else {
      setOrbState('idle');
    }
  };

  const pushToChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    let convId = data.activeConversationId;
    const now = Date.now();
    if (!convId || !data.conversations.some((c) => c.id === convId)) {
      convId = makeId('conv', now);
      dispatch({ type: 'NEW_CONVERSATION', id: convId, now });
    }
    dispatch({ type: 'ADD_MESSAGE', conversationId: convId, message: { id: makeId('msg', now), role: 'user', text: trimmed, ts: now } });
    setDraft('');
    setOrbState('idle');
    navigate('chat');
  };

  return (
    <div className="screen screen-with-nav flex flex-col">
      {/* header */}
      <header className="flex items-center gap-3">
        <Logo size={36} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[1.08rem] tracking-tight">Vani</span>
            <span className="pill pill-ok" style={{ padding: '2px 8px', fontSize: '0.64rem' }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--ok)' }} /> ONLINE
            </span>
          </div>
          <div className="tiny truncate">{settings.wakeEnabled ? `“${settings.wakeWord}” bolne par jaag jayegi` : 'Wake word off hai'}</div>
        </div>
        <button type="button" className="icon-btn" onClick={() => setMoodSheet(true)} aria-label="Mood" title="Mood">
          <Sparkles size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={() => navigate('settings')} aria-label="Settings">
          <Settings2 size={18} />
        </button>
      </header>

      {/* greeting */}
      <div className="mt-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="h1">{greeting(hour)},<br />{displayName}.</h1>
          <p className="sub mt-1.5">Kya karna hai aaj?</p>
        </div>
        <button type="button" className="pill pill-accent shrink-0" onClick={() => setMoodSheet(true)} style={{ cursor: 'pointer' }}>
          Mood · {mood.name}
        </button>
      </div>

      {/* orb stage */}
      <div className="relative flex-1 flex flex-col items-center justify-center min-h-[290px] mt-2">
        <button
          type="button"
          onClick={tapOrb}
          className="relative rounded-full outline-none active:scale-[0.98] transition-transform"
          aria-label={`Vani orb, ${orbState}. Tap to ${orbState === 'idle' ? 'start listening' : 'stop'}`}
        >
          <Orb state={orbState} styleId={settings.orbStyle} size={280} />
        </button>
        <div className="text-center -mt-2 relative z-10 pointer-events-none">
          <div className="font-semibold text-[0.95rem] tracking-tight">
            {orbState === 'idle' ? `Ready, ${displayName}` : ORB_STATE_LABEL[orbState]}
          </div>
          <div className="tiny mt-0.5">
            {orbState === 'idle' ? 'Orb pe tap karo ya neeche likho' : orbState === 'listening' ? 'Bol rahe ho… sun rahi hoon' : orbState === 'thinking' ? 'Soch rahi hai…' : 'Demo state — Phase 3 me asli awaaz'}
          </div>
        </div>
        <div className="w-[220px] mt-3 h-9">
          <Waveform active={orbState === 'listening' || orbState === 'speaking'} height={36} />
        </div>
      </div>

      {/* quick actions */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
        <button type="button" className="chip" onClick={() => setOrbSheet(true)}>
          <Palette size={14} className="accent" /> {ORB_STYLES.find((o) => o.id === settings.orbStyle)?.name}
        </button>
        {QUICK_PROMPTS.map((q) => {
          const Icon = q.icon;
          return (
            <button key={q.label} type="button" className="chip" onClick={() => pushToChat(q.label)}>
              <Icon size={14} className="accent" /> {q.label}
            </button>
          );
        })}
      </div>

      {/* transcript peek */}
      {recent.length > 0 && (
        <button
          type="button"
          className="card card-tight mt-3 text-left w-full"
          onClick={() => navigate('chat')}
          style={{ cursor: 'pointer' }}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="eyebrow flex items-center gap-1.5"><MessageCircle size={12} /> Pichli baat</span>
            <span className="tiny">kholo →</span>
          </div>
          {recent.map((m) => (
            <div key={m.id} className="flex items-start gap-2 py-0.5">
              <span className="mono-label shrink-0 mt-0.5" style={{ width: 40 }}>{m.role === 'vani' ? 'VANI' : 'YOU'}</span>
              <span className="text-[0.82rem] leading-snug line-clamp-2" style={{ color: m.role === 'vani' ? 'var(--text)' : 'var(--muted)' }}>
                {m.text}
              </span>
            </div>
          ))}
        </button>
      )}

      {/* input dock */}
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => { e.preventDefault(); pushToChat(draft); }}
      >
        <button
          type="button"
          className="icon-btn"
          style={{
            width: 48, height: 48, borderRadius: 16,
            background: orbState === 'listening' ? 'var(--accent)' : undefined,
            color: orbState === 'listening' ? 'var(--accent-ink)' : undefined,
            borderColor: orbState === 'listening' ? 'transparent' : undefined,
          }}
          onClick={tapOrb}
          aria-label={orbState === 'listening' ? 'Stop listening' : 'Start talking'}
        >
          {orbState === 'listening' ? <Square size={17} /> : <Mic size={18} />}
        </button>
        <div className="relative flex-1">
          <input
            className="input pr-12"
            style={{ height: 48, borderRadius: 16 }}
            placeholder="Kuch bhi poochho…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Message Vani"
            enterKeyHint="send"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 grid place-items-center rounded-xl"
            style={{
              width: 36, height: 36, border: 0, cursor: 'pointer',
              background: draft.trim() ? 'var(--accent)' : 'var(--surface-3)',
              color: draft.trim() ? 'var(--accent-ink)' : 'var(--faint)',
            }}
            aria-label="Send"
            disabled={!draft.trim()}
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </form>

      <OrbSheet open={orbSheet} onClose={() => setOrbSheet(false)} />
      <Sheet open={moodSheet} onClose={() => setMoodSheet(false)} title="Aaj ka mood">
        <p className="sub mb-3">Mood se Vani ke replies ka rang badalta hai. Demo me sirf label badlega.</p>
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

      {/* unused imports guard (kept for future voice controls) */}
      <span className="hidden"><MicOff size={1} /><Send size={1} /></span>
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
