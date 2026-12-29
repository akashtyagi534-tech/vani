/**
 * Verified Open-Source Model Manager catalog for Vani v0.7.0.
 * Every SHA-256 and byte count below was fetched directly from the official
 * upstream MIT GitHub repositories (NOT extracted from any third-party APK).
 */

export type ModelRuntimeStatus = 'downloadable' | 'native-runtime-pending';

export type ModelCatalogEntry = {
  id: string;
  name: string;
  category: 'vad' | 'aec' | 'wakeword' | 'classifier';
  fileName: string;
  url: string;
  bytes: number;
  sha256: string;
  license: string;
  upstreamRepo: string;
  description: string;
  runtimeNote: string;
  status: ModelRuntimeStatus;
};

export const OPEN_SOURCE_MODELS: ModelCatalogEntry[] = [
  {
    id: 'silero_vad_onnx',
    name: 'Silero VAD (ONNX)',
    category: 'vad',
    fileName: 'silero_vad.onnx',
    url: 'https://raw.githubusercontent.com/snakers4/silero-vad/master/src/silero_vad/data/silero_vad.onnx',
    bytes: 2_204_103,
    sha256: 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31',
    license: 'MIT',
    upstreamRepo: 'https://github.com/snakers4/silero-vad',
    description: 'Human speech detection gate (reduces false triggers in noisy rooms).',
    runtimeNote: 'Downloads & verifies SHA-256 offline. Live inference requires ONNX Runtime Android AAR.',
    status: 'native-runtime-pending',
  },
  {
    id: 'dtln_aec_stage1',
    name: 'DTLN-AEC Stage 1 (TFLite)',
    category: 'aec',
    fileName: 'dtln_aec_128_1.tflite',
    url: 'https://raw.githubusercontent.com/breizhn/DTLN-aec/main/pretrained_models/dtln_aec_128_1.tflite',
    bytes: 1_996_600,
    sha256: '8d241b3a732af8ca140b2e30043e56a6c3c7800c46e22c26f4eea2f70974ad1e',
    license: 'MIT',
    upstreamRepo: 'https://github.com/breizhn/DTLN-aec',
    description: 'Acoustic echo cancellation neural model (stage 1 — spectral masking).',
    runtimeNote: 'Downloads & verifies SHA-256 offline. Live inference requires LiteRT / TFLite JNI AAR.',
    status: 'native-runtime-pending',
  },
  {
    id: 'dtln_aec_stage2',
    name: 'DTLN-AEC Stage 2 (TFLite)',
    category: 'aec',
    fileName: 'dtln_aec_128_2.tflite',
    url: 'https://raw.githubusercontent.com/breizhn/DTLN-aec/main/pretrained_models/dtln_aec_128_2.tflite',
    bytes: 5_277_012,
    sha256: '350bb01a1152ae3cabe09fe5e868ef2f7d8b988a9f22aae44f140195f6493126',
    license: 'MIT',
    upstreamRepo: 'https://github.com/breizhn/DTLN-aec',
    description: 'Acoustic echo cancellation neural model (stage 2 — time-domain refine).',
    runtimeNote: 'Downloads & verifies SHA-256 offline. Live inference requires LiteRT / TFLite JNI AAR.',
    status: 'native-runtime-pending',
  },
];

export const EXCLUDED_PROPRIETARY_ASSETS: { item: string; approxSize: string; reason: string }[] = [
  { item: 'Custom wake-word TFLite models (hey/hello/wake_up_maya)', approxSize: '5.65 MiB', reason: 'Proprietary Maya wake words — train custom "Hey Vani" models via openWakeWord instead.' },
  { item: 'Voice preview OGGs (maya/friday/venom)', approxSize: '0.71 MiB', reason: 'Proprietary branded voice clips — Vani uses Android TTS voices & Bengali/Hindi/English guides.' },
  { item: 'Intro films & onboarding audio (res/raw/*.m4a, modmc.mp3)', approxSize: '4.60 MiB', reason: 'Proprietary copyrighted audio assets.' },
  { item: 'Custom JNI libs (hunterstt, maya_aec3, memembed, turndetector, pockettts)', approxSize: '2.5 MB raw', reason: 'Closed-source C++/JNI wrappers compiled for Maya only.' },
  { item: 'Bundled ML runtimes (onnxruntime, tflite, barhopper, filament/gltfio)', approxSize: '31.9 MB raw (arm64)', reason: 'Add only when JNI inference/3D avatar is wired — avoids dead APK bloat.' },
  { item: 'Voice Guardian speaker-ID graphs (rdn2b6s / ecapa6s)', approxSize: '26 MB (server-hosted)', reason: 'Even Maya v5.2.83 does not bundle these — it downloads them on demand from its server.' },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
