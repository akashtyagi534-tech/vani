# Hunter TTS Lab — Provenance & Reuse Record

- **Source repository:** https://github.com/akashtyagi534-tech/hunter-tts-lab
- **Upstream origin:** https://github.com/HunterisLive-1/hunter-tts-lab
- **Exact commit SHA:** `03c1b091b31f41f05a1235874205141cc9e9bb8c`
- **Port date:** 2026-12-29
- **Application license:** MIT (`Copyright (c) 2026 The Hunter AI (HunterisLive)`) — verbatim copy in [LICENSE](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/hunter-tts-lab/LICENSE)
- **Third-party model & dependency notices:** verbatim copy in [THIRD_PARTY.md](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/hunter-tts-lab/THIRD_PARTY.md)

## What Was Ported (Clean Room / Adapted)

| Source file (`hunter-tts-lab`) | Vani Voice Lab file | Notes |
| --- | --- | --- |
| `app/catalog.py` | `src/lib/voiceLab/catalog.ts`, `voice_lab_backend/adapter_config.py` | Model metadata, pinned SHA-256 digests, memory/speed measurements, license tags. Windows binary/wheel URLs omitted from Android runtime. |
| `app/languages.py` | `src/lib/voiceLab/languages.ts` | Exact 19 Chatterbox, 30 VoxCPM2, 22 Indian priority, and 10 dense-script language sets plus engine code map (`ar→arb`, `tl→fil`). |
| `app/speech.py` | `src/lib/voiceLab/scriptSplitter.ts`, `voice_lab_backend/speech_utils.py` | Multilingual sentence splitter (Devanagari danda, CJK, Arabic/Urdu), dense-script 70-char cap, PCM16 WAV joiner, Devanagari-safe filename slugger (`LMN` Unicode categories). |
| `app/recommend.py` | `src/lib/voiceLab/recommend.ts`, `voice_lab_backend/adapter_config.py` | GPU/Vulkan/CPU fit rules plus Android device honesty assessment (Piper 20 MB offline / System TTS on phones vs PC bridge for cloning). |
| `app/voices.py` | `src/lib/voiceLab/voiceLibrary.ts`, `voice_lab_backend/voice_store.py` | 16-bit uncompressed PCM WAV validation (3–30 s, ≤12 MB), name sanitization, added explicit `consentConfirmed` gate and isolated storage namespace. |
| `app/server.py` (client protocol) | `src/lib/voiceLab/inference.ts` | Async job client (`POST /api/generate`, `GET /api/jobs`, `GET /media/clip/<id>.wav`, `POST /api/jobs/cancel`) + multi-chunk WAV join + transparent fallback to Vani's `activeTtsEngine()`. |

## Explicitly Excluded (Windows-Only or Non-Bundleable)

- `Start Hunter TTS Lab.bat` (Windows batch launcher — NOT Android functionality)
- `cuda12`, `cuda13`, and `vulkan` Windows x64 `audio.cpp v0.9.1` archives
- `python-build-standalone` `x86_64-pc-windows-msvc` and `torch-2.8.0` `win_amd64` wheels
- `app/omni_worker.py`, `app/hardware.py`, and Windows-specific flags (`CREATE_NO_WINDOW`, `BELOW_NORMAL`) in `app/server.py`
- All multi-GB model weights (`chatterbox-q8_0.gguf`, `voxcpm2-q8_0.gguf`, `OmniVoice` safetensors, `whisper-large-v3-turbo` safetensors) — zero weights are bundled in Vani
- `web/sample-voice.wav` (not copied into the APK)

## Model License Summary

| Model | Maker | Weight License | Commercial Use |
| --- | --- | --- | --- |
| Chatterbox | Resemble AI | MIT | Allowed (follow MIT notice) |
| VoxCPM2 | OpenBMB | Apache-2.0 | Allowed (follow Apache-2.0 notice) |
| OmniVoice (optional) | k2-fsa + Boson AI | **CC-BY-NC** + Boson Higgs Audio 2 Community License | **Blocked by default** — opt-in non-commercial only |
| Whisper large-v3-turbo (with OmniVoice) | OpenAI | MIT | Allowed |
