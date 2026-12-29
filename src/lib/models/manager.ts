/**
 * Verified Open-Source Model Manager catalog for Vani v0.7.0.
 * Every SHA-256 and byte count below was fetched directly from the official
 * upstream MIT GitHub repositories (NOT extracted from any third-party APK).
 */

export type ModelRuntimeStatus = 'ready-native-runtime' | 'downloadable' | 'native-runtime-pending';

export type ModelCatalogEntry = {
  id: string;
  name: string;
  category: 'vad' | 'aec' | 'wakeword' | 'classifier' | 'tts';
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
    runtimeNote: 'Wired to ONNX Runtime Android 1.22.0 (SileroVadProcessor.java, 16 kHz [1,576] + state [2,1,128]).',
    status: 'ready-native-runtime',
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
    runtimeNote: 'Wired to Google LiteRT 1.4.0 (DtlnAecProcessor.java, 512-pt FFT / 128-sample hop).',
    status: 'ready-native-runtime',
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
    runtimeNote: 'Bundled offline in APK assets/models/ (Google LiteRT 1.4.0, runs with Stage 1).',
    status: 'ready-native-runtime',
  },
  {
    id: 'yamnet_laughter',
    name: 'YAMNet Audio Classifier (TFLite)',
    category: 'classifier',
    fileName: 'yamnet.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite',
    bytes: 4_126_810,
    sha256: '4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf',
    license: 'Apache-2.0',
    upstreamRepo: 'https://github.com/tensorflow/models/tree/master/research/audioset/yamnet',
    description: 'AudioSet 521-class sound classifier powering opt-in laughter detection [13..18].',
    runtimeNote: 'Bundled offline in APK assets/models/ (Google LiteRT 1.4.0, YamnetClassifier.java).',
    status: 'ready-native-runtime',
  },
  {
    id: 'blazeface_short_range',
    name: 'BlazeFace Short-Range Detector (TFLite)',
    category: 'classifier',
    fileName: 'blaze_face_short_range.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    bytes: 229_746,
    sha256: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
    license: 'Apache-2.0',
    upstreamRepo: 'https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector',
    description: 'Lightweight face presence detector (not identity recognition).',
    runtimeNote: 'Bundled offline in APK assets/models/ (Google LiteRT 1.4.0, BlazeFaceDetector.java, foreground image-only). FaceNet identity recognition remains pending.',
    status: 'ready-native-runtime',
  },
  {
    id: 'nemo_speakernet_onnx',
    name: 'NeMo SpeakerNet Verification (ONNX)',
    category: 'classifier',
    fileName: 'nemo_en_speakerverification_speakernet.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/nemo_en_speakerverification_speakernet.onnx',
    bytes: 23_411_863,
    sha256: '14ede0144b3cdc70c2a4d263c4822d974c26cf64bb7d27453891a0db979e1abd',
    license: 'Apache-2.0',
    upstreamRepo: 'https://github.com/k2-fsa/sherpa-onnx',
    description: 'Speaker verification embedding model for local voiceprint enrollment.',
    runtimeNote: 'Wired to ONNX Runtime (MelFilterbank.java + SpeakerNetVerifier.java + VaniSpeakerIdPlugin.java Keystore AES-256-GCM enrollment). Download on demand via Voice Models.',
    status: 'downloadable',
  },
  {
    id: 'vosk_small_hi',
    name: 'Vosk Offline Hindi STT',
    category: 'wakeword',
    fileName: 'vosk-model-small-hi-0.22.zip',
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip',
    bytes: 44_458_845,
    sha256: '7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48',
    license: 'Apache-2.0',
    upstreamRepo: 'https://alphacephei.com/vosk/models',
    description: 'Offline Hindi speech-to-text acoustic + language model pack.',
    runtimeNote: 'Wired to com.alphacephei:vosk-android:0.3.75 (VaniVoskPlugin.java, Zip-Slip-safe extract). Download on demand via Voice Models.',
    status: 'downloadable',
  },
  {
    id: 'vosk_small_en_in',
    name: 'Vosk Offline English (India) STT',
    category: 'wakeword',
    fileName: 'vosk-model-small-en-in-0.4.zip',
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip',
    bytes: 37_573_330,
    sha256: '20663dcac4d5cb783a579c54d98339344a688e4ec6e1b4a4b059fd1235454cc7',
    license: 'Apache-2.0',
    upstreamRepo: 'https://alphacephei.com/vosk/models',
    description: 'Offline Indian English speech-to-text pack.',
    runtimeNote: 'Wired to com.alphacephei:vosk-android:0.3.75 (VaniVoskPlugin.java, Zip-Slip-safe extract). Download on demand via Voice Models.',
    status: 'downloadable',
  },
  {
    id: 'piper_hi_priyamvada_int8',
    name: 'Piper Hindi Female TTS (Priyamvada int8)',
    category: 'tts',
    fileName: 'vits-piper-hi_IN-priyamvada-medium-int8.tar.bz2',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-hi_IN-priyamvada-medium-int8.tar.bz2',
    bytes: 21_097_319,
    sha256: '2997c7bbc211e524af83dfdffe7712942f10bd76c079a526af2e09d1f36a92f2',
    license: 'MIT',
    upstreamRepo: 'https://huggingface.co/rhasspy/piper-voices',
    description: 'Offline natural Hindi female neural voice (int8 quantized, Sherpa-ONNX Piper).',
    runtimeNote: 'Wired to sherpa-onnx-static-1.13.8 (VaniNeuralTtsPlugin.java, Tar-Slip-safe .tar.bz2 extract + AudioTrack PCM).',
    status: 'downloadable',
  },
  {
    id: 'piper_hi_pratham_int8',
    name: 'Piper Hindi Male TTS (Pratham int8)',
    category: 'tts',
    fileName: 'vits-piper-hi_IN-pratham-medium-int8.tar.bz2',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-hi_IN-pratham-medium-int8.tar.bz2',
    bytes: 20_987_965,
    sha256: '20f568c56207c13b9a0d9478aec8b7d1449122e618aeebc7211f6abc942b58b7',
    license: 'MIT',
    upstreamRepo: 'https://huggingface.co/rhasspy/piper-voices',
    description: 'Offline natural Hindi male neural voice (int8 quantized, Sherpa-ONNX Piper).',
    runtimeNote: 'Wired to sherpa-onnx-static-1.13.8 (VaniNeuralTtsPlugin.java, Tar-Slip-safe .tar.bz2 extract + AudioTrack PCM).',
    status: 'downloadable',
  },
  {
    id: 'piper_en_lessac_int8',
    name: 'Piper English TTS (Lessac int8)',
    category: 'tts',
    fileName: 'vits-piper-en_US-lessac-medium-int8.tar.bz2',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium-int8.tar.bz2',
    bytes: 20_969_179,
    sha256: 'f1c6d0295cf16087b05f80fdca5b44daca5cd78e2c425d419a42ba34929805f9',
    license: 'MIT',
    upstreamRepo: 'https://huggingface.co/rhasspy/piper-voices',
    description: 'Offline natural English neural voice (int8 quantized, Sherpa-ONNX Piper).',
    runtimeNote: 'Wired to sherpa-onnx-static-1.13.8 (VaniNeuralTtsPlugin.java, Tar-Slip-safe .tar.bz2 extract + AudioTrack PCM).',
    status: 'downloadable',
  },
];

export const EXCLUDED_PROPRIETARY_ASSETS: { item: string; approxSize: string; reason: string }[] = [
  { item: 'Custom wake-word TFLite models (hey/hello/wake_up_maya)', approxSize: '5.65 MiB', reason: 'Proprietary Maya wake words — train custom "Hey Vani" models via openWakeWord; Vani wake slot is ready at filesDir/vani_models/hey_vani_wakeword/model.tflite.' },
  { item: 'Voice preview OGGs (maya/friday/venom)', approxSize: '0.71 MiB', reason: 'Proprietary branded voice clips — Vani uses Android TTS voices & Bengali/Hindi/English guides.' },
  { item: 'Intro films & onboarding audio (res/raw/*.m4a, modmc.mp3)', approxSize: '4.60 MiB', reason: 'Proprietary copyrighted audio assets.' },
  { item: 'Custom JNI libs (hunterstt, maya_aec3, memembed, turndetector, pockettts)', approxSize: '2.5 MB raw', reason: 'Closed-source C++/JNI wrappers compiled for Maya only.' },
  { item: 'Voice Guardian speaker-ID graphs (rdn2b6s / ecapa6s)', approxSize: '26 MB (server-hosted)', reason: 'Even Maya v5.2.83 does not bundle these — it downloads them on demand from its server.' },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
