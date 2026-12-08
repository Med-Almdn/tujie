"""The live pipeline (ingest → read_formula → route → cache → fill → check → repair → publish →
narrate → remember) with fake models, fake OCR and fake TTS: no network, no keys."""

from __future__ import annotations

import base64
import json
import time
from typing import Any

from tests.conftest import FIXTURES, Replies, offline_container, role_model
from tujie_agent.adapters.ocr import FakeLayoutDetector, FakeOcrEngine
from tujie_agent.adapters.voice import FakeTts
from tujie_agent.config import Settings
from tujie_agent.container import Adapters, Container
from tujie_agent.contracts import (
    AudioEvent,
    ExplainRequest,
    FollowupRequest,
    RoutedEvent,
    Source,
    SpecFinalEvent,
    SpecPartialEvent,
    TraceEvent,
)
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.events import EventBus, EventRecorder
from tujie_agent.ports.ocr import LayoutBlock, OcrLine

ATTENTION_SPEC = (FIXTURES / "specs" / "flow_attention.json").read_text(encoding="utf-8")
ATTENTION_TEXT = json.loads(
    (FIXTURES / "sources" / "attention_paragraph.json").read_text(encoding="utf-8")
)["text"]
ROUTE_FLOW = json.dumps({"visual_type": "flow", "main_region": "r1", "level": "standard"})
SCRIPT = json.dumps(
    {
        "segments": [
            {"element_id": f"e{n}", "say": f"why step {n} matters", "note": f"step {n}"}
            for n in range(1, 5)
        ]
    }
)
NARRATION = json.dumps(
    {"segments": [{"element_id": f"e{n}", "text": f"segment {n}"} for n in range(1, 5)]}
)


def _invented_spec() -> str:
    spec = json.loads(ATTENTION_SPEC)
    for element in spec["elements"]:
        element["anchor"] = {"quote": "words that are nowhere in the passage at all"}
    return json.dumps(spec, ensure_ascii=False)


async def _run(
    container: Container, request: ExplainRequest, **ctx_fields: Any
) -> tuple[EventRecorder, RequestContext]:
    bus, recorder = EventBus(), EventRecorder()
    bus.subscribe(recorder)
    ctx = RequestContext(request_id="t1", request=request, **ctx_fields)
    await container.orchestrator.run(ctx, bus)
    return recorder, ctx


def _final(recorder: EventRecorder) -> SpecFinalEvent:
    return next(e for e in recorder.events if isinstance(e, SpecFinalEvent))


def _routed(recorder: EventRecorder) -> RoutedEvent:
    return next(e for e in recorder.events if isinstance(e, RoutedEvent))


def _notes(recorder: EventRecorder) -> str:
    return " | ".join(e.note or "" for e in recorder.events if isinstance(e, TraceEvent))


def _replies(settings: Settings, **by_role: list[str]) -> Replies:
    replies: dict[str, list[str]] = {}
    for role, texts in by_role.items():
        replies.setdefault(role_model(settings, role), []).extend(texts)  # type: ignore[arg-type]
    return replies


def _request(text: str = ATTENTION_TEXT, **fields: Any) -> ExplainRequest:
    return ExplainRequest(screen_rect=[100, 200, 900, 400], clipboard_text=text, **fields)


async def test_a_selection_is_routed_filled_streamed_checked_narrated_and_remembered(
    live_settings: Settings,
) -> None:
    tts = FakeTts()
    # Router and script writer share one small model; the second run is the cache-hit repeat.
    # With a script, narration needs no model call of its own.
    small = [ROUTE_FLOW, SCRIPT, ROUTE_FLOW, SCRIPT]
    replies = _replies(live_settings, router=small, filler=[ATTENTION_SPEC])
    container, clients = offline_container(live_settings, replies, Adapters(tts=tts))

    recorder, ctx = await _run(container, _request(document_hint="paper.pdf"))

    names = [n for n in recorder.names if n != "trace"]
    assert names[0] == "routed"
    assert "spec_partial" in names
    assert names.index("spec_final") > max(i for i, n in enumerate(names) if n == "spec_partial")
    assert names[-1] == "done"
    partials = [e for e in recorder.events if isinstance(e, SpecPartialEvent)]
    assert len(partials[0].spec["elements"]) < len(partials[-1].spec["elements"])

    final = _final(recorder)
    assert final.spec.type == "flow"
    assert final.source is not None
    assert all(result.ok for result in final.grounding)

    audio = [e for e in recorder.events if isinstance(e, AudioEvent)]
    # The whole explanation is one clip; the source words are not read aloud.
    assert [(e.element_id, e.part) for e in audio] == [("e1", "say")]
    assert [s.element_id for s in audio[0].sections] == ["e1", "e2", "e3", "e4"]
    starts = [s.ms for s in audio[0].sections]
    assert starts[0] == 0 and starts == sorted(starts)
    clip = container.audio.get(audio[0].url.rsplit("/", 1)[1])
    assert clip is not None and clip[1] == "audio/wav"
    # An English selection is explained in English.
    assert tts.calls == [(" ".join(f"why step {n} matters" for n in range(1, 5)), "en")]

    traces = {e.step: e for e in recorder.events if isinstance(e, TraceEvent)}
    assert traces["fill"].model == role_model(live_settings, "filler")
    assert (traces["fill"].cost_cny or 0) > 0
    assert recorder.events[-1].total_cost_cny > 0  # type: ignore[union-attr]

    assert final.spec.glossary
    assert container.glossary.list(final.source.document_id) == final.spec.glossary

    # The same selection again costs no filler call (the expensive one): the cache answers.
    again, _ = await _run(
        container,
        _request(document_hint="paper.pdf"),
    )
    assert _final(again).spec == final.spec
    assert len(clients[role_model(live_settings, "filler")].calls) == 1
    assert "cache hit" in _notes(again)
    assert ctx.cost_cny > 0


async def test_filler_prompt_carries_the_rules_examples_and_numbered_source(
    live_settings: Settings,
) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW], filler=[ATTENTION_SPEC])
    container, clients = offline_container(live_settings, replies)
    await _run(container, _request())
    system, user = clients[role_model(live_settings, "filler")].calls[0]
    assert 'kind: "added"' in system.content and "Visual: flow" in system.content
    assert "Worked example 1" in system.content
    payload = json.loads(user.content)
    assert payload["visual_type"] == "flow" and payload["source"]["text"] == ATTENTION_TEXT


async def test_an_ungrounded_spec_gets_one_repair_call(live_settings: Settings) -> None:
    replies = _replies(
        live_settings, router=[ROUTE_FLOW], filler=[_invented_spec(), ATTENTION_SPEC]
    )
    container, clients = offline_container(live_settings, replies)
    recorder, _ = await _run(container, _request())
    final = _final(recorder)
    assert final.spec.type == "flow" and all(r.ok for r in final.grounding)
    calls = clients[role_model(live_settings, "filler")].calls
    assert len(calls) == 2
    assert "anchors fail" in calls[1][-1].content
    assert "repaired" in _notes(recorder)


async def test_invalid_json_is_repaired_with_the_parser_error(live_settings: Settings) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW], filler=["{not json", ATTENTION_SPEC])
    container, clients = offline_container(live_settings, replies)
    recorder, _ = await _run(container, _request())
    assert _final(recorder).spec.type == "flow"
    assert "invalid JSON" in clients[role_model(live_settings, "filler")].calls[1][-1].content


async def test_a_failed_repair_falls_back_to_a_grounded_text_card(live_settings: Settings) -> None:
    replies = _replies(
        live_settings, router=[ROUTE_FLOW], filler=[_invented_spec(), _invented_spec()]
    )
    container, _ = offline_container(live_settings, replies)
    recorder, ctx = await _run(container, _request())
    assert [n for n in recorder.names if n != "trace"][-3:] == ["spec_final", "script", "done"]
    final = _final(recorder)
    assert final.spec.type == "text_card"
    assert all(r.ok for r in final.grounding)
    assert ctx.fallback_used == "text_card"
    assert "repair failed (ungrounded)" in _notes(recorder)


async def test_with_every_model_down_the_text_is_still_shown_as_key_points(
    live_settings: Settings,
) -> None:
    container, _ = offline_container(live_settings, {})
    recorder, _ = await _run(container, _request())
    assert [n for n in recorder.names if n != "trace"] == ["routed", "spec_final", "script", "done"]
    assert _final(recorder).spec.type == "text_card"
    notes = _notes(recorder)
    assert "router unavailable" in notes and "fill failed (model_unavailable)" in notes


async def test_narration_failure_never_takes_the_drawing_away(live_settings: Settings) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW, SCRIPT], filler=[ATTENTION_SPEC])
    container, _ = offline_container(live_settings, replies, Adapters(tts=FakeTts(fail=True)))
    recorder, _ = await _run(container, _request())
    assert [n for n in recorder.names if n not in ("trace", "spec_partial")] == [
        "routed",
        "spec_final",
        "script",
        "done",
    ]
    assert "TTS failed for 1 of 1 segments" in _notes(recorder)


async def test_router_choice_outside_the_region_kind_uses_the_kinds_default(
    live_settings: Settings,
) -> None:
    table = (FIXTURES / "sources" / "results_table.json").read_text(encoding="utf-8")
    table_text = json.loads(table)["text"]
    table_spec = (FIXTURES / "specs" / "table_results.json").read_text(encoding="utf-8")
    replies = _replies(
        live_settings,
        router=[json.dumps({"visual_type": "flow", "main_region": "r1"})],
        filler=[table_spec],
    )
    container, _ = offline_container(live_settings, replies)
    recorder, _ = await _run(container, _request(table_text))
    final = _final(recorder)
    assert final.spec.type == "table"
    assert all(r.ok for r in final.grounding)


async def test_language_follows_the_question_and_the_manual_switch(
    live_settings: Settings,
) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW], filler=[ATTENTION_SPEC])
    container, _ = offline_container(live_settings, replies)
    recorder, _ = await _run(container, _request(question="Why is softmax used here?"))
    assert _routed(recorder).language == "en"

    replies = _replies(live_settings, router=[ROUTE_FLOW], filler=[ATTENTION_SPEC])
    container, _ = offline_container(live_settings, replies)
    recorder, _ = await _run(
        container, _request(question="Why is softmax used here?", language_override="zh")
    )
    assert _routed(recorder).language == "zh"


async def test_example_followup_keeps_the_type_and_sends_the_previous_spec(
    live_settings: Settings, attention_source: Any
) -> None:
    from tujie_agent.contracts import Spec

    previous = Spec.model_validate_json(ATTENTION_SPEC)
    replies = _replies(live_settings, filler=[ATTENTION_SPEC])  # no router call is expected
    container, clients = offline_container(live_settings, replies)
    recorder, _ = await _run(
        container,
        _request(),
        followup=FollowupRequest(request_id="t0", kind="example"),
        previous_spec=previous,
    )
    assert _final(recorder).spec.type == "flow"
    payload = json.loads(clients[role_model(live_settings, "filler")].calls[0][-1].content)
    assert payload["previous_spec"]["title"] == previous.title
    assert "kind 'added'" in payload["instruction"]


async def test_ocr_ingest_reads_text_table_and_formula_regions(live_settings: Settings) -> None:
    lines = [
        OcrLine("Results on the test set.", (10, 10, 300, 30)),
        OcrLine("Model", (10, 60, 80, 80)),
        OcrLine("Accuracy", (200, 60, 300, 80)),
        OcrLine("BERT", (10, 90, 70, 110)),
        OcrLine("91.2", (200, 90, 250, 110)),
        OcrLine("E=mc2", (10, 150, 120, 180)),
    ]
    blocks = [
        LayoutBlock("text", (0, 0, 400, 40)),
        LayoutBlock("table", (0, 50, 400, 120)),
        LayoutBlock("formula", (0, 140, 400, 190)),
        LayoutBlock("figure", (0, 200, 400, 300)),
    ]
    vision = role_model(live_settings, "vision")
    adapters = Adapters(ocr=FakeOcrEngine(lines), layout=FakeLayoutDetector(blocks))
    container, clients = offline_container(live_settings, {vision: ["$$E = mc^2$$"]}, adapters)
    request = ExplainRequest(
        screen_rect=[1000, 500, 1400, 800], crop_png_base64=base64.b64encode(b"png").decode()
    )
    _recorder, ctx = await _run(container, request)

    assert ctx.source is not None
    source = ctx.source
    assert source.origin == "ocr"
    assert [r.kind for r in source.regions] == ["text", "table", "formula", "figure"]
    table = source.regions[1]
    assert table.cells is not None
    assert [[c.text for c in row] for row in table.cells] == [
        ["Model", "Accuracy"],
        ["BERT", "91.2"],
    ]
    assert table.cells[1][1].box == [1200, 590, 1250, 610]  # moved to screen pixels
    assert source.regions[2].latex == "E = mc^2"
    assert "E = mc^2" in source.text
    assert source.regions[3].supported is False
    sent = clients[vision].calls[0][-1]
    assert sent.image_base64 == base64.b64encode(b"crop:0,140,400,190").decode()
    assert ctx.crops == {}  # images are dropped once read


async def test_a_tight_paragraph_the_layout_model_calls_a_figure_is_read_as_text(
    live_settings: Settings,
) -> None:
    lines = [
        OcrLine("Photosynthesis happens in two stages. In the light reactions,", (5, 5, 900, 35)),
        OcrLine("chlorophyll absorbs light and splits water, releasing oxygen.", (5, 45, 900, 75)),
    ]
    adapters = Adapters(
        ocr=FakeOcrEngine(lines),
        layout=FakeLayoutDetector([LayoutBlock("figure", (0, 0, 960, 117))]),
    )
    container, _ = offline_container(live_settings, {}, adapters)
    request = ExplainRequest(
        screen_rect=[0, 0, 960, 117], crop_png_base64=base64.b64encode(b"png").decode()
    )
    _recorder, ctx = await _run(container, request)
    assert ctx.source is not None
    assert [r.kind for r in ctx.source.regions] == ["text"]
    assert "chlorophyll absorbs light" in ctx.source.text


async def test_a_chart_with_short_labels_stays_a_figure(live_settings: Settings) -> None:
    lines = [OcrLine("Accuracy", (10, 10, 90, 30)), OcrLine("Epoch", (300, 280, 360, 300))]
    adapters = Adapters(
        ocr=FakeOcrEngine(lines),
        layout=FakeLayoutDetector([LayoutBlock("figure", (0, 0, 400, 300))]),
    )
    container, _ = offline_container(live_settings, {}, adapters)
    request = ExplainRequest(
        screen_rect=[0, 0, 400, 300], crop_png_base64=base64.b64encode(b"png").decode()
    )
    recorder, _ = await _run(container, request)
    last = recorder.events[-1]
    assert last.event == "error" and last.code == "unsupported_content"


async def test_without_ocr_an_image_only_selection_says_so(live_settings: Settings) -> None:
    container, _ = offline_container(live_settings, {})
    request = ExplainRequest(
        screen_rect=[0, 0, 9, 9], crop_png_base64=base64.b64encode(b"x").decode()
    )
    recorder, _ = await _run(container, request)
    last = recorder.events[-1]
    assert last.event == "error" and last.code == "ocr_empty"


async def test_no_repair_call_once_the_request_is_past_its_repair_budget(
    live_settings: Settings,
) -> None:
    replies = _replies(
        live_settings, router=[ROUTE_FLOW], filler=[_invented_spec(), ATTENTION_SPEC]
    )
    container, clients = offline_container(live_settings, replies)
    late = time.perf_counter() - live_settings.limits.repair_budget_s - 5
    recorder, ctx = await _run(container, _request(), started_at=late)
    assert len(clients[role_model(live_settings, "filler")].calls) == 1
    assert _final(recorder).spec.type == "text_card"
    assert ctx.fallback_used == "text_card"
    assert "no repair after" in _notes(recorder)


SCREEN = base64.b64encode(b"jpeg of the whole screen").decode()
LOOK = json.dumps(
    {
        "page": "a machine-learning paper in a PDF reader",
        "section": "3.2 Attention",
        "structure": "one paragraph describing four steps in order",
        "context": "",
    }
)


async def test_the_vision_model_reads_the_screen_and_both_writers_get_the_page_context(
    live_settings: Settings,
) -> None:
    replies = _replies(
        live_settings, router=[ROUTE_FLOW, SCRIPT], filler=[ATTENTION_SPEC], vision=[LOOK]
    )
    container, clients = offline_container(live_settings, replies)

    recorder, ctx = await _run(container, _request(screen_jpeg_base64=SCREEN))

    sent = clients[role_model(live_settings, "vision")].calls[0][-1]
    assert sent.image_base64 == SCREEN
    assert sent.image_mime == "image/jpeg"
    assert "dot product of the query" in sent.content  # the selection's text, to find it
    expected = {
        "page": "a machine-learning paper in a PDF reader",
        "section": "3.2 Attention",
        "structure": "one paragraph describing four steps in order",
    }
    assert ctx.page_context == expected  # the empty field is dropped
    router_payload = json.loads(clients[role_model(live_settings, "router")].calls[0][-1].content)
    filler_payload = json.loads(clients[role_model(live_settings, "filler")].calls[0][-1].content)
    assert router_payload["page_context"] == expected
    assert filler_payload["page_context"] == expected
    assert ctx.request.screen_jpeg_base64 is None  # the screen is not kept
    assert _final(recorder).spec.type == "flow"


async def test_without_a_vision_answer_the_selection_is_explained_from_its_text(
    live_settings: Settings,
) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW, SCRIPT], filler=[ATTENTION_SPEC])
    container, clients = offline_container(live_settings, replies)

    recorder, ctx = await _run(container, _request(screen_jpeg_base64=SCREEN))

    assert ctx.page_context is None
    assert "look: vision unavailable" in _notes(recorder)
    filler_payload = json.loads(clients[role_model(live_settings, "filler")].calls[0][-1].content)
    assert "page_context" not in filler_payload
    assert _final(recorder).spec.type == "flow"
    assert ctx.request.screen_jpeg_base64 is None


async def test_no_screen_means_no_vision_call(live_settings: Settings) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW, SCRIPT], filler=[ATTENTION_SPEC])
    container, clients = offline_container(live_settings, replies)
    await _run(container, _request())
    assert clients[role_model(live_settings, "vision")].calls == []


def test_an_answer_written_with_the_screen_is_not_reused_without_it() -> None:
    from tujie_agent.pipeline.context import Route
    from tujie_agent.pipeline.steps.cache import cache_key

    source = Source(
        source_id="s", origin="clipboard", text="t", regions=[], screen_rect=[0, 0, 1, 1],
        document_id="d",
    )  # fmt: skip
    ctx = RequestContext(request_id="a", request=_request(), source=source)
    ctx.route = Route(visual_type="flow", language="en")
    plain = cache_key(ctx)
    ctx.page_context = {"section": "4.2 Gradient descent"}
    assert cache_key(ctx) not in (None, plain)


class _StreamingTts(FakeTts):
    """Hands over the clip in three pieces of audio before returning it."""

    async def synthesize_stream(self, text: str, language: Any, on_pcm: Any) -> Any:
        for _ in range(3):
            await on_pcm(b"\0\0" * 100, 24_000)
        return await self.synthesize(text, language)


async def test_the_voice_starts_while_its_clip_is_still_being_made(live_settings: Settings) -> None:
    replies = _replies(live_settings, router=[ROUTE_FLOW, SCRIPT], filler=[ATTENTION_SPEC])
    container, _ = offline_container(live_settings, replies, Adapters(tts=_StreamingTts()))
    recorder, _ = await _run(container, _request())

    audio = [e for e in recorder.events if isinstance(e, AudioEvent)]
    # First the clip's address with guessed times as soon as it starts, then the exact ones.
    assert [e.streaming for e in audio] == [True, False]
    assert audio[0].url == audio[1].url
    assert [s.element_id for s in audio[0].sections] == ["e1", "e2", "e3", "e4"]
    assert audio[0].duration_ms > audio[1].duration_ms == 100  # a guess from the text, then exact
    clip = container.audio.get(audio[0].url.rsplit("/", 1)[1])
    assert clip is not None and clip[0].startswith(b"RIFF")
