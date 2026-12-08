"""Which language TuJie answers in: the switch, else the question's, else the selection's."""

from __future__ import annotations

from typing import Any

from tujie_agent.contracts import ExplainRequest, FollowupRequest, Source
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.steps.route import answer_language


def _ctx(text: str, **request: Any) -> RequestContext:
    ctx = RequestContext(
        request_id="r",
        request=ExplainRequest(screen_rect=[0, 0, 9, 9], clipboard_text=text, **request),
        default_language="zh",
    )
    ctx.source = Source.model_validate(
        {
            "source_id": "s",
            "document_id": "d",
            "text": text,
            "regions": [],
            "origin": "clipboard",
            "screen_rect": [0, 0, 9, 9],
        }
    )
    return ctx


def test_without_a_switch_the_answer_follows_the_selected_text() -> None:
    assert answer_language(_ctx("Faster air has lower pressure above the wing.")) == "en"
    assert answer_language(_ctx("水的沸点取决于外界气压。")) == "zh"


def test_the_switch_and_the_question_come_first() -> None:
    assert answer_language(_ctx("Faster air has lower pressure.", language_override="zh")) == "zh"
    assert (
        answer_language(_ctx("Faster air has lower pressure.", question="这是什么意思？")) == "zh"
    )
    ctx = _ctx("水的沸点取决于外界气压。")
    ctx.followup = FollowupRequest(request_id="r", kind="language", language="en")
    assert answer_language(ctx) == "en"
