# Vani Ultra v2.8.0 — Physical Android Device QA Checklist

Use this checklist on a real Android 14, 15, or 16 phone (`adb devices` must show the device before marking any row `PASS`).

| # | Area | Test Procedure | Expected Result | Status |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Install & Upgrade | Install `Vani-v2.8.0.apk` over `v2.7.0` | Upgrades cleanly (matching cert `d1c6d8be…`), preserves settings/memories | PENDING |
| 2 | Offline Voice Commands (No Key) | Enable Airplane Mode, clear API keys, say `"Time kya hua"`, `"Battery kitni hai"`, `"Torch on"`, `"Volume 50"` | Executes locally via `offlineCommands.ts`, speaks response aloud | PENDING |
| 3 | Offline Vosk STT (HI & EN-IN) | Download & extract both Vosk packs; select `Offline Vosk` in Voice Engine; speak Hindi & English | Streams partials/finals offline with zero network traffic | PENDING |
| 4 | Offline Piper TTS | Download & extract `piper_hi_priyamvada_int8`, `piper_hi_pratham_int8`, `piper_en_lessac_int8` | Natural speech, auto HI/EN switch, Pause/Resume exact offset, AudioFocus ducking | PENDING |
| 5 | Hey Vani Wake Word | Install trained INT8/FP32 `model.tflite` to `filesDir/vani_models/hey_vani_wakeword/model.tflite` | Triggers after 2 consecutive hits, 1.5s cooldown, measure FAR/FRR in noise | PENDING |
| 6 | SpeakerNet Voice ID | Enroll 3 utterances with consent, verify enrolled vs stranger | Keystore AES-256-GCM template saved, record FAR/FRR, Delete clears template | PENDING |
| 7 | Human Bust 3D Avatar | Check `Avatar3D` in Persona/Home during idle, listening, thinking, speaking, error | Smooth blinking, gaze, viseme lip-sync, automatic 2D Orb fallback on low-RAM / reduceMotion | PENDING |
| 8 | Biometric & BlazeFace | Trigger `BiometricPrompt` lock; pick photo for BlazeFace check | OS biometric unlocks; BlazeFace counts faces (presence only, no identity claim) | PENDING |
| 9 | NFC HCE (Hindi payload) | Write 100-char Devanagari card payload, tap NFC reader | Returns <=240-byte valid UTF-8 APDU without truncation error | PENDING |
| 10 | Bluetooth & Audio Route | Connect BT headset, run Voice Engine & Piper TTS | `getAudioRoute()` returns `bluetooth`; audio plays/ducks on headset | PENDING |
| 11 | Phone Controls & Shortcuts | Test Wi-Fi panel, Bluetooth, Brightness, NFC, Apps, Accessibility, Notifications | Opens official Android Settings/Panels with explicit user authorization | PENDING |
| 12 | Notifications & RemoteInput | Receive WhatsApp/Telegram notification, read & reply inline | Shows inside NotificationsScreen; sends reply only on explicit action | PENDING |
| 13 | Termux IPC & Wallpaper | Test allowlisted Termux command + blocked `;` injection; apply Live Wallpaper | Blocks shell chaining; wallpaper renders only when visible | PENDING |
| 14 | Live AI Providers + Failover | Configure Gemini/Groq/OpenRouter keys; test 429 retry & failover + token counter | Retries once, fails over cleanly, increments `usage.ts` ledger | PENDING |
| 15 | Hunter TTS Lab HTTPS Bridge | Run `scripts/hunter-tts-bridge.py --tls-cert ... --tls-key ...` on PC; pair & speak | TLS 1.2+ connects, `/api/pair` succeeds, offline PC falls back to local Piper | PENDING |
| 16 | Android 14 / 15 / 16 FGS | Start foreground mic shield, lock screen, verify notification & `onTimeout` safety | No `ForegroundServiceDidNotStopInTimeException`, zero ANR/crash | PENDING |
