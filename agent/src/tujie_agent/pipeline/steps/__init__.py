"""Pipeline steps and the registry the orchestrator is built from.

`pipeline.steps` in config.yaml lists step names in order. Phase 0/1 uses a fixture spec; Phase 2
replaces `fixture_spec` with `route` + `fill`, without changing any other step.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from tujie_agent.contracts import RegionKind
from tujie_agent.pipeline.plugins import AnchorChecker, ContentReader, Step, VisualType
from tujie_agent.pipeline.steps.check import CheckStep
from tujie_agent.pipeline.steps.fixture_spec import FixtureSpecStep
from tujie_agent.pipeline.steps.ingest import IngestStep
from tujie_agent.pipeline.steps.publish import PublishStep
from tujie_agent.registry import Registry


@dataclass(frozen=True)
class StepDeps:
    readers: Registry[RegionKind, ContentReader]
    anchors: Registry[str, AnchorChecker]
    visuals: Registry[str, VisualType]
    enabled_visuals: frozenset[str]
    max_ungrounded_ratio: float
    fixture_spec_path: Path | None


StepFactory = Callable[[StepDeps], Step]


def build_step_registry() -> Registry[str, StepFactory]:
    registry: Registry[str, StepFactory] = Registry("steps")
    registry.register("ingest", lambda d: IngestStep(d.readers))
    registry.register("fixture_spec", lambda d: FixtureSpecStep(d.fixture_spec_path))
    registry.register("check", lambda d: CheckStep(d.visuals, d.anchors, d.max_ungrounded_ratio))
    registry.register("publish", lambda d: PublishStep())
    return registry


__all__ = ["StepDeps", "StepFactory", "build_step_registry"]
