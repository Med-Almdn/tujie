from __future__ import annotations

import contextvars
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from tujie_agent.contracts import Language

URGENT: contextvars.ContextVar[bool] = contextvars.ContextVar("tujie_voice_urgent", default=False)
"""Set while the clip being asked for is heard first (the opening line): an engine that makes one
clip at a time (Kokoro, on the CPU) makes it before the clips already waiting."""


@contextmanager
def urgent_voice() -> Iterator[None]:
    token = URGENT.set(True)
    try:
        yield
    finally:
        URGENT.reset(token)


@dataclass(frozen=True)
class SpokenWord:
    """One word of a clip: when it starts, and its characters [start, end) in the spoken text."""

    ms: int
    start: int
    end: int


@dataclass(frozen=True)
class SpeechClip:
    audio: bytes
    mime_type: str
    duration_ms: int
    words: tuple[SpokenWord, ...] = ()
    """Word timings: reported by the engine (Windows and Edge voices) or estimated (gateway)."""
    engine: str = ""
    """Which engine of the voice chain spoke it, for the trace."""


class TtsEngine(Protocol):
    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        """Speaks one narration segment."""
        ...


OnPcm = Callable[[bytes, int], Awaitable[None]]
"""Receives raw audio as it is made: 16-bit mono PCM and its sample rate."""


@runtime_checkable
class StreamingTts(Protocol):
    """A voice that can hand over its audio while it is still speaking."""

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        """Calls `on_pcm` with each piece of audio as it arrives, then returns the whole clip.
        A voice that falls back to one without streaming may return a clip without having
        called `on_pcm` at all."""
        ...


class AsrEngine(Protocol):
    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        """Returns the recognised text and its language.

        `mime_type` is what the recorder produced (the app sends e.g. "audio/webm").
        """
        ...
