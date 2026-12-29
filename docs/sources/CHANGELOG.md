# Vani Changelog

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
