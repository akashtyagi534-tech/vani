import { useEffect, useState } from 'react';
import {
  Accessibility, Activity, AlarmClock, Bell, CheckCircle2, Cpu, Download, Flashlight, HardDrive, Mic, Play, RefreshCw,
  Shield, Square, Trash2, Workflow, X,
} from 'lucide-react';
import { Section, Toggle } from '../../ui/kit';
import { SettingsPageShell } from './Page';
import {
  VaniAudioEngine, VaniAutomation, VaniModels, VaniTools, VaniTts, isNativeAndroid,
  type NativeAudioEngineStatus, type NativeAudioTelemetryEvent, type NativeAutomationPermissionStatus,
  type NativeDeviceStatus, type NativeDiagnosticsResult, type NativeNotificationItem,
  type NativeSystemEventPayload, type NativeSystemEventPrefs, type SettingsTarget,
} from '../../lib/native';
import { BUILTIN_MACROS, executeMacro, type MacroDef, type MacroRunResult } from '../../lib/macros/engine';
import { EXCLUDED_PROPRIETARY_ASSETS, OPEN_SOURCE_MODELS, formatBytes } from '../../lib/models/manager';
import { VOICE_GUIDE_COPY, evaluateVoiceSample, resolveGuideLang } from '../../lib/voice/guardian';
import {
  clearCommandHistory, getFailedCommands, getHybridTtsStatus, getSkillExecutionHistory,
  loadCommandHistory, loadSttMode, loadTtsAdapterConfig,
} from '../../lib/voice';
import { loadUsageLedger, summarizeUsage } from '../../lib/ai/usage';
import { useApp } from '../../store/AppStore';

/* ─────────────────────────── Automation, Native Services & Macros ─────────────────────────── */

export function AutomationMacrosPage() {
  const native = isNativeAndroid();
  const [status, setStatus] = useState<NativeAutomationPermissionStatus | null>(null);
  const [notice, setNotice] = useState('');
  const [screenPreview, setScreenPreview] = useState('');
  const [notifs, setNotifs] = useState<NativeNotificationItem[]>([]);
  const [torchOn, setTorchOn] = useState(false);
  const [macroParam, setMacroParam] = useState('');
  const [macroResult, setMacroResult] = useState<MacroRunResult | null>(null);
  const [runningMacro, setRunningMacro] = useState(false);
  const [eventPrefs, setEventPrefs] = useState<NativeSystemEventPrefs>({
    userName: 'Akash',
    chargerConnected: true,
    chargerDisconnected: true,
    batteryLow: true,
    batteryCritical: true,
    batteryFull: true,
    headphonesIn: false,
    headphonesOut: false,
    btConnect: false,
    btDisconnect: false,
    speakNativeFallback: false,
    cooldownSec: 120,
  });
  const [eventHistory, setEventHistory] = useState<NativeSystemEventPayload[]>([]);

  const refresh = async () => {
    if (!native) {
      setNotice('Browser preview mode — native Android services sirf installed APK par active hote hain.');
      return;
    }
    try {
      setStatus(await VaniAutomation.getPermissionStatus());
      setNotice('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Status check failed.');
    }
    try { setEventPrefs(await VaniAutomation.getSystemEventPrefs()); } catch { /* ignore */ }
    try {
      const h = await VaniAutomation.getSystemEventHistory();
      setEventHistory(h.items ?? []);
    } catch { /* ignore */ }
  };

  const updateEventPref = async (patch: Partial<NativeSystemEventPrefs>) => {
    const next = { ...eventPrefs, ...patch };
    setEventPrefs(next);
    if (!native) return;
    try {
      setEventPrefs(await VaniAutomation.setSystemEventPrefs(patch));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Event preference save nahi hui.');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const openTarget = async (target: SettingsTarget) => {
    if (!native) {
      setNotice(`Android Settings (${target}) sirf phone APK par khulta hai.`);
      return;
    }
    await VaniAutomation.openSystemSettings({ target });
  };

  const toggleFg = async () => {
    if (!native) {
      setNotice('Foreground voice service sirf Android APK me chalta hai.');
      return;
    }
    if (status?.foregroundService) await VaniAutomation.stopForegroundVoice();
    else await VaniAutomation.startForegroundVoice();
    await refresh();
  };

  const togglePaymentGuard = async (enabled: boolean) => {
    if (!native) return;
    await VaniAutomation.setPaymentGuard({ enabled });
    await refresh();
  };

  const toggleBoot = async (enabled: boolean) => {
    if (!native) return;
    await VaniAutomation.setAutoStartOnBoot({ enabled });
    await refresh();
  };

  const testReadScreen = async () => {
    if (!native) {
      setScreenPreview('Browser preview — Accessibility sirf Android phone par chalta hai.');
      return;
    }
    try {
      const r = await VaniAutomation.readScreenText();
      setScreenPreview(r.text || 'Screen par text nahi mila.');
    } catch (err) {
      setScreenPreview(err instanceof Error ? err.message : 'Accessibility off hai.');
    }
  };

  const loadNotifs = async () => {
    if (!native) {
      setNotice('Notifications sirf Android phone par readable hain.');
      return;
    }
    const r = await VaniAutomation.getNotifications({ limit: 15 });
    setNotifs(r.items);
    if (!r.enabled) setNotice('Notification Access abhi off hai — Grant button dabao.');
  };

  const toggleTorch = async () => {
    if (!native) {
      setNotice('Flashlight sirf Android phone par available hai.');
      return;
    }
    try {
      const r = await VaniAutomation.setTorch({ enabled: !torchOn });
      setTorchOn(r.enabled);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Torch error.');
    }
  };

  const runMacro = async (m: MacroDef) => {
    setRunningMacro(true);
    setMacroResult(null);
    const params: Record<string, string> = macroParam.trim()
      ? { prompt: macroParam.trim(), question: macroParam.trim() }
      : {};
    const res = await executeMacro(m, params);
    setMacroResult(res);
    setRunningMacro(false);
  };

  const badge = (on?: boolean) => (
    <span className={on ? 'pill pill-ok' : 'pill pill-warn'}>{on ? 'ON' : 'OFF'}</span>
  );

  return (
    <SettingsPageShell
      title="Automation & Macros"
      right={
        <button type="button" className="icon-btn" aria-label="Refresh OS status" onClick={() => void refresh()}>
          <RefreshCw size={17} />
        </button>
      }
    >
      {notice && (
        <div className="card card-tight mb-3 text-[0.83rem]" style={{ borderColor: 'var(--warn)' }}>
          {notice}
        </div>
      )}

      <Section title="Native Android Services" hint="Sab permissions transparent aur opt-in hain">
        <div className="list">
          <div className="list-row">
            <span className="row-icon"><Accessibility size={16} /></span>
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>AccessibilityService</span>
              <span className="row-sub" style={{ display: 'block' }}>Screen reading, tap_text &amp; macros</span>
            </span>
            {badge(status?.accessibility)}
            <button type="button" className="btn btn-sm ml-2" onClick={() => void openTarget('accessibility')}>Open</button>
          </div>
          <div className="list-row">
            <span className="row-icon"><Bell size={16} /></span>
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>NotificationListener</span>
              <span className="row-sub" style={{ display: 'block' }}>Local 40-item notification buffer</span>
            </span>
            {badge(status?.notificationListener)}
            <button type="button" className="btn btn-sm ml-2" onClick={() => void openTarget('notifications')}>Open</button>
          </div>
          <div className="list-row">
            <span className="row-icon"><Mic size={16} /></span>
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>Foreground Voice Service</span>
              <span className="row-sub" style={{ display: 'block' }}>Persistent notification + Stop button</span>
            </span>
            {badge(status?.foregroundService)}
            <button type="button" className="btn btn-sm ml-2" onClick={() => void toggleFg()}>
              {status?.foregroundService ? 'Stop' : 'Start'}
            </button>
          </div>
          <div className="list-row">
            <span className="row-icon"><Shield size={16} /></span>
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>Payment Guard</span>
              <span className="row-sub" style={{ display: 'block' }}>UPI / banking apps par automation pause</span>
            </span>
            <Toggle
              on={status?.paymentGuard ?? true}
              label="Payment Guard"
              onChange={(v) => void togglePaymentGuard(v)}
            />
          </div>
          <div className="list-row">
            <span className="row-icon"><RefreshCw size={16} /></span>
            <span className="row-body">
              <span className="row-title" style={{ display: 'block' }}>Start on Boot</span>
              <span className="row-sub" style={{ display: 'block' }}>Opt-in foreground service restore</span>
            </span>
            <Toggle
              on={status?.autoStartOnBoot ?? false}
              label="Start on Boot"
              onChange={(v) => void toggleBoot(v)}
            />
          </div>
        </div>
        <div className="flex gap-2 flex-wrap mt-2.5">
          <button type="button" className="btn btn-sm" onClick={() => void openTarget('battery')}>Battery Unrestricted</button>
          <button type="button" className="btn btn-sm" onClick={() => void openTarget('overlay')}>Overlay</button>
          <button type="button" className="btn btn-sm" onClick={() => void openTarget('assistant')}>Default Assistant</button>
          <button type="button" className="btn btn-sm" onClick={() => void openTarget('app')}>App Info</button>
        </div>
      </Section>

      <Section title="Quick Device Actions">
        <div className="card flex gap-2 flex-wrap">
          <button type="button" className="btn btn-sm" onClick={() => void testReadScreen()}>
            <Accessibility size={14} /> Read Screen
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void loadNotifs()}>
            <Bell size={14} /> Read Notifications
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void toggleTorch()}>
            <Flashlight size={14} /> Torch {torchOn ? 'OFF' : 'ON'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!native) setNotice('Alarm intent sirf Android phone par khulta hai.');
              else void VaniAutomation.setTimer({ seconds: 60, message: 'Vani 1-min timer' });
            }}
          >
            <AlarmClock size={14} /> 1m Timer
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!native) setNotice('Quick Settings sirf Android app me khulta hai.');
              else void VaniAutomation.openQuickSettings().then((r) => setNotice(r.ok ? 'Quick Settings opened.' : 'Accessibility enable karo.')).catch((e: Error) => setNotice(e.message));
            }}
          >
            Quick Settings
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!native) setNotice('Screenshot sirf Android 11+ phone par available hai.');
              else void VaniAutomation.takeScreenshot().then((r) => setNotice(r.ok ? 'Screenshot captured.' : (r.reason || 'Accessibility enable karo.'))).catch((e: Error) => setNotice(e.message));
            }}
          >
            Screenshot
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!native) setNotice('Now Playing sirf Android app me milta hai.');
              else void VaniAutomation.getNowPlaying().then((r) => setNotice(r.available ? `${r.playing ? 'Playing' : 'Paused'}: ${r.title || r.pkg} ${r.artist ? '— ' + r.artist : ''}` : 'Active MediaSession nahi mila (Notification Access check karo).')).catch((e: Error) => setNotice(e.message));
            }}
          >
            Now Playing
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!native) setNotice('Automation stop signal sent (preview).');
              else void VaniAutomation.stopAutomation().then(() => setNotice('Automation stop signal sent.'));
            }}
          >
            <Square size={13} /> Stop Automation
          </button>
        </div>
        {screenPreview && (
          <pre className="card card-tight mt-2 text-[0.78rem] whitespace-pre-wrap break-words" style={{ fontFamily: 'var(--font-mono)' }}>
            {screenPreview}
          </pre>
        )}
        {notifs.length > 0 && (
          <div className="grid gap-1.5 mt-2">
            {notifs.map((n) => (
              <div key={n.key} className="card card-tight text-[0.8rem]">
                <div className="font-semibold">{n.title}</div>
                <div className="tiny">{n.text} · {n.pkg}</div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Battery & Device Announcements" hint="Lifecycle-safe Android BroadcastReceiver (no polling)">
        <div className="card grid gap-2.5">
          <div className="flex items-center gap-2">
            <label className="tiny shrink-0" htmlFor="evt-name">Announcement naam:</label>
            <input
              id="evt-name"
              className="input"
              style={{ height: 34, fontSize: '0.82rem' }}
              value={eventPrefs.userName}
              onChange={(e) => void updateEventPref({ userName: e.target.value })}
              placeholder="Akash"
            />
          </div>
          {(
            [
              ['chargerConnected', 'Charger connected', 'e.g. "Akash, phone charging par lag gaya hai."'],
              ['chargerDisconnected', 'Charger disconnected', 'e.g. "Akash, charging disconnect ho gayi hai."'],
              ['batteryLow', 'Battery low (20%)', 'e.g. "Akash, battery 20 percent reh gayi hai."'],
              ['batteryCritical', 'Battery critical (10%)', 'Urgent charge reminder'],
              ['batteryFull', 'Battery full (100%)', 'e.g. "Akash, phone fully charged ho gaya hai."'],
              ['headphonesIn', 'Headphones connected', 'Wired headset plugged in'],
              ['headphonesOut', 'Headphones disconnected', 'Wired headset removed'],
              ['btConnect', 'Bluetooth connected', 'Requires BLUETOOTH_CONNECT on Android 12+'],
              ['btDisconnect', 'Bluetooth disconnected', 'Requires BLUETOOTH_CONNECT on Android 12+'],
              ['speakNativeFallback', 'Background native TTS fallback', 'Opt-in one-shot OS TTS when app is closed'],
            ] as const
          ).map(([key, title, sub]) => (
            <div key={key} className="flex items-center justify-between gap-2 py-0.5">
              <div className="min-w-0">
                <div className="text-[0.84rem] font-semibold">{title}</div>
                <div className="tiny">{sub}</div>
              </div>
              <Toggle on={Boolean(eventPrefs[key])} onChange={(v) => void updateEventPref({ [key]: v })} label={title} />
            </div>
          ))}
        </div>
        {eventHistory.length > 0 && (
          <div className="card card-tight mt-2 grid gap-1.5">
            <div className="flex items-center justify-between">
              <span className="tiny font-bold">Recent System Events ({eventHistory.length})</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (!native) return;
                  void VaniAutomation.clearSystemEventHistory().then(() => setEventHistory([]));
                }}
              >
                <Trash2 size={12} /> Clear
              </button>
            </div>
            {eventHistory.slice(0, 8).map((ev, idx) => (
              <div key={`${ev.type}-${ev.ts}-${idx}`} className="tiny">
                <strong>{ev.title}:</strong> {ev.message}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Built-in Macros" hint="Clean-room declarative workflows (AI chat bhi run_macro se chala sakta hai)">
        <input
          className="input mb-2.5"
          placeholder="Optional prompt / question param (image, video, Q&A macros ke liye)"
          value={macroParam}
          onChange={(e) => setMacroParam(e.target.value)}
        />
        <div className="grid gap-2">
          {BUILTIN_MACROS.map((m) => (
            <div key={m.id} className="card card-tight">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[0.9rem] flex items-center gap-1.5">
                    <Workflow size={14} className="accent" /> {m.name}
                  </div>
                  <div className="tiny mt-0.5">{m.intent}</div>
                  <div className="tiny font-mono mt-0.5">{m.steps.length} steps · id: {m.id}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary shrink-0"
                  disabled={runningMacro}
                  onClick={() => void runMacro(m)}
                >
                  <Play size={13} /> Run
                </button>
              </div>
            </div>
          ))}
        </div>
        {macroResult && (
          <div className="card card-tight mt-2.5 text-[0.82rem]" style={{ borderColor: macroResult.ok ? 'var(--ok)' : 'var(--warn)' }}>
            <div className="font-semibold">{macroResult.ok ? 'Macro completed' : 'Macro stopped'}</div>
            <p className="sub mt-1 whitespace-pre-wrap">{macroResult.summary}</p>
          </div>
        )}
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Open-Source Model Manager & Voice Guardian ─────────────────────────── */

export function ModelManagerPage() {
  const { data } = useApp();
  const native = isNativeAndroid();
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [usedBytes, setUsedBytes] = useState<number>(0);
  const [installed, setInstalled] = useState<Record<string, number>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [attempt, setAttempt] = useState<Record<string, number>>({});
  const [verifyMsg, setVerifyMsg] = useState<Record<string, string>>({});
  const [engineStatus, setEngineStatus] = useState<NativeAudioEngineStatus | null>(null);
  const [telemetry, setTelemetry] = useState<NativeAudioTelemetryEvent | null>(null);
  const [diag, setDiag] = useState<NativeDiagnosticsResult | null>(null);
  const [notice, setNotice] = useState('');

  const guideLang = resolveGuideLang(String(data.values['voice.lang'] ?? 'hi-IN'));
  const sampleCheck = evaluateVoiceSample({ rmsValues: [0.1, 0.25, 0.42, 0.35, 0.18], durationMs: 1400 });

  const refresh = async () => {
    if (!native) return;
    const st = await VaniModels.getStorageInfo();
    setFreeBytes(st.freeBytes);
    setUsedBytes(st.usedBytes);
    const list = await VaniModels.listInstalled();
    const map: Record<string, number> = {};
    for (const m of list.models) map[m.id] = m.bytes;
    setInstalled(map);
    try {
      setEngineStatus(await VaniAudioEngine.getStatus());
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!native) return;
    void refresh();
    let subModel: { remove: () => Promise<void> } | null = null;
    let subAudio: { remove: () => Promise<void> } | null = null;
    void VaniModels.addListener('modelProgress', (ev) => {
      if (ev.total > 0) setProgress((p) => ({ ...p, [ev.id]: Math.round((ev.downloaded / ev.total) * 100) }));
      if (ev.attempt) setAttempt((a) => ({ ...a, [ev.id]: ev.attempt! }));
    }).then((h) => { subModel = h; });
    void VaniAudioEngine.addListener('audioTelemetry', (ev) => {
      setTelemetry(ev);
    }).then((h) => { subAudio = h; });
    return () => {
      void subModel?.remove();
      void subAudio?.remove();
    };
  }, [native]);

  const download = async (m: (typeof OPEN_SOURCE_MODELS)[number]) => {
    if (!native) {
      setNotice('Model Manager SHA-256 download sirf Android APK par available hai (offline local storage).');
      return;
    }
    setNotice('');
    setProgress((p) => ({ ...p, [m.id]: 0 }));
    try {
      await VaniModels.downloadModel({
        id: m.id,
        url: m.url,
        fileName: m.fileName,
        sha256: m.sha256,
        bytes: m.bytes,
      });
      setNotice(`Verified & installed offline: ${m.name}`);
      await refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const cancel = async (id: string) => {
    if (!native) return;
    await VaniModels.cancelDownload({ id });
    setNotice(`Cancel requested: ${id}`);
  };

  const verify = async (m: (typeof OPEN_SOURCE_MODELS)[number]) => {
    if (!native) return;
    const res = await VaniModels.verifyModel({ id: m.id, fileName: m.fileName, sha256: m.sha256 });
    setVerifyMsg((v) => ({
      ...v,
      [m.id]: res.ok ? `OK (${formatBytes(res.bytes ?? 0)})` : `FAIL: ${res.reason ?? 'checksum mismatch'}`,
    }));
    if (!res.ok) await refresh();
  };

  const remove = async (id: string) => {
    if (!native) return;
    await VaniModels.deleteModel({ id });
    setNotice(`Removed model: ${id}`);
    await refresh();
  };

  const toggleStream = async () => {
    if (!native) {
      setNotice('Live AudioRecord PCM stream sirf Android APK par chalta hai.');
      return;
    }
    try {
      if (engineStatus?.streaming) await VaniAudioEngine.stop();
      else await VaniAudioEngine.start({ useDtln: true, useVad: true, vadThreshold: 0.5 });
      await refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Audio engine error.');
    }
  };

  const runDiag = async () => {
    if (!native) {
      setNotice('ONNX + LiteRT diagnostics sirf Android APK par run hote hain.');
      return;
    }
    try {
      const res = await VaniAudioEngine.runDiagnostics();
      setDiag(res);
      await refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Diagnostics failed.');
    }
  };

  return (
    <SettingsPageShell title="Voice Models & DSP">
      <div className="card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-[0.95rem] flex items-center gap-2">
            <HardDrive size={16} className="accent" /> ONNX Runtime + LiteRT Pipeline
          </div>
          <span className="pill pill-ok">v1.22.0 + v1.4.0</span>
        </div>
        <p className="sub mt-1">
          <span className="font-mono">onnxruntime-android 1.22.0</span> (Silero VAD) aur <span className="font-mono">Google LiteRT 1.4.0</span> (DTLN-AEC dual-stage) ke saath teeno official MIT model graphs ab APK ke <span className="font-mono">assets/models/</span> me <strong>offline bundled</strong> hain aur pehle launch par auto-extract hote hain.
        </p>
        {native && freeBytes !== null && (
          <div className="tiny mt-2 font-mono">
            Free storage: {formatBytes(freeBytes)} · Models used: {formatBytes(usedBytes)}
          </div>
        )}
      </div>

      {notice && (
        <div className="card card-tight mb-3 text-[0.83rem]" style={{ borderColor: 'var(--accent)' }}>
          {notice}
        </div>
      )}

      <Section title="Live Audio Engine & Self-Test" hint="16 kHz mono PCM -> DTLN-AEC -> Silero VAD">
        <div className="card grid gap-2.5">
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void toggleStream()}>
              {engineStatus?.streaming ? <><Square size={13} /> Stop Mic Stream</> : <><Mic size={13} /> Start Mic Stream</>}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void runDiag()}>
              <Activity size={13} /> Run Inference Diagnostics
            </button>
          </div>
          {telemetry && (
            <div className="card card-tight text-[0.8rem] font-mono">
              VAD prob: {(telemetry.vadProb * 100).toFixed(0)}% ({telemetry.vadNeural ? 'ONNX neural' : 'RMS fallback'}) · {telemetry.isSpeech ? 'SPEECH' : 'silence'}
              <br />
              DTLN-AEC: {telemetry.dtlnActive ? 'ACTIVE' : 'off'} · HW AEC: {telemetry.hwAec ? 'on' : 'off'} · HW NS: {telemetry.hwNs ? 'on' : 'off'}
              <br />
              RMS: {telemetry.rms.toFixed(3)} · floor: {telemetry.noiseFloor.toFixed(3)} · avg: {telemetry.avgLatencyMs.toFixed(2)} ms · frames: {telemetry.framesProcessed} (drop {telemetry.droppedFrames})
            </div>
          )}
          {diag && (
            <div className="card card-tight text-[0.79rem] font-mono">
              Silero VAD: {diag.sileroVad.ok ? `PASS (${diag.sileroVad.signature}, sil=${diag.sileroVad.silenceProb.toFixed(2)}, tone=${diag.sileroVad.toneProb.toFixed(2)}, ${diag.sileroVad.latencyMs.toFixed(1)} ms)` : `NOT READY (${diag.sileroVad.error})`}
              <br />
              DTLN-AEC: {diag.dtlnAec.ok ? `PASS (${diag.dtlnAec.shapes}, in=${diag.dtlnAec.inRms.toFixed(3)} -> out=${diag.dtlnAec.outRms.toFixed(3)}, ${diag.dtlnAec.latencyMs.toFixed(1)} ms)` : `NOT READY (${diag.dtlnAec.error})`}
              <br />
              Wake Word: {diag.wakeStatus}
            </div>
          )}
        </div>
      </Section>

      <Section title="Verified MIT Upstream Models" hint="3 retries with backoff, SHA-256 verify, atomic .part write">
        <div className="grid gap-2.5">
          {OPEN_SOURCE_MODELS.map((m) => {
            const instBytes = installed[m.id];
            const pct = progress[m.id];
            const att = attempt[m.id];
            const activeDl = typeof pct === 'number' && pct >= 0 && pct < 100 && !instBytes;
            return (
              <div key={m.id} className="card card-tight">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[0.92rem] flex items-center gap-2 flex-wrap">
                      <Cpu size={14} className="accent" /> {m.name}
                      <span className="pill">{formatBytes(m.bytes)}</span>
                      <span className="pill pill-ok">{m.license}</span>
                    </div>
                    <p className="sub mt-1">{m.description}</p>
                    <div className="tiny mt-1">{m.runtimeNote}</div>
                    <div className="tiny font-mono mt-0.5 break-all">sha256: {m.sha256}</div>
                    {verifyMsg[m.id] && <div className="tiny accent mt-1">Verify: {verifyMsg[m.id]}</div>}
                  </div>
                </div>
                <div className="flex gap-2 mt-2.5 items-center flex-wrap">
                  {instBytes ? (
                    <>
                      <span className="pill pill-ok">Offline Ready ({formatBytes(instBytes)})</span>
                      <button type="button" className="btn btn-sm" onClick={() => void verify(m)}>
                        <CheckCircle2 size={13} /> Verify SHA
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => void remove(m.id)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void download(m)}>
                        <Download size={13} /> {activeDl ? `${pct}%${att && att > 1 ? ` (try ${att})` : ''}…` : 'Download'}
                      </button>
                      {activeDl && (
                        <button type="button" className="btn btn-sm" onClick={() => void cancel(m.id)}>
                          <X size={13} /> Cancel
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Voice Guardian (Acoustic Gate)" hint="English, Hindi & Bengali guidance (clean-room)">
        <div className="card card-tight text-[0.83rem]">
          <div>Active guide language: <strong>{guideLang.toUpperCase()}</strong></div>
          <div className="tiny mt-1">
            Sample RMS gate check: {VOICE_GUIDE_COPY[guideLang][sampleCheck.verdict]} (SNR {sampleCheck.snrRatio}x, floor {sampleCheck.noiseFloor})
          </div>
        </div>
      </Section>

      <Section title="Excluded Proprietary Assets">
        <div className="list">
          {EXCLUDED_PROPRIETARY_ASSETS.map((e) => (
            <div key={e.item} className="list-row">
              <span className="row-body">
                <span className="row-title" style={{ display: 'block' }}>{e.item} ({e.approxSize})</span>
                <span className="row-sub" style={{ display: 'block' }}>{e.reason}</span>
              </span>
            </div>
          ))}
        </div>
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Honest Runtime Status Dashboard ─────────────────────────── */

type StatusTone = 'working' | 'partial' | 'permission' | 'unavailable';

type StatusItem = { name: string; tone: StatusTone; detail: string };

const TONE_META: Record<StatusTone, { label: string; cls: string }> = {
  working: { label: 'Working', cls: 'pill pill-ok' },
  partial: { label: 'Partial', cls: 'pill pill-warn' },
  permission: { label: 'Awaiting Permission', cls: 'pill pill-warn' },
  unavailable: { label: 'Unavailable / Not Trained', cls: 'pill' },
};

export function SystemStatusPage() {
  const { data } = useApp();
  const native = isNativeAndroid();
  const [os, setOs] = useState<NativeAutomationPermissionStatus | null>(null);
  const [audio, setAudio] = useState<NativeAudioEngineStatus | null>(null);
  const [devStatus, setDevStatus] = useState<NativeDeviceStatus | null>(null);
  const [voiceLangs, setVoiceLangs] = useState<{ hi: boolean; en: boolean; bn: boolean } | null>(null);
  const [cmdTick, setCmdTick] = useState(0);

  const load = async () => {
    setCmdTick((n) => n + 1);
    if (!native) return;
    try { setOs(await VaniAutomation.getPermissionStatus()); } catch { /* ignore */ }
    try { setAudio(await VaniAudioEngine.getStatus()); } catch { /* ignore */ }
    try { setDevStatus(await VaniTools.deviceStatus()); } catch { /* ignore */ }
    try {
      const r = await VaniTts.getVoices();
      const locs = r.voices.map((v) => v.locale.toLowerCase());
      setVoiceLangs({
        hi: locs.some((l) => l.startsWith('hi')),
        en: locs.some((l) => l.startsWith('en')),
        bn: locs.some((l) => l.startsWith('bn')),
      });
    } catch { /* ignore */ }
  };

  useEffect(() => {
    void load();
  }, []);

  const hasKey = Boolean(data.secrets.gemini || data.secrets.groq || data.secrets.openrouter);
  const ttsCfg = loadTtsAdapterConfig();
  const ttsHybrid = getHybridTtsStatus();
  const sttMode = loadSttMode();
  const usageLedger = loadUsageLedger();
  const usageSummary = summarizeUsage(usageLedger);
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const cmdHistory = cmdTick >= 0 ? loadCommandHistory() : [];
  const skillHistory = cmdTick >= 0 ? getSkillExecutionHistory() : [];
  const failedHistory = cmdTick >= 0 ? getFailedCommands() : [];
  const items: StatusItem[] = [
    {
      name: isOffline ? 'Network Mode: OFFLINE (Local-First Active)' : 'Network Mode: ONLINE (Local-First Active)',
      tone: isOffline ? 'partial' : 'working',
      detail: isOffline
        ? 'Internet offline hai. Class 1 device commands & Class 2 local knowledge/skills bina internet aur bina API key ke chal rahe hain.'
        : 'Class 1 device commands (torch, battery, volume, brightness, media, nav, apps) ab bhi seedha LOCAL chalte hain — zero unnecessary cloud calls.',
    },
    ...(devStatus
      ? [
          {
            name: 'Device Capabilities & Sensors (Live)',
            tone: 'working' as StatusTone,
            detail: `Battery ${devStatus.battery}%${devStatus.charging ? ` (charging${devStatus.pluggedSource && devStatus.pluggedSource !== 'none' ? ` · ${devStatus.pluggedSource.toUpperCase()}` : ''})` : ''}`
              + `${typeof devStatus.temperatureC === 'number' ? ` · ${devStatus.temperatureC}°C` : ''}`
              + `${devStatus.health ? ` · Health: ${devStatus.health}` : ''}`
              + `${typeof devStatus.storageFreeMb === 'number' && typeof devStatus.storageTotalMb === 'number' ? ` · Storage: ${(devStatus.storageFreeMb / 1024).toFixed(1)}/${(devStatus.storageTotalMb / 1024).toFixed(1)} GB free` : ''}`
              + `${typeof devStatus.brightness === 'number' ? ` · Brightness: ${devStatus.brightness}%` : ''}`
              + ` · SDK ${devStatus.sdk} (${devStatus.model}).`,
          },
        ]
      : []),
    {
      name: 'STT Engine (Android Speech / Offline Vosk)',
      tone: sttMode === 'vosk-offline' ? 'partial' : 'working',
      detail: sttMode === 'vosk-offline'
        ? 'Mode: Offline Vosk (HI/EN-IN). Uses extracted local pack; falls back to Android SpeechRecognizer if pack missing.'
        : 'Mode: Android SpeechRecognizer (default). Switch to Offline Vosk in Settings → Voice Engine.',
    },
    {
      name: 'AI Token & Usage Monitor (6 Providers)',
      tone: 'working',
      detail: `Requests: ${usageSummary.totalRequests} · Errors: ${usageSummary.totalErrors} · Est. Tokens: ${usageSummary.totalTokens} (zero secrets stored).`,
    },
    {
      name: 'Modular TTS Adapter (System / OpenAI / Hunter Native)',
      tone: (ttsCfg.mode === 'openai-compat-server' || ttsCfg.mode === 'hunter-tts-lab') && !ttsCfg.serverUrl ? 'partial' : 'working',
      detail: ttsCfg.mode === 'hunter-tts-lab'
        ? `Mode: Hunter TTS Lab native job API (${ttsCfg.serverUrl || 'URL unset'}) · auto-fallback ${ttsCfg.autoFallback ? 'ON' : 'OFF'}${ttsHybrid?.lastFallbackReason ? ` · fallback: ${ttsHybrid.lastFallbackReason}` : ''}.`
        : ttsCfg.mode === 'openai-compat-server'
          ? `Mode: Custom OpenAI-compat /v1/audio/speech (${ttsCfg.serverUrl || 'URL unset'}) · auto-fallback ${ttsCfg.autoFallback ? 'ON' : 'OFF'}${ttsHybrid?.lastFallbackReason ? ` · fallback: ${ttsHybrid.lastFallbackReason}` : ''}.`
          : 'Mode: Android System TextToSpeech (default offline). Hunter TTS Lab (Windows PC) mirrored independently; OmniVoice excluded (LICENSE BLOCKED: CC-BY-NC / missing LICENSE).',
    },
    {
      name: 'BYOK AI Chat (Gemini / Groq / OpenRouter)',
      tone: hasKey ? 'working' : 'permission',
      detail: hasKey ? 'Key saved in secure store (SSE streaming + tools).' : 'Add an API key in Settings → Brain & Providers.',
    },
    {
      name: 'Skills Marketplace (22 offline) & Plugins (8 TS)',
      tone: 'working',
      detail: `${Object.keys(data.installedSkills).length} skills · ${Object.keys(data.installedPlugins).length} plugins bundled locally (no Hunter dependency).`,
    },
    {
      name: 'Local Offline RAG Knowledge Base',
      tone: 'working',
      detail: 'Word-window chunking + TF-IDF/trigram cosine + [Source, Page] citations.',
    },
    {
      name: 'ONNX Runtime — Silero VAD (silero_vad.onnx)',
      tone: 'working',
      detail: !native
        ? '2.20 MB MIT model bundled in APK assets/models/ (unpacked offline on first launch).'
        : audio?.vadInstalled
          ? `Bundled & ready offline (${audio.vadSignature}).`
          : 'Bundled in APK assets/models/ — auto-unpacks on engine start.',
    },
    {
      name: 'Google LiteRT — DTLN-AEC (Stage 1 + Stage 2)',
      tone: 'working',
      detail: !native
        ? '7.27 MB MIT Stage 1+2 models bundled in APK assets/models/ (offline AEC ready).'
        : audio?.dtlnInstalled
          ? `Bundled & ready offline (${audio.dtlnShapes}).`
          : 'Bundled in APK assets/models/ — auto-unpacks on engine start.',
    },
    {
      name: 'Live Continuous Voice & Streaming TTS',
      tone: 'working',
      detail: 'Hands-free Home Orb loop, sentence-by-sentence QUEUE_ADD TTS, Hinglish/Hindi/English turn detector, and DTLN+VAD barge-in.',
    },
    {
      name: 'Hey Vani Neural Wake Word',
      tone: audio?.wakeLoaded ? 'working' : 'unavailable',
      detail: audio?.wakeLoaded
        ? audio.wakeStatus
        : 'Partial fallback via Android SpeechRecognizer while app is open. Dedicated trained Hey Vani .tflite model is NOT bundled/trained yet.',
    },
    {
      name: 'Hindi / English / Bengali STT & TTS',
      tone: !native ? 'partial' : voiceLangs && voiceLangs.hi && voiceLangs.en ? (voiceLangs.bn ? 'working' : 'partial') : 'permission',
      detail: !native
        ? 'hi-IN, en-IN, bn-IN, bn-BD configured; verify installed TTS packs on Android.'
        : voiceLangs
          ? `TTS voices found — Hindi: ${voiceLangs.hi ? 'yes' : 'no'}, English: ${voiceLangs.en ? 'yes' : 'no'}, Bengali: ${voiceLangs.bn ? 'yes' : 'install in OS TTS'}.`
          : 'Open on Android to query installed TTS engines.',
    },
    {
      name: 'Microphone / Foreground Voice Service',
      tone: !native ? 'permission' : os?.mic ? (os.foregroundService ? 'working' : 'partial') : 'permission',
      detail: !native
        ? 'Awaiting Android APK runtime.'
        : os?.mic
          ? os.foregroundService ? 'Mic granted & foreground service active.' : 'Mic granted; foreground service currently stopped.'
          : 'RECORD_AUDIO permission required.',
    },
    {
      name: 'AccessibilityService & UI Macros',
      tone: !native ? 'permission' : os?.accessibility ? 'working' : 'permission',
      detail: !native
        ? 'Awaiting Android APK runtime.'
        : os?.accessibility ? 'Enabled — screen read, tap_text & Payment Guard ready.' : 'Enable Vani in Android Settings → Accessibility.',
    },
    {
      name: 'NotificationListenerService',
      tone: !native ? 'permission' : os?.notificationListener ? 'working' : 'permission',
      detail: !native
        ? 'Awaiting Android APK runtime.'
        : os?.notificationListener ? 'Enabled — local 40-item buffer ready.' : 'Grant Notification Access in Android Settings.',
    },
    {
      name: 'Offline Vosk STT, Sherpa-ONNX Piper TTS, SpeakerNet ID & BlazeFace',
      tone: 'partial',
      detail: 'Runtimes integrated (vosk-android 0.3.75 Apache-2.0, sherpa-onnx-static 1.13.8 Apache-2.0 w/ 3 MIT Piper HI/EN int8 packs, ONNX SpeakerNet + MelFilterbank + Keystore AES-256-GCM voiceprint, bundled BlazeFace 224 KB LiteRT foreground presence detector). Optional packs download via Voice Models (SHA-256 verified); hardware testing pending.',
    },
    {
      name: 'Still Pending ML Modules',
      tone: 'unavailable',
      detail: 'NOT implemented yet: trained Hey Vani neural wake-word .tflite, commercial-licensed FaceNet/ArcFace identity recognition (academic weights LICENSE BLOCKED), and native Filament 3D GLB avatar.',
    },
    {
      name: 'Physical Device Runtime QA',
      tone: 'partial',
      detail: 'Automated build/unit/DOM tests pass (not executed on a physical phone during CI/build — verify on your device after install).',
    },
  ];

  return (
    <SettingsPageShell
      title="System Status"
      right={
        <button type="button" className="icon-btn" aria-label="Refresh status" onClick={() => void load()}>
          <RefreshCw size={17} />
        </button>
      }
    >
      <div className="list">
        {items.map((item) => (
          <div key={item.name} className="list-row">
            <span className="row-body">
              <span className="row-title" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>{item.name}</span>
                <span className={TONE_META[item.tone].cls}>{TONE_META[item.tone].label}</span>
              </span>
              <span className="row-sub" style={{ display: 'block', marginTop: 4 }}>{item.detail}</span>
            </span>
          </div>
        ))}
      </div>

      <Section title="Local Command History" hint={`${cmdHistory.length} total · ${skillHistory.length} skills · ${failedHistory.length} failed`}>
        <div className="card grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="tiny">
              Zero cloud dependency for Class 1/2 entries. Secrets never stored.
            </span>
            {cmdHistory.length > 0 && (
              <button
                type="button"
                className="btn btn-sm shrink-0"
                onClick={() => {
                  clearCommandHistory();
                  setCmdTick((n) => n + 1);
                }}
              >
                <Trash2 size={12} /> Clear
              </button>
            )}
          </div>
          {cmdHistory.length === 0 ? (
            <div className="tiny muted">Abhi koi local command run nahi hui hai.</div>
          ) : (
            <div className="grid gap-1.5">
              {cmdHistory.slice(0, 12).map((c) => (
                <div key={c.id} className="tiny">
                  <strong>{c.ok ? '✓' : '✕'} [{c.executionClass}]</strong> “{c.input}” → {c.label} ({Math.round(c.confidence * 100)}%)
                  <div className="muted">{c.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      {skillHistory.length > 0 && (
        <Section title="Skill Execution History" hint={`${skillHistory.length} run(s)`}>
          <div className="card grid gap-1.5">
            {skillHistory.slice(0, 8).map((c) => (
              <div key={c.id} className="tiny">
                <strong>{c.skillName || c.label}:</strong> “{c.input}” — {c.ok ? 'ok' : 'blocked/failed'}
              </div>
            ))}
          </div>
        </Section>
      )}

      {failedHistory.length > 0 && (
        <Section title="Failed Command Report" hint={`${failedHistory.length} issue(s)`}>
          <div className="card grid gap-1.5">
            {failedHistory.slice(0, 8).map((c) => (
              <div key={c.id} className="tiny" style={{ color: 'var(--warn)' }}>
                <strong>{c.label}:</strong> “{c.input}” — {c.summary}
              </div>
            ))}
          </div>
        </Section>
      )}
    </SettingsPageShell>
  );
}
