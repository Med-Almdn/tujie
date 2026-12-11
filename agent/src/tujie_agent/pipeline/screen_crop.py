"""A `screen_crop` sketch: a piece of the user's own selection, arrows to the words it explains.

The model names what to point at by quoting the words as they are on screen; it never sees the
image. Here each quote is found in the OCR'd text, its words' screen boxes give where it is, and
the piece of the selection around them is cut out of the selection image (the layout port's crop),
so the board shows the learner's own screen with labels on it. A quote not on screen is dropped;
a crop with nothing left to point at is no sketch.
"""

from __future__ import annotations

import base64
from collections.abc import Callable
from typing import Any

from tujie_agent.anchors.normalize import normalize
from tujie_agent.contracts import BoardSketch
from tujie_agent.pipeline.line_boxes import PlacedLine, locate_lines, spans_for
from tujie_agent.ports.ocr import BoxT, OcrLine

MAX_POINTERS = 4
PAD_X, PAD_Y = 48, 32  # room around the words for the arrows to land
MIN_W, MIN_H = 260, 110
MAX_LABEL = 40

Crop = Callable[[bytes, BoxT], bytes]


def _union(boxes: list[BoxT]) -> BoxT:
    return (
        min(b[0] for b in boxes),
        min(b[1] for b in boxes),
        max(b[2] for b in boxes),
        max(b[3] for b in boxes),
    )


def _grow(lo: int, hi: int, least: int, floor: int, ceil: int) -> tuple[int, int]:
    """[lo, hi) widened to at least `least` around its middle, kept inside [floor, ceil)."""
    if hi - lo < least:
        mid = (lo + hi) // 2
        lo, hi = mid - least // 2, mid + least - least // 2
    if lo < floor:
        lo, hi = floor, hi + (floor - lo)
    if hi > ceil:
        lo, hi = lo - (hi - ceil), ceil
    return max(lo, floor), min(hi, ceil)


class ScreenCropper:
    """Turns the model's screen_crop (quotes + labels) into a cut-out image with boxes.

    `rect` is the selection's screen rectangle; `lines` are its OCR lines in screen pixels;
    `image` is the selection PNG (pixels from the rectangle's corner)."""

    def __init__(
        self, image: bytes, rect: BoxT, lines: list[OcrLine], text: str, crop: Crop
    ) -> None:
        self._image = image
        self._rect = rect
        self._text = normalize(text)
        self._placed: list[PlacedLine] = locate_lines(lines, self._text)
        self._crop = crop
        self._made: dict[tuple[tuple[str, str], ...], BoardSketch | None] = {}

    def _find(self, quote: str) -> BoxT | None:
        needle = normalize(quote)
        start = self._text.find(needle) if needle else -1
        if start < 0:
            return None
        boxes, _ = spans_for((start, start + len(needle)), self._placed)
        return _union(boxes) if boxes else None

    def sketch(self, raw: dict[str, Any]) -> BoardSketch | None:
        asked: list[tuple[str, str]] = []
        for p in raw.get("pointers") or []:
            if isinstance(p, dict) and isinstance(p.get("quote"), str):
                label = str(p.get("label") or "").strip()[:MAX_LABEL]
                asked.append((p["quote"].strip(), label))
        key = tuple(asked[:MAX_POINTERS])
        if key not in self._made:  # a streamed board is rebuilt often: cut each crop once
            self._made[key] = self._build(list(key))
        return self._made[key]

    def _build(self, asked: list[tuple[str, str]]) -> BoardSketch | None:
        found = [(quote, label, box) for quote, label in asked if (box := self._find(quote))]
        if not found:
            return None
        x1, y1, x2, y2 = _union([box for _, _, box in found])
        left, top, right, bottom = self._rect
        x1, x2 = _grow(x1 - PAD_X, x2 + PAD_X, MIN_W, left, right)
        y1, y2 = _grow(y1 - PAD_Y, y2 + PAD_Y, MIN_H, top, bottom)
        if x2 - x1 < 8 or y2 - y1 < 8:
            return None
        try:
            png = self._crop(self._image, (x1 - left, y1 - top, x2 - left, y2 - top))
        except ValueError:
            return None
        pointers = [
            {
                "quote": quote,
                "label": label,
                "box": [b[0] - x1, b[1] - y1, b[2] - x1, b[3] - y1],
            }
            for quote, label, b in found
        ]
        return BoardSketch.model_validate(
            {
                "kind": "screen_crop",
                "image": "data:image/png;base64," + base64.b64encode(png).decode("ascii"),
                "image_size": [x2 - x1, y2 - y1],
                "pointers": pointers,
            }
        )
