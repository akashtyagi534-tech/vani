"""Portable speech text-splitting, Devanagari-safe naming, and PCM WAV joining.

Adapted from akashtyagi534-tech/hunter-tts-lab (app/speech.py, MIT license,
commit 03c1b091b31f41f05a1235874205141cc9e9bb8c).
Stdlib-only; zero Windows-specific launcher or process flags.
"""

from __future__ import annotations

import re
import unicodedata
import wave
from pathlib import Path

PIECE_CHARS = 250
DENSE_PIECE_CHARS = 70
GAP_SECONDS = 0.25
MAX_SCRIPT = 20_000

DENSE_LANGUAGES = frozenset(("zh", "ja", "ko", "th", "lo", "km", "my", "yue", "nan", "bo"))

# Sentence enders across Latin, Devanagari (danda/double danda), CJK, Arabic/Urdu,
# Burmese, Khmer, Ethiopic, and Armenian scripts.
_ENDERS = ".!?" + "".join(
    chr(c)
    for c in (0x0964, 0x0965, 0x3002, 0xFF01, 0xFF1F, 0x061F, 0x06D4, 0x104B, 0x17D4, 0x1362, 0x0589)
)
_SOFT = ",;:" + "".join(
    chr(c) for c in (0x2014, 0x060C, 0x061B, 0x3001, 0xFF0C, 0xFF1B, 0xFF1A)
)


def piece_chars(language: str) -> int:
    """Maximum chunk length in characters for a target language."""
    return DENSE_PIECE_CHARS if (language or "").strip().lower() in DENSE_LANGUAGES else PIECE_CHARS


def split_script(text: str, limit: int = PIECE_CHARS) -> list[str]:
    """Split text into chunks of at most `limit` characters at sentence boundaries."""
    safe_limit = max(10, int(limit))
    sentences: list[str] = []
    for line in (text or "").replace("\r", "\n").split("\n"):
        line = " ".join(line.split())
        if not line:
            continue
        current = ""
        for ch in line:
            current += ch
            if ch in _ENDERS:
                s = current.strip()
                if s:
                    sentences.append(s)
                current = ""
        if current.strip():
            sentences.append(current.strip())

    def cut_long(s: str) -> list[str]:
        out: list[str] = []
        min_cut = safe_limit // 3
        while len(s) > safe_limit:
            window = s[:safe_limit]
            at = max(window.rfind(c) for c in _SOFT)
            if at < min_cut:
                at = window.rfind(" ")
            if at < min_cut:
                at = safe_limit - 1
            head = s[: at + 1].strip()
            if head:
                out.append(head)
            s = s[at + 1 :].strip()
        if s:
            out.append(s)
        return out

    pieces: list[str] = []
    buf = ""
    for s in (part for sentence in sentences for part in cut_long(sentence)):
        if not re.search(r"\w", s):
            continue
        if buf and len(buf) + 1 + len(s) > safe_limit:
            pieces.append(buf)
            buf = s
        else:
            buf = (buf + " " + s).strip()
    if buf:
        pieces.append(buf)
    return pieces


def download_name(text: str, clip_id: str) -> str:
    """Keep Unicode Letters (L), Combining Marks (M — Hindi matras), and Numbers (N)."""
    kept = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in (text or ""))
    slug = "-".join(kept.split()[:6])[:48] or "voice"
    suffix = (clip_id or "clip")[-6:]
    return f"{slug}-{suffix}.wav"


def join_wavs(parts: list[Path], out: Path, gap: float = GAP_SECONDS) -> float:
    """Join PCM WAV files with matching parameters and `gap` seconds of silence."""
    if not parts:
        raise ValueError("No WAV parts supplied.")
    with wave.open(str(parts[0]), "rb") as first:
        params = first.getparams()
    if params.comptype != "NONE":
        raise ValueError("Only uncompressed PCM WAV chunks can be joined.")
    silence = bytes(max(0, int(params.framerate * max(0.0, gap))) * params.nchannels * params.sampwidth)
    frames = 0
    with wave.open(str(out), "wb") as w:
        w.setnchannels(params.nchannels)
        w.setsampwidth(params.sampwidth)
        w.setframerate(params.framerate)
        for n, part in enumerate(parts):
            with wave.open(str(part), "rb") as r:
                if (
                    r.getnchannels() != params.nchannels
                    or r.getsampwidth() != params.sampwidth
                    or r.getframerate() != params.framerate
                    or r.getcomptype() != "NONE"
                ):
                    raise ValueError("Audio format changed between WAV parts; cannot join.")
                data = r.readframes(r.getnframes())
            if n:
                w.writeframes(silence)
                frames += len(silence) // (params.nchannels * params.sampwidth)
            w.writeframes(data)
            frames += len(data) // (params.nchannels * params.sampwidth)
    return frames / float(params.framerate)
