"""The tutor profile: a planned lesson of boards, each written block by block and spoken."""

from __future__ import annotations

import json

from tests.conftest import _offline, offline_container, role_model
from tests.test_early_voice import _Voice
from tests.test_live_pipeline import _replies, _request, _run
from tujie_agent.config import AGENT_DIR, load_settings
from tujie_agent.container import Adapters
from tujie_agent.contracts import (
    AudioEvent,
    BoardOutline,
    DoneEvent,
    ErrorEvent,
    LessonBoardEvent,
    LessonPlanEvent,
)
from tujie_agent.pipeline.steps.lesson import blocks_from, outline_from, stand_in

PLAN = json.dumps(
    {
        "title": "Why speed matters so much",
        "goal": "You'll see why 2x speed means 4x energy.",
        "boards": [
            {"id": "b1", "title": "A feel for it", "purpose": "intuition", "plan": "Two cars."},
            {"id": "b2", "title": "Work it out", "purpose": "worked_example", "plan": "Numbers."},
        ],
    }
)


def _board(word: str) -> str:
    return json.dumps(
        {
            "blocks": [
                {
                    "id": "e1",
                    "kind": "note",
                    "heading": f"{word} one",
                    "lines": [f"{word}: 2x speed -> 4x energy"],
                    "marks": [
                        {"text": "4x energy", "color": "yellow"},
                        {"text": "absent", "color": "blue"},
                    ],
                    "sketch": {
                        "kind": "bars",
                        "items": ["10", "20"],
                        "values": [50, 200],
                        "extra": 1,
                    },
                    "say": ["Let's take this slowly.", f"{word} first."],
                },
                {
                    "id": "e2",
                    "kind": "steps",
                    "lines": ["v = 20", "v² = 400"],
                    "say": [f"{word} then."],
                },
                {"id": "e3", "kind": "weird", "lines": [], "say": ["no lines, dropped"]},
            ]
        }
    )


def test_the_plan_keeps_named_boards_numbers_them_and_mends_purposes() -> None:
    boards = outline_from(
        {
            "boards": [
                {"title": "A", "purpose": "nonsense"},
                {"title": ""},
                {"title": "B", "purpose": "summary"},
            ]
        }
    )
    assert [(b.id, b.title, b.purpose) for b in boards] == [
        ("b1", "A", "example"),
        ("b2", "B", "summary"),
    ]


def test_blocks_get_lesson_wide_ids_and_only_complete_ones_are_taken_while_writing() -> None:
    data = json.loads(_board("x"))
    final = blocks_from(data, 2, final=True)
    assert [b.id for b, _ in final] == ["e201", "e202"]  # the block without lines is dropped
    first, says = final[0]
    assert says == ["Let's take this slowly.", "x first."]
    assert [m.text for m in first.marks] == ["4x energy"]  # a mark not in the lines is dropped
    assert first.sketch is not None and first.sketch.kind == "bars"  # unknown keys are ignored
    assert final[1][0].kind == "steps"
    growing = blocks_from(data, 2, final=False)
    assert [b.id for b, _ in growing] == ["e201", "e202"]  # e3 follows e2, so e2 is complete
    data["blocks"] = data["blocks"][:1]
    assert blocks_from(data, 2, final=False) == []  # the only block may still be growing


def test_a_board_that_failed_stands_in_with_its_title_never_its_plan() -> None:
    board = stand_in(BoardOutline(id="b3", title="Recap", purpose="summary", plan="Sum up."), 3)
    assert board.blocks[0].id == "e301" and board.blocks[0].lines == ["Recap"]
    assert board.beats[0].say == "Recap"


async def test_without_a_first_board_in_the_plan_each_board_gets_its_own_call() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    replies = _replies(settings, planner=[PLAN], filler=[_board("A"), _board("B")])
    container, clients = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]

    recorder, ctx = await _run(container, _request())

    plan = next(e for e in recorder.events if isinstance(e, LessonPlanEvent))
    assert plan.title == "Why speed matters so much" and [b.id for b in plan.boards] == ["b1", "b2"]
    boards = [e for e in recorder.events if isinstance(e, LessonBoardEvent)]
    final = {e.index: e.board for e in boards if e.complete}
    assert sorted(final) == [0, 1]
    assert [b.id for b in final[0].blocks] == ["e101", "e102"]
    assert [b.id for b in final[1].blocks] == ["e201", "e202"]
    assert final[0].beats[0].say == "Let's take this slowly."
    assert len(clients[role_model(settings, "planner")].calls) == 1  # the plan, by the fast model
    assert len(clients[role_model(settings, "filler")].calls) == 2  # then one call per board

    clips = [e for e in recorder.events if isinstance(e, AudioEvent) and not e.streaming]
    assert [c.board_id for c in clips] == ["b1", "b2"]  # one clip per board, in order
    # board 1's clip opens with the opening line, said before anything was written
    assert [s.element_id for s in clips[0].sections] == ["e100", "e101", "e102"]
    assert isinstance(recorder.events[-1], DoneEvent)
    assert recorder.events[-1].total_cost_cny > 0
    assert any("lesson: 2 boards" in note for note in ctx.notes)


async def test_the_plan_writes_the_first_board_itself_so_one_call_less_is_made() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    plan = json.loads(PLAN)
    plan["first_board"] = json.loads(_board("A"))
    replies = _replies(settings, planner=[json.dumps(plan)], filler=[_board("B")])
    container, clients = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]

    recorder, _ = await _run(container, _request())

    names = [e.event for e in recorder.events if e.event != "trace"]
    assert names.index("lesson_plan") < names.index("lesson_board")
    final = {
        e.index: e.board for e in recorder.events if isinstance(e, LessonBoardEvent) and e.complete
    }
    assert final[0].blocks[0].heading == "A one" and final[1].blocks[0].heading == "B one"
    assert len(clients[role_model(settings, "planner")].calls) == 1  # plan + board 1
    assert len(clients[role_model(settings, "filler")].calls) == 1  # then board 2
    clips = [e for e in recorder.events if isinstance(e, AudioEvent) and not e.streaming]
    assert [c.board_id for c in clips] == ["b1", "b2"]


async def test_board_one_is_shown_before_the_rest_of_the_lesson_is_outlined() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    first = {"title": "A feel for it", "purpose": "intuition", **json.loads(_board("A"))}
    reply = {
        "title": "Why speed matters so much",
        "goal": "You'll see why 2x speed means 4x energy.",
        "first_board": first,
        "next_boards": [{"title": "Work it out", "purpose": "worked_example", "plan": "Numbers."}],
    }
    replies = _replies(settings, planner=[json.dumps(reply)], filler=[_board("B")])
    container, _ = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]

    recorder, _ = await _run(container, _request())

    plans = [e for e in recorder.events if isinstance(e, LessonPlanEvent)]
    assert [len(p.boards) for p in plans] == [1, 2]  # board 1 alone, then the whole lesson
    assert plans[0].lesson_id == plans[1].lesson_id
    assert [b.title for b in plans[1].boards] == ["A feel for it", "Work it out"]
    first_board = next(i for i, e in enumerate(recorder.events) if isinstance(e, LessonBoardEvent))
    assert first_board < recorder.events.index(plans[1])
    final = {
        e.index: e.board for e in recorder.events if isinstance(e, LessonBoardEvent) and e.complete
    }
    assert final[1].blocks[0].heading == "B one"
    clips = [e for e in recorder.events if isinstance(e, AudioEvent) and not e.streaming]
    assert [c.board_id for c in clips] == ["b1", "b2"]


async def test_a_lesson_that_cannot_be_planned_fails_honestly_instead_of_restating() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    replies = _replies(settings, planner=["not json", "still not json"])
    container, _ = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]

    recorder, _ = await _run(container, _request())

    assert any(isinstance(e, ErrorEvent) for e in recorder.events)
    assert not any(isinstance(e, LessonBoardEvent) for e in recorder.events)


async def test_a_board_whose_reply_is_broken_is_asked_for_once_more() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    replies = _replies(settings, planner=[PLAN], filler=["not json", _board("A"), _board("B")])
    container, clients = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]

    recorder, ctx = await _run(container, _request())

    final = [e.board for e in recorder.events if isinstance(e, LessonBoardEvent) and e.complete]
    assert len(final) == 2 and all(len(b.blocks) == 2 for b in final)  # no stand-in
    assert len(clients[role_model(settings, "filler")].calls) == 3
    assert any("(try 1)" in note for note in ctx.notes)


async def test_a_question_mid_lesson_becomes_a_board_after_the_one_the_learner_was_on() -> None:
    from tujie_agent.contracts import FollowupRequest

    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    plan = json.loads(PLAN)
    plan["first_board"] = json.loads(_board("A"))
    # the answer is written by the fast model (the planner's), like board 1
    replies = _replies(settings, planner=[json.dumps(plan), _board("Q")], filler=[_board("B")])
    container, clients = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]
    _, root = await _run(container, _request())

    asked = FollowupRequest(
        request_id="t1", kind="aside", question="Why squared?", after_board="b1"
    )
    recorder, _ = await _run(container, _request(), followup=asked, source=root.source, parent=root)

    shown = next(e for e in recorder.events if isinstance(e, LessonPlanEvent))
    assert [b.id for b in shown.boards] == ["b1", "b101", "b2"]
    assert shown.boards[1].purpose == "answer" and shown.boards[1].title == "Why squared?"
    board = next(e for e in recorder.events if isinstance(e, LessonBoardEvent) and e.complete)
    assert board.board.id == "b101" and board.index == 1
    assert board.board.blocks[0].id == "e10101"  # never one of board 2's (e201...)
    clips = [e for e in recorder.events if isinstance(e, AudioEvent) and not e.streaming]
    assert [c.board_id for c in clips] == ["b101"]
    assert [b.id for b in root.lesson_plan.boards] == ["b1", "b101", "b2"]  # a later aside sees it
    prompt = clients[role_model(settings, "planner")].calls[-1][-1].content
    assert "asked_on_board" in prompt and "Why squared?" in prompt


def test_a_plan_shown_again_keeps_the_answer_boards_where_they_were_asked() -> None:
    from tujie_agent.pipeline.steps.lesson import with_asides

    def plan(*ids: str) -> LessonPlanEvent:
        return LessonPlanEvent(
            event="lesson_plan",
            request_id="r",
            lesson_id="L",
            title="t",
            goal="g",
            language="en",
            boards=[BoardOutline(id=i, title=i, purpose="intuition") for i in ids],
        )

    shown = plan("b1", "b101", "b2")
    assert [b.id for b in with_asides(plan("b1", "b2", "b3"), shown).boards] == [
        "b1",
        "b101",
        "b2",
        "b3",
    ]
    assert with_asides(plan("b1"), None).boards == plan("b1").boards


async def test_a_follow_up_in_a_thread_is_planned_and_written_knowing_the_earlier_lessons() -> None:
    from tujie_agent.generated.api import EarlierLesson

    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    plan = json.loads(PLAN)
    plan["first_board"] = json.loads(_board("A"))
    replies = _replies(settings, planner=[json.dumps(plan)], filler=[_board("B")])
    container, clients = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]
    earlier = EarlierLesson(
        title="Kinetic energy", question="Why squared?", boards=["Work", "Numbers"], takeaway="v²."
    )

    await _run(container, _request(earlier=[earlier]))

    for role in ("planner", "filler"):
        payload = json.loads(clients[role_model(settings, role)].calls[0][-1].content)
        assert payload["earlier_lessons"] == [
            {
                "title": "Kinetic energy",
                "question": "Why squared?",
                "boards": ["Work", "Numbers"],
                "takeaway": "v².",
            }
        ]
    assert "earlier_lessons" in clients[role_model(settings, "planner")].calls[0][0].content
