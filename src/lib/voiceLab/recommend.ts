/**
 * Vani Voice Lab — Hardware fit & Android feasibility recommender.
 *
 * Adapted from `akashtyagi534-tech/hunter-tts-lab` (`app/recommend.py`, MIT).
 * Pure functions so host PC profiles and Android phone profiles can be unit-tested
 * without probing system hardware.
 */

import { VOICE_LAB_MODELS, type VoiceLabBackend, type VoiceLabModelId } from './catalog';

export const VRAM_SPARE_GOOD = 2.0;
export const VRAM_SPARE_TIGHT = 0.5;
export const RAM_SPARE_GOOD = 4.0;
export const RAM_SPARE_TIGHT = 2.0;
export const MIN_GPU_GB = 3.5;

export type HostGpu = {
  vendor: 'nvidia' | 'amd' | 'intel' | 'other';
  name: string;
  vramGb: number;
  integrated?: boolean;
  driverMajor?: number;
};

export type HostHardware = {
  ramGb: number;
  diskFreeGb?: number;
  avx2?: boolean;
  gpus?: HostGpu[];
};

export type FitLevel = 'good' | 'tight' | 'no';

export type ModelFitReport = {
  id: VoiceLabModelId;
  level: FitLevel;
  device: VoiceLabBackend;
  needGb: number;
  haveGb: number;
  unit: 'VRAM' | 'RAM';
  recommended: boolean;
  secondsPer10sEstimate: number;
  note: string;
};

export type HostPlan = {
  device: VoiceLabBackend;
  pick: VoiceLabModelId | null;
  gpuName: string | null;
  models: ModelFitReport[];
  notes: string[];
};

function chooseDevice(hw: HostHardware, prefer: 'auto' | 'cuda' | 'vulkan' | 'cpu'): {
  device: VoiceLabBackend;
  gpu: HostGpu | null;
} {
  const gpus = hw.gpus || [];
  const nvidia = gpus.filter((g) => g.vendor === 'nvidia' && g.vramGb >= MIN_GPU_GB);
  const other = gpus.filter(
    (g) => (g.vendor === 'amd' || g.vendor === 'intel') && !g.integrated && g.vramGb >= MIN_GPU_GB,
  );
  if (prefer === 'cpu') return { device: 'cpu', gpu: null };
  if (nvidia.length > 0 && (prefer === 'auto' || prefer === 'cuda')) {
    return { device: 'cuda', gpu: nvidia[0] };
  }
  if ((other.length > 0 || nvidia.length > 0) && (prefer === 'auto' || prefer === 'vulkan')) {
    return { device: 'vulkan', gpu: other[0] || nvidia[0] };
  }
  return { device: 'cpu', gpu: null };
}

function deviceForModel(modelId: VoiceLabModelId, chosen: VoiceLabBackend): VoiceLabBackend {
  return VOICE_LAB_MODELS[modelId].memoryGb[chosen] ? chosen : 'cpu';
}

function rateModel(
  modelId: VoiceLabModelId,
  chosenDevice: VoiceLabBackend,
  hw: HostHardware,
  gpu: HostGpu | null,
): Omit<ModelFitReport, 'recommended'> {
  const spec = VOICE_LAB_MODELS[modelId];
  const device = deviceForModel(modelId, chosenDevice);
  const need = spec.memoryGb[device] || { ramGb: 9.1 };
  const isCpu = device === 'cpu';
  const want = isCpu ? need.ramGb : need.vramGb || need.ramGb;
  const have = isCpu ? hw.ramGb : gpu?.vramGb || 0;
  const good = isCpu ? RAM_SPARE_GOOD : VRAM_SPARE_GOOD;
  const tight = isCpu ? RAM_SPARE_TIGHT : VRAM_SPARE_TIGHT;
  const unit: 'VRAM' | 'RAM' = isCpu ? 'RAM' : 'VRAM';

  let level: FitLevel = 'no';
  let note = `Needs ~${want} GB ${unit}; host has ${have} GB.`;
  if (have >= want + good) {
    level = 'good';
    note = `Fits comfortably (~${want} GB ${unit} needed, ${have} GB available).`;
  } else if (have >= want + tight) {
    level = 'tight';
    note = `Tight fit (~${want} GB ${unit} needed, ${have} GB available). Close heavy apps first.`;
  }
  if (device !== chosenDevice) {
    note = `${spec.name} lacks ${chosenDevice.toUpperCase()} backend here; falls back to CPU. ${note}`;
  }

  return {
    id: modelId,
    level,
    device,
    needGb: want,
    haveGb: have,
    unit,
    secondsPer10sEstimate: spec.secondsPer10sVoice[device] ?? 91,
    note,
  };
}

/** Recommends Chatterbox / VoxCPM2 / OmniVoice for a companion PC running Hunter TTS Lab. */
export function recommendForHost(
  hw: HostHardware,
  prefer: 'auto' | 'cuda' | 'vulkan' | 'cpu' = 'auto',
): HostPlan {
  const notes: string[] = [];
  let { device, gpu } = chooseDevice(hw, prefer);

  let chatterboxFit = rateModel('chatterbox', device, hw, gpu);
  let voxFit = rateModel('voxcpm2', device, hw, gpu);
  if (device !== 'cpu' && chatterboxFit.level === 'no' && voxFit.level === 'no') {
    notes.push(`${gpu?.name || 'GPU'} has insufficient VRAM for core models; falling back to CPU.`);
    device = 'cpu';
    gpu = null;
    chatterboxFit = rateModel('chatterbox', device, hw, gpu);
    voxFit = rateModel('voxcpm2', device, hw, gpu);
  }
  const omniFit = rateModel('omnivoice', device, hw, gpu);

  let pick: VoiceLabModelId | null = null;
  if (device !== 'cpu' && voxFit.level === 'good') {
    pick = 'voxcpm2';
  } else if (chatterboxFit.level !== 'no') {
    pick = 'chatterbox';
  } else if (voxFit.level !== 'no') {
    pick = 'voxcpm2';
  }

  if (pick === null) {
    notes.push('Host memory is too low for all Voice Lab models (8 GB RAM minimum recommended).');
  }
  if (device === 'cpu' && hw.avx2 === false) {
    notes.push('CPU lacks AVX2; synthesis will be much slower than reference timings.');
  }
  if (typeof hw.diskFreeGb === 'number' && hw.diskFreeGb < 6) {
    notes.push(`Only ${hw.diskFreeGb} GB free disk. Core models need 3–4 GB (OmniVoice needs 10+ GB).`);
  }

  return {
    device,
    pick,
    gpuName: gpu?.name || null,
    models: [
      { ...voxFit, recommended: pick === 'voxcpm2' },
      { ...chatterboxFit, recommended: pick === 'chatterbox' },
      { ...omniFit, recommended: false },
    ],
    notes,
  };
}

export type AndroidFeasibility = {
  canRunDesktopModelsLocally: false;
  recommendedPhoneMode: 'hunter-pc-bridge' | 'vani-piper-offline' | 'android-system-tts';
  headline: string;
  reasons: string[];
};

/** Honest assessment for Android phones: never pretends 2–5 GB PC GGUF/PyTorch weights fit on-device. */
export function assessAndroidDevice(opts: {
  ramGb?: number;
  hasPcBridge: boolean;
  hasPiperOfflinePack?: boolean;
}): AndroidFeasibility {
  const reasons = [
    'Chatterbox (2.09 GB), VoxCPM2 (2.96 GB), and OmniVoice (4.87 GB + PyTorch) exceed safe Android app RAM and APK size limits.',
    'None of those models ship an Android ARM64 NPU/CPU inference binary inside Vani.',
    'Voice cloning runs only on a user-hosted PC running Hunter TTS Lab over HTTPS (`scripts/hunter-tts-bridge.py`).',
  ];
  if (opts.hasPcBridge) {
    return {
      canRunDesktopModelsLocally: false,
      recommendedPhoneMode: 'hunter-pc-bridge',
      headline: 'PC Bridge connected: Voice Lab cloning available with automatic Piper/System fallback.',
      reasons,
    };
  }
  if (opts.hasPiperOfflinePack) {
    return {
      canRunDesktopModelsLocally: false,
      recommendedPhoneMode: 'vani-piper-offline',
      headline: 'No PC Bridge connected: using offline Sherpa-ONNX Piper TTS on device.',
      reasons,
    };
  }
  return {
    canRunDesktopModelsLocally: false,
    recommendedPhoneMode: 'android-system-tts',
    headline: 'No PC Bridge connected: using Android System TTS fallback on device.',
    reasons,
  };
}
