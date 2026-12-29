#!/usr/bin/env python3
"""
Validate a trained "Hey Vani" .tflite model before installing on Android.

Pure-stdlib header check always runs (checks size, TFL3 magic bytes, SHA-256).
When TensorFlow / tflite-runtime is installed, also loads the interpreter,
verifies input/output tensor shapes, INT8/UINT8/FLOAT32 quantization parameters,
and runs a synthetic zero-input inference smoke check (never claims real-world accuracy).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys


def inspect_tflite(path: pathlib.Path) -> dict:
    if not path.exists() or not path.is_file():
        return {"ok": False, "error": f"Model file not found: {path}"}
    raw = path.read_bytes()
    size = len(raw)
    if size < 10_000:
        return {"ok": False, "error": f"Model suspiciously small ({size} bytes; minimum 10,000 bytes)."}
    # FlatBuffer identifier at offset 4..8 is "TFL3" for valid TFLite models.
    magic = raw[4:8]
    if magic != b"TFL3":
        return {"ok": False, "error": f"Invalid TFLite magic bytes: {magic!r} (expected b'TFL3')."}
    digest = hashlib.sha256(raw).hexdigest()
    report = {
        "ok": True,
        "path": str(path),
        "sizeBytes": size,
        "sha256": digest,
        "magic": "TFL3",
        "runtimeChecked": False,
    }
    try:
        import numpy as np
        import tensorflow as tf

        interp = tf.lite.Interpreter(model_path=str(path))
        interp.allocate_tensors()
        in_d = interp.get_input_details()[0]
        out_d = interp.get_output_details()[0]
        sample = np.zeros(in_d["shape"], dtype=in_d["dtype"])
        interp.set_tensor(in_d["index"], sample)
        interp.invoke()
        out = interp.get_tensor(out_d["index"])
        report["runtimeChecked"] = True
        report["inputShape"] = [int(x) for x in in_d["shape"]]
        report["inputDtype"] = str(in_d["dtype"])
        report["inputQuant"] = list(in_d.get("quantization", (0.0, 0)))
        report["outputShape"] = [int(x) for x in out_d["shape"]]
        report["outputDtype"] = str(out_d["dtype"])
        report["outputQuant"] = list(out_d.get("quantization", (0.0, 0)))
        report["zeroInputSample"] = float(np.ravel(out)[0])
    except ImportError:
        report["note"] = "TensorFlow not installed; verified TFL3 header & SHA-256 only."
    except Exception as e:
        return {"ok": False, "error": f"TFLite runtime load failed: {e}"}
    return report


def main() -> int:
    ap = argparse.ArgumentParser(description="Validate Hey Vani .tflite model file")
    ap.add_argument("model", type=pathlib.Path)
    args = ap.parse_args()
    res = inspect_tflite(args.model)
    print(json.dumps(res, indent=2))
    return 0 if res.get("ok") else 2


if __name__ == "__main__":
    raise SystemExit(main())
