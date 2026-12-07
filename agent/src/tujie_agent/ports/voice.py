from __future__ import annotations

from typing import Protocol

from tujie_agent.contracts import Language


class TtsEngine(Protocol):
    async def synthesize(self, text: str, language: Language) -> bytes:
        """Returns audio bytes (mp3 or wav) for one narration segment."""
        ...


class AsrEngine(Protocol):
    async def transcribe(self, audio: bytes) -> tuple[str, Language]:
        """Returns the recognised text and its language."""
        ...
