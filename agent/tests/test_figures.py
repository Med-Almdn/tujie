"""Plots, figures and traces on a lesson board: what the model draws is checked first."""

from __future__ import annotations

import math

import pytest

from tujie_agent.pipeline.expr import parse, sample
from tujie_agent.pipeline.figures import clean_figure, clean_plot, clean_trace


@pytest.mark.parametrize(
    ("text", "x", "y"),
    [
        ("x^2", 3, 9),
        ("-x^2", 3, -9),
        ("2x^2 + 1", 2, 9),
        ("3(x+1)", 1, 6),
        ("0.5*x**2 - 1", 2, 1),
        ("sin(pi/2) * x", 4, 4),
        ("e^x", 0, 1),
        ("sqrt(x) + ln(e)", 4, 3),
        ("|x - 5|", 2, 3),
        ("2^-x", 1, 0.5),
        ("x sin(x)", 0, 0),
    ],
)
def test_functions_of_x_are_read_as_written(text: str, x: float, y: float) -> None:
    assert math.isclose(parse(text)(x), y, abs_tol=1e-9)


@pytest.mark.parametrize("text", ["", "x +", "import os", "__class__", "x)(", "foo(x)", "x" * 81])
def test_anything_else_is_refused(text: str) -> None:
    with pytest.raises(ValueError):
        parse(text)


def test_undefined_points_are_gaps_not_errors() -> None:
    assert sample(parse("ln(x)"), -1) is None
    assert sample(parse("1/x"), 0) is None


def test_a_plot_keeps_curves_it_can_draw_and_points_its_lines_name() -> None:
    sketch = clean_plot(
        {
            "kind": "plot",
            "curves": [
                {"expr": "y = x^2", "label": "f(x)"},
                {"expr": "import os"},
                {"expr": "ln(x)"},  # undefined on most of [-3, 3]... but defined on half
            ],
            "x_range": [-3, 3],
            "points": [{"name": "P", "x": 1, "y": 1}, {"name": "Q", "x": 2, "y": "4"}],
            "segments": [{"from": "P", "to": "Q", "style": "dashed"}, {"from": "P", "to": "Z"}],
            "x_label": "x",
        }
    )
    assert sketch is not None
    assert [c.expr for c in sketch.curves] == ["x^2", "ln(x)"]
    assert [(p.name, p.y) for p in sketch.points] == [("P", 1), ("Q", 4)]
    assert [(s.from_, s.to, s.style) for s in sketch.segments] == [("P", "Q", "dashed")]
    assert sketch.x_range == [-3, 3]


def test_a_plot_with_nothing_drawable_is_no_plot() -> None:
    assert (
        clean_plot({"kind": "plot", "curves": [{"expr": "sqrt(x)"}], "x_range": [-9, -1]}) is None
    )


def test_a_figure_needs_named_points_and_something_through_them() -> None:
    triangle = clean_figure(
        {
            "kind": "figure",
            "points": [
                {"name": "A", "x": 0, "y": 0},
                {"name": "B", "x": 4, "y": 0},
                {"name": "C", "x": 4, "y": 3},
                {"name": "C", "x": 9, "y": 9},  # a second C is dropped
            ],
            "polygons": [{"points": ["A", "B", "C"], "color": "yellow"}],
            "segments": [{"from": "A", "to": "C", "label": "c = 5"}],
            "angles": [
                {"at": "B", "from": "A", "to": "C", "right": True},
                {"at": "X", "from": "A", "to": "B"},
            ],
            "circles": [{"center": "A", "radius": -1}],
        }
    )
    assert triangle is not None
    assert len(triangle.points) == 3 and len(triangle.angles) == 1 and triangle.angles[0].right
    assert triangle.circles == []
    assert clean_figure({"kind": "figure", "points": [{"name": "A", "x": 0, "y": 0}]}) is None


def test_a_trace_is_code_beside_a_table_of_steps() -> None:
    sketch = clean_trace(
        {
            "kind": "trace",
            "code": "total = 0\nfor i in range(3):\n    total += i",
            "rows": [["step", "i", "total"], ["1", "0", "0"], ["2", "1"], ["3", "2", "3"]],
        }
    )
    assert sketch is not None
    assert sketch.rows[2] == ["2", "1", ""]  # short rows are padded to the header
    assert clean_trace({"kind": "trace", "code": "x = 1", "rows": [["x"]]}) is None


def test_segments_and_angles_reach_the_app_as_from_not_from_() -> None:
    figure = clean_figure(
        {
            "kind": "figure",
            "points": [
                {"name": "A", "x": 0, "y": 0},
                {"name": "B", "x": 1, "y": 0},
                {"name": "C", "x": 0, "y": 1},
            ],
            "segments": [{"from": "A", "to": "B", "label": "side"}],
            "angles": [{"at": "A", "from": "B", "to": "C", "right": True}],
        }
    )
    assert figure is not None
    sent = figure.model_dump_json(by_alias=True)  # as the WebSocket sends every event
    assert '"from":"A"' in sent and '"from":"B"' in sent and "from_" not in sent


def test_a_reply_missing_one_closing_brace_is_mended() -> None:
    from tujie_agent.pipeline.spec_json import extract_object
    from tujie_agent.pipeline.steps.lesson import block_from

    broken = (
        '{"blocks": [{"id": "e1", "kind": "note", "lines": ["light spreads"], '
        '"sketch": {"kind": "figure", "points": [{"name": "A", "x": 0, "y": 0}, '
        '{"name": "B", "x": 4, "y": 0}], '
        '"segments": [{"from": "A", "to": "B", "label": "ground"}], '
        '"say": ["The same beam covers more ground."]}, '
        '{"id": "e2", "kind": "note", "lines": ["so less heat"], "say": ["Less heat."]}]}'
    )
    data = extract_object(broken)
    assert len(data["blocks"]) == 2
    first = block_from(data["blocks"][0], 1, 1)
    assert first is not None and first[1] == ["The same beam covers more ground."]
    assert first[0].sketch is not None and first[0].sketch.kind == "figure"


def test_a_figure_with_only_point_letters_is_refused() -> None:
    from tujie_agent.pipeline.figures import clean_figure

    pts = [
        {"name": "A", "x": 0, "y": 0},
        {"name": "B", "x": 4, "y": 0},
        {"name": "C", "x": 2, "y": 3},
    ]
    bare = {"points": pts, "polygons": [{"points": ["A", "B", "C"]}]}
    assert clean_figure(bare) is None
    worded = {**bare, "segments": [{"from": "A", "to": "B", "label": "base = 4"}]}
    assert clean_figure(worded) is not None


def test_flat_polygons_and_zero_length_segments_are_dropped() -> None:
    from tujie_agent.pipeline.figures import clean_figure

    pts = [
        {"name": "A", "x": 0, "y": 0},
        {"name": "B", "x": 2, "y": 0},
        {"name": "C", "x": 4, "y": 0},
        {"name": "D", "x": 0, "y": 0},
    ]
    sketch = clean_figure(
        {
            "points": pts,
            "polygons": [{"points": ["A", "B", "C"]}],
            "segments": [
                {"from": "A", "to": "D", "label": "nothing"},
                {"from": "A", "to": "C", "label": "ground"},
            ],
        }
    )
    assert sketch is not None
    assert sketch.polygons == [] and [s.to for s in sketch.segments] == ["C"]
