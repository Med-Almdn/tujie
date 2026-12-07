from __future__ import annotations

from tujie_agent.anchors import anchor_kind
from tujie_agent.contracts import GroundingResult
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import SpecInvalidError, UngroundedError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.plugins import AnchorChecker, VisualType
from tujie_agent.registry import Registry


class CheckStep:
    """Deterministic, no model: validates the body and checks every anchor against the Source."""

    name = "check"

    def __init__(
        self,
        visuals: Registry[str, VisualType],
        anchors: Registry[str, AnchorChecker],
        max_ungrounded_ratio: float,
    ) -> None:
        self._visuals = visuals
        self._anchors = anchors
        self._max_ratio = max_ungrounded_ratio

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        spec, source = ctx.spec, ctx.source
        if spec is None or source is None:
            raise SpecInvalidError("check ran before a spec and a source existed")

        problems = self._visuals.get(spec.type).validate_body(spec)
        if problems:
            raise SpecInvalidError("; ".join(problems))

        results: list[GroundingResult] = []
        for element in spec.elements:
            if element.kind == "added":
                results.append(GroundingResult(element_id=element.id, ok=True, reason="added"))
            elif element.anchor is None:
                results.append(GroundingResult(element_id=element.id, ok=False, reason="no anchor"))
            else:
                checker = self._anchors.get(anchor_kind(element.anchor))
                results.append(checker.check(element.id, element.anchor, source))

        sourced = [r for r in results if r.reason != "added"]
        failed = [r for r in sourced if not r.ok]
        if sourced and len(failed) / len(sourced) > self._max_ratio:
            raise UngroundedError(f"{len(failed)} of {len(sourced)} elements are not in the source")
        ctx.grounding = results
