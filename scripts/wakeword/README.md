# "Hey Vani" Neural Wake-Word Training Pipeline

Status in Vani `v2.4.0`: **`NOT IMPLEMENTED`** (no trained `model.tflite` is bundled yet).

## Why Not Shipped Yet
A reliable offline Hindi/English wake-word model requires consented recordings across multiple speakers/accents plus negative speech and background noise augmentation. Vani never ships random-weight or relabeled `SpeechRecognizer` placeholders.

## Dataset Requirements
- **Positives (`--positives`):** 200+ minimum (1,000+ recommended for production) 16 kHz mono WAVs of diverse Hindi, Hinglish, and English speakers saying `"Hey Vani"`.
- **Negatives (`--negatives`):** 500+ minimum (5,000+ recommended) similar-sounding phrases (`"Hey Rani"`, `"Hey Bunny"`, `"Hey Money"`) plus conversational Hindi/English speech.
- **Noise (`--noise`):** Fan, street traffic, TV, kitchen, and silence clips for SNR 5–20 dB augmentation.
- All speakers must consent to dataset usage.

## Step 1 — Validate & Import Consented Clips
```bash
python3 scripts/wakeword/collect_dataset.py \
  --source ./raw_recordings/spk01_pos \
  --label pos --speaker spk01 --accent hi-IN \
  --dataset-dir ./data_wakeword --consent-confirmed
```
Repeats cleanly for `--label neg` and `--label noise`. Rejects wrong sample rates, silence, clipping, and duplicates, and writes `data_wakeword/dataset_manifest.json` with balanced `train`/`val`/`test` splits.

## Step 2 — Run Training on a PC / GPU Workstation
```bash
pip install tensorflow soundfile numpy
python3 scripts/wakeword/train_hey_vani.py \
  --positives ./data_wakeword/pos \
  --negatives ./data_wakeword/neg \
  --noise ./data_wakeword/noise \
  --out ./dist_wakeword/model.tflite
```

## Target Metrics Before Bundling
- False Accept Rate (**FAR**): `< 1` false wake per 10 hours of continuous speech/TV
- False Reject Rate (**FRR**): `< 5%` at chosen sensitivity threshold
- Model size: `< 1 MB` quantized TFLite

Copy verified `model.tflite` to `filesDir/vani_models/hey_vani_wakeword/model.tflite` (loaded by `VaniWakeWordEngine.java`).
