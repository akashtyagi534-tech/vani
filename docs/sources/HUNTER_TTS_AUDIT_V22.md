# Hunter TTS Lab, OmniVoice & Maya Neural TTS Audit (`v2.2.0`)

Date: 2026-12-29  
Scope: Independent forensic & license verification performed directly against live GitHub API, Hugging Face Hub API, and read-only inspection of `maya-v5.2.83.apk` `assets/licences/`.

## 1. Repository Ownership & Mirror Status

| Repository | Owner | License | Latest Commit SHA | Status in Vani |
|---|---|---|---|---|
| `https://github.com/HunterisLive-1/hunter-tts-lab` | `HunterisLive-1` | `MIT` (Copyright 2026 The Hunter AI) | `03c1b091b31f41f05a1235874205141cc9e9bb8c` (`2026-10-09T05:52:35Z`) | Upstream reference only (zero runtime dependency) |
| `https://github.com/akashtyagi534-tech/hunter-tts-lab` | `akashtyagi534-tech` | `MIT` (preserved) | `03c1b091b31f41f05a1235874205141cc9e9bb8c` (`2026-10-09T05:52:35Z`) | **PASS** — Independent non-fork mirror (`fork: false`, `private: false`) |
| `https://github.com/HunterisLive-1/omni-voice` | `HunterisLive-1` | **NONE** (`license: null`, no `LICENSE` file) | Pushed `2026-06-28T09:24:05Z` | **LICENSE BLOCKED** — NOT mirrored or copied |

### Critical License Contradiction Found in `HunterisLive-1/omni-voice`

- `HunterisLive-1/omni-voice` has **no `LICENSE` file** in the repository (`gh api` returns `license: null`).
- Its `README.md` claims: *"OmniVoice model and upstream code: Apache-2.0"*.
- However, both `HunterisLive-1/hunter-tts-lab/THIRD_PARTY.md` **and** the authoritative upstream model card at `https://huggingface.co/k2-fsa/OmniVoice/raw/main/README.md` explicitly state:
  > *"Our code is released under the Apache 2.0 License. The pre-trained model is licensed under the **CC-BY-NC** due to constraints from its training data (e.g., Emilia)."*
- In addition, `THIRD_PARTY.md` notes the bundled `Higgs Audio v2` tokenizer uses the **Boson Higgs Audio 2 Community Licence**.
- **Action taken:** `HunterisLive-1/omni-voice` is marked **`LICENSE BLOCKED`** and is NOT copied, forked, mirrored, or bundled in Vani.

## 2. Hunter TTS Lab Third-Party Components (`app/catalog.py` & `THIRD_PARTY.md`)

`hunter-tts-lab` is a **Windows-only Python desktop studio** (`audio.cpp` + CUDA/Vulkan + embedded Python 3.13/3.11 + PyTorch 2.8.0). It does **not** run natively on Android phones.

| Component | Upstream Author | License | Size | Android Compatible? |
|---|---|---|---|---|
| `hunter-tts-lab` web UI / server / installer | The Hunter AI (HunterisLive) | `MIT` | Repo (39 files) | No (Windows PC Python app; async `/api/generate` job server) |
| `audio.cpp` v0.9.1 runtime | ShugoAI LLC | `Apache-2.0` | 61–575 MB (win-x64) | No (Windows x64 CUDA/Vulkan/AVX binaries) |
| Chatterbox (`chatterbox-q8_0.gguf`) | Resemble AI | `MIT` | `2,088,393,668 B` (~2.09 GB) | No (needs ~3.2 GB VRAM/RAM) |
| VoxCPM2 (`voxcpm2-q8_0.gguf`) | OpenBMB | `Apache-2.0` | `2,955,000,480 B` (~2.96 GB) | No (needs ~4.7 GB VRAM / 9.1 GB RAM) |
| OmniVoice (`model.safetensors` + tokenizer) | k2-fsa / Boson AI | **`CC-BY-NC`** + Higgs Audio 2 Community | `~4.07 GB` incl. Whisper | **LICENSE BLOCKED** (non-commercial weights) + desktop PyTorch |
| Whisper `large-v3-turbo` | OpenAI | `MIT` | `1.62 GB` | Desktop reference transcription only |

## 3. Actual On-Device Neural TTS Inside Reference `maya-v5.2.83.apk`

Read-only inspection of `maya-v5.2.83.apk` (`assets/licences/` and library listing) confirmed **Maya does NOT use Hunter TTS Lab** on Android. Instead, it uses a custom compiled JNI library (`lib/arm64-v8a/libpockettts_jni.so`, `1,037,088 B`, **NOT copied into Vani**) paired with open-weight Pocket TTS derivatives:

| Component | Author | License | Key Terms / Notes |
|---|---|---|---|
| `kyutai-labs/pocket-tts` (code) | Kyutai | `MIT` | Code only; separate from weights |
| `pockettts-cpp` | VolgaGerm (2026) | `MIT` | C++ inference wrapper reference |
| `Indus-Labs/indus-pocket-tts` (weights) | Indus Labs (derived from Kyutai) | **`CC-BY-4.0`** | Verified live on Hugging Face (33 files); distilled 24 → 6 layers for Hindi/Hinglish; Kyutai prohibited-use terms forbid voice impersonation or cloning without consent and deceptive calls |
| `saryps-labs/pocket-tts-hindi` (weights) | Saryps Labs | **`CC-BY-4.0`** | Trained with AI4Bharat IndicVoices & Kathbath datasets |
| `rhasspy/piper-voices` | Rhasspy / Open Home Foundation | **`MIT`** | Verified live on Hugging Face; candidate for future on-device `sherpa-onnx` / Piper runtime |

## 4. Vani `v2.2.0` Architectural Decision

1. **Zero proprietary extraction:** Maya's `libpockettts_jni.so`, voice preview OGGs, and custom wake-word `.tflite` graphs are NOT extracted or copied.
2. **Modular TTS Adapter (`src/lib/voice/ttsAdapter.ts`):**
   - **`android-system` (Default, Offline):** Uses native `android.speech.tts.TextToSpeech` via `VaniTtsPlugin` (`QUEUE_ADD` sentence streaming, Hindi/Hinglish/English/Bengali OS packs).
   - **`openai-compat-server` (Optional BYO Endpoint):** Connects to a user-provided HTTP/HTTPS `/v1/audio/speech` server (e.g. self-hosted PC proxy over Hunter TTS Lab / VoxCPM2 / Chatterbox, Kokoro-FastAPI, OpenedAI-Speech, or Piper HTTP wrapper). Zero hardcoded URLs or API keys; optional bearer token is stored encrypted in `VaniSecure` (Android Keystore AES-256-GCM). Includes sentence-aware chunking, `AbortController` interruption, low-memory auto-fallback, and automatic transparent fallback to `android-system` on timeout, network failure, HTTP error, or invalid audio response.
   - **Pending Native Neural Engines:** `pocket-tts` (`CC-BY-4.0` weights / `MIT` code) and `piper` (`MIT`) are explicitly listed as `PARTIAL`/`NOT IMPLEMENTED` until a clean Android arm64 runtime is compiled, tested, and verified on real hardware with clear license separation and attribution.
   - **Consent Rule:** Voice cloning is never built silently into Vani and must only use voices owned by or explicitly consented to by the user.

## 5. Additional Upstream Open-Source Model SHA-256 Checks (`v2.2.0`)

Computed live against official upstream URLs (no proprietary source):

| Model ID | License | Size (Bytes) | Verified SHA-256 | Bundled? |
|---|---|---|---|---|
| `blazeface_short_range` | `Apache-2.0` | `229,746` | `b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f` | No (`native-runtime-pending`) |
| `nemo_speakernet_onnx` | `Apache-2.0` | `23,411,863` | `14ede0144b3cdc70c2a4d263c4822d974c26cf64bb7d27453891a0db979e1abd` | No (`native-runtime-pending`) |
| `vosk_small_hi` | `Apache-2.0` | `44,458,845` | *(pending full download hash)* | No (`native-runtime-pending`) |
| `vosk_small_en_in` | `Apache-2.0` | `37,573,330` | *(pending full download hash)* | No (`native-runtime-pending`) |
