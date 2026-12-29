# Third-Party Notices — Vani Ultra (`v2.4.0`)

This document tracks **software library and repository licenses** separately from **machine-learning model weights** (see [MODEL_LICENSES.md](MODEL_LICENSES.md) for weights and training-dataset terms). All upstream copyright and license notices remain intact.

## 1. Web / TypeScript Dependencies (`package.json`)

| Package | License | Purpose |
|---|---|---|
| `react`, `react-dom` | `MIT` | UI framework |
| `@capacitor/core`, `@capacitor/android` | `MIT` | Android WebView bridge & native plugins |
| `lucide-react` | `ISC` | Icon library |
| `@fontsource-variable/space-grotesk` | `OFL-1.1` | Bundled Space Grotesk UI font |
| `@fontsource/jetbrains-mono` | `OFL-1.1` | Bundled JetBrains Mono font |
| `tailwindcss`, `@tailwindcss/vite` | `MIT` | Styling (build-time) |
| `vite`, `typescript`, `vitest`, `jsdom` | `MIT` / `Apache-2.0` | Build & test tooling |

## 2. Native Android Dependencies (`android/app/build.gradle`)

| Artifact | Author | License | Notes |
|---|---|---|---|
| `androidx.appcompat`, `coordinatorlayout`, `core-splashscreen` | Android Open Source Project | `Apache-2.0` | Core AndroidX UI |
| `com.microsoft.onnxruntime:onnxruntime-android:1.22.0` | Microsoft | `MIT` | Executes `silero_vad.onnx` & `nemo_en_speakerverification_speakernet.onnx` |
| `com.google.ai.edge.litert:litert:1.4.0` | Google | `Apache-2.0` | Executes `dtln_aec_128_{1,2}.tflite`, `yamnet.tflite`, `blaze_face_short_range.tflite` |
| `com.alphacephei:vosk-android:0.3.75` | Alpha Cephei | `Apache-2.0` | Offline Hindi & Indian-English STT runtime (`libvosk.so`) |
| `net.java.dev.jna:jna:5.18.1` | JNA Project | `Apache-2.0` / `LGPL-2.1` | Transitive dependency of `vosk-android` |
| `sherpa-onnx-static-link-onnxruntime-1.13.8.aar` | `k2-fsa/sherpa-onnx` | `Apache-2.0` | Offline Piper VITS neural TTS runtime (downloaded at build time, SHA-256 verified) |
| `org.apache.commons:commons-compress:1.28.0` | Apache Software Foundation | `Apache-2.0` | Tar-Slip-safe `.tar.bz2` extraction for Piper voice packs |

## 3. Clean-Room & Mirrored Repositories (`akashtyagi534-tech/*`)

| Mirror / Source | Upstream Attribution | License | Runtime Dependency? |
|---|---|---|---|
| `akashtyagi534-tech/vani-skills-catalog` (`skills/`) | Clean-room Vani playbooks | `MIT` | Local offline copy bundled in `skills/` |
| `akashtyagi534-tech/maya-plugins-marketplace` | HunterisLive (`vendor/maya-plugins-marketplace/`) | `MIT` | Ported safely to TypeScript |
| `akashtyagi534-tech/Maya-RAG` | HunterisLive (`vendor/Maya-RAG/`) | `MIT` | Word-window chunking + citation architecture |
| `akashtyagi534-tech/hunter-tts-lab` (`03c1b091`) | The Hunter AI (HunterisLive) | `MIT` | None (optional user-hosted PC server) |
| `HunterisLive-1/omni-voice` | Unlicensed wrapper | **NONE (`LICENSE BLOCKED`)** | **EXCLUDED** — not mirrored, copied, or bundled |

## 4. Bundled License Files in APK (`android/app/src/main/assets/models/`)

- `LICENSE_SILERO_VAD.txt` (`MIT` — `snakers4/silero-vad`)
- `LICENSE_DTLN_AEC.txt` (`MIT` — `breizhn/DTLN-aec`)
- `LICENSE_YAMNET_APACHE2.txt` (`Apache-2.0` — TensorFlow AudioSet YAMNet)
- `LICENSE_BLAZEFACE_APACHE2.txt` (`Apache-2.0` — Google MediaPipe BlazeFace Short-Range)

## 5. Excluded Proprietary Assets

Vani does **not** extract, bundle, or redistribute proprietary binaries or media from `maya-v5.2.83.apk`, including:
- `libpockettts_jni.so` and custom Maya C++/JNI libraries (`hunterstt`, `maya_aec3`, `memembed`, `turndetector`)
- Branded voice clips (`maya`/`friday`/`venom` OGGs) and onboarding media
- Proprietary wake-word `.tflite` graphs (`hey_maya`, `hello_maya`, `wake_up_maya`)
- API keys, credentials, or private server endpoints
