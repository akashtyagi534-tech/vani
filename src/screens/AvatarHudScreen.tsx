import { useEffect, useState } from 'react';
import { Activity, Box, Cpu, HardDrive, RefreshCw, Sparkles } from 'lucide-react';
import { vaniCore, type VaniSystemSnapshot } from '../lib/core';
import { validateGlbBuffer } from '../lib/avatar/glbAsset';
import { VaniAvatar, isNativeAndroid } from '../lib/native';
import type { OrbState } from '../lib/orbs';
import { useApp } from '../store/AppStore';
import { Avatar3D } from '../ui/Avatar3D';
import { Section, TopBar } from '../ui/kit';
import { Waveform } from '../ui/Waveform';

export function AvatarHudScreen() {
  const { data } = useApp();
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [lowMemory, setLowMemory] = useState(false);
  const [snapshot, setSnapshot] = useState<VaniSystemSnapshot>(() => vaniCore.getSystemSnapshot());
  const [glbLicenseOk, setGlbLicenseOk] = useState(false);
  const [glbNotice, setGlbNotice] = useState('');

  useEffect(() => {
    setSnapshot(vaniCore.getSystemSnapshot());
  }, []);

  const refresh = () => setSnapshot(vaniCore.getSystemSnapshot());

  const handleGlbFile = async (file: File | null) => {
    if (!file) return;
    if (!glbLicenseOk) {
      setGlbNotice('Confirm CC0/CC-BY asset license before importing a custom .glb.');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = validateGlbBuffer(bytes);
    if (!result.ok) {
      setGlbNotice(`GLB rejected: ${result.error}`);
      return;
    }
    setGlbNotice(
      `GLB valid (glTF v${result.version}, ${Math.round(result.byteLength / 1024)} KB, meshes=${result.meshCount}, skins=${result.skinCount}). Open Filament viewer on Android.`,
    );
  };

  const openNativeFilament = async () => {
    if (!isNativeAndroid()) {
      setGlbNotice('Native Google Filament 1.82.0 viewer runs on Android device (Canvas 3D bust active in preview).');
      return;
    }
    try {
      await VaniAvatar.openNativeViewer();
      setGlbNotice('Launched native Filament viewer.');
    } catch (err) {
      setGlbNotice(err instanceof Error ? err.message : 'Filament viewer could not open.');
    }
  };

  return (
    <div className="screen pb-10">
      <TopBar
        title="Avatar & HUD"
        right={
          <button type="button" className="icon-btn" aria-label="Refresh HUD status" onClick={refresh}>
            <RefreshCw size={16} />
          </button>
        }
      />

      <Section title="Live Voice & Avatar Stage" hint="Reuses Avatar3D + Filament 1.82.0">
        <div className="card grid place-items-center gap-3 py-5">
          <Avatar3D
            state={orbState}
            styleId={data.settings.orbStyle}
            mood={data.settings.mood}
            size={188}
            lowMemoryFallback={lowMemory}
          />
          <div className="w-full px-3">
            <Waveform active={orbState !== 'idle'} bars={32} height={32} />
          </div>
          <div className="flex gap-1.5 flex-wrap justify-center">
            {(['idle', 'listening', 'thinking', 'speaking'] as OrbState[]).map((st) => (
              <button key={st} type="button" className="chip" data-active={orbState === st} onClick={() => setOrbState(st)}>
                {st}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 tiny cursor-pointer">
            <input type="checkbox" checked={lowMemory} onChange={(e) => setLowMemory(e.target.checked)} />
            <span>Low-memory 2D Orb fallback</span>
          </label>
        </div>
      </Section>

      <Section title="System & Memory Status" hint="Shared VaniCore snapshot">
        <div className="grid grid-cols-2 gap-2 tiny">
          <div className="card card-tight flex items-center gap-2">
            <Activity size={15} className="accent shrink-0" />
            <div>
              <div className="font-semibold">{snapshot.activeVoiceEngine ?? 'Idle'}</div>
              <div className="muted">Voice Engine</div>
            </div>
          </div>
          <div className="card card-tight flex items-center gap-2">
            <HardDrive size={15} className="accent shrink-0" />
            <div>
              <div className="font-semibold">{Math.round(snapshot.storage.totalLocalStorageBytes / 1024)} KB</div>
              <div className="muted">Local Index</div>
            </div>
          </div>
          <div className="card card-tight flex items-center gap-2">
            <Sparkles size={15} className="accent shrink-0" />
            <div>
              <div className="font-semibold">{snapshot.skillsCount} skills · {snapshot.pluginsCount} plugins</div>
              <div className="muted">Registry</div>
            </div>
          </div>
          <div className="card card-tight flex items-center gap-2">
            <Cpu size={15} className="accent shrink-0" />
            <div>
              <div className="font-semibold">{snapshot.ragDocsCount} docs · {snapshot.tasksCount} tasks</div>
              <div className="muted">Brain &amp; Queue</div>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Custom GLB & Filament 3D Viewer" hint="Zero duplicate 3D libraries">
        <div className="card grid gap-2.5 tiny">
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={glbLicenseOk} onChange={(e) => setGlbLicenseOk(e.target.checked)} className="mt-0.5" />
            <span>I confirm this `.glb` asset is legally licensed (CC0 / CC-BY / owned).</span>
          </label>
          <div className="flex gap-2 flex-wrap">
            <label className="btn cursor-pointer inline-flex items-center gap-2">
              <Box size={15} /> Validate .glb
              <input
                type="file"
                accept=".glb,model/gltf-binary"
                className="hidden"
                onChange={(e) => {
                  void handleGlbFile(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <button type="button" className="btn btn-primary" onClick={() => void openNativeFilament()}>
              Open Filament 3D Viewer
            </button>
          </div>
          {glbNotice && <div className="muted" role="status">{glbNotice}</div>}
        </div>
      </Section>
    </div>
  );
}
