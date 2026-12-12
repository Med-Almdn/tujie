"""Which flow a request gets: a selection is explained on the selection (Ilias's pipeline), a
typed question with nothing selected gets the tutor's lesson of boards."""

from __future__ import annotations

import base64

from tests.conftest import _offline, offline_container
from tujie_agent.config import AGENT_DIR, load_settings
from tujie_agent.contracts import ExplainRequest

RECT = [100, 200, 900, 400]


def _container() -> object:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "live")
    assert settings.pipeline.question_profile == "tutor"
    container, _ = offline_container(settings)
    return container


def test_a_selection_runs_the_live_flow_and_a_lone_question_the_tutor() -> None:
    container = _container()
    picture = ExplainRequest(screen_rect=RECT, crop_png_base64=base64.b64encode(b"png").decode())
    text = ExplainRequest(screen_rect=RECT, clipboard_text="Attention weighs each word.")
    asked = ExplainRequest(screen_rect=RECT, question="Why is kinetic energy squared?")
    live = container.orchestrator_for(picture).step_names  # type: ignore[attr-defined]
    assert "fill" in live and "lesson" not in live
    assert container.orchestrator_for(text).step_names == live  # type: ignore[attr-defined]
    tutor = container.orchestrator_for(asked).step_names  # type: ignore[attr-defined]
    assert tutor == ["ingest", "pick", "lesson"]


def test_a_question_about_a_selection_stays_with_the_selection() -> None:
    container = _container()
    request = ExplainRequest(
        screen_rect=RECT, clipboard_text="Attention weighs each word.", question="Why softmax?"
    )
    assert "lesson" not in container.orchestrator_for(request).step_names  # type: ignore[attr-defined]


def test_without_a_question_profile_every_request_runs_the_one_profile() -> None:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    pipeline = settings.pipeline.model_copy(update={"question_profile": None})
    container, _ = offline_container(settings.model_copy(update={"pipeline": pipeline}))
    asked = ExplainRequest(screen_rect=RECT, question="Why?")
    assert container.question_orchestrator is None
    assert container.orchestrator_for(asked) is container.orchestrator
