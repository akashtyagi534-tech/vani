import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainCircuit, Check, CheckCircle2, Database, Eye, EyeOff, Globe, KeyRound, Layers, Mic, Palette, Plus,
  RotateCcw, Save, Sparkles, Square, Trash2, Volume2, WandSparkles, Wrench,
} from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { PROVIDERS, keyLooksValid, makeId, maskKey, type ProviderId } from '../../store/state';
import { Section, Segmented, Sheet, SliderRow, ToggleRow } from '../../ui/kit';
import { Orb } from '../../ui/Orb';
import { Waveform } from '../../ui/Waveform';
import { FONTS, THEMES, getTheme, type FontChoice } from '../../lib/themes';
import { ORB_STYLES, type OrbState, type OrbStyleId } from '../../lib/orbs';
import { AGENTS, AGENT_GROUPS, MOODS } from '../../lib/moods';
import {
  DEFAULT_USER_IDENTITY,
  PERSONALITY_MODES,
  PERSONALITY_MODE_KEY,
  PERSONALITY_NICKNAME_KEY,
  cleanNickname,
  cleanPersonalityMode,
  resolveUserName,
  type PersonalityModeId,
} from '../../lib/personality/engine';
import { GF_MODE_ACTIVE_KEY, GF_MODE_PENDING_KEY } from '../../lib/relationshipMode';
import { SettingsPageShell } from './Page';
import { VoiceEnginePicker } from './VoiceEnginePicker';
import { MODEL_CATALOG, PROVIDER_LABELS, defaultModel, resolveModel } from '../../lib/ai/catalog';
import { testConnection } from '../../lib/ai/client';
import { toAiError } from '../../lib/ai/errors';
import {
  TTS_ADAPTER_CATALOG, VOICE_LANGS, activeTtsEngine, cleanVoiceLangPref, getHybridTtsStatus, idleTimeoutMs,
  loadRemoteTtsApiKey, loadSttMode, loadTtsAdapterConfig, normalizeBaseOrigin, normalizeTtsEndpoint,
  resetHybridTtsEngine, resolveVoiceLang, saveRemoteTtsApiKey, saveSttMode, saveTtsAdapterConfig,
  speakText, stopSpeaking, testRemoteTtsEndpoint, useDictation, useTts,
  type OfflineNeuralVoiceId, type SttEngineMode, type TtsAdapterConfig, type TtsAdapterMode, type TtsVoice,
} from '../../lib/voice';

const TINTS: { hex: string | null; name: string }[] = [
  { hex: null, name: 'Theme default' },
  { hex: '#4cc9f0', name: 'Cyan' },
  { hex: '#a78bfa', name: 'Violet' },
  { hex: '#ff6fa5', name: 'Rose' },
  { hex: '#ffb347', name: 'Amber' },
  { hex: '#5eead4', name: 'Mint' },
  { hex: '#f8fafc', name: 'Ice' },
  { hex: '#ff2d87', name: 'Neon' },
];

/* ─────────────────────────── Personal ─────────────────────────── */

export function PersonalPage() {
  const { data, setSetting, setFlag, setValue } = useApp();
  const { settings, flags, values } = data;
  const personalityMode = cleanPersonalityMode(values[PERSONALITY_MODE_KEY], values[GF_MODE_ACTIVE_KEY]);
  const nickname = cleanNickname(values[PERSONALITY_NICKNAME_KEY]);

  const selectPersonality = (modeId: PersonalityModeId) => {
    const meta = PERSONALITY_MODES.find((m) => m.id === modeId) ?? PERSONALITY_MODES[0];
    setValue(PERSONALITY_MODE_KEY, modeId);
    if (modeId === 'girlfriend') {
      if (values[GF_MODE_ACTIVE_KEY] !== 'intense') {
        setValue(GF_MODE_ACTIVE_KEY, 'romantic');
        setValue(GF_MODE_PENDING_KEY, 'romantic');
      }
    } else {
      setValue(GF_MODE_ACTIVE_KEY, 'friendly');
      setValue(GF_MODE_PENDING_KEY, 'friendly');
    }
    setSetting('pitch', meta.defaultPitch);
    setSetting('ttsRate', meta.defaultRate);
  };

  return (
    <SettingsPageShell title="Personal">
      <div className="card flex items-center gap-3.5">
        <span
          className="w-14 h-14 rounded-2xl grid place-items-center text-[1.5rem] font-bold shrink-0"
          style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--border-strong)' }}
        >
          {resolveUserName(settings.userName).slice(0, 1).toUpperCase()}
        </span>
        <div className="flex-1 min-w-0">
          <label htmlFor="personal-name" className="eyebrow">Vani tumhe kya bulaye?</label>
          <input
            id="personal-name"
            className="input mt-1.5"
            value={settings.userName}
            onChange={(e) => setSetting('userName', e.target.value)}
            placeholder={DEFAULT_USER_IDENTITY}
            maxLength={28}
            autoComplete="off"
          />
        </div>
      </div>
      <p className="tiny mt-2 px-1">Naam sirf is device par rehta hai (khali chhodo to default {DEFAULT_USER_IDENTITY} use hoga).</p>

      <div className="card mt-3">
        <label htmlFor="personal-nickname" className="eyebrow">Pyaar ka naam (optional nickname)</label>
        <input
          id="personal-nickname"
          className="input mt-1.5"
          value={nickname}
          onChange={(e) => setValue(PERSONALITY_NICKNAME_KEY, e.target.value)}
          placeholder="Jaise: babu, shona, jaanu, champ"
          maxLength={24}
          autoComplete="off"
        />
        <p className="tiny mt-1.5">Girlfriend aur Cute Maya mode me Vani ise naturally use karegi.</p>
      </div>

      <Section title="Personality Mode" hint="Teeno modes ek hi Vani identity aur soft female voice system share karte hain">
        <div className="grid gap-2.5" data-testid="personality-mode-picker">
          {PERSONALITY_MODES.map((m) => {
            const active = personalityMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className="card card-tight text-left"
                data-personality-mode={m.id}
                aria-pressed={active}
                onClick={() => selectPersonality(m.id)}
                style={{
                  borderColor: active ? 'var(--accent)' : undefined,
                  background: active ? 'var(--accent-soft)' : undefined,
                  cursor: 'pointer',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[0.94rem]">{m.badgeText} · {m.title}</span>
                  {active && <Check size={16} className="accent shrink-0" />}
                </div>
                <p className="tiny mt-1 leading-snug">{m.blurb}</p>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Mood" hint="Vani kis tone me baat kare">
        <div className="grid grid-cols-2 gap-2.5">
          {MOODS.map((m) => {
            const active = settings.mood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className="card card-tight text-left"
                onClick={() => setSetting('mood', m.id)}
                style={{
                  borderColor: active ? 'var(--accent)' : undefined,
                  background: active ? 'var(--accent-soft)' : undefined,
                  cursor: 'pointer',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[0.9rem]">{m.name}</span>
                  <span className="font-mono text-[0.72rem] accent">{m.emojiFree}</span>
                </div>
                <p className="tiny mt-1 leading-snug">{m.hint}</p>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Behaviour">
        <div className="list">
          <ToggleRow
            icon={<Sparkles size={17} />}
            title="Aaj ka greeting"
            sub="Pehli baar kholne par naam se greeting"
            on={Boolean(flags['beh.greeting'])}
            onChange={(v) => setFlag('beh.greeting', v)}
          />
          <ToggleRow
            icon={<RotateCcw size={17} />}
            title="Auto-follow up"
            sub="Kaam adhoora ho to Vani khud yaad dilaye"
            on={Boolean(flags['beh.autoFollow'])}
            onChange={(v) => setFlag('beh.autoFollow', v)}
          />
          <ToggleRow
            icon={<Layers size={17} />}
            title="Context share karo"
            sub="Chat ke saath screen ka context bhejo (Phase 2)"
            on={Boolean(flags['beh.shareContext'])}
            onChange={(v) => setFlag('beh.shareContext', v)}
          />
        </div>
      </Section>

      <Section title="Tuning">
        <div className="list">
          <SliderRow
            title="Sensitivity"
            sub="Vani kitni jaldi tumhara intent pakde"
            value={Number(values['beh.sensitivity'] ?? 60)}
            min={0}
            max={100}
            step={5}
            onChange={(v) => setValue('beh.sensitivity', v)}
            format={(v) => `${v}%`}
          />
          <SliderRow
            title="Idle timeout"
            sub="Itni der kuch na bole to listening band"
            value={Number(values['beh.idleTimeout'] ?? 45)}
            min={10}
            max={120}
            step={5}
            onChange={(v) => setValue('beh.idleTimeout', v)}
            format={(v) => `${v}s`}
          />
        </div>
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Brain / Providers ─────────────────────────── */

const PROVIDER_ICON: Record<ProviderId, typeof KeyRound> = { gemini: BrainCircuit, groq: KeyRound, openrouter: Layers };

export function BrainPage() {
  const { data, setSetting, setSecret, secretError, secretBackend, secretsReady } = useApp();
  const { settings, secrets } = data;
  const [drafts, setDrafts] = useState<Record<ProviderId, string>>({ gemini: '', groq: '', openrouter: '' });
  const [show, setShow] = useState<Record<ProviderId, boolean>>({ gemini: false, groq: false, openrouter: false });
  const [testing, setTesting] = useState<ProviderId | null>(null);
  const [saving, setSaving] = useState<ProviderId | null>(null);
  const [status, setStatus] = useState<{ provider: ProviderId; tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);

  const savedCount = PROVIDERS.filter((p) => secrets[p.id]).length;
  const activeMeta = PROVIDERS.find((p) => p.id === settings.provider)!;
  const activeModel = resolveModel(settings.models, settings.provider);
  const models = MODEL_CATALOG[settings.provider];
  const customModel = settings.models[settings.provider] ?? '';
  const busy = testing !== null || saving !== null;
  const secureBackend = secretBackend === 'android-keystore';

  const setModelFor = (provider: ProviderId, value: string) => {
    setSetting('models', { ...settings.models, [provider]: value.slice(0, 160) });
  };

  const save = async (id: ProviderId) => {
    const key = drafts[id].trim();
    if (!key) {
      setStatus({ provider: id, tone: 'bad', text: 'Pehle key paste karo.' });
      return;
    }
    if (!keyLooksValid(id, key)) {
      setStatus({ provider: id, tone: 'bad', text: 'Format theek nahi lag raha — key poori copy hui hai?' });
      return;
    }
    setSaving(id);
    try {
      await setSecret(id, key);
      setDrafts((d) => ({ ...d, [id]: '' }));
      setStatus({ provider: id, tone: 'ok', text: 'Key secure storage me save ho gayi.' });
    } catch (err) {
      setStatus({ provider: id, tone: 'bad', text: err instanceof Error ? err.message : 'Key save nahi ho payi.' });
    } finally {
      setSaving(null);
    }
  };

  const test = async (id: ProviderId) => {
    const key = (drafts[id].trim() || secrets[id] || '').trim();
    if (!key) {
      setStatus({ provider: id, tone: 'bad', text: 'Test ke liye pehle valid key daalo.' });
      return;
    }
    if (!keyLooksValid(id, key)) {
      setStatus({ provider: id, tone: 'bad', text: 'Key ka format theek nahi lag raha.' });
      return;
    }
    const model = resolveModel(settings.models, id);
    setTesting(id);
    setStatus({ provider: id, tone: 'info', text: `${PROVIDER_LABELS[id]} · ${model} se live test ho raha hai…` });
    try {
      const res = await testConnection({ provider: id, key, model });
      setStatus({ provider: id, tone: 'ok', text: `Connection healthy — ${res.model} ne jawab diya (${res.ms} ms).` });
    } catch (err) {
      setStatus({ provider: id, tone: 'bad', text: toAiError(err, PROVIDER_LABELS[id]).message });
    } finally {
      setTesting(null);
    }
  };

  const remove = async (id: ProviderId) => {
    try {
      await setSecret(id, '');
      setDrafts((d) => ({ ...d, [id]: '' }));
      setStatus({ provider: id, tone: 'info', text: 'Key secure storage se delete ho gayi.' });
    } catch (err) {
      setStatus({ provider: id, tone: 'bad', text: err instanceof Error ? err.message : 'Key delete nahi hui.' });
    }
  };

  return (
    <SettingsPageShell title="Brain & Providers">
      <div
        className="card"
        style={{ background: 'linear-gradient(135deg, var(--accent-soft), transparent 70%)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <BrainCircuit size={21} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="eyebrow">Active dimaag</div>
            <div className="text-[1.05rem] font-bold leading-tight mt-0.5">{activeMeta.name}</div>
            <p className="tiny mt-1 leading-snug">
              {secrets[settings.provider]
                ? `Key saved hai — Chat me jawab ${activeModel} se aayega.`
                : 'Abhi koi key saved nahi — Chat me key daalne ka prompt aayega.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 mt-3 flex-wrap">
          <span className="pill pill-accent">BYOK · {savedCount}/{PROVIDERS.length} keys</span>
          <span className="pill">Never hardcoded</span>
          <span className="pill pill-ok">{secureBackend ? 'Keystore AES-256-GCM' : 'Dev storage fallback'}</span>
        </div>
      </div>

      {secretError && (
        <p className="text-[0.8rem] danger mt-3 px-1" role="alert">{secretError}</p>
      )}

      <div className="mt-5 flex flex-col gap-3">
        {PROVIDERS.map((p) => {
          const Icon = PROVIDER_ICON[p.id];
          const saved = secrets[p.id];
          const isActive = settings.provider === p.id;
          const st = status?.provider === p.id ? status : null;
          const modelForProvider = resolveModel(settings.models, p.id);
          return (
            <div
              key={p.id}
              className="card"
              style={{ borderColor: isActive ? 'var(--accent)' : undefined }}
            >
              <div className="flex items-center gap-3">
                <span className="row-icon" style={{ flex: 'none', width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  <Icon size={19} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[0.98rem]">{p.name}</span>
                    {isActive && <span className="pill pill-accent" style={{ padding: '1px 8px', fontSize: '0.62rem' }}>ACTIVE</span>}
                  </div>
                  <div className="tiny leading-snug">{p.blurb}</div>
                </div>
                {!isActive && (
                  <button type="button" className="btn btn-sm" onClick={() => setSetting('provider', p.id)} style={{ height: 32 }}>
                    Use karo
                  </button>
                )}
              </div>

              {saved ? (
                <>
                  <div className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                    <CheckCircle2 size={16} className="ok" style={{ flex: 'none' }} />
                    <span className="font-mono text-[0.78rem] flex-1 truncate">{maskKey(saved)}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ height: 30, padding: '0 8px' }}
                      onClick={() => { void remove(p.id); }}
                      disabled={busy}
                    >
                      <Trash2 size={13} /> Hatao
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-2.5">
                    <span className="tiny flex-1 leading-snug">
                      {secureBackend ? 'Android Keystore me encrypted' : 'Browser fallback vault me'} · model {modelForProvider}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm shrink-0"
                      onClick={() => { void test(p.id); }}
                      disabled={busy}
                    >
                      {testing === p.id ? 'Test ho raha…' : 'Connection test'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="relative mt-3">
                    <input
                      className="input pr-11 font-mono text-[0.8rem]"
                      type={show[p.id] ? 'text' : 'password'}
                      value={drafts[p.id]}
                      onChange={(e) => { setDrafts((d) => ({ ...d, [p.id]: e.target.value })); setStatus(null); }}
                      placeholder={p.placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label={`${p.name} API key`}
                    />
                    <button
                      type="button"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 icon-btn"
                      style={{ width: 34, height: 34, background: 'transparent', border: 0 }}
                      onClick={() => setShow((s) => ({ ...s, [p.id]: !s[p.id] }))}
                      aria-label={show[p.id] ? 'Hide key' : 'Show key'}
                    >
                      {show[p.id] ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="tiny mt-2">{p.keyHint}</p>
                  <div className="flex gap-2 mt-3">
                    <button type="button" className="btn btn-sm btn-primary flex-1" onClick={() => { void save(p.id); }} disabled={busy}>
                      <Save size={14} /> {saving === p.id ? 'Save ho rahi…' : 'Save karo'}
                    </button>
                    <button type="button" className="btn btn-sm flex-1" onClick={() => { void test(p.id); }} disabled={busy}>
                      {testing === p.id ? 'Test ho raha…' : 'Live test karo'}
                    </button>
                  </div>
                  <p className="tiny mt-2">Live test key ko provider ko bhej kar chhota sa jawab maangta hai — key save tabhi hoti hai jab tum Save dabao.</p>
                </>
              )}

              {st && (
                <p className={`text-[0.8rem] mt-2.5 ${st.tone === 'ok' ? 'ok' : st.tone === 'bad' ? 'danger' : 'accent'}`} role="status">
                  {st.text}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <Section title="Model settings">
        <div className="list">
          <div className="px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[0.94rem] font-semibold">{activeMeta.name} ka model</div>
                <p className="text-[0.76rem] muted mt-0.5 leading-snug">Har provider ka model alag yaad rehta hai. Active provider upar badal sakte ho.</p>
              </div>
              <span className="pill pill-accent font-mono shrink-0" style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeModel}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {models.map((m) => {
                const selected = activeModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="chip"
                    aria-pressed={selected}
                    onClick={() => setModelFor(settings.provider, m.id)}
                    style={{
                      borderColor: selected ? 'var(--accent)' : undefined,
                      background: selected ? 'var(--accent-soft)' : undefined,
                      color: selected ? 'var(--accent)' : undefined,
                    }}
                  >
                    {selected && <Check size={13} />} {m.label}
                  </button>
                );
              })}
            </div>
            <label htmlFor="brain-model" className="text-[0.86rem] font-semibold block mt-4">Custom model ID</label>
            <p className="text-[0.74rem] muted mt-0.5 leading-snug">
              Khali chhodo to default <span className="font-mono">{defaultModel(settings.provider)}</span> chalega. List se bahar ka koi bhi model ID yahan daal sakte ho.
            </p>
            <div className="flex gap-2 mt-2">
              <input
                id="brain-model"
                className="input flex-1 font-mono text-[0.8rem]"
                value={customModel}
                onChange={(e) => setModelFor(settings.provider, e.target.value)}
                placeholder={defaultModel(settings.provider)}
                autoComplete="off"
                spellCheck={false}
              />
              {customModel.trim() && (
                <button type="button" className="btn btn-sm" onClick={() => setModelFor(settings.provider, '')}>
                  Default
                </button>
              )}
            </div>
          </div>
          <SliderRow
            title="Creativity (temperature)"
            sub="Kam = factual, zyada = creative"
            value={settings.temperature}
            min={0}
            max={1.5}
            step={0.05}
            onChange={(v) => setSetting('temperature', v)}
            format={(v) => v.toFixed(2)}
          />
          <ToggleRow
            icon={<Volume2 size={17} />}
            title="Jawab bol kar sunao"
            sub="Reply poora aane par auto-speak (jahan device TTS support kare)"
            on={settings.autoSpeak}
            onChange={(v) => setSetting('autoSpeak', v)}
          />
        </div>
      </Section>

      <Section title="Keys kahan rehti hain?">
        <div className="card">
          <p className="sub">
            {secureBackend
              ? 'API keys Android Keystore ke AES-256-GCM encrypted storage (VaniSecure) me rehti hain — WebView ke localStorage, logs ya cloud backup me kabhi nahi likhi jaatin. Har request sirf chune hue provider ko jaati hai (Gemini / Groq / OpenRouter).'
              : 'Browser preview aur tests me keys alag vault (vani.secrets.v1) me rehti hain. Android app me yehi keys automatically Android Keystore (AES-256-GCM) me encrypt hoti hain. App ke code me koi key hardcoded nahi hai.'}
          </p>
          <p className="tiny mt-2">
            Keys kabhi URL me nahi jaati — sirf provider ke request header me. Backup export me API keys by default shamil nahi hoti.
          </p>
          {!secretsReady && <p className="tiny mt-2 accent">Secure storage load ho raha hai…</p>}
        </div>
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Voice Engine ─────────────────────────── */

export function VoicePage() {
  const { data, setSetting, setFlag, setValue } = useApp();
  const { settings, flags, values } = data;
  const tts = useTts();
  const langPref = cleanVoiceLangPref(values['voice.lang']);
  const voiceLang = resolveVoiceLang(langPref);
  const savedVoice = typeof values['voice.ttsVoice'] === 'string' ? values['voice.ttsVoice'].trim() : '';
  const preferOffline = Boolean(flags['voice.preferOfflineStt']);
  const showTranscript = flags['voice.showTranscript'] !== false;
  const voiceIdleMs = idleTimeoutMs(values['beh.voiceIdle']);

  const [voices, setVoices] = useState<TtsVoice[]>([]);
  const [engineInfo, setEngineInfo] = useState<{ ready: boolean; engine?: string } | null>(null);
  const [voicesLoading, setVoicesLoading] = useState(true);
  const [voiceError, setVoiceError] = useState('');
  const [micHeard, setMicHeard] = useState('');
  const [sttMode, setSttMode] = useState<SttEngineMode>(() => loadSttMode());
  const [adapterCfg, setAdapterCfg] = useState<TtsAdapterConfig>(() => loadTtsAdapterConfig());
  const [ttsApiKey, setTtsApiKey] = useState('');
  const [ttsKeySaved, setTtsKeySaved] = useState(false);
  const [adapterNotice, setAdapterNotice] = useState('');
  const [testingRemote, setTestingRemote] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    void loadRemoteTtsApiKey().then((k) => {
      if (aliveRef.current) setTtsKeySaved(Boolean(k));
    }).catch(() => {});
  }, []);

  const updateAdapter = (patch: Partial<TtsAdapterConfig>) => {
    const next = saveTtsAdapterConfig(patch);
    setAdapterCfg(next);
    resetHybridTtsEngine();
  };

  const handleSaveTtsKey = async () => {
    try {
      await saveRemoteTtsApiKey(ttsApiKey);
      const saved = Boolean(ttsApiKey.trim());
      setTtsKeySaved(saved);
      setTtsApiKey('');
      resetHybridTtsEngine();
      setAdapterNotice(saved ? 'Optional TTS API key encrypted in secure storage.' : 'TTS API key removed.');
    } catch (err) {
      setAdapterNotice(err instanceof Error ? err.message : 'Key save failed.');
    }
  };

  const handleTestRemote = async () => {
    const valid = adapterCfg.mode === 'hunter-tts-lab'
      ? Boolean(normalizeBaseOrigin(adapterCfg.serverUrl))
      : Boolean(normalizeTtsEndpoint(adapterCfg.serverUrl));
    if (!valid) {
      setAdapterNotice('Valid http:// or https:// TTS server URL daalo.');
      return;
    }
    setTestingRemote(true);
    setAdapterNotice('');
    try {
      const key = ttsApiKey.trim() || await loadRemoteTtsApiKey().catch(() => '');
      const res = await testRemoteTtsEndpoint({ config: adapterCfg, apiKey: key });
      setAdapterNotice(res.ok ? `✓ ${res.message}` : `✗ ${res.message} (Android TTS fallback active)`);
    } finally {
      setTestingRemote(false);
    }
  };

  useEffect(() => {
    aliveRef.current = true;
    const engine = activeTtsEngine();
    setVoicesLoading(true);
    engine
      .init()
      .then((res) => {
        if (!aliveRef.current) return;
        setVoices(res.voices);
        setEngineInfo({ ready: res.ready, engine: res.engine });
        setVoicesLoading(false);
      })
      .catch((err: unknown) => {
        if (!aliveRef.current) return;
        setVoicesLoading(false);
        setEngineInfo({ ready: false });
        setVoiceError(err instanceof Error && err.message ? err.message : 'Voice list load nahi hui.');
      });
    return () => {
      aliveRef.current = false;
      stopSpeaking();
    };
  }, []);

  const mic = useDictation({
    lang: voiceLang,
    preferOffline,
    idleTimeoutMs: voiceIdleMs,
    onFinal: (text) => setMicHeard(text),
  });

  const startMicTest = () => {
    if (mic.listening) {
      mic.stop();
      return;
    }
    if (mic.state === 'error') mic.clearError();
    setMicHeard('');
    void mic.start();
  };

  const speakSample = () => {
    setVoiceError('');
    void speakText({
      text: `Haan babu, kaise ho aap? Main Vani hoon… batao na shona, ${settings.userName || 'jaanu'}, aaj kya karna hai?`,
      id: 'voice-preview',
      lang: voiceLang,
      rate: settings.ttsRate,
      pitch: settings.pitch,
      voice: savedVoice || undefined,
    }).catch((err: unknown) => {
      setVoiceError(err instanceof Error && err.message ? err.message : 'Awaaz shuru nahi ho payi.');
    });
  };

  const engineTitle =
    tts.engine === 'native' ? 'Native Android TextToSpeech' : tts.engine === 'web' ? 'Browser speechSynthesis' : 'TTS engine';
  const engineMissing = engineInfo !== null && !engineInfo.ready;
  const errorText = voiceError || tts.error;
  const voiceOptions = savedVoice && !voices.some((v) => v.id === savedVoice)
    ? [{ id: savedVoice, label: `${savedVoice} (saved)`, locale: '' }, ...voices]
    : voices;

  return (
    <SettingsPageShell title="Voice Engine">
      <VoiceEnginePicker />

      <div className="card text-center" style={{ background: 'linear-gradient(160deg, var(--accent-soft), transparent 70%)' }}>
        <div className="eyebrow">Awaaz ka jaadu</div>
        <div className="h-[52px] mt-3">
          <Waveform active={tts.speaking} bars={34} height={44} />
        </div>
        <p className="sub mt-2">
          {tts.speaking
            ? `Bol rahi hoon… (${engineTitle})`
            : engineMissing
              ? 'Is device par TTS engine nahi mila — Android Settings → Text-to-speech output check karo.'
              : tts.engine === 'native'
                ? 'Native Android voice taiyaar hai — preview chala ke suno.'
                : 'Browser preview voice — Android app me native TextToSpeech use hota hai.'}
        </p>
        <div className="flex gap-2 justify-center mt-3">
          <button type="button" className="btn btn-primary" onClick={speakSample}>
            <Volume2 size={17} /> {tts.speaking ? 'Dobara sun ke dekho' : 'Awaaz sun ke dekho'}
          </button>
          {tts.speaking && (
            <button type="button" className="btn" onClick={() => stopSpeaking()}>
              <Square size={14} /> Stop
            </button>
          )}
        </div>
        {errorText && <p className="tiny danger mt-2" role="alert">{errorText}</p>}
      </div>

      <Section title="Awaaz aur bhasha">
        <div className="list">
          <div className="px-4 py-3">
            <label htmlFor="voice-lang" className="text-[0.94rem] font-semibold block">Bhasha</label>
            <p className="text-[0.76rem] muted mt-0.5 leading-snug">Speech recognition aur TTS dono isi bhasha me chalenge.</p>
            <select
              id="voice-lang"
              className="input mt-2.5"
              value={langPref}
              onChange={(e) => setValue('voice.lang', e.target.value)}
              aria-label="Voice language"
            >
              {VOICE_LANGS.map((l) => (
                <option key={l.value} value={l.value}>{l.label} — {l.hint}</option>
              ))}
            </select>
          </div>
          <div className="px-4 py-3">
            <label htmlFor="voice-tts" className="text-[0.94rem] font-semibold block">TTS voice</label>
            <p className="text-[0.76rem] muted mt-0.5 leading-snug">
              {voicesLoading
                ? 'Engine se voices load ho rahi hain…'
                : voices.length > 0
                  ? `${voices.length} voices mili · ${engineTitle}`
                  : 'Engine ne voice list nahi di — bhasha ke hisaab se default voice use hogi.'}
            </p>
            <select
              id="voice-tts"
              className="input mt-2.5"
              value={savedVoice}
              onChange={(e) => setValue('voice.ttsVoice', e.target.value)}
              aria-label="TTS voice"
            >
              <option value="">Auto (bhasha ke hisaab se)</option>
              {voiceOptions.map((v) => (
                <option key={v.id} value={v.id}>{v.label}{v.network ? ' · net' : ''}</option>
              ))}
            </select>
          </div>
          <ToggleRow
            icon={<Mic size={17} />}
            title="On-device speech recognition"
            sub="Android 13+ par bina network STT try karo (device par engine ho to)"
            on={preferOffline}
            onChange={(v) => setFlag('voice.preferOfflineStt', v)}
          />
          <ToggleRow
            icon={<Layers size={17} />}
            title="Live transcript dikhao"
            sub="Bolte waqt shabd orb ke neeche dikhein"
            on={showTranscript}
            onChange={(v) => setFlag('voice.showTranscript', v)}
          />
        </div>
      </Section>

      <Section title="Mic test">
        <div className="card">
          <div className="flex items-center gap-3 justify-between">
            <div className="min-w-0">
              <div className="font-semibold text-[0.94rem]">Live mic test</div>
              <p className="tiny mt-0.5 leading-snug">Mic kholo aur kuch bolo — asli transcript aur waveform yahin dikhega.</p>
            </div>
            <button
              type="button"
              className={`btn btn-sm shrink-0 ${mic.listening ? '' : 'btn-primary'}`}
              onClick={startMicTest}
              aria-label={mic.listening ? 'Stop mic test' : 'Mic test karo'}
            >
              {mic.listening ? <><Square size={13} /> Stop</> : <><Mic size={14} /> Mic test karo</>}
            </button>
          </div>
          <div className="mt-3 h-10">
            <Waveform active={mic.listening} level={mic.listening ? mic.rms : null} bars={30} height={38} />
          </div>
          {mic.listening && (
            <p className="text-[0.86rem] mt-2" aria-live="polite" data-testid="mic-test-live">
              {mic.partial ? `“${mic.partial}”` : mic.state === 'stopping' ? 'Ruk rahi hoon…' : 'Sun rahi hoon…'}
            </p>
          )}
          {!mic.listening && micHeard && (
            <p className="text-[0.86rem] mt-2" data-testid="mic-test-result">Suna: “{micHeard}”</p>
          )}
          {mic.error && <p className="tiny danger mt-2" role="alert">{mic.error}</p>}
        </div>
      </Section>

      <Section title="Wake word">
        <div className="list">
          <ToggleRow
            icon={<Mic size={17} />}
            title="Wake word listening"
            sub="“Hey Vani” bolne par khud sunna shuru kare"
            on={settings.wakeEnabled}
            onChange={(v) => setSetting('wakeEnabled', v)}
          />
          <div className="px-4 py-3">
            <label htmlFor="wake-word" className="text-[0.94rem] font-semibold block">Wake phrase</label>
            <p className="text-[0.76rem] muted mt-0.5 leading-snug">Chhota aur clear phrase best rehta hai.</p>
            <input
              id="wake-word"
              className="input mt-2.5"
              value={settings.wakeWord}
              onChange={(e) => setSetting('wakeWord', e.target.value)}
              placeholder="Hey Vani"
              maxLength={24}
              autoComplete="off"
            />
          </div>
          <ToggleRow
            icon={<Sparkles size={17} />}
            title="Wake beep"
            sub="Wake word sunte hi halka beep"
            on={flags['voice.wakeBeep'] !== false}
            onChange={(v) => setFlag('voice.wakeBeep', v)}
          />
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[0.9rem] font-semibold">Hey Vani Recording Studio</div>
              <p className="text-[0.74rem] muted leading-snug">Phone par WAV record karo, Colab ZIP export karo, ya trained <code>model.tflite</code> import karo.</p>
            </div>
            <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={() => { window.location.hash = '#/wakeword-studio'; }}>
              Open Studio
            </button>
          </div>
        </div>
        <p className="tiny mt-2 px-1 leading-snug">
          Foreground wake listening uses SpeechRecognizer while Home is open. Background mode uses VaniForegroundService with live Silero VAD + DTLN-AEC; a dedicated trained “Hey Vani” neural wake-word .tflite model is still pending.
        </p>
      </Section>

      <Section title="STT Engine (Online / Offline Vosk)" hint="Auto-fallback if pack missing">
        <div className="card grid gap-2">
          <div className="flex flex-wrap gap-2">
            {([
              { id: 'android-speech', label: 'Android SpeechRecognizer' },
              { id: 'vosk-offline', label: 'Offline Vosk (HI / EN-IN)' },
            ] as { id: SttEngineMode; label: string }[]).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="chip"
                data-active={sttMode === opt.id}
                onClick={() => {
                  saveSttMode(opt.id);
                  setSttMode(opt.id);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="tiny leading-snug">
            Offline Vosk uses downloaded HI/EN-IN packs on Android with zero cloud APIs. If the requested language pack is not extracted yet, Vani falls back cleanly to Android SpeechRecognizer.
          </p>
        </div>
      </Section>

      <Section title="Modular TTS Adapter (System / Hunter Bridge)" hint="Zero hardcoded keys · auto-fallback">
        <div className="card grid gap-3">
          <div className="flex flex-wrap gap-2">
            {([
              { id: 'android-system', label: 'Android System TTS' },
              { id: 'sherpa-piper-offline', label: 'Offline Piper (Sherpa)' },
              { id: 'openai-compat-server', label: 'OpenAI /v1 Bridge' },
              { id: 'hunter-tts-lab', label: 'Hunter TTS Lab API' },
            ] as { id: TtsAdapterMode; label: string }[]).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="chip"
                data-active={adapterCfg.mode === opt.id}
                onClick={() => updateAdapter({ mode: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {getHybridTtsStatus()?.lastFallbackReason && (
            <div className="tiny" style={{ color: 'var(--warn)' }}>
              Fallback active: {getHybridTtsStatus()?.lastFallbackReason}
            </div>
          )}
          {adapterCfg.mode === 'sherpa-piper-offline' && (
            <div className="grid gap-2">
              <select
                className="input"
                value={adapterCfg.neuralVoiceId || 'piper_hi_priyamvada_int8'}
                onChange={(e) => updateAdapter({ neuralVoiceId: e.target.value as OfflineNeuralVoiceId })}
                aria-label="Offline Piper voice pack"
              >
                <option value="piper_hi_priyamvada_int8">Hindi Female — Priyamvada int8 (20.1 MB MIT)</option>
                <option value="piper_hi_pratham_int8">Hindi Male — Pratham int8 (20.0 MB MIT)</option>
                <option value="piper_en_lessac_int8">English — Lessac int8 (20.0 MB MIT)</option>
              </select>
              <ToggleRow
                icon={<Globe size={17} />}
                title="Auto-switch Hindi / English voice"
                sub="English text par extracted Lessac pack, Devanagari/Hinglish par Hindi pack use kare."
                on={adapterCfg.autoSwitchNeuralLang !== false}
                onChange={(v) => updateAdapter({ autoSwitchNeuralLang: v })}
              />
              <div className="tiny">
                Download &amp; extract voice pack in Settings → Voice Models / Ultra Features. Supports Pause, Resume, queued streaming, and AudioFocus ducking. Falls back to Android System TTS if not extracted or low-RAM.
              </div>
            </div>
          )}
          {adapterCfg.mode !== 'android-system' && adapterCfg.mode !== 'sherpa-piper-offline' && (
            <div className="grid gap-2">
              <input
                className="input"
                value={adapterCfg.serverUrl}
                onChange={(e) => updateAdapter({ serverUrl: e.target.value })}
                placeholder={adapterCfg.mode === 'hunter-tts-lab' ? 'https://your-pc.tailnet.ts.net:8443 (HTTPS Hunter Bridge)' : 'https://your-pc:8443 (OpenAI /v1/audio/speech)'}
                aria-label="Custom TTS server URL"
                autoComplete="off"
              />
              <div className={adapterCfg.mode === 'hunter-tts-lab' ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                <input
                  className="input"
                  value={adapterCfg.model}
                  onChange={(e) => updateAdapter({ model: e.target.value })}
                  placeholder="voxcpm2 / chatterbox"
                  aria-label="Custom TTS model"
                />
                <input
                  className="input"
                  value={adapterCfg.voice}
                  onChange={(e) => updateAdapter({ voice: e.target.value })}
                  placeholder="voice id"
                  aria-label="Custom TTS voice"
                />
                {adapterCfg.mode === 'hunter-tts-lab' && (
                  <input
                    className="input"
                    value={adapterCfg.language || 'hi'}
                    onChange={(e) => updateAdapter({ language: e.target.value })}
                    placeholder="hi / en"
                    aria-label="Hunter TTS language"
                  />
                )}
              </div>
              <div className="flex gap-2">
                <input
                  className="input flex-1"
                  type="password"
                  value={ttsApiKey}
                  onChange={(e) => setTtsApiKey(e.target.value)}
                  placeholder={ttsKeySaved ? 'Key saved in Keystore (replace or clear)' : 'Optional Bearer API key'}
                  aria-label="Optional TTS API key"
                />
                <button type="button" className="btn btn-sm shrink-0" onClick={() => void handleSaveTtsKey()}>
                  {ttsApiKey.trim() ? 'Save Key' : ttsKeySaved ? 'Clear Key' : 'Save'}
                </button>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button type="button" className="btn btn-sm btn-primary" disabled={testingRemote} onClick={() => void handleTestRemote()}>
                  {testingRemote ? 'Testing…' : 'Test Server'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => updateAdapter({ autoFallback: !adapterCfg.autoFallback })}>
                  Auto-fallback: {adapterCfg.autoFallback ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}
          {adapterNotice && <div className="tiny font-mono">{adapterNotice}</div>}
          <div className="grid gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            {TTS_ADAPTER_CATALOG.map((eng) => (
              <div key={eng.id} className="tiny flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong>{eng.name}</strong> <span className="muted">({eng.license})</span>
                  <div className="muted leading-snug">{eng.note}</div>
                </div>
                <span className="pill shrink-0" style={{ fontSize: '0.58rem' }}>{eng.status}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Conversation flow">
        <div className="list">
          <ToggleRow icon={<RotateCcw size={17} />} title="Continuous listening" sub="Jawab ke baad bhi sunti rahe" on={settings.continuous} onChange={(v) => setSetting('continuous', v)} />
          <ToggleRow icon={<Mic size={17} />} title="Barge-in" sub="Bolte-bolte beech me bolo to ruk jaye" on={settings.bargeIn} onChange={(v) => setSetting('bargeIn', v)} />
          <SliderRow title="Speech rate" value={settings.ttsRate} min={0.6} max={1.6} step={0.05} onChange={(v) => setSetting('ttsRate', v)} format={(v) => `${v.toFixed(2)}x`} />
          <SliderRow title="Pitch" value={settings.pitch} min={0.6} max={1.5} step={0.05} onChange={(v) => setSetting('pitch', v)} format={(v) => v.toFixed(2)} />
          <SliderRow
            title="Voice idle timeout"
            sub="Kitni der chup rehne par listening band ho"
            value={Number(data.values['beh.voiceIdle'] ?? 12)}
            min={4}
            max={40}
            step={1}
            onChange={(v) => setValue('beh.voiceIdle', v)}
            format={(v) => `${v}s`}
          />
        </div>
      </Section>

      <Section title="Audio routing (advanced)">
        <p className="tiny px-1 mb-2 leading-snug">
          Real-time DTLN-AEC, Silero VAD, AudioFocus and Bluetooth route detection live in VaniAudioEnginePlugin; these toggles tune voice preferences and low-latency streaming.
        </p>
        <div className="list">
          <ToggleRow icon={<Volume2 size={17} />} title="Echo cancellation" sub="Speaker par jab Vani bole to khud ko na suno" on={Boolean(flags['voice.echoCancel'])} onChange={(v) => setFlag('voice.echoCancel', v)} />
          <ToggleRow icon={<Mic size={17} />} title="Bluetooth mic prefer karo" sub="Earbuds judne par unhi ka mic use karo" on={Boolean(flags['voice.btMic'])} onChange={(v) => setFlag('voice.btMic', v)} />
          <ToggleRow icon={<Volume2 size={17} />} title="Earpiece se sunao" sub="Public place me privacy ke liye" on={Boolean(flags['voice.earpiece'])} onChange={(v) => setFlag('voice.earpiece', v)} />
          <ToggleRow icon={<Sparkles size={17} />} title="Low latency mode" sub="Streaming shuru hote hi bolna shuru" on={Boolean(flags['voice.lowLatency'])} onChange={(v) => setFlag('voice.lowLatency', v)} />
        </div>
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Memory ─────────────────────────── */

const MEMORY_TAGS = [
  { id: 'preference', label: 'Preference' },
  { id: 'date', label: 'Date' },
  { id: 'person', label: 'Person' },
  { id: 'note', label: 'Note' },
];

export function MemoryPage() {
  const { data, dispatch } = useApp();
  const [text, setText] = useState('');
  const [tag, setTag] = useState('note');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editTag, setEditTag] = useState('note');
  const [memNotice, setMemNotice] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const add = () => {
    const t = text.trim();
    if (!t) return;
    dispatch({ type: 'ADD_MEMORY', note: { id: makeId('mem'), text: t, tag, createdAt: Date.now() } });
    setText('');
  };

  const startEdit = (id: string, currentText: string, currentTag: string) => {
    setEditingId(id);
    setEditText(currentText);
    setEditTag(currentTag);
  };

  const commitEdit = () => {
    if (!editingId || !editText.trim()) return;
    dispatch({ type: 'UPDATE_MEMORY', id: editingId, text: editText.trim(), tag: editTag });
    setEditingId(null);
    setMemNotice('Memory updated.');
  };

  const exportJson = async () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), memories: data.memories }, null, 2);
    try {
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vani-memories.json';
      a.click();
      URL.revokeObjectURL(url);
      setMemNotice(`Exported ${data.memories.length} memories (vani-memories.json).`);
    } catch {
      try {
        await navigator.clipboard.writeText(payload);
        setMemNotice('Copied memories JSON to clipboard.');
      } catch {
        setMemNotice('Export unavailable on this platform.');
      }
    }
  };

  return (
    <SettingsPageShell title="Memory">
      <div className="card" style={{ background: 'linear-gradient(150deg, var(--accent-soft), transparent 70%)' }}>
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <Database size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[1.02rem] font-bold">{data.memories.length} yaadein saved</div>
            <p className="tiny mt-0.5 leading-snug">Vani inhe baaton ke dauraan yaad rakhti hai. Tum kabhi bhi delete kar sakte ho.</p>
          </div>
        </div>
      </div>

      <Section title="Nayi yaad jodo">
        <div className="card">
          <div className="flex gap-2">
            <input
              className="input flex-1"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
              placeholder="e.g. Mujhe garmi pasand nahi, thanda zyada"
              maxLength={140}
              aria-label="New memory"
            />
            <button type="button" className="btn btn-primary" onClick={add} disabled={!text.trim()} aria-label="Add memory">
              <Plus size={18} />
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {MEMORY_TAGS.map((t) => (
              <button key={t.id} type="button" className="chip" data-active={tag === t.id} onClick={() => setTag(t.id)} style={{ padding: '6px 11px', fontSize: '0.74rem' }}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section
        title="Saved yaadein"
        action={
          data.memories.length > 0 ? (
            <div className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 8px' }} onClick={() => void exportJson()}>
                Export JSON
              </button>
              <button type="button" className="btn btn-ghost btn-sm danger" style={{ height: 30, padding: '0 8px' }} onClick={() => setConfirmClear(true)}>
                <Trash2 size={13} /> Sab bhula do
              </button>
            </div>
          ) : undefined
        }
      >
        {memNotice && <div className="tiny mb-2 px-1" style={{ color: 'var(--accent)' }}>{memNotice}</div>}
        {data.memories.length === 0 ? (
          <div className="card text-center py-7">
            <p className="sub">Abhi koi yaad nahi hai. Upar se pehli yaad jodo.</p>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {data.memories.map((m) => (
              <div key={m.id} className="card card-tight flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  {editingId === m.id ? (
                    <div className="grid gap-2">
                      <input
                        className="input"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        maxLength={140}
                        aria-label="Edit memory text"
                      />
                      <div className="flex flex-wrap gap-1.5 items-center">
                        {MEMORY_TAGS.map((t) => (
                          <button key={t.id} type="button" className="chip" data-active={editTag === t.id} onClick={() => setEditTag(t.id)} style={{ padding: '4px 9px', fontSize: '0.68rem' }}>
                            {t.label}
                          </button>
                        ))}
                        <button type="button" className="btn btn-sm btn-primary ml-auto" onClick={commitEdit}>Save</button>
                        <button type="button" className="btn btn-sm" onClick={() => setEditingId(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-[0.9rem] leading-snug" style={{ wordBreak: 'break-word' }}>{m.text}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="pill pill-accent" style={{ padding: '2px 8px', fontSize: '0.62rem', textTransform: 'capitalize' }}>{m.tag}</span>
                        <span className="tiny">{new Date(m.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                      </div>
                    </>
                  )}
                </div>
                {editingId !== m.id && (
                  <div className="flex gap-1 shrink-0">
                    <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => startEdit(m.id, m.text, m.tag)} aria-label="Edit memory">
                      <Save size={14} />
                    </button>
                    <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => dispatch({ type: 'DELETE_MEMORY', id: m.id })} aria-label="Delete memory">
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Sheet open={confirmClear} onClose={() => setConfirmClear(false)} title="Saari yaadein delete karni hain?">
        <p className="sub">Vani sab kuch bhool jayegi — wapas nahi aayega.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" className="btn flex-1" onClick={() => setConfirmClear(false)}>Rehne do</button>
          <button type="button" className="btn btn-danger flex-1" onClick={() => { dispatch({ type: 'CLEAR_MEMORY' }); setConfirmClear(false); }}>
            <Trash2 size={16} /> Haan, bhula do
          </button>
        </div>
      </Sheet>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Sub-agents ─────────────────────────── */

export function AgentsPage() {
  const { data, setAgent, setFlag } = useApp();
  const total = AGENTS.length;
  const enabled = AGENTS.filter((a) => data.agents[a.id] !== false).length;

  const setAll = (v: boolean) => AGENTS.forEach((a) => setAgent(a.id, v));

  return (
    <SettingsPageShell title="Sub-agents">
      <div className="card">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <WandSparkles size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[1.02rem] font-bold">{enabled} of {total} agents on</div>
            <p className="tiny mt-0.5">Vani kaam ke hisaab se sahi specialist chunti hai. Off karo to wo use nahi hoga.</p>
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <button type="button" className="btn btn-sm flex-1" onClick={() => setAll(true)}>Sab on karo</button>
          <button type="button" className="btn btn-sm flex-1" onClick={() => setAll(false)}>Sab off karo</button>
        </div>
      </div>

      {AGENT_GROUPS.map((g) => {
        const list = AGENTS.filter((a) => a.group === g.id);
        return (
          <Section key={g.id} title={g.label} hint={g.blurb}>
            <div className="list">
              {list.map((a) => {
                const on = data.agents[a.id] !== false;
                return (
                  <ToggleRow
                    key={a.id}
                    icon={<span className="font-mono text-[0.72rem] font-bold">{a.name.slice(0, 2).toUpperCase()}</span>}
                    title={a.name}
                    sub={a.blurb}
                    on={on}
                    onChange={(v) => setAgent(a.id, v)}
                  />
                );
              })}
            </div>
          </Section>
        );
      })}

      <Section title="Tools">
        <div className="list">
          <ToggleRow
            icon={<Wrench size={17} />}
            title="AI tool calling"
            sub="Vani chat me real tools chala sake — phone status, volume, ringer, reminders, weather, memory, flashcards"
            on={data.flags['tools.enabled'] !== false}
            onChange={(v) => setFlag('tools.enabled', v)}
          />
        </div>
      </Section>

      <p className="tiny mt-4 px-1">
        Chat me Vani sirf on kiye hue agents ke tools use karti hai — phone (volume, ringer, media, apps), music, reminder, weather, memory aur study.
        Calls, SMS aur notification reading abhi nahi hain, isliye Vani unke liye saaf mana karti hai.
      </p>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Appearance ─────────────────────────── */

export function AppearancePage() {
  const { data, setSetting, setFlag, setValue } = useApp();
  const { settings, flags, values } = data;
  const [previewState, setPreviewState] = useState<OrbState>('idle');
  const currentTheme = getTheme(settings.theme);
  const currentOrb = ORB_STYLES.find((o) => o.id === settings.orbStyle) ?? ORB_STYLES[0];
  const states: OrbState[] = ['idle', 'listening', 'thinking', 'speaking'];

  const previewLabel = useMemo(() => states.find((s) => s === previewState) ?? 'idle', [previewState]);
  const characterMode = typeof values['appearance.characterMode'] === 'string' ? values['appearance.characterMode'] : 'portrait';

  return (
    <SettingsPageShell title="Appearance">
      <Section title="Vani kaisi dikhe" hint="Home par Portrait, Orb ya 3D character chuno">
        <div className="grid gap-2">
          {([
            { id: 'portrait', title: 'Portrait (Vani)', sub: 'Vani companion portrait glow stage ke saath' },
            { id: 'orb', title: 'Orb', sub: 'Chamakta orb, tumhare chune hue style aur colour me' },
            { id: '3d', title: '3D character', sub: 'Animated 3D-shaded human bust / custom .glb avatar' },
          ] as const).map((opt) => {
            const active = characterMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={active ? 'radio-card-active' : 'radio-card'}
                onClick={() => {
                  setValue('appearance.characterMode', opt.id);
                  setFlag('ui.avatar3d', opt.id === '3d');
                }}
                aria-pressed={active}
              >
                <div className="min-w-0">
                  <div className="font-extrabold text-[0.95rem]">{opt.title}</div>
                  <div className="tiny mt-0.5" style={{ color: active ? 'rgba(255,255,255,0.88)' : undefined }}>{opt.sub}</div>
                </div>
                <span className="radio-dot shrink-0">{active && <Check size={13} />}</span>
              </button>
            );
          })}
        </div>
      </Section>

      {/* live preview */}
      <div className="card text-center overflow-hidden" style={{ background: 'linear-gradient(170deg, var(--accent-soft), transparent 65%)' }}>
        <div className="mx-auto" style={{ width: 196, height: 196 }}>
          <Orb styleId={settings.orbStyle} state={previewState} size={196} intensity={1.05} />
        </div>
        <div className="font-bold text-[1rem] -mt-1">{currentOrb.name}</div>
        <div className="tiny mt-0.5">{currentTheme.name} theme · {Math.round(settings.scale * 100)}% text</div>
        <div className="flex justify-center gap-1.5 mt-3">
          {states.map((s) => (
            <button
              key={s}
              type="button"
              className="chip"
              data-active={previewState === s}
              onClick={() => setPreviewState(s)}
              style={{ padding: '5px 11px', fontSize: '0.72rem', textTransform: 'capitalize' }}
            >
              {previewLabel === s ? s : s}
            </button>
          ))}
        </div>
      </div>

      <Section title="Theme" hint="12 original looks — Frost default, Amethyst Glass & Cyber bhi available">
        <div className="grid grid-cols-2 gap-2.5">
          {THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className="card card-tight text-left"
                onClick={() => setSetting('theme', t.id)}
                style={{ borderColor: active ? 'var(--accent)' : undefined, cursor: 'pointer', padding: 10 }}
                aria-pressed={active}
              >
                <div className="h-[52px] rounded-[10px] relative overflow-hidden mb-2" style={{ background: t.swatch[0], border: '1px solid rgba(255,255,255,0.08)' }}>
                  <span className="absolute rounded-full" style={{ width: 52, height: 52, right: -8, top: -8, background: t.swatch[1], opacity: 0.9 }} />
                  <span className="absolute rounded-full" style={{ width: 26, height: 26, left: 10, bottom: 10, background: t.swatch[2], boxShadow: `0 0 22px ${t.swatch[2]}` }} />
                  <span className="absolute rounded-full" style={{ width: 10, height: 10, right: 14, bottom: 12, background: t.swatch[2], opacity: 0.7 }} />
                  {active && (
                    <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full grid place-items-center" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
                      <Check size={12} />
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[0.88rem] truncate">{t.name}</span>
                  <span className="tiny font-mono uppercase" style={{ fontSize: '0.58rem', letterSpacing: '0.08em' }}>{t.mode}</span>
                </div>
                <p className="tiny mt-0.5 leading-snug" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.blurb}</p>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Orb style" hint="8 canvas styles — states par react karte hain">
        <div className="grid grid-cols-2 gap-2.5">
          {ORB_STYLES.map((s) => {
            const active = settings.orbStyle === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className="card card-tight text-center"
                onClick={() => setSetting('orbStyle', s.id as OrbStyleId)}
                style={{ borderColor: active ? 'var(--accent)' : undefined, background: active ? 'var(--accent-soft)' : undefined, cursor: 'pointer', padding: '8px 8px 10px' }}
                aria-pressed={active}
              >
                <div className="mx-auto" style={{ width: 104, height: 104 }}>
                  <Orb styleId={s.id} state={previewState} size={104} intensity={1.12} ariaLabel={`${s.name} preview`} />
                </div>
                <div className="font-semibold text-[0.86rem] flex items-center justify-center gap-1.5">
                  {s.name} {active && <Check size={13} className="accent" />}
                </div>
                <div className="tiny mt-0.5 leading-snug">{s.accentHint}</div>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Orb tint" hint="Sirf pehla rang badalta hai; baaki theme se aate hain">
        <div className="flex flex-wrap gap-2.5">
          {TINTS.map((t) => {
            const active = settings.orbTint === t.hex;
            const swatch = t.hex ?? currentTheme.orb[0];
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => setSetting('orbTint', t.hex)}
                className="flex items-center gap-2 pr-3 pl-1.5 py-1.5 rounded-full"
                style={{
                  border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                  background: active ? 'var(--accent-soft)' : 'var(--surface)',
                  color: 'var(--text)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                }}
                aria-pressed={active}
              >
                <span className="w-5 h-5 rounded-full" style={{ background: swatch, boxShadow: `0 0 10px ${swatch}` }} />
                {t.name}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Typography & shape">
        <div className="card">
          <div className="eyebrow mb-2">Font</div>
          <Segmented<FontChoice>
            options={FONTS.map((f) => ({ id: f.id, label: f.name }))}
            value={settings.font}
            onChange={(v) => setSetting('font', v)}
          />
          <p className="tiny mt-2">{FONTS.find((f) => f.id === settings.font)?.blurb}</p>
        </div>
        <div className="list mt-3">
          <SliderRow title="Text size" value={settings.scale} min={0.86} max={1.25} step={0.02} onChange={(v) => setSetting('scale', Math.round(v * 100) / 100)} format={(v) => `${Math.round(v * 100)}%`} />
          <SliderRow title="Corner roundness" value={settings.radius} min={8} max={28} step={1} onChange={(v) => setSetting('radius', v)} format={(v) => `${v}px`} />
        </div>
      </Section>

      <Section title="Motion & effects">
        <div className="list">
          <ToggleRow icon={<Sparkles size={17} />} title="Reduce motion" sub="Orb static frame par ruk jayega, animations halke" on={settings.reduceMotion} onChange={(v) => setSetting('reduceMotion', v)} />
          <ToggleRow icon={<Palette size={17} />} title="Edge glow" sub="Screen ke kinaron par accent glow" on={Boolean(flags['appearance.edgeGlow'])} onChange={(v) => setFlag('appearance.edgeGlow', v)} />
          <ToggleRow icon={<Layers size={17} />} title="Floating orb" sub="Doosri apps ke upar chhota orb (Phase 2)" on={Boolean(flags['appearance.floatingOrb'])} onChange={(v) => setFlag('appearance.floatingOrb', v)} />
          <ToggleRow icon={<Sparkles size={17} />} title="HUD grid" sub="Background me halka dotted grid" on={Boolean(flags['appearance.hudGrid'])} onChange={(v) => setFlag('appearance.hudGrid', v)} />
          <SliderRow title="Glow intensity" value={Number(values['appearance.glowIntensity'] ?? 65)} min={0} max={100} step={5} onChange={(v) => setValue('appearance.glowIntensity', v)} format={(v) => `${v}%`} />
        </div>
      </Section>
    </SettingsPageShell>
  );
}
