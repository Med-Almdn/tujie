from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from tujie_agent.contracts import Language


@dataclass(frozen=True)
class SpeechClip:
    audio: bytes
    mime_type: str
    duration_ms: int


class TtsEngine(Protocol):
    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        """Speaks one narration segment."""
        ...


class AsrEngine(Protocol):
    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        """Returns the recognised text and its language.

        `mime_type` is what the recorder produced (the app sends e.g. "audio/webm").
        """
        ...
