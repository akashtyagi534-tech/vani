import { useEffect, useState } from 'react';
import {
  Camera, Check, Cpu, Fingerprint, Image as ImageIcon, Layers, Nfc, Play, RefreshCw, ShieldAlert,
  Smile, Square, Terminal, Volume2, X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { SettingsPageShell } from './settings/Page';
import { Section, Toggle } from '../ui/kit';
import {
  VaniAudioEngine, VaniAutomation, VaniBiometric, VaniFaceSecurity, VaniNeuralTts, VaniSpeakerId, VaniTermux, VaniVosk,
  isNativeAndroid,
} from '../lib/native';
import {
  generateSelfUpgradeProposals, saveProposalDecision, validateTermuxCommand, type DetailedUpgradeProposal,
} from '../lib/selfUpgrade';
import { clearPluginLogs, loadPluginLogs, type PluginExecutionLog } from '../lib/plugins/PluginLoader';
import { defaultSkillExecutor } from '../lib/skills/SkillExecutor';
import { EXTENDED_PROVIDERS } from '../lib/ai/customProviders';

export function UltraFeaturesPage() {
  const { data } = useApp();
  const native = isNativeAndroid();

  const [hw, setHw] = useState<{
    nfcSupported: boolean;
    nfcEnabled: boolean;
    hceSupported: boolean;
    nfcCardEnabled: boolean;
    nfcCardPayload: string;
    liveWallpaperSupported: boolean;
    termuxInstalled: boolean;
    sdkInt?: number;
    android15Plus?: boolean;
    android16Plus?: boolean;
    hasBluetooth?: boolean;
    hasMic?: boolean;
    hasCamera?: boolean;
    hasFlash?: boolean;
    isLowRamDevice?: boolean;
  } | null>(null);
  const [strictAllowlist, setStrictAllowlist] = useState(true);
  const [audioRoute, setAudioRoute] = useState('unknown');
  const [bioAvail, setBioAvail] = useState<boolean | null>(null);
  const [termuxStatus, setTermuxStatus] = useState<{ installed: boolean; permissionGranted: boolean } | null>(null);
  const [nfcOn, setNfcOn] = useState(false);
  const [nfcText, setNfcText] = useState('');
  const [laughOn, setLaughOn] = useState(false);
  const [laughScore, setLaughScore] = useState<number | null>(null);
  const [termuxCmd, setTermuxCmd] = useState('echo "Hello from Vani"');
  const [termuxPreview, setTermuxPreview] = useState<string | null>(null);
  const [skillTestQuery, setSkillTestQuery] = useState('Mujhe aaj ka daily briefing do');
  const [skillTestOut, setSkillTestOut] = useState('');
  const [pluginLogs, setPluginLogs] = useState<PluginExecutionLog[]>(() => loadPluginLogs());
  const [proposals, setProposals] = useState<DetailedUpgradeProposal[]>(() =>
    generateSelfUpgradeProposals({ wakeModelInstalled: false, speakerIdInstalled: false, nfcSupported: true }),
  );
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [voskStatus, setVoskStatus] = useState<{ hiReady: boolean; enInReady: boolean; hiZipDownloaded: boolean; enInZipDownloaded: boolean; listening: boolean } | null>(null);
  const [voskText, setVoskText] = useState('');
  const [speakerStatus, setSpeakerStatus] = useState<{ modelInstalled: boolean; enrolled: boolean; sampleCount: number } | null>(null);
  const [speakerConsent, setSpeakerConsent] = useState(false);
  const [speakerMsg, setSpeakerMsg] = useState('');
  const [faceMsg, setFaceMsg] = useState('');
  const [nttsStatus, setNttsStatus] = useState<{ runtime: string; voices: Record<string, { downloaded: boolean; ready: boolean }> } | null>(null);
  const [nttsMsg, setNttsMsg] = useState('');
  const [nttsVoice, setNttsVoice] = useState<'piper_hi_priyamvada_int8' | 'piper_hi_pratham_int8' | 'piper_en_lessac_int8'>('piper_hi_priyamvada_int8');

  const refresh = async () => {
    setPluginLogs(loadPluginLogs());
    if (!native) return;
    try {
      const caps = await VaniAutomation.getHardwareCapabilities();
      setHw(caps);
      setNfcOn(caps.nfcCardEnabled);
      setNfcText(caps.nfcCardPayload);
      setProposals(generateSelfUpgradeProposals({
        wakeModelInstalled: false,
        speakerIdInstalled: false,
        nfcSupported: caps.nfcSupported,
      }));
    } catch { /* ignore */ }
    try { setAudioRoute((await VaniAudioEngine.getAudioRoute()).route); } catch { /* ignore */ }
    try { setBioAvail((await VaniBiometric.isAvailable()).available); } catch { /* ignore */ }
    try { setTermuxStatus(await VaniTermux.getStatus()); } catch { /* ignore */ }
    try { setVoskStatus(await VaniVosk.getStatus()); } catch { /* ignore */ }
    try { setSpeakerStatus(await VaniSpeakerId.getStatus()); } catch { /* ignore */ }
    try { setNttsStatus(await VaniNeuralTts.getStatus()); } catch { /* ignore */ }
  };

  useEffect(() => {
    void refresh();
    if (!native) return;
    let handle: { remove: () => Promise<void> } | null = null;
    let voskHandle: { remove: () => Promise<void> } | null = null;
    void VaniAudioEngine.addListener('laughter', (ev) => setLaughScore(ev.score)).then((h) => { handle = h; }).catch(() => {});
    void VaniVosk.addListener('voskEvent', (ev) => {
      if (ev.type === 'partial' || ev.type === 'final') setVoskText(ev.text || '');
      else if (ev.type === 'error') setNotice(`Vosk: ${ev.text || 'error'}`);
    }).then((h) => { voskHandle = h; }).catch(() => {});
    return () => {
      void handle?.remove().catch(() => {});
      void voskHandle?.remove().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runVoskExtract = async (lang: 'hi-IN' | 'en-IN') => {
    if (!native) { setNotice('Vosk offline STT runs on Android APK.'); return; }
    try {
      const r = await VaniVosk.extractModel({ lang });
      setNotice(`Vosk ${r.modelId} ready (${r.path}).`);
      await refresh();
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Vosk extract failed.'); }
  };

  const runVoskDelete = async (lang: 'hi-IN' | 'en-IN') => {
    if (!native) { setNotice('Vosk offline STT runs on Android APK.'); return; }
    try {
      const r = await VaniVosk.deleteModel({ lang });
      setNotice(`Deleted ${r.modelId} model files.`);
      await refresh();
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Vosk delete failed.'); }
  };

  const toggleVosk = async (lang: 'hi-IN' | 'en-IN') => {
    if (!native) { setNotice('Vosk offline STT runs on Android APK.'); return; }
    try {
      if (voskStatus?.listening) await VaniVosk.stopListening();
      else { setVoskText(''); await VaniVosk.startListening({ lang }); }
      await refresh();
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Vosk failed.'); }
  };

  const enrollSpeaker = async () => {
    if (!speakerConsent) { setSpeakerMsg('Pehle consent checkbox tick karo.'); return; }
    if (!native) { setSpeakerMsg('SpeakerNet enrollment runs on Android APK.'); return; }
    try {
      const r = await VaniSpeakerId.enrollSample({ consent: true });
      setSpeakerMsg(`Encrypted voiceprint saved (${r.sampleCount}/3 samples).`);
      await refresh();
    } catch (err) { setSpeakerMsg(err instanceof Error ? err.message : 'Enroll failed.'); }
  };

  const verifySpeaker = async () => {
    if (!native) { setSpeakerMsg('SpeakerNet verify runs on Android APK.'); return; }
    try {
      const r = await VaniSpeakerId.verifyAudio({ threshold: 0.65 });
      setSpeakerMsg(`${r.matched ? 'MATCH' : 'NO MATCH'} (score ${r.score.toFixed(3)} / thr ${r.threshold})`);
    } catch (err) { setSpeakerMsg(err instanceof Error ? err.message : 'Verify failed.'); }
  };

  const deleteSpeaker = async () => {
    if (!native) { setSpeakerMsg('Runs on Android APK.'); return; }
    await VaniSpeakerId.deleteVoiceprint();
    setSpeakerMsg('Voiceprint & Keystore key deleted.');
    await refresh();
  };

  const runNttsExtract = async () => {
    if (!native) { setNttsMsg('Sherpa-ONNX offline TTS runs on Android APK.'); return; }
    try {
      const r = await VaniNeuralTts.extractVoice({ id: nttsVoice });
      setNttsMsg(`Extracted ${r.id} (${r.dir}).`);
      await refresh();
    } catch (err) { setNttsMsg(err instanceof Error ? err.message : 'Extract failed.'); }
  };

  const runNttsSpeak = async () => {
    if (!native) { setNttsMsg('Sherpa-ONNX offline TTS runs on Android APK.'); return; }
    const sample = nttsVoice === 'piper_en_lessac_int8'
      ? 'Hello, this is Vani speaking completely offline.'
      : 'नमस्ते, मैं वाणी हूँ और यह आवाज़ पूरी तरह ऑफ़लाइन है।';
    try {
      await VaniNeuralTts.speak({ text: sample, voiceId: nttsVoice, speed: 1.0 });
      setNttsMsg(`Speaking with ${nttsVoice}…`);
    } catch (err) { setNttsMsg(err instanceof Error ? err.message : 'Speak failed.'); }
  };

  const runNttsDelete = async () => {
    if (!native) { setNttsMsg('Runs on Android APK.'); return; }
    try {
      await VaniNeuralTts.deleteVoice({ id: nttsVoice });
      setNttsMsg(`Deleted ${nttsVoice}.`);
      await refresh();
    } catch (err) { setNttsMsg(err instanceof Error ? err.message : 'Delete failed.'); }
  };

  const handleFaceFile = (file: File | null) => {
    if (!file) return;
    if (!native) { setFaceMsg('BlazeFace runs on Android APK (foreground-only, zero hidden camera).'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await VaniFaceSecurity.detectFacesInImage({ base64: String(reader.result || ''), threshold: 0.55 });
        setFaceMsg(`${res.count} face(s) detected (${res.detector}). Identity matching: OFF.`);
      } catch (err) { setFaceMsg(err instanceof Error ? err.message : 'Face check failed.'); }
    };
    reader.readAsDataURL(file);
  };

  const toggleLaughter = async (on: boolean) => {
    setLaughOn(on);
    if (!native) {
      setNotice('YAMNet laughter detection runs on Android with bundled Apache-2.0 yamnet.tflite.');
      return;
    }
    try {
      if (on) await VaniAudioEngine.start({ useDtln: false, useVad: true, useLaughterDetect: true });
      else await VaniAudioEngine.stop();
    } catch (err) {
      setLaughOn(false);
      setNotice(err instanceof Error ? err.message : 'YAMNet start failed.');
    }
  };

  const openWallpaper = async () => {
    if (!native) { setNotice('Live wallpaper picker opens on Android only.'); return; }
    try { await VaniAutomation.openLiveWallpaperPicker(); }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Live wallpaper unavailable.'); }
  };

  const saveNfc = async (enabled: boolean, text: string) => {
    setNfcOn(enabled);
    if (!native) { setNotice('NFC HCE settings apply on Android phones with NFC hardware.'); return; }
    try {
      const res = await VaniAutomation.setNfcCardPayload({ enabled, text });
      setNotice(res.enabled ? 'NFC HCE card enabled.' : 'NFC HCE card disabled.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'NFC update failed.');
    }
  };

  const testBiometric = async () => {
    if (!native) { setNotice('OS BiometricPrompt runs on Android 9+ devices.'); return; }
    try {
      const res = await VaniBiometric.authenticate({ title: 'Vani App Lock Test', subtitle: 'Verify device biometric or PIN' });
      setNotice(res.authenticated ? '✓ Biometric verified.' : 'Verification cancelled.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Biometric failed.');
    }
  };

  const previewTermux = () => {
    const check = validateTermuxCommand(termuxCmd, strictAllowlist);
    if (!check.allowed) {
      setTermuxPreview(null);
      setNotice(`Blocked: ${check.reason}`);
      return;
    }
    setTermuxPreview(termuxCmd.trim());
    setNotice('');
  };

  const confirmRunTermux = async () => {
    if (!termuxPreview) return;
    if (!native) {
      setTermuxPreview(null);
      setNotice('Termux IPC requires the Android APK with Termux + RUN_COMMAND permission.');
      return;
    }
    try {
      const res = await VaniTermux.runCommand({ command: termuxPreview, confirmed: true, strictAllowlist });
      setNotice(res.dispatched ? `Dispatched to Termux: ${res.command}` : 'Dispatch failed.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Termux IPC failed.');
    } finally {
      setTermuxPreview(null);
    }
  };

  const testSkillMatch = () => {
    const plan = defaultSkillExecutor.matchAndPlan(skillTestQuery, data.installedSkills);
    if (!plan) {
      setSkillTestOut('Koi matching skill nahi mili — Settings → Skills Marketplace me check karo.');
      return;
    }
    setSkillTestOut(
      `Matched: ${plan.skill.name} (${plan.skill.title})\nRisk: ${plan.permission.risk} · Confirmation required: ${plan.permission.requiresConfirmation ? 'YES' : 'NO'}\nPermissions: ${plan.permission.requiredPermissions.join(', ') || 'none'}`,
    );
  };

  const decideProposal = (id: string, status: 'approved' | 'rejected') => {
    saveProposalDecision(id, status);
    setProposals((list) => list.map((p) => (p.id === id ? { ...p, status } : p)));
    setNotice(status === 'approved'
      ? 'Proposal decision saved as APPROVED for your next manual build (Vani never modifies source silently).'
      : 'Proposal decision saved as REJECTED.');
  };

  return (
    <SettingsPageShell
      title="Vani Ultra Features"
      right={<button type="button" className="icon-btn" aria-label="Refresh" onClick={() => void refresh()}><RefreshCw size={17} /></button>}
    >
      {notice && <div className="card card-tight mb-3 text-[0.82rem]" style={{ borderColor: 'var(--accent)' }}>{notice}</div>}

      <Section title="Audio Route & YAMNet Laughter Detection" hint="Apache-2.0 yamnet.tflite bundled offline">
        <div className="card grid gap-2.5">
          <div className="flex items-center justify-between gap-2 text-[0.86rem]">
            <span className="flex items-center gap-2 font-semibold"><Volume2 size={15} className="accent" /> Active Output Route</span>
            <span className="pill">{audioRoute}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-[0.9rem] flex items-center gap-1.5"><Smile size={15} className="accent" /> Laughter Detection (opt-in)</div>
              <div className="tiny">Runs only while explicitly turned ON (zero hidden recording).</div>
            </div>
            <Toggle on={laughOn} label="YAMNet laughter detection" onChange={(v) => void toggleLaughter(v)} />
          </div>
          {laughScore !== null && <div className="tiny font-mono">Latest laughter score: {(laughScore * 100).toFixed(1)}%</div>}
          {laughOn && (
            <button type="button" className="btn btn-sm" onClick={() => void toggleLaughter(false)}>
              <Square size={12} /> Stop Listening
            </button>
          )}
        </div>
      </Section>

      <Section title="Live Wallpaper, NFC HCE & Biometric Lock">
        <div className="card grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-[0.9rem] flex items-center gap-1.5"><ImageIcon size={15} className="accent" /> Vani Live Wallpaper</div>
              <div className="tiny">{hw ? (hw.liveWallpaperSupported ? 'Supported (30 fps visible-only orb)' : 'UNSUPPORTED on this device') : 'Android WallpaperService bundled'}</div>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void openWallpaper()}>Set</button>
          </div>

          <div className="pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-[0.9rem] flex items-center gap-1.5"><Nfc size={15} className="accent" /> NFC HCE Card (AID F056414E4901)</div>
                <div className="tiny">
                  {hw ? (hw.nfcSupported && hw.hceSupported ? (hw.nfcEnabled ? 'Ready' : 'NFC turned off in Android Settings') : 'UNSUPPORTED (no NFC hardware)') : 'Checks real NFC hardware on phone'}
                </div>
              </div>
              <Toggle on={nfcOn} label="Enable NFC HCE card" onChange={(v) => void saveNfc(v, nfcText)} />
            </div>
            <div className="flex gap-2 mt-2">
              <input className="input" placeholder="Contact/note card text…" value={nfcText} onChange={(e) => setNfcText(e.target.value)} />
              <button type="button" className="btn btn-sm shrink-0" onClick={() => void saveNfc(nfcOn, nfcText)}>Save</button>
            </div>
          </div>

          <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
            <div>
              <div className="font-semibold text-[0.9rem] flex items-center gap-1.5"><Fingerprint size={15} className="accent" /> OS Biometric Lock</div>
              <div className="tiny">{bioAvail === null ? 'Uses Android BiometricPrompt (FaceNet ML: PENDING)' : bioAvail ? 'Device biometric/PIN ready' : 'Set a screen lock first'}</div>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void testBiometric()}>Test</button>
          </div>
        </div>
      </Section>

      <Section title="Termux IPC (Explicit Confirmation)" hint="Strict safe allowlist ON + native blocklist">
        <div className="card grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="tiny flex items-center gap-1.5">
              <Terminal size={13} className="accent" />
              {termuxStatus ? `Installed: ${termuxStatus.installed ? 'yes' : 'no'} · RUN_COMMAND: ${termuxStatus.permissionGranted ? 'granted' : 'denied'}` : 'Requires Termux app + explicit authorization on Android'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="tiny font-semibold">Strict command allowlist (recommended)</span>
            <Toggle on={strictAllowlist} label="Strict Termux allowlist" onChange={setStrictAllowlist} />
          </div>
          <div className="flex gap-2">
            <input className="input font-mono text-[0.8rem]" value={termuxCmd} onChange={(e) => setTermuxCmd(e.target.value)} aria-label="Termux command" />
            <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={previewTermux}>Preview</button>
          </div>
          {termuxPreview && (
            <div className="card card-tight" style={{ borderColor: 'var(--warn)' }}>
              <div className="tiny font-bold">Confirm before sending to Termux:</div>
              <div className="font-mono text-[0.8rem] my-1.5">{termuxPreview}</div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void confirmRunTermux()}><Play size={12} /> Run in Termux</button>
                <button type="button" className="btn btn-sm" onClick={() => setTermuxPreview(null)}><X size={12} /> Cancel</button>
              </div>
            </div>
          )}
        </div>
      </Section>

      <Section title="Skill Intent Tester (Local skills/ Library)">
        <div className="card grid gap-2">
          <div className="flex gap-2">
            <input className="input" value={skillTestQuery} onChange={(e) => setSkillTestQuery(e.target.value)} aria-label="Skill test phrase" />
            <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={testSkillMatch}><Layers size={13} /> Match</button>
          </div>
          {skillTestOut && <div className="tiny whitespace-pre-wrap font-mono">{skillTestOut}</div>}
        </div>
      </Section>

      <Section title="Extended AI Providers (OpenAI-Compatible)">
        <div className="card grid gap-1.5 text-[0.82rem]">
          {Object.values(EXTENDED_PROVIDERS).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2">
              <span className="font-semibold flex items-center gap-1.5"><Cpu size={13} className="accent" /> {p.label}</span>
              <span className="tiny font-mono truncate">{p.defaultModel}</span>
            </div>
          ))}
          <div className="tiny mt-1">Core fallback chain (`gemini` → `groq` → `openrouter`) runs automatically when a saved key hits 429/5xx/network error.</div>
        </div>
      </Section>

      <Section title="Plugin Execution Logs" hint="Recent local tool invocations">
        <div className="card grid gap-1.5">
          {pluginLogs.length === 0 ? (
            <div className="tiny">No plugin invocations recorded yet.</div>
          ) : (
            pluginLogs.slice(0, 8).map((l) => (
              <div key={l.id} className="tiny font-mono truncate">
                [{l.ok ? 'OK' : 'ERR'}] {l.pluginId}.{l.toolName}: {l.outputPreview}
              </div>
            ))
          )}
          {pluginLogs.length > 0 && (
            <button type="button" className="btn btn-sm mt-1" onClick={() => { clearPluginLogs(); setPluginLogs([]); }}>Clear logs</button>
          )}
        </div>
      </Section>

      <Section title="Self-Upgrade Proposals (Approval Required)" hint="Never modifies source code automatically">
        <div className="grid gap-2.5">
          {proposals.map((p) => (
            <div key={p.id} className="card card-tight">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-[0.9rem]">{p.title}</div>
                <span className={p.status === 'approved' ? 'pill pill-ok' : p.status === 'rejected' ? 'pill pill-warn' : 'pill'}>{p.status}</span>
              </div>
              <p className="tiny mt-1">{p.summary}</p>
              <div className="tiny mt-1"><strong>Rollback tag:</strong> <span className="font-mono">{p.rollbackTag}</span></div>
              <div className="tiny mt-1"><strong>Files:</strong> <span className="font-mono">{p.filesAffected.join(', ')}</span></div>
              {expandedDiffId === p.id && (
                <pre className="tiny font-mono mt-2 p-2 rounded-lg overflow-x-auto" style={{ background: 'var(--bg-inset, rgba(13,27,62,0.06))', whiteSpace: 'pre-wrap' }}>
                  {p.previewDiff}
                </pre>
              )}
              <div className="flex flex-wrap gap-2 mt-2">
                <button type="button" className="btn btn-sm btn-primary" onClick={() => decideProposal(p.id, 'approved')}><Check size={12} /> Approve</button>
                <button type="button" className="btn btn-sm" onClick={() => decideProposal(p.id, 'rejected')}><X size={12} /> Reject</button>
                <button type="button" className="btn btn-sm" onClick={() => setExpandedDiffId(expandedDiffId === p.id ? null : p.id)}>
                  {expandedDiffId === p.id ? 'Hide diff' : 'Preview diff'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="On-Device Vosk STT, SpeakerNet ID & BlazeFace" hint="Opt-in foreground only">
        <div className="card grid gap-3">
          <div>
            <div className="font-semibold text-[0.9rem]">Offline Vosk STT (Apache-2.0)</div>
            <div className="tiny">
              {voskStatus ? `HI: ${voskStatus.hiReady ? 'ready' : voskStatus.hiZipDownloaded ? 'zip ready' : 'download in Voice Models'} · EN-IN: ${voskStatus.enInReady ? 'ready' : voskStatus.enInZipDownloaded ? 'zip ready' : 'download in Voice Models'}` : 'Runtime bundled (vosk-android 0.3.75); download HI/EN-IN zips in Voice Models.'}
            </div>
            <div className="flex flex-wrap gap-2 mt-2">
              <button type="button" className="btn btn-sm" onClick={() => void runVoskExtract('hi-IN')}>Extract HI</button>
              <button type="button" className="btn btn-sm" onClick={() => void runVoskExtract('en-IN')}>Extract EN-IN</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void toggleVosk('hi-IN')}>{voskStatus?.listening ? 'Stop' : 'Test HI'}</button>
              <button type="button" className="btn btn-sm" onClick={() => void toggleVosk('en-IN')}>Test EN-IN</button>
              <button type="button" className="btn btn-sm" onClick={() => void runVoskDelete('hi-IN')}>Delete HI</button>
              <button type="button" className="btn btn-sm" onClick={() => void runVoskDelete('en-IN')}>Delete EN-IN</button>
            </div>
            {voskText && <div className="tiny font-mono mt-1.5">{voskText}</div>}
          </div>

          <div className="pt-2 border-t grid gap-1.5" style={{ borderColor: 'var(--border)' }}>
            <div className="font-semibold text-[0.9rem]">SpeakerNet Voiceprint ID (ONNX, Keystore AES-256-GCM)</div>
            <div className="tiny">{speakerStatus ? `Model: ${speakerStatus.modelInstalled ? 'installed' : 'download in Voice Models'} · Enrolled: ${speakerStatus.sampleCount}/3` : 'Download nemo_speakernet_onnx (22.3 MB) in Voice Models.'}</div>
            <label className="tiny flex items-center gap-2">
              <input type="checkbox" checked={speakerConsent} onChange={(e) => setSpeakerConsent(e.target.checked)} />
              Main consent deta hoon ki meri voiceprint sirf mere phone par encrypted save ho.
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void enrollSpeaker()}>Enroll 3s</button>
              <button type="button" className="btn btn-sm" onClick={() => void verifySpeaker()}>Verify 3s</button>
              <button type="button" className="btn btn-sm" onClick={() => void deleteSpeaker()}>Delete</button>
            </div>
            {speakerMsg && <div className="tiny font-mono">{speakerMsg}</div>}
          </div>

          <div className="pt-2 border-t grid gap-1.5" style={{ borderColor: 'var(--border)' }}>
            <div className="font-semibold text-[0.9rem]">Offline Neural TTS (Sherpa-ONNX Piper int8, MIT Voices)</div>
            <div className="tiny">
              {nttsStatus ? `${nttsStatus.runtime} · ${nttsVoice}: ${nttsStatus.voices[nttsVoice]?.ready ? 'ready' : nttsStatus.voices[nttsVoice]?.downloaded ? 'downloaded (extract)' : 'download in Voice Models'}` : 'Runtime bundled (sherpa-onnx 1.13.8 static); download 20 MB int8 packs in Voice Models.'}
            </div>
            <select className="input" value={nttsVoice} onChange={(e) => setNttsVoice(e.target.value as typeof nttsVoice)} aria-label="Offline neural TTS voice">
              <option value="piper_hi_priyamvada_int8">Hindi Female — Priyamvada int8 (20.1 MB MIT)</option>
              <option value="piper_hi_pratham_int8">Hindi Male — Pratham int8 (20.0 MB MIT)</option>
              <option value="piper_en_lessac_int8">English — Lessac int8 (20.0 MB MIT)</option>
            </select>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm" onClick={() => void runNttsExtract()}>Extract</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void runNttsSpeak()}>Test Offline Speak</button>
              <button type="button" className="btn btn-sm" onClick={() => { if (native) void VaniNeuralTts.pause(); }}>Pause</button>
              <button type="button" className="btn btn-sm" onClick={() => { if (native) void VaniNeuralTts.resume(); }}>Resume</button>
              <button type="button" className="btn btn-sm" onClick={() => { if (native) void VaniNeuralTts.stop(); }}>Stop</button>
              <button type="button" className="btn btn-sm" onClick={() => void runNttsDelete()}>Delete</button>
            </div>
            {nttsMsg && <div className="tiny font-mono">{nttsMsg}</div>}
          </div>

          <div className="pt-2 border-t grid gap-1.5" style={{ borderColor: 'var(--border)' }}>
            <div className="font-semibold text-[0.9rem]">BlazeFace Presence Check (Bundled Apache-2.0)</div>
            <div className="tiny">User-picked image face presence only (NOT FaceNet identity recognition; zero hidden camera).</div>
            <input type="file" accept="image/*" className="tiny" aria-label="Pick image for BlazeFace check" onChange={(e) => handleFaceFile(e.target.files?.[0] ?? null)} />
            {faceMsg && <div className="tiny font-mono">{faceMsg}</div>}
          </div>
        </div>
      </Section>

      <Section title="Honest Watchman, Hardware & Pending Status">
        <div className="card tiny grid gap-1.5">
          <div className="flex gap-1.5 flex-wrap mb-1">
            <span className={laughOn ? 'pill pill-warn' : 'pill'}>Mic Monitor: {laughOn ? 'ACTIVE' : 'OFF'}</span>
            <span className="pill">Camera Background: OFF (Never hidden)</span>
            {hw?.sdkInt && <span className="pill">API {hw.sdkInt}{hw.android16Plus ? ' (Android 16+)' : hw.android15Plus ? ' (Android 15+)' : ''}</span>}
            {hw && <span className="pill">BT: {hw.hasBluetooth ? 'yes' : 'no'} · LowRAM: {hw.isLowRamDevice ? 'yes' : 'no'}</span>}
          </div>
          <div className="flex items-center gap-1.5"><Camera size={13} className="accent" /> <strong>Camera OCR & BlazeFace:</strong> Foreground user-triggered only (zero hidden background camera recording).</div>
          <div className="flex items-center gap-1.5"><ShieldAlert size={13} className="accent" /> <strong>Still pending:</strong> Trained neural &quot;Hey Vani&quot; wake-word <code>.tflite</code>, commercial-licensed FaceNet/ArcFace identity model, and native Filament <code>.glb</code> avatar.</div>
        </div>
      </Section>
    </SettingsPageShell>
  );
}
