"""The user's own models from Settings: swapped in at runtime, put back with `default`."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import offline_container
from tujie_agent.api import create_app
from tujie_agent.config import Settings

TOKEN = "t"
AUTH = {"X-TuJie-Token": TOKEN}


def _client(settings: Settings) -> TestClient:
    return TestClient(create_app(offline_container(settings)[0], TOKEN))


def test_a_cloud_key_serves_every_role_and_vision(settings: Settings) -> None:
    client = _client(settings)
    body = {
        "mode": "cloud",
        "base_url": "https://api.example.test/v1",
        "api_key": "sk-user",
        "text_model": "qwen-plus",
        "vision_model": "qwen-vl-max",
    }
    reply = client.put("/runtime/models", headers=AUTH, json=body)
    assert reply.status_code == 200
    assert reply.json() == {
        "mode": "cloud",
        "models": {
            "router": ["qwen-plus"],
            "filler": ["qwen-plus"],
            "narrator": ["qwen-plus"],
            "planner": ["qwen-plus"],
            "vision": ["qwen-vl-max"],
        },
    }


def test_a_local_model_is_text_only(settings: Settings) -> None:
    client = _client(settings)
    reply = client.put(
        "/runtime/models", headers=AUTH, json={"mode": "local", "text_model": "qwen2.5:7b"}
    )
    assert reply.status_code == 200
    assert "vision" not in reply.json()["models"]
    assert reply.json()["models"]["filler"] == ["qwen2.5:7b"]


def test_default_puts_the_config_models_back(settings: Settings) -> None:
    client = _client(settings)
    before = client.get("/runtime/models", headers=AUTH).json()
    client.put("/runtime/models", headers=AUTH, json={"mode": "local", "text_model": "llama3"})
    assert client.put("/runtime/models", headers=AUTH, json={"mode": "default"}).json() == before


def test_a_cloud_choice_without_a_key_is_refused(settings: Settings) -> None:
    client = _client(settings)
    reply = client.put(
        "/runtime/models",
        headers=AUTH,
        json={"mode": "cloud", "base_url": "https://x.test/v1", "text_model": "m"},
    )
    assert reply.status_code == 422
    assert "key" in reply.json()["detail"]


def test_the_check_reports_what_is_missing(settings: Settings) -> None:
    client = _client(settings)
    reply = client.post(
        "/runtime/models/test", headers=AUTH, json={"mode": "cloud", "api_key": "k"}
    )
    assert reply.json() == {"ok": False, "ms": 0, "message": "the API address is missing"}


def test_runtime_routes_need_the_token(settings: Settings) -> None:
    assert _client(settings).get("/runtime/models").status_code == 401
