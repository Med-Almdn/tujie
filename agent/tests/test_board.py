"""The dark board's blocks: model replies are trimmed and checked before they are drawn."""

from __future__ import annotations

from tujie_agent.pipeline.board import clean_block, clean_sketch


def test_a_block_keeps_short_lines_and_marks_that_quote_them() -> None:
    block = clean_block(
        {
            "heading": "How do wings make lift?",
            "lines": ["faster air → lower pressure", "", "net upward force", "one", "too many"],
            "marks": [
                {"text": "lower pressure", "color": "yellow"},
                {"text": "not in any line", "color": "green"},
                {"text": "net upward force", "color": "purple"},
            ],
        },
        "lift",
    )
    assert block.heading == "How do wings make lift?"
    assert block.lines == ["faster air → lower pressure", "net upward force", "one"]
    assert [(m.text, m.color) for m in block.marks] == [
        ("lower pressure", "yellow"),
        ("net upward force", "yellow"),
    ]
    assert block.sketch is None


def test_without_a_board_the_note_is_written() -> None:
    block = clean_block(None, "温度越高，气压越大")
    assert block.lines == ["温度越高，气压越大"] and block.heading is None


def test_long_lines_are_cut_to_fit_the_board() -> None:
    block = clean_block({"lines": ["一" * 30, " ".join(["word"] * 20)]}, "")
    assert block.lines[0] == "一" * 17 + "…"
    assert block.lines[1] == " ".join(["word"] * 9) + "…"


def test_sketches_need_what_they_draw() -> None:
    cross = clean_sketch({"kind": "cross", "up": "Lift", "down": "Weight", "left": ""})
    assert cross is not None and (cross.up, cross.down, cross.left) == ("Lift", "Weight", None)
    assert clean_sketch({"kind": "cross", "up": "Lift"}) is None
    assert clean_sketch({"kind": "chain", "items": ["a"]}) is None
    chain = clean_sketch({"kind": "chain", "items": ["a", "b", "c", "d", "e", "f"]})
    assert chain is not None and chain.items == ["a", "b", "c", "d", "e"]
    assert clean_sketch({"kind": "split", "items": ["a", "b"]}) is None
    assert clean_sketch({"kind": "doodle"}) is None
    table = clean_sketch({"kind": "table", "rows": [["Factor", "Effect"], ["Speed"], []]})
    assert table is not None and table.rows == [["Factor", "Effect"], ["Speed", ""]]


def test_a_formula_keeps_its_labelled_symbols() -> None:
    sketch = clean_sketch(
        {
            "kind": "formula",
            "formula": r"E = m c^2",
            "parts": [{"symbol": "m", "meaning": "mass"}, {"symbol": "c", "meaning": ""}, "x"],
        }
    )
    assert sketch is not None
    assert sketch.formula == "E = m c^2"
    assert [(p.symbol, p.meaning) for p in sketch.parts or []] == [("m", "mass")]


def test_bars_need_numbers_and_timelines_need_dates() -> None:
    bars = clean_sketch({"kind": "bars", "items": ["A", "B", "C"], "values": ["12%", 30, "n/a"]})
    assert bars is not None
    assert bars.items == ["A", "B"]
    assert bars.values == [12.0, 30.0]
    assert clean_sketch({"kind": "bars", "items": ["A"], "values": [1]}) is None
    line = clean_sketch({"kind": "timeline", "items": ["start", "end"], "dates": ["1990", "2000"]})
    assert line is not None
    assert line.dates == ["1990", "2000"]
    assert clean_sketch({"kind": "timeline", "items": ["start", "end"], "dates": ["1990"]}) is None


def test_compare_needs_both_titles_and_code_keeps_real_focus_lines() -> None:
    assert clean_sketch({"kind": "compare", "left": "TCP", "rows": [["a", "b"]]}) is None
    both = clean_sketch(
        {"kind": "compare", "left": "TCP", "right": "UDP", "rows": [["ordered", "fast"]]}
    )
    assert both is not None
    assert both.rows == [["ordered", "fast"]]
    code = clean_sketch({"kind": "code", "code": "\n\tx = 1\ny = x + 1", "focus": [2, 9]})
    assert code is not None
    assert code.code == "    x = 1\ny = x + 1"
    assert code.focus == [2]
