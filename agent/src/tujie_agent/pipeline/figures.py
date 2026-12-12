"""Plots, figures and code traces on a lesson board, checked before they are drawn.

A model's drawing is never trusted as is: a curve must parse and have points to draw in its
range, a segment or angle must name points that exist, numbers must be finite, and sizes are
capped to what reads on a board. What does not hold is dropped; a sketch left with nothing to
draw is no sketch (the block keeps its lines). Pure functions.
"""

from __future__ import annotations

import math
import re
from typing import Any

from tujie_agent.contracts import BoardSketch
from tujie_agent.pipeline.board import label
from tujie_agent.pipeline.expr import parse, sample

MAX_CURVES = 3
MAX_POINTS = 8
MAX_SEGMENTS = 8
MAX_POLYGONS = 3
MAX_CIRCLES = 3
MAX_ANGLES = 4
MAX_NODES = 10
MAX_EDGES = 12
GRID_COLS = 5
GRID_ROWS = 4
EDGE_STYLES = {"arrow", "line", "dashed"}
MAX_TRACE_ROWS = 7  # the header and 6 steps
MAX_TRACE_COLUMNS = 4
MAX_CODE_LINES = 8
CODE_LINE_MAX = 60
CELL_MAX = 14
SAMPLES = 60
COLORS = {"yellow", "green", "orange", "blue", "pink"}
STYLES = {"line", "arrow", "dashed"}
Y_EQUALS = re.compile(r"^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*", re.IGNORECASE)


def _num(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def _range(value: object) -> list[float] | None:
    if not isinstance(value, list) or len(value) != 2:
        return None
    low, high = _num(value[0]), _num(value[1])
    if low is None or high is None or not low < high:
        return None
    return [low, high]


def _name(value: object) -> str:
    return " ".join(str(value or "").split())[:12]


def _dicts(value: object, limit: int) -> list[dict[str, Any]]:
    return [v for v in value if isinstance(v, dict)][:limit] if isinstance(value, list) else []


def _points(raw: dict[str, Any]) -> list[dict[str, Any]]:
    points: list[dict[str, Any]] = []
    seen: set[str] = set()
    for p in _dicts(raw.get("points"), MAX_POINTS):
        name, x, y = _name(p.get("name")), _num(p.get("x")), _num(p.get("y"))
        if not name or name in seen or x is None or y is None:
            continue
        seen.add(name)
        point: dict[str, Any] = {"name": name, "x": x, "y": y}
        if "label" in p:
            point["label"] = label(p.get("label"))
        points.append(point)
    return points


def _segments(raw: dict[str, Any], names: set[str]) -> list[dict[str, Any]]:
    segments: list[dict[str, Any]] = []
    for s in _dicts(raw.get("segments"), MAX_SEGMENTS):
        start, end = _name(s.get("from")), _name(s.get("to"))
        if start not in names or end not in names or start == end:
            continue
        style = s.get("style") if s.get("style") in STYLES else "line"
        segment: dict[str, Any] = {"from": start, "to": end, "style": style}
        if s.get("label"):
            segment["label"] = label(s.get("label"))
        segments.append(segment)
    return segments


def clean_plot(raw: dict[str, Any]) -> BoardSketch | None:
    x_range = _range(raw.get("x_range")) or [-5.0, 5.0]
    curves: list[dict[str, Any]] = []
    for c in _dicts(raw.get("curves"), MAX_CURVES):
        expr = Y_EQUALS.sub("", str(c.get("expr") or "")).strip()
        try:
            fn = parse(expr)
        except ValueError:
            continue
        step = (x_range[1] - x_range[0]) / SAMPLES
        defined = [sample(fn, x_range[0] + i * step) for i in range(SAMPLES + 1)]
        if sum(1 for y in defined if y is not None) < SAMPLES // 3:
            continue  # mostly undefined in its range: nothing to see
        curve: dict[str, Any] = {"expr": expr}
        if c.get("label"):
            curve["label"] = label(c.get("label"))
        curves.append(curve)
    points = _points(raw)
    segments = _segments(raw, {p["name"] for p in points})
    if not curves and not points:
        return None
    data: dict[str, Any] = {
        "kind": "plot",
        "curves": curves,
        "x_range": x_range,
        "points": points,
        "segments": segments,
    }
    if (y_range := _range(raw.get("y_range"))) is not None:
        data["y_range"] = y_range
    for axis in ("x_label", "y_label"):
        if raw.get(axis):
            data[axis] = label(raw.get(axis))
    return BoardSketch.model_validate(data)


def _flat(corners: list[tuple[float, float]]) -> bool:
    """True when the polygon has (almost) no area: its corners lie on one line."""
    area = 0.0
    for (x1, y1), (x2, y2) in zip(corners, corners[1:] + corners[:1], strict=True):
        area += x1 * y2 - x2 * y1
    xs, ys = [c[0] for c in corners], [c[1] for c in corners]
    span = max(max(xs) - min(xs), max(ys) - min(ys), 1e-9)
    return abs(area) / 2 < 0.02 * span * span


def clean_figure(raw: dict[str, Any]) -> BoardSketch | None:
    points = _points(raw)
    names = {p["name"] for p in points}
    where = {p["name"]: (p["x"], p["y"]) for p in points}
    segments = [s for s in _segments(raw, names) if where[s["from"]] != where[s["to"]]]
    polygons: list[dict[str, Any]] = []
    for poly in _dicts(raw.get("polygons"), MAX_POLYGONS):
        corners = [_name(n) for n in poly.get("points") or [] if isinstance(n, str)]
        if len(corners) < 3 or any(c not in names for c in corners):
            continue
        if _flat([where[c] for c in corners]):
            continue  # corners on one line: no shape to shade
        polygon: dict[str, Any] = {"points": corners}
        if poly.get("color") in COLORS:
            polygon["color"] = poly["color"]
        polygons.append(polygon)
    circles: list[dict[str, Any]] = []
    for c in _dicts(raw.get("circles"), MAX_CIRCLES):
        center, radius = _name(c.get("center")), _num(c.get("radius"))
        if center not in names or radius is None or radius <= 0:
            continue
        circle: dict[str, Any] = {"center": center, "radius": radius}
        if c.get("label"):
            circle["label"] = label(c.get("label"))
        circles.append(circle)
    angles: list[dict[str, Any]] = []
    for a in _dicts(raw.get("angles"), MAX_ANGLES):
        at, start, end = _name(a.get("at")), _name(a.get("from")), _name(a.get("to"))
        if not {at, start, end} <= names or len({at, start, end}) < 3:
            continue
        angle: dict[str, Any] = {
            "at": at,
            "from": start,
            "to": end,
            "right": a.get("right") is True,
        }
        if a.get("label"):
            angle["label"] = label(a.get("label"))
        angles.append(angle)
    if len(points) < 2 or not (segments or polygons or circles):
        return None  # points alone are not a figure
    worded = [x.get("label") for x in (*segments, *circles, *angles)]
    worded += [p.get("label") for p in points if len(p.get("label") or "") > 1]
    if not any(worded):
        return None  # only point letters: nothing says what the shapes stand for
    return BoardSketch.model_validate(
        {
            "kind": "figure",
            "points": points,
            "segments": segments,
            "polygons": polygons,
            "circles": circles,
            "angles": angles,
        }
    )


def clean_trace(raw: dict[str, Any]) -> BoardSketch | None:
    code_lines = [
        str(line).rstrip()[:CODE_LINE_MAX]
        for line in str(raw.get("code") or "").splitlines()
        if str(line).strip()
    ][:MAX_CODE_LINES]
    rows_raw = raw.get("rows")
    rows = [
        [" ".join(str(cell).split())[:CELL_MAX] for cell in row][:MAX_TRACE_COLUMNS]
        for row in (rows_raw if isinstance(rows_raw, list) else [])
        if isinstance(row, list) and row
    ][:MAX_TRACE_ROWS]
    if not code_lines or len(rows) < 2:
        return None
    width = len(rows[0])
    rows = [(row + [""] * width)[:width] for row in rows]
    data: dict[str, Any] = {"kind": "trace", "code": "\n".join(code_lines), "rows": rows}
    if raw.get("language"):
        data["language"] = str(raw.get("language"))[:20]
    return BoardSketch.model_validate(data)


MAX_PAIRS = 4
ANALOGY_TEXT = 40


def _short(value: object) -> str:
    return " ".join(str(value or "").split())[:ANALOGY_TEXT]


def clean_analogy(raw: dict[str, Any]) -> BoardSketch | None:
    """The idea beside the familiar thing, part matched to part: at least two parts, or the
    comparison has nothing to show."""
    idea, like = _short(raw.get("idea")), _short(raw.get("like"))
    pairs = [
        {"idea": _short(p.get("idea")), "like": _short(p.get("like"))}
        for p in _dicts(raw.get("pairs"), MAX_PAIRS)
    ]
    pairs = [p for p in pairs if p["idea"] and p["like"]]
    if not idea or not like or len(pairs) < 2:
        return None
    return BoardSketch.model_validate(
        {"kind": "analogy", "idea": idea, "like": like, "pairs": pairs}
    )


def _cell(value: object, size: int) -> int | None:
    number = _num(value)
    if number is None or number != int(number) or not 0 <= number < size:
        return None
    return int(number)


def clean_graph(raw: dict[str, Any]) -> BoardSketch | None:
    """Boxes or circles joined by arrows. Every edge must join two nodes that exist; a graph
    needs two nodes and an edge. Grid places are kept only when every node has its own place
    on the grid, else none is kept and the board lays the nodes out from the edges."""
    nodes: list[dict[str, Any]] = []
    for n in _dicts(raw.get("nodes"), MAX_NODES):
        node_id, text = _name(n.get("id")), label(n.get("label") or n.get("id"))
        if not node_id or not text or any(node["id"] == node_id for node in nodes):
            continue
        node: dict[str, Any] = {"id": node_id, "label": text}
        col, row = _cell(n.get("col"), GRID_COLS), _cell(n.get("row"), GRID_ROWS)
        if col is not None and row is not None:
            node["col"], node["row"] = col, row
        if n.get("shape") == "circle":
            node["shape"] = "circle"
        if n.get("color") in COLORS:
            node["color"] = n["color"]
        nodes.append(node)
    places = [(n.get("col"), n.get("row")) for n in nodes]
    if None in (p[0] for p in places) or len(set(places)) < len(places):
        for node in nodes:
            node.pop("col", None)
            node.pop("row", None)
    ids = {n["id"] for n in nodes}
    edges: list[dict[str, Any]] = []
    for e in _dicts(raw.get("edges"), MAX_EDGES):
        start, end = _name(e.get("from")), _name(e.get("to"))
        if start not in ids or end not in ids or start == end:
            continue
        if any(edge["from"] == start and edge["to"] == end for edge in edges):
            continue
        edge: dict[str, Any] = {"from": start, "to": end}
        edge["style"] = e.get("style") if e.get("style") in EDGE_STYLES else "arrow"
        if e.get("label"):
            edge["label"] = label(e.get("label"))
        if e.get("color") in COLORS:
            edge["color"] = e["color"]
        edges.append(edge)
    if len(nodes) < 2 or not edges:
        return None
    return BoardSketch.model_validate({"kind": "graph", "nodes": nodes, "edges": edges})


CLEANERS = {
    "plot": clean_plot,
    "figure": clean_figure,
    "trace": clean_trace,
    "analogy": clean_analogy,
    "graph": clean_graph,
}
