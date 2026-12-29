import { useMemo, useRef, useState } from 'react';
import {
  Bell, Bluetooth, Calendar, Camera, Check, ChevronRight, Copy, Download, FileText, HardDrive, Heart,
  Image as ImageIcon, Info, KeyRound, Link2, Lock, Mail, MapPin, MessageCircle, MessageSquare, Mic, Music,
  Phone, RotateCcw, ShieldCheck, Smartphone, Trash2, TriangleAlert, Unlock, Upload, Users,
} from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { buildBackup, parseBackup } from '../../lib/backup';
import { Logo, Section, Segmented, Sheet, ToggleRow } from '../../ui/kit';
import { SettingsPageShell } from './Page';
import { requestMicAccess } from '../../lib/voice';
import { makeId } from '../../store/state';
import type { DecisionKind } from '../../lib/tools/types';
import {
  GF_AGE_CONFIRMED_KEY,
  GF_MODE_ACTIVE_KEY,
  GF_MODE_PENDING_KEY,
  RELATIONSHIP_ALLOWED_COPY,
  RELATIONSHIP_MINOR_POLICY_COPY,
  RELATIONSHIP_MODES,
  cleanRelationshipMode,
  type RelationshipModeId,
} from '../../lib/relationshipMode';

/* ─────────────────────────── Permissions ─────────────────────────── */

const PERM_LIST: { id: string; icon: typeof Mic; title: string; why: string; required?: boolean }[] = [
  { id: 'mic', icon: Mic, title: 'Microphone', why: 'Awaaz sunne ke liye — sabse zaroori', required: true },
  { id: 'notifications', icon: Bell, title: 'Notifications', why: 'Reminders aur status updates' },
  { id: 'calls', icon: Phone, title: 'Calls', why: 'Call aane par bata sake aur utha sake' },
  { id: 'sms', icon: MessageSquare, title: 'SMS', why: 'Message padh kar draft karne ke liye' },
  { id: 'contacts', icon: Users, title: 'Contacts', why: '“Rahul ko message karo” jaise commands' },
  { id: 'location', icon: MapPin, title: 'Location', why: 'Mausam aur raaste ke jawab' },
  { id: 'camera', icon: Camera, title: 'Camera', why: '“Yeh kya hai?” par dekhna' },
  { id: 'media', icon: ImageIcon, title: 'Photos & media', why: 'Photos aur screenshots samajhna' },
  { id: 'bluetooth', icon: Bluetooth, title: 'Bluetooth', why: 'Earbuds aur car ke saath judna' },
];

export function PermissionsPage() {
  const { data, setPermission, setFlag } = useApp();
  const [micBusy, setMicBusy] = useState(false);
  const [micError, setMicError] = useState('');
  const granted = PERM_LIST.filter((p) => data.permissions[p.id]).length;

  /** Real Android RECORD_AUDIO request; preview/tests without a mic API fall back to a demo allow. */
  const allowMic = async () => {
    if (micBusy) return;
    setMicBusy(true);
    setMicError('');
    const result = await requestMicAccess();
    setMicBusy(false);
    if (result === 'granted' || result === 'unsupported') {
      setPermission('mic', true);
      setMicError('');
      return;
    }
    setPermission('mic', false);
    setMicError(
      result === 'denied'
        ? 'Mic permission deny ho gayi. Android Settings → Apps → Vani → Permissions se microphone allow karo.'
        : 'Mic permission nahi mili — dobara Allow mic dabao.',
    );
  };

  const allowAll = () => {
    PERM_LIST.forEach((p) => {
      if (p.id !== 'mic') setPermission(p.id, true);
    });
    if (!data.permissions.mic) void allowMic();
  };

  return (
    <SettingsPageShell title="Permissions">
      <div className="card">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <ShieldCheck size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[1.02rem] font-bold">{granted} of {PERM_LIST.length} allowed</div>
            <p className="tiny mt-0.5 leading-snug">Sirf wahi permissions maango jo kaam ke liye chahiye. Baad me kabhi bhi band kar sakte ho.</p>
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <button type="button" className="btn btn-sm flex-1" onClick={allowAll}>Sab allow karo</button>
          <button type="button" className="btn btn-sm flex-1" onClick={() => PERM_LIST.forEach((p) => { if (!p.required) setPermission(p.id, false); })}>Extra band karo</button>
        </div>
      </div>

      <Section title="App permissions">
        <div className="list">
          {PERM_LIST.map((p) => {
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
                  <button type="button" className="pill pill-ok" onClick={() => setPermission(p.id, false)} style={{ cursor: 'pointer', border: '1px solid', borderColor: 'color-mix(in srgb, var(--ok) 32%, transparent)' }}>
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
        {micError && <p className="tiny mt-2 px-1" role="alert" style={{ color: 'var(--danger)' }}>{micError}</p>}
      </Section>

      <Section title="System-level access">
        <div className="list">
          <ToggleRow icon={<Lock size={17} />} title="Accessibility service" sub="Screen padhna aur taps karna" on={Boolean(data.flags['perm.accessibility'])} onChange={(v) => setFlag('perm.accessibility', v)} />
          <ToggleRow icon={<Bell size={17} />} title="Notification access" sub="Alerts ka summary padhna" on={Boolean(data.flags['perm.notificationAccess'])} onChange={(v) => setFlag('perm.notificationAccess', v)} />
          <ToggleRow icon={<ShieldCheck size={17} />} title="Display over other apps" sub="Floating orb aur mini bar" on={Boolean(data.flags['perm.overlay'])} onChange={(v) => setFlag('perm.overlay', v)} />
          <ToggleRow icon={<Smartphone size={17} />} title="Unrestricted battery" sub="Background me Vani na soti rahe" on={Boolean(data.flags['perm.batteryUnrestricted'])} onChange={(v) => setFlag('perm.batteryUnrestricted', v)} />
        </div>
      </Section>

      <div className="card mt-4 flex items-start gap-3">
        <Info size={17} className="accent shrink-0 mt-0.5" />
        <p className="sub">
          Microphone ek asli Android permission hai — “Allow mic” dabane par system dialog aata hai. Baaki switches abhi app ke andar yaad rehte hain; unke system dialogs aur settings deep-links agle phase me aayenge.
        </p>
      </div>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Decision log ─────────────────────────── */

type LogKind = DecisionKind;

function logTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function DecisionLogPage() {
  const { data, dispatch } = useApp();
  const [filter, setFilter] = useState<'all' | LogKind>('all');
  const entries = data.decisionLog;

  const filtered = useMemo(() => entries.filter((e) => filter === 'all' || e.kind === filter), [entries, filter]);
  const counts = useMemo(() => ({
    all: entries.length,
    action: entries.filter((e) => e.kind === 'action').length,
    blocked: entries.filter((e) => e.kind === 'blocked').length,
    info: entries.filter((e) => e.kind === 'info').length,
  }), [entries]);

  const clear = () => dispatch({ type: 'CLEAR_DECISIONS' });

  const snapshot = () => {
    dispatch({
      type: 'LOG_DECISION',
      entry: {
        id: makeId('log'),
        ts: Date.now(),
        kind: 'info',
        title: 'Manual snapshot',
        why: `Mood: ${data.settings.mood} · Provider: ${data.settings.provider} · Agents on: ${Object.values(data.agents).filter(Boolean).length} · Study cards: ${data.studyCards.length}`,
      },
    });
  };

  return (
    <SettingsPageShell
      title="Decision log"
      right={
        <button type="button" className="icon-btn" onClick={snapshot} aria-label="Add snapshot">
          <RotateCcw size={16} />
        </button>
      }
    >
      <p className="sub mb-3">
        Vani ne kya kiya aur kyun — har tool call, blocked action aur snapshot ka real trace. Ye entries is phone par hi save hoti hain.
      </p>

      <Segmented<'all' | LogKind>
        options={[
          { id: 'all', label: `All ${counts.all}` },
          { id: 'action', label: `Actions ${counts.action}` },
          { id: 'blocked', label: `Blocked ${counts.blocked}` },
          { id: 'info', label: `Info ${counts.info}` },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {filtered.length === 0 ? (
        <div className="card text-center py-8 mt-4">
          <p className="sub">
            {entries.length === 0
              ? 'Abhi koi entry nahi hai. Chat me Vani se koi tool chalwao — jaise “Delhi ka mausam batao” — phir yahan trace dikhega.'
              : 'Is filter me koi entry nahi hai.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 mt-4">
          {filtered.map((e) => {
            const tone = e.kind === 'action' ? 'ok' : e.kind === 'blocked' ? 'danger' : 'accent';
            const Icon = e.kind === 'action' ? Check : e.kind === 'blocked' ? TriangleAlert : Info;
            return (
              <div key={e.id} className="card card-tight flex items-start gap-3">
                <span
                  className="w-8 h-8 rounded-xl grid place-items-center shrink-0"
                  style={{
                    background: `color-mix(in srgb, var(--${tone}) 14%, transparent)`,
                    color: `var(--${tone})`,
                  }}
                >
                  <Icon size={15} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[0.88rem] font-semibold leading-snug">
                      {e.title}
                      {e.tool && <span className="tiny font-mono ml-1.5" style={{ fontWeight: 400 }}>{e.tool}</span>}
                    </span>
                    <span className="tiny font-mono shrink-0">{logTime(e.ts)}</span>
                  </div>
                  <p className="tiny mt-1 leading-snug">{e.why}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {entries.length > 0 && (
        <button type="button" className="btn btn-ghost btn-sm w-full mt-3" onClick={clear}>
          <Trash2 size={14} /> Log clear karo
        </button>
      )}
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Connectors ─────────────────────────── */

const CONNECTORS: { id: string; name: string; blurb: string; icon: typeof Calendar; scopes: string }[] = [
  { id: 'calendar', name: 'Google Calendar', blurb: 'Events padho, nayi meeting banao aur reminders lo.', icon: Calendar, scopes: 'Calendar read/write' },
  { id: 'gmail', name: 'Gmail', blurb: 'Mails ka summary aur draft reply taiyaar karo.', icon: Mail, scopes: 'Read + drafts' },
  { id: 'whatsapp', name: 'WhatsApp', blurb: 'Unread messages samjho aur reply draft karo.', icon: MessageCircle, scopes: 'Notification access' },
  { id: 'drive', name: 'Google Drive', blurb: 'Docs aur sheets me se jawab dhoondo.', icon: HardDrive, scopes: 'Drive read' },
  { id: 'spotify', name: 'Spotify', blurb: 'Mood ke hisaab se music play karo.', icon: Music, scopes: 'Playback control' },
  { id: 'notion', name: 'Notion', blurb: 'Notes aur task database me save karo.', icon: FileText, scopes: 'Pages read/write' },
];

export function ConnectorsPage() {
  const { data, setFlag } = useApp();
  const connected = CONNECTORS.filter((c) => data.flags[`conn.${c.id}`]).length;

  return (
    <SettingsPageShell title="Connectors">
      <div className="card flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
          <Link2 size={20} />
        </span>
        <div className="min-w-0">
          <div className="font-bold text-[1rem]">{connected} connected · {CONNECTORS.length} available</div>
          <p className="sub mt-1">Connectors se Vani tumhare apps ke andar kaam kar sakti hai. Real OAuth login abhi bhi future phase me hai — yahan sirf preference save hoti hai.</p>
        </div>
      </div>

      <div className="grid gap-2.5 mt-4">
        {CONNECTORS.map((c) => {
          const Icon = c.icon;
          const on = Boolean(data.flags[`conn.${c.id}`]);
          return (
            <div key={c.id} className="card card-tight" style={{ borderColor: on ? 'color-mix(in srgb, var(--accent) 45%, var(--border))' : undefined }}>
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--surface-2)', color: on ? 'var(--accent)' : 'var(--muted)' }}>
                  <Icon size={19} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[0.93rem]">{c.name}</span>
                    {on && <span className="pill pill-ok" style={{ padding: '1px 7px', fontSize: '0.6rem' }}>DEMO ON</span>}
                  </div>
                  <p className="tiny mt-0.5 leading-snug">{c.blurb}</p>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${on ? '' : 'btn-primary'}`}
                  style={{ height: 34 }}
                  onClick={() => setFlag(`conn.${c.id}`, !on)}
                >
                  {on ? 'Off' : 'Connect'}
                </button>
              </div>
              <div className="mt-2 pt-2 flex items-center justify-between" style={{ borderTop: '1px solid var(--border)' }}>
                <span className="tiny font-mono" style={{ fontSize: '0.64rem' }}>{c.scopes}</span>
                <span className="tiny">OAuth — Phase 5</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card mt-4 flex items-start gap-3">
        <Info size={17} className="accent shrink-0 mt-0.5" />
        <p className="sub">Abhi koi bhi connector asli account se juda nahi hai — ye sirf preference save karta hai.</p>
      </div>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Backup & Restore ─────────────────────────── */

export function BackupPage() {
  const { data, dispatch, resetAll, setSecret, secretBackend } = useApp();
  const [includeKeys, setIncludeKeys] = useState(false);
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalMessages = data.conversations.reduce((n, c) => n + c.messages.length, 0);
  const keysSaved = Object.values(data.secrets).filter(Boolean).length;

  const exportJson = () => JSON.stringify(buildBackup(data, includeKeys), null, 2);

  const download = () => {
    try {
      const blob = new Blob([exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `vani-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setMsg({ tone: 'ok', text: 'Backup file download ho gayi.' });
    } catch {
      setMsg({ tone: 'bad', text: 'Download block hua — Copy JSON use karo.' });
    }
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportJson());
      setMsg({ tone: 'ok', text: 'Backup JSON clipboard me copy ho gaya.' });
    } catch {
      setMsg({ tone: 'bad', text: 'Clipboard available nahi hai — download try karo.' });
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setImportText(text);
      setMsg({ tone: 'info', text: `“${file.name}” load ho gayi — ab Import dabao.` });
    };
    reader.onerror = () => setMsg({ tone: 'bad', text: 'File padhi nahi ja saki.' });
    reader.readAsText(file);
  };

  const importData = async () => {
    const result = parseBackup(importText);
    if (!result.ok) {
      setMsg({ tone: 'bad', text: result.error });
      return;
    }
    const importedSecrets = result.data.secrets;
    // HYDRATE must never put keys into app state from the file — they go straight to secure storage.
    dispatch({ type: 'HYDRATE', data: { ...result.data, secrets: data.secrets } });
    let restoredKeys = 0;
    let failedKeys = 0;
    for (const p of ['gemini', 'groq', 'openrouter'] as const) {
      const value = (importedSecrets[p] ?? '').trim();
      if (!value) continue;
      try {
        await setSecret(p, value);
        restoredKeys += 1;
      } catch {
        failedKeys += 1;
      }
    }
    setImportText('');
    if (failedKeys > 0) {
      setMsg({
        tone: 'bad',
        text: `Settings aur chats restore ho gaye, par ${failedKeys} API key secure storage me save nahi hui. Brain me dobara daalo.`,
      });
    } else if (restoredKeys > 0) {
      setMsg({
        tone: 'ok',
        text: `Backup restore ho gaya. Settings, chats aur ${restoredKeys} API key secure storage me wapas aa gaye.`,
      });
    } else {
      setMsg({ tone: 'ok', text: 'Backup restore ho gaya. Settings aur chats wapas aa gaye. Saved API keys waise hi rahi.' });
    }
  };

  return (
    <SettingsPageShell title="Backup & Restore">
      <div className="card">
        <div className="eyebrow">Is device par data</div>
        <div className="grid grid-cols-2 gap-2.5 mt-3">
          <Stat label="Chats" value={String(data.conversations.length)} />
          <Stat label="Messages" value={String(totalMessages)} />
          <Stat label="Yaadein" value={String(data.memories.length)} />
          <Stat label="API keys" value={String(keysSaved)} />
        </div>
      </div>

      <Section title="Export backup">
        <div className="list">
          <ToggleRow
            icon={<KeyRound size={17} />}
            title="API keys bhi include karo"
            sub="Off rakho to backup me keys khali rahengi (safe)"
            on={includeKeys}
            onChange={setIncludeKeys}
          />
        </div>
        <div className="flex gap-2 mt-3">
          <button type="button" className="btn btn-primary flex-1" onClick={download}><Download size={17} /> Download JSON</button>
          <button type="button" className="btn flex-1" onClick={copyJson}><Copy size={16} /> Copy JSON</button>
        </div>
        <p className="tiny mt-2 px-1">
          Backup me chats, yaadein, settings, flags aur {includeKeys ? 'plain-text API keys' : 'khali keys'} shamil hain. Keys normally{' '}
          {secretBackend === 'android-keystore' ? 'Android Keystore me encrypted' : 'alag vault me'} rehti hain aur is backup me by default nahi aati.
          {includeKeys ? ' Include ON hai — file ko password manager jaisi safe jagah rakho.' : ' File ko safe jagah rakho.'}
        </p>
      </Section>

      <Section title="Import / restore">
        <div className="card">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
          />
          <button type="button" className="btn btn-block" onClick={() => fileRef.current?.click()}>
            <Upload size={17} /> Backup file chuno
          </button>
          <div className="flex items-center gap-3 my-3">
            <span className="flex-1 h-px" style={{ background: 'var(--border)' }} />
            <span className="tiny">ya JSON yahan paste karo</span>
            <span className="flex-1 h-px" style={{ background: 'var(--border)' }} />
          </div>
          <textarea
            className="textarea font-mono text-[0.72rem]"
            style={{ minHeight: 110 }}
            value={importText}
            onChange={(e) => { setImportText(e.target.value); setMsg(null); }}
            placeholder='{"app":"vani","data":{...}}'
            spellCheck={false}
            aria-label="Backup JSON"
          />
          <button type="button" className="btn btn-primary btn-block mt-3" onClick={() => { void importData(); }} disabled={!importText.trim()}>
            <Upload size={17} /> Import karo (purana data replace hoga)
          </button>
        </div>
        {msg && (
          <p className={`text-[0.82rem] mt-2.5 px-1 ${msg.tone === 'ok' ? 'ok' : msg.tone === 'bad' ? 'danger' : 'accent'}`}>
            {msg.text}
          </p>
        )}
      </Section>

      <Section title="Danger zone">
        <div className="card flex items-center gap-3" style={{ borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--border))' }}>
          <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: 'color-mix(in srgb, var(--danger) 14%, transparent)', color: 'var(--danger)' }}>
            <TriangleAlert size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-[0.93rem]">Sab kuch reset karo</div>
            <p className="tiny mt-0.5 leading-snug">Chats, yaadein, keys, settings — sab default par. Onboarding phir se shuru hoga.</p>
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmReset(true)}>Reset</button>
        </div>
      </Section>

      <Sheet open={confirmReset} onClose={() => setConfirmReset(false)} title="Poora data reset karna hai?">
        <p className="sub">Sab chats, yaadein, API keys aur settings hamesha ke liye delete ho jayenge. Pehle backup export kar lo.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" className="btn flex-1" onClick={() => setConfirmReset(false)}>Rehne do</button>
          <button type="button" className="btn btn-danger flex-1" onClick={() => { setConfirmReset(false); resetAll(); }}>
            <Trash2 size={16} /> Sab delete karo
          </button>
        </div>
      </Sheet>
    </SettingsPageShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
      <div className="font-mono font-bold text-[1.2rem] leading-none accent">{value}</div>
      <div className="tiny mt-1.5">{label}</div>
    </div>
  );
}

/* ─────────────────────────── About & Licences ─────────────────────────── */

const OTHER_LICENCES: { name: string; licence: string; note: string }[] = [
  { name: 'Lucide', licence: 'ISC', note: 'Line icons' },
  { name: 'Space Grotesk', licence: 'OFL 1.1', note: 'Display typeface' },
  { name: 'JetBrains Mono', licence: 'OFL 1.1', note: 'Monospace typeface' },
];

const DONE_PHASE_3 = [
  'Native STT: Android SpeechRecognizer (VaniSpeech) — live partial transcript + real RMS waveform',
  'Native TTS: Android TextToSpeech (VaniTts) — voice list, rate, pitch, 「Suno」 aur auto-speak',
  'Home orb: tap-to-talk, mic permission dialog, partial text, error states, wake beep',
  'Wake word: foreground “Hey Vani” loop (opt-in), permission handling, pause on background',
  'Chat: composer mic, partial pill, barge-in, continuous listening, native TTS controls',
  'Voice Engine: real voice list, language, mic test, on-device STT preference, engine status',
  'Onboarding & Permissions: asli Android mic permission; browser preview me speechSynthesis fallback',
];

const DONE_PHASE_4 = [
  'AI tool calling: Gemini, Groq aur OpenRouter ke native function calling se real tools chalte hain',
  'Phone tools (VaniTools): battery/network status, media volume, ringer mode, media keys, vibrate, open app, open link',
  'Local reminders: AlarmManager + notification receiver, permission flow, chat se add/list/cancel',
  'Live weather: Open-Meteo (bina API key) current temperature, feels-like, wind, rain chance',
  'Memory aur Study: chat se “yaad rakho” aur naye flashcards seedha save hote hain',
  'Decision log: har tool call, blocked action aur snapshot persisted trace ke saath',
];

export function AboutPage() {
  const { navigate } = useApp();
  return (
    <SettingsPageShell title="About & Licences">
      <div className="card text-center" style={{ background: 'linear-gradient(165deg, var(--accent-soft), transparent 70%)' }}>
        <div className="flex justify-center"><Logo size={68} /></div>
        <div className="h2 mt-3" style={{ letterSpacing: '-0.03em' }}>Vani</div>
        <div className="sub mt-1">Sunti hai. Samajhti hai. Kaam karti hai.</div>
        <div className="flex justify-center flex-wrap gap-2 mt-3">
          <span className="pill pill-accent font-mono">v{__APP_VERSION__}</span>
          <span className="pill font-mono">build {__APP_BUILD__}</span>
          <span className="pill">com.akashtyagi.vani</span>
        </div>
      </div>

      <Section title="Details">
        <div className="list">
          <InfoRow label="Phase" value="Phase 4 · Tools & skills" />
          <InfoRow label="AI providers" value="Gemini · Groq · OpenRouter" />
          <InfoRow label="Voice" value="Native STT + TTS · foreground wake word" />
          <InfoRow label="Tools" value="Function calling · Android bridge · Open-Meteo · reminders" />
          <InfoRow label="Keys" value="BYOK · Android Keystore encrypted" />
          <InfoRow label="Data" value="Local + direct provider calls" />
          <InfoRow label="Platform" value="Android 8.0+ (min SDK 26)" />
        </div>
      </Section>

      <Section title="Phase 4 me kya taiyaar hai">
        <div className="card">
          <ul className="grid gap-2.5">
            {DONE_PHASE_4.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[0.86rem] leading-snug">
                <Check size={15} className="ok shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Aage kya aayega">
        <div className="list">
          <InfoRow label="Phase 5" value="Connectors (OAuth), background wake service, deeper Android permissions" />
          <InfoRow label="Tools scope" value="Phone control, weather, reminders, memory, study cards — calls, SMS aur notifications abhi nahi" />
        </div>
      </Section>

      <Section title="MIT Licences" hint="Alag page par">
        <button type="button" className="list-row w-full text-left" onClick={() => navigate('settings/mit-licences')}>
          <span className="row-icon"><Check size={16} /></span>
          <span className="row-body">
            <span className="row-title" style={{ display: 'block' }}>MIT Licences</span>
            <span className="row-sub" style={{ display: 'block' }}>MIT components, models, mirrors aur full licence text</span>
          </span>
          <ChevronRight size={17} className="muted" />
        </button>
      </Section>

      <Section title="Other open-source licences">
        <div className="list">
          {OTHER_LICENCES.map((l) => (
            <div key={l.name} className="list-row" style={{ cursor: 'default' }}>
              <span className="row-body">
                <span className="row-title" style={{ display: 'block' }}>{l.name}</span>
                <span className="row-sub" style={{ display: 'block' }}>{l.note}</span>
              </span>
              <span className="pill font-mono" style={{ fontSize: '0.66rem' }}>{l.licence}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Clean-room note">
        <div className="card">
          <p className="sub">
            Vani ek original, clean-room app hai. Iska code, naam, rang, icons, orb styles aur text sab naye sire se likhe gaye hain —
            kisi doosri app ke assets, strings ya code ki copy nahi hai. Android build Capacitor ke through React web app ko package karti hai.
          </p>
        </div>
      </Section>

      <p className="tiny text-center mt-5">Made with care · com.akashtyagi.vani</p>
    </SettingsPageShell>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="list-row" style={{ cursor: 'default' }}>
      <span className="row-body"><span className="row-title" style={{ display: 'block' }}>{label}</span></span>
      <span className="text-[0.8rem] muted text-right" style={{ maxWidth: '62%' }}>{value}</span>
    </div>
  );
}

/* ─────────────────────────── Secret settings ─────────────────────────── */

const SECRET_FLAGS: { id: string; title: string; sub: string }[] = [
  { id: 'exp.voiceV2', title: 'Streaming voice v2', sub: 'Naya low-latency voice pipeline (Phase 3 preview)' },
  { id: 'exp.agentRouter', title: 'Agent auto-router', sub: 'Sub-agents ke beech khud decide kare kaun chalega' },
  { id: 'exp.gestureWake', title: 'Gesture wake', sub: 'Phone uthane par listening shuru' },
  { id: 'exp.devOverlay', title: 'Dev overlay', sub: 'Frame time aur state labels dikhao' },
];

export function SecretPage() {
  const { data, dispatch, setFlag, setValue } = useApp();
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [showExperiments, setShowExperiments] = useState(false);
  const [confirmStep, setConfirmStep] = useState<0 | 1 | 2>(0);
  const [ageChecked, setAgeChecked] = useState(Boolean(data.flags[GF_AGE_CONFIRMED_KEY]));
  const unlocked = data.secretUnlocked;

  const pendingMode = cleanRelationshipMode(data.values[GF_MODE_PENDING_KEY] ?? data.values[GF_MODE_ACTIVE_KEY]);
  const activeMode = cleanRelationshipMode(data.values[GF_MODE_ACTIVE_KEY]);

  const selectMode = (id: RelationshipModeId) => {
    if (id === 'intense') {
      setAgeChecked(Boolean(data.flags[GF_AGE_CONFIRMED_KEY]));
      setConfirmStep(1);
      return;
    }
    setValue(GF_MODE_PENDING_KEY, id);
    setValue(GF_MODE_ACTIVE_KEY, id);
  };

  const confirmIntense = () => {
    if (confirmStep === 1) {
      if (!ageChecked) return;
      setConfirmStep(2);
      return;
    }
    setFlag(GF_AGE_CONFIRMED_KEY, true);
    setValue(GF_MODE_PENDING_KEY, 'intense');
    setValue(GF_MODE_ACTIVE_KEY, 'intense');
    setConfirmStep(0);
  };

  const tryUnlock = () => {
    if (pass.trim().toLowerCase() === 'vani') {
      dispatch({ type: 'UNLOCK_SECRET' });
      setPass('');
      setError('');
    } else {
      setError('Galat passcode. Hint: app ka naam hi passcode hai — lowercase me.');
    }
  };

  return (
    <SettingsPageShell title="Secret settings">
      <div className="card" style={{ borderRadius: 24, padding: 18 }}>
        <div className="flex items-start gap-3 mb-4">
          <span
            className="w-10 h-10 rounded-[14px] grid place-items-center shrink-0"
            style={{ background: 'linear-gradient(135deg, var(--accent-2), var(--accent))', color: '#fff', boxShadow: '0 8px 18px color-mix(in srgb, var(--accent) 32%, transparent)' }}
          >
            <Heart size={19} fill="currentColor" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[1.08rem] font-extrabold leading-tight">Girlfriend mode</h2>
            <p className="tiny mt-1 leading-snug">
              Vani kitni kareeb hai — Friendly, Romantic ya Intense (18+)
            </p>
          </div>
        </div>

        <div className="grid gap-3">
          {RELATIONSHIP_MODES.map((m) => {
            const selected = pendingMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={selected ? 'gf-radio gf-radio-active' : 'gf-radio'}
                onClick={() => selectMode(m.id)}
                aria-pressed={selected}
                data-gf-mode={m.id}
              >
                <div className="min-w-0 flex-1 text-left">
                  <div className="font-extrabold text-[1.02rem] leading-snug">{m.title}</div>
                  <p className="text-[0.82rem] mt-1 leading-relaxed" style={{ color: selected ? 'rgba(255,255,255,0.92)' : 'var(--muted)' }}>
                    {m.description}
                  </p>
                </div>
                <span className="radio-dot shrink-0" aria-hidden="true">
                  {selected && <Check size={13} />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="gf-note mt-3.5 flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#22c55e', boxShadow: '0 0 8px rgba(34,197,94,0.65)' }} />
          <span className="text-[0.82rem] font-semibold leading-snug">
            Agli baar Vani start hone pe lagega. Awaaz se nahi badal sakte.
            {activeMode !== pendingMode && ` (Pending: ${pendingMode})`}
          </span>
        </div>
      </div>

      <div className="card mt-4" style={{ borderRadius: 24, padding: 18 }}>
        <div className="flex items-start gap-3 mb-3.5">
          <span
            className="w-10 h-10 rounded-[14px] grid place-items-center shrink-0"
            style={{ background: 'linear-gradient(135deg, var(--accent-2), var(--accent))', color: '#fff', boxShadow: '0 8px 18px color-mix(in srgb, var(--accent) 32%, transparent)' }}
          >
            <Lock size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[1.08rem] font-extrabold leading-tight">Har level me kya allowed hai</h2>
            <p className="tiny mt-0.5">Taaki chunne se pehle pata ho</p>
          </div>
        </div>

        <div className="grid gap-3">
          <div className="gf-note flex items-start gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5" style={{ background: '#22c55e', boxShadow: '0 0 8px rgba(34,197,94,0.6)' }} />
            <p className="text-[0.84rem] font-semibold leading-relaxed">{RELATIONSHIP_ALLOWED_COPY}</p>
          </div>
          <div className="gf-note flex items-start gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5" style={{ background: '#f472b6', boxShadow: '0 0 8px rgba(244,114,182,0.6)' }} />
            <p className="text-[0.84rem] font-semibold leading-relaxed">{RELATIONSHIP_MINOR_POLICY_COPY}</p>
          </div>
        </div>
      </div>

      <Section title="Experiments" hint="Optional developer switches">
        {!unlocked && !showExperiments ? (
          <button type="button" className="btn btn-block" onClick={() => setShowExperiments(true)}>
            <KeyRound size={16} /> Experimental zone kholo (passcode)
          </button>
        ) : !unlocked ? (
          <div className="card text-center py-6">
            <div className="w-14 h-14 rounded-2xl grid place-items-center mx-auto" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Lock size={24} />
            </div>
            <h3 className="h2 mt-3">Sirf janne walon ke liye</h3>
            <div className="max-w-[260px] mx-auto mt-4">
              <input
                className="input text-center font-mono"
                type="password"
                value={pass}
                onChange={(e) => { setPass(e.target.value); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') tryUnlock(); }}
                placeholder="Passcode"
                autoComplete="off"
                aria-label="Secret passcode"
              />
              {error && <p className="tiny danger mt-2">{error}</p>}
              <button type="button" className="btn btn-primary btn-block mt-3" onClick={tryUnlock}>
                <Unlock size={17} /> Unlock karo
              </button>
              <p className="tiny mt-2.5">Hint: app ka naam lowercase me.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="gf-note mb-3 flex items-center gap-2">
              <Unlock size={14} className="accent" />
              <span className="tiny font-semibold">Experimental zone unlocked</span>
            </div>
            <div className="list">
              {SECRET_FLAGS.map((f) => (
                <ToggleRow
                  key={f.id}
                  icon={<KeyRound size={17} />}
                  title={f.title}
                  sub={f.sub}
                  on={Boolean(data.flags[f.id])}
                  onChange={(v) => setFlag(f.id, v)}
                />
              ))}
            </div>
            <div className="flex gap-2 mt-4">
              <button type="button" className="btn flex-1" onClick={() => dispatch({ type: 'LOCK_SECRET' })}>
                <Lock size={16} /> Phir se lock karo
              </button>
            </div>
          </>
        )}
      </Section>

      <Sheet
        open={confirmStep > 0}
        onClose={() => setConfirmStep(0)}
        title={confirmStep === 1 ? 'Intense (18+) — Confirmation 1/2' : 'Final Confirmation 2/2'}
      >
        {confirmStep === 1 ? (
          <div className="grid gap-3">
            <p className="sub leading-relaxed">
              Intense (18+) mode sirf adults ke liye hai. Pornographic bhasha, private parts ke naam ya step-by-step explicit content phir bhi strictly blocked rahega.
            </p>
            <label className="flex items-start gap-2.5 cursor-pointer py-2 px-3 rounded-2xl" style={{ background: 'var(--surface-2)' }}>
              <input
                type="checkbox"
                checked={ageChecked}
                onChange={(e) => setAgeChecked(e.target.checked)}
                className="mt-1"
              />
              <span className="text-[0.88rem] font-semibold">Meri umar 18 saal ya usse zyada hai aur main safety rules maanta/maanti hoon.</span>
            </label>
            <div className="flex gap-2">
              <button type="button" className="btn flex-1" onClick={() => setConfirmStep(0)}>Cancel</button>
              <button type="button" className="btn btn-primary flex-1" disabled={!ageChecked} onClick={confirmIntense}>
                Aage badho (1/2)
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            <p className="sub leading-relaxed">
              Confirm karo: Intense (18+) agli baar Vani start hone pe lagu hoga. Kisi minor ya child ke zikr par Vani turant Friendly mode par lock ho jayegi.
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn flex-1" onClick={() => setConfirmStep(0)}>Cancel</button>
              <button type="button" className="btn btn-primary flex-1" onClick={confirmIntense}>
                Intense (18+) chalu karo
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </SettingsPageShell>
  );
}
