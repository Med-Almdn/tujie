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


class Board(RootModel[str]):
    root: str = Field(..., max_length=200)


class EarlierLesson(BaseModel):
    """
    A lesson the learner already had in this conversation: the new one builds on it.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    title: str = Field(..., max_length=200)
    question: str | None = Field(None, max_length=500)
    boards: list[Board] | None = Field([], max_length=12, validate_default=True)
    """
    Its boards' titles, in order.
    """
    takeaway: str | None = Field(None, max_length=600)
    """
    What it ended on: its last board's last words.
    """


class Line(RootModel[str]):
    root: str = Field(..., max_length=300)


class QuizBoard(BaseModel):
    """
    A board of the lesson, as the quiz is made from it.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    title: str = Field(..., max_length=200)
    said: str | None = Field("", max_length=4000)
    """
    What was said on it.
    """
    lines: list[Line] | None = Field([], max_length=60, validate_default=True)
    """
    What was written on it.
    """


class Choice(RootModel[str]):
    root: str = Field(..., max_length=200)


class QuizQuestion(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    id: str = Field(..., max_length=20)
    kind: Literal["choice", "short", "numeric"]
    prompt: str = Field(..., max_length=600)
    choices: list[Choice] | None = Field([], max_length=5, validate_default=True)
    """
    For kind choice: the options, one of them the answer.
    """
    answer: str = Field(..., max_length=400)
    """
    The right answer: a choice's text, a number, or a model answer.
    """
    explain: str = Field(..., max_length=800)
    """
    Why it is the answer, shown after answering.
    """
    board: int | None = Field(None, ge=0)
    """
    The board it checks (0-based).
    """


class Quiz(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    questions: list[QuizQuestion] = Field(..., max_length=5, min_length=1)


class GradeResult(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    verdict: Literal["right", "partly", "wrong"]
    feedback: str = Field(..., max_length=800)
    """
    One or two sentences to the learner.
    """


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
    earlier: list[EarlierLesson] | None = Field([], max_length=6, validate_default=True)
    """
    Earlier lessons in this conversation (the Study window's thread), oldest first.
    """
    fresh: bool | None = False
    """
    Draw again instead of reusing a cached drawing; the new one replaces it.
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


class QuizRequest(BaseModel):
    """
    Make a few questions that check the lesson was understood.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    title: str = Field(..., max_length=200)
    goal: str | None = Field(None, max_length=500)
    language: Literal["zh", "en"] = Field(..., title="Language")
    boards: list[QuizBoard] = Field(..., max_length=12, min_length=1)
    count: int | None = Field(3, ge=1, le=5)


class GradeRequest(BaseModel):
    """
    Grade a learner's own words against a question's model answer.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    language: Literal["zh", "en"] = Field(..., title="Language")
    prompt: str = Field(..., max_length=600)
    expected: str = Field(..., max_length=400)
    explain: str | None = Field("", max_length=800)
    answer: str = Field(..., max_length=2000)
