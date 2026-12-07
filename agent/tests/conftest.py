from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from tujie_agent.config import AGENT_DIR, Settings, load_settings
from tujie_agent.contracts import ExplainRequest, Source, Spec

CONTRACTS = AGENT_DIR.parent / "contracts"
FIXTURES = CONTRACTS / "fixtures"


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture
def settings() -> Settings:
    return load_settings(AGENT_DIR / "config.yaml")


@pytest.fixture
def attention_source() -> Source:
    return Source.model_validate(read_json(FIXTURES / "sources" / "attention_paragraph.json"))


@pytest.fixture
def attention_spec() -> Spec:
    return Spec.model_validate(read_json(FIXTURES / "specs" / "flow_attention.json"))


@pytest.fixture
def attention_request(attention_source: Source) -> ExplainRequest:
    return ExplainRequest(screen_rect=[0, 0, 10, 10], clipboard_text=attention_source.text)
