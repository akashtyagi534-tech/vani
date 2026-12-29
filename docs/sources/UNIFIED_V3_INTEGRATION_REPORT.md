# Vani Ultra v3.0.0 — Unified Integration Report

- **Integration branch:** `feat/vani-ultra-v3` (branched from `feat/voice-lab` `9b30f31`, preserving `backup/pre-v3.0.0` and `v2.9.0` at `a80651c`)
- **Package ID:** `com.akashtyagi.vani`
- **Signing identity:** Preserved (`d1c6d8beca392b680dfbe6edae92d7d53bf35863b9e67ca79109fdbcd39a181c`)

## 1. Source Audit & Classification (All 8 Expected Modules)

| Module | GitHub / Local Source | License & SHA | Classification | Unified Result in Vani v3.0.0 |
| --- | --- | --- | --- | --- |
| `hunter-tts-lab` | `akashtyagi534-tech/hunter-tts-lab` | MIT (`03c1b091`) | Partially → **INTEGRATED** | Mounted `VoiceLabScreen` at `#/voice-studio`, connected to `VaniVoiceManager` mutex & PC bridge fallback. Portable stdlib `voice_lab_backend/`. Verbatim MIT `LICENSE` + `THIRD_PARTY.md` in `third_party/hunter-tts-lab/`. |
| `ghost-creator-vani` | `akashtyagi534-tech/ghost-creator-vani` (`130` files) | MIT (`4bb92f30`) | Needs Integration → **INTEGRATED** | Ported `numberNormalize.ts` (Hindi/Marathi Devanagari Indian grouping + English), `speechSanitizer.ts`, `pipeline.ts` (Research→Script→Critic→SEO→SRT→Calendar→Export, approval gate), lazy `MarketingStudioScreen` at `#/marketing`. Voiceover reuses `VaniVoiceManager` exclusively. Verbatim MIT `LICENSE` in `third_party/ghost-creator-vani/`. |
| `Maya-RAG` | `vendor/Maya-RAG/` | MIT (`82014e47`) | Partially → **UPGRADED & INTEGRATED** | Wrapped in `VaniRAGManager` + added pure-TS `.docx` extractor (`src/lib/rag/docx.ts`, STORE + DEFLATE via `DecompressionStream`, zip-bomb capped) alongside TXT/MD/PDF + FNV-1a dedup + `[Source, Page]` citations. |
| `maya-plugins-marketplace` | `vendor/maya-plugins-marketplace/` | MIT (`1eba1a33`) | Already Integrated → **UNIFIED** | Wrapped in `VaniPluginManager` with manifest checks, health reports, version tracking, logs, and common tool registry. |
| `mobile-maya-skills` | `akashtyagi534-tech/mobile-maya-skills` (8 `.md`) | **No LICENSE** | Duplicate / Unlicensed → **CLEAN-ROOM UNIFIED** | Zero unlicensed markdown copied. All 8 skills (`daily-briefing`, `whatsapp-assistant`, `call-secretary`, `photo-share`, `music-dj`, `phone-care`, `study-focus`, `image-gen-guide`) + 14 more = 22 clean-room MIT skills unified under `VaniSkillManager` with `SKILL_ALIASES`. |
| `omni-voice` | `akashtyagi534-tech/omni-voice` | **No wrapper LICENSE**; weights **CC-BY-NC** + Boson Higgs Audio 2 | Incompatible On-Device / License-Gated → **CATALOGED ONLY** | Zero wrapper code or weights copied. Strictly gated behind non-commercial opt-in in `VaniVoiceManager` / `VoiceLabScreen` (PC bridge only). |
| `maya-ui` | `akashtyagi534-tech/maya-ui` (`21 MB`, PyQt desktop) | **No LICENSE** | Incompatible (Windows Python GUI) → **EXCLUDED** | Zero code/assets copied. Clean-room React `AvatarHudScreen` (`#/avatar`) reuses Vani's existing `Avatar3D.tsx`, `Orb.tsx`, `Waveform.tsx`, and Filament 1.82.0 viewer. |
| `Jarvis-` | `akashtyagi534-tech/Jarvis-` (`329 B` README) | **No LICENSE** | Empty / Unlicensed → **REPLACED CLEAN-ROOM** | Built unified `VaniAgentManager` orchestrator (`#/automation`) with checkpoint/resume task queue, bounded retries, task history, macro listing, and mandatory approval interrupts before sensitive actions. |

## 2. Nine Central Managers (`src/lib/core/`)

1. `VaniCore` — single façade hub + `getSystemSnapshot()` + `disposeAll()`.
2. `VaniResourceManager` — single active heavy voice engine mutex, scoped cleanup registry, `localStorage` usage auditor.
3. `VaniModelManager` — unified on-device + PC-bridge model size/license disclosures (zero auto-downloads).
4. `VaniVoiceManager` — unifies Piper offline / Android System TTS / Hunter PC bridge / Vosk / Wake-Word lifecycle via mutex; pause/resume/stop/release.
5. `VaniSkillManager` — 22 clean-room MIT skills (`install`, `setEnabled`, `uninstall`, `loadSkill`, `getAgentPromptBlock`).
6. `VaniPluginManager` — common tool registry, manifest compatibility, health checks, logs.
7. `VaniRAGManager` — TXT/MD/PDF/**DOCX** offline indexing, FNV-1a dedup, citations, document chat context.
8. `VaniMarketingManager` — Ghost Creator workflow routing voiceover solely through `VaniVoiceManager`.
9. `VaniAgentManager` — single central orchestrator with checkpoints, retries, approval gates, and history.

Also fixed the `v2.9.1` singleton bug in `VaniAudioEnginePlugin.java:542` so destroying one plugin instance does not close the shared `VaniWakeWordEngine` singleton.

## 3. Navigation (10 Unified Destinations in `AppDrawer`)

1. Home (`home`) · 2. AI Chat (`chat`) · 3. Voice Studio (`voice-studio`) · 4. Maya Skills (`settings/skills`) · 5. Plugin Marketplace (`settings/plugins`) · 6. Knowledge Brain (`tools/rag`) · 7. Marketing Studio (`marketing`) · 8. Automation Center (`automation`) · 9. Avatar / HUD (`avatar`) · 10. Settings (`settings`).

## 4. Offline vs Internet / API-Key Features

- **Working 100% Offline:** UI & 10-destination hub, `VaniCore` managers, 22 skill playbooks, offline plugins, TXT/MD/PDF/DOCX Knowledge Brain (RAG), Ghost Creator offline script/critic/SEO/SRT/calendar/export, Hindi & English TTS number normalization, `VaniAgentManager` checkpointed local task queue, Android System TTS fallback, Sherpa-ONNX Piper TTS (once voice pack downloaded), Vosk offline STT (once model downloaded), zero-key offline Jarvis commands.
- **Requires Internet / API Keys / Companion PC:** Live AI chat/research via Gemini/Groq/OpenRouter/etc. (BYOK), live web search & weather plugins, Hunter TTS Lab voice cloning (Chatterbox / VoxCPM2 / gated OmniVoice over HTTPS `scripts/hunter-tts-bridge.py`), social publishing (manual approval-gated export only — no auto-upload).
- **Optional Downloads (NEVER auto-downloaded or bundled in APK):**
  - On-device: Silero VAD (`2.2 MB`), DTLN-AEC, Piper HI/EN packs, Vosk HI/EN packs, SpeakerNet ONNX, user-trained `"Hey Vani"` `.tflite`, user-supplied CC0/CC-BY `.glb`.
  - PC-bridge only: Chatterbox (`2.09 GB`, MIT), VoxCPM2 (`2.96 GB`, Apache-2.0), OmniVoice (`4.87 GB` weights + PyTorch, **CC-BY-NC** non-commercial opt-in).

## 5. Size, RAM & Startup Comparison (Measured vs Device-Pending)

- **Main Startup JS Bundle (`vite build`):**
  - Before (`v2.9.0`): `780.11 kB` (`238.63 kB` gzip), single chunk.
  - After (`v3.0.0`): `781.00 kB` (`239.69 kB` gzip) initial chunk (`+0.89 kB` / `+0.11%`) — ALL 5 heavy screens & `core` split into **6 lazy chunks totaling `77.18 kB` (`27.6 kB` gzip)** loaded only when opened.
- **APK / AAB Size:**
  - Before (`v2.9.0`): APK `126,314,235 B` · AAB `60,531,386 B`.
  - After (`v3.0.0`): Measured from signed GitHub Actions artifact after CI completes.
- **Phone RAM Usage & Cold Startup Time (ms):** **DEVICE TEST PENDING** — `adb devices` is empty; no fabricated numbers reported.

## 6. Automated Verification Results

- `tsc --noEmit`: **PASS** (0 errors)
- `vitest run`: **PASS** (`22/22` test files, `250/250` tests including `voice-lab.test.tsx` & `v300-unified-integration.test.tsx`)
- `vite build`: **PASS** (`2.42s`)
- `pnpm audit --prod --audit-level=moderate`: **PASS** (`No known vulnerabilities found`)
- Python stdlib checks (`voice_lab_backend/`): **PASS** (zero `.pyc`/`__pycache__`)

## 7. Remaining Manual Tasks

1. Connect an Android phone (`adb devices`) for real RAM, cold-startup latency, Filament 3D `.glb`, Bluetooth/audio focus, NFC, biometrics, and offline voice QA.
2. Record consented `"Hey Vani"` clips in `WakeWordStudioScreen` and train `model.tflite` on Google Colab GPU.
3. Supply a CC0/CC-BY rigged `.glb` avatar if replacing the default 3D Canvas human bust in Filament.
4. Optionally host `hunter-tts-lab` + HTTPS `scripts/hunter-tts-bridge.py` on a companion GPU PC for live Chatterbox/VoxCPM2 voice cloning tests.
5. Merge `feat/vani-ultra-v3` into `main` and tag `v3.0.0` once signed CI artifacts and physical QA satisfy the user.
