from __future__ import annotations

from pathlib import Path

from tujie_agent.contracts import PROTOCOL_VERSION, RoutedEvent, Spec
from tujie_agent.pipeline.context import RequestContext, Route
from tujie_agent.pipeline.errors import ConfigError
from tujie_agent.pipeline.events import EventBus


class FixtureSpecStep:
    """Walking-skeleton stand-in for `route` + `fill`: returns a fixed spec from contracts/fixtures.

    It lets the app be built end to end before any model is wired in (BUILD plan, Phase 1).
    """

    name = "fixture_spec"

    def __init__(self, path: Path | None) -> None:
        if path is None or not path.is_file():
            raise ConfigError(f"pipeline.fixture_spec points to a missing file: {path}")
        self._spec = Spec.model_validate_json(path.read_text(encoding="utf-8"))

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        spec = self._spec
        ctx.route = Route(visual_type=spec.type, language=spec.language, reason="fixture")
        await bus.publish(
            RoutedEvent(
                event="routed",
                request_id=ctx.request_id,
                protocol_version=PROTOCOL_VERSION,
                visual_type=spec.type,
                language=spec.language,
            )
        )
        ctx.spec = spec.model_copy(deep=True)
