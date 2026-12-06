"""
Tests for api_bridge.py (Python standard library only).

Run from the frontend folder:   python -m unittest discover -s server -v

The bridge is started against a tiny FAKE backend.py, so these tests check the
bridge's routing and JSON handling on their own. Member 2's real rules are
tested by their own test_backend.py.
"""

import importlib.util
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

FAKE_BACKEND = '''
calls = []
def get_users(): return [{"user_id": "U01", "role": "Organiser", "name": "Fest Admin", "email": "a@x"}]
def get_events(): return [{"event_id": "EV01", "seats_left": 57}]
def get_event(event_id): return {"event_id": event_id} if event_id == "EV01" else None
def get_my_registrations(user_id): return [{"registration_id": "R1", "user_id": user_id}]
def register(event_id, user_id, members=None, team_name=""):
    calls.append(("register", event_id, user_id, members, team_name))
    return {"ok": False, "message": "Schedule clash with Cloud 101 Workshop"}
def cancel(ticket_id, user_id):
    calls.append(("cancel", ticket_id, user_id))
    if ticket_id == "BOOM": raise RuntimeError("database exploded")
    return {"ok": True, "message": "Registration cancelled; seats released."}
'''


class ApiBridgeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        Path(cls.tmp.name, "backend.py").write_text(FAKE_BACKEND, encoding="utf-8")
        os.environ["FESTFLOW_BACKEND_DIR"] = cls.tmp.name
        sys.modules.pop("backend", None)

        spec = importlib.util.spec_from_file_location("api_bridge", Path(__file__).with_name("api_bridge.py"))
        cls.bridge = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.bridge)
        cls.bridge.BridgeHandler.log_message = lambda *args: None  # keep test output quiet

        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), cls.bridge.BridgeHandler)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        sys.modules.pop("backend", None)
        cls.tmp.cleanup()

    def request(self, method, path, body=None, raw=None):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = Request(self.base + path, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            with urlopen(req) as response:
                return response.status, json.loads(response.read())
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def test_get_routes_return_backend_data_unchanged(self):
        self.assertEqual(self.request("GET", "/api/users")[1][0]["name"], "Fest Admin")
        self.assertEqual(self.request("GET", "/api/events"), (200, [{"event_id": "EV01", "seats_left": 57}]))
        self.assertEqual(self.request("GET", "/api/events/EV01"), (200, {"event_id": "EV01"}))
        self.assertEqual(self.request("GET", "/api/users/U14/registrations")[1][0]["user_id"], "U14")

    def test_unknown_event_is_null_not_an_error(self):
        self.assertEqual(self.request("GET", "/api/events/EV99"), (200, None))

    def test_register_forwards_fields_and_returns_engine_result(self):
        status, body = self.request("POST", "/api/registrations",
                                    {"event_id": "EV02", "user_id": "U03", "members": ["U04"], "team_name": "Team"})
        self.assertEqual(status, 200)
        self.assertEqual(body, {"ok": False, "message": "Schedule clash with Cloud 101 Workshop"})
        self.assertIn(("register", "EV02", "U03", ["U04"], "Team"), sys.modules["backend"].calls)

    def test_cancel_uses_ticket_id_from_the_url(self):
        status, body = self.request("POST", "/api/registrations/R-123/cancel", {"user_id": "U14"})
        self.assertEqual((status, body["ok"]), (200, True))
        self.assertIn(("cancel", "R-123", "U14"), sys.modules["backend"].calls)

    def test_invalid_json_is_rejected(self):
        self.assertEqual(self.request("POST", "/api/registrations", raw=b"not json")[0], 400)
        self.assertEqual(self.request("POST", "/api/registrations", body=[1, 2])[0], 400)

    def test_unknown_route_is_404(self):
        self.assertEqual(self.request("GET", "/api/nope")[0], 404)
        self.assertEqual(self.request("POST", "/api/events")[0], 404)  # organiser routes are not exposed

    def test_engine_crash_returns_500_without_leaking_details(self):
        status, body = self.request("POST", "/api/registrations/BOOM/cancel", {"user_id": "U14"})
        self.assertEqual(status, 500)
        self.assertNotIn("exploded", json.dumps(body))


if __name__ == "__main__":
    unittest.main()
