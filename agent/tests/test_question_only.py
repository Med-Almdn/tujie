"""A question asked with nothing selected: the question is the whole source."""

from __future__ import annotations

import pytest

from tujie_agent.contracts import ExplainRequest
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import OcrEmptyError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.steps.ingest import IngestStep
from tujie_agent.readers import build_reader_registry


async def test_a_question_alone_becomes_the_source() -> None:
    step = IngestStep(build_reader_registry(1500), None, None, 1500)
    request = ExplainRequest(screen_rect=[0, 0, 10, 10], question="  Why is the sky blue? ")
    ctx = RequestContext(request_id="q", request=request)
    await step.run(ctx, EventBus())
    assert ctx.source is not None
    assert ctx.source.origin == "question"
    assert ctx.source.text == "Why is the sky blue?"


async def test_nothing_at_all_is_still_an_error() -> None:
    step = IngestStep(build_reader_registry(1500), None, None, 1500)
    ctx = RequestContext(request_id="q", request=ExplainRequest(screen_rect=[0, 0, 10, 10]))
    with pytest.raises(OcrEmptyError):
        await step.run(ctx, EventBus())
