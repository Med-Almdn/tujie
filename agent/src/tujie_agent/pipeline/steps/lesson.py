"""The lesson: TuJie's answer as a short course of boards (the `tutor` profile).

1. Plan (strong model, streamed): the lesson's title and goal, board 1 written in full, then
   the outline of boards 2-6 (each a purpose and a concrete plan). Board 1 is shown and
   spoken as it is written: `lesson_plan` is sent with board 1 alone as soon as its title is
   known, and again with every board once the outline is complete.
2. Boards 2..n (strong model, one call each, all at once, streamed) start at that moment.
   Every time another block of a board is complete, `lesson_board` is sent again with the
   blocks so far; the last time with `complete: true`.
3. Voice: the boards are spoken in order, one clip per board. Board 1 starts speaking as soon as
   its first block is complete; each later board when the one before has been said.

Block ids are unique in the lesson: board n's blocks are e{n}01, e{n}02, ... so the audio's
sections (which block is being said from when) can point at any block of any board.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import itertools
import json
import time
import uuid
from typing import Any

from tujie_agent.contracts import (
    AudioEvent,
    Beat,
    BoardMark,
    BoardOutline,
    BoardSketch,
    ClipSection,
    LessonBlock,
    LessonBoard,
    LessonBoardEvent,
    LessonPlanEvent,
)
from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.early_voice import EarlyClip, EarlyVoice, stop
from tujie_agent.pipeline.errors import SpecInvalidError, TuJieError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.figures import CLEANERS
from tujie_agent.pipeline.lesson_hook import HOOK_ID, write_hook
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.screen_crop import ScreenCropper
from tujie_agent.pipeline.source_view import NO_SELECTION, source_view
from tujie_agent.pipeline.spec_json import extract_object, parse_partial
from tujie_agent.ports.models import Message, Role
from tujie_agent.ports.ocr import LayoutDetector
from tujie_agent.ports.storage import AudioRepo
from tujie_agent.ports.voice import StreamingTts, TtsEngine

PURPOSES = {
    "intuition",
    "definition",
    "example",
    "worked_example",
    "analogy",
    "visual",
    "mistake",
    "summary",
    "check",
}
KINDS = {"note", "steps", "callout", "example"}
COLORS = {"yellow", "green", "orange", "blue", "pink"}
MAX_BOARDS = 6
MAX_BLOCKS = 6

# Said the moment a lesson starts, while board 1 is still being written: the learner hears
# something within about a second. Its own id: it reveals no block of the board.
OPENERS = {"en": "Let's take this slowly.", "zh": "我们慢慢来看。"}
OPENER_ID = "e100"
# The lesson's prompts by version (`features.lesson_prompts`).
PROMPT_FILES: dict[str, dict[str, str]] = {
    "v2": {
        "plan": "lesson_plan.v2.md",
        "board": "lesson_board.v2.md",
        "rules": "lesson_rules.v1.md",
    },
    "v3": {
        "plan": "lesson_plan.v3.md",
        "board": "lesson_board.v3.md",
        "rules": "lesson_rules.v2.md",
    },
}

# A streamed reply is read again (whole) at most this often: reading it on every chunk costs
# ~1 s of the event loop per board (it grows with the square of the length), and with five
# boards streaming at once the agent stopped answering for 15 s at a time (measured).
PARSE_EVERY_S = 0.2


class Every:
    """True at most once per `seconds`: for work that need not run on every streamed chunk."""

    def __init__(self, seconds: float) -> None:
        self._seconds = seconds
        self._last = float("-inf")

    def __call__(self) -> bool:
        now = time.monotonic()
        if now - self._last < self._seconds:
            return False
        self._last = now
        return True


# Boards answering a question asked mid-lesson are b101, b102, ...: never a planned board's id.
ASIDE_BASE = 100
ASIDE_TITLE = 40
# Pacing of the voice: a moment after each beat to take it in, a breath before each new board.
BEAT_PAUSE_MS = 450
BOARD_LEAD_MS = 700
# A check-in board waits this long after its question, for the learner to think and guess.
THINK_MS = 6000
# Formulas are read by OCR alone (no vision model): fractions, powers and sums come out garbled
# or empty. The writer rebuilds them from the words around them.
FORMULA_OCR = (
    "Formula regions were read by plain OCR, which garbles fractions, powers, roots and sums "
    "(e.g. '2 Ek = it-nv' for E_k = 1/2 m v^2) or loses them. Rebuild each formula from the "
    "text around it and what the field standardly writes. Write the correct formula on the "
    "board; if it is uncertain which formula it was, say on the board which one you assume."
)


# ---- reading the model's replies ---------------------------------------------------------------


def outline_from(data: dict[str, Any]) -> list[BoardOutline]:
    """The lesson's boards: `first_board` then `next_boards` (the plan's reply), or `boards`."""
    boards: list[BoardOutline] = []
    first = data.get("first_board")
    if isinstance(first, dict) and str(first.get("title") or "").strip():
        listed = [first, *(data.get("next_boards") or [])]
    else:
        listed = data.get("boards") or []
    for raw in listed:
        if not isinstance(raw, dict) or not str(raw.get("title") or "").strip():
            continue
        purpose = raw.get("purpose") if raw.get("purpose") in PURPOSES else "example"
        boards.append(
            BoardOutline(
                id=f"b{len(boards) + 1}",
                title=str(raw["title"]).strip(),
                purpose=purpose,
                plan=str(raw.get("plan") or "").strip() or None,
            )
        )
        if len(boards) == MAX_BOARDS:
            break
    return boards


def block_id(board: int, n: int) -> str:
    """The lesson-wide id of block n (1-based) of board `board` (1-based)."""
    return f"e{board}{n:02d}"


def _texts(value: object) -> list[str]:
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if isinstance(v, str | int | float) and str(v).strip()]


def _sketch(raw: object, screen: ScreenCropper | None = None) -> BoardSketch | None:
    if not isinstance(raw, dict):
        return None
    if raw.get("kind") == "screen_crop":  # cut from the selection image; nothing to cut from: none
        return screen.sketch(raw) if screen is not None else None
    if (clean := CLEANERS.get(str(raw.get("kind")))) is not None:
        return clean(raw)  # plots, figures, traces: checked point by point
    known = {k: v for k, v in raw.items() if k in BoardSketch.model_fields}
    try:
        return BoardSketch.model_validate(known)
    except ValueError:
        return None


BLOCK_KEYS = ("say", "lines", "marks", "heading")


def block_from(
    raw: dict[str, Any], board: int, n: int, screen: ScreenCropper | None = None
) -> tuple[LessonBlock, list[str]] | None:
    """One block of a board, with what is said while it is written; None if it has no lines."""
    inner = raw.get("sketch")
    if isinstance(inner, dict):
        # A reply mended for a missing `}` can leave the block's own keys inside its sketch.
        stray = {k: inner[k] for k in BLOCK_KEYS if k in inner and k not in raw}
        if stray:
            raw = {**raw, **stray}
    lines = _texts(raw.get("lines"))
    if not lines:
        return None
    marks = [
        BoardMark(text=m["text"], color=m["color"])
        for m in raw.get("marks") or []
        if isinstance(m, dict)
        and m.get("color") in COLORS
        and isinstance(m.get("text"), str)
        and any(m["text"] in line for line in lines)
    ][:2]
    heading = str(raw.get("heading") or "").strip() or None
    block = LessonBlock(
        id=block_id(board, n),
        kind=raw.get("kind") if raw.get("kind") in KINDS else "note",
        heading=heading,
        lines=lines,
        marks=marks,
        sketch=_sketch(raw.get("sketch"), screen),
    )
    return block, _texts(raw.get("say"))


def blocks_from(
    data: dict[str, Any] | None, board: int, *, final: bool, screen: ScreenCropper | None = None
) -> list[tuple[LessonBlock, list[str]]]:
    """The blocks complete so far: all of them at the end, else those followed by another one
    (the last block may still be growing)."""
    raws = [b for b in (data or {}).get("blocks") or [] if isinstance(b, dict)]
    if not final:
        raws = [a for a, b in itertools.pairwise(raws) if "id" in b]
    out: list[tuple[LessonBlock, list[str]]] = []
    for raw in raws[:MAX_BLOCKS]:
        made = block_from(raw, board, len(out) + 1, screen)
        if made is not None:
            out.append(made)
    return out


def board_from(outline: BoardOutline, blocks: list[tuple[LessonBlock, list[str]]]) -> LessonBoard:
    beats = [Beat(block_id=block.id, say=say) for block, says in blocks for say in says]
    if not beats:  # a board must say something: its title, at least
        beats = [Beat(block_id=blocks[0][0].id, say=outline.title)]
    return LessonBoard(
        id=outline.id,
        title=outline.title,
        purpose=outline.purpose,
        blocks=[block for block, _ in blocks],
        beats=beats,
    )


def with_asides(plan: LessonPlanEvent, shown: LessonPlanEvent | None) -> LessonPlanEvent:
    """`plan` with the answer boards (asides) the learner already has in `shown`, each still
    after the board it was asked on: the lesson's plan can come again after an aside."""
    if shown is None or shown.lesson_id != plan.lesson_id:
        return plan
    after: dict[str, list[BoardOutline]] = {}
    anchor = ""
    for board in shown.boards:
        if int(board.id[1:]) > ASIDE_BASE:
            after.setdefault(anchor, []).append(board)
        else:
            anchor = board.id
    if not after:
        return plan
    boards: list[BoardOutline] = list(after.pop("", []))
    for board in plan.boards:
        boards.append(board)
        boards.extend(after.pop(board.id, []))
    for rest in after.values():  # asked on a board this plan does not have yet
        boards.extend(rest)
    return plan.model_copy(update={"boards": boards})


def stand_in(outline: BoardOutline, board: int) -> LessonBoard:
    """When a board could not be written: its title, so the lesson still holds. Never its plan:
    that is an instruction to the writer ("End with ..."), not something to show the learner."""
    lines = [outline.title]
    block = LessonBlock(id=block_id(board, 1), kind="callout", lines=lines, marks=[])
    return LessonBoard(
        id=outline.id,
        title=outline.title,
        purpose=outline.purpose,
        blocks=[block],
        beats=[Beat(block_id=block.id, say=outline.title)],
    )


# ---- the step ---------------------------------------------------------------------------


class BoardWriter:
    """One board as it is written: sends it again each time another block is complete, and
    queues each new block's words for the voice. The queue ends (None) when the board does."""

    def __init__(
        self,
        ctx: RequestContext,
        bus: EventBus,
        plan: LessonPlanEvent,
        index: int,
        screen: ScreenCropper | None = None,
    ) -> None:
        self._ctx = ctx
        self._screen = screen
        self._bus = bus
        self.plan = plan
        self.index = index
        self.outline = plan.boards[index]
        # Block ids come from the board's id, not its place: a board inserted mid-lesson (an
        # aside) shifts the places of the ones after it, never their ids.
        self.number = int(self.outline.id[1:])
        self.lines: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()
        self._blocks: list[tuple[LessonBlock, list[str]]] = []
        self.board: LessonBoard | None = None

    async def _send(self, board: LessonBoard, complete: bool) -> None:
        await self._bus.publish(
            LessonBoardEvent(
                event="lesson_board",
                request_id=self._ctx.request_id,
                lesson_id=self.plan.lesson_id,
                index=self.index,
                board=board,
                complete=complete,
            )
        )

    @property
    def shown(self) -> bool:
        """True once a block of this board has been sent to the app."""
        return bool(self._blocks)

    async def grow(self, data: dict[str, Any] | None) -> None:
        """The board as far as it has been written (`data` is its partial JSON)."""
        blocks = blocks_from(data, self.number, final=False, screen=self._screen)
        if len(blocks) <= len(self._blocks):
            return
        for block, says in blocks[len(self._blocks) :]:
            self.lines.put_nowait((block.id, " ".join(says) or block.heading or block.lines[0]))
        self._blocks = blocks
        await self._send(board_from(self.outline, blocks), complete=False)

    async def finish(self, data: dict[str, Any] | None) -> LessonBoard:
        """The board written in full (or a stand-in if nothing usable came)."""
        blocks = blocks_from(data, self.number, final=True, screen=self._screen)
        if len(blocks) < len(self._blocks):  # never take back what was shown
            blocks = self._blocks
        if blocks:
            for block, says in blocks[len(self._blocks) :]:
                self.lines.put_nowait((block.id, " ".join(says) or block.heading or block.lines[0]))
            self._blocks = blocks
            board = board_from(self.outline, blocks)
        else:
            board = stand_in(self.outline, self.number)
            self.lines.put_nowait((board.blocks[0].id, board.beats[0].say))
        self.lines.put_nowait(None)
        self.board = board
        self._ctx.root.lesson_boards[board.id] = board  # an aside may be asked about it
        await self._send(board, complete=True)
        return board


class LessonStep:
    """Plans the lesson and writes its first board in one streamed call; the other boards are
    written at once (one call each) as soon as the plan is complete; the voice says the boards
    in order."""

    name = "lesson"

    def __init__(
        self,
        gateway: ModelGateway,
        prompts: PromptLibrary,
        max_chars: int,
        tts: TtsEngine | None,
        audio: AudioRepo | None,
        tts_cny_per_10k_chars: float = 0.0,
        layout: LayoutDetector | None = None,
        hook: bool = False,
        prompts_version: str = "v3",
    ) -> None:
        self._layout = layout
        self._hook = hook
        self._files = PROMPT_FILES[prompts_version]
        self._gateway = gateway
        self._prompts = prompts
        self._max_chars = max_chars
        self._tts = tts
        self._audio = audio
        self._tts_price = tts_cny_per_10k_chars

    def _screen(self, ctx: RequestContext) -> ScreenCropper | None:
        """What a `screen_crop` is cut from: the selection image and its OCR lines."""
        image = ctx.request.crop_png_base64
        if self._layout is None or not image or not ctx.ocr_lines or ctx.source is None:
            return None
        try:
            png = base64.b64decode(image, validate=True)
        except (binascii.Error, ValueError):
            return None
        x1, y1, x2, y2 = ctx.request.screen_rect
        return ScreenCropper(
            png, (x1, y1, x2, y2), ctx.ocr_lines, ctx.source.text, self._layout.crop
        )

    def _learner(self, ctx: RequestContext) -> dict[str, Any]:
        assert ctx.source is not None
        payload: dict[str, Any] = {
            "language": ctx.language,
            "question": ctx.followup.question if ctx.followup else ctx.request.question,
        }
        if ctx.source.origin == "question":
            payload["note"] = NO_SELECTION
        else:
            payload["selection"] = source_view(ctx.source, self._max_chars)
        if ctx.page_context:
            payload["page_context"] = ctx.page_context
        if ctx.source.origin == "ocr" and any(
            r.kind == "formula" and not r.latex for r in ctx.source.regions
        ):
            payload["formula_note"] = FORMULA_OCR
        payload["can_point_at_screen"] = bool(
            self._layout and ctx.request.crop_png_base64 and ctx.ocr_lines
        )
        earlier = ctx.root.request.earlier or []
        if earlier:
            payload["earlier_lessons"] = [e.model_dump(exclude_none=True) for e in earlier]
        return payload

    def plan_messages(self, ctx: RequestContext) -> list[Message]:
        system = (
            self._prompts.exact(self._files["plan"])
            + "\n\n"
            + self._prompts.exact(self._files["rules"])
        )
        return [
            Message(role="system", content=system),
            Message(role="user", content=json.dumps(self._learner(ctx), ensure_ascii=False)),
        ]

    def board_messages(
        self, ctx: RequestContext, plan: LessonPlanEvent, index: int
    ) -> list[Message]:
        payload = self._learner(ctx)
        payload["lesson"] = {
            "title": plan.title,
            "goal": plan.goal,
            "boards": [b.model_dump(exclude_none=True) for b in plan.boards],
        }
        payload["write_board"] = plan.boards[index].model_dump(exclude_none=True)
        if plan.boards[index].purpose == "answer" and index > 0:
            # What the learner was looking at when they asked.
            on = ctx.root.lesson_boards.get(plan.boards[index - 1].id)
            if on is not None:
                payload["asked_on_board"] = {
                    "title": on.title,
                    "lines": [line for block in on.blocks for line in block.lines],
                    "said": [beat.say for beat in on.beats],
                }
        payload["position"] = (
            "the first board"
            if index == 0
            else "the last board"
            if index == len(plan.boards) - 1
            else f"board {index + 1} of {len(plan.boards)}"
        )
        system = (
            self._prompts.exact(self._files["board"])
            + "\n\n"
            + self._prompts.exact(self._files["rules"])
        )
        return [
            Message(role="system", content=system),
            Message(role="user", content=json.dumps(payload, ensure_ascii=False)),
        ]

    async def _write(
        self, ctx: RequestContext, writer: BoardWriter, role: Role | None = None
    ) -> LessonBoard:
        """A board of its own call (boards 2..n, or board 1 if the plan did not write it)."""
        buffer: list[str] = []
        plan = writer.plan
        due = Every(PARSE_EVERY_S)

        async def on_text(chunk: str) -> None:
            buffer.append(chunk)
            if due():  # the whole reply is read once it ends (`finish`)
                await writer.grow(parse_partial("".join(buffer)))

        writer_role: Role = role or ("lesson" if self._gateway.has("lesson") else "filler")
        data: dict[str, Any] | None = None
        # A board that fails (broken JSON, every model down) is asked for once more: boards 2+
        # are written long before the voice reaches them, so there is time.
        for attempt in (1, 2):
            buffer.clear()
            try:
                completion = await self._gateway.stream(
                    writer_role, self.board_messages(ctx, plan, writer.index), on_text=on_text
                )
                ctx.record(completion)
                data = extract_object(completion.text)
                break
            except (ValueError, json.JSONDecodeError, TuJieError) as error:
                ctx.notes.append(f"board {writer.index + 1} failed (try {attempt}): {error}")
                data = parse_partial("".join(buffer))
                if writer.shown:  # blocks already on screen and spoken: keep them, no second try
                    break
        return await writer.finish(data)

    async def _speak(
        self,
        ctx: RequestContext,
        bus: EventBus,
        writers: list[BoardWriter],
        outlined: asyncio.Event,
        opening: EarlyVoice | None,
    ) -> None:
        """Says the boards in order, one clip each, each line as soon as its block is written.
        `writers` grows when the rest of the lesson is outlined (then `outlined` is set).
        Board 1's clip is `opening`, which has started with the opening line."""
        index = 0
        while True:
            if index >= len(writers):
                if outlined.is_set():
                    return
                await outlined.wait()
                continue
            writer = writers[index]
            index += 1
            voice = (
                opening
                if index == 1 and opening
                else self._voice(
                    ctx, bus, writer.outline.id, think=writer.outline.purpose == "check"
                )
            )
            if voice is None:
                return
            try:
                while (item := await writer.lines.get()) is not None:
                    voice.say(*item)
                clip = await voice.result()
            except asyncio.CancelledError:
                await asyncio.shield(stop(voice))  # its own task would go on speaking
                raise
            if clip is not None:
                await self._finish(ctx, bus, writer.outline.id, clip)

    async def _aside(self, ctx: RequestContext, bus: EventBus) -> None:
        """A question asked mid-lesson: one new board answering it, right after the board the
        learner was on, written and voiced now. The lesson's own request goes on meanwhile."""
        current: LessonPlanEvent | None = ctx.root.lesson_plan
        followup = ctx.followup
        if current is None or followup is None or ctx.root is ctx:
            raise SpecInvalidError("an aside needs a lesson")
        ids = [b.id for b in current.boards]
        after = followup.after_board if followup.after_board in ids else ids[-1]
        number = ASIDE_BASE + 1
        while f"b{number}" in ids:
            number += 1
        question = " ".join((followup.question or "").split())
        outline = BoardOutline(
            id=f"b{number}",
            title=question[:ASIDE_TITLE] + ("…" if len(question) > ASIDE_TITLE else ""),
            purpose="answer",
            plan=f"The learner paused here and asked: {question}",
        )
        at = ids.index(after) + 1
        plan = current.model_copy(
            update={
                "request_id": ctx.request_id,
                "boards": [*current.boards[:at], outline, *current.boards[at:]],
            }
        )
        ctx.root.lesson_plan = plan
        await bus.publish(plan)
        ctx.published = True
        writer = BoardWriter(ctx, bus, plan, at, self._screen(ctx))
        voice = self._voice(ctx, bus, outline.id)

        async def speak() -> None:
            if voice is None:
                while await writer.lines.get() is not None:
                    pass
                return
            try:
                while (item := await writer.lines.get()) is not None:
                    voice.say(*item)
                clip = await voice.result()
            except asyncio.CancelledError:
                await asyncio.shield(stop(voice))
                raise
            if clip is not None:
                await self._finish(ctx, bus, outline.id, clip)

        speaking = asyncio.create_task(speak())
        ctx.root.voice_free.clear()
        try:
            # The learner is waiting for this one, as for board 1: the fast model if one is set.
            await self._write(ctx, writer, "planner" if self._gateway.has("planner") else "filler")
            await speaking
        except BaseException:
            if writer.board is None:
                writer.lines.put_nowait(None)
            speaking.cancel()
            raise
        finally:
            ctx.root.voice_free.set()

    def _start_hook(
        self, ctx: RequestContext, opening: EarlyVoice | None
    ) -> asyncio.Task[str | None] | None:
        """Writes the lesson's opening sentences in the background (`features.lesson_hook`);
        they are said after the opener only if board 1 has not started speaking yet."""
        if not self._hook or opening is None or ctx.followup is not None or ctx.request.question:
            return None
        task = asyncio.create_task(write_hook(self._gateway, self._prompts, ctx))

        def said_when_ready(done: asyncio.Task[str | None]) -> None:
            if done.cancelled() or done.exception() is not None:
                return
            text = done.result()
            if not text:
                return
            if opening.said - {OPENER_ID}:  # board 1 is already speaking: too late
                ctx.notes.append("hook skipped (too late)")
                return
            opening.say(HOOK_ID, text)
            ctx.notes.append("hook said")

        task.add_done_callback(said_when_ready)
        return task

    def _voice(
        self, ctx: RequestContext, bus: EventBus, board_id: str, think: bool = False
    ) -> EarlyVoice | None:
        if not isinstance(self._tts, StreamingTts) or self._audio is None:
            return None
        return EarlyVoice(
            ctx.request_id,
            bus,
            self._tts,
            self._audio,
            ctx.language,
            board_id=board_id,
            shorten=False,
            lead_ms=0 if board_id == "b1" else BOARD_LEAD_MS,
            beat_pause_ms=BEAT_PAUSE_MS,
            think_ms=THINK_MS if think else 0,
            # The lesson's own boards give way to an answer being voiced; an answer never waits.
            turn=None if ctx.root is not ctx else ctx.voice_free,
        )

    async def _finish(
        self, ctx: RequestContext, bus: EventBus, board_id: str, clip: EarlyClip
    ) -> None:
        ctx.cost_cny += clip.chars * self._tts_price / 10_000
        await bus.publish(
            AudioEvent(
                event="audio",
                request_id=ctx.request_id,
                element_id=clip.sections[0][0],
                url=f"/audio/{clip.audio_id}",
                duration_ms=clip.duration_ms,
                part="say",
                sections=[ClipSection(element_id=e, ms=ms) for e, ms in clip.sections],
                streaming=False,
                board_id=board_id,
            )
        )

    def plan_event(
        self,
        ctx: RequestContext,
        data: dict[str, Any],
        lesson_id: str | None = None,
        boards: list[BoardOutline] | None = None,
    ) -> LessonPlanEvent | None:
        boards = boards if boards is not None else outline_from(data)
        if not boards:
            return None
        return LessonPlanEvent(
            event="lesson_plan",
            request_id=ctx.request_id,
            lesson_id=lesson_id or uuid.uuid4().hex[:12],
            title=str(data.get("title") or boards[0].title).strip(),
            goal=str(data.get("goal") or "").strip(),
            language=ctx.language,
            boards=boards,
            source=ctx.source,
        )

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        if ctx.followup is not None and ctx.followup.kind == "aside":
            return await self._aside(ctx, bus)
        if ctx.fallback_used is not None and not ctx.published:
            # The orchestrator's text-card fallback restates the selection, which is what a
            # lesson must not do: fail honestly instead.
            raise SpecInvalidError("the lesson could not be planned")
        if ctx.source is None:
            raise SpecInvalidError("lesson ran before ingest")

        screen = self._screen(ctx)
        buffer: list[str] = []
        writers: list[BoardWriter] = []
        tasks: list[asyncio.Task[Any]] = []
        outlined = asyncio.Event()  # every board of the lesson is known
        opening = self._voice(ctx, bus, "b1")
        if opening is None:
            ctx.notes.append("no streaming voice; the lesson is not spoken")
        else:
            opening.say(OPENER_ID, OPENERS.get(ctx.language, OPENERS["en"]))
        hook = self._start_hook(ctx, opening)

        async def show(plan: LessonPlanEvent) -> None:
            """The lesson is known as far as `plan`: show it, write and voice its new boards."""
            shown = with_asides(plan, ctx.root.lesson_plan)
            ctx.root.lesson_plan = shown
            await bus.publish(shown)
            ctx.published = True  # from here a failure leaves the lesson as far as it got
            fresh = [
                BoardWriter(ctx, bus, plan, i, screen)
                for i in range(len(writers), len(plan.boards))
            ]
            if not writers:
                tasks.append(asyncio.create_task(self._speak(ctx, bus, writers, outlined, opening)))
            else:
                tasks.extend(asyncio.create_task(self._write(ctx, w)) for w in fresh)
            writers.extend(fresh)

        due = Every(PARSE_EVERY_S)

        async def on_text(chunk: str) -> None:
            buffer.append(chunk)
            if due():
                await take()

        async def take() -> None:
            """Shows what the reply holds so far: board 1 as soon as it starts, then its blocks."""
            partial = parse_partial("".join(buffer))
            if partial is None:
                return
            first = partial.get("first_board")
            if not isinstance(first, dict):
                return
            if not writers and "blocks" in first:  # its title and purpose are complete
                plan = self.plan_event(ctx, partial, boards=outline_from(partial)[:1])
                if plan is not None:
                    await show(plan)
            if writers:
                await writers[0].grow(first)

        try:
            # The plan and board 1 are what the learner waits for: a fast model if one is set.
            role: Role = "planner" if self._gateway.has("planner") else "filler"
            completion = await self._gateway.stream(role, self.plan_messages(ctx), on_text=on_text)
            ctx.record(completion)
            await take()  # the last chunks may have come between two readings
            try:
                data = extract_object(completion.text)
            except (ValueError, json.JSONDecodeError) as error:
                if not writers:
                    raise SpecInvalidError("the lesson plan is not JSON") from error
                data = parse_partial(completion.text) or {}
            if not writers:  # the model wrote no first board: board 1 gets its own call too
                plan = self.plan_event(ctx, data)
                if plan is None:
                    raise SpecInvalidError("the lesson plan has no boards")
                await show(plan)
                tasks.extend(asyncio.create_task(self._write(ctx, w)) for w in writers)
            else:
                first = data.get("first_board")
                await writers[0].finish(first if isinstance(first, dict) else None)
                outline = outline_from(data)
                if len(outline) > 1:
                    outline[0] = writers[0].outline
                    plan = self.plan_event(ctx, data, writers[0].plan.lesson_id, outline)
                    if plan is not None:
                        await show(plan)
            outlined.set()
            await asyncio.gather(*tasks)
        except BaseException:
            if hook is not None:
                hook.cancel()
            if not tasks:  # the lesson never started: the opening line is all that was said
                await stop(opening)
            for task in tasks:
                task.cancel()
            for writer in writers:  # let the voice end with what was said
                if writer.board is None:
                    writer.lines.put_nowait(None)
            raise
        if hook is not None:
            hook.cancel()  # board 1 has spoken: an opening now would come too late
        boards = [w.board for w in writers if w.board is not None]
        ctx.notes.append(
            f"lesson: {len(boards)} boards, {sum(len(b.blocks) for b in boards)} blocks"
        )
