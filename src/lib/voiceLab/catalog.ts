/**
 * Vani Voice Lab — Model & Runtime Catalog.
 *
 * Adapted from `akashtyagi534-tech/hunter-tts-lab` (`app/catalog.py`, MIT,
 * commit 03c1b091b31f41f05a1235874205141cc9e9bb8c).
 *
 * ZERO model weights are bundled in Vani. Windows-only launcher zips, CUDA DLLs,
 * and win_amd64 PyTorch wheels are intentionally omitted from Android code.
 * Numbers in `memoryGb` and `secondsPer10sVoice` are the exact measurements
 * recorded in Hunter TTS Lab on 2026-10-08 (Ryzen 5 5600, RTX 5060 Ti 16 GB, 32 GB RAM).
 */

export type VoiceLabModelId = 'chatterbox' | 'voxcpm2' | 'omnivoice';
export type VoiceLabBackend = 'cuda' | 'vulkan' | 'cpu';

export type VoiceLabArtifact = {
  path: string;
  sizeBytes: number;
  sha256: string;
  url: string;
};

export type VoiceLabMemoryProfile = {
  vramGb?: number;
  ramGb: number;
};

export type VoiceLabModelSpec = {
  id: VoiceLabModelId;
  name: string;
  maker: string;
  license: string;
  additionalLicenses: string[];
  /** True when weight license restricts commercial use (requires explicit user opt-in). */
  nonCommercial: boolean;
  homeUrl: string;
  runtime: 'audio.cpp-gguf' | 'python-pytorch';
  androidSupport: 'pc-bridge-only';
  /** Whether a consented reference WAV is mandatory before generating audio. */
  needsReferenceVoice: boolean;
  /** Output sample rate where specified upstream. */
  outputSampleRateHz: number | null;
  totalSizeBytes: number;
  /** Extra temporary disk needed during install (e.g. PyTorch/venv unpack). */
  installDiskHintGb: number;
  primaryArtifact: VoiceLabArtifact;
  /** Additional artifacts needed for OmniVoice (tokenizer + Whisper transcriber). */
  extraArtifacts?: VoiceLabArtifact[];
  memoryGb: Partial<Record<VoiceLabBackend, VoiceLabMemoryProfile>>;
  /** Measured seconds of compute to synthesize 10 seconds of voice on the reference PC. */
  secondsPer10sVoice: Partial<Record<VoiceLabBackend, number>>;
  languageCount: number;
  hindiStrength: 'devanagari' | 'hinglish' | 'multilingual-indic';
  summary: string;
  detail: string;
  /** Always false — wake-word detection is a completely separate module. */
  isWakeWordModel: false;
};

export const VOICE_LAB_SOURCE_COMMIT = '03c1b091b31f41f05a1235874205141cc9e9bb8c';
export const VOICE_LAB_AUDIOCPP_VERSION = 'v0.9.1';
export const VOICE_LAB_TEST_PC = 'Ryzen 5 5600, RTX 5060 Ti 16 GB, 32 GB RAM';

export const PIECE_CHARS = 250;
export const DENSE_PIECE_CHARS = 70;
export const GAP_SECONDS = 0.25;
export const MAX_SCRIPT_CHARS = 20_000;

/** Reference PC inference step counts used by OmniVoice upstream. */
export const OMNI_STEPS = { cuda: 32, cpu: 16 } as const;

const GGUF_BASE =
  'https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/9c78726d0d2cf7ee8511e68ef003490c1251062f';
const OMNI_BASE =
  'https://huggingface.co/k2-fsa/OmniVoice/resolve/c5fdb5ccb189668d56333f77ba2629f4cd7535f4';
const WHISPER_BASE =
  'https://huggingface.co/openai/whisper-large-v3-turbo/resolve/41f01f3fe87f28c78e2fbf8b568835947dd65ed9';

export const VOICE_LAB_MODELS: Record<VoiceLabModelId, VoiceLabModelSpec> = {
  chatterbox: {
    id: 'chatterbox',
    name: 'Chatterbox',
    maker: 'Resemble AI',
    license: 'MIT',
    additionalLicenses: ['audio.cpp runtime: Apache-2.0'],
    nonCommercial: false,
    homeUrl: 'https://github.com/resemble-ai/chatterbox',
    runtime: 'audio.cpp-gguf',
    androidSupport: 'pc-bridge-only',
    needsReferenceVoice: true,
    outputSampleRateHz: null,
    totalSizeBytes: 2_088_393_668,
    installDiskHintGb: 3,
    primaryArtifact: {
      path: 'Chatterbox-GGUF/chatterbox-q8_0.gguf',
      sizeBytes: 2_088_393_668,
      sha256: 'd586dd1aa59613cab8046176fb7ca5ba191c02a9b10ffa5b0d892ed22b470656',
      url: `${GGUF_BASE}/Chatterbox-GGUF/chatterbox-q8_0.gguf`,
    },
    memoryGb: {
      cuda: { vramGb: 3.5, ramGb: 1.4 },
      vulkan: { vramGb: 3.5, ramGb: 1.6 },
      cpu: { ramGb: 3.2 },
    },
    secondsPer10sVoice: { cuda: 4.9, vulkan: 6.4, cpu: 55 },
    languageCount: 19,
    hindiStrength: 'devanagari',
    summary: 'Lightest PC memory footprint. Clear on Devanagari Hindi.',
    detail:
      'Reads Hindi written in Devanagari best. Requires a consented 3–30 s reference WAV. Runs on a host PC via Hunter TTS Lab bridge — NOT directly on Android.',
    isWakeWordModel: false,
  },
  voxcpm2: {
    id: 'voxcpm2',
    name: 'VoxCPM2',
    maker: 'OpenBMB',
    license: 'Apache-2.0',
    additionalLicenses: ['audio.cpp runtime: Apache-2.0'],
    nonCommercial: false,
    homeUrl: 'https://github.com/OpenBMB/VoxCPM',
    runtime: 'audio.cpp-gguf',
    androidSupport: 'pc-bridge-only',
    needsReferenceVoice: false,
    outputSampleRateHz: 48_000,
    totalSizeBytes: 2_955_000_480,
    installDiskHintGb: 4,
    primaryArtifact: {
      path: 'VoxCPM2-GGUF/voxcpm2-q8_0.gguf',
      sizeBytes: 2_955_000_480,
      sha256: 'c8e01ab4416011e12a28f24ede298a1aa5ce64b43f8e8aaad53b1e2fe7c96432',
      url: `${GGUF_BASE}/VoxCPM2-GGUF/voxcpm2-q8_0.gguf`,
    },
    memoryGb: {
      cuda: { vramGb: 5.0, ramGb: 4.1 },
      vulkan: { vramGb: 6.5, ramGb: 6.8 },
      cpu: { ramGb: 9.1 },
    },
    secondsPer10sVoice: { cuda: 4.8, vulkan: 8.6, cpu: 59 },
    languageCount: 30,
    hindiStrength: 'hinglish',
    summary: 'Best at Hinglish. 48 kHz output, higher PC memory.',
    detail:
      'Reads Romanized Hinglish nearly as cleanly as Devanagari Hindi. Works with or without a reference WAV. Runs on a host PC via Hunter TTS Lab bridge — NOT directly on Android.',
    isWakeWordModel: false,
  },
  omnivoice: {
    id: 'omnivoice',
    name: 'OmniVoice (Optional)',
    maker: 'k2-fsa',
    license: 'CC-BY-NC (non-commercial)',
    additionalLicenses: [
      'Boson Higgs Audio 2 Community License (audio tokenizer)',
      'OpenAI Whisper large-v3-turbo: MIT',
      'OmniVoice code: Apache-2.0',
    ],
    nonCommercial: true,
    homeUrl: 'https://github.com/k2-fsa/OmniVoice',
    runtime: 'python-pytorch',
    androidSupport: 'pc-bridge-only',
    needsReferenceVoice: true,
    outputSampleRateHz: null,
    totalSizeBytes: 2_450_344_112 + 805_665_628 + 1_617_824_864,
    installDiskHintGb: 10,
    primaryArtifact: {
      path: 'model.safetensors',
      sizeBytes: 2_450_344_112,
      sha256: '730839316de585f4c8298ec0e1712efc10fb19c6fa4e36eb741cb8d51ebcf6aa',
      url: `${OMNI_BASE}/model.safetensors`,
    },
    extraArtifacts: [
      {
        path: 'audio_tokenizer/model.safetensors',
        sizeBytes: 805_665_628,
        sha256: 'fe7c5e8785e0a05833e1bfc3e002ec7f55af21e306b2e7154a448c1f54ccfb0d',
        url: `${OMNI_BASE}/audio_tokenizer/model.safetensors`,
      },
      {
        path: 'whisper/model.safetensors',
        sizeBytes: 1_617_824_864,
        sha256: '542566a422ae4f3fd23f1ba11add198fca01bbf82e66e6a2857b3f608b1eb9d1',
        url: `${WHISPER_BASE}/model.safetensors`,
      },
    ],
    memoryGb: {
      cuda: { vramGb: 3.0, ramGb: 4.2 },
      cpu: { ramGb: 5.8 },
    },
    secondsPer10sVoice: { cuda: 2.6, cpu: 91 },
    languageCount: 646,
    hindiStrength: 'multilingual-indic',
    summary: 'Optional 646-language Python/PyTorch stack (non-commercial weights).',
    detail:
      'Covers 22 Indian languages via PyTorch on a PC (6–10 GB installed, 11–17 GB temp during setup). Blocked by default due to CC-BY-NC + Boson Higgs Audio 2 Community License; enable only for personal non-commercial use.',
    isWakeWordModel: false,
  },
};

export const VOICE_LAB_MODEL_LIST: VoiceLabModelSpec[] = [
  VOICE_LAB_MODELS.voxcpm2,
  VOICE_LAB_MODELS.chatterbox,
  VOICE_LAB_MODELS.omnivoice,
];

export function formatBytesGb(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
}
