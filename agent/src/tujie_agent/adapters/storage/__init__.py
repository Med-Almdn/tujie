"""Storage adapters. Phase 0 keeps everything in memory.

Phase 6 adds SQLite behind the same ports."""

from __future__ import annotations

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
