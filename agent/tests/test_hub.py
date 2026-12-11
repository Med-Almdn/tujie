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
        orchestrator=orchestrator, settings=SimpleNamespace(default_language="en")
    )
    hub = RequestHub(container)  # type: ignore[arg-type]
    request = ExplainRequest(screen_rect=[0, 0, 10, 10], question="why?")
    first = hub.start(request)
    await asyncio.sleep(0)
    hub.start(request)
    await asyncio.sleep(0.01)
    assert orchestrator.cancelled == [first]
