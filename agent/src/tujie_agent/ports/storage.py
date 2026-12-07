from __future__ import annotations

from typing import Protocol

from tujie_agent.contracts import GlossaryEntry, Spec


class CacheRepo(Protocol):
    def get(self, key: str) -> Spec | None: ...

    def put(self, key: str, spec: Spec) -> None: ...


class GlossaryRepo(Protocol):
    def add(self, document_id: str, entries: list[GlossaryEntry]) -> None: ...

    def list(self, document_id: str) -> list[GlossaryEntry]: ...

    def clear(self, document_id: str | None = None) -> None: ...
