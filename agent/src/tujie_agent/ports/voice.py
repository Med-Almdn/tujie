from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from tujie_agent.contracts import Language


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
    """Word timings, when the engine reports them (Windows voices do; CosyVoice here does not)."""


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
