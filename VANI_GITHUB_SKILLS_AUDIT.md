# VANI Ultra 4.0 — GitHub Skills & Resource Audit

All referenced public repositories under `akashtyagi534-tech` were verified read-only via `gh repo view` on `2026-12-30`. Zero external runtime dependency remains on `HunterisLive-1`.

## 1. Repository Audit Matrix
| Repository | URL | License | Local Location | Runtime Compatibility | Action / Status |
| --- | --- | --- | --- | --- | --- |
| `vani` | `https://github.com/akashtyagi534-tech/vani` | Project repo (see `THIRD_PARTY_NOTICES.md`) | Root workspace | Android (Capacitor 9 + React 19) | Active main codebase |
| `vani-skills-catalog` | `https://github.com/akashtyagi534-tech/vani-skills-catalog` | MIT | `skills/` + `src/lib/skills/catalog.ts` | Offline / Android-safe | **Reused & wired to offline router** (22 skills, SHA-256 verified) |
| `maya-plugins-marketplace` | `https://github.com/akashtyagi534-tech/maya-plugins-marketplace` | MIT | `vendor/maya-plugins-marketplace/` + `src/lib/plugins/` | TS ports Android-safe (Python desktop not run) | **6 MIT plugins ported & active** (+2 Vani TS plugins) |
| `Maya-RAG` | `https://github.com/akashtyagi534-tech/Maya-RAG` | MIT | `vendor/Maya-RAG/` + `src/lib/rag/` | TS clean-room port offline-safe | **Reused & active** (TF-IDF/trigram + DOCX + citations) |
| `hunter-tts-lab` | `https://github.com/akashtyagi534-tech/hunter-tts-lab` | MIT | `third_party/hunter-tts-lab/`, `voice_lab_backend/`, `src/lib/voiceLab/` | Windows Python/GPU NOT Android native; HTTPS bridge supported | **Bridge + Voice Lab docs retained; desktop `.bat` excluded** |
| `ghost-creator-vani` | `https://github.com/akashtyagi534-tech/ghost-creator-vani` | MIT | `third_party/ghost-creator-vani/`, `src/lib/core/VaniAgentManager.ts` | Checkpoint/approval graph concept ported to TS | **Reused in single central orchestrator** |
| `Turmux-setup` | `https://github.com/akashtyagi534-tech/Turmux-setup` | MIT | Independent GitHub mirror | Termux dev tooling only | **Archive reference only (not bundled into APK)** |
| `mobile-maya-skills` | `https://github.com/akashtyagi534-tech/mobile-maya-skills` | **None (`null`)** | NOT copied | Unlicensed source text excluded | **Clean-room equivalents in `vani-skills-catalog`** |
| `omni-voice` | `https://github.com/akashtyagi534-tech/omni-voice` | **None (`null`) / CC-BY-NC upstream** | NOT copied | Windows wrapper / non-commercial weights | **Excluded from APK (`LICENSE BLOCKED`)** |

Also preserved: `third_party/maya-ai-automation-android/{LICENSE,PROVENANCE.md}` (MIT selective port of floating overlay, Cartesia client & Amethyst Glass theme) and `third_party/maya-voices-licences/` (17 licence notices for bundled guidance/voice preview clips).

## 2. Skill Integration Registry (All 22 Local Skills + 8 TS Plugins)

| Skill / Plugin Name | Source Repository | Existing Status | Integration Status | Offline / Online | Required Permissions |
| --- | --- | --- | --- | --- | --- |
| `daily-briefing` | `vani-skills-catalog` (MIT) | Bundled (`skills/daily-briefing`) | Wired to `SkillRegistry` + offline voice matcher | Offline (weather online) | `device_status`, `weather`, `reminders` |
| `whatsapp-assistant` (`whatsapp-pro`) | `vani-skills-catalog` (MIT) | Bundled | Wired + confirm gate | Offline draft | `open_app` (confirmation required) |
| `call-secretary` | `vani-skills-catalog` (MIT) | Bundled | Wired + confirm gate | Offline | `reminders`, `open_app` (confirmation required) |
| `photo-share` | `vani-skills-catalog` (MIT) | Bundled | Wired + confirm gate | Offline | `open_app` (confirmation required) |
| `music-dj` | `vani-skills-catalog` (MIT) | Bundled | Wired + native media controls | Offline | `media`, `volume`, `open_app` |
| `phone-care` | `vani-skills-catalog` (MIT) | Bundled | Wired + real battery/storage stats | Offline | `device_status`, `volume`, `ringer` |
| `study-focus` | `vani-skills-catalog` (MIT) | Bundled | Wired + timer/ringer/flashcards | Offline | `ringer`, `reminders`, `study` |
| `image-gen-guide` (`chatgpt-image-gen`) | `vani-skills-catalog` (MIT) | Bundled | Wired + macro handoff | Offline prompt / Online gen | `open_app` |
| `currency-converter` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline formula / Online rates | `network` |
| `email-writing-pro` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline playbook | None |
| `data-dashboard` (`excel-dashboard`) | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline playbook | None |
| `speed-check` (`internet-speed-check`) | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline checklist | `device_status` |
| `interview-prep-coach` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline playbook | `study` |
| `password-generator` | `vani-skills-catalog` (MIT) | Bundled | Wired + `generate_password` plugin | Offline | None |
| `pdf-summary-maker` (`pdf-maker`) | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline (with RAG) | `rag` |
| `research-planner` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline outline | `rag` |
| `system-health-report` | `vani-skills-catalog` (MIT) | Bundled | Wired + live status | Offline | `device_status` |
| `video-story-studio` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline playbook | None |
| `camera-ocr-helper` | `vani-skills-catalog` (MIT) | Bundled | Wired + `rag_add_note` | Offline notes | `rag` |
| `translator-hinglish` | `vani-skills-catalog` (MIT) | Bundled | Wired | Offline playbook | None |
| `file-organizer` | `vani-skills-catalog` (MIT) | Bundled | Wired + RAG search/add | Offline | `rag` |
| `security-checkup` | `vani-skills-catalog` (MIT) | Bundled | Wired + confirm gate | Offline | Confirmation required |
| Plugin: `dice_and_coin` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active + voice shortcut | Offline | None |
| Plugin: `unit_converter` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active | Offline | None |
| Plugin: `password_generator` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active + voice shortcut | Offline | None |
| Plugin: `text_toolkit` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active | Offline | None |
| Plugin: `emi_calculator` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active | Offline | None |
| Plugin: `dad_joke` | `maya-plugins-marketplace` (MIT port) | Bundled TS | Active + voice shortcut | Offline | None |
| Plugin: `currency_reference` | Vani clean-room TS | Bundled TS | Active | Offline reference | None |
| Plugin: `study_math` | Vani clean-room TS | Bundled TS | Active + offline math intent | Offline | None |
