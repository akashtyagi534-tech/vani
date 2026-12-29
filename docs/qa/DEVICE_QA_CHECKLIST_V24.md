# Vani Ultra `v2.4.0` — Reproducible Physical-Device QA Checklist

Run this checklist when an Android device (`adb devices` non-empty) is connected. Never mark any hardware item `PASS` without actually running it on a physical phone.

## Setup & In-Place Upgrade Check
```bash
adb devices
adb install -r Vani-v2.4.0.apk
adb shell dumpsys package com.akashtyagi.vani | grep -E "versionCode|versionName"
```
Verify existing settings, memories, RAG notes, and encrypted API keys remain intact after upgrading from `v2.3.0`.

## 16-Point Hardware & OS Verification Matrix
1. **Microphone & Live Voice Loop:** Grant `RECORD_AUDIO`, test Home Orb Live Mode (`hi-IN`, `en-IN`, `bn-IN`), barge-in stop, and continuous re-listen.
2. **Foreground Voice Service (Android 15/16):** Toggle BG shield button; lock screen; confirm ongoing notification + Stop action + no `ForegroundServiceDidNotStopInTimeException` in `adb logcat`.
3. **Offline Vosk STT (HI & EN-IN):** Download `vosk_small_hi` (42.4 MB) and `vosk_small_en_in` (35.8 MB) in Voice Models → enable Airplane Mode → Extract → Test HI & EN-IN in Ultra Features → verify transcript → test `Delete HI` / `Delete EN-IN`.
4. **SpeakerNet Voiceprint ID:** Download `nemo_speakernet_onnx` (22.3 MB) → check consent box → enroll 3× 3s clips → verify own voice (expect `MATCH`) → verify different speaker (expect `NO MATCH`) → verify silence rejected (RMS guard) → test replay playback → delete voiceprint.
5. **BlazeFace Foreground Presence:** Open Ultra Features → pick photo with 1 face (expect `count: 1`, `identityMatched: false`) → pick landscape/blank image (expect `count: 0`) → confirm giant 12 MP photo downscales safely with zero OOM crash.
6. **TTS & Hunter Bridge:** Test default Android `TextToSpeech` (HI/EN/BN) + optional HTTPS Hunter TTS Lab bridge (`Voice Engine → Test Server`) + offline fallback.
7. **Bluetooth & Audio Route:** Pair BT earbuds → check `Active Output Route` reports `bluetooth` → verify playback/mic routing & disconnect recovery.
8. **Accessibility Service & Macros:** Enable Vani Accessibility → test `read_screen`, `tap_text`, `scrollScreen`, Payment Guard on a UPI app, and a built-in macro.
9. **Notification Listener & RemoteInput:** Grant Notification Access → receive test message → read in `Notifications` → send reply via inline box.
10. **NFC HCE:** On NFC hardware, toggle card ON and tap reader (AID `F056414E4901`); on non-NFC phones verify honest `UNSUPPORTED` label.
11. **Live Wallpaper:** Set Vani Live Wallpaper → confirm visible-only 30 fps animation and pause when screen turns off.
12. **OS BiometricPrompt:** Verify fingerprint/face/PIN prompt unlocks App Lock cleanly.
13. **Termux IPC:** Confirm `rm -rf /`, `echo hi; whoami`, and non-allowlisted commands are blocked; confirm `echo "Hello"` prompts confirmation before dispatch.
14. **Camera & OCR:** Open `Scan` → capture document foreground-only → confirm camera closes immediately when leaving screen.
15. **Avatar3D & Low-Memory Fallback:** Switch Persona to 3D Avatar → verify lip-sync during TTS → enable Reduce Motion → confirm instant fallback to 2D Orb.
16. **Stability, RAM, Battery & ANR:**
```bash
adb shell dumpsys meminfo com.akashtyagi.vani
adb shell dumpsys batterystats --charged com.akashtyagi.vani | head -n 40
adb logcat -d | grep -iE "FATAL|ANR in com.akashtyagi.vani"
```
Verify no crashes, no ANRs, and graceful recovery after toggling Airplane Mode mid-request or mid-download.
