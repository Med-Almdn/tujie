from __future__ import annotations

import hashlib

from tujie_agent.anchors.normalize import normalize
from tujie_agent.contracts import RegionKind, Source
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.plugins import ContentReader
from tujie_agent.registry import Registry


class IngestStep:
    """Builds the Source. Phase 0: one text region from the clipboard.

    Phase 2/5 add layout detection (PP-Structure): split the crop into regions and send each one
    to the reader registered for its kind. This step's interface does not change.
    """

    name = "ingest"

    def __init__(self, readers: Registry[RegionKind, ContentReader]) -> None:
        self._readers = readers

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        if ctx.source is not None:
            return  # a follow-up reuses the Source of the explanation it follows
        request = ctx.request
        region = await self._readers.get("text").read(request, "r1")
        text = region.text or ""
        ctx.source = Source(
            source_id=hashlib.sha256(normalize(text).encode()).hexdigest(),
            origin="clipboard",
            text=text,
            regions=[region],
            screen_rect=request.screen_rect,
            document_id=hashlib.sha256((request.document_hint or "").encode()).hexdigest()[:16],
            question=request.question,
        )
