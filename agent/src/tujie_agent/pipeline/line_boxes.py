"""Screen boxes for a grounded anchor: the OCR lines its text range covers (ARCHITECTURE.md 4.3).

The quote checker gives a range in the normalised Source text. Each OCR line is located in that
same text, in reading order, so the lines a range overlaps are known; a line the range only
partly covers gets a box cut down to that part (assuming even character widths).
"""

from __future__ import annotations

from tujie_agent.anchors.normalize import normalize
from tujie_agent.contracts import GroundingResult, Spec
from tujie_agent.ports.ocr import BoxT, OcrLine


def locate_lines(lines: list[OcrLine], text: str) -> list[tuple[int, int, OcrLine]]:
    """(start, end, line) for each OCR line found in the normalised `text`, in order."""
    placed: list[tuple[int, int, OcrLine]] = []
    cursor = 0
    for line in lines:
        needle = normalize(line.text)
        if not needle:
            continue
        start = text.find(needle, cursor)
        if start < 0:
            start = text.find(needle)  # out of reading order: search the whole text
        if start < 0:
            continue
        placed.append((start, start + len(needle), line))
        cursor = start + len(needle)
    return placed


def boxes_for(char_range: tuple[int, int], placed: list[tuple[int, int, OcrLine]]) -> list[BoxT]:
    first, last = char_range
    boxes: list[BoxT] = []
    for start, end, line in placed:
        lo, hi = max(first, start), min(last, end)
        if lo >= hi:
            continue
        x1, y1, x2, y2 = line.box
        width = x2 - x1
        span = end - start
        left = x1 + round(width * (lo - start) / span)
        right = x1 + round(width * (hi - start) / span)
        boxes.append((left, y1, max(right, left + 1), y2))
    return boxes


def add_line_boxes(
    grounding: list[GroundingResult], spec: Spec, text: str, lines: list[OcrLine]
) -> list[GroundingResult]:
    """Fills `boxes` of grounded results that have none (quote and lines anchors) from the OCR
    lines. Clipboard text has no lines, so it is returned unchanged."""
    if not lines:
        return grounding
    normalized = normalize(text)
    placed = locate_lines(lines, normalized)
    quotes = {e.id: getattr(e.anchor, "quote", None) for e in spec.elements}
    out: list[GroundingResult] = []
    for result in grounding:
        if not result.ok or result.boxes:
            out.append(result)
            continue
        span: tuple[int, int] | None = None
        if result.char_range:
            span = (result.char_range[0], result.char_range[1])
        elif quote := quotes.get(result.element_id):
            needle = normalize(quote)
            start = normalized.find(needle) if needle else -1
            span = (start, start + len(needle)) if start >= 0 else None
        boxes = [list(box) for box in boxes_for(span, placed)] if span else []
        if boxes:  # validated, so each box becomes the contract's Box type
            result = GroundingResult.model_validate({**result.model_dump(), "boxes": boxes})
        out.append(result)
    return out
