"""The lesson's opening sentences (features.lesson_hook): said between the opener and board 1
when ready in time, left out otherwise."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest

from tests.conftest import _offline, offline_container
from tests.test_early_voice import _Voice
from tests.test_lesson import PLAN, _board
from tests.test_live_pipeline import _replies, _request, _run
from tujie_agent.config import AGENT_DIR, load_settings
from tujie_agent.container import Adapters
from tujie_agent.contracts import AudioEvent, DoneEvent
from tujie_agent.pipeline import lesson_hook
from tujie_agent.pipeline.lesson_hook import HOOK_ID, clean_hook, kind_of
from tujie_agent.pipeline.steps import lesson as lesson_step

HOOK = (
    "This paragraph is about why speed costs so much energy. Let's see where the square comes from."
)


def test_clean_hook_keeps_one_line_without_labels_or_quotes() -> None:
    assert clean_hook(f'Opening: "{HOOK}"\n') == HOOK
    assert clean_hook("“这个公式衡量模型的猜测离正确答案有多远。我们先看每一项。”") == (
        "这个公式衡量模型的猜测离正确答案有多远。我们先看每一项。"
    )
    assert clean_hook('{"hook": "x"}') == ""
    assert clean_hook("") == ""
    assert clean_hook(" ".join(["word"] * 60)) == ""  # not an opening any more


def test_kind_prefers_the_picture_kinds() -> None:
    assert kind_of(["text", "table"]) == "table"
    assert kind_of(["text", "formula", "code"]) == "formula"
    assert kind_of(["text"]) == "text"
    assert kind_of([]) == "text"


def _tutor(hook: bool) -> Any:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    return settings.model_copy(
        update={"features": settings.features.model_copy(update={"lesson_hook": hook})}
    )


async def _lesson(settings: Any) -> tuple[list[AudioEvent], list[str]]:
    replies = _replies(settings, planner=[PLAN], filler=[_board("A"), _board("B")])
    container, _ = offline_container(settings, replies, Adapters(tts=_Voice()))  # type: ignore[arg-type]
    recorder, ctx = await _run(container, _request())
    assert isinstance(recorder.events[-1], DoneEvent)
    clips = [e for e in recorder.events if isinstance(e, AudioEvent) and not e.streaming]
    return clips, ctx.notes


async def test_a_ready_opening_is_said_after_the_opener_before_board_one(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def ready(*_: Any) -> str:
        return HOOK

    monkeypatch.setattr(lesson_step, "write_hook", ready)
    clips, notes = await _lesson(_tutor(hook=True))
    assert [s.element_id for s in clips[0].sections] == ["e100", HOOK_ID, "e101", "e102"]
    assert "hook said" in notes


async def test_an_opening_that_comes_after_board_one_started_is_left_out(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def late(*_: Any) -> str:
        await asyncio.sleep(5)
        return HOOK

    monkeypatch.setattr(lesson_step, "write_hook", late)
    clips, _ = await _lesson(_tutor(hook=True))
    assert [s.element_id for s in clips[0].sections] == ["e100", "e101", "e102"]


async def test_without_the_feature_no_opening_is_written(monkeypatch: pytest.MonkeyPatch) -> None:
    called: list[bool] = []

    async def spy(*_: Any) -> str:
        called.append(True)
        return HOOK

    monkeypatch.setattr(lesson_step, "write_hook", spy)
    clips, _ = await _lesson(_tutor(hook=False))
    assert not called
    assert [s.element_id for s in clips[0].sections] == ["e100", "e101", "e102"]


def test_the_prompt_exists_and_the_module_reads_it() -> None:
    assert (AGENT_DIR / "src" / "tujie_agent" / "prompts" / lesson_hook.PROMPT).is_file()
