from __future__ import annotations

import json

from fastapi.testclient import TestClient

from tujie_agent.api import create_app
from tujie_agent.config import Settings
from tujie_agent.container import build_container

TOKEN = "test-token"


def _client(settings: Settings) -> TestClient:
    return TestClient(create_app(build_container(settings), TOKEN))


def test_health(settings: Settings) -> None:
    response = _client(settings).get("/health")
    assert response.status_code == 200
    assert response.json()["protocol_version"] == 1


def test_explain_requires_token(settings: Settings) -> None:
    response = _client(settings).post("/explain", json={"screen_rect": [0, 0, 1, 1]})
    assert response.status_code == 401


def test_explain_streams_events_to_done(settings: Settings) -> None:
    with _client(settings) as client:
        accepted = client.post(
            "/explain",
            headers={"X-TuJie-Token": TOKEN},
            json={"screen_rect": [0, 0, 1, 1], "clipboard_text": "Attention weights are computed."},
        ).json()
        events = []
        with client.websocket_connect(f"{accepted['stream_path']}?token={TOKEN}") as ws:
            while True:
                event = json.loads(ws.receive_text())
                events.append(event["event"])
                if event["event"] in ("done", "error"):
                    break
    assert [e for e in events if e != "trace"] == ["routed", "spec_final", "done"]
