from __future__ import annotations

import json
from dataclasses import replace
from typing import Any

from tujie_agent.contracts import SpecPartialEvent, VisualTypeName
from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.early_voice import EarlyVoice, ready_lines, stop
from tujie_agent.pipeline.errors import SpecInvalidError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.plugins import VisualType
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.source_view import NO_SELECTION, source_view, spec_view
from tujie_agent.pipeline.spec_json import (
    complete_elements,
    extract_object,
    parse_partial,
    parse_spec,
    take_narration,
)
from tujie_agent.ports.models import Message
from tujie_agent.ports.storage import AudioRepo
from tujie_agent.ports.voice import StreamingTts, TtsEngine
from tujie_agent.registry import Registry

LANGUAGE_NAMES = {"zh": "Simplified Chinese (简体中文)", "en": "English"}


def followup_instruction(ctx: RequestContext) -> str | None:
    followup = ctx.followup
    if followup is None or ctx.previous_spec is None:
        return None
    if followup.kind == "example":
        return (
            "Keep every element of previous_spec unchanged (same ids, labels, anchors). Add 1 to 3 "
            "new elements with kind 'added' and no anchor that walk through one concrete worked "
            "example with real numbers or a real case, and reference them from the body where "
            "this visual type allows it. Return the whole spec."
        )
    if followup.kind == "language":
        return (
            f"Rewrite previous_spec in {LANGUAGE_NAMES[ctx.language]}: translate title, summary "
            "and every label. Keep ids, kinds, anchors (quotes stay exact text from the source) "
            "and the body unchanged. Return the whole spec."
        )
    return (
        "Answer the user's question about this source as a spec of the requested type. "
        "previous_spec is what the user saw before; reuse its anchors where they fit."
    )


class FillStep:
    """Strong model, streamed: fills the spec for the routed type. Each time another complete
    element arrives a `spec_partial` is sent, so the drawing grows while the model writes."""

    name = "fill"

    def __init__(
        self,
        gateway: ModelGateway,
        prompts: PromptLibrary,
        visuals: Registry[str, VisualType],
        max_chars: int,
        *,
        with_script: bool = False,
        tts: TtsEngine | None = None,
        audio: AudioRepo | None = None,
    ) -> None:
        # with_script (the `one` profile): the same call also writes the spoken lines and board
        # notes, so `script` needs no second model call; with a streaming voice, each line is
        # spoken as soon as its element is complete.
        self._with_script = with_script
        self._tts = tts
        self._audio = audio
        self.name = "fill_all" if with_script else "fill"
        self._gateway = gateway
        self._prompts = prompts
        self._visuals = visuals
        self._max_chars = max_chars

    def messages(self, ctx: RequestContext) -> list[Message]:
        assert ctx.source is not None and ctx.route is not None
        route = ctx.route
        if route.auto:
            # One call picks the type and fills it: every allowed type's rules, no worked examples.
            system = (
                self._prompts.text("system.v2.md")
                + "\n\n"
                + self._prompts.text("choose_type.v1.md")
            )
            for name in route.choices:
                rules = self._prompts.text(self._visuals.get(name).prompt_file)
                system += f"\n\n### Type `{name}`\n\n{rules}"
        else:
            visual = self._visuals.get(route.visual_type)
            system = (
                self._prompts.text("system.v2.md") + "\n\n" + self._prompts.text(visual.prompt_file)
            )
            for n, (source, spec) in enumerate(self._prompts.examples(visual.name), start=1):
                system += f"\n\n## Worked example {n}\n\nSource:\n{source}\n\nSpec:\n{spec}"
        if self._with_script:
            # The narration rules of script.v3.md, from its "## Rules" on.
            rules = self._prompts.text("script.v3.md").split("## Rules", 1)[-1]
            system += "\n\n" + self._prompts.text("script_inline.v1.md") + "\n\n## Rules" + rules
        payload: dict[str, Any] = {
            "visual_type": list(route.choices) if route.auto else route.visual_type,
            "language": ctx.route.language,
            "level": ctx.route.level,
            "main_region": ctx.route.main_region,
            "question": ctx.followup.question if ctx.followup else ctx.request.question,
            "source": source_view(ctx.source, self._max_chars),
        }
        if ctx.source.origin == "question":
            payload["note"] = NO_SELECTION
        if ctx.page_context:
            payload["page_context"] = ctx.page_context
        instruction = followup_instruction(ctx)
        if instruction is not None and ctx.previous_spec is not None:
            payload["instruction"] = instruction
            payload["previous_spec"] = spec_view(ctx.previous_spec)
        return [
            Message(role="system", content=system),
            Message(role="user", content=json.dumps(payload, ensure_ascii=False)),
        ]

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        if ctx.spec is not None:
            return  # cache hit
        if ctx.source is None or ctx.route is None:
            raise SpecInvalidError("fill ran before ingest and route")
        route = ctx.route
        buffer: list[str] = []
        shown = 0

        def picked(value: object) -> VisualTypeName:
            """The type the filler chose, when it may; else the routed one."""
            if route.auto and isinstance(value, str) and value in route.choices:
                return value  # type: ignore[return-value]  # choices are VisualTypeNames
            return route.visual_type

        voice: EarlyVoice | None = None
        if (
            self._with_script
            and isinstance(self._tts, StreamingTts)
            and self._audio is not None
            and ctx.followup is None
        ):
            voice = EarlyVoice(ctx.request_id, bus, self._tts, self._audio, route.language)

        async def on_text(chunk: str) -> None:
            nonlocal shown
            buffer.append(chunk)
            partial = parse_partial("".join(buffer))
            if partial is None:
                return
            if voice is not None:
                for element_id, say in ready_lines(partial.get("elements")):
                    voice.say(element_id, say)
            count = complete_elements(partial)
            if count > shown:
                shown = count
                take_narration(partial)  # spoken lines (with_script) are not the spec
                partial.update(type=picked(partial.get("type")), language=route.language)
                await bus.publish(
                    SpecPartialEvent(event="spec_partial", request_id=ctx.request_id, spec=partial)
                )

        try:
            completion = await self._gateway.stream("filler", self.messages(ctx), on_text=on_text)
        except BaseException:
            await stop(voice)
            raise
        ctx.record(completion)
        ctx.draft_text = completion.text
        if self._with_script:
            try:
                drafts = take_narration(extract_object(completion.text))
            except (ValueError, json.JSONDecodeError):
                drafts = []
            ctx.script_draft = list(drafts)
            if voice is not None:
                for draft in drafts:  # the last element is complete only now
                    voice.say(draft["element_id"], draft.get("say"))
                voice.close()
                ctx.early_voice = voice
        if route.auto:
            try:
                chosen = picked(extract_object(completion.text).get("type"))
            except (ValueError, json.JSONDecodeError):
                chosen = route.visual_type
            ctx.notes.append(f"filler chose {chosen}")
            route = ctx.route = replace(route, visual_type=chosen, auto=False)
        ctx.spec, ctx.problems = parse_spec(completion.text, route.visual_type, route.language)
