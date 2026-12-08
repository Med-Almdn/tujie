from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Protocol

from tujie_agent.contracts import GlossaryEntry, Spec


class CacheRepo(Protocol):
    def get(self, key: str) -> Spec | None: ...

    def put(self, key: str, spec: Spec) -> None: ...


class GlossaryRepo(Protocol):
    def add(self, document_id: str, entries: list[GlossaryEntry]) -> None: ...

    def list(self, document_id: str) -> list[GlossaryEntry]: ...

    def clear(self, document_id: str | None = None) -> None: ...


class AudioRepo(Protocol):
    """Narration clips waiting to be played. The API serves a clip at `/audio/{audio_id}`, which
    is the relative URL an `audio` event carries."""

    def put(self, audio: bytes, mime_type: str) -> str:
        """Stores a clip and returns its id."""
        ...

    def get(self, audio_id: str) -> tuple[bytes, str] | None:
        """Returns (bytes, mime type) of a finished clip, or None if the id is unknown, expired,
        or the clip is still being made (see `live`)."""
        ...

    def open_stream(self, header: bytes, mime_type: str) -> str:
        """Starts a clip that is still being made, so it can be played as it arrives; returns its
        id. `header` is sent first (a WAV header with a placeholder length)."""
        ...

    def append(self, audio_id: str, data: bytes) -> None:
        """Adds the next bytes of a clip opened with `open_stream`."""
        ...

    def finish(self, audio_id: str, whole: bytes | None) -> None:
        """Ends a streamed clip. `whole`, the finished clip with an exact header, is what later
        requests get (a replay); None if the clip failed part way (what was sent is kept)."""
        ...

    def live(self, audio_id: str) -> tuple[AsyncIterator[bytes], str] | None:
        """For a clip still being made: its bytes so far, then the rest as they come; None when
        the clip is finished or unknown."""
        ...
