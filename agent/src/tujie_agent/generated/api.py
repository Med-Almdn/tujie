# Generated from contracts/ by scripts/codegen.py. Do not edit.

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel

from . import spec


class Api(RootModel[Any]):
    root: Any = Field(..., title="Api")
    """
    HTTP request and response bodies of the agent service.
    """


class ExplainAccepted(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    request_id: str
    stream_path: str
    """
    Path of the WebSocket to read events from.
    """


class HealthResponse(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    status: Literal["ok"]
    version: str
    protocol_version: int


class VoiceRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    audio_base64: str
    mime_type: str


class ExplainRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    screen_rect: list[int] = Field(..., max_length=4, min_length=4, title="Box")
    """
    Screen rectangle in pixels: [x1, y1, x2, y2].
    """
    crop_png_base64: str | None = None
    screen_jpeg_base64: str | None = None
    """
    The whole display at selection time, scaled down, with the selection outlined: context for the vision model. Read once, never stored.
    """
    clipboard_text: str | None = None
    question: str | None = None
    language_override: Literal["zh", "en"] | None = None
    document_hint: str | None = None
    """
    Window title, used to group selections by document.
    """


class FollowupRequest(BaseModel):
    """
    A follow-up on a finished explanation. Answered like /explain: returns ExplainAccepted. kind 'aside': a question asked in the middle of a lesson; answered as a new board of that lesson, without stopping it.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    request_id: str
    """
    The explanation being followed up.
    """
    kind: Literal["example", "question", "language", "aside"]
    question: str | None = None
    language: Literal["zh", "en"] | None = None
    after_board: str | None = Field(None, pattern="^b[0-9]+$")
    """
    aside: the lesson board the learner was on when they asked. The answer is written as a new board after it, in the same lesson, and the lesson goes on.
    """


class VoiceResult(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    text: str
    language: Literal["zh", "en"] = Field(..., title="Language")


class GlossaryResponse(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    document_id: str
    entries: list[spec.GlossaryEntry]
