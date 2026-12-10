from __future__ import annotations

import asyncio
import json
import struct
from dataclasses import dataclass
from typing import Any, Literal

from tujie_agent.contracts import (
    AudioEvent,
    ClipSection,
    Language,
    ScriptSegment,
    Spec,
    WordMark,
)
from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import TuJieError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.spec_json import extract_object
from tujie_agent.pipeline.words import word_spans
from tujie_agent.ports.models import Message
from tujie_agent.ports.storage import AudioRepo
from tujie_agent.ports.voice import SpeechClip, SpokenWord, StreamingTts, TtsEngine

MAX_SEGMENT_CHARS = 200
TTS_CONCURRENCY = 3
SPEECH_MS_PER_CHAR: dict[Language, int] = {"zh": 195, "en": 76}
"""How long the cloud voice takes per character (measured 2026-12-08), to guess where each
element starts in a clip that is still being made."""


@dataclass(frozen=True)
class Segment:
    element_id: str
    text: str
    language: Language | None = None
    """The voice's language; the drawing's when None."""
    part: Literal["read", "say"] | None = None
    screen_words: tuple[str, ...] = ()
    """For a read clip: the on-screen words its text was joined from, for the word marks."""
    sections: tuple[tuple[str, int], ...] = ()
    """For a clip that explains several elements: each one's id and where its text starts."""


def clips_from_script(script: list[ScriptSegment], language: Language) -> list[Segment]:
    """The whole explanation as one clip, element after element, so it is spoken in one breath
    (the source words are not read aloud: they are on screen already). Empty without any."""
    gap = " " if language == "en" else ""
    text, sections = "", []
    for item in script:
        said = (item.say or "").strip()[:MAX_SEGMENT_CHARS]
        if not said:
            continue
        if text:
            text += gap
        sections.append((item.element_id, len(text)))
        text += said
    if not sections:
        return []
    return [Segment(sections[0][0], text, language, "say", sections=tuple(sections))]


def section_starts(
    clip: Segment, spoken: tuple[SpokenWord, ...], duration_ms: int
) -> list[ClipSection]:
    """When each element's explanation starts in the clip: the first spoken word of its text, or,
    if the voice gave no word timings, its share of the text."""
    starts: list[ClipSection] = []
    for index, (element_id, offset) in enumerate(clip.sections):
        word = next((w for w in spoken if w.start >= offset), None)
        if index == 0:
            ms = 0
        elif word is not None:
            ms = word.ms
        else:
            ms = round(duration_ms * offset / max(len(clip.text), 1))
        starts.append(
            ClipSection(element_id=element_id, ms=max(ms, starts[-1].ms if starts else 0))
        )
    return starts


def wav_stream_header(sample_rate: int) -> bytes:
    """The header of a 16-bit mono WAV whose length is not known yet: players read on until the
    data stops."""
    fmt = struct.pack("<IHHIIHH", 16, 1, 1, sample_rate, sample_rate * 2, 2, 16)
    return (
        b"RIFF"
        + struct.pack("<I", 0x7FFF_FFFF)
        + b"WAVEfmt "
        + fmt
        + b"data"
        + struct.pack("<I", 0x7FFF_FFF0)
    )


def estimated_ms(text: str, language: Language) -> int:
    return len(text) * SPEECH_MS_PER_CHAR[language]


def word_marks(clip: Segment, spoken: tuple[SpokenWord, ...]) -> list[WordMark]:
    """The voice's word timings, with the on-screen words each spoken word covers."""
    spans = word_spans(list(clip.screen_words)) if clip.screen_words else []
    return [
        WordMark(
            ms=word.ms,
            start=word.start,
            end=word.end,
            words=[
                i for i, (start, end) in enumerate(spans) if start < word.end and end > word.start
            ],
        )
        for word in spoken
    ]


def body_order(spec: Spec) -> list[str]:
    """Element ids in the order the drawing presents them (steps, events, points...), then any
    element the body does not mention."""
    seen: list[str] = []

    def visit(value: object) -> None:
        if isinstance(value, str):
            if value not in seen and any(e.id == value for e in spec.elements):
                seen.append(value)
        elif isinstance(value, list):
            for item in value:
                visit(item)
        elif isinstance(value, dict):
            for item in value.values():
                visit(item)

    visit(spec.body)
    return seen + [e.id for e in spec.elements if e.id not in seen]


def segments_from_reply(text: str, spec: Spec) -> list[Segment]:
    known = {e.id for e in spec.elements}
    try:
        raw = extract_object(text).get("segments", [])
    except (ValueError, json.JSONDecodeError):
        return []
    segments: list[Segment] = []
    used: set[str] = set()
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        element_id, said = str(item.get("element_id", "")), str(item.get("text", "")).strip()
        if element_id in known and element_id not in used and said:
            used.add(element_id)
            segments.append(Segment(element_id, said[:MAX_SEGMENT_CHARS]))
    order = body_order(spec)
    return sorted(segments, key=lambda s: order.index(s.element_id))


class NarrateStep:
    """Speaks the narration script (the whole explanation as one clip), or, without one, one
    segment per element written by the small model. Audio events are sent in
    drawing order as soon as each clip is ready, so playback starts early.

    Runs after publish: if it fails, the drawing is already shown (the orchestrator only notes it).
    """

    name = "narrate"

    def __init__(
        self,
        gateway: ModelGateway,
        prompts: PromptLibrary,
        tts: TtsEngine | None,
        audio: AudioRepo,
        tts_cny_per_10k_chars: float,
    ) -> None:
        self._gateway = gateway
        self._prompts = prompts
        self._tts = tts
        self._audio = audio
        self._tts_price = tts_cny_per_10k_chars

    async def _finish_early(self, ctx: RequestContext, bus: EventBus, early: Any) -> None:
        """The early clip's final event: exact length, and the starts of the elements the script
        kept (a repaired spec may have dropped some)."""
        kept = {s.element_id for s in ctx.script} or {e for e, _ in early.sections}
        sections = [ClipSection(element_id=e, ms=ms) for e, ms in early.sections if e in kept]
        if not sections:
            return
        ctx.cost_cny += early.chars * self._tts_price / 10_000
        ctx.notes.append(f"spoken while writing: {len(sections)} elements")
        await bus.publish(
            AudioEvent(
                event="audio",
                request_id=ctx.request_id,
                element_id=sections[0].element_id,
                url=f"/audio/{early.audio_id}",
                duration_ms=early.duration_ms,
                part="say",
                sections=sections,
                streaming=False,
            )
        )

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        spec = ctx.spec
        if spec is None:
            return
        if self._tts is None:
            ctx.notes.append("no TTS configured; narration skipped")
            return
        tts = self._tts
        if ctx.early_voice is not None:
            # Already speaking since the filler wrote the first element: finish that clip.
            early = await ctx.early_voice.result()
            if early is not None:
                await self._finish_early(ctx, bus, early)
                return
            ctx.notes.append("the early voice said nothing; narrating as usual")
        if ctx.script:
            segments = clips_from_script(ctx.script, spec.language)
            if len(segments) == 1 and isinstance(tts, StreamingTts):
                await self._stream(ctx, bus, segments[0], tts, spec.language)
                return
        else:
            segments = await self._write_segments(ctx, spec)
        if not segments:
            ctx.notes.append("narrator returned no usable segments")
            return

        limit = asyncio.Semaphore(TTS_CONCURRENCY)

        async def speak(segment: Segment) -> SpeechClip | TuJieError:
            async with limit:
                try:
                    return await tts.synthesize(segment.text, segment.language or spec.language)
                except TuJieError as error:
                    return error

        tasks = [asyncio.create_task(speak(segment)) for segment in segments]
        failures = 0
        try:
            for segment, task in zip(segments, tasks, strict=True):
                clip = await task
                if isinstance(clip, TuJieError):
                    failures += 1
                    continue
                ctx.cost_cny += len(segment.text) * self._tts_price / 10_000
                audio_id = self._audio.put(clip.audio, clip.mime_type)
                await bus.publish(
                    AudioEvent(
                        event="audio",
                        request_id=ctx.request_id,
                        element_id=segment.element_id,
                        url=f"/audio/{audio_id}",
                        duration_ms=clip.duration_ms,
                        part=segment.part,
                        marks=word_marks(segment, clip.words) if segment.part == "read" else [],
                        sections=section_starts(segment, clip.words, clip.duration_ms),
                    )
                )
        finally:
            for task in tasks:
                task.cancel()
        if failures:
            ctx.notes.append(f"TTS failed for {failures} of {len(segments)} segments")

    async def _stream(
        self,
        ctx: RequestContext,
        bus: EventBus,
        segment: Segment,
        tts: StreamingTts,
        language: Language,
    ) -> None:
        """One clip, played while it is made: its audio event goes out with the first sound
        (length and element starts guessed from the text), and again with the exact values once
        the clip is complete."""
        language = segment.language or language
        live: str | None = None

        def event(
            audio_id: str, duration_ms: int, words: tuple[SpokenWord, ...], streaming: bool
        ) -> AudioEvent:
            return AudioEvent(
                event="audio",
                request_id=ctx.request_id,
                element_id=segment.element_id,
                url=f"/audio/{audio_id}",
                duration_ms=duration_ms,
                part=segment.part,
                sections=section_starts(segment, words, duration_ms),
                streaming=streaming,
            )

        async def on_pcm(pcm: bytes, rate: int) -> None:
            nonlocal live
            if live is None:
                live = self._audio.open_stream(wav_stream_header(rate), "audio/wav")
                self._audio.append(live, pcm)
                guess = estimated_ms(segment.text, language)
                await bus.publish(event(live, guess, (), True))  # starts by share of the text
            else:
                self._audio.append(live, pcm)

        try:
            clip = await tts.synthesize_stream(segment.text, language, on_pcm)
        except TuJieError:
            if live is not None:
                self._audio.finish(live, None)
            ctx.notes.append("TTS failed for the narration clip")
            return
        ctx.cost_cny += len(segment.text) * self._tts_price / 10_000
        if live is None:
            # The backup voice spoke the whole clip at once.
            live = self._audio.put(clip.audio, clip.mime_type)
        else:
            self._audio.finish(live, clip.audio)
        await bus.publish(event(live, clip.duration_ms, clip.words, False))

    async def _write_segments(self, ctx: RequestContext, spec: Spec) -> list[Segment]:
        """Without a script: the narrator model writes one spoken segment per element."""
        payload = {
            "language": spec.language,
            "title": spec.title,
            "summary": spec.summary,
            "order": body_order(spec),
            "elements": [
                {"id": e.id, "label": e.label, "kind": e.kind, "term_en": e.term_en}
                for e in spec.elements
            ],
        }
        messages = [
            Message(role="system", content=self._prompts.text("narrator.v1.md")),
            Message(role="user", content=json.dumps(payload, ensure_ascii=False)),
        ]
        completion = await self._gateway.complete("narrator", messages, json_output=True)
        ctx.record(completion)
        return segments_from_reply(completion.text, spec)
