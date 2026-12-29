#!/usr/bin/env python3
"""
Vani "Hey Vani" Consented Dataset Collector & Validator (pure Python stdlib).

Validates WAV files (16 kHz, mono, 16-bit PCM), rejects dead silence or heavily
clipped audio, requires explicit consent flag (`--consent-confirmed`), writes a
reproducible `dataset_manifest.json`, and prints readiness vs minimum thresholds
required by `scripts/wakeword/train_hey_vani.py`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib
import random
import shutil
import struct
import sys
import wave

TARGET_SR = 16_000
MIN_DURATION_S = 0.5
MAX_DURATION_S = 4.0
MIN_RMS = 0.008
MAX_CLIP_FRAC = 0.05


def inspect_wav(path: pathlib.Path) -> dict:
    with wave.open(str(path), "rb") as w:
        channels = w.getnchannels()
        sampwidth = w.getsampwidth()
        sr = w.getframerate()
        nframes = w.getnframes()
        raw = w.readframes(nframes)
    if channels != 1 or sampwidth != 2 or sr != TARGET_SR:
        return {"ok": False, "reason": f"Expected 16kHz mono PCM16, got {sr}Hz ch={channels} bytes={sampwidth}"}
    duration = nframes / float(TARGET_SR)
    if duration < MIN_DURATION_S or duration > MAX_DURATION_S:
        return {"ok": False, "reason": f"Duration {duration:.2f}s out of [{MIN_DURATION_S}, {MAX_DURATION_S}]s"}
    count = len(raw) // 2
    samples = struct.unpack(f"<{count}h", raw)
    sq = sum((s / 32768.0) ** 2 for s in samples)
    rms = math.sqrt(sq / max(1, count))
    clipped = sum(1 for s in samples if abs(s) >= 32760) / max(1, count)
    if rms < MIN_RMS:
        return {"ok": False, "reason": f"Too quiet / silent (RMS={rms:.4f})"}
    if clipped > MAX_CLIP_FRAC:
        return {"ok": False, "reason": f"Heavily clipped ({clipped * 100:.1f}%)"}
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    return {"ok": True, "duration_s": round(duration, 3), "rms": round(rms, 4), "sha256": digest}


def main() -> int:
    ap = argparse.ArgumentParser(description="Validate & organize consented Hey Vani WAV dataset")
    ap.add_argument("--source", type=pathlib.Path, required=True, help="Input directory containing WAV files")
    ap.add_argument("--label", choices=["pos", "neg", "noise"], required=True)
    ap.add_argument("--speaker", required=True, help="Anonymized speaker ID (e.g. spk01)")
    ap.add_argument("--accent", default="hi-IN", help="Accent/locale tag (e.g. hi-IN, en-IN, en-US)")
    ap.add_argument("--dataset-dir", type=pathlib.Path, default=pathlib.Path("data_wakeword"))
    ap.add_argument("--consent-confirmed", action="store_true", help="Confirm speaker gave explicit consent")
    ap.add_argument("--split", choices=["auto", "train", "val", "test"], default="auto", help="Speaker-disjoint split (default: deterministic hash by speaker)")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    if not args.consent_confirmed:
        print("ERROR: Pass --consent-confirmed after verifying explicit speaker consent.", file=sys.stderr)
        return 2

    if not args.source.exists():
        print(f"ERROR: Source directory not found: {args.source}", file=sys.stderr)
        return 2

    manifest_path = args.dataset_dir / "dataset_manifest.json"
    manifest = json.loads(manifest_path.read_text("utf-8")) if manifest_path.exists() else {"items": []}
    seen = {item["sha256"] for item in manifest["items"]}
    out_dir = args.dataset_dir / args.label
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(args.seed)

    def speaker_split(speaker_id: str) -> str:
        if args.split != "auto":
            return args.split
        # Deterministic speaker-disjoint split so no speaker ever leaks across train/val/test.
        bucket = int(hashlib.sha256(f"{args.seed}:{speaker_id}".encode("utf-8")).hexdigest()[:8], 16) % 100
        if bucket < 75:
            return "train"
        if bucket < 88:
            return "val"
        return "test"

    existing_speakers = {item["speaker"]: item["split"] for item in manifest["items"] if "speaker" in item and "split" in item}
    assigned_split = existing_speakers.get(args.speaker) or speaker_split(args.speaker)

    accepted = rejected = skipped = 0
    for wav in sorted(args.source.rglob("*.wav")):
        info = inspect_wav(wav)
        if not info["ok"]:
            rejected += 1
            print(f"REJECT {wav.name}: {info['reason']}")
            continue
        if info["sha256"] in seen:
            skipped += 1
            continue
        seen.add(info["sha256"])
        dest_name = f"{args.label}_{args.speaker}_{info['sha256'][:10]}.wav"
        shutil.copy2(wav, out_dir / dest_name)
        manifest["items"].append({
            "file": f"{args.label}/{dest_name}",
            "label": args.label,
            "speaker": args.speaker,
            "accent": args.accent,
            "consent": True,
            "split": assigned_split,
            **info,
        })
        accepted += 1

    args.dataset_dir.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2), "utf-8")
    counts = {lbl: sum(1 for x in manifest["items"] if x["label"] == lbl) for lbl in ("pos", "neg", "noise")}
    split_speakers = {sp: {x["speaker"] for x in manifest["items"] if x.get("split") == sp} for sp in ("train", "val", "test")}
    overlap = (split_speakers["train"] & split_speakers["val"]) | (split_speakers["train"] & split_speakers["test"]) | (split_speakers["val"] & split_speakers["test"])
    print(f"Accepted={accepted} Rejected={rejected} Duplicates={skipped} SpeakerSplit={assigned_split} Overlap={len(overlap)} Totals={counts}")
    ready = counts["pos"] >= 200 and counts["neg"] >= 500 and len(overlap) == 0
    print(f"READY_FOR_TRAINING={'YES' if ready else 'NO (need >=200 pos, >=500 neg, zero speaker overlap)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
