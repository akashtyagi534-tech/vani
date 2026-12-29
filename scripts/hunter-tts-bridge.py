#!/usr/bin/env python3
"""
Optional PC-side OpenAI-compatible `/v1/audio/speech` bridge for `hunter-tts-lab`.

Runs on the user's Windows/Linux PC (NOT inside Android). Exposes:
  GET  /health
  POST /v1/audio/speech   -> forwards to local hunter-tts-lab /api/generate + /api/jobs + /media/clip/<id>.wav

Security:
  - Zero hardcoded keys or tokens.
  - Set env `BRIDGE_API_KEY` to require `Authorization: Bearer <key>`.
  - Expose over HTTPS (e.g. Tailscale Serve / Caddy) because Vani's AndroidManifest
    blocks cleartext HTTP (`cleartextTrafficPermitted="false"`).
"""

from __future__ import annotations

import argparse
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def _json_req(url: str, payload: dict | None = None, timeout: int = 30) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def make_handler(upstream: str, api_key: str, default_lang: str, timeout_s: int):
    class Handler(BaseHTTPRequestHandler):
        def _auth_ok(self) -> bool:
            if not api_key:
                return True
            got = self.headers.get("Authorization", "")
            expected = f"Bearer {api_key}"
            return hmac.compare_digest(got, expected)

        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/health":
                self._send_json(200, {"ok": True, "upstream": upstream})
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self):
            if self.path != "/v1/audio/speech":
                self._send_json(404, {"error": "Not found"})
                return
            if not self._auth_ok():
                self._send_json(401, {"error": "Unauthorized"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            text = str(body.get("input") or "").strip()
            model = str(body.get("model") or "voxcpm2").strip()
            voice = str(body.get("voice") or "").strip()
            lang = str(body.get("language") or default_lang).strip()
            if not text:
                self._send_json(400, {"error": "Missing input text"})
                return

            try:
                started = _json_req(
                    f"{upstream}/api/generate",
                    {"text": text, "model": model, "voice": voice, "language": lang},
                )
                job_id = started.get("job")
                if not job_id:
                    self._send_json(502, {"error": "Upstream did not return job ID"})
                    return
                deadline = time.time() + timeout_s
                while time.time() < deadline:
                    state = _json_req(f"{upstream}/api/jobs")
                    job = next((j for j in state.get("jobs", []) if j.get("id") == job_id), None)
                    if job and job.get("status") == "done":
                        clip_id = (job.get("result") or {}).get("clip", {}).get("id")
                        if not clip_id:
                            self._send_json(502, {"error": "Missing clip ID"})
                            return
                        with urllib.request.urlopen(f"{upstream}/media/clip/{clip_id}.wav", timeout=30) as w:
                            wav = w.read()
                        self.send_response(200)
                        self.send_header("Content-Type", "audio/wav")
                        self.send_header("Content-Length", str(len(wav)))
                        self.end_headers()
                        self.wfile.write(wav)
                        return
                    if job and job.get("status") in ("failed", "cancelled"):
                        self._send_json(502, {"error": job.get("error") or f"Job {job.get('status')}"})
                        return
                    time.sleep(0.35)
                self._send_json(504, {"error": "Upstream job timed out"})
            except urllib.error.HTTPError as e:
                self._send_json(502, {"error": f"Upstream HTTP {e.code}"})
            except Exception as e:
                self._send_json(502, {"error": str(e)})

    return Handler


def main() -> int:
    ap = argparse.ArgumentParser(description="OpenAI-compat TTS bridge for local hunter-tts-lab")
    ap.add_argument("--upstream", default="http://127.0.0.1:8765", help="Local hunter-tts-lab URL")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--language", default="hi")
    ap.add_argument("--timeout", type=int, default=60)
    args = ap.parse_args()
    api_key = os.environ.get("BRIDGE_API_KEY", "").strip()
    server = ThreadingHTTPServer(
        (args.host, args.port),
        make_handler(args.upstream.rstrip("/"), api_key, args.language, args.timeout),
    )
    print(f"Vani Hunter TTS bridge listening on http://{args.host}:{args.port} -> {args.upstream}")
    server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
