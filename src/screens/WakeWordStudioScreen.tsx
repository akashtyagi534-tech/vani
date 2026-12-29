import { useEffect, useState } from 'react';
import {
  CheckCircle2, Download, Mic, Play, RefreshCw, ShieldAlert, Trash2, Upload,
} from 'lucide-react';
import { TopBar, Section } from '../ui/kit';
import { VaniWakeWordStudio, isNativeAndroid, type VaniWakeWordStudioStatus } from '../lib/native';

export function WakeWordStudioScreen() {
  const native = isNativeAndroid();
  const [status, setStatus] = useState<VaniWakeWordStudioStatus | null>(null);
  const [label, setLabel] = useState<'pos' | 'neg' | 'noise'>('pos');
  const [speaker, setSpeaker] = useState('spk01');
  const [accent, setAccent] = useState('hi-IN');
  const [durationMs, setDurationMs] = useState(1500);
  const [consent, setConsent] = useState(false);
  const [threshold, setThreshold] = useState(0.8);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    if (!native) return;
    try {
      const st = await VaniWakeWordStudio.getDatasetStatus();
      setStatus(st);
      if (st.model?.threshold) setThreshold(st.model.threshold);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Status load failed.');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const recordOne = async () => {
    if (!native) {
      setNotice('Microphone WAV recording runs on Android device (16 kHz mono PCM16).');
      return;
    }
    if (!consent) {
      setNotice('Consent checkbox tick karo pehle.');
      return;
    }
    setBusy(true);
    setNotice('Recording…');
    try {
      const r = await VaniWakeWordStudio.recordClip({
        label,
        speaker: speaker.trim() || 'spk01',
        accent,
        durationMs,
        consentConfirmed: true,
      });
      setStatus(r);
      setNotice(`Saved ${r.savedFile} (RMS=${r.rms}, split=${r.split}).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Recording failed.');
    } finally {
      setBusy(false);
    }
  };

  const deleteClip = async (file: string) => {
    if (!native) return;
    try {
      setStatus(await VaniWakeWordStudio.deleteClip({ file }));
      setNotice(`Deleted ${file}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const exportZip = async () => {
    if (!native) {
      setNotice('Export ZIP runs on Android device via FileProvider share sheet.');
      return;
    }
    setBusy(true);
    try {
      const r = await VaniWakeWordStudio.exportDatasetZip();
      setNotice(`Exported ${r.entries} files (${Math.round(r.sizeBytes / 1024)} KB) — upload to Google Colab notebook.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const importModel = async () => {
    if (!native) {
      setNotice('SAF model.tflite picker runs on Android device.');
      return;
    }
    setBusy(true);
    try {
      const r = await VaniWakeWordStudio.pickAndImportModel();
      setStatus(r);
      setNotice(`Imported & loaded model.tflite (SHA-256 ${r.sha256.slice(0, 12)}…).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const testModel = async () => {
    if (!native) return;
    setBusy(true);
    try {
      const r = await VaniWakeWordStudio.testModel({ threshold, requiredHits: 2 });
      setNotice(`Smoke OK: ${r.inputType} ${r.inputShape} → ${r.outputType}, zeroScore=${r.zeroInputScore.toFixed(4)}`);
      await refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Test failed.');
    } finally {
      setBusy(false);
    }
  };

  const clearModel = async () => {
    if (!native) return;
    try {
      setStatus(await VaniWakeWordStudio.clearModel());
      setNotice('Model cleared — reverted to SpeechRecognizer fallback.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Clear failed.');
    }
  };

  const pos = status?.pos ?? 0;
  const neg = status?.neg ?? 0;
  const noise = status?.noise ?? 0;
  const posPct = Math.min(100, Math.round((pos / 200) * 100));
  const negPct = Math.min(100, Math.round((neg / 500) * 100));

  return (
    <div className="screen pb-10">
      <TopBar
        title="Hey Vani Studio"
        right={
          <button type="button" className="icon-btn" aria-label="Refresh status" onClick={() => void refresh()}>
            <RefreshCw size={17} />
          </button>
        }
      />

      {!native && (
        <div className="card tiny mb-3 flex items-center gap-2" style={{ color: 'var(--warn)' }}>
          <ShieldAlert size={16} className="shrink-0" />
          <span>Browser preview mode — WAV capture, Export ZIP &amp; SAF model import require the Android app.</span>
        </div>
      )}

      <Section title="1. Record Consented Clips (16 kHz Mono WAV)" hint="Speaker-disjoint split">
        <div className="card grid gap-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl p-2" style={{ background: 'var(--accent-soft)' }}>
              <div className="font-bold text-[1.1rem]">{pos}/200</div>
              <div className="tiny">Hey Vani ({posPct}%)</div>
            </div>
            <div className="rounded-xl p-2" style={{ background: 'var(--accent-soft)' }}>
              <div className="font-bold text-[1.1rem]">{neg}/500</div>
              <div className="tiny">Non-wake ({negPct}%)</div>
            </div>
            <div className="rounded-xl p-2" style={{ background: 'var(--accent-soft)' }}>
              <div className="font-bold text-[1.1rem]">{noise}</div>
              <div className="tiny">Noise · ov={status?.speakerOverlap ?? 0}</div>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap">
            {([
              { id: 'pos', label: 'Positive ("Hey Vani")' },
              { id: 'neg', label: 'Negative (other speech)' },
              { id: 'noise', label: 'Background noise' },
            ] as const).map((opt) => (
              <button key={opt.id} type="button" className="chip" data-active={label === opt.id} onClick={() => setLabel(opt.id)}>
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input className="input" value={speaker} onChange={(e) => setSpeaker(e.target.value)} placeholder="spk01" aria-label="Speaker ID" />
            <select className="input" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Accent">
              <option value="hi-IN">hi-IN</option>
              <option value="en-IN">en-IN</option>
              <option value="en-US">en-US</option>
            </select>
            <select className="input" value={durationMs} onChange={(e) => setDurationMs(Number(e.target.value))} aria-label="Clip duration">
              <option value={1500}>1.5 s</option>
              <option value={2000}>2.0 s</option>
            </select>
          </div>

          <label className="flex items-start gap-2 tiny cursor-pointer">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
            <span>I confirm the speaker gave explicit consent to record this voice clip locally for wake-word training.</span>
          </label>

          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void recordOne()}>
              <Mic size={16} /> Record Clip
            </button>
            <button type="button" className="btn" disabled={busy || (pos + neg + noise === 0)} onClick={() => void exportZip()}>
              <Download size={16} /> Export Training ZIP
            </button>
          </div>
          <p className="tiny leading-snug">
            Speakers are SHA-256 hashed locally and locked to a single split (train/val/test) matching <code>collect_dataset.py</code>. Upload the ZIP straight into <code>scripts/wakeword/train_hey_vani_colab.ipynb</code> on Google Colab GPU.
          </p>
        </div>
      </Section>

      <Section title="2. Import Trained model.tflite (Android SAF)" hint="TFL3 · ≤20 MB · SHA-256">
        <div className="card grid gap-2.5">
          <div className="tiny font-mono">
            {status?.model.installed
              ? `Installed (${Math.round(status.model.sizeBytes / 1024)} KB) · ${status.model.inputType} ${status.model.inputShape} → ${status.model.outputType} · loaded=${status.model.loaded ? 'yes' : 'no'}`
              : 'No trained model.tflite installed — SpeechRecognizer fallback active (NOT neural wake word).'}
          </div>
          {status?.model.sha256 && <div className="tiny font-mono muted break-all">SHA-256: {status.model.sha256}</div>}

          <label className="tiny grid gap-1">
            <span>Sensitivity threshold: {threshold.toFixed(2)} (2 consecutive hits)</span>
            <input type="range" min={0.5} max={0.98} step={0.02} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
          </label>

          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void importModel()}>
              <Upload size={15} /> Import model.tflite
            </button>
            <button type="button" className="btn" disabled={busy || !status?.model.installed} onClick={() => void testModel()}>
              <Play size={15} /> Test Model
            </button>
            <button type="button" className="btn" disabled={busy || !status?.model.installed} onClick={() => void clearModel()}>
              <Trash2 size={15} /> Clear / Disable
            </button>
          </div>
        </div>
      </Section>

      {notice && (
        <div className="card card-tight tiny mt-2 flex items-center gap-2" role="status">
          <CheckCircle2 size={14} className="accent shrink-0" />
          <span className="break-all">{notice}</span>
        </div>
      )}

      {(status?.recent?.length ?? 0) > 0 && (
        <Section title="Recent Clips">
          <div className="card grid gap-2">
            {status!.recent.map((c) => (
              <div key={c.file} className="flex items-center justify-between gap-2 tiny">
                <span className="truncate font-mono">[{c.label}/{c.split}] {c.speaker} · {c.duration_s}s · rms={c.rms}</span>
                <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} aria-label={`Delete ${c.file}`} onClick={() => void deleteClip(c.file)}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
