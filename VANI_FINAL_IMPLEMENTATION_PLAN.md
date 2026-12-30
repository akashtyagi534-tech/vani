# VANI Ultra 4.0 — Final Implementation Plan (Executed in Single Pass)

Baseline: `main` @ `2060daa` (`v3.6.0`), backup branch `backup/pre-v4.0.0`.
Zero duplicate modules, zero new app, package `com.akashtyagi.vani` preserved.

## Checklist
- [x] **Phase 0:** Backup branch `backup/pre-v4.0.0` created; full repo tree & 8 owned GitHub repos audited.
- [x] **Phase 1:** Created `VANI_COMPLETE_FEATURE_AUDIT.md`, `VANI_MISSING_FEATURES.md`, `VANI_OFFLINE_CAPABILITY_MATRIX.md`, `VANI_GITHUB_SKILLS_AUDIT.md`, `VANI_FINAL_IMPLEMENTATION_PLAN.md`.
- [x] **Phase 2:** Verified all 22 local skills, 8 TS plugins, `Maya-RAG`, `hunter-tts-lab`, `ghost-creator-vani`, `Turmux-setup`; kept unlicensed/NC repos excluded.
- [x] **Phase 4–5 (Native Android):**
  - Added `VaniSystemEventsReceiver.java` (power connected/disconnected, battery low/critical/full/temp/health/source, headset plug, Bluetooth ACL, per-event prefs, cooldown, notification + optional one-shot TTS fallback).
  - Extended `VaniAccessibilityService.java` (quick settings, screenshot API 30+, left/right swipe scroll, visible actions list, stop-automation flag).
  - Extended `VaniNotificationListener.java` (`getNowPlaying()` via `MediaSessionManager`).
  - Extended `VaniToolsPlugin.java` (rich battery/storage/brightness status, `setBrightness`, multi-stream volume, media stop/seek, `openCamera`, `copyToClipboard`, expanded app aliases + launcher search).
  - Extended `VaniAutomationPlugin.java` (wired all new accessibility/media/event-pref methods + dynamic receiver lifecycle + `systemEvent` emitter + expanded `openDeviceSetting`).
  - Updated `AndroidManifest.xml` (exempt power/battery receiver, `BLUETOOTH_CONNECT`, `WRITE_SETTINGS`, targeted `<queries>` intents).
- [x] **Phase 3, 6, 8, 9 (Central Offline-First Router & History):**
  - Added `src/lib/voice/commandHistory.ts` (local command, skill execution & failed command reports).
  - Expanded `src/lib/voice/offlineCommands.ts` into the 3-class deterministic router (`local-device`, `local-knowledge`, `online-ai`) with wake-prefix stripping, Hindi/Hinglish/Devanagari synonyms, confidence, context follow-up, cancellation, confirmation gates, memory recall, safe local math & skill discovery.
  - Wired `runOfflineCommand()` **FIRST** inside `Home.tsx` and `Chat.tsx` (even when internet & API key exist!) + fixed `Home.tsx` `'tools/reminders'` dead route + listened to native `systemEvent` broadcasts.
- [x] **Phase 12 (Real UI & Settings):**
  - Upgraded `AutomationMacrosPage` with live Battery & Charging Announcements card (per-event ON/OFF toggles + custom name + quick actions + event history).
  - Upgraded `SystemStatusPage` with Offline/Online mode pill, Device Capabilities readout, Local Command History, Skill Execution History & Failed Command Report.
  - Synced `Event triggers` toggles in `GenericSettingsPage` directly to native `VaniSystemEventsReceiver` prefs.
  - Upgraded `Home.tsx` banner pill to accurately reflect Offline vs Online mode & local-first routing.
  - Bumped version to `4.0.0` (`package.json`, `AppDrawer.tsx`, `ReferenceScreens.tsx`).
- [ ] **Phase 13–14 (Tests, Docs, Signed CI Release & Final Report):**
  - Added `tests/v400-offline-jarvis.test.ts` & updated version assertions.
  - Verify CI build, live public release, SHA-256, signing cert `d1c6d8be…` & `/sdcard/Download/Vani-v4.0.0.apk`.
