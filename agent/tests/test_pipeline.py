from __future__ import annotations

import pytest

from tujie_agent.anchors import build_anchor_registry
from tujie_agent.config import Settings
from tujie_agent.container import build_container
from tujie_agent.contracts import (
    ErrorEvent,
    ExplainRequest,
    QuoteAnchor,
    Source,
    Spec,
    SpecFinalEvent,
)
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import SpecInvalidError, UngroundedError
from tujie_agent.pipeline.events import EventBus, EventRecorder
from tujie_agent.pipeline.steps.check import CheckStep
from tujie_agent.visuals import build_visual_registry


async def _run(settings: Settings, request: ExplainRequest) -> EventRecorder:
    container = build_container(settings)
    bus, recorder = EventBus(), EventRecorder()
    bus.subscribe(recorder)
    await container.orchestrator.run(RequestContext(request_id="t1", request=request), bus)
    return recorder


def _with_steps(settings: Settings, steps: list[str]) -> Settings:
    return settings.model_copy(
        update={"pipeline": settings.pipeline.model_copy(update={"steps": steps})}
    )


def _check_step() -> CheckStep:
    return CheckStep(build_visual_registry(), build_anchor_registry(90), max_ungrounded_ratio=0.2)


async def test_walking_skeleton_emits_routed_spec_done(
    settings: Settings, attention_request: ExplainRequest
) -> None:
    recorder = await _run(settings, attention_request)
    assert [name for name in recorder.names if name != "trace"] == ["routed", "spec_final", "done"]


async def test_steps_come_from_config(
    settings: Settings, attention_request: ExplainRequest
) -> None:
    recorder = await _run(
        _with_steps(settings, ["ingest", "fixture_spec", "check", "publish"]), attention_request
    )
    final = next(e for e in recorder.events if isinstance(e, SpecFinalEvent))
    assert final.grounding and all(result.ok for result in final.grounding)


async def test_empty_selection_becomes_an_error_event(settings: Settings) -> None:
    recorder = await _run(settings, ExplainRequest(screen_rect=[0, 0, 1, 1]))
    last = recorder.events[-1]
    assert isinstance(last, ErrorEvent)
    assert last.code == "ocr_empty"


async def test_check_rejects_an_invented_spec(
    attention_request: ExplainRequest, attention_spec: Spec, attention_source: Source
) -> None:
    invented = attention_spec.model_copy(deep=True)
    for element in invented.elements:
        element.anchor = QuoteAnchor(quote="something the page never said at all")
    ctx = RequestContext(
        request_id="t", request=attention_request, source=attention_source, spec=invented
    )
    with pytest.raises(UngroundedError):
        await _check_step().run(ctx, EventBus())


async def test_check_rejects_a_body_with_unknown_ids(
    attention_request: ExplainRequest, attention_spec: Spec, attention_source: Source
) -> None:
    broken = attention_spec.model_copy(deep=True)
    broken.body = {**broken.body, "steps": ["e1", "e2", "e99"]}
    ctx = RequestContext(
        request_id="t", request=attention_request, source=attention_source, spec=broken
    )
    with pytest.raises(SpecInvalidError):
        await _check_step().run(ctx, EventBus())
