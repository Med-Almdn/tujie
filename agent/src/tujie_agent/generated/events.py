# Generated from contracts/ by scripts/codegen.py. Do not edit.

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel

from . import source as source_1
from . import spec as spec_1


class RoutedEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["routed"]
    request_id: str
    protocol_version: Literal[1]
    visual_type: Literal[
        "flow",
        "formula",
        "stepper",
        "concept_map",
        "timeline",
        "comparison",
        "table",
        "code_trace",
        "text_card",
    ] = Field(..., title="VisualTypeName")
    language: Literal["zh", "en"] = Field(..., title="Language")


class SpecPartialEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["spec_partial"]
    request_id: str
    spec: dict[str, Any]
    """
    The spec as parsed so far; may be incomplete.
    """


class Box(RootModel[list[int]]):
    root: list[int] = Field(..., max_length=4, min_length=4)


class GroundedWord(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    text: str
    box: list[int] = Field(..., max_length=4, min_length=4)


class AudioEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["audio"]
    request_id: str
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    url: str
    duration_ms: int = Field(..., ge=0)


class TraceEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["trace"]
    request_id: str
    step: str
    model: str | None = None
    ms: int = Field(..., ge=0)
    tokens_in: int | None = Field(0, ge=0)
    tokens_out: int | None = Field(0, ge=0)
    cost_cny: float | None = Field(0, ge=0.0)
    note: str | None = None


class DoneEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["done"]
    request_id: str
    total_ms: int = Field(..., ge=0)
    total_cost_cny: float = Field(..., ge=0.0)


class ErrorEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["error"]
    request_id: str
    code: str
    message: str
    fallback: str | None = None


class GroundingResult(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    ok: bool
    char_range: list[int] | None = Field(None, max_length=2, min_length=2)
    boxes: list[Box] | None = Field([], validate_default=True)
    """
    Screen boxes of the anchored text, one per line it spans (pixels of the screen it was captured on).
    """
    words: list[GroundedWord] | None = Field([], validate_default=True)
    """
    The source words the anchor covers, each with its screen box, in reading order. Filled for OCR'd selections whose OCR gives word boxes; narration lights them up one by one.
    """
    reason: str | None = None


class SpecFinalEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["spec_final"]
    request_id: str
    spec: spec_1.Spec
    grounding: list[GroundingResult]
    source: source_1.Source | None = None
    """
    The Source, so renderers can draw table cells and code lines and highlight quotes.
    """


class StreamEvent(
    RootModel[
        RoutedEvent
        | SpecPartialEvent
        | SpecFinalEvent
        | AudioEvent
        | TraceEvent
        | DoneEvent
        | ErrorEvent
    ]
):
    root: (
        RoutedEvent
        | SpecPartialEvent
        | SpecFinalEvent
        | AudioEvent
        | TraceEvent
        | DoneEvent
        | ErrorEvent
    ) = Field(..., title="StreamEvent")
    """
    Events sent from the agent to the app over WS /stream/{request_id}. The `event` field tells them apart.
    """
