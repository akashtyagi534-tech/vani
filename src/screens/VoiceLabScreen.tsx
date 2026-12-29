import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  Cpu,
  Download,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { Section, TopBar } from '../ui/kit';
import { vaniCore } from '../lib/core';
import {
  MAYA_VOICE_PRESETS,
  VOICE_GUIDE_CLIPS,
  getVoiceGuideUrl,
  loadSelectedMayaVoiceId,
  playMayaAudioUrl,
  saveSelectedMayaVoiceId,
  stopMayaAudioPreview,
  type MayaPersonaGroup,
  type VoiceGuideLang,
} from '../lib/voice/mayaVoices';
import {
  MAX_SCRIPT_CHARS,
  VOICE_LAB_MODEL_LIST,
  addVoiceReference,
  assessAndroidDevice,
  deleteVoiceReference,
  detectScriptPreference,
  formatBytesGb,
  languageName,
  loadVoiceLibrary,
  pieceCharsFor,
  speaksLanguage,
  splitScript,
  type VoiceLabModelId,
  type VoiceLabReference,
} from '../lib/voiceLab';

const LANGUAGE_CHOICES = ['hi', 'en', 'bn', 'ta', 'te', 'mr', 'gu', 'pa', 'ur', 'ar', 'ja'] as const;

export function VoiceLabScreen() {
  const [modelId, setModelId] = useState<VoiceLabModelId>('voxcpm2');
  const [language, setLanguage] = useState<string>('hi');
  const [allowOmniNonCommercial, setAllowOmniNonCommercial] = useState(false);
  const [script, setScript] = useState('');
  const [pcBridgeUrl, setPcBridgeUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [autoFallback, setAutoFallback] = useState(true);

  const [voices, setVoices] = useState<VoiceLabReference[]>(() => loadVoiceLibrary());
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [voiceName, setVoiceName] = useState('');
  const [voiceConsent, setVoiceConsent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [notice, setNotice] = useState('');
  const [errorText, setErrorText] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [downloadName, setDownloadName] = useState('voice-lab.wav');
  const [mayaGroup, setMayaGroup] = useState<MayaPersonaGroup>('maya');
  const [selectedMayaVoice, setSelectedMayaVoice] = useState<string>(() => loadSelectedMayaVoiceId());
  const [guideLang, setGuideLang] = useState<VoiceGuideLang>('hi');

  const abortRef = useRef<AbortController | null>(null);
  const audioUrlRef = useRef<string>('');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopMayaAudioPreview();
      void vaniCore.voice.release();
      if (audioUrlRef.current && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const chunks = useMemo(() => splitScript(script, pieceCharsFor(language)), [script, language]);
  const scriptHint = useMemo(() => detectScriptPreference(script, language), [script, language]);
  const feasibility = useMemo(
    () => assessAndroidDevice({ hasPcBridge: Boolean(pcBridgeUrl.trim()), hasPiperOfflinePack: false }),
    [pcBridgeUrl],
  );

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    if (!speaksLanguage(modelId, nextLang)) {
      if (speaksLanguage('voxcpm2', nextLang)) setModelId('voxcpm2');
      else if (speaksLanguage('chatterbox', nextLang)) setModelId('chatterbox');
      else if (allowOmniNonCommercial && speaksLanguage('omnivoice', nextLang)) setModelId('omnivoice');
    }
  };

  const handleAddWav = async (file: File | null) => {
    if (!file) return;
    setErrorText('');
    setNotice('');
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const entry = addVoiceReference({
        name: voiceName.trim() || file.name.replace(/\.wav$/i, ''),
        wavBytes: buf,
        consentConfirmed: voiceConsent,
      });
      setVoices(loadVoiceLibrary());
      setSelectedVoiceId(entry.id);
      setVoiceName('');
      setNotice(`Saved consented reference "${entry.name}" (${entry.durationSeconds}s, ${entry.sampleRate} Hz).`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not add reference WAV.');
    }
  };

  const handleDeleteVoice = (id: string) => {
    const next = deleteVoiceReference(id);
    setVoices(next);
    if (selectedVoiceId === id) setSelectedVoiceId('');
  };

  const clearAudioUrl = () => {
    if (audioUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }
    setAudioUrl('');
  };

  const handleGenerate = async () => {
    setErrorText('');
    setNotice('');
    clearAudioUrl();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setProgressText('Starting…');
    try {
      const result = await vaniCore.voice.generateClonedOrFallback({
        text: script,
        modelId,
        language,
        voiceId: selectedVoiceId,
        allowNonCommercialOmniVoice: allowOmniNonCommercial,
        pcBridgeUrl,
        apiToken,
        autoFallbackToVaniTts: autoFallback,
        signal: controller.signal,
        onProgress: (p) => setProgressText(`${p.status} (${p.completed}/${p.total})`),
      });
      if (result.backendUsed === 'hunter-pc-bridge') {
        const blobBytes = new Uint8Array(result.wav);
        const blob = new Blob([blobBytes], { type: 'audio/wav' });
        if (typeof URL.createObjectURL === 'function') {
          const nextUrl = URL.createObjectURL(blob);
          audioUrlRef.current = nextUrl;
          setAudioUrl(nextUrl);
        }
        setDownloadName(result.downloadFilename);
        setNotice(
          `Generated ${result.durationSeconds}s audio in ${result.chunks} chunk(s) via PC Bridge (${result.sampleRate} Hz).` +
            (result.cleartextWarning ? ` ${result.cleartextWarning}` : ''),
        );
      } else {
        setNotice(`${result.fallbackReason} (locale=${result.locale}, engine=${result.engineKind}).`);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(false);
      setProgressText('');
      abortRef.current = null;
    }
  };

  return (
    <div className="screen pb-10">
      <TopBar title="Vani Voice Lab" />

      <div className="card tiny mb-3 flex items-start gap-2" style={{ color: 'var(--warn)' }}>
        <ShieldAlert size={16} className="shrink-0 mt-0.5" />
        <span>
          <strong>Voice Cloning Lab ≠ Wake-Word Detection.</strong> Voice Lab generates TTS/cloned speech via an optional host PC bridge (or Vani Piper/System TTS fallback). Wake-word detection stays isolated in Hey Vani Studio.
        </span>
      </div>

      <Section title="0. Maya Extracted Voice Pack (43 Previews + 39 Guides)" hint="2.3 MB · CC-BY-4.0 / supplied pack">
        <div className="card grid gap-2.5">
          <div className="tiny muted">
            Active preset: <strong className="font-mono">{selectedMayaVoice}</strong> — previews play the real extracted `.ogg` clips from your supplied Maya v5.2.83 archive and apply matching pitch/rate prosody to Vani speech.
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {([
              { id: 'maya', label: 'Maya (13)' },
              { id: 'friday', label: 'Friday (13)' },
              { id: 'venom', label: 'Venom (17)' },
            ] as const).map((g) => (
              <button key={g.id} type="button" className="chip" data-active={mayaGroup === g.id} onClick={() => setMayaGroup(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
            {MAYA_VOICE_PRESETS.filter((v) => v.group === mayaGroup).map((v) => (
              <div key={v.id} className="flex items-center gap-1">
                <button
                  type="button"
                  className="chip flex-1 justify-start truncate tiny"
                  data-active={selectedMayaVoice === v.id}
                  onClick={() => {
                    saveSelectedMayaVoiceId(v.id);
                    setSelectedMayaVoice(v.id);
                    setNotice(`Selected ${v.label} (pitch=${v.pitch}, rate=${v.rate}).`);
                  }}
                >
                  {v.voiceName}
                </button>
                <button
                  type="button"
                  className="icon-btn shrink-0"
                  style={{ width: 28, height: 28 }}
                  aria-label={`Preview ${v.label}`}
                  onClick={() => void playMayaAudioUrl(v.url)}
                >
                  <Volume2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[var(--border)]">
            <span className="tiny font-semibold">Voice Guidance Clips:</span>
            <div className="flex gap-1">
              {(['hi', 'en', 'bn'] as const).map((lg) => (
                <button key={lg} type="button" className="chip tiny" data-active={guideLang === lg} onClick={() => setGuideLang(lg)}>
                  {lg.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {VOICE_GUIDE_CLIPS.map((clip) => (
              <button
                key={clip}
                type="button"
                className="chip tiny"
                onClick={() => void playMayaAudioUrl(getVoiceGuideUrl(guideLang, clip))}
              >
                {clip}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Android Hardware Reality" hint="No fake on-device claims">
        <div className="card grid gap-2 tiny">
          <div className="flex items-center gap-2 font-semibold">
            <Cpu size={15} className="accent shrink-0" />
            <span>{feasibility.headline}</span>
          </div>
          <p className="muted leading-snug">{feasibility.reasons[0]}</p>
        </div>
      </Section>

      <Section title="1. Language & Script">
        <div className="card grid gap-2.5">
          <div className="flex gap-1.5 flex-wrap">
            {LANGUAGE_CHOICES.map((code) => (
              <button
                key={code}
                type="button"
                className="chip"
                data-active={language === code}
                onClick={() => handleLanguageChange(code)}
              >
                {languageName(code)}
              </button>
            ))}
          </div>
          <div className="tiny muted">
            Suggestion: <strong>{scriptHint.suggestedModel}</strong> — {scriptHint.reason}
          </div>
        </div>
      </Section>

      <Section title="2. Model Selection" hint="Zero weights bundled in APK">
        <div className="grid gap-2">
          <label className="card card-tight flex items-start gap-2 tiny cursor-pointer">
            <input
              type="checkbox"
              checked={allowOmniNonCommercial}
              onChange={(e) => {
                setAllowOmniNonCommercial(e.target.checked);
                if (!e.target.checked && modelId === 'omnivoice') setModelId('voxcpm2');
              }}
              className="mt-0.5"
            />
            <span>
              Enable optional <strong>OmniVoice</strong> (<strong>CC-BY-NC non-commercial</strong> + Boson Higgs Audio 2 Community License). Personal non-commercial use only.
            </span>
          </label>

          {VOICE_LAB_MODEL_LIST.map((m) => {
            const langOk = speaksLanguage(m.id, language);
            const licenseLocked = m.nonCommercial && !allowOmniNonCommercial;
            const disabled = !langOk || licenseLocked;
            const active = modelId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className="card text-left grid gap-1"
                disabled={disabled}
                aria-pressed={active}
                style={{
                  opacity: disabled ? 0.55 : 1,
                  borderColor: active ? 'var(--accent)' : undefined,
                }}
                onClick={() => setModelId(m.id)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <AudioLines size={14} className="accent" /> {m.name}
                  </span>
                  <span className="tiny font-mono">
                    {formatBytesGb(m.totalSizeBytes)} · PC Bridge Only
                  </span>
                </div>
                <div className="tiny muted">{m.summary}</div>
                <div className="tiny font-mono muted">
                  License: {m.license} · CPU RAM: {m.memoryGb.cpu?.ramGb ?? '?'} GB
                  {m.memoryGb.cuda?.vramGb ? ` · CUDA VRAM: ${m.memoryGb.cuda.vramGb} GB` : ''}
                  {m.secondsPer10sVoice.cuda ? ` · ~${m.secondsPer10sVoice.cuda}s/10s GPU` : ''}
                  {m.secondsPer10sVoice.cpu ? ` · ~${m.secondsPer10sVoice.cpu}s/10s CPU` : ''}
                </div>
                {!langOk && (
                  <div className="tiny" style={{ color: 'var(--warn)' }}>
                    Does not support {languageName(language)}.
                  </div>
                )}
                {licenseLocked && (
                  <div className="tiny" style={{ color: 'var(--warn)' }}>
                    Locked — tick the non-commercial consent box above to unlock.
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="3. Consented Reference Voices" hint="3–30 s PCM16 WAV · ≤12 MB">
        <div className="card grid gap-2.5">
          <input
            className="input"
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            placeholder="Voice label (e.g. Narrator Hindi)"
            aria-label="Reference voice name"
          />
          <label className="flex items-start gap-2 tiny cursor-pointer">
            <input
              type="checkbox"
              checked={voiceConsent}
              onChange={(e) => setVoiceConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>I confirm explicit permission from the speaker to use this recording locally for voice cloning.</span>
          </label>
          <label className="btn cursor-pointer inline-flex items-center gap-2 justify-center">
            <Upload size={15} /> Upload Reference WAV
            <input
              type="file"
              accept=".wav,audio/wav"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                void handleAddWav(file);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {voices.length > 0 && (
            <div className="grid gap-1.5">
              {voices.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 tiny">
                  <button
                    type="button"
                    className="chip flex-1 text-left truncate"
                    data-active={selectedVoiceId === v.id}
                    onClick={() => setSelectedVoiceId(selectedVoiceId === v.id ? '' : v.id)}
                  >
                    {v.name} · {v.durationSeconds}s · {v.sampleRate} Hz
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28 }}
                    aria-label={`Delete voice ${v.name}`}
                    onClick={() => handleDeleteVoice(v.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section title="4. Script & PC Bridge Connection" hint={`${script.length}/${MAX_SCRIPT_CHARS} chars · ${chunks.length} chunk(s)`}>
        <div className="card grid gap-2.5">
          <textarea
            className="input min-h-[110px]"
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder="Namaste! Hindi Devanagari, Hinglish, ya English script likho..."
            aria-label="Voice Lab script"
          />
          <input
            className="input"
            value={pcBridgeUrl}
            onChange={(e) => setPcBridgeUrl(e.target.value)}
            placeholder="Optional HTTPS PC Bridge URL (leave blank for Piper/System TTS)"
            aria-label="PC Bridge URL"
          />
          <input
            className="input"
            type="password"
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            placeholder="Optional bridge bearer token (kept in memory only)"
            aria-label="PC Bridge API token"
          />
          <label className="flex items-center gap-2 tiny cursor-pointer">
            <input
              type="checkbox"
              checked={autoFallback}
              onChange={(e) => setAutoFallback(e.target.checked)}
            />
            <span>Auto-fallback to Vani Piper offline / Android System TTS if PC Bridge is unset or offline.</span>
          </label>
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleGenerate()}>
              <Volume2 size={15} /> {busy ? progressText || 'Generating…' : 'Generate Speech'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void vaniCore.voice.release();
                setNotice('Released active voice engine memory.');
              }}
            >
              Release Engine
            </button>
            {busy && (
              <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
                <Square size={14} /> Cancel
              </button>
            )}
          </div>
        </div>
      </Section>

      {errorText && (
        <div className="card card-tight tiny mt-2 flex items-start gap-2" style={{ color: 'var(--warn)' }} role="alert">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{errorText}</span>
        </div>
      )}

      {notice && (
        <div className="card card-tight tiny mt-2 flex items-start gap-2" role="status">
          <CheckCircle2 size={14} className="accent shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {audioUrl && (
        <Section title="Output Audio">
          <div className="card grid gap-2">
            <audio controls src={audioUrl} className="w-full" />
            <a className="btn inline-flex items-center justify-center gap-2" href={audioUrl} download={downloadName}>
              <Download size={14} /> Save {downloadName}
            </a>
          </div>
        </Section>
      )}
    </div>
  );
}
