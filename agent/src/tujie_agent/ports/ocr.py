from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from tujie_agent.contracts import RegionKind

BoxT = tuple[int, int, int, int]


@dataclass(frozen=True)
class OcrLine:
    text: str
    box: BoxT


@dataclass(frozen=True)
class RawRegion:
    """A region found by layout detection, before a ContentReader reads it."""

    kind: RegionKind
    box: BoxT
    image_png: bytes | None = None


class OcrEngine(Protocol):
    def read_lines(self, image_png: bytes) -> list[OcrLine]: ...


class LayoutDetector(Protocol):
    def detect(self, image_png: bytes) -> list[RawRegion]: ...
