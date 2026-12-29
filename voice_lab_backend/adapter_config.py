"""Portable Voice Lab model catalog & hardware recommender (zero Windows binaries).

Adapted from akashtyagi534-tech/hunter-tts-lab (app/catalog.py & app/recommend.py,
MIT license, commit 03c1b091b31f41f05a1235874205141cc9e9bb8c).
"""

from __future__ import annotations

SOURCE_COMMIT = "03c1b091b31f41f05a1235874205141cc9e9bb8c"
VRAM_SPARE_GOOD, VRAM_SPARE_TIGHT = 2.0, 0.5
RAM_SPARE_GOOD, RAM_SPARE_TIGHT = 4.0, 2.0
MIN_GPU_GB = 3.5

MODELS: dict[str, dict] = {
    "chatterbox": {
        "name": "Chatterbox",
        "maker": "Resemble AI",
        "license": "MIT",
        "non_commercial": False,
        "runtime": "audio.cpp-gguf",
        "size_bytes": 2_088_393_668,
        "sha256": "d586dd1aa59613cab8046176fb7ca5ba191c02a9b10ffa5b0d892ed22b470656",
        "needs_voice": True,
        "languages": 19,
        "memory_gb": {"cuda": {"vram": 3.5, "ram": 1.4}, "vulkan": {"vram": 3.5, "ram": 1.6}, "cpu": {"ram": 3.2}},
        "seconds_per_10s": {"cuda": 4.9, "vulkan": 6.4, "cpu": 55.0},
    },
    "voxcpm2": {
        "name": "VoxCPM2",
        "maker": "OpenBMB",
        "license": "Apache-2.0",
        "non_commercial": False,
        "runtime": "audio.cpp-gguf",
        "size_bytes": 2_955_000_480,
        "sha256": "c8e01ab4416011e12a28f24ede298a1aa5ce64b43f8e8aaad53b1e2fe7c96432",
        "needs_voice": False,
        "languages": 30,
        "memory_gb": {"cuda": {"vram": 5.0, "ram": 4.1}, "vulkan": {"vram": 6.5, "ram": 6.8}, "cpu": {"ram": 9.1}},
        "seconds_per_10s": {"cuda": 4.8, "vulkan": 8.6, "cpu": 59.0},
    },
    "omnivoice": {
        "name": "OmniVoice",
        "maker": "k2-fsa",
        "license": "CC-BY-NC (non-commercial) + Boson Higgs Audio 2 Community License",
        "non_commercial": True,
        "optional": True,
        "runtime": "python-pytorch",
        "size_bytes": 2_450_344_112 + 805_665_628 + 1_617_824_864,
        "sha256": "730839316de585f4c8298ec0e1712efc10fb19c6fa4e36eb741cb8d51ebcf6aa",
        "needs_voice": True,
        "languages": 646,
        "memory_gb": {"cuda": {"vram": 3.0, "ram": 4.2}, "cpu": {"ram": 5.8}},
        "seconds_per_10s": {"cuda": 2.6, "cpu": 91.0},
    },
}


def fit_model(model_id: str, device: str, ram_gb: float, vram_gb: float = 0.0) -> dict:
    mem = MODELS[model_id]["memory_gb"]
    actual_device = device if device in mem else "cpu"
    need = mem[actual_device]
    if actual_device == "cpu":
        have, want, unit = ram_gb, need["ram"], "RAM"
        good, tight = RAM_SPARE_GOOD, RAM_SPARE_TIGHT
    else:
        have, want, unit = vram_gb, need["vram"], "VRAM"
        good, tight = VRAM_SPARE_GOOD, VRAM_SPARE_TIGHT
    if have >= want + good:
        level = "good"
    elif have >= want + tight:
        level = "tight"
    else:
        level = "no"
    return {"id": model_id, "device": actual_device, "level": level, "need_gb": want, "have_gb": have, "unit": unit}


def recommend_for_host(hw: dict, prefer: str = "auto") -> dict:
    ram_gb = float(hw.get("ram_gb", 0.0))
    gpus = hw.get("gpus") or []
    nvidia = [g for g in gpus if g.get("vendor") == "nvidia" and float(g.get("vram_gb", 0)) >= MIN_GPU_GB]
    other = [
        g for g in gpus
        if g.get("vendor") in ("amd", "intel") and not g.get("integrated") and float(g.get("vram_gb", 0)) >= MIN_GPU_GB
    ]
    if prefer == "cpu":
        device, vram = "cpu", 0.0
    elif nvidia and prefer in ("auto", "cuda"):
        device, vram = "cuda", float(nvidia[0]["vram_gb"])
    elif (other or nvidia) and prefer in ("auto", "vulkan"):
        device, vram = "vulkan", float((other or nvidia)[0]["vram_gb"])
    else:
        device, vram = "cpu", 0.0

    fits = {mid: fit_model(mid, device, ram_gb, vram) for mid in MODELS}
    if device != "cpu" and fits["chatterbox"]["level"] == "no" and fits["voxcpm2"]["level"] == "no":
        device, vram = "cpu", 0.0
        fits = {mid: fit_model(mid, device, ram_gb, vram) for mid in MODELS}

    if device != "cpu" and fits["voxcpm2"]["level"] == "good":
        pick = "voxcpm2"
    elif fits["chatterbox"]["level"] != "no":
        pick = "chatterbox"
    elif fits["voxcpm2"]["level"] != "no":
        pick = "voxcpm2"
    else:
        pick = None

    return {"device": device, "pick": pick, "fits": fits}


def android_feasibility(has_pc_bridge: bool, has_piper_offline: bool = False) -> dict:
    return {
        "can_run_desktop_models_locally": False,
        "recommended_phone_mode": (
            "hunter-pc-bridge" if has_pc_bridge else ("vani-piper-offline" if has_piper_offline else "android-system-tts")
        ),
        "reason": "Chatterbox (2.09 GB), VoxCPM2 (2.96 GB), and OmniVoice (4.87 GB + PyTorch) require a host PC bridge; phones use Piper or Android System TTS.",
    }
