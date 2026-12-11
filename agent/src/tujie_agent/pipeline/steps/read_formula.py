from __future__ import annotations

import asyncio
import base64
import hashlib

from tujie_agent.anchors.normalize import normalize
from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError, OcrEmptyError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.ports.models import Message
from tujie_agent.readers import compose_text


def clean_latex(reply: str) -> str:
    text = reply.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text.split("\n", 1)[1] if "\n" in text else text
    for left, right in (("$$", "$$"), ("\\[", "\\]"), ("$", "$")):
        if text.startswith(left) and text.endswith(right) and len(text) > len(left) + len(right):
            text = text[len(left) : -len(right)]
            break
    return text.strip()


class ReadFormulaStep:
    """Only for formula regions that the clipboard and OCR could not read cleanly: the vision
    model reads the crop into LaTeX, which then becomes the region's text."""

    name = "read_formula"

    def __init__(self, gateway: ModelGateway, prompts: PromptLibrary, max_chars: int) -> None:
        self._gateway = gateway
        self._prompts = prompts
        self._max_chars = max_chars

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        source = ctx.source
        if source is None or not ctx.crops:
            return
        # Every formula at once: each is one vision call of ~4 s, and the lesson waits for them.
        regions = [r for r in source.regions if r.id in ctx.crops]
        readings = await asyncio.gather(*(self._read(ctx, ctx.crops[r.id]) for r in regions))
        changed = False
        for region, latex in zip(regions, readings, strict=True):
            if latex is None:
                # Keep the OCR reading; the formula is still explained, just less exactly.
                ctx.notes.append(f"{region.id}: vision unavailable, kept OCR text")
            elif latex:
                region.latex = latex
                region.text = latex
                changed = True
        ctx.crops.clear()  # images are dropped as soon as they are read
        if changed:
            source.text = compose_text(source.regions, self._max_chars)
            source.source_id = hashlib.sha256(normalize(source.text).encode()).hexdigest()
        if not source.text.strip():
            raise OcrEmptyError("no text found in the selection")

    async def _read(self, ctx: RequestContext, crop: bytes) -> str | None:
        """The crop as LaTeX; None when no vision model answered."""
        messages = [
            Message(role="system", content=self._prompts.text("formula_reader.v1.md")),
            Message(
                role="user",
                content="Read this formula.",
                image_base64=base64.b64encode(crop).decode(),
            ),
        ]
        try:
            completion = await self._gateway.complete("vision", messages, json_output=False)
        except (ModelTimeoutError, ModelUnavailableError):
            return None
        ctx.record(completion)
        return clean_latex(completion.text)
