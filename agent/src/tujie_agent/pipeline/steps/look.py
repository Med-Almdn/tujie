from __future__ import annotations

import json

from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.spec_json import extract_object
from tujie_agent.ports.models import Message

FIELDS = ("page", "section", "structure", "context")
MAX_FIELD_CHARS = 300


def page_context(reply: str) -> dict[str, str]:
    """The vision model's reply as the four short fields; empty fields are dropped."""
    try:
        answer = extract_object(reply)
    except (ValueError, json.JSONDecodeError):
        return {}
    out: dict[str, str] = {}
    for key in FIELDS:
        value = answer.get(key)
        if isinstance(value, str) and value.strip():
            out[key] = value.strip()[:MAX_FIELD_CHARS]
    return out


class LookStep:
    """The vision model looks at the whole screen, the selection outlined, and says what the
    selection belongs to and how it is laid out. OCR text loses that structure; the router and
    the filler get it back as `page_context`, to use only when the selection needs it.

    Skipped for follow-ups (they keep the first answer's context), when the app sent no screen,
    or when no vision model is configured. A slow or failed look never fails the request. The
    screen image is dropped as soon as it has been read.
    """

    name = "look"

    def __init__(self, gateway: ModelGateway, prompts: PromptLibrary) -> None:
        self._gateway = gateway
        self._prompts = prompts

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        screen = ctx.request.screen_jpeg_base64
        if not screen:
            return
        # Never kept: the request lives on for follow-ups, the screen does not.
        ctx.request = ctx.request.model_copy(update={"screen_jpeg_base64": None})
        if ctx.followup is not None or ctx.source is None or not self._gateway.has("vision"):
            return
        selected = ctx.source.text[:1500]
        messages = [
            Message(role="system", content=self._prompts.exact("screen_reader.v1.md")),
            Message(
                role="user",
                content=f"Text of the outlined selection:\n{selected}",
                image_base64=screen,
                image_mime="image/jpeg",
            ),
        ]
        try:
            completion = await self._gateway.complete("vision", messages, json_output=False)
        except (ModelTimeoutError, ModelUnavailableError) as error:
            ctx.notes.append(f"look: vision unavailable ({error.code}), text only")
            return
        ctx.record(completion)
        ctx.page_context = page_context(completion.text) or None
        if ctx.page_context:
            seen = "; ".join(f"{k}: {v}" for k, v in ctx.page_context.items())
            ctx.notes.append(f"look: {seen[:400]}")
