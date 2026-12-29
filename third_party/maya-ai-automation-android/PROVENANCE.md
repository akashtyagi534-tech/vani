# Provenance — Maya-ai-automation-android (MIT)

- **Source repository:** `https://github.com/akashtyagi534-tech/Maya-ai-automation-android.git`
- **Commit SHA:** `c9a0581083bfa2775e1a59ff1560e0a106ebfa06` (`master`, pushed `2026-02-11T09:05:51Z`)
- **License:** MIT License (full text preserved in `LICENSE` in this directory)
- **Date inspected:** `2026-12-29`
- **Source repo status:** Read-only reference — zero modifications made to `Maya-ai-automation-android`.

## Integrated / Adapted into Vani v3.5.0
- `FloatingBubbleService.kt` → adapted into `android/app/src/main/java/com/akashtyagi/vani/VaniFloatingBubbleService.java` (programmatic purple-blue gradient draggable overlay supporting both `orb` and `island` styles, Android 14/15 `onTimeout` safeguard, explicit `Settings.canDrawOverlays` check, and `Band karo` notification action).
- `CartesiaVoiceClient.kt` → adapted into `src/lib/voice/cartesiaTts.ts` (upgraded to Cartesia's `/tts/bytes` `sonic-multilingual` API with Keystore-backed BYOK API key, `/voices` fetch, MP3 playback, and automatic Android/Piper TTS fallback).
- `Color.kt` + `ChatScreen.kt` → added selectable 12th theme `amethyst-glass` (`src/lib/themes.ts` + `src/index.css`), asymmetric chat bubble corners, and animated 3-dot `ThinkingIndicator` (`src/screens/Chat.tsx`).
- `VoiceManager.kt` wake acknowledgment idea → sweet optional spoken wake response (`"Haan babu?"` in Romantic/Intense, `"Haan, bolo?"` in Friendly).

## Intentionally Skipped
- `RootShell.kt` (no silent root shell access in Vani).
- `SmsReceiver.kt` / `PhoneStateReceiver.kt` (Vani avoids background SMS/call interception).
- `VoiceRecognizer.kt` / `VoiceSynthesizer.kt` / `WakeWordDetector.kt` (Vani already ships superior `VaniSpeechPlugin`, auto-female `VaniTtsPlugin` + Sherpa-ONNX Piper, and `VaniWakeWordEngine`).
