from __future__ import annotations

from tujie_agent.contracts import ExplainRequest, Region, RegionKind
from tujie_agent.pipeline.errors import OcrEmptyError


class TextReader:
    """Reads a paragraph. Phase 0: clipboard text only. Phase 2 adds the OCR fallback."""

    kind: RegionKind = "text"

    def __init__(self, max_chars: int) -> None:
        self._max_chars = max_chars

    async def read(self, request: ExplainRequest, region_id: str) -> Region:
        text = (request.clipboard_text or "").strip()
        if not text:
            raise OcrEmptyError("no clipboard text, and OCR is not wired in yet")
        return Region(
            id=region_id, kind="text", box=request.screen_rect, text=text[: self._max_chars]
        )
