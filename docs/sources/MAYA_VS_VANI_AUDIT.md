# Original MAYA (`v5.2.83`) vs VANI (`v0.6.0` → `v0.7.0`) Full APK Audit

All numbers below come directly from `zipfile` + `AndroidManifest.xml` inspection of both APKs. No dummy files were added to inflate size, and no proprietary Maya code, custom `.so` binaries, wake-word weights, or copyrighted audio clips were extracted.

## 1. Exact Size Breakdown (`maya-v5.2.83.apk` vs `Vani-v0.6.0.apk`)

| Component | Original MAYA `v5.2.83` (`62,994,006 B` / `60.08 MiB`, 826 files) | VANI `v0.6.0` (`2,180,147 B` / `2.08 MiB`, 500 files) | Why Different |
| --- | --- | --- | --- |
| ML models (`assets/*.tflite`, `.onnx`, `.bin`) | 16 files · `18.90 MiB` raw / `18.90 MiB` comp | 1 file (`DebugProbesKt.bin`) · `0.00 MiB` | No bundled TFLite/ONNX models yet (`v0.7.0` adds SHA-256 Model Manager for official MIT Silero VAD + DTLN-AEC) |
| Native libs (`lib/arm64-v8a/`) | 13 files · `32.89 MiB` raw / `12.87 MiB` comp | 0 files | No ONNX Runtime (`17.57 MB`), TFLite (`3.40 MB`), Barhopper (`4.95 MB`), Filament/gltfio (`5.99 MB`), or proprietary JNI wrappers |
| Native libs (`lib/armeabi-v7a/`) | 8 files · `9.88 MiB` raw / `5.43 MiB` comp | 0 files | Same as above (no ABI filters exist in `build.gradle`; there are simply no `.so` deps) |
| DEX (`classes*.dex`) | 2 files · `17.40 MiB` raw / `8.53 MiB` comp | 1 file · `0.87 MiB` raw / `0.41 MiB` comp | Native Kotlin/Compose + Firebase + ML Kit + Room + Filament vs Capacitor WebView + Java plugins |
| Audio (`assets/` + `res/raw/`) | 151 files · `6.47 MiB` comp (`bn`/`en`/`hi` guides, `maya`/`friday`/`venom` previews, intro films) | 0 files | Proprietary branded audio excluded; `v0.7.0` adds Android TTS + clean-room EN/HI/BN Voice Guardian text guidance |
| `resources.arsc` | `4.63 MiB` | `0.27 MiB` | Native Compose/Material/AppCompat/Play Services resources vs minimal Capacitor shell |
| UI resources (`res/`) | 478 files · `1.59 MiB` comp | 403 files · `0.80 MiB` comp | Vani UI lives primarily in JS/CSS (`dist/`) |
| Fonts | 11 files · `3.06 MiB` raw / `1.38 MiB` comp | 12 files (`woff2`) · `0.13 MiB` | Space Grotesk + JetBrains Mono compressed `woff2` vs full TTFs |
| Other assets / web bundle | 22 files · `0.09 MiB` comp | 17 files · `0.34 MiB` comp | Vani web app bundle (`dist/`) |
| Manifest / META-INF / other | 124 files · `0.07 MiB` comp | 65 files · `0.06 MiB` comp | Fewer third-party SDK metadata files |

Note on `assets/guardian/README.txt` inside Maya: even Maya `v5.2.83` does **not** bundle its 26 MB `rdn2b6s.tflite` / `ecapa6s.tflite` speaker models — it downloads them on demand into `filesDir/guardian_models/<id>/` with SHA-256 verification, `.part` atomic rename, and a `.ok` marker. Vani `v0.7.0` implements the exact same verified storage architecture for **official MIT upstream models** (`VaniModelPlugin.java`).

## 2. Manifest, Services, Receivers & Permissions Comparison

| Component | Original MAYA `v5.2.83` | VANI `v0.6.0` | VANI `v0.7.0` | Status / Plan |
| --- | --- | --- | --- | --- |
| Activities | 19 (Main, Assist, Browser, FaceLock, Watchman, TapSend, TerminalReel, SendToPc, etc.) | 1 (`MainActivity`) | 1 (`MainActivity` + `ASSIST` filter) | Single-activity Capacitor UI covers Chat, Browser, Terminal, RAG, Tools |
| Services | 20 (VoiceInteraction, Recognition, Foreground, Accessibility, NotificationListener, TapHce, Wallpaper, Firebase/MLKit/WorkManager) | **0** | **6** (`VaniForegroundService`, `VaniAccessibilityService`, `VaniNotificationListener`, `VaniVoiceInteractionService`, `VaniVoiceInteractionSessionService`, `VaniRecognitionService`) | Core assistant & automation services restored cleanly |
| Broadcast Receivers | 28 (Reminder, Boot, TaskAlarm, Study, PhoneState, FindPhone, WorkManager, etc.) | 1 (`VaniReminderReceiver`) | 2 (`VaniReminderReceiver`, `VaniBootReceiver`) | Reminders + opt-in boot foreground restore |
| Permissions | 55 (incl. `WRITE_SECURE_SETTINGS`, `REQUEST_DELETE_PACKAGES`, `SEND_SMS`, `CALL_PHONE`, `NFC`) | 6 | 20 (justified mic/camera/flash/alarm/fg/boot/overlay/battery/biometric/media) | Transparent, zero privileged/shady permissions |
| Capacitor Native Plugins | N/A (native Kotlin) | 5 (`Http`, `Secure`, `Speech`, `Tts`, `Tools`) | **7** (+ `VaniAutomation`, `VaniModels`) | Real native OS bridge |
| Voice Languages | `hi`, `en`, `bn` | `hi-IN`, `en-IN`, `en-US`, `en-GB`, `auto` | + **`bn-IN`, `bn-BD`** + EN/HI/BN Voice Guardian RMS gate | Speech & TTS rely on Android system engines |
| Macros | 5 built-in JSON macros (`builtin_macros.json`) | 0 | **6 clean-room declarative macros** + `list_macros` / `run_macro` AI tools | Executes via `VaniAccessibilityService` |
| Skills & Plugins | 8 mobile skills + 6 MIT plugins (separate repos) | 22 offline skills + 8 TS plugins (6 MIT ports) | Preserved (22 skills + 8 plugins + 29+ AI tools) | Fully offline-first & owned under `akashtyagi534-tech` |
| On-device ML Runtimes | ONNX Runtime + TFLite + Filament/gltfio + Barhopper | None | Optional SHA-256 Model Manager (`silero_vad.onnx`, `dtln_aec_128_1/2.tflite`) | Live neural inference AARs pending |

## 3. Legally Excluded Assets (Not Copied)

- Proprietary `com.getmaya.android` DEX code and custom `.so` wrappers (`libhunterstt_jni.so`, `libmaya_aec3.so`, `libmemembed_jni.so`, `libturndetector_jni.so`, `libpockettts_jni.so`).
- Proprietary wake-word TFLite models (`hey_maya`, `hello_maya`, `maya_name`, `wake_up_maya`, `stage2_v7`).
- Branded audio clips (`assets/voices/maya_*.ogg`, `friday_*.ogg`, `venom_*.ogg`, `assets/voice_guide/*`, `res/raw/*.m4a`, `modmc.mp3`).
- Firebase/Play Services keys and server endpoints (`getmaya.online`).

## 4. Still Pending (Honestly Documented)

- Wiring `onnxruntime-android` / LiteRT JNI C++ inference loops so downloaded `silero_vad.onnx` and `dtln_aec_128_*.tflite` actively filter mic PCM frames in real time.
- Custom "Hey Vani" wake-word TFLite model training (via openWakeWord).
- NFC HCE Tap-Send, Live Wallpaper service, CameraX FaceLock/Watchman biometric activity, Termux `RUN_COMMAND` IPC bridge, 3D Filament avatar renderer, and speaker-ID voiceprint enrollment.
- Physical Android device install & end-to-end runtime QA (`adb devices` reported 0 attached devices in this environment).
