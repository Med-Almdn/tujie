"""Storage adapters: in memory (tests, offline demos) and SQLite (sqlite.py), behind the same
ports."""

from __future__ import annotations

import asyncio
import uuid
from collections import OrderedDict
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from tujie_agent.contracts import GlossaryEntry, Spec


class InMemoryCache:
    def __init__(self) -> None:
        self._items: dict[str, Spec] = {}

    def get(self, key: str) -> Spec | None:
        return self._items.get(key)

    def put(self, key: str, spec: Spec) -> None:
        self._items[key] = spec


class InMemoryGlossary:
    def __init__(self) -> None:
        self._items: dict[str, dict[str, GlossaryEntry]] = {}

    def add(self, document_id: str, entries: list[GlossaryEntry]) -> None:
        bucket = self._items.setdefault(document_id, {})
        for entry in entries:
            bucket[entry.en.lower()] = entry

    def list(self, document_id: str) -> list[GlossaryEntry]:
        return list(self._items.get(document_id, {}).values())

    def clear(self, document_id: str | None = None) -> None:
        if document_id is None:
            self._items.clear()
        else:
            self._items.pop(document_id, None)


LIVE_WAIT_S = 30.0
"""A live clip that gets no new bytes for this long is given up on by its readers."""


@dataclass
class _Clip:
    mime_type: str
    whole: bytes | None = None
    """The finished clip (None while it is still being made)."""
    parts: list[bytes] = field(default_factory=list)
    """What was streamed, in order; readers that started early keep reading these."""
    done: bool = False
    changed: asyncio.Event = field(default_factory=asyncio.Event)


class InMemoryAudio:
    """Keeps the most recent `max_items` clips; older ones are dropped (they have been played).
    A clip can also be streamed while it is being made (`open_stream`, `append`, `finish`)."""

    def __init__(self, max_items: int = 256) -> None:
        self._items: OrderedDict[str, _Clip] = OrderedDict()
        self._max = max_items

    def _add(self, clip: _Clip) -> str:
        audio_id = uuid.uuid4().hex
        self._items[audio_id] = clip
        while len(self._items) > self._max:
            self._items.popitem(last=False)
        return audio_id

    def put(self, audio: bytes, mime_type: str) -> str:
        return self._add(_Clip(mime_type, whole=audio, done=True))

    def get(self, audio_id: str) -> tuple[bytes, str] | None:
        clip = self._items.get(audio_id)
        if clip is None or not clip.done:
            return None
        return (clip.whole if clip.whole is not None else b"".join(clip.parts)), clip.mime_type

    def open_stream(self, header: bytes, mime_type: str) -> str:
        return self._add(_Clip(mime_type, parts=[header]))

    def append(self, audio_id: str, data: bytes) -> None:
        clip = self._items.get(audio_id)
        if clip is None or clip.done or not data:
            return
        clip.parts.append(data)
        self._wake(clip)

    def finish(self, audio_id: str, whole: bytes | None) -> None:
        clip = self._items.get(audio_id)
        if clip is None or clip.done:
            return
        clip.whole = whole
        clip.done = True
        self._wake(clip)

    def live(self, audio_id: str) -> tuple[AsyncIterator[bytes], str] | None:
        clip = self._items.get(audio_id)
        if clip is None or clip.done:
            return None
        return _read(clip), clip.mime_type

    @staticmethod
    def _wake(clip: _Clip) -> None:
        changed, clip.changed = clip.changed, asyncio.Event()
        changed.set()


async def _read(clip: _Clip) -> AsyncIterator[bytes]:
    sent = 0
    while True:
        changed = clip.changed
        while sent < len(clip.parts):
            yield clip.parts[sent]
            sent += 1
        if clip.done:
            return
        try:
            await asyncio.wait_for(changed.wait(), LIVE_WAIT_S)
        except TimeoutError:
            return


from tujie_agent.adapters.storage.sqlite import (  # noqa: E402
    SqliteCache,
    SqliteDatabase,
    SqliteGlossary,
)

__all__ = [
    "InMemoryAudio",
    "InMemoryCache",
    "InMemoryGlossary",
    "SqliteCache",
    "SqliteDatabase",
    "SqliteGlossary",
]
