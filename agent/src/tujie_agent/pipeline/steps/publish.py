from __future__ import annotations

from tujie_agent.contracts import SpecFinalEvent
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import SpecInvalidError
from tujie_agent.pipeline.events import EventBus


class PublishStep:
    """Sends the final spec, with grounding results if `check` ran, to the app."""

    name = "publish"

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        if ctx.spec is None:
            raise SpecInvalidError("nothing to publish")
        if ctx.source is None:
            # The app's table/code renderers and Source tab need it: never send spec_final without.
            raise SpecInvalidError("publish ran before ingest built a Source")
        await bus.publish(
            SpecFinalEvent(
                event="spec_final",
                request_id=ctx.request_id,
                spec=ctx.spec,
                grounding=ctx.grounding,
                source=ctx.source,
            )
        )
