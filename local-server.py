#!/usr/bin/env python3
"""
PBWZ Online Flash & Diagnostic Tool — Local Development Server
Serves static files on port 8086 (no caching) AND provides localhost-only
write endpoints for the hidden Amiga Admin Panel:
  - GET  /api/health          -> reports local writable mode
  - POST /api/save-projects   -> validates & atomically updates data/projects.json
  - POST /api/upload-image    -> saves uploaded image into assets/GFX/

Netlify deployment remains 100% static & read-only.
"""

import base64
import datetime
import json
import os
import re
import shutil
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
DATA_FILE = ROOT_DIR / "data" / "projects.json"
IMAGE_DIR = ROOT_DIR / "assets" / "GFX"
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_JSON_BYTES = 2 * 1024 * 1024   # 2 MB
DEFAULT_PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8086


def sanitize_filename(name: str) -> str:
    base = Path(name).name.strip().lower()
    stem = re.sub(r"[^a-z0-9._-]+", "-", base)
    stem = re.sub(r"-{2,}", "-", stem).strip("-.")
    return stem or "controller-image.jpg"


class PbwzDevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        # Disable caching locally so JSON and image reloads are immediate
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _is_loopback(self) -> bool:
        client_ip = self.client_address[0]
        return client_ip in ("127.0.0.1", "::1")

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body_json(self, max_bytes: int):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length header."
        if length <= 0 or length > max_bytes:
            return None, f"Payload size out of range (max {max_bytes} bytes)."
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8")), None
        except Exception as exc:
            return None, f"Invalid JSON payload: {exc}"

    def do_GET(self):
        clean_path = self.path.split("?", 1)[0]
        if clean_path == "/api/health":
            return self._send_json(200, {
                "ok": True,
                "mode": "local-dev",
                "writable": self._is_loopback(),
                "projectsFile": "data/projects.json",
                "imageDir": "assets/GFX"
            })
        return super().do_GET()

    def do_POST(self):
        clean_path = self.path.split("?", 1)[0]
        if not self._is_loopback():
            return self._send_json(403, {"ok": False, "error": "Write endpoints are restricted to localhost."})

        if clean_path == "/api/save-projects":
            return self._handle_save_projects()
        if clean_path == "/api/upload-image":
            return self._handle_upload_image()

        return self._send_json(404, {"ok": False, "error": f"Unknown API endpoint: {clean_path}"})

    def _handle_save_projects(self):
        data, err = self._read_body_json(MAX_JSON_BYTES)
        if err:
            return self._send_json(400, {"ok": False, "error": err})
        if not isinstance(data, dict) or not isinstance(data.get("projects"), list):
            return self._send_json(400, {"ok": False, "error": "JSON must contain a 'projects' array."})

        projects = data["projects"]
        for idx, item in enumerate(projects):
            if not isinstance(item, dict):
                return self._send_json(400, {"ok": False, "error": f"Project at index {idx} must be an object."})
            if not str(item.get("id", "")).strip() or not str(item.get("name", "")).strip():
                return self._send_json(400, {"ok": False, "error": f"Project at index {idx} requires non-empty 'id' and 'name'."})

        data["schemaVersion"] = int(data.get("schemaVersion", 1))
        data["updatedAt"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        try:
            DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
            if DATA_FILE.exists():
                backup_file = DATA_FILE.with_suffix(".json.bak")
                shutil.copy2(DATA_FILE, backup_file)
            tmp_file = DATA_FILE.with_suffix(".json.tmp")
            tmp_file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            os.replace(tmp_file, DATA_FILE)
        except Exception as exc:
            return self._send_json(500, {"ok": False, "error": f"Failed to write data/projects.json: {exc}"})

        return self._send_json(200, {
            "ok": True,
            "count": len(projects),
            "updatedAt": data["updatedAt"],
            "path": "data/projects.json"
        })

    def _handle_upload_image(self):
        payload, err = self._read_body_json(MAX_IMAGE_BYTES * 2)
        if err:
            return self._send_json(400, {"ok": False, "error": err})

        raw_name = str(payload.get("filename", "")).strip()
        data_url = str(payload.get("dataUrl", "")).strip()
        if not raw_name or not data_url.startswith("data:image/"):
            return self._send_json(400, {"ok": False, "error": "Missing filename or valid image dataUrl."})

        if ";base64," not in data_url:
            return self._send_json(400, {"ok": False, "error": "Image dataUrl must be base64-encoded."})

        safe_name = sanitize_filename(raw_name)
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_EXTS:
            return self._send_json(400, {"ok": False, "error": f"Unsupported image extension '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTS))}"})

        _, b64_data = data_url.split(";base64,", 1)
        try:
            img_bytes = base64.b64decode(b64_data, validate=True)
        except Exception as exc:
            return self._send_json(400, {"ok": False, "error": f"Invalid base64 image data: {exc}"})

        if len(img_bytes) == 0 or len(img_bytes) > MAX_IMAGE_BYTES:
            return self._send_json(400, {"ok": False, "error": "Image size must be between 1 byte and 5 MB."})

        try:
            IMAGE_DIR.mkdir(parents=True, exist_ok=True)
            target_path = (IMAGE_DIR / safe_name).resolve()
            if target_path.parent != IMAGE_DIR.resolve():
                return self._send_json(400, {"ok": False, "error": "Invalid target filename."})
            target_path.write_bytes(img_bytes)
        except Exception as exc:
            return self._send_json(500, {"ok": False, "error": f"Failed to save image: {exc}"})

        rel_path = f"assets/GFX/{safe_name}"
        return self._send_json(200, {
            "ok": True,
            "path": rel_path,
            "filename": safe_name,
            "bytes": len(img_bytes)
        })

    def log_message(self, format_str, *args):
        print(f"[PBWZ-LOCAL] {self.address_string()} - {format_str % args}")


def main():
    server = ThreadingHTTPServer(("127.0.0.1", DEFAULT_PORT), PbwzDevHandler)
    print("=================================================================")
    print(f" PBWZ Amiga FlashTool Local Server active on http://127.0.0.1:{DEFAULT_PORT}")
    print(f" Root dir  : {ROOT_DIR}")
    print(f" Data JSON : {DATA_FILE.relative_to(ROOT_DIR)} (local writable)")
    print(f" Image dir : {IMAGE_DIR.relative_to(ROOT_DIR)} (local upload ready)")
    print("=================================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[PBWZ-LOCAL] Shutting down cleanly...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
