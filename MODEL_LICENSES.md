# Machine-Learning Model Licenses — Vani Ultra (`v2.4.0`)

**Rule:** Always separate **source-code licenses** from **model-weight licenses** and **training-dataset restrictions**. Non-commercial (`CC-BY-NC` / research-only) weights are **excluded** from Vani builds.

## 1. Bundled Inside APK (`android/app/src/main/assets/models/`)

| Model | Upstream | Code License | Weight License | Size (Bytes) | SHA-256 | Commercial OK? |
|---|---|---|---|---|---|---|
| `silero_vad.onnx` | `snakers4/silero-vad` | `MIT` | `MIT` | `2,204,103` | `f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31` | **Yes** |
| `dtln_aec_128_1.tflite` | `breizhn/DTLN-aec` | `MIT` | `MIT` | `1,996,600` | `8d241b3a732af8ca140b2e30043e56a6c3c7800c46e22c26f4eea2f70974ad1e` | **Yes** |
| `dtln_aec_128_2.tflite` | `breizhn/DTLN-aec` | `MIT` | `MIT` | `5,277,012` | `350bb01a1152ae3cabe09fe5e868ef2f7d8b988a9f22aae44f140195f6493126` | **Yes** |
| `yamnet.tflite` | MediaPipe / TF AudioSet | `Apache-2.0` | `Apache-2.0` | `4,126,810` | `4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf` | **Yes** |
| `blaze_face_short_range.tflite` | Google MediaPipe | `Apache-2.0` | `Apache-2.0` | `229,746` | `b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f` | **Yes** (detection only) |

## 2. Optional Download-on-Demand Models (`VaniModelPlugin`, SHA-256 Verified)

| Model | Upstream | Runtime | Weight License | Size (Bytes) | SHA-256 | Commercial OK? |
|---|---|---|---|---|---|---|
| `nemo_en_speakerverification_speakernet.onnx` | NVIDIA NeMo / `k2-fsa/sherpa-onnx` | ONNX Runtime 1.22.0 | `Apache-2.0` | `23,411,863` | `14ede0144b3cdc70c2a4d263c4822d974c26cf64bb7d27453891a0db979e1abd` | **Yes** |
| `vosk-model-small-hi-0.22.zip` | Alpha Cephei Vosk | `vosk-android:0.3.75` | `Apache-2.0` | `44,458,845` | `7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48` | **Yes** |
| `vosk-model-small-en-in-0.4.zip` | Alpha Cephei Vosk | `vosk-android:0.3.75` | `Apache-2.0` | `37,573,330` | `20663dcac4d5cb783a579c54d98339344a688e4ec6e1b4a4b059fd1235454cc7` | **Yes** |
| `vits-piper-hi_IN-priyamvada-medium-int8.tar.bz2` | `rhasspy/piper-voices` via `sherpa-onnx` | `sherpa-onnx-static-1.13.8` | `MIT` | `21,097,319` | `2997c7bbc211e524af83dfdffe7712942f10bd76c079a526af2e09d1f36a92f2` | **Yes** |
| `vits-piper-hi_IN-pratham-medium-int8.tar.bz2` | `rhasspy/piper-voices` via `sherpa-onnx` | `sherpa-onnx-static-1.13.8` | `MIT` | `20,987,965` | `20f568c56207c13b9a0d9478aec8b7d1449122e618aeebc7211f6abc942b58b7` | **Yes** |
| `vits-piper-en_US-lessac-medium-int8.tar.bz2` | `rhasspy/piper-voices` via `sherpa-onnx` | `sherpa-onnx-static-1.13.8` | `MIT` | `20,969,179` | `f1c6d0295cf16087b05f80fdca5b44daca5cd78e2c425d419a42ba34929805f9` | **Yes** |

## 3. Evaluated External / Optional Models (NOT Bundled in APK)

| Model / Engine | Upstream | Code License | Weight License | Notes / Status |
|---|---|---|---|---|
| `Hunter TTS Lab` | `akashtyagi534-tech/hunter-tts-lab` | `MIT` | See rows below | Windows PC studio only; optional remote bridge |
| `audio.cpp` v0.9.1 | `0xShug0/audio.cpp` | `Apache-2.0` | N/A (runtime) | Windows x64 CUDA/Vulkan binaries |
| `Chatterbox` (`q8_0.gguf`) | Resemble AI | `MIT` | `MIT` (~2.09 GB) | PC-only (~3.2 GB RAM/VRAM) |
| `VoxCPM2` (`q8_0.gguf`) | OpenBMB | `Apache-2.0` | `Apache-2.0` (~2.96 GB) | PC-only (~4.7–9.1 GB VRAM/RAM) |
| `Piper` Hindi (`pratham`/`priyamvada`/`rohan`) | `rhasspy/piper-voices` | `MIT` | `MIT` (~63.5 MB each) | Candidate; requires `espeak-ng` phonemizer runtime |
| `Pocket TTS` (`indus-pocket-tts`, `pocket-tts-hindi`) | Kyutai / Indus / Saryps | `MIT` | **`CC-BY-4.0`** | Attribution + Kyutai prohibited-use terms (no unconsented cloning / deceptive calls); Maya JNI excluded |

## 4. `LICENSE BLOCKED` Models (STRICTLY EXCLUDED)

| Model / Repo | Reason | Status |
|---|---|---|
| `HunterisLive-1/omni-voice` & `k2-fsa/OmniVoice` | Repo lacks a `LICENSE` file and README falsely states Apache-2.0, while upstream Hugging Face model card states **`CC-BY-NC`** (non-commercial) due to Emilia training data; tokenizer uses Boson Higgs Audio 2 Community License. | **`LICENSE BLOCKED`** |
| Off-the-shelf `InsightFace` / `ArcFace` pretrained weights | Code is `MIT`, **but** official pretrained weights trained on MS1M / CASIA-WebFace / VGGFace2 are explicitly **non-commercial research-only**. | **`LICENSE BLOCKED`** |
| Off-the-shelf `FaceNet` / `MobileFaceNet` academic checkpoints | Public weights derived from CASIA-WebFace / VGGFace2 carry **non-commercial dataset restrictions**; commercial use requires training on consented/licensed data or enterprise licensing. | **`LICENSE BLOCKED`** |

Use Android's OS `BiometricPrompt` for real device-backed identity authentication and bundled `BlazeFace` (`Apache-2.0`) strictly for foreground face-presence checks.
