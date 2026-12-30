# VANI Ultra 4.0 — Offline Capability Matrix

Execution classes enforced by `src/lib/voice/offlineCommands.ts` (`classifyCommand`):
- **Class 1 (`local-device`):** Deterministic Android APIs, intents, hardware sensors, Accessibility actions. **ZERO internet, ZERO API key.**
- **Class 2 (`local-knowledge`):** Local memory, RAG Knowledge Base, reminders, safe math/utility plugins, 22 bundled `SKILL.md` playbooks. **ZERO internet, ZERO API key.**
- **Class 3 (`online-ai`):** Live web research, current news, cloud LLM chat, remote TTS/image generation. **Internet required; refuses fake offline success.**

| Capability | Class | Internet OFF | No API Key | Android Permission / Special Access | Native Implementation |
| --- | --- | --- | --- | --- | --- |
| Torch ON / OFF / Toggle / Check | Class 1 | YES | YES | Camera flash hardware (`CAMERA` not required for `setTorchMode`) | `VaniAutomationPlugin.setTorch` |
| Battery %, Charging, Source, Temp, Health, Voltage | Class 1 | YES | YES | None | `VaniToolsPlugin.deviceStatus` |
| Charger Connect/Disconnect & Battery Low/Full Voice Alerts | Class 1 | YES | YES | `POST_NOTIFICATIONS` (optional for shade alert) | `VaniSystemEventsReceiver` |
| Headphones / Bluetooth Connect & Disconnect Alerts | Class 1 | YES | YES | `BLUETOOTH_CONNECT` (API 31+, dynamic) | `VaniSystemEventsReceiver` |
| Volume Up/Down/Set/Mute (Music/Alarm/Ring) | Class 1 | YES | YES | `MODIFY_AUDIO_SETTINGS` (DND policy gates silent/ring) | `VaniToolsPlugin.setVolume` |
| Ringer Mode (Normal / Silent / Vibrate) | Class 1 | YES | YES | DND access for silent on Android 7+ | `VaniToolsPlugin.setRinger` |
| Brightness Read / Set / Display Settings Fallback | Class 1 | YES | YES | `WRITE_SETTINGS` (falls back to Display Settings) | `VaniToolsPlugin.setBrightness` |
| Media Play / Pause / Resume / Stop / Next / Prev / Seek | Class 1 | YES | YES | None (standard media key events) | `VaniToolsPlugin.mediaControl` |
| Currently Playing Track (`nowPlaying`) | Class 1 | YES | YES | Notification Access (active `MediaSession`) | `VaniNotificationListener.getNowPlaying` |
| Open Installed Apps (Hindi/English Aliases + Launcher Lookup) | Class 1 | YES | YES | Android 11+ `<queries>` visibility | `VaniToolsPlugin.openApp` |
| Open Camera (Front / Rear, Photo / Video — Explicit Only) | Class 1 | YES | YES | Camera app installed | `VaniToolsPlugin.openCamera` |
| Back / Home / Recents / Shade / Quick Settings | Class 1 | YES | YES | User-enabled Accessibility Service | `VaniAccessibilityService` |
| Scroll Up / Down / Left / Right | Class 1 | YES | YES | User-enabled Accessibility Service (`canPerformGestures`) | `VaniAccessibilityService.scrollScreen` |
| Read Visible Screen / List Actions / Tap Text / Stop Automation | Class 1 | YES | YES | User-enabled Accessibility Service (Payment Guard active) | `VaniAccessibilityService` |
| Screenshot | Class 1 | YES | YES | Accessibility Service + Android 11 (API 30+) | `VaniAccessibilityService.takeScreenshot` |
| Set Alarm / Set Timer | Class 1 | YES | YES | `SET_ALARM` (opens Clock UI) | `VaniAutomationPlugin.setAlarm/setTimer` |
| Storage Usage (`StatFs`) | Class 1 | YES | YES | None | `VaniToolsPlugin.deviceStatus` |
| Copy Text to Clipboard | Class 1 | YES | YES | None | `VaniToolsPlugin.copyToClipboard` |
| Open Settings Panels (Wi-Fi, BT, NFC, Location, Privacy, Apps, Battery, Downloads, Calculator, Calendar, Contacts, Gallery) | Class 1 | YES | YES | None | `VaniToolsPlugin.openDeviceSetting` |
| Find My Phone (Alarm Ring / Stop) | Class 1 | YES | YES | None | `VaniToolsPlugin.findMyPhone` |
| Read Notifications / Reply (RemoteInput) | Class 1 | YES | YES | Notification Access | `VaniNotificationListener` |
| Dial Phone / Compose SMS / Compose Email / WhatsApp Draft | Class 1 | YES (opens composer) | YES | User taps Send/Call in OS app (mandatory safety) | `VaniToolsPlugin` / `VaniAutomationPlugin` |
| Local Time & Date | Class 2 | YES | YES | None | `get_time` tool |
| Save & Recall Memories | Class 2 | YES | YES | None | `AppStore` + `save_memory` / local recall |
| Local Reminders (Add / List / Cancel) | Class 2 | YES | YES | `POST_NOTIFICATIONS` on Android 13+ | `VaniToolsPlugin` + `VaniReminderReceiver` |
| Local RAG Search & Save Note | Class 2 | YES | YES | None | `src/lib/rag/engine.ts` |
| Calculator / Unit / Password / Dice / Coin / EMI / Jokes | Class 2 | YES | YES | None | `src/lib/plugins/index.ts` |
| 22 Bundled Skill Playbooks Discovery & Load | Class 2 | YES | YES | Checked via `SkillPermissions` | `src/lib/skills/SkillRegistry.ts` |
| Offline Vosk STT & Sherpa-ONNX Piper Neural TTS | Class 2 | YES (after pack download) | YES | `RECORD_AUDIO` for STT | `VaniVoskPlugin` / `VaniNeuralTtsPlugin` |
| Weather (`Open-Meteo`) | Class 3 | NO | YES | `INTERNET` | `src/lib/tools/weather.ts` |
| Web Search (Wikipedia / DDG / Tavily / Brave) | Class 3 | NO | No (optional keys) | `INTERNET` | `src/lib/tools/webSearch.ts` |
| Cloud LLM Chat (Gemini / Groq / OpenRouter / Custom) | Class 3 | NO | NO (BYOK key) | `INTERNET` | `src/lib/ai/agent.ts` |
| Cartesia Neural Voice / Hunter TTS Lab Bridge | Class 3 | NO | NO (key / server) | `INTERNET` | `cartesiaTts.ts` / `ttsAdapter.ts` |
