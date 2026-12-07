"""Runs the configured list of steps in order. Only this class knows the order.

Adding, removing or reordering steps is a change to `pipeline.steps` in config.yaml.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Sequence

from tujie_agent.contracts import DoneEvent, ErrorEvent, TraceEvent
from tujie_agent.pipeline import fallback_policy
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import TuJieError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.plugins import Step

log = logging.getLogger(__name__)


class Orchestrator:
    def __init__(self, steps: Sequence[Step]) -> None:
        self._steps = list(steps)

    @property
    def step_names(self) -> list[str]:
        return [step.name for step in self._steps]

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        for step in self._steps:
            started = time.perf_counter()
            cost_before = ctx.cost_cny
            try:
                await step.run(ctx, bus)
            except Exception as error:
                await self._fail(ctx, bus, step.name, error)
                return
            await bus.publish(
                TraceEvent(
                    event="trace",
                    request_id=ctx.request_id,
                    step=step.name,
                    ms=int((time.perf_counter() - started) * 1000),
                    cost_cny=round(ctx.cost_cny - cost_before, 6),
                )
            )
            if ctx.finished:
                break

        await bus.publish(
            DoneEvent(
                event="done",
                request_id=ctx.request_id,
                total_ms=ctx.elapsed_ms(),
                total_cost_cny=round(ctx.cost_cny, 6),
            )
        )

    async def _fail(self, ctx: RequestContext, bus: EventBus, step: str, error: Exception) -> None:
        decision = fallback_policy.decide(error)
        code = error.code if isinstance(error, TuJieError) else "internal"
        log.warning("request=%s step=%s code=%s", ctx.request_id, step, code, exc_info=error)
        await bus.publish(
            ErrorEvent(
                event="error",
                request_id=ctx.request_id,
                code=code,
                message=decision.user_message,
                fallback=decision.fallback,
            )
        )
