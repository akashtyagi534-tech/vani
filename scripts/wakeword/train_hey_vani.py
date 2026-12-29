#!/usr/bin/env python3
"""
Vani "Hey Vani" Neural Wake-Word Training & Evaluation Pipeline.

HONEST STATUS: No trained `hey_vani.tflite` model is shipped yet because real
Hindi + English speaker recordings and GPU training compute are not present in
this build environment. Use this script on a Linux/PC workstation with a real
consented dataset to train, evaluate FAR/FRR, and export `model.tflite` for
`filesDir/vani_models/hey_vani_wakeword/model.tflite`.
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import random
import sys
from typing import List, Tuple

SAMPLE_RATE = 16_000
CLIP_SECONDS = 1.5
CLIP_SAMPLES = int(SAMPLE_RATE * CLIP_SECONDS)
NUM_MELS = 40
FRAME_LEN = 400   # 25 ms
FRAME_HOP = 160   # 10 ms


def list_wavs(folder: pathlib.Path) -> List[pathlib.Path]:
    if not folder.exists():
        return []
    return sorted(p for p in folder.rglob("*.wav") if p.is_file())


def mix_noise(wav, noise_wavs, rng: random.Random, snr_db_range=(5.0, 20.0)):
    import numpy as np

    if not noise_wavs:
        return wav
    noise = rng.choice(noise_wavs)
    if len(noise) < len(wav):
        reps = math.ceil(len(wav) / max(1, len(noise)))
        noise = np.tile(noise, reps)
    start = rng.randint(0, max(0, len(noise) - len(wav)))
    seg = noise[start : start + len(wav)]
    sig_pow = float(np.mean(wav ** 2)) + 1e-8
    noi_pow = float(np.mean(seg ** 2)) + 1e-8
    snr_db = rng.uniform(*snr_db_range)
    scale = math.sqrt(sig_pow / (noi_pow * (10.0 ** (snr_db / 10.0))))
    mixed = wav + scale * seg
    return np.clip(mixed, -1.0, 1.0).astype("float32")


def extract_log_mel(wav):
    import tensorflow as tf

    stft = tf.signal.stft(wav, frame_length=FRAME_LEN, frame_step=FRAME_HOP, fft_length=512)
    spec = tf.abs(stft)
    mel_w = tf.signal.linear_to_mel_weight_matrix(
        num_mel_bins=NUM_MELS,
        num_spectrogram_bins=257,
        sample_rate=SAMPLE_RATE,
        lower_edge_hertz=80.0,
        upper_edge_hertz=7600.0,
    )
    mel = tf.matmul(spec, mel_w)
    return tf.math.log(mel + 1e-6)


def compute_far_frr(y_true, y_score, threshold: float) -> Tuple[float, float]:
    fp = fn = pos = neg = 0
    for yt, ys in zip(y_true, y_score):
        pred = 1 if ys >= threshold else 0
        if yt == 1:
            pos += 1
            if pred == 0:
                fn += 1
        else:
            neg += 1
            if pred == 1:
                fp += 1
    far = fp / max(1, neg)
    frr = fn / max(1, pos)
    return far, frr


def main() -> int:
    ap = argparse.ArgumentParser(description="Train & evaluate Hey Vani TFLite wake-word model")
    ap.add_argument("--positives", type=pathlib.Path, default=None, help="Dir of 16 kHz WAVs saying 'Hey Vani'")
    ap.add_argument("--negatives", type=pathlib.Path, default=None, help="Dir of non-wake speech WAVs (HI/EN)")
    ap.add_argument("--noise", type=pathlib.Path, default=None, help="Optional dir of room/traffic/TV noise WAVs")
    ap.add_argument("--manifest", type=pathlib.Path, default=None, help="Optional dataset_manifest.json from collect_dataset.py (uses train/val/test splits)")
    ap.add_argument("--quantize-int8", action="store_true", help="Full INT8 quantization using representative calibration clips")
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("dist_wakeword/model.tflite"))
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    pos_tr: List[pathlib.Path] = []
    neg_tr: List[pathlib.Path] = []
    pos_va: List[pathlib.Path] = []
    neg_va: List[pathlib.Path] = []
    noise: List[pathlib.Path] = []

    if args.manifest and args.manifest.exists():
        root = args.manifest.parent
        data = json.loads(args.manifest.read_text("utf-8"))
        for item in data.get("items", []):
            p = root / item["file"]
            lbl = item.get("label")
            sp = item.get("split", "train")
            if lbl == "noise":
                noise.append(p)
            elif lbl == "pos":
                (pos_va if sp in ("val", "test") else pos_tr).append(p)
            elif lbl == "neg":
                (neg_va if sp in ("val", "test") else neg_tr).append(p)
        pos = pos_tr + pos_va
        neg = neg_tr + neg_va
    elif args.positives and args.negatives:
        pos = list_wavs(args.positives)
        neg = list_wavs(args.negatives)
        noise = list_wavs(args.noise) if args.noise else []
    else:
        print("ERROR: Provide either --manifest dataset_manifest.json or both --positives and --negatives.", file=sys.stderr)
        return 2

    if len(pos) < 200 or len(neg) < 500:
        print(
            f"ERROR: Insufficient dataset (positives={len(pos)}, negatives={len(neg)}). "
            "Minimum recommended: >=200 positive 'Hey Vani' clips across Hindi/English accents "
            "and >=500 negative clips (plus background noise). See scripts/wakeword/README.md.",
            file=sys.stderr,
        )
        return 2

    import numpy as np
    import soundfile as sf
    import tensorflow as tf

    rng = random.Random(args.seed)
    np.random.seed(args.seed)
    tf.random.set_seed(args.seed)

    def load_fixed(path: pathlib.Path):
        data, sr = sf.read(str(path), dtype="float32")
        if data.ndim > 1:
            data = data.mean(axis=1)
        if sr != SAMPLE_RATE:
            raise ValueError(f"{path}: expected {SAMPLE_RATE} Hz, got {sr} Hz")
        if len(data) < CLIP_SAMPLES:
            data = np.pad(data, (0, CLIP_SAMPLES - len(data)))
        else:
            data = data[:CLIP_SAMPLES]
        return data

    noise_arrays = [load_fixed(p) for p in noise]

    def build_xy(pos_list: List[pathlib.Path], neg_list: List[pathlib.Path], augment: bool):
        xs, ys = [], []
        for p in pos_list:
            w = load_fixed(p)
            xs.append(extract_log_mel(w).numpy())
            ys.append(1)
            if augment and noise_arrays:
                xs.append(extract_log_mel(mix_noise(w, noise_arrays, rng)).numpy())
                ys.append(1)
        for n in neg_list:
            w = load_fixed(n)
            xs.append(extract_log_mel(w).numpy())
            ys.append(0)
        arr_x = np.stack(xs)[..., None]
        arr_y = np.array(ys, dtype="float32")
        order = list(range(len(arr_y)))
        rng.shuffle(order)
        return arr_x[order], arr_y[order]

    if args.manifest and pos_va and neg_va:
        X_tr, y_tr = build_xy(pos_tr, neg_tr, augment=True)
        X_va, y_va = build_xy(pos_va, neg_va, augment=False)
    else:
        X, y = build_xy(pos, neg, augment=True)
        split = int(len(y) * 0.8)
        X_tr, y_tr = X[:split], y[:split]
        X_va, y_va = X[split:], y[split:]

    model = tf.keras.Sequential([
        tf.keras.layers.Input(shape=X_tr.shape[1:]),
        tf.keras.layers.Conv2D(16, (3, 3), activation="relu", padding="same"),
        tf.keras.layers.MaxPooling2D((2, 2)),
        tf.keras.layers.DepthwiseConv2D((3, 3), activation="relu", padding="same"),
        tf.keras.layers.Conv2D(32, (1, 1), activation="relu"),
        tf.keras.layers.GlobalAveragePooling2D(),
        tf.keras.layers.Dropout(0.25),
        tf.keras.layers.Dense(1, activation="sigmoid"),
    ])
    model.compile(optimizer="adam", loss="binary_crossentropy", metrics=["accuracy"])
    model.fit(X_tr, y_tr, validation_data=(X_va, y_va), epochs=args.epochs, batch_size=32)

    scores = model.predict(X_va, verbose=0).reshape(-1).tolist()
    report = {}
    for thr in (0.5, 0.7, 0.85, 0.9):
        far, frr = compute_far_frr(y_va.tolist(), scores, thr)
        report[f"{thr:.2f}"] = {"FAR": round(far, 4), "FRR": round(frr, 4)}

    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    if args.quantize_int8:
        def rep_gen():
            for sample in X_tr[: min(200, len(X_tr))]:
                yield [sample[None, ...].astype("float32")]
        converter.representative_dataset = rep_gen
        converter.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
        converter.inference_input_type = tf.int8
        converter.inference_output_type = tf.int8
    tflite_bytes = converter.convert()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(tflite_bytes)
    args.out.with_suffix(".eval.json").write_text(json.dumps({"threshold_metrics": report}, indent=2))
    print(f"Exported {args.out} ({len(tflite_bytes)} bytes). Metrics: {json.dumps(report)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
