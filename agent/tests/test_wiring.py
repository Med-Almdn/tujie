"""Guards against drift between config, registries and contracts."""

from __future__ import annotations

from typing import get_args

import pytest

from tests.conftest import CONTRACTS, read_json
from tujie_agent.anchors import build_anchor_registry
from tujie_agent.config import Settings
from tujie_agent.container import build_container
from tujie_agent.contracts import Language, RegionKind, VisualTypeName
from tujie_agent.pipeline.errors import ConfigError
from tujie_agent.pipeline.steps import build_step_registry
from tujie_agent.visuals import build_visual_registry

VISUAL_TYPES = set(read_json(CONTRACTS / "common.json")["$defs"]["VisualTypeName"]["enum"])


def test_literal_aliases_match_the_contract() -> None:
    defs = read_json(CONTRACTS / "common.json")["$defs"]
    assert set(get_args(VisualTypeName)) == set(defs["VisualTypeName"]["enum"])
    assert set(get_args(Language)) == set(defs["Language"]["enum"])
    assert set(get_args(RegionKind)) == set(defs["RegionKind"]["enum"])


def test_every_registered_visual_is_in_the_contract_and_has_a_schema() -> None:
    for name in build_visual_registry():
        assert name in VISUAL_TYPES
        assert (CONTRACTS / "visuals" / f"{name}.json").is_file()


def test_every_anchor_kind_in_the_contract_has_a_checker() -> None:
    assert build_anchor_registry(90).keys() == {"quote", "cell", "lines"}


def test_config_only_names_known_steps(settings: Settings) -> None:
    known = build_step_registry().keys()
    assert set(settings.pipeline.steps) <= known


def test_enabling_an_unbuilt_visual_fails_fast(settings: Settings) -> None:
    bad = settings.model_copy(
        update={"visuals": settings.visuals.model_copy(update={"enabled": ["flow", "timeline"]})}
    )
    with pytest.raises(ConfigError):
        build_container(bad)
