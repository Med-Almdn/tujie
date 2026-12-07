"""A scripted speech recogniser for tests and offline development. Satisfies the AsrEngine port."""

from __future__ import annotations

from tujie_agent.contracts import Language


class FakeAsr:
    def __init__(self, text: str = "举个例子", language: Language = "zh") -> None:
        self._text = text
        self._language = language
        self.calls: list[tuple[bytes, str]] = []

    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        self.calls.append((audio, mime_type))
        return self._text, self._language
