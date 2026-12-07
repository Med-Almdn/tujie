from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from tujie_agent.contracts import RegionKind

BoxT = tuple[int, int, int, int]


@dataclass(frozen=True)
class OcrLine:
    """One line of recognised text. `box` is in the pixels of the image that was read."""

    text: str
    box: BoxT


@dataclass(frozen=True)
class RawRegion:
    """A region before a ContentReader reads it: found by layout detection on the crop, or split
    from clipboard text. Boxes are in screen pixels.

    - `text`: exact text (clipboard); readers prefer it to OCR.
    - `lines`: OCR lines inside the region, boxes in screen pixels.
    - `image_png`: the region's crop, kept in memory only (formula reading needs it).
    """

    kind: RegionKind
    box: BoxT
    text: str | None = None
    lines: list[OcrLine] = field(default_factory=list)
    image_png: bytes | None = None


@dataclass(frozen=True)
class LayoutBlock:
    """What a layout detector returns: a box (pixels of the analysed image) and its kind."""

    kind: RegionKind
    box: BoxT
    score: float = 1.0


class OcrEngine(Protocol):
    def read_lines(self, image_png: bytes) -> list[OcrLine]:
        """All text lines of the image, in reading order, boxes in image pixels."""
        ...


class LayoutDetector(Protocol):
    def detect(self, image_png: bytes) -> list[LayoutBlock]:
        """Blocks of the image tagged text / formula / table / code / figure."""
        ...

    def crop(self, image_png: bytes, box: BoxT) -> bytes:
        """The PNG of one block (image pixels), for the vision model. Stays in memory."""
        ...
