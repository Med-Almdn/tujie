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
