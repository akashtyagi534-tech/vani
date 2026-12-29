# Vani Changelog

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
