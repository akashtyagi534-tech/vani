import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Bell, BookOpen, Camera, Check, MessageSquare, Play, Plus, RefreshCw, Sparkles, Trash2, Upload, Volume2,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { makeId } from '../store/state';
import { Orb } from '../ui/Orb';
import { Avatar3D } from '../ui/Avatar3D';
import { Section, Toggle, TopBar } from '../ui/kit';
import { SettingsPageShell } from './settings/Page';
import { StylePresetSection } from './settings/StylePresetSection';
import { ORB_STYLES } from '../lib/orbs';
import { MOODS } from '../lib/moods';
import { BUILTIN_MACROS, executeMacro, type MacroRunResult } from '../lib/macros/engine';
import { addDocument, loadRagStore, saveRagStore } from '../lib/rag/engine';
import { resolveModel } from '../lib/ai/catalog';
import { getTransport } from '../lib/ai/transport';
import {
  VaniAutomation, VaniAvatar, VaniTools, isNativeAndroid,
  type NativeAutomationPermissionStatus, type NativeNotificationItem, type VaniAvatarStatus,
} from '../lib/native';
import {
  clearCustomGlbMeta, loadCustomGlbMeta, saveCustomGlbMeta, validateGlbBuffer, type CustomGlbMeta,
} from '../lib/avatar/glbAsset';
import { speakText } from '../lib/voice';

/* ─────────────────────────── Notifications Screen (exact reference UI) ─────────────────────────── */

type LocalNotice = { id: string; title: string; body: string; when: string };

const VANI_ANNOUNCEMENT: LocalNotice = {
  id: 'vani-v290',
  title: 'Vani Ultra 2.9.0: Hey Vani Recording Studio, SAF Model/GLB Importers, 402 Hard-Skip & Filament Prep',
  body: [
    'In-App Hey Vani Studio (#/wakeword-studio): Phone par hi consented 16 kHz mono WAV positive/negative clips record karo (speaker-ID SHA-256 disjoint split), Colab ZIP export karo, aur trained model.tflite Android SAF se import/validate/test karo.',
    'Custom 3D .glb Avatar Import + Filament 1.82.0: Persona settings me apna CC0/CC-BY .glb validate (25 MB cap, glTF 2.0, morph targets, license checkbox) aur native Filament viewer se preview karo. Stylized 3D human bust default/fallback rahega.',
    '402 Credits Hard-Skip & INT8 Precision: HTTP 402 providers session ke liye bina retry stall ke turant skip honge; VaniWakeWordEngine quantization double-precision aur NaN/Inf clamping ke saath hardened.',
    'Android 15/16 16 KB ELF Audit: Sabhi 6 arm64-v8a .so libs (plus Filament 1.82.0 & gltfio 1.82.0) 16 KB page-size aligned verified.',
  ].join('\n\n'),
  when: 'Aaj · v2.9.0',
};

export function NotificationsScreen() {
  const { back } = useApp();
  const native = isNativeAndroid();
  const [announcements, setAnnouncements] = useState<LocalNotice[]>([VANI_ANNOUNCEMENT]);
  const [liveItems, setLiveItems] = useState<NativeNotificationItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyStatus, setReplyStatus] = useState<Record<string, string>>({});

  const refresh = async () => {
    if (!native) return;
    try {
      const res = await VaniAutomation.getNotifications({ limit: 20 });
      if (res.enabled) setLiveItems(res.items);
    } catch {
      /* ignore */
    }
  };

  const sendReply = async (key: string) => {
    const text = (replyDrafts[key] ?? '').trim();
    if (!text) return;
    try {
      const res = await VaniAutomation.replyNotification({ key, text });
      setReplyStatus((s) => ({ ...s, [key]: res.ok ? '✓ Reply bhej diya.' : 'Direct reply fail hua.' }));
      if (res.ok) setReplyDrafts((d) => ({ ...d, [key]: '' }));
    } catch (err) {
      setReplyStatus((s) => ({ ...s, [key]: err instanceof Error ? err.message : 'Reply error.' }));
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const clearAll = async () => {
    setAnnouncements([]);
    setLiveItems([]);
    if (native) {
      try { await VaniAutomation.clearNotifications(); } catch { /* ignore */ }
    }
  };

  const totalCount = announcements.length + liveItems.length;

  return (
    <div className="screen">
      <header className="topbar" style={{ marginBottom: 18 }}>
        <button type="button" className="icon-btn" onClick={back} aria-label="Back">
          <ArrowLeft size={19} />
        </button>
        <h1 className="topbar-title" style={{ fontSize: '1.35rem', fontWeight: 800 }}>Notifications</h1>
        <button type="button" className="icon-btn" onClick={() => void refresh()} aria-label="Refresh notifications">
          <Bell size={18} />
        </button>
      </header>

      <div className="flex items-center justify-between px-1 mb-3.5">
        <span className="text-[0.84rem] font-semibold muted">
          {totalCount} notification{totalCount === 1 ? '' : 's'}
        </span>
        {totalCount > 0 && (
          <button
            type="button"
            className="text-[0.84rem] font-bold"
            style={{ background: 'transparent', border: 0, color: 'var(--text)', cursor: 'pointer' }}
            onClick={() => void clearAll()}
          >
            Sab hatao
          </button>
        )}
      </div>

      <div className="grid gap-3.5">
        {announcements.map((a) => (
          <article key={a.id} className="card" style={{ borderRadius: 24, padding: 20 }}>
            <div className="flex items-start gap-3">
              <span
                className="w-9 h-9 rounded-full grid place-items-center shrink-0"
                style={{ background: 'var(--surface-2)', boxShadow: 'var(--shadow-neu-sm)' }}
              >
                <Bell size={16} className="accent" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[1.06rem] font-extrabold leading-snug">{a.title}</h2>
                <div className="mt-2.5 text-[0.9rem] leading-relaxed" style={{ whiteSpace: 'pre-line', color: 'var(--text)' }}>
                  {a.body}
                </div>
                <div className="tiny mt-3">{a.when}</div>
              </div>
            </div>
          </article>
        ))}

        {liveItems.map((n) => (
          <article key={n.key} className="card card-tight" style={{ borderRadius: 20, padding: 16 }}>
            <div className="font-bold text-[0.95rem]">{n.title}</div>
            <div className="sub mt-1">{n.text}</div>
            <div className="tiny mt-1.5">{n.pkg}{n.canReply ? ' · Direct Reply ready' : ''}</div>
            {n.canReply && (
              <div className="flex gap-2 mt-2">
                <input
                  className="input"
                  style={{ height: 36, fontSize: '0.82rem' }}
                  placeholder="Reply likho…"
                  value={replyDrafts[n.key] ?? ''}
                  onChange={(e) => setReplyDrafts((d) => ({ ...d, [n.key]: e.target.value }))}
                />
                <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={() => void sendReply(n.key)}>
                  Send
                </button>
              </div>
            )}
            {replyStatus[n.key] && <div className="tiny mt-1 accent">{replyStatus[n.key]}</div>}
          </article>
        ))}

        {totalCount === 0 && (
          <div className="card text-center py-10" style={{ borderRadius: 24 }}>
            <Bell size={28} className="muted mx-auto" />
            <div className="font-bold mt-2">Sab saaf hai</div>
            <div className="tiny mt-1">Koi unread notification nahi hai.</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────── Scan / Vani Vision HUD Tab ─────────────────────────── */

export function ScanScreen() {
  const { data } = useApp();
  const [preview, setPreview] = useState('');
  const [mime, setMime] = useState('image/jpeg');
  const [fileName, setFileName] = useState('vision.jpg');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);

  const onPick = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setMime(file.type || 'image/jpeg');
    setAnswer('');
    const reader = new FileReader();
    reader.onload = () => setPreview(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const analyze = async () => {
    if (!preview) return;
    const key = (data.secrets.gemini ?? '').trim();
    if (!key) {
      setAnswer('Gemini Vision ke liye Settings → Brain me apni Google Gemini API key add karo.');
      return;
    }
    const base64 = preview.includes(',') ? preview.split(',')[1] : preview;
    const model = resolveModel(data.settings.models, 'gemini');
    setBusy(true);
    setAnswer('');
    try {
      const res = await getTransport().request({
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: 'Describe clearly what is in this image and extract any readable Hindi or English text in Hinglish.' },
              { inline_data: { mime_type: mime, data: base64 } },
            ],
          }],
        }),
        timeoutMs: 30_000,
      });
      if (res.status >= 400) {
        setAnswer(`Vision HTTP ${res.status} — key ya model check karo.`);
        return;
      }
      const parsed = JSON.parse(res.body) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      setAnswer(parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() || 'Koi text/object clear nahi mila.');
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Scan fail hua.');
    } finally {
      setBusy(false);
    }
  };

  const saveToRag = () => {
    if (!answer.trim()) return;
    saveRagStore(addDocument(loadRagStore(), { name: `Scan: ${fileName}`, text: answer.trim(), sourceType: 'note' }));
    setAnswer((a) => `${a}\n\n✓ Knowledge Base (RAG) me save ho gaya.`);
  };

  return (
    <div className="screen screen-with-nav flex flex-col" style={{ background: 'linear-gradient(180deg, #050a14, #0a1529)', color: '#eaf2ff' }}>
      <TopBar title="Scanner · Vani Vision" right={<span className="pill pill-accent">OCR</span>} />
      <input
        ref={pickRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }}
      />

      <div
        className="relative flex-1 min-h-[260px] rounded-[24px] grid place-items-center overflow-hidden mb-3"
        style={{ border: '1px solid rgba(76,201,240,0.28)', background: 'radial-gradient(circle, rgba(46,134,245,0.14), #040811 72%)' }}
      >
        {preview ? (
          <img src={preview} alt="Scanned" style={{ width: '100%', height: '100%', maxHeight: 360, objectFit: 'contain' }} />
        ) : (
          <div className="grid place-items-center gap-3 text-center p-6">
            <div
              className="w-40 h-40 rounded-full grid place-items-center"
              style={{ border: '1.5px dashed rgba(91,178,255,0.65)', boxShadow: '0 0 36px rgba(46,134,245,0.22)' }}
            >
              <Camera size={34} style={{ color: '#5bb2ff' }} />
            </div>
            <div className="text-[0.82rem]" style={{ color: '#9cc8ff' }}>Photo lo aur poochho — “kya dikh raha hai?”</div>
          </div>
        )}
      </div>

      <div className="flex gap-2 justify-center mb-2.5 flex-wrap">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => pickRef.current?.click()}>
          <Upload size={14} /> Camera / Gallery
        </button>
        <button type="button" className="btn btn-sm" disabled={!preview || busy} onClick={() => void analyze()} style={{ color: '#0d1b3e', background: '#dbeafe' }}>
          {busy ? 'Scanning…' : 'Analyze'}
        </button>
        {answer && (
          <button type="button" className="btn btn-sm" onClick={saveToRag} style={{ color: '#0d1b3e', background: '#d1fae5' }}>
            <BookOpen size={14} /> Save to RAG
          </button>
        )}
      </div>

      {answer && (
        <div className="card card-tight text-[0.84rem] whitespace-pre-wrap" style={{ background: 'rgba(13,27,62,0.88)', color: '#eaf2ff', borderColor: 'rgba(91,178,255,0.35)' }}>
          {answer}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Yaadein Tab (Memories + Learned Tasks) ─────────────────────────── */

export function YaadeinScreen() {
  const { data, dispatch, navigate } = useApp();
  const [note, setNote] = useState('');
  const [macroOut, setMacroOut] = useState<MacroRunResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const addMem = () => {
    const clean = note.trim();
    if (!clean) return;
    dispatch({ type: 'ADD_MEMORY', note: { id: makeId('mem'), text: clean, tag: 'note', createdAt: Date.now() } });
    setNote('');
  };

  const runMacro = async (id: string) => {
    const m = BUILTIN_MACROS.find((x) => x.id === id);
    if (!m) return;
    setBusyId(id);
    const res = await executeMacro(m, {});
    setMacroOut(res);
    setBusyId(null);
  };

  return (
    <div className="screen screen-with-nav">
      <header className="topbar">
        <div className="topbar-title" style={{ fontSize: '1.35rem', fontWeight: 800 }}>Yaadein</div>
        <button type="button" className="icon-btn" aria-label="Notifications" onClick={() => navigate('notifications')}>
          <Bell size={18} />
        </button>
      </header>

      <Section title="Mere baare me" hint="Ye baatein sirf phone par save hoti hain">
        <div className="card grid gap-2.5">
          {data.memories.length === 0 ? (
            <p className="sub">Abhi khaali hai. Apni details add karo — Vani yaad rakhegi.</p>
          ) : (
            <div className="grid gap-1.5">
              {data.memories.map((m) => (
                <div key={m.id} className="flex items-start justify-between gap-2 text-[0.86rem]">
                  <span>• {m.text}</span>
                  <button
                    type="button"
                    aria-label="Delete memory"
                    style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}
                    onClick={() => dispatch({ type: 'DELETE_MEMORY', id: m.id })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input className="input" placeholder="Nayi yaad likho…" value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={addMem}>
              <Plus size={14} /> Add
            </button>
          </div>
        </div>
      </Section>

      <Section title="Sikhe hue tasks" hint={`${BUILTIN_MACROS.length} built-in Accessibility macros`}>
        <div className="grid gap-2.5">
          {BUILTIN_MACROS.map((m) => (
            <div key={m.id} className="card card-tight flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-[0.94rem]">{m.name}</div>
                <div className="tiny mt-0.5">{m.steps.length} steps · built-in</div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary shrink-0"
                disabled={busyId === m.id}
                onClick={() => void runMacro(m.id)}
              >
                <Play size={13} /> Chalao
              </button>
            </div>
          ))}
        </div>
        {macroOut && (
          <div className="card card-tight mt-2.5 text-[0.82rem]" style={{ borderColor: macroOut.ok ? 'var(--ok)' : 'var(--warn)' }}>
            {macroOut.summary}
          </div>
        )}
      </Section>

      <Section>
        <div className="card flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-[0.94rem]">Baat ke baad khud yaad rakhe</div>
            <div className="tiny mt-0.5">Privacy setting se memory saving ON/OFF karo</div>
          </div>
          <Toggle
            on={data.flags['privacy.saveMemory'] !== false}
            label="Save memory"
            onChange={(v) => dispatch({ type: 'SET_FLAG', id: 'privacy.saveMemory', value: v })}
          />
        </div>
      </Section>
    </div>
  );
}

/* ─────────────────────────── Persona & Dance Mode Page ─────────────────────────── */

export function PersonaPage() {
  const { data, setSetting, setFlag } = useApp();
  const native = isNativeAndroid();
  const [dancing, setDancing] = useState(false);
  const avatar3d = Boolean(data.flags['ui.avatar3d']);
  const [glbMeta, setGlbMeta] = useState<CustomGlbMeta | null>(() => loadCustomGlbMeta());
  const [glbLicenseOk, setGlbLicenseOk] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState<VaniAvatarStatus | null>(null);
  const [glbNotice, setGlbNotice] = useState('');

  useEffect(() => {
    if (!native) return;
    void VaniAvatar.getStatus().then(setAvatarStatus).catch(() => {});
  }, [native]);

  const handleGlbFile = async (file: File | undefined) => {
    if (!file) return;
    if (!glbLicenseOk) {
      setGlbNotice('Pehle CC0 / CC-BY license confirmation checkbox tick karo.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const res = validateGlbBuffer(buf);
      if (!res.ok) {
        setGlbNotice(`Rejected: ${res.error}`);
        return;
      }
      const meta: CustomGlbMeta = {
        fileName: file.name,
        byteLength: res.byteLength,
        meshCount: res.meshCount,
        skinCount: res.skinCount,
        animationCount: res.animationCount,
        hasLipSyncVisemes: res.hasLipSyncVisemes,
        hasBlinkTarget: res.hasBlinkTarget,
        copyright: res.copyright,
        licenseConfirmed: true,
        importedAt: Date.now(),
      };
      saveCustomGlbMeta(meta);
      setGlbMeta(meta);
      setGlbNotice(`Validated ${file.name} (${Math.round(res.byteLength / 1024)} KB, meshes=${res.meshCount}, skins=${res.skinCount}, visemes=${res.hasLipSyncVisemes ? 'yes' : 'no'}, blink=${res.hasBlinkTarget ? 'yes' : 'no'}).`);
    } catch (err) {
      setGlbNotice(err instanceof Error ? err.message : 'GLB read failed.');
    }
  };

  const handleNativeGlbImport = async () => {
    if (!glbLicenseOk) {
      setGlbNotice('Pehle CC0 / CC-BY license confirmation checkbox tick karo.');
      return;
    }
    try {
      const r = await VaniAvatar.pickAndImportGlb();
      setAvatarStatus({
        filamentAvailable: r.filamentAvailable,
        glbInstalled: true,
        glbSizeBytes: r.sizeBytes,
        glbSha256: r.sha256,
      });
      const meta: CustomGlbMeta = {
        fileName: 'custom_avatar.glb',
        byteLength: r.sizeBytes,
        meshCount: 0,
        skinCount: 0,
        animationCount: 0,
        hasLipSyncVisemes: false,
        hasBlinkTarget: false,
        copyright: null,
        licenseConfirmed: true,
        sha256: r.sha256,
        importedAt: Date.now(),
      };
      saveCustomGlbMeta(meta);
      setGlbMeta(meta);
      setGlbNotice(`Imported custom_avatar.glb (${Math.round(r.sizeBytes / 1024)} KB, SHA-256 ${r.sha256.slice(0, 12)}…).`);
    } catch (err) {
      setGlbNotice(err instanceof Error ? err.message : 'SAF GLB import failed.');
    }
  };

  const clearGlb = async () => {
    clearCustomGlbMeta();
    setGlbMeta(null);
    if (native) {
      try {
        await VaniAvatar.clearGlb();
        setAvatarStatus(await VaniAvatar.getStatus());
      } catch { /* ignore */ }
    }
    setGlbNotice('Custom .glb removed — Canvas 3D human bust fallback active.');
  };

  const openFilamentViewer = async () => {
    try {
      await VaniAvatar.openNativeViewer();
    } catch (err) {
      setGlbNotice(err instanceof Error ? err.message : 'Filament viewer unavailable.');
    }
  };

  const previewVoice = () => {
    void speakText({
      text: 'Namaste! Main Vani hoon — tumhari AI voice assistant.',
      id: 'persona-preview',
      lang: String(data.values['voice.lang'] ?? 'hi-IN'),
      rate: data.settings.ttsRate,
      pitch: data.settings.pitch,
    }).catch(() => {});
  };

  return (
    <SettingsPageShell title="Persona">
      <div className="card flex flex-col items-center py-6 mb-3">
        <div className={dancing ? 'orb-dance' : ''} onClick={() => setDancing((d) => !d)} style={{ cursor: 'pointer' }}>
          {avatar3d ? (
            <Avatar3D
              styleId={data.settings.orbStyle}
              state={dancing ? 'speaking' : 'idle'}
              mood={data.settings.mood}
              size={172}
              reduceMotion={data.settings.reduceMotion}
            />
          ) : (
            <Orb styleId={data.settings.orbStyle} state={dancing ? 'speaking' : 'idle'} size={172} />
          )}
        </div>
        <h2 className="h2 mt-3">Vani</h2>
        <p className="sub mt-1 text-center">Pyaari, tez voice assistant — chhu kar ya “dance karo” bolke react karwao.</p>
        <div className="flex gap-2 mt-3 flex-wrap justify-center">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setDancing((d) => !d)}>
            <Sparkles size={14} /> {dancing ? 'Stop dance' : 'Dance karo'}
          </button>
          <button type="button" className="btn btn-sm" onClick={previewVoice}>
            <Volume2 size={14} /> Awaaz suno
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setFlag('ui.avatar3d', !avatar3d)}>
            {avatar3d ? 'Use 2D Orb' : 'Try 3D Avatar'}
          </button>
        </div>
        <div className="tiny mt-2 text-center">Stylized 3D Human Bust (low-memory fallback to 2D Orb). Native Filament 1.82.0 viewer ready for user-supplied CC0/CC-BY .glb.</div>
      </div>

      <StylePresetSection />

      <Section title="Custom 3D .glb Avatar (Optional)" hint="≤25 MB · glTF 2.0 · CC0/CC-BY">
        <div className="card grid gap-2.5">
          <label className="flex items-start gap-2 tiny cursor-pointer">
            <input type="checkbox" checked={glbLicenseOk} onChange={(e) => setGlbLicenseOk(e.target.checked)} className="mt-0.5" />
            <span>I confirm this <code>.glb</code> model is CC0 / CC-BY or I own full rights to use it.</span>
          </label>
          <div className="flex gap-2 flex-wrap">
            <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Validate .glb File
              <input type="file" accept=".glb" className="hidden" onChange={(e) => { void handleGlbFile(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {native && (
              <button type="button" className="btn btn-sm" onClick={() => void handleNativeGlbImport()}>
                SAF Import to Filament
              </button>
            )}
            {native && avatarStatus?.filamentAvailable && avatarStatus?.glbInstalled && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void openFilamentViewer()}>
                Open Native 3D Viewer
              </button>
            )}
            {(glbMeta || avatarStatus?.glbInstalled) && (
              <button type="button" className="btn btn-sm" onClick={() => void clearGlb()}>
                <Trash2 size={13} /> Clear .glb
              </button>
            )}
          </div>
          {glbMeta && (
            <div className="tiny font-mono muted break-all">
              {glbMeta.fileName} · {Math.round(glbMeta.byteLength / 1024)} KB
              {glbMeta.sha256 ? ` · SHA-256 ${glbMeta.sha256.slice(0, 12)}…` : ` · meshes=${glbMeta.meshCount} skins=${glbMeta.skinCount} visemes=${glbMeta.hasLipSyncVisemes ? 'yes' : 'no'} blink=${glbMeta.hasBlinkTarget ? 'yes' : 'no'}`}
            </div>
          )}
          {glbNotice && <div className="tiny">{glbNotice}</div>}
        </div>
      </Section>

      <Section title="Orb style (8 personas)">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {ORB_STYLES.map((o) => (
            <button
              key={o.id}
              type="button"
              className="chip shrink-0"
              data-active={data.settings.orbStyle === o.id}
              onClick={() => setSetting('orbStyle', o.id)}
            >
              {data.settings.orbStyle === o.id && <Check size={13} />} {o.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Mood">
        <div className="flex gap-2 flex-wrap">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="chip"
              data-active={data.settings.mood === m.id}
              onClick={() => setSetting('mood', m.id)}
            >
              {m.emojiFree} {m.name}
            </button>
          ))}
        </div>
      </Section>

      <div className="btn btn-primary btn-block mt-4" style={{ pointerEvents: 'none' }}>
        <Check size={16} /> Yahi laga hua hai
      </div>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Messages & Auto-Reply Settings ─────────────────────────── */

export function MessagesSettingsPage() {
  const { data, dispatch, setFlag } = useApp();
  const native = isNativeAndroid();
  const [os, setOs] = useState<NativeAutomationPermissionStatus | null>(null);
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    if (!native) return;
    try { setOs(await VaniAutomation.getPermissionStatus()); } catch { /* ignore */ }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const openMsgApp = async (name: string) => {
    if (!native) {
      setNotice(`${name} app sirf Android phone par open hoti hai.`);
      return;
    }
    try {
      await VaniTools.openApp({ name });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : `${name} install nahi hai.`);
    }
  };

  return (
    <SettingsPageShell
      title="Messages & Auto-Reply"
      right={
        <button type="button" className="icon-btn" aria-label="Refresh status" onClick={() => void refresh()}>
          <RefreshCw size={17} />
        </button>
      }
    >
      <div className="card mb-3">
        <div className="font-bold text-[0.95rem] flex items-center gap-2">
          <MessageSquare size={16} className="accent" /> WhatsApp, Telegram &amp; imo
        </div>
        <p className="sub mt-1">
          Sab auto-reply switches default me <strong>OFF</strong> hain. Message padhne aur smart reply ke liye Notification Access aur Accessibility enable hona zaroori hai. Vani bina confirmation sensitive message auto-send nahi karti.
        </p>
        <div className="flex gap-2 flex-wrap mt-2.5">
          <span className={os?.notificationListener ? 'pill pill-ok' : 'pill pill-warn'}>
            Notif Access: {os?.notificationListener ? 'ON' : 'OFF'}
          </span>
          <span className={os?.accessibility ? 'pill pill-ok' : 'pill pill-warn'}>
            Accessibility: {os?.accessibility ? 'ON' : 'OFF'}
          </span>
        </div>
      </div>

      {notice && <div className="card card-tight mb-3 tiny" style={{ color: 'var(--warn)' }}>{notice}</div>}

      <Section title="Auto-Reply Preferences (opt-in)">
        <div className="list">
          <div className="list-row">
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>WhatsApp auto-reply draft</span>
              <span className="row-sub" style={{ display: 'block' }}>Messages padhkar context ke saath draft taiyaar karo</span>
            </span>
            <Toggle
              on={Boolean(data.flags['msg.whatsappAuto'])}
              label="WhatsApp auto-reply"
              onChange={(v) => setFlag('msg.whatsappAuto', v)}
            />
          </div>
          <div className="list-row">
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>Telegram auto-reply draft</span>
              <span className="row-sub" style={{ display: 'block' }}>Telegram messages ke liye separate switch</span>
            </span>
            <Toggle
              on={Boolean(data.flags['msg.telegramAuto'])}
              label="Telegram auto-reply"
              onChange={(v) => setFlag('msg.telegramAuto', v)}
            />
          </div>
          <div className="list-row">
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>imo auto-reply draft</span>
              <span className="row-sub" style={{ display: 'block' }}>imo chats ke liye separate switch</span>
            </span>
            <Toggle
              on={Boolean(data.flags['msg.imoAuto'])}
              label="imo auto-reply"
              onChange={(v) => setFlag('msg.imoAuto', v)}
            />
          </div>
          <div className="list-row">
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>Reply tone</span>
              <span className="row-sub" style={{ display: 'block' }}>{String(data.values['msg.tone'] ?? 'friendly')}</span>
            </span>
            <select
              className="input"
              style={{ width: 130, padding: '6px 10px' }}
              value={String(data.values['msg.tone'] ?? 'friendly')}
              onChange={(e) => dispatch({ type: 'SET_VALUE', id: 'msg.tone', value: e.target.value })}
            >
              <option value="friendly">Friendly</option>
              <option value="polite">Polite</option>
              <option value="crisp">Crisp</option>
            </select>
          </div>
        </div>
      </Section>

      <Section title="Quick open messaging apps">
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-sm" onClick={() => void openMsgApp('whatsapp')}>WhatsApp</button>
          <button type="button" className="btn btn-sm" onClick={() => void openMsgApp('telegram')}>Telegram</button>
          <button type="button" className="btn btn-sm" onClick={() => void openMsgApp('imo')}>imo</button>
        </div>
      </Section>
    </SettingsPageShell>
  );
}
