# Vani Changelog

## v1.0.0 — 2026-12-29 (Maya Feature-Parity: Live Continuous Voice, Streaming TTS, Bundled MIT ML Models & Expanded Native Controls)

- **Live Hands-Free Voice Conversation on Home (`Home.tsx`):** Default `Live` mode keeps conversation directly on the Home Orb (no redirect to Chat), streams AI replies with full tools/skills/RAG/memory right inside `home-live-card`, speaks sentence-by-sentence immediately as tokens arrive, supports voice stop commands (`band karo`, `stop listening`, `bye vani`), supports Background Voice Service toggle (`BG` shield button → `VaniForegroundService`), and automatically loops back to listening after TTS finishes.
- **Sentence-by-Sentence Streaming TTS (`sentenceBuffer.ts`, `tts.ts`, `VaniTtsPlugin.java`):** Added `queue: 'flush' | 'add'` (`TextToSpeech.QUEUE_ADD` on Android, non-cancelling queue on Web Speech), FIFO `enqueueSpeechChunk()` / `finishSpeechQueue()` controller, Hindi danda `।` + Hinglish/English splitter stripping markdown artifacts, Bengali (`bn`) TTS priority right after Hindi (`hi`), and kept TTS alive across `handleOnStop()` when `VaniForegroundService` is running.
- **Smart Turn Detection (`turnDetector.ts`):** Hinglish/Hindi/English end-of-turn detector handling incomplete clause markers (`aur`, `lekin`, `and`, `because`, `और`, `लेकिन`, `...`) and stop phrases.
- **Bundled Official MIT Audio ML Models (`android/app/src/main/assets/models/`):** Bundled SHA-256-verified `silero_vad.onnx` (`2,204,103 B`), `dtln_aec_128_1.tflite` (`1,996,600 B`), and `dtln_aec_128_2.tflite` (`5,277,012 B`) with MIT `LICENSE` files and `noCompress 'onnx', 'tflite'`. `VaniAudioEnginePlugin.java` auto-unpacks them on first use into `filesDir/vani_models/` so Silero VAD + DTLN-AEC run **100% offline out of the box** and power acoustic **barge-in monitoring** during TTS playback (zero mic contention with `SpeechRecognizer`).
- **Expanded Native Automation & Device Tools (`VaniAccessibilityService.java`, `VaniNotificationListener.java`, `VaniAutomationPlugin.java`, `registry.ts`, `macros/engine.ts`):** Added `scrollScreen`, `openRecents`, `openNotificationsShade`, `RemoteInput` inline notification replies (`replyNotification` + inline box in `NotificationsScreen`), `dialPhone` (`ACTION_DIAL`), `composeSms` (`smsto:`), `composeEmail` (`mailto:`), `compose_whatsapp`, `compose_telegram`, `openDeviceSetting`, `findMyPhone` (looping alarm ringtone + stop), and 3 new built-in macros (9 total).

## v0.9.0 — 2026-12-29 (Soft Ice-Blue Neumorphic Reference UI, Drawer, Scan, Yaadein, Notifications, Persona & Messaging)

- Upgraded `frost` to the default soft ice-blue neumorphic UI (`#E6EEF8`, `#0D1B3E`, `#2E86F5` → `#5BB2FF`, raised dual shadows, inset inputs, rounded pills). All 9 other themes preserved.
- Replaced 4-slot bottom nav with 5-slot reference bottom bar: `Home` · `Scan` · `[Center Azure Mic/Stop FAB]` · `Yaadein` · `Chat`.
- Added slide-out `AppDrawer` (`≡`) with live search (`Settings me dhundo`) covering all tools, settings, marketplaces, models, status, and rules.
- Added dedicated `NotificationsScreen` (exact raised neumorphic card + `Sab hatao` + live `VaniNotificationListener` buffer + `Vani v0.9.0` update notes), `ScanScreen` (`VANI VISION` OCR HUD), `YaadeinScreen` (memories CRUD + `Sikhe hue tasks` macro runner with `Chalao`), `PersonaPage` (8 orb personas + `Dance karo` animation + voice preview), and `MessagesSettingsPage` (WhatsApp/Telegram/imo opt-in OFF-by-default auto-reply settings).
- Added `telegram` and `imo` app launch aliases in `VaniToolsPlugin.java`, `<queries>` in `AndroidManifest.xml`, and `open_app` tool description.
- Preserved all v0.8.0 ONNX Runtime 1.22.0 (Silero VAD), Google LiteRT 1.4.0 (DTLN-AEC), live `AudioRecord` PCM engine, 6 native Android services, 22 offline skills, 8 plugins, local RAG, and signing keystore.

## v0.8.0 — 2026-12-29 (Real ONNX Runtime Silero VAD, LiteRT DTLN-AEC, Live AudioEngine & Status Dashboard)

- Integrated **`com.microsoft.onnxruntime:onnxruntime-android:1.22.0`** and **`com.google.ai.edge.litert:litert:1.4.0`** (`arm64-v8a` + `armeabi-v7a` ABI filters, explicit R8 keep rules).
- Added **`SileroVadProcessor.java`** (real ONNX Runtime session matching official `snakers4/silero-vad` `[1, 576]` 64-sample context + `[2, 1, 128]` state + `sr=16000` int64; plus v4 fallback & live self-test).
- Added **`Fft512.java`** (pure-Java 512-pt Radix-2 Cooley-Tukey FFT/rfft/irfft) and **`DtlnAecProcessor.java`** (real LiteRT dual-stage processor matching official `breizhn/DTLN-aec` `run_aec.py` tensor order `in[0]=mag/est, in[1]=states, in[2]=lpb` + overlap-add + live self-test).
- Added **`VaniWakeWordEngine.java`** (honest pluggable TFLite wake-word slot; reports clearly when no trained "Hey Vani" `.tflite` model is installed and falls back to `SpeechRecognizer` in foreground).
- Added **`VaniAudioEnginePlugin.java`** (real 16 kHz mono `AudioRecord` PCM capture, hardware AEC/NS when available, DTLN-AEC → Silero VAD → wake slot pipeline, safe foreground/pause lifecycle, throttled `audioTelemetry` events, and `runDiagnostics()`).
- Upgraded **`VaniModelPlugin.java`** with up to 3 automatic retries with backoff, cancellation, leftover `.part` recovery, and live disk SHA-256 re-verification (`verifyModel`).
- Added **`Settings → System Status`** (`SystemStatusPage`) dashboard categorizing every subsystem honestly as Working / Partial / Awaiting Permission / Unavailable / Not Trained.

## v0.7.0 — 2026-12-29 (Native Android Recovery, Macros, Voice Guardian & Model Manager)

- Completed exact byte-level APK audit (`docs/sources/MAYA_VS_VANI_AUDIT.md`): explained the `2.08 MiB` vs `60.08 MiB` difference with zero dummy padding.
- Added 6 real native Android services + boot receiver: `VaniAccessibilityService` (with Payment Guard on UPI/banking apps), `VaniNotificationListener` (local 40-item buffer), `VaniForegroundService` (`microphone|dataSync` + Stop button), `VaniBootReceiver` (opt-in only), `VaniVoiceInteractionService`, `VaniVoiceInteractionSessionService`, and `VaniRecognitionService` (plus `ASSIST` intent filter on `MainActivity`).
- Added 2 new Capacitor native plugins: `VaniAutomationPlugin` (live OS permission status, Android Settings deep links, screen read/tap/type/back/home, notifications, torch/flashlight, alarm/timer, share sheet, launchable app list) and `VaniModelPlugin` (HTTPS-only SHA-256-verified `.part` atomic downloader with `StatFs` free-space checks and `.ok` markers).
- Added clean-room declarative Macro Engine (`src/lib/macros/engine.ts`) with 6 built-in macros wired into AI tools (`list_macros`, `run_macro`, `read_screen`, `read_notifications`, `set_flashlight`, `set_alarm`, `set_timer`, `share_text`).
- Added Bengali (`bn-IN`, `bn-BD`) voice language options and acoustic **Voice Guardian** (`src/lib/voice/guardian.ts`) with RMS noise-floor gating and EN/HI/BN guidance copy.
- Added **Automation & Macros** (`settings/macros`) and **Voice Models** (`settings/models`) settings screens (27 total settings pages).
- Verified exact byte counts and SHA-256 checksums for official MIT upstream models (`silero_vad.onnx`, `dtln_aec_128_1.tflite`, `dtln_aec_128_2.tflite`) — downloaded on demand, never extracted from third-party APKs.

## v0.6.0 — 2026-12-29 (Owned Brain, Skills, Plugins, Local RAG & Security)

- Created 4 independent MIT GitHub mirrors under `akashtyagi534-tech` (`maya-plugins-marketplace`, `Maya-RAG`, `hunter-tts-lab`, `Turmux-setup`) with full git history, tags, licenses, and SHAs verified.
- Published independent clean-room MIT repository `akashtyagi534-tech/vani-skills-catalog` (22 Hinglish/English playbooks with deterministic LF-normalized SHA-256 hashes).
- Vendored MIT reference snapshots (`vendor/maya-plugins-marketplace/`, `vendor/Maya-RAG/`), clean-room APK architecture report (`vendor/maya-apk-recovery/APK_ANALYSIS.md`), and complete provenance manifest (`docs/sources/PROVENANCE.json`).
- Added **Skills Marketplace** (`Settings → Skills Marketplace`): 22 offline bundled playbooks, search, categories, install/uninstall, enable/disable, SHA-256 display, permission tags, optional read-only check against `akashtyagi534-tech/vani-skills-catalog` (never auto-replaces), and AI tools `list_skills` / `use_skill`.
- Added **Plugin Marketplace** (`Settings → Plugin Marketplace`): safe TypeScript ports of all 6 MIT plugins (`dice_and_coin`, `unit_converter`, `password_generator`, `text_toolkit`, `emi_calculator`, `dad_joke`) plus 2 Android-safe utilities (`currency_reference`, `study_math`), permission declarations, live runner, and direct AI Chat tool integration. Desktop Python execution is blocked on Android.
- Added **Local RAG Knowledge Base** (`Settings → Knowledge Base (RAG)` and `tools/rag`): word-window chunking with overlap and page attribution, hybrid TF-IDF + character trigram cosine search, `[Source: ..., Page ...]` citations, plain-text/Markdown/JSON/CSV upload plus basic uncompressed PDF text extraction with honest fallback, persistent `vani.rag.v1` storage, and AI tools `rag_search` / `rag_add_note`.
- Added **Security & Ownership Dashboard** (`Settings → Security & Ownership`): live independence scan confirming zero `HunterisLive-1` runtime dependencies, mirror/SHA/license viewer, plugin permission audit, Keystore/hardening status, and manual **Self-Upgrade Proposal** queue.
- Added real working utility tools: **Translate** (`tools/translate`), **Camera & OCR** (`tools/ocr` via Gemini BYOK vision when online), and **Files & Notes** (`tools/files` with direct "Index in RAG" integration).
- Preserved all v0.5.0 features, 10 themes, 8 orb styles, 21 original settings pages, backup compatibility, and existing tests.
