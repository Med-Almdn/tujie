"""Content readers: one per region kind. Phase 0 has text; formula, table and code come later.

Adding a reader: write readers/<kind>.py with a class that satisfies ContentReader, then add it
to `build_reader_registry` below.
"""

from __future__ import annotations

from tujie_agent.contracts import RegionKind
from tujie_agent.pipeline.plugins import ContentReader
from tujie_agent.readers.text import TextReader
from tujie_agent.registry import Registry


def build_reader_registry(source_chars: int) -> Registry[RegionKind, ContentReader]:
    registry: Registry[RegionKind, ContentReader] = Registry("readers")
    registry.register("text", TextReader(source_chars))
    return registry


__all__ = ["build_reader_registry"]
