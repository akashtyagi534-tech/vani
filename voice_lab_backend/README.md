# Vani Voice Lab — Portable Python Backend Modules

Stdlib-only Python modules adapted from MIT-licensed `akashtyagi534-tech/hunter-tts-lab` (`03c1b091b31f41f05a1235874205141cc9e9bb8c`).

- `speech_utils.py`: multilingual sentence splitter (Devanagari danda, CJK, Arabic/Urdu), dense-script 70-char cap, Devanagari-safe filename slugger, PCM16 WAV joiner.
- `voice_store.py`: consented reference-voice store (`3–30 s`, `≤12 MB`, uncompressed 16-bit PCM WAV, mandatory `consent_confirmed=True`, atomic `.tmp` writes). Strictly isolated from wake-word datasets.
- `adapter_config.py`: model catalog metadata (pinned SHA-256, memory/VRAM/speed specs, license tags including OmniVoice `CC-BY-NC`), hardware recommender, and Android feasibility check.

## Deliberately Excluded

No Windows `.bat` launchers, no `win_amd64` PyTorch wheels, no `audio.cpp` Windows binaries, no `CREATE_NO_WINDOW` flags, and no bundled model weights.

## Connecting to Android

Run `hunter-tts-lab` locally on a companion PC, wrap it over HTTPS with `scripts/hunter-tts-bridge.py` (`--tls-cert`, `--tls-key`, `BRIDGE_API_KEY`), and point Vani's Voice Lab PC Bridge URL at that HTTPS origin. Without a PC bridge, Vani transparently falls back to offline Sherpa-ONNX Piper TTS or Android System TTS.
