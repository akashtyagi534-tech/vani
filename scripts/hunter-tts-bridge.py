#!/usr/bin/env python3
"""
Optional PC-side HTTPS/OpenAI-compatible `/v1/audio/speech` bridge for `hunter-tts-lab`.

Runs on the user's Windows/Linux PC (NOT inside Android). Exposes:
  GET  /health               -> status, TLS state, auth state, bridge version
  POST /api/pair             -> constant-time pairing token verification
  POST /api/jobs/cancel      -> forwards cancel request to upstream hunter-tts-lab
  POST /v1/audio/speech      -> forwards to local hunter-tts-lab /api/generate + /api/jobs + /media/clip/<id>.wav

Security hardening (v2.7.0):
  - Zero hardcoded keys or tokens.
  - Set env `BRIDGE_API_KEY` (or `--pair-token`) to require `Authorization: Bearer <key>`.
  - Refuses non-loopback binds without auth unless `--allow-unauthenticated-lan` is passed.
  - Enforces MAX_BODY_BYTES (64 KB) and MAX_TEXT_LEN (2000 chars) to prevent DoS.
  - Supports native TLS via `--tls-cert` and `--tls-key` (required for Android release builds,
    since `network_security_config.xml` sets `cleartextTrafficPermitted="false"`).
"""

from __future__ import annotations

import argparse
import hmac
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BRIDGE_VERSION = "2.7.0"
MAX_BODY_BYTES = 65_536
MAX_TEXT_LEN = 2_000


def _json_req(url: str, payload: dict | None = None, timeout: int = 30) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def make_handler(upstream: str, api_key: str, default_lang: str, timeout_s: int, tls_enabled: bool):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):  # noqa: A002
            # Redact headers / tokens; log only method path status.
            sys.stderr.write(f"[vani-bridge] {args[0] if args else ''}\n")

        def _auth_ok(self) -> bool:
            if not api_key:
                return True
            got = self.headers.get("Authorization", "")
            expected = f"Bearer {api_key}"
            return hmac.compare_digest(got, expected)

        def _read_json_bounded(self) -> tuple[dict | None, int | None]:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return None, 400
            if length < 0:
                return None, 400
            if length > MAX_BODY_BYTES:
                return None, 413
            try:
                raw = self.rfile.read(length)
                data = json.loads(raw.decode("utf-8"))
                return (data, None) if isinstance(data, dict) else (None, 400)
            except Exception:
                return None, 400

        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/health":
                self._send_json(200, {
                    "ok": True,
                    "version": BRIDGE_VERSION,
                    "tls": tls_enabled,
                    "authRequired": bool(api_key),
                    "upstream": upstream,
                })
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self):
            if self.path == "/api/pair":
                body, err_code = self._read_json_bounded()
                if err_code:
                    self._send_json(err_code, {"error": "Payload rejected"})
                    return
                token = str((body or {}).get("token") or "")
                if api_key and not hmac.compare_digest(token, api_key):
                    self._send_json(401, {"paired": False, "error": "Invalid pairing token"})
                    return
                self._send_json(200, {
                    "paired": True,
                    "version": BRIDGE_VERSION,
                    "tls": tls_enabled,
                    "authRequired": bool(api_key),
                })
                return

            if self.path == "/api/jobs/cancel":
                if not self._auth_ok():
                    self._send_json(401, {"error": "Unauthorized"})
                    return
                body, err_code = self._read_json_bounded()
                if err_code:
                    self._send_json(err_code, {"error": "Payload rejected"})
                    return
                try:
                    out = _json_req(f"{upstream}/api/jobs/cancel", {"job": (body or {}).get("job")}, timeout=10)
                    self._send_json(200, {"ok": True, "upstream": out})
                except Exception as e:
                    self._send_json(502, {"error": str(e)})
                return

            if self.path != "/v1/audio/speech":
                self._send_json(404, {"error": "Not found"})
                return
            if not self._auth_ok():
                self._send_json(401, {"error": "Unauthorized"})
                return
            body, err_code = self._read_json_bounded()
            if err_code:
                self._send_json(err_code, {"error": "Request body too large" if err_code == 413 else "Invalid JSON body"})
                return

            text = str((body or {}).get("input") or "").strip()
            model = str((body or {}).get("model") or "voxcpm2").strip()[:80]
            voice = str((body or {}).get("voice") or "").strip()[:80]
            lang = str((body or {}).get("language") or default_lang).strip()[:12]
            if not text:
                self._send_json(400, {"error": "Missing input text"})
                return
            if len(text) > MAX_TEXT_LEN:
                self._send_json(413, {"error": f"Input text exceeds {MAX_TEXT_LEN} characters"})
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
    ap = argparse.ArgumentParser(description="HTTPS OpenAI-compat TTS bridge for local hunter-tts-lab")
    ap.add_argument("--upstream", default="http://127.0.0.1:8765", help="Local hunter-tts-lab URL")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8443)
    ap.add_argument("--language", default="hi")
    ap.add_argument("--timeout", type=int, default=60)
    ap.add_argument("--pair-token", default="", help="Optional bearer/pairing token (prefer env BRIDGE_API_KEY)")
    ap.add_argument("--tls-cert", default="", help="PEM certificate path to enable HTTPS")
    ap.add_argument("--tls-key", default="", help="PEM private key path to enable HTTPS")
    ap.add_argument("--allow-unauthenticated-lan", action="store_true", help="Override safety refusal for non-loopback binds without auth")
    args = ap.parse_args()

    api_key = (args.pair_token or os.environ.get("BRIDGE_API_KEY", "")).strip()
    is_loopback = args.host in ("127.0.0.1", "localhost", "::1")
    if not is_loopback and not api_key and not args.allow_unauthenticated_lan:
        print("ERROR: Refusing non-loopback bind without BRIDGE_API_KEY / --pair-token.", file=sys.stderr)
        return 2

    if bool(args.tls_cert) != bool(args.tls_key):
        print("ERROR: Provide both --tls-cert and --tls-key to enable TLS.", file=sys.stderr)
        return 2

    tls_enabled = bool(args.tls_cert and args.tls_key)
    server = ThreadingHTTPServer(
        (args.host, args.port),
        make_handler(args.upstream.rstrip("/"), api_key, args.language, args.timeout, tls_enabled),
    )
    if tls_enabled:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(certfile=args.tls_cert, keyfile=args.tls_key)
        server.socket = ctx.wrap_socket(server.socket, server_side=True)

    scheme = "https" if tls_enabled else "http"
    print(f"Vani Hunter TTS bridge v{BRIDGE_VERSION} listening on {scheme}://{args.host}:{args.port} -> {args.upstream}")
    server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
