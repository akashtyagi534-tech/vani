# Vani Voice Lab — Architecture, Licensing & Android Limitations

**Branch:** `feat/voice-lab` (branched from `v2.9.0` / `a80651c06a5d97946bb5a18590440204906191c2`)
**Source adapted from:** [`akashtyagi534-tech/hunter-tts-lab`](https://github.com/akashtyagi534-tech/hunter-tts-lab) (`03c1b091b31f41f05a1235874205141cc9e9bb8c`, MIT)
**Attribution:** Verbatim [LICENSE](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/hunter-tts-lab/LICENSE), [THIRD_PARTY.md](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/hunter-tts-lab/THIRD_PARTY.md), and [PROVENANCE.md](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/hunter-tts-lab/PROVENANCE.md).

## 1. Strict Module Separation

| Concern | Module | Storage / Entry | Notes |
| --- | --- | --- | --- |
| Voice Cloning & Long-Form TTS Lab | `src/lib/voiceLab/`, `voice_lab_backend/`, `src/screens/VoiceLabScreen.tsx` | `vani.voiceLab.voices.v1` | Zero wake-word code imported. Consented reference WAVs (3–30 s, ≤12 MB). |
| Wake-Word Detection ("Hey Vani") | `src/screens/WakeWordStudioScreen.tsx`, `VaniWakeWordEngine.java` | Native app-private dataset + `model.tflite` | Completely separate training pipeline, split logic, and storage. |
| On-Device Phone TTS Fallback | `src/lib/voice/tts.ts` (`activeTtsEngine()`) | Existing `v2.9.0` Piper / Android TTS | Reused read-only without modifying existing `v2.9.0` files. |

## 2. Models, Sizes, RAM/VRAM & Licenses

Measurements below are from Hunter TTS Lab's reference PC (**Ryzen 5 5600, RTX 5060 Ti 16 GB, 32 GB RAM**, recorded 2026-10-08). **Zero model weights are bundled inside Vani.**

| Model | Maker | License | Commercial Use | Download Size | PC CUDA VRAM / RAM | PC CPU RAM | Speed / 10 s Voice (PC) | Languages | Best For |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Chatterbox** (`chatterbox-q8_0.gguf`) | Resemble AI | MIT | Allowed | 2.09 GB (`2,088,393,668 B`) | 3.5 GB / 1.4 GB | 3.2 GB | 4.9 s CUDA · 6.4 s Vulkan · 55 s CPU | 19 (incl. Hindi) | Clear Devanagari Hindi, lightest memory; needs reference WAV. |
| **VoxCPM2** (`voxcpm2-q8_0.gguf`) | OpenBMB | Apache-2.0 | Allowed | 2.96 GB (`2,955,000,480 B`) | 5.0 GB / 4.1 GB | 9.1 GB | 4.8 s CUDA · 8.6 s Vulkan · 59 s CPU | 30 (incl. Hindi) | Best Romanized Hinglish, 48 kHz; optional reference WAV. |
| **OmniVoice** (optional PyTorch stack) | k2-fsa + Boson AI | **CC-BY-NC** + Boson Higgs Audio 2 Community License (+ Whisper MIT) | **Blocked by default** | 4.87 GB weights (`2.45 GB` + `0.81 GB` + `1.62 GB`) + PyTorch (6–10 GB disk, 11–17 GB temp) | 3.0 GB / 4.2 GB | 5.8 GB | 2.6 s CUDA · 91 s CPU | 646 (22 Indian) | Optional regional Indian languages on personal non-commercial PC only. |

Pinned SHA-256 checksums live in [catalog.ts](file:///data/user/0/ai.antigem/files/home/projects/vani/src/lib/voiceLab/catalog.ts) and [adapter_config.py](file:///data/user/0/ai.antigem/files/home/projects/vani/voice_lab_backend/adapter_config.py).

## 3. Android Limitations & Offline Reality Matrix

| Feature | Runs Offline on Android Phone? | Status / Blocker |
| --- | --- | --- |
| **Chatterbox / VoxCPM2 / OmniVoice synthesis** | **NO** | 2.09–4.87 GB weights + 3.2–9.1 GB RAM (plus Python/PyTorch for OmniVoice) exceed phone RAM/APK bounds, and no ARM64 Android inference binary is shipped. Requires a companion PC running Hunter TTS Lab behind `scripts/hunter-tts-bridge.py` (HTTPS). |
| **GPU Voice Training / Fine-Tuning** | **NO** | Untested and unsupported on Android. No GPU or training dataset is attached in this environment. |
| **Windows `.bat` launchers / CUDA DLLs** | **NO (Excluded)** | `Start Hunter TTS Lab.bat`, `audio.cpp` Windows zips, `win_amd64` PyTorch wheels, and `CREATE_NO_WINDOW` flags are excluded. |
| **Script Splitting, Hinglish Routing, WAV Join, Voice Consent Validation** | **YES** (pure TS & stdlib Python) | Tested in Vitest + Python stdlib tests. |
| **Sherpa-ONNX Piper TTS (HI/EN) & Android System TTS Fallback** | **YES** (existing `v2.9.0`) | Automatically invoked via `activeTtsEngine()` when PC Bridge URL is unset or unreachable. |
| **Live PC Bridge End-to-End Cloning** | Requires companion PC | Requires user-hosted PC running `hunter-tts-lab` + HTTPS `scripts/hunter-tts-bridge.py`. Not yet tested against a live GPU PC. |

> **Android Release TLS Note:** Vani's `network_security_config.xml` sets `cleartextTrafficPermitted="false"`. LAN/remote PC bridge URLs on Android release builds MUST use `https://`. `inference.ts` flags non-loopback `http://` URLs with a clear warning.

## 4. Zero-Overwrite Mounting Snippet (For Future Merge)

To preserve every `v2.9.0` file untouched on `feat/voice-lab`, `src/App.tsx` was **not** edited. When ready to expose the screen in the app shell, add:

```tsx
import { VoiceLabScreen } from './screens/VoiceLabScreen';
// inside router switch:
if (route === '/voice-lab') return <VoiceLabScreen />;
```

## 5. Verification Boundary (Honest Status)

- **Automated / Verified:** Unit tests for `catalog`, `languages`, `scriptSplitter`, `recommend`, `voiceLibrary`, `inference` (mocked PC bridge + Piper/System fallback), `<VoiceLabScreen />` DOM render, Python stdlib checks for `voice_lab_backend/`, `tsc --noEmit`, `vite build`, `pnpm audit --prod`.
- **Pending / Untested:** Live GPU inference on Chatterbox/VoxCPM2/OmniVoice, live HTTPS PC bridge round-trip from Android, physical Android device playback/UI test (`adb devices` empty).
