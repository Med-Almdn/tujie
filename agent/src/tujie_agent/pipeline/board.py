"""The dark board: one handwritten block per element, checked and trimmed here.

The narrator model writes the blocks (see prompts/script.v3.md); a model reply is never trusted
as is: lines and labels are cut to what fits on the board, highlighter marks must quote a line,
and a sketch is kept only when its kind has what it needs to be drawn. Pure functions.
"""

from __future__ import annotations

from typing import Any

from tujie_agent.contracts import BoardBlock, BoardMark, BoardSketch, SketchPart
from tujie_agent.pipeline.words import is_cjk

MAX_LINES = 3
LINE_MAX_WORDS = 9
LINE_MAX_CJK = 18
HEADING_MAX_WORDS = 8
HEADING_MAX_CJK = 16
LABEL_MAX_WORDS = 4
LABEL_MAX_CJK = 8
MAX_MARKS = 2
COLORS = {"yellow", "green", "orange", "blue", "pink"}
ITEM_LIMITS = {"chain": (2, 5), "cycle": (3, 6), "split": (2, 5)}
MAX_ROWS = 5
MAX_COLUMNS = 3
MAX_BARS = 6
MAX_EVENTS = 6
MAX_PARTS = 4
MAX_CODE_LINES = 8
CODE_LINE_MAX = 60
FORMULA_MAX = 160
MEANING_MAX_WORDS = 6
MEANING_MAX_CJK = 12


def fit(text: object, max_words: int, max_cjk: int) -> str:
    """`text` on one line, cut to `max_words` words (or `max_cjk` Chinese characters)."""
    line = " ".join(str(text or "").split()).strip()
    if is_cjk(line):
        return line if len(line) <= max_cjk else line[: max_cjk - 1] + "…"
    words = line.split(" ")
    return line if len(words) <= max_words else " ".join(words[:max_words]) + "…"


def label(text: object) -> str:
    return fit(text, LABEL_MAX_WORDS, LABEL_MAX_CJK)


def clean_sketch(raw: object) -> BoardSketch | None:
    if not isinstance(raw, dict):
        return None
    kind = raw.get("kind")
    if kind == "cross":
        sides = {side: label(raw.get(side)) for side in ("up", "down", "left", "right")}
        if sum(1 for value in sides.values() if value) < 2:
            return None
        return BoardSketch(
            kind="cross",
            center=label(raw.get("center")) or None,
            **{side: value or None for side, value in sides.items()},
        )
    if kind in ITEM_LIMITS:
        low, high = ITEM_LIMITS[kind]
        items = [label(item) for item in _list(raw.get("items"))]
        items = [item for item in items if item][:high]
        center = label(raw.get("center"))
        if len(items) < low or (kind == "split" and not center):
            return None
        return BoardSketch(kind=kind, items=items, center=center if kind == "split" else None)
    if kind == "table":
        rows = [
            [label(cell) for cell in _list(row)][:MAX_COLUMNS] for row in _list(raw.get("rows"))
        ]
        rows = [row for row in rows if any(row)][:MAX_ROWS]
        width = max((len(row) for row in rows), default=0)
        if len(rows) < 2 or width < 2:
            return None
        return BoardSketch(kind="table", rows=[row + [""] * (width - len(row)) for row in rows])
    if kind == "formula":
        return _formula(raw)
    if kind == "bars":
        return _bars(raw)
    if kind == "timeline":
        return _timeline(raw)
    if kind == "compare":
        return _compare(raw)
    if kind == "code":
        return _code(raw)
    return None


def _formula(raw: dict[str, Any]) -> BoardSketch | None:
    formula = " ".join(str(raw.get("formula") or "").split())
    if not formula or len(formula) > FORMULA_MAX:
        return None
    parts = []
    for part in _list(raw.get("parts")):
        if not isinstance(part, dict):
            continue
        symbol = " ".join(str(part.get("symbol") or "").split())
        meaning = fit(part.get("meaning"), MEANING_MAX_WORDS, MEANING_MAX_CJK)
        if symbol and meaning and len(symbol) <= 40:
            parts.append(SketchPart(symbol=symbol, meaning=meaning))
    return BoardSketch(kind="formula", formula=formula, parts=parts[:MAX_PARTS])


def _bars(raw: dict[str, Any]) -> BoardSketch | None:
    pairs = []
    for item, value in zip(_list(raw.get("items")), _list(raw.get("values")), strict=False):
        name = label(item)
        number = _number(value)
        if name and number is not None:
            pairs.append((name, number))
    pairs = pairs[:MAX_BARS]
    if len(pairs) < 2 or all(v == 0 for _, v in pairs):
        return None
    unit = fit(raw.get("unit"), 2, 4)
    return BoardSketch(
        kind="bars", items=[n for n, _ in pairs], values=[v for _, v in pairs], unit=unit or None
    )


def _timeline(raw: dict[str, Any]) -> BoardSketch | None:
    events = []
    for item, date in zip(_list(raw.get("items")), _list(raw.get("dates")), strict=False):
        name, when = label(item), fit(date, 3, 8)
        if name and when:
            events.append((name, when))
    events = events[:MAX_EVENTS]
    if len(events) < 2:
        return None
    return BoardSketch(kind="timeline", items=[e for e, _ in events], dates=[d for _, d in events])


def _compare(raw: dict[str, Any]) -> BoardSketch | None:
    left, right = label(raw.get("left")), label(raw.get("right"))
    rows = []
    for row in _list(raw.get("rows")):
        cells = [fit(cell, LABEL_MAX_WORDS + 2, LABEL_MAX_CJK + 4) for cell in _list(row)]
        if len(cells) >= 2 and (cells[0] or cells[1]):
            rows.append(cells[:2])
    rows = rows[:MAX_ROWS]
    if not left or not right or not rows:
        return None
    return BoardSketch(kind="compare", left=left, right=right, rows=rows)


def _code(raw: dict[str, Any]) -> BoardSketch | None:
    lines = str(raw.get("code") or "").expandtabs(4).splitlines()
    while lines and not lines[0].strip():
        lines.pop(0)
    lines = [
        line if len(line) <= CODE_LINE_MAX else line[: CODE_LINE_MAX - 1] + "…"
        for line in lines[:MAX_CODE_LINES]
    ]
    if not any(line.strip() for line in lines):
        return None
    focus = sorted(
        {n for n in (_number(f) for f in _list(raw.get("focus"))) if n is not None}
        & set(range(1, len(lines) + 1))
    )
    language = fit(raw.get("language"), 1, 12)
    return BoardSketch(
        kind="code",
        code="\n".join(lines).rstrip(),
        language=language or None,
        focus=[int(n) for n in focus],
    )


def _number(value: object) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value) if value == value else None  # not NaN
    try:
        return float(str(value).replace(",", "").replace("%", "").strip())
    except ValueError:
        return None


def clean_block(raw: object, fallback: str) -> BoardBlock:
    """The block as it will be drawn; `fallback` (the element's note) is its line when the model
    wrote none."""
    data: dict[str, Any] = raw if isinstance(raw, dict) else {}
    lines = [fit(line, LINE_MAX_WORDS, LINE_MAX_CJK) for line in _list(data.get("lines"))]
    lines = [line for line in lines if line][:MAX_LINES]
    if not lines and fallback:
        lines = [fit(fallback, LINE_MAX_WORDS, LINE_MAX_CJK)]
    marks: list[BoardMark] = []
    for mark in _list(data.get("marks")):
        if not isinstance(mark, dict):
            continue
        text = str(mark.get("text", "")).strip()
        color = str(mark.get("color", "yellow"))
        if text and any(text in line for line in lines) and len(marks) < MAX_MARKS:
            marks.append(BoardMark(text=text, color=color if color in COLORS else "yellow"))
    heading = fit(data.get("heading"), HEADING_MAX_WORDS, HEADING_MAX_CJK)
    return BoardBlock(
        heading=heading or None,
        lines=lines,
        marks=marks,
        sketch=clean_sketch(data.get("sketch")),
    )


def _list(value: object) -> list[Any]:
    return value if isinstance(value, list) else []
