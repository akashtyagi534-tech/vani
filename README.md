# Vani — Voice AI Assistant

Clean-room Android app (`com.akashtyagi.vani`) built with **React 19 + TypeScript + Vite + Tailwind CSS v4 + Capacitor 9**.
Vani is voice-first, works in Hinglish, and is **BYOK** (bring your own key): you add your own Gemini, Groq or OpenRouter key in Settings → Brain. No keys are hardcoded, bundled or shipped.

> Status: **Vani Ultra 4.0 (`v4.0.0`)** — Offline-first Jarvis assistant with a 3-class deterministic router (`local-device` / `local-knowledge` / `online-ai`) executed **before** cloud AI in both `Home.tsx` and `Chat.tsx`, native lifecycle-safe `VaniSystemEventsReceiver` battery/charging/headset/Bluetooth announcements, fixed tool arg mismatches (`set_flashlight`, `set_volume`, `open_app`) + broken `"Aaj"` route, extended `VaniToolsPlugin` & `VaniAccessibilityService` (brightness, multi-stream volume, media stop/seek/now-playing, camera front/rear, quick settings, screenshot API 30+, horizontal swipe scroll, storage stats, clipboard), persistent local command/skill/failed history in System Status, and full audit suite (`VANI_COMPLETE_FEATURE_AUDIT.md`, `VANI_MISSING_FEATURES.md`, `VANI_OFFLINE_CAPABILITY_MATRIX.md`, `VANI_GITHUB_SKILLS_AUDIT.md`, `VANI_ULTRA_4_FINAL_REPORT.md`). Built on `v3.6.0`–`v3.4.0` Frost UI, Girlfriend Mode + strict safety guards, 82 bundled Maya voice clips, and all `v2.9.0`–`v3.3.0` engines. See [docs/sources/CHANGELOG.md](docs/sources/CHANGELOG.md).

## Vani Ultra 4.0 — Offline-First Jarvis & Phone Automation (`4.0.0`)

- **3-Class Deterministic Router (`src/lib/voice/offlineCommands.ts`)**: `local-device`, `local-knowledge`, and `online-ai` — local phone commands execute locally FIRST even when internet is ON and an AI API key is set (zero wasted cloud calls). Supports Hindi, Hinglish, Devanagari, wake-prefix stripping, synonym matching, context follow-ups, cancellation, confirmation gates, safe arithmetic (no `eval`), memory recall, and all 22 bundled skills.
- **Native Battery & Device Intelligence (`VaniSystemEventsReceiver.java`)**: Exempt power/battery manifest receiver + lifecycle-scoped dynamic listeners (`BATTERY_CHANGED`, `HEADSET_PLUG`, `BLUETOOTH_ACL_*` guarded by `BLUETOOTH_CONNECT`), per-event ON/OFF toggles synced across `Automation & Macros` and `Event triggers`, cooldown guard, notification channel, event history, and opt-in one-shot background TTS fallback.
- **Extended Android Controls (`VaniToolsPlugin.java`, `VaniAccessibilityService.java`, `VaniNotificationListener.java`)**: Rich battery temp/health/source/voltage + `StatFs` storage stats, brightness read/set (`WRITE_SETTINGS` + Display Settings fallback), multi-stream volume, media `stop`/`seek_forward`/`seek_backward` + `nowPlaying` (`MediaSessionManager`), explicit front/rear camera photo/video launch, clipboard copy, expanded app aliases + dynamic launcher lookup, `openQuickSettings()`, `takeScreenshot()` (API 30+), left/right gesture scrolling, `listVisibleActions()`, and `stopAutomation()`.
- **Real Bug Fixes**: Fixed `set_flashlight` (`on` → `enabled`), `set_volume` (`delta` → `action`), `open_app` (`app` → `name`) parameter mismatches between `offlineCommands.ts` and `registry.ts`; fixed dead Home `"Aaj"` `'tools/reminders'` route.
- **Command, Skill & Failed History (`src/lib/voice/commandHistory.ts`)**: Persistent capped history rendered inside `Settings → System Status` alongside Offline/Online mode badge and live device capabilities.

## UI parity (new in `3.3.0`)

- **Soft ice-blue Frost skin (`src/index.css`)**: icier blue background with CSS-only bokeh petals, round neumorphic icon buttons, pill buttons/chips/inputs, rounded pill-card lists, bigger 800-weight page titles, a neumorphic bottom-nav bar with a soft-blue active tab and a larger center mic FAB, and a drawer panel with rounded right corners and pill items. Dark themes keep their existing palettes; the new Home layout works in every theme.
- **Reference-style Home (`src/screens/Home.tsx`)**: round menu button + big `Vani` wordmark, service + notification bell with an overlapping procedural avatar bubble, tinted "Free mode · BYOK" banner, two-line greeting (`Good morning,` / name) with a tap-to-open `Bol rahi hai…` status and a Mood/Energy pill on the right, the Orb or `Avatar3D` bust on a petal stage, the three quick pills (Gaane / Padhai / Journal), and a capsule composer with a round send button. Live voice, wake-word, background-service and chat-navigation behaviour is unchanged.
- **Shared header avatar + drawer restyle (`src/ui/HeaderAvatar.tsx`, `src/ui/kit.tsx`, `src/ui/AppDrawer.tsx`)**: every `TopBar` page now shows the round avatar bubble (tap → Settings → Persona); the drawer gets a logo tile, `by akashtyagi534-tech`, pill items and the same KAAM-KAAJ / SYSTEM / AUR groups.
- **Persona-style preset strip (`src/screens/settings/StylePresetSection.tsx`)**: the five Look & Voice presets are now a horizontal strip of cards with a procedural orb thumbnail, name, blurb, tags and a voice-preview button; one tap still applies the preset and persists `style.preset`.
- **Scanner tab (`src/screens/ReferenceScreens.tsx`)**: light ice-blue scan stage and reticle instead of the old dark panel; Yaadein header adds the avatar bubble.
- Clean-room note: layout cues are re-created with Vani's own CSS, procedural Orb/`Avatar3D` and copy. No reference-app code, images, voice files, avatar assets, logo or branding are copied or bundled. See `docs/sources/MAYA_UI_PARITY_V33.md`.

## Maya-parity modules (new in `3.2.0`)

- **3×3 Pattern Unlock (`src/lib/lock/appLock.ts`, `src/ui/PatternPad.tsx`, `src/ui/AppLockGate.tsx`, `AppLockPage.tsx`)**: drag across 9 dots (distinct nodes, min 4) on the lock screen or set a pattern with draw-twice confirmation in Settings → App Lock. Only a random salt + domain-separated 400× iterated SHA-256 digest is stored (`applock.patternSalt` / `applock.patternHash`); legacy `applock.pattern` is dropped on hydration. PIN and pattern share the 5-try → 30 s lockout; the gate defaults to pattern, offers a Pattern/PIN switch when both exist, and keeps the Android biometric button as fallback. Removing one credential keeps the lock armed while the other remains.
- **WhatsApp Group Report Templates (`#/tools/reports`, `ReportsTool.tsx`, `src/lib/reports.ts`)**: five built-in Hinglish templates + your own saved templates (`reportTemplates` state, sanitised, cap 40). `{placeholder}` fields get live value inputs, missing fields are flagged, preview updates as you type. Nothing is sent automatically: "WhatsApp par bhejo" / "Share karo" open an explicit confirmation panel showing the exact final text and recipient, and any edit cancels it. Confirming opens `wa.me` (optional phone) or the Android share sheet / browser share / clipboard.
- **Real Study Mode timer (`#/settings/study`, `StudyModePage.tsx`, `src/lib/study.ts`)**: presets 15/25/45/60 + custom 1–180 min, persisted countdown in `values['study.session']`, pause/resume that survives backgrounding, early-finish confirmation, completion summary (planned/focused/pauses/paused time), session history (`studyLog`, cap 100), optional note saved as `study-note-N.md` in `localFiles` and/or indexed in RAG. Sets `safety.studyMode` while active; the Study flashcards tool links to it.
- **Look & Voice Style presets (`StylePresetSection.tsx`, `src/lib/stylePresets.ts`, Settings → Persona)**: one tap applies a clean-room Vani preset — Warm Companion, Calm Mentor, Sharp Pro, Dramatic Bestie or Vani Classic — changing system-TTS rate/pitch + language preference, theme, orb style/tint, font, mood, avatar mode and a short reply-tone hint in the system prompt. No Maya voice files, avatar assets or brand assets are copied or bundled; this is Vani's own procedural orb/avatar and the device's installed TTS voices. See `docs/sources/MAYA_PARITY_SLICE_V32.md`.

## Maya-parity modules (in `3.1.0`)

- **Real App Lock (`src/lib/lock/*`, `src/ui/AppLockGate.tsx`, `AppLockPage.tsx`)**: the demo App Lock is now a working PIN gate. The 4–6 digit PIN is stored only as a random salt + 400× iterated SHA-256 digest (pure-TS SHA-256, no plaintext), 5 wrong tries trigger a persisted 30-second keypad lockout, the current screen stays mounted under the overlay, Android biometrics unlock through `VaniBiometric`, and backgrounding the app re-locks it. Legacy plaintext `applock.pin` is discarded during hydration. See `docs/sources/MAYA_PARITY_SLICE_V31.md`.
- **Whiteboard (`#/tools/whiteboard`, `WhiteboardTool.tsx`, `src/lib/whiteboard/model.ts`)**: pen + eraser canvas on a logical 1000×700 board, 6 colours, 4 stroke widths, undo, clear, SVG serialisation, "Save PNG" export, "Notes me save (SVG)" into `localFiles`, and "RAG me index karo" summary. Listed in Play & Tools and the App Drawer.
- **Vibes (`#/vibes`, `VibesScreen.tsx`, `src/lib/vibes.ts`)**: Chill / Gym-Energy / Party / Mera favourite presets that set Vani's mood, persist `vibes.current`, offer track search suggestions, native media-key controls, Spotify launch, YouTube search and a copyable Vani prompt.

## Vani Ultra features (new in `2.9.0`)

- **Hey Vani Recording Studio (`VaniWakeWordStudioPlugin.java`, `WakeWordStudioScreen.tsx`)**: Record consented HI/EN 16 kHz mono WAV clips directly on-phone (speaker-ID SHA-256 disjoint splits), export training ZIP to Colab, import trained `model.tflite` via Android SAF (`TFL3`, ≤20 MB, SHA-256), test live, or clear/disable in one tap.
- **Custom `.glb` Avatar Loader + Filament `1.82.0` (`VaniAvatarPlugin.java`, `VaniFilamentViewerActivity.java`, `PersonaPage`)**: License-gated glTF 2.0 import (`≤25 MB`, morph-target check) + native Filament viewer (16 KB aligned `arm64-v8a` & `armeabi-v7a`).
- **`402` Credits Hard-Skip (`fallback.ts`, `agent.ts`, `Home.tsx`)**: Hard-skips depleted providers with zero retry stall until API key changes (non-reversible FNV-1a fingerprint, zero raw secrets stored).
- **Quantization Precision & 16 KB ELF Audit**: `double`-precision NaN/Inf-safe `VaniWakeWordEngine.quantizeInt8`/`quantizeUInt8`/`dequantize` + all `arm64-v8a` `.so` libs verified 16 KB page-size aligned.

## Vani Ultra features (in `2.8.0`)

- **Zero-Key Offline Jarvis Commands (`src/lib/voice/offlineCommands.ts`, `Home.tsx`)**: Time/date, battery, torch, volume, ringer, Wi-Fi/BT/Brightness/NFC shortcuts, open app, quick reminders, and local RAG search execute offline with zero API keys.
- **INT8/UINT8/FP32 Wake-Word Engine & Colab Pipeline (`VaniWakeWordEngine.java`, `scripts/wakeword/`)**: Real `quantizationParams()` support, sensitivity threshold, 2-hit debounce, 1.5s cooldown, speaker-disjoint `collect_dataset.py`, `validate_model.py`, and `train_hey_vani_colab.ipynb`.
- **Human Bust 3D Avatar & GLB Validator (`src/ui/Avatar3D.tsx`, `src/lib/avatar/glbAsset.ts`)**: Stylized head/neck/shoulders bust with blinking, gaze, mood brows, multi-viseme lip-sync, 2D Orb fallback, and binary `.glb` validator (native Filament `.glb` remains pending an approved CC0/CC-BY model).
- **AI Retry & Failover (`src/lib/ai/agent.ts`)**: Transient retry + automatic failover across configured provider keys.
- **Android System Shortcuts (`VaniAutomationPlugin.java`)**: `wifi_panel`, `volume_panel`, `brightness`, `nfc`, `apps`, `location`, and `privacy`.

## Vani Ultra features (in `2.7.0`)

- **Offline Vosk STT Wiring (`speech.ts`, `VoicePage`)**: Select `Offline Vosk (HI / EN-IN)` directly for Home/Chat dictation with transparent fallback to Android `SpeechRecognizer`.
- **Piper Pause/Resume, AudioFocus & Auto-Language (`VaniNeuralTtsPlugin.java`, `language.ts`, `ttsAdapter.ts`)**: Real sample-offset `pause()`/`resume()`, `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`, automatic Hindi/Hinglish vs English voice pack switching, and Remote → Local Piper → Android System fallback cascade.
- **Hardened HTTPS Hunter PC Bridge (`scripts/hunter-tts-bridge.py`)**: TLS 1.2+ flags, `POST /api/pair`, `POST /api/jobs/cancel`, 64 KB / 2000-char caps, and non-loopback auth enforcement.
- **AI Usage Monitor & Web Research (`src/lib/ai/usage.ts`, `src/lib/tools/webSearch.ts`)**: Persistent request/error/token ledger across all 6 providers plus key-free Wikipedia/DuckDuckGo `web_search` tool with exact URL citations.
- **Wake-Word Pipeline & Signed AAB**: `--manifest` leak-free splits + `--quantize-int8` export in `train_hey_vani.py`; `./gradlew bundleRelease` signed `.aab` + checksum alongside `.apk`.

## Vani Ultra features (in `2.6.0`)

- **App-Wide Offline Neural Piper TTS (`ttsAdapter.ts`, `tts.ts`, `VoicePage`, `VaniNeuralTtsPlugin.java`)**: Select `Offline Piper (Sherpa)` in Settings → Voice Engine with `piper_hi_priyamvada_int8`, `piper_hi_pratham_int8`, or `piper_en_lessac_int8`, sequential `queue: 'add'` sentence streaming, instant `flush`/`stop()` barge-in, `autoFallback: false` error handling, and automatic fallback to Android System TTS if unextracted or low-RAM.
- **NFC HCE Devanagari Fix (`VaniHceService.java`)**: `truncateUtf8(payload, 240)` cuts strictly on UTF-8 character boundaries so Hindi text never overflows the 255-byte short APDU limit.
- **R8 Keep Rules (`proguard-rules.pro`)**: Preserves `commons-compress` `bzip2` and `tar` extractor packages in release builds.
- **Consented Wake-Word Collector (`scripts/wakeword/collect_dataset.py`)**: Pure-stdlib 16 kHz mono PCM16 validator with `--consent-confirmed` gate, RMS/clipping filters, SHA-256 dedup, and `dataset_manifest.json` splits.
- **Repo Hygiene**: Removed tracked `__pycache__/*.pyc` artifacts and updated `.gitignore`.

## Vani Ultra features (in `2.5.0`)

- **Offline Neural TTS (`VaniNeuralTtsPlugin.java`)**: `sherpa-onnx-static-link-onnxruntime-1.13.8.aar` + `commons-compress:1.28.0` Tar-Slip-safe `.tar.bz2` extractor + `AudioTrack` PCM streaming & instant `stop()` barge-in.
- **3 Verified MIT `int8` Piper Voice Packs (`src/lib/models/manager.ts`)**: `piper_hi_priyamvada_int8` (20.1 MB), `piper_hi_pratham_int8` (20.0 MB), and `piper_en_lessac_int8` (20.0 MB) — downloaded on demand with verified SHA-256.
- **Native Mic Fixes & JVM DSP Verification**: Added `AudioRecord.STATE_INITIALIZED` + `RECORDSTATE_RECORDING` guards in `VaniVoskPlugin.java` and `VaniSpeakerIdPlugin.java`; verified `Fft512` + `MelFilterbank` numerically on JDK 21.
- **Modernized CI**: `pnpm/action-setup@v6` + `actions/upload-artifact@v7` + SHA-256-verified `sherpa-onnx` AAR fetch (not committed to Git).

## Vani Ultra features (in `2.4.0`)

- **Security Hardening**: `network_security_config.xml` (blocks cleartext HTTP + untrusted user proxy certs), synced Frost launch background in `capacitor.config.ts`, `Code Lab` warning, and `pnpm audit --prod` clean (0 vulnerabilities).
- **Native Plugin Hardening**: Safe recursive `VaniVoskPlugin.deleteModel()` (+ `Delete HI` / `Delete EN-IN` UI), `VaniSpeakerIdPlugin` RMS silence/clipping guard, and `VaniFaceSecurityPlugin` 8 MB / 2048 px OOM-safe decode bounds.
- **License & Governance Docs**: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [MODEL_LICENSES.md](MODEL_LICENSES.md) strictly separating code, weights, and training-dataset restrictions (`OmniVoice` + academic `ArcFace`/`FaceNet` marked `LICENSE BLOCKED`).
- **Wake-Word Pipeline, PC Bridge & Device QA**: `scripts/wakeword/train_hey_vani.py`, optional PC-side `scripts/hunter-tts-bridge.py`, and [docs/qa/DEVICE_QA_CHECKLIST_V24.md](docs/qa/DEVICE_QA_CHECKLIST_V24.md).

## Vani Ultra features (in `2.3.0`)

- **Hunter TTS Lab Native API (`src/lib/voice/ttsAdapter.ts`)**: `hunter-tts-lab` mode implementing `GET /api/ping`, `POST /api/generate`, job polling, WAV fetch, `/api/jobs/cancel` barge-in, and automatic Android TTS fallback.
- **Offline Vosk STT (`VaniVoskPlugin.java`)**: Apache-2.0 `vosk-android:0.3.75` runtime with Zip-Slip protection and verified HI/EN-IN SHA-256 model packs (download on demand in Voice Models).
- **Offline SpeakerNet ID (`MelFilterbank.java`, `SpeakerNetVerifier.java`, `VaniSpeakerIdPlugin.java`)**: 64-bin log-Mel + ONNX `[1,64,T]` → `embs [1,256]` cosine matcher with explicit consent and Keystore AES-256-GCM voiceprint storage.
- **BlazeFace Presence Detector (`BlazeFaceDetector.java`, `VaniFaceSecurityPlugin.java`)**: Bundled `229 KB` Apache-2.0 LiteRT model with 896-anchor decoding + NMS for user-picked foreground images only (no hidden camera capture).
- **Restored CI/CD (`.github/workflows/android.yml`)**: Full `pnpm` + JDK 21 + Android SDK 37.0 + `zipalign` + `apksigner` + `aapt2` + `upload-artifact@v4` (`path: |`) + tag-gated release publishing (run `#43` PASS).

## Vani Ultra features (in `2.2.0`)

- **Modular TTS Adapter (`src/lib/voice/ttsAdapter.ts`, `VoicePage`)**: Offline Android System `TextToSpeech` default plus optional user-hosted OpenAI-compatible `/v1/audio/speech` bridge (e.g. proxy for MIT `hunter-tts-lab` / VoxCPM2 / Chatterbox, Kokoro, or Piper HTTP) with sentence chunking, `AbortController` interruption, Keystore-encrypted optional bearer token, and transparent low-memory / offline / HTTP error fallback.
- **Hunter TTS Lab & Maya Neural TTS Audit (`docs/sources/HUNTER_TTS_AUDIT_V22.md`)**: Verifies independent non-fork MIT mirror `akashtyagi534-tech/hunter-tts-lab` (`03c1b091`), marks `HunterisLive-1/omni-voice` **`LICENSE BLOCKED`** (missing repo `LICENSE` + `CC-BY-NC` weights), and documents Maya's `CC-BY-4.0` Pocket TTS weights separately from MIT code (`libpockettts_jni.so` excluded).
- **Memory Edit/Export & Self-Upgrade Diffs**: Inline Edit/Update (`UPDATE_MEMORY`) + JSON Export in `MemoryPage`; unified `previewDiff` + persistent Approve/Reject decisions in `UltraPage` (`rollbackTag: v2.1.0-pre-v220`).
- **Model Catalog SHA-256 Pins**: Verified upstream Apache-2.0 SHA-256 digests pinned for `blazeface_short_range` and `nemo_speakernet_onnx` (both honestly retained as `native-runtime-pending`).

## Vani Ultra features (in `2.1.0`)

- **Optional 3D Reactive Avatar (`src/ui/Avatar3D.tsx`)**: Canvas 3D orb avatar with blinking eyes, mood expressions, voice lip-sync, and automatic fallback to 2D Orb on `reduceMotion` / low-memory. Native Filament GLB mesh rendering remains `PENDING`.
- **Android 15/16 Safety & Hardware Detection**: API 35+ `onTimeout()` safeguard in `VaniForegroundService.java`; `sdkInt`, `android15Plus`, `android16Plus`, `hasBluetooth`, and `isLowRamDevice` in `getHardwareCapabilities()`.
- **Strict Safe Termux Allowlist**: default-ON allowlist + shell-chaining block in both `src/lib/selfUpgrade.ts` and `VaniTermuxPlugin.java`.
- **RAG Dedup & Update (`src/lib/rag/engine.ts`)**: FNV-1a `contentHash` duplicate guard (`addDocumentDetailed`) + `updateDocument()`.
- **Verified Model Catalog (`src/lib/models/manager.ts`)**: 4 bundled offline models (`silero_vad.onnx`, `dtln_aec_128_{1,2}.tflite`, `yamnet.tflite`) + verified Apache-2.0 catalog entries for `blazeface_short_range`, `nemo_speakernet_onnx`, `vosk_small_hi`, and `vosk_small_en_in` (`native-runtime-pending`).

## Vani Ultra features (in `2.0.0`)

- **Local Skills Library (`skills/` + `src/lib/skills/Skill*.ts`)**: 22 owned clean-room MIT skills with `SKILL.md`, `metadata.json`, `index.json`, alias resolution (`whatsapp-pro`, `chatgpt-image-gen`, `excel-dashboard`, `pdf-maker`), intent matching, permission gating, and local tool execution.
- **Modular Plugins & Logs (`src/lib/plugins/Plugin*.ts`)**: `PluginPermissions`, `PluginRegistry`, `PluginLoader`, persistent execution logs (`vani.plugin.logs.v1`).
- **AI Brain Extended (`src/lib/ai/customProviders.ts`, `fallback.ts`)**: OpenAI, DeepSeek, Local/Ollama OpenAI-compatible client, plus core failover chain (`gemini` / `groq` / `openrouter`).
- **Native Android Ultra**: bundled Apache-2.0 `yamnet.tflite` laughter detection (`YamnetClassifier.java`, opt-in), `AudioFocusRequest` + `getAudioRoute()`, `VaniWallpaperService`, `VaniHceService` (NFC HCE, honest hardware detection), `VaniBiometricPlugin`, explicit-confirm `VaniTermuxPlugin`, `src/lib/selfUpgrade.ts`, and `Settings → Ultra Features`.

## Phase 10 features (in `1.0.0`)

- **Live Hands-Free Voice Conversation (`Home.tsx`)**: stays right on the Orb (default `Live` mode, toggleable to `1-Turn`), streams AI replies with all tools/skills/RAG/memory into `home-live-card`, speaks sentence-by-sentence immediately, handles voice stop commands (`band karo`, `stop listening`, `bye vani`), runs `VaniForegroundService` via the Home shield button, and auto-re-listens after every spoken turn.
- **Bundled MIT Offline Audio Models (`android/app/src/main/assets/models/`)**: SHA-256-verified `silero_vad.onnx` (2.20 MB) + `dtln_aec_128_1.tflite` (2.00 MB) + `dtln_aec_128_2.tflite` (5.28 MB) with MIT license texts, unpacked automatically on first launch for offline Silero VAD + DTLN-AEC echo cancellation and acoustic TTS barge-in monitoring.
- **Streaming TTS & Turn Detection (`src/lib/voice/sentenceBuffer.ts`, `turnDetector.ts`, `tts.ts`, `VaniTtsPlugin.java`)**: `QUEUE_ADD` streaming queue, Hindi danda `।` + Hinglish/English sentence splitter, Bengali `bn` voice ranking, markdown stripping, incomplete-clause pause detector, and TTS survival across `handleOnStop()` when foreground service is running.
- **Expanded Native Automation & Controls**: `scroll_screen`, `open_recents`, `open_notifications_shade`, `RemoteInput` inline notification reply (`reply_notification` + `NotificationsScreen`), `dial_phone`, `compose_sms`, `compose_email`, `compose_whatsapp`, `compose_telegram`, `open_device_setting`, `find_my_phone` alarm ring + stop, and 9 built-in macros.

## Phase 9 features (in `0.9.0`)

- **Soft ice-blue neumorphic UI (`frost` default)**: `#E6EEF8` background, `#0D1B3E` navy text, `#2E86F5` → `#5BB2FF` azure accents, dual raised shadows, inset inputs, rounded pills (all 9 dark/light themes preserved).
- **5-slot bottom nav + live mic handoff**: `Home`, `Scan`, center circular azure mic/stop button synced to real dictation state (also hands off into listening from other tabs), `Yaadein`, and `Chat`.
- **Slide-out `AppDrawer` (`≡`)**: searchable quick access (`Settings me dhundo`) to all tools, settings, marketplaces, models, status, rules, and notifications.
- **Reference screens**: `NotificationsScreen` (live notification buffer + `Sab hatao`), `ScanScreen` (`VANI VISION` HUD + Gemini BYOK OCR + Save to RAG), `YaadeinScreen` (memories CRUD + 5 built-in `Sikhe hue tasks` macro runners), `PersonaPage` (8 orb personas + `Dance karo` + voice preview), and `MessagesSettingsPage` (WhatsApp, Telegram, imo opt-in OFF-by-default auto-reply draft switches + quick open).
- **Messaging aliases**: added `telegram` and `imo` to `VaniToolsPlugin.java`, `<queries>` in `AndroidManifest.xml`, and `open_app` tool metadata.

## Phase 8 features (in `0.8.0`)

- **Real ML audio runtimes**: `com.microsoft.onnxruntime:onnxruntime-android:1.22.0` (`SileroVadProcessor.java`) and `com.google.ai.edge.litert:litert:1.4.0` (`Fft512.java` + `DtlnAecProcessor.java`), `arm64-v8a` + `armeabi-v7a` `.so` libraries included uncompressed for 16 KB alignment.
- **Live PCM DSP pipeline**: `VaniAudioEnginePlugin.java` (16 kHz mono `AudioRecord`, DTLN-AEC → Silero VAD → wake slot, diagnostics), `VaniWakeWordEngine.java` (honest custom TFLite slot with foreground `SpeechRecognizer` fallback when no trained model is present), retry/cancel/verify `VaniModelPlugin.java`, and `Settings → System Status`.

## Phase 7 features (in `0.7.0`)

- **Native Android recovery**: `VaniAccessibilityService` (Payment Guard), `VaniNotificationListener`, `VaniForegroundService`, `VaniBootReceiver` (opt-in), `VaniVoiceInteractionService`, `VaniRecognitionService`, `VaniAutomationPlugin`, declarative macro engine (6 built-in macros), Bengali (`bn-IN`, `bn-BD`) support, and EN/HI/BN Voice Guardian.

## Phase 6 features (in `0.6.0`)

- **Owned Independent Mirrors (`akashtyagi534-tech`)**: `maya-plugins-marketplace` (MIT), `Maya-RAG` (MIT), `hunter-tts-lab` (MIT), `Turmux-setup` (MIT), plus clean-room `vani-skills-catalog` (MIT, 22 skills). Zero runtime requests to `HunterisLive-1`.
- **Skills Marketplace (`Settings → Skills Marketplace`)**: 22 bundled offline clean-room Hinglish/English playbooks (`daily-briefing`, `whatsapp-assistant`, `call-secretary`, `photo-share`, `music-dj`, `phone-care`, `study-focus`, `image-gen-guide`, plus 14 productivity/device/security playbooks), search, category filters, SHA-256 verification, install/uninstall/toggle, playbook viewer, optional read-only diff check against your own repo, and AI tools `list_skills` / `use_skill`.
- **Plugin Marketplace (`Settings → Plugin Marketplace`)**: safe TypeScript ports of all 6 MIT plugins (`dice_and_coin`, `unit_converter`, `password_generator`, `text_toolkit`, `emi_calculator`, `dad_joke`) plus 2 Android-safe utilities (`currency_reference`, `study_math`), permission tags (`offline`/`network`), interactive runner, and AI tool calling. Desktop Python execution is blocked on Android.
- **Local RAG Knowledge Base (`Settings → Knowledge Base (RAG)` & `tools/rag`)**: offline word-window chunking with overlap and page boundaries (modeled on MIT `Maya-RAG`), hybrid TF-IDF + char-trigram cosine search, `[Source: ..., Page ...]` citations, plain-text/MD/CSV/JSON upload + basic uncompressed PDF extraction with honest fallback, `vani.rag.v1` persistence, and AI tools `rag_search` / `rag_add_note`.
- **Security & Ownership (`Settings → Security & Ownership`)**: pinned mirror SHAs & licenses, live independence check, plugin permission audit, Android hardening summary, skipped-unlicensed transparency list, and manual **Self-Upgrade Proposal** queue.
- **Utility Tools**: `Translate` (`tools/translate` — offline phrasebook + BYOK AI), `Camera & OCR` (`tools/ocr` — BYOK Gemini vision → Save to RAG), and `Files & Notes` (`tools/files` — local markdown CRUD → Index in RAG).

## Phase 3 features (new in `0.3.0`)

- **Native speech recognition (`VaniSpeechPlugin.java`)** — wraps Android `SpeechRecognizer` directly, not the WebView:
  - `start / stop / cancel / available` with a fresh recognizer session per start and a `session` id on every event, so late events from an old session are dropped.
  - Events: `ready`, `speech_start`, `rms` (real mic level from `onRmsChanged`, clamped 0–1), `partial`, `final`, `error`, `cancelled`.
  - On-device preference: Android 13+ uses `createOnDeviceSpeechRecognizer()` when available and falls back to the default recognizer; unavailable services and denied mic permission reject cleanly (`unavailable`, `permission_denied`).
  - Friendly error mapping for `no_match`, `speech_timeout`, `network`, `busy`, `permission`, `audio`, `language`, `rate_limit`, `server`, `unknown`.
- **Native TTS (`VaniTtsPlugin.java`)** — wraps Android `TextToSpeech` with `init`, `getVoices`, `speak` and `stop`; queued calls wait for engine init, voices are listed with locale/network info (Hindi and English first), rate/pitch are clamped, and `UtteranceProgressListener` emits `start / done / error` events.
- **Shared voice layer (`src/lib/voice/`)** — engine abstractions (`SpeechEngine`, `TtsEngine`), `useDictation`, `useWakeWord`, `useTts`, a single playback controller (`speakText` / `stopSpeaking` / snapshot subscriptions), alias-tolerant wake matching ("Hey Vani" / "Hai Vaani" / "हे वाणी") and Hinglish error copy. Browser preview falls back to Web Speech APIs; tests inject fake engines.
- **Home** — tap-to-talk orb with permission dialog, live partial transcript, real RMS waveform, error states, wake-word pill (opt-in, off by default) that listens only while Home is in the foreground, pauses on background, restarts with backoff and handles "Hey Vani" + command in one breath. Wake triggers a soft beep if enabled.
- **Chat** — composer mic with floating partial pill, transcripts land in the composer for review (or auto-send in continuous mode), barge-in stops TTS before listening (or explains why it can't when off), auto-speak + "Suno" / Stop go through the shared TTS controller, continuous mode waits for the spoken reply to finish and re-opens the mic, cancels cleanly on stop/new chat/unmount.
- **Voice Engine settings** — real engine status and voice list from the active TTS engine, language picker (`hi-IN`, `en-IN`, `en-US`, `en-GB`, `auto`), native/browser voice select, on-device STT preference, live mic test card (waveform + partial + result + errors), wake-word section with honest foreground-only note, conversation flow sliders and audio-routing preferences marked as advanced preferences.
- **Permissions** — onboarding "Allow mic" and Settings → Permissions "Allow mic" / "Sab allow karo" trigger the real Android `RECORD_AUDIO` dialog via Capacitor `@Permission` (with a clear denied message pointing to Android Settings). Other permission switches remain honest in-app preferences until their system integrations land.
- **State v3** — `voice.lang`, `voice.ttsVoice`, `voice.preferOfflineStt`, `voice.showTranscript`, `voice.wakeBeep`, `beh.voiceIdle`; upgrades reset the previous default-on `wakeEnabled` to opt-in and sanitise voice settings on load/import.

## Phase 2 features (in `0.2.0`)

- **Real AI chat** — Gemini, Groq and OpenRouter clients in `src/lib/ai/`:
  - SSE streaming for all three providers with tokens rendered live in the chat bubble; clean non-streaming fallback if a stream carries no SSE data, and plain-JSON responses on a streaming request are handled transparently.
  - System prompt keeps Vani honest about its current abilities (chat only, no fake device control), uses your name, mood tone and saved memories, and replies in the user's language/style.
  - Multi-turn history with consecutive same-role merging and leading assistant turn trimming; failed/pending replies are never sent back to the model.
- **Native Android HTTP bridge (`VaniHttpPlugin.java`)** — requests go through Android `HttpURLConnection`, not the WebView fetch stack, so there is no CORS:
  - `request()` one-shot calls and `stream()` line-by-line streaming emitted as `httpEvent` events; `abort()` disconnects an active stream so Stop works mid-flight.
  - Timeouts (15s connect, 30s request / 90s stream), 4 MB body cap, HTTPS-only by manifest (`usesCleartextTraffic="false"`).
- **Clear error handling** — friendly Hinglish messages for missing key, 401/403 invalid key, 402 credits, 429 rate limit (with `Retry-After`), 5xx server, 404/400 bad model, Gemini safety blocks, timeouts, offline/network failures, empty replies and aborts. Provider error bodies are compacted and long tokens redacted.
- **Chat controls** — send, live typing indicator, Stop (keeps partial text, marks "Rok diya"), "Dobara koshish karo" on errors, regenerate, copy, "Suno" TTS, auto-speak option, provider + model chip that opens a model picker sheet (provider switch with saved-key status, curated model list, custom model ID).
- **Secure key storage (`VaniSecurePlugin.java` + `src/lib/secrets.ts`)**:
  - Android Keystore AES-256-GCM key (alias `vani.secrets.v1`, non-exportable, hardware-backed where available); only random IV + ciphertext are kept in app-private storage. No `androidx.security` dependency.
  - API keys are never written to `vani.app.v1` (the app state blob) or any backup. Phase 1 keys stored in `localStorage` are captured on load and migrated into secure storage once, then removed from persisted state.
  - Browser preview / jsdom tests use a separate fallback vault (`vani.secrets.v1`); Android builds always select the Keystore driver.
- **Brain & Providers** — per-provider model (curated chips + custom ID, remembered per provider), real live connection test (sends a tiny "Reply with OK" request), masked saved keys, delete key, temperature, auto-speak, store-status pill (Keystore vs dev fallback) and storage explanation.
- **Onboarding** — "Test & save" performs a real connectivity check before saving; "Bina test ke save karo" saves without testing; errors are shown clearly.
- **Backup & Restore** — export excludes API keys by default (opt-in toggle with a plain-text warning); import sends any included keys straight to secure storage and updates the app state without them.
- **Persistence** — debounced save (120 ms) with a flush on unmount; hydration settles any reply that was mid-stream when the app closed.

## Phase 1 features (still included)

- **Splash + 5-step onboarding**: name, BYOK provider/key (skippable), permissions, reliability guides, done.
- **Home**: greeting, animated orb that reacts to `idle / listening / thinking / speaking / connecting / error`, mood picker, quick prompts, transcript peek, input dock (quick prompts jump into Chat and get a real reply).
- **Chat**: multiple conversations, history sheet, clear chat, suggestions, TTS "Suno".
- **Play**: Chess (vs simple bot), Snake, Ludo, Carrom + 7 tools (Terminal, Market Watch, Browser, Study, Images, Code Lab, PC Relay) as UI scaffolds with local demo content.
- **Settings — 21 pages in 4 groups** with search:
  - You: Personal, Voice Engine, Appearance, Memory, Permissions
  - Brain: Brain & Providers, Agents (18 switches), Connectors
  - Experience: Triggers, Accessibility, Battery, App Lock, Screen Lock, SOS, Study, Shortcuts, Decision Log
  - Data: Backup & Restore, Experimental "Secret Settings" (passcode: `vani`), About
- **10 original themes**: `midnight, obsidian, abyss, ember, rosewood, nocturne, aurora, cherry, frost, daybreak` (8 dark + 2 light — `frost` and `daybreak` — all via CSS variables).
- **8 original orb styles**: Nebula Core, Quantum Rings, Prism Shard, Pulse Reactor, Particle Swarm, Neural Mesh, Solar Flare, Aurora Veil — pure canvas 2D, theme-aware, reduced-motion aware.
- **Design system** in `src/index.css`: tokens for all themes, `.card`, `.list`, `.btn`, `.input`, `.sheet`, `.bottom-nav`, `.topbar`, toggles, sliders, chips, safe-area handling.
- **State**: React context + reducer + localStorage (`vani.app.v1`), strict sanitisation on load and on backup import. Secrets live outside this blob in the secure store.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19, TypeScript 7, Tailwind CSS v4, lucide-react icons |
| Fonts | Space Grotesk Variable, JetBrains Mono (bundled via Fontsource) |
| Build | Vite 8, Vitest 5 + jsdom (88 tests) |
| AI | Native `fetch` on web, `VaniHttp` Capacitor plugin on Android; SSE streaming + JSON fallback |
| Secrets | `VaniSecure` Capacitor plugin → Android Keystore AES-256-GCM; localStorage dev fallback only |
| Shell | Capacitor 9 (`@capacitor/core`, `@capacitor/android`) |
| Android | minSdk 26, compile/targetSdk 37, AGP 9.4.1, Gradle 9.8.2, JDK 21 |

## Layout

```
src/
  App.tsx, main.tsx        shell, boot splash, router, bottom nav
  index.css                design system + 10 theme token blocks
  lib/
    themes.ts, orbs.ts, moods.ts, backup.ts
    native.ts              Capacitor plugin proxies (VaniHttp, VaniSecure) + isNativeAndroid()
    secrets.ts             secure key store drivers, legacy migration, load/save/clear
    ai/
      catalog.ts           providers, labels, curated model catalog, resolveModel
      errors.ts            AiError codes + Hinglish messages, status mapping, redaction
      transport.ts         HttpTransport interface; native + fetch transports
      providers.ts         request builders + response/error/safety parsers
      client.ts            streamChat() + testConnection()
  store/                   state.ts (types, defaults, reducer, sanitise), AppStore.tsx
  ui/                      Orb, Waveform, kit primitives, BottomNav, ModelPicker
  screens/                 Splash, Onboarding, Home, Chat, Play, play/Games, tools/Tools
  screens/settings/        registry, Page shell, custom pages, GenericPage, hub
tests/                     app.test.ts, ai.test.ts, secrets.test.ts, app.dom.test.tsx
assets/logo.svg            master mark (drives web + Android icons)
scripts/                   gen-web-icons.mjs, build-android-local.sh
android/                   Capacitor Android project (committed, minus generated files)
  app/src/main/java/com/akashtyagi/vani/
    MainActivity.java      registers local plugins before the bridge starts
    VaniHttpPlugin.java    native HTTP request/stream/abort bridge
    VaniSecurePlugin.java  Android Keystore AES-256-GCM secret store
.github/workflows/android.yml
```

## Security model (API keys)

- **No hardcoded keys** — the repo contains only test placeholders; nothing ships in the APK.
- **Keys stay on-device** — stored via `VaniSecure` in Android Keystore (AES-256-GCM, random IV per write). They are never part of `vani.app.v1`, never logged, and never included in backups unless the user explicitly enables "API keys bhi include karo" for export.
- **Migration** — Phase 1 stored keys in localStorage; on first launch the old blob is cleaned immediately and those keys are moved into the secure store (existing secure values win).
- **Transport** — keys are sent only in request headers to the selected provider (`x-goog-api-key` for Gemini, `Authorization: Bearer` for Groq/OpenRouter), never in URLs. Android clears on-device backup (`allowBackup="false"`) and blocks cleartext HTTP.
- **Browser preview only** — `pnpm dev` and jsdom tests use an isolated `vani.secrets.v1` vault as a stand-in; the Android build always picks the Keystore driver.
- **Never commit** keystores, `keystore.env`, `*.p12`, `*.jks`, `.env` files or exported backups containing keys. `.gitignore` already excludes them.

## Commands

```bash
pnpm install
pnpm dev            # local dev server (browser fallback transport + vault)
pnpm typecheck      # tsc --noEmit
pnpm test           # 140 unit + jsdom tests with mocked network and fake voice engines
pnpm build          # tsc --noEmit && vite build
pnpm build:android  # web build + cap sync + signed release APK -> artifacts/
```

`pnpm build:android` uses `$HOME/.vani-keystore/keystore.env` when present (points Gradle at the release keystore); otherwise the APK is signed with the debug key. On Termux/Android arm64 the script automatically points Gradle at the native `aapt2`.

## Android signing

The permanent release keystore lives **outside** the repo at `~/.vani-keystore/vani-release.p12` (alias `vani`, PKCS12). Never commit `*.p12`, `*.jks`, `keystore.env` or `vani-keystore.b64`.

To let GitHub Actions sign releases with the same key, add four repo secrets (via `gh` or Repo → Settings → Secrets and variables → Actions):

```bash
gh secret set VANI_KEYSTORE_BASE64   < ~/.vani-keystore/vani-keystore.b64
# values from ~/.vani-keystore/keystore.env:
gh secret set VANI_KEYSTORE_PASSWORD --body "<VANI_KEYSTORE_PASSWORD>"
gh secret set VANI_KEY_PASSWORD      --body "<VANI_KEY_PASSWORD>"
gh secret set VANI_KEY_ALIAS         --body "vani"
```

If the keystore secret is missing, CI still builds and uploads an APK using the debug key (with a loud warning + summary note) — handy for forks/PRs, but those builds won't update an installed release build in place.

The workflow lives in `.github/workflows/android.yml`:
- **PRs**: tests + build + artifact.
- **Push to `main` / tag `v*` / manual dispatch**: tests + build + signed APK + GitHub Release `v<package.json version>` with APK and `.sha256`.
- Version is single-sourced from `package.json` (`VANI_VERSION_NAME`), `versionCode = semver×10000 + GITHUB_RUN_NUMBER % 10000`.

## Testing

`pnpm test` runs 140 tests with no real network access and fake speech/TTS engines:

- `tests/ai.test.ts` — request builders for all three providers, SSE + JSON parsing, in-stream errors, safety blocks, error-status mapping, web transport (chunk splitting, timeouts, aborts, Retry-After), native transport against a fake `VaniHttp` plugin (events, errors, abort), `streamChat` streaming/fallback/missing-key flows, and `testConnection`.
- `tests/secrets.test.ts` — web and native drivers, failure wrapping, legacy key migration without overwriting newer keys.
- `tests/app.test.ts` — themes, orbs, reducer (including streaming reply lifecycle), hydration/migration (`settings.model` → per-provider models, interrupted replies), persistence never writes keys, backup rules, settings registry.
- `tests/voice.test.ts` — wake-word matching (Hinglish/Devanagari spellings, custom phrases), language/error helpers, native `VaniSpeech`/`VaniTts` drivers against fake plugins (sessions, permission errors, voice mapping, rate/pitch clamps), TTS playback controller state.
- `tests/voice.dom.test.tsx` — `useDictation`, `useWakeWord` and the wake loop as unit-level hooks with a fake speech engine: permission flows, partials, stop fallback, idle timeout, cancel, wake trigger/resume/backoff/visibility pause.
- `tests/app.dom.test.tsx` — jsdom smoke tests with mocked `fetch` and fake speech/TTS engines: onboarding (including real mic permission), navigation, live streaming reply, no-key CTA, 429 error + retry, Stop with partial text, Brain live test + secure save + model switch, backup import into secure storage, all 21 settings pages and game/tool routes, Home/onboarding dictation, wake-word command, Chat dictation + Suno + barge-in + continuous mode, Voice Engine voice list/preview/mic test, Permissions mic request.

## Clean-room

Vani is an original app. The UI code, design tokens, themes, copy, orb renderers, strings and icons are written from scratch. No code, assets, strings or branding from any other app are included. The app never includes API keys; network requests happen only when the user sends a chat message or taps a connection test, and go only to the provider they selected.

## Roadmap

- **Phase 1 (done, `v0.1.0`):** full UI shell, design system, themes, orbs, navigation, local state, tests, Android build, CI/CD.
- **Phase 2 (done, `v0.2.0`):** real BYOK AI in Chat (Gemini, Groq, OpenRouter) through a native Android HTTP bridge; SSE streaming + fallback; provider/model picker with custom IDs; stop/retry/copy/Suno; clear error & rate-limit handling; Android Keystore secret storage + legacy migration; backup defaults; unit/UI tests.
- **Phase 3 (done, `v0.3.0`):** real voice — native `SpeechRecognizer` STT with partials + RMS waveform, native `TextToSpeech` with voice list, foreground "Hey Vani" wake word, dictation in Home and Chat, barge-in, continuous mode, on-device STT preference, real microphone permission dialog, Voice Engine settings and fallback engines for browser/tests.
- **Phase 4 (done, `v0.4.0`):** tools & skills — wire agents and tools (reminders, weather, study, code, PC relay), decision log, AI system prompt reflects sub-agent state, and real system integrations.
- **Phase 5 (done, `v0.5.0`):** polish, accessibility audit, release hardening (background wake service, app lock, native permission deep-links), Play Store listing.
- **Phase 6 (done, `v0.6.0`):** permanent source ownership under `akashtyagi534-tech`, independent MIT mirrors, Skills Marketplace (22 offline), Plugin Marketplace (8 Android-safe, 6 MIT ports), local offline RAG with citations, Security & Ownership dashboard, self-upgrade proposals, Translate, Camera & OCR, Files & Notes.
