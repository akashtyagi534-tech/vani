# Clean-Room Architectural Analysis — `maya-v5.2.83.apk`

> This document records observed metadata and high-level architecture only. No proprietary DEX/Java/Kotlin code, custom `.so` binaries, wake-word/voice model weights, copyrighted audio clips, branding, or secrets were extracted or copied into Vani.

## Package Metadata (Observed)

- Package: `com.getmaya.android`
- Version: `5.2.83` (`versionCode: 300`)
- SDK: `minSdkVersion 26`, `targetSdkVersion 34`
- Compressed APK size: `62.99 MB` (`100.15 MB` uncompressed across `826` entries)

## Size Breakdown

| Entry | Files | Raw MB | Compressed MB |
| --- | ---: | ---: | ---: |
| `assets/` | 119 | 22.49 | 22.11 |
| `lib/arm64-v8a/` | 13 | 34.49 | 13.50 |
| `res/` | 558 | 9.57 | 7.71 |
| `classes.dex` | 1 | 13.50 | 6.87 |
| `lib/armeabi-v7a/` | 8 | 10.36 | 5.70 |
| `resources.arsc` | 1 | 4.85 | 4.85 |
| `classes2.dex` | 1 | 4.74 | 2.08 |

## Major Assets & Native Stack Categories

- Audio ML: DTLN-AEC (`assets/dtln/`, MIT license noted in `assets/licences/`), Silero VAD (`assets/guardian/`), YAMNet laugh classifier (`assets/hasi/`), 7 wake-word TFLite models (`assets/wakeword/`).
- Vision/3D/Inference runtimes: ONNX Runtime, TensorFlow Lite, Filament + gltfio, ML Kit Barcode (`libbarhopper_v3.so`).
- TTS/STT/Embeddings/Turn detection JNI libraries: `libpockettts_jni.so`, `libhunterstt_jni.so`, `libmaya_aec3.so`, `libmemembed_jni.so`, `libturndetector_jni.so`.
- UI Fonts (OFL): Inter, JetBrains Mono, Lilita One, Nunito, Rajdhani.
- Built-in automation concepts (`assets/macros/builtin_macros.json`): accessibility label-based macro patterns (`open_app_by_name`, `tap_text`, `type_text`, `wait_for_screen_text`, `read_screen_text`, `go_back`).

## High-Level Android Component Families (55 declared)

- Default assistant role (`VoiceInteractionService`, `VoiceInteractionSessionService`, `RecognitionService`, `AssistActivity`)
- Always-on foreground service & lifecycle receivers (boot, phone state, driving, reminders, alarms)
- Automation (`AccessibilityService`, `NotificationListener`)
- Security & lock screens (PIN/biometric/face lock, watchman, owner voice fingerprint)
- NFC Tap-Send (HCE + transfer service)
- Productivity & companion screens (in-app browser, Termux bridge, terminal reel, PC relay, study mode, find phone, live wallpaper, screen capture projection, OAuth connector redirect, wiki memory worker)

## Recovery Status in Vani v0.6.0

- **Implemented cleanly in Vani:** BYOK multi-provider streaming AI, native STT/TTS, foreground wake-word loop, reminders/alarms, device controls, study flashcards, decision log, Android Keystore AES-256-GCM secrets, 22 offline Skills Marketplace, 8 Android-safe Plugins Marketplace, Local RAG with citations, Security & Ownership dashboard, Self-Upgrade proposals, Translate, Camera/OCR (BYOK vision), Files & Notes.
- **Not yet implemented as native Android services (honestly pending):** Native `AccessibilityService` macro runner, `NotificationListener`, `VoiceInteractionService` default assistant role, NFC HCE Tap-Send, FaceLock/Watchman camera lock, Termux `RUN_COMMAND` native bridge, on-device ONNX/TFLite AEC/VAD/wake-word models, and 3D Filament avatar rendering.
