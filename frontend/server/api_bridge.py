"""
FestFlow HTTP bridge: lets the React frontend call Member 2's Python engine.

    React (browser) --fetch /api/...--> this bridge --import--> backend.py (SQLite)

* Uses ONLY the Python standard library (nothing to pip install).
* Contains NO business rules: every request is forwarded to a backend.py function,
  and its result is returned as JSON unchanged.
* Exposes only participant operations. Organiser operations (create/update event,
  check-in) are deliberately NOT exposed: INTEGRATION.md says they are trusted
  in-process calls without their own authentication.
* Listens on 127.0.0.1 only, so it is not reachable from other machines.

Run:   python server/api_bridge.py            (from the frontend folder)
       FESTFLOW_BACKEND_DIR=/path/to/backend   to point at backend.py elsewhere
                                               (default: <repo>/backend-festbot, then <repo>)
"""

import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

REPO_ROOT = Path(__file__).resolve().parents[2]
HOST = "127.0.0.1"
PORT = int(os.environ.get("FESTFLOW_API_PORT", "8000"))


def find_backend_dir():
    """FESTFLOW_BACKEND_DIR if set; otherwise the backend-festbot/ folder, then the repo root."""
    if os.environ.get("FESTFLOW_BACKEND_DIR"):
        return Path(os.environ["FESTFLOW_BACKEND_DIR"]).resolve()
    for candidate in (REPO_ROOT / "backend-festbot", REPO_ROOT):
        if (candidate / "backend.py").exists():
            return candidate
    return REPO_ROOT / "backend-festbot"


BACKEND_DIR = find_backend_dir()
if not (BACKEND_DIR / "backend.py").exists():
    sys.exit(
        f"backend.py not found in {BACKEND_DIR}.\n"
        "Merge the backend-festbot branch into this branch, or set FESTFLOW_BACKEND_DIR."
    )

sys.path.insert(0, str(BACKEND_DIR))
import backend  # noqa: E402  (Member 2's engine; seeds the database on first import)


def _register(body):
    return backend.register(
        body.get("event_id"),
        body.get("user_id"),
        members=body.get("members") or [],
        team_name=body.get("team_name") or "",
    )


def _cancel(body, ticket_id):
    return backend.cancel(ticket_id, body.get("user_id"))


# (HTTP method, URL pattern) -> handler. Captured groups are passed as arguments.
ROUTES = [
    ("GET", r"/api/users", lambda body: backend.get_users()),
    ("GET", r"/api/events", lambda body: backend.get_events()),
    ("GET", r"/api/events/([\w-]+)", lambda body, event_id: backend.get_event(event_id)),
    ("GET", r"/api/users/([\w-]+)/registrations", lambda body, user_id: backend.get_my_registrations(user_id)),
    ("POST", r"/api/registrations", _register),
    ("POST", r"/api/registrations/([\w-]+)/cancel", _cancel),
]


class BridgeHandler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _handle(self, method):
        path = urlparse(self.path).path.rstrip("/")
        for route_method, pattern, handler in ROUTES:
            match = re.fullmatch(pattern, path)
            if route_method != method or not match:
                continue
            try:
                body = {}
                if method == "POST":
                    length = int(self.headers.get("Content-Length") or 0)
                    body = json.loads(self.rfile.read(length) or b"{}")
                    if not isinstance(body, dict):
                        return self._send(400, {"error": "Request body must be a JSON object."})
                return self._send(200, handler(body, *match.groups()))
            except json.JSONDecodeError:
                return self._send(400, {"error": "Request body is not valid JSON."})
            except Exception as error:  # unexpected engine failure: log it, don't leak details
                self.log_error("Error handling %s %s: %r", method, path, error)
                return self._send(500, {"error": "The FestFlow server hit an unexpected error."})
        self._send(404, {"error": f"No API route for {method} {path}."})

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")


if __name__ == "__main__":
    print(f"FestFlow API bridge on http://{HOST}:{PORT}  (backend: {BACKEND_DIR})")
    ThreadingHTTPServer((HOST, PORT), BridgeHandler).serve_forever()
