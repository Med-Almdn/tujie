"""The request hub: one answer at a time."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any

from tujie_agent.api.hub import RequestHub
from tujie_agent.contracts import ExplainRequest


class _Slow:
    def __init__(self) -> None:
        self.cancelled: list[str] = []

    async def run(self, ctx: Any, bus: Any) -> None:
        try:
            await asyncio.sleep(60)
        except asyncio.CancelledError:
            self.cancelled.append(ctx.request_id)
            raise


async def test_a_new_request_stops_the_one_still_running() -> None:
    orchestrator = _Slow()
    container = SimpleNamespace(
        orchestrator=orchestrator,
        orchestrator_for=lambda _request: orchestrator,
        settings=SimpleNamespace(default_language="en"),
    )
    hub = RequestHub(container)  # type: ignore[arg-type]
    request = ExplainRequest(screen_rect=[0, 0, 10, 10], question="why?")
    first = hub.start(request)
    await asyncio.sleep(0)
    hub.start(request)
    await asyncio.sleep(0.01)
    assert orchestrator.cancelled == [first]


async def test_a_question_mid_lesson_does_not_stop_the_lesson() -> None:
    from tujie_agent.contracts import FollowupRequest

    orchestrator = _Slow()
    container = SimpleNamespace(
        orchestrator=orchestrator,
        orchestrator_for=lambda _request: orchestrator,
        settings=SimpleNamespace(default_language="en"),
    )
    hub = RequestHub(container)  # type: ignore[arg-type]
    lesson = hub.start(ExplainRequest(screen_rect=[0, 0, 10, 10], question="why?"))
    hub._contexts[lesson].lesson_plan = object()  # the lesson has been shown
    await asyncio.sleep(0)
    aside = hub.start_followup(
        FollowupRequest(request_id=lesson, kind="aside", question="wait, why?", after_board="b1")
    )
    await asyncio.sleep(0.01)
    assert aside is not None and orchestrator.cancelled == []
    assert hub._contexts[aside].parent is hub._contexts[lesson]
    # a new question (not an aside) still replaces everything
    hub.start(ExplainRequest(screen_rect=[0, 0, 10, 10], question="something else"))
    await asyncio.sleep(0.01)
    assert sorted(orchestrator.cancelled) == sorted([lesson, aside])


async def test_closing_the_stream_stops_the_request() -> None:
    orchestrator = _Slow()
    container = SimpleNamespace(
        orchestrator=orchestrator,
        orchestrator_for=lambda _request: orchestrator,
        settings=SimpleNamespace(default_language="en"),
    )
    hub = RequestHub(container)  # type: ignore[arg-type]
    request = hub.start(ExplainRequest(screen_rect=[0, 0, 10, 10], question="why?"))
    await asyncio.sleep(0)
    hub.cancel(request)  # the learner closed the board
    await asyncio.sleep(0.01)
    assert orchestrator.cancelled == [request]
    hub.cancel(request)  # again, or an unknown id: nothing happens
    hub.cancel("nope")
