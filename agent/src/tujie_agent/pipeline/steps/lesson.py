"""The lesson: TuJie's answer as a short course of boards (the `tutor` profile).

1. Plan (strong model): the lesson's title, goal and 1-6 boards, each with a purpose and a
   concrete plan. Sent at once as `lesson_plan`, so the app shows where the lesson goes.
2. Boards (strong model, all at once, streamed): each board's blocks and what is said while
   each block is written. Every time another block is complete, `lesson_board` is sent again
   with the blocks so far; the last time with `complete: true`.
3. Voice: the boards are spoken in order, one clip per board. Board 1 starts speaking as soon as
   its first block is complete; each later board when the one before has been said.

Block ids are unique in the lesson: board n's blocks are e{n}01, e{n}02, ... so the audio's
sections (which block is being said from when) can point at any block of any board.
"""

from __future__ import annotations

import asyncio
import itertools
import json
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
from tujie_agent.pipeline.early_voice import EarlyClip, EarlyVoice
from tujie_agent.pipeline.errors import SpecInvalidError, TuJieError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.source_view import NO_SELECTION, source_view
from tujie_agent.pipeline.spec_json import extract_object, parse_partial
from tujie_agent.ports.models import Message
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


# ---- reading the model's replies ---------------------------------------------------------------


def outline_from(data: dict[str, Any]) -> list[BoardOutline]:
    boards: list[BoardOutline] = []
    for raw in data.get("boards") or []:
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


def _sketch(raw: object) -> BoardSketch | None:
    if not isinstance(raw, dict):
        return None
    known = {k: v for k, v in raw.items() if k in BoardSketch.model_fields}
    try:
        return BoardSketch.model_validate(known)
    except ValueError:
        return None


def block_from(raw: dict[str, Any], board: int, n: int) -> tuple[LessonBlock, list[str]] | None:
    """One block of a board, with what is said while it is written; None if it has no lines."""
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
        sketch=_sketch(raw.get("sketch")),
    )
    return block, _texts(raw.get("say"))


def blocks_from(
    data: dict[str, Any] | None, board: int, *, final: bool
) -> list[tuple[LessonBlock, list[str]]]:
    """The blocks complete so far: all of them at the end, else those followed by another one
    (the last block may still be growing)."""
    raws = [b for b in (data or {}).get("blocks") or [] if isinstance(b, dict)]
    if not final:
        raws = [a for a, b in itertools.pairwise(raws) if "id" in b]
    out: list[tuple[LessonBlock, list[str]]] = []
    for raw in raws[:MAX_BLOCKS]:
        made = block_from(raw, board, len(out) + 1)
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


def stand_in(outline: BoardOutline, board: int) -> LessonBoard:
    """When a board could not be written: its title and plan, so the lesson still holds."""
    lines = [outline.plan] if outline.plan else [outline.title]
    block = LessonBlock(id=block_id(board, 1), kind="callout", lines=lines, marks=[])
    return LessonBoard(
        id=outline.id,
        title=outline.title,
        purpose=outline.purpose,
        blocks=[block],
        beats=[Beat(block_id=block.id, say=outline.title)],
    )


# ---- the step ---------------------------------------------------------------------------


class LessonStep:
    name = "lesson"

    def __init__(
        self,
        gateway: ModelGateway,
        prompts: PromptLibrary,
        max_chars: int,
        tts: TtsEngine | None,
        audio: AudioRepo | None,
        tts_cny_per_10k_chars: float = 0.0,
    ) -> None:
        self._gateway = gateway
        self._prompts = prompts
        self._max_chars = max_chars
        self._tts = tts
        self._audio = audio
        self._tts_price = tts_cny_per_10k_chars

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
        return payload

    def plan_messages(self, ctx: RequestContext) -> list[Message]:
        return [
            Message(role="system", content=self._prompts.text("lesson_plan.v1.md")),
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
        payload["position"] = (
            "the first board"
            if index == 0
            else "the last board"
            if index == len(plan.boards) - 1
            else f"board {index + 1} of {len(plan.boards)}"
        )
        return [
            Message(role="system", content=self._prompts.text("lesson_board.v1.md")),
            Message(role="user", content=json.dumps(payload, ensure_ascii=False)),
        ]

    async def _plan(self, ctx: RequestContext, bus: EventBus) -> LessonPlanEvent:
        completion = await self._gateway.stream("filler", self.plan_messages(ctx), on_text=_ignore)
        ctx.record(completion)
        try:
            data = extract_object(completion.text)
        except (ValueError, json.JSONDecodeError) as error:
            raise SpecInvalidError("the lesson plan is not JSON") from error
        boards = outline_from(data)
        if not boards:
            raise SpecInvalidError("the lesson plan has no boards")
        plan = LessonPlanEvent(
            event="lesson_plan",
            request_id=ctx.request_id,
            lesson_id=uuid.uuid4().hex[:12],
            title=str(data.get("title") or boards[0].title).strip(),
            goal=str(data.get("goal") or "").strip(),
            language=ctx.language,
            boards=boards,
            source=ctx.source,
        )
        await bus.publish(plan)
        ctx.published = True  # from here a failure leaves the lesson as far as it got
        return plan

    async def _board(
        self,
        ctx: RequestContext,
        bus: EventBus,
        plan: LessonPlanEvent,
        index: int,
        lines: asyncio.Queue[tuple[str, str] | None],
    ) -> LessonBoard:
        """Writes one board, sending it as it grows and queueing each block's words to say."""
        outline = plan.boards[index]
        n = index + 1
        buffer: list[str] = []
        sent = 0

        async def send(blocks: list[tuple[LessonBlock, list[str]]], complete: bool) -> None:
            nonlocal sent
            for block, says in blocks[sent:]:
                lines.put_nowait((block.id, " ".join(says) or block.heading or block.lines[0]))
            sent = len(blocks)
            await bus.publish(
                LessonBoardEvent(
                    event="lesson_board",
                    request_id=ctx.request_id,
                    lesson_id=plan.lesson_id,
                    index=index,
                    board=board_from(outline, blocks),
                    complete=complete,
                )
            )

        async def on_text(chunk: str) -> None:
            buffer.append(chunk)
            blocks = blocks_from(parse_partial("".join(buffer)), n, final=False)
            if len(blocks) > sent:
                await send(blocks, complete=False)

        try:
            try:
                completion = await self._gateway.stream(
                    "filler", self.board_messages(ctx, plan, index), on_text=on_text
                )
                ctx.record(completion)
                blocks = blocks_from(extract_object(completion.text), n, final=True)
            except (ValueError, json.JSONDecodeError, TuJieError) as error:
                ctx.notes.append(f"board {n} failed: {error}")
                blocks = []
            if len(blocks) < sent:  # never take back what was shown
                blocks = blocks_from(parse_partial("".join(buffer)), n, final=False)
            if not blocks:
                board = stand_in(outline, n)
                lines.put_nowait((board.blocks[0].id, board.beats[0].say))
                await bus.publish(
                    LessonBoardEvent(
                        event="lesson_board",
                        request_id=ctx.request_id,
                        lesson_id=plan.lesson_id,
                        index=index,
                        board=board,
                        complete=True,
                    )
                )
                return board
            await send(blocks, complete=True)
            return board_from(outline, blocks)
        finally:
            lines.put_nowait(None)

    async def _speak(
        self,
        ctx: RequestContext,
        bus: EventBus,
        plan: LessonPlanEvent,
        queues: list[asyncio.Queue[tuple[str, str] | None]],
    ) -> None:
        """Says the boards in order, one clip each, each line as soon as its block is written."""
        if not isinstance(self._tts, StreamingTts) or self._audio is None:
            ctx.notes.append("no streaming voice; the lesson is not spoken")
            return
        for outline, queue in zip(plan.boards, queues, strict=True):
            voice = EarlyVoice(
                ctx.request_id,
                bus,
                self._tts,
                self._audio,
                ctx.language,
                board_id=outline.id,
                shorten=False,
            )
            while (item := await queue.get()) is not None:
                voice.say(*item)
            clip = await voice.result()
            if clip is not None:
                await self._finish(ctx, bus, outline.id, clip)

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

    async def run(self, ctx: RequestContext, bus: EventBus) -> None:
        if ctx.fallback_used is not None and not ctx.published:
            # The orchestrator's text-card fallback restates the selection, which is what a
            # lesson must not do: fail honestly instead.
            raise SpecInvalidError("the lesson could not be planned")
        if ctx.source is None:
            raise SpecInvalidError("lesson ran before ingest")
        plan = await self._plan(ctx, bus)
        queues: list[asyncio.Queue[tuple[str, str] | None]] = [asyncio.Queue() for _ in plan.boards]
        writers = [
            asyncio.create_task(self._board(ctx, bus, plan, i, queues[i]))
            for i in range(len(plan.boards))
        ]
        speaker = asyncio.create_task(self._speak(ctx, bus, plan, queues))
        try:
            boards = await asyncio.gather(*writers)
            await speaker
        except BaseException:
            for task in (*writers, speaker):
                task.cancel()
            raise
        ctx.notes.append(
            f"lesson: {len(boards)} boards, {sum(len(b.blocks) for b in boards)} blocks"
        )


async def _ignore(_: str) -> None:
    return None
