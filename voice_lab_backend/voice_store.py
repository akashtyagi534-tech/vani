"""Portable consented reference-voice store (separate from wake-word datasets).

Adapted from akashtyagi534-tech/hunter-tts-lab (app/voices.py, MIT license,
commit 03c1b091b31f41f05a1235874205141cc9e9bb8c).
Adds mandatory `consent_confirmed=True` enforcement and atomic temp-file writes.
"""

from __future__ import annotations

import io
import json
import re
import secrets
import time
import wave
from pathlib import Path

MIN_SECONDS = 3.0
MAX_SECONDS = 30.0
MAX_BYTES = 12 * 1024 * 1024
MAX_NAME_LEN = 40
_ID_RE = re.compile(r"^[0-9a-f]{12}$")


class VoiceStoreError(ValueError):
    """Raised when a reference recording fails validation or consent checks."""


def clean_name(raw: str) -> str:
    name = " ".join(re.sub(r"[\x00-\x1f<>]", "", raw or "").split())[:MAX_NAME_LEN]
    return name or "My voice"


def wav_duration_seconds(data: bytes) -> float:
    if not data:
        raise VoiceStoreError("Recording is empty.")
    if len(data) > MAX_BYTES:
        raise VoiceStoreError("Recording exceeds 12 MB limit.")
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            if w.getsampwidth() != 2 or w.getcomptype() != "NONE":
                raise VoiceStoreError("Only uncompressed 16-bit PCM WAV files are accepted.")
            rate = w.getframerate()
            if rate <= 0:
                raise VoiceStoreError("WAV sample rate must be positive.")
            return w.getnframes() / float(rate)
    except (wave.Error, EOFError) as exc:
        raise VoiceStoreError("Could not parse WAV recording.") from exc


class VoiceStore:
    """Stores consented voice-cloning reference WAVs in a dedicated directory."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self.index_path = self.root / "voices.json"

    def _read_index(self) -> list[dict]:
        if not self.index_path.exists():
            return []
        raw = json.loads(self.index_path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, list) else []

    def _write_index(self, items: list[dict]) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        tmp = self.index_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.index_path)

    def list_voices(self) -> list[dict]:
        return self._read_index()

    def path_of(self, voice_id: str) -> Path | None:
        if not _ID_RE.fullmatch(voice_id or ""):
            return None
        p = self.root / f"{voice_id}.wav"
        return p if p.exists() else None

    def add(self, name: str, data: bytes, *, consent_confirmed: bool) -> dict:
        if not consent_confirmed:
            raise VoiceStoreError("Explicit speaker consent confirmation is required.")
        seconds = wav_duration_seconds(data)
        if seconds < MIN_SECONDS:
            raise VoiceStoreError(f"Recording is {seconds:.1f}s; minimum is {MIN_SECONDS:.0f}s.")
        if seconds > MAX_SECONDS:
            raise VoiceStoreError(f"Recording is {seconds:.1f}s; maximum is {MAX_SECONDS:.0f}s.")
        voice_id = secrets.token_hex(6)
        self.root.mkdir(parents=True, exist_ok=True)
        tmp = self.root / f"{voice_id}.tmp"
        tmp.write_bytes(data)
        tmp.replace(self.root / f"{voice_id}.wav")
        entry = {
            "id": voice_id,
            "name": clean_name(name),
            "seconds": round(seconds, 1),
            "consent_confirmed": True,
            "module": "voice-lab",
            "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        self._write_index([entry] + self._read_index())
        return entry

    def rename(self, voice_id: str, name: str) -> bool:
        items = self._read_index()
        changed = False
        for item in items:
            if item.get("id") == voice_id:
                item["name"] = clean_name(name)
                changed = True
        if changed:
            self._write_index(items)
        return changed

    def delete(self, voice_id: str) -> bool:
        p = self.path_of(voice_id)
        existed = p is not None
        if p is not None:
            p.unlink(missing_ok=True)
        items = self._read_index()
        filtered = [v for v in items if v.get("id") != voice_id]
        if len(filtered) != len(items):
            existed = True
            self._write_index(filtered)
        return existed
