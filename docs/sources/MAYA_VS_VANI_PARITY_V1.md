# Maya `v5.2.83` vs Vani `v1.0.0` Exact Feature-by-Feature Comparison

Based strictly on direct inspection of `maya-v5.2.83.apk` (`com.getmaya.android`) and Vani `v1.0.0` (`com.akashtyagi.vani`) source code. No proprietary Maya DEX code, `.so` wrappers, wake-word weights, or branded audio clips were copied.

| Feature / Subsystem | Maya `v5.2.83` | Vani `v1.0.0` | Status |
| --- | --- | --- | --- |
| Live continuous voice conversation on Home Orb | Yes (`MayaAssistActivity`, `MayaVoiceInteractionSessionService`) | Yes — default `Live` mode on `Home.tsx`, stays on Orb, saves turns to Chat history, auto-re-listens after reply | **Implemented** |
| Streaming sentence-by-sentence TTS | Yes (streaming audio sink) | Yes — `SentenceStreamBuffer` + `VaniTtsPlugin` `QUEUE_ADD` + FIFO queue (`enqueueSpeechChunk`) | **Implemented** |
| Smart turn detection (mid-sentence pause vs end) | Yes (`libturndetector_jni.so` / `TurnNative`) | Clean-room Hinglish/Hindi/English `turnDetector.ts` + voice stop commands | **Implemented (heuristic)** |
| Acoustic Echo Cancellation (DTLN-AEC Stage 1 & 2) | Yes (`assets/dtln/dtln_aec_128_{1,2}.tflite`, MIT) + `libmaya_aec3.so` | **Bundled offline** in `assets/models/` (exact MIT upstream SHA-256) wired to Google LiteRT 1.4.0 (`DtlnAecProcessor.java`) + HW AEC/NS | **Implemented & Bundled** |
| Voice Activity Detection (Silero VAD) | Yes (`assets/guardian/silero_vad.tflite`) | **Bundled offline** `silero_vad.onnx` (exact MIT upstream SHA-256) wired to ONNX Runtime 1.22.0 (`SileroVadProcessor.java`) | **Implemented & Bundled** |
| Acoustic Barge-In during TTS playback | Yes (`Aec3Native`) | Yes — `VaniAudioEnginePlugin` (`bargeInMonitor: true`) runs DTLN-AEC + Silero VAD while `SpeechRecognizer` is closed (zero mic contention) | **Implemented** |
| Background voice service notification | Yes (`MayaForegroundService`) | Yes — `VaniForegroundService` (`microphone\|dataSync`, Stop action, Home shield toggle); TTS survives `handleOnStop()` when active | **Implemented** |
| Hindi / Hinglish / English / Bengali STT & TTS | Yes (`hi`, `en`, `bn`) | Yes — `hi-IN`, `en-IN`, `en-US`, `en-GB`, `bn-IN`, `bn-BD`, `auto`; `hi` + `bn` ranked first in `VaniTtsPlugin.java` | **Implemented** |
| Wake word | Proprietary `hey/hello/wake_up_maya.tflite` | Foreground `SpeechRecognizer` fallback + ready custom `.tflite` slot (`VaniWakeWordEngine.java`). **No trained neural `"Hey Vani"` `.tflite` bundled yet.** | **Fallback Only** |
| On-device neural STT (offline Whisper / Vosk) | Custom `libhunterstt_jni.so` | Android `createOnDeviceSpeechRecognizer()` preference on Android 13+ (no bundled offline STT weights yet) | **OS-Dependent** |
| On-device neural TTS (PocketTTS) | Custom `libpockettts_jni.so` | Android system `TextToSpeech` (offline voices if installed on phone) | **OS-Dependent** |
| Accessibility automation & macros | `MayaAccessibilityService` + 5 JSON macros | `VaniAccessibilityService` (read, tap, type, scroll up/down, back, home, recents, shade, open app, Payment Guard) + **9 clean-room built-in macros** | **Implemented** |
| Notification reading & direct reply | `MayaNotificationListener` | `VaniNotificationListener` (40-item local buffer + `RemoteInput` inline reply in `NotificationsScreen` & `reply_notification` tool) | **Implemented** |
| Phone / SMS / Email / WhatsApp / Telegram / imo | Intents & messaging flows | `dial_phone` (`ACTION_DIAL`), `compose_sms`, `compose_email`, `compose_whatsapp`, `compose_telegram`, `open_app` (`whatsapp`/`telegram`/`imo`), `open_device_setting`, `Messages & Auto-Reply` switches (default OFF, draft-only) | **Implemented (Safe User-Confirmed)** |
| Find My Phone ring alarm | `FindPhoneStopReceiver` / `RingActivity` | `find_my_phone` tool (looping Android alarm `Ringtone` + Stop) | **Implemented** |
| Camera OCR & RAG knowledge base | ML Kit / RAG | `ScanScreen` + `tools/ocr` (BYOK Gemini Vision → Save to RAG) + local offline TF-IDF/trigram RAG with citations | **Implemented (OCR needs Gemini key)** |
| Skills & Plugin Marketplaces | Separate Hunter repos | 22 offline clean-room skills + 8 safe TS plugins (6 MIT ports) owned under `akashtyagi534-tech` | **Implemented** |
| Soft ice-blue neumorphic UI, Drawer, Yaadein, Persona | Native Compose UI | `frost` default theme, 5-slot bottom bar with live mic FAB, searchable `AppDrawer`, `Notifications`, `Scan`, `Yaadein`, `Persona` (`Dance karo`) + 9 extra themes | **Implemented** |
| NFC HCE Tap-Send | `TapHceService`, `TapSendActivity` | Not ported yet | **Pending** |
| Live Wallpaper | `MayaWallpaperService` | Not ported yet | **Pending** |
| CameraX FaceLock / Watchman | `FaceLockActivity`, `WatchmanActivity` | Not ported yet (uses standard app lock / biometric pref) | **Pending** |
| 3D GLB Avatar (`Filament`/`gltfio`) | `libfilament-jni.so`, `libgltfio-jni.so` | 8 canvas 2D reactive Orb styles + CSS Dance mode | **Alternative (2D Orb)** |
| Speaker-ID Voiceprint Guardian (`rdn2b6s` / `ecapa6s`) | On-demand server download (~26 MB) | Acoustic RMS Voice Guardian (`guardian.ts`, EN/HI/BN guidance) — speaker-ID weights not hosted | **Partial (Acoustic Gate)** |
| Laughter detector (`yamnet.tflite`) | `assets/hasi/yamnet.tflite` | Not ported yet | **Pending** |
| Cloud Push & Telemetry (`Firebase`, `OpsUploader`) | Maya backend (`getmaya.online`) | Intentionally omitted (100% independent, zero telemetry) | **Excluded by Design** |
| Termux `RUN_COMMAND` IPC bridge | `TermuxPermissionActivity` | In-app local terminal simulator (`tools/terminal`) | **Pending (IPC Bridge)** |
