"""Connects running requests to their WebSocket: events are queued until the app reads them.

It also keeps the context of recent requests, so a follow-up can reuse their Source.
"""

from __future__ import annotations

import asyncio
import uuid
from collections import OrderedDict

from tujie_agent.container import Container
from tujie_agent.contracts import ExplainRequest, FollowupRequest, StreamEvent
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.events import EventBus

TERMINAL = {"done", "error"}
KEEP_CONTEXTS = 64


class RequestHub:
    def __init__(self, container: Container) -> None:
        self._container = container
        self._queues: dict[str, asyncio.Queue[StreamEvent]] = {}
        self._contexts: OrderedDict[str, RequestContext] = OrderedDict()
        self._tasks: set[asyncio.Task[None]] = set()
        self._by_id: dict[str, asyncio.Task[None]] = {}

    def start(self, request: ExplainRequest) -> str:
        language = request.language_override or self._container.settings.default_language
        ctx = RequestContext(
            request_id=uuid.uuid4().hex, request=request, default_language=language
        )
        return self._launch(ctx)

    def start_followup(self, followup: FollowupRequest) -> str | None:
        """Runs the pipeline again on the Source of `followup.request_id`; None if it is unknown."""
        original = self._contexts.get(followup.request_id)
        if original is None:
            return None
        if followup.kind == "aside":
            return self._aside(original, followup)
        update: dict[str, object] = {}
        if followup.kind == "question":
            update["question"] = followup.question
        if followup.kind == "language":
            update["language_override"] = followup.language
        request = original.request.model_copy(update=update)
        source = original.source
        if source is not None and "question" in update:
            source = source.model_copy(update={"question": followup.question})
        language = followup.language or (
            original.route.language if original.route else original.default_language
        )
        ctx = RequestContext(
            request_id=uuid.uuid4().hex,
            request=request,
            default_language=language,
            followup=followup,
            previous_spec=original.spec,
            source=source,
            page_context=original.page_context,
        )
        return self._launch(ctx)

    def _aside(self, original: RequestContext, followup: FollowupRequest) -> str | None:
        """A question in the middle of a lesson: answered as a new board of that lesson while
        the lesson goes on writing and voicing its own boards (it is not stopped)."""
        root = original.root
        if root.lesson_plan is None:
            return None
        ctx = RequestContext(
            request_id=uuid.uuid4().hex,
            request=root.request.model_copy(update={"question": followup.question}),
            default_language=root.language,
            followup=followup,
            source=root.source,
            ocr_lines=root.ocr_lines,
            page_context=root.page_context,
            parent=root,
        )
        return self._launch(ctx, stop_others=False)

    def has(self, request_id: str) -> bool:
        return request_id in self._queues

    async def next_event(self, request_id: str) -> StreamEvent:
        event = await self._queues[request_id].get()
        if event.event in TERMINAL:
            self._queues.pop(request_id, None)
        return event

    def _launch(self, ctx: RequestContext, *, stop_others: bool = True) -> str:
        # One learner, one answer at a time: a new request stops the ones still running (a
        # lesson keeps writing boards and making its voice for minutes otherwise, and its CPU
        # use slows the new one's start).
        for running in list(self._tasks) if stop_others else []:
            running.cancel()
        queue: asyncio.Queue[StreamEvent] = asyncio.Queue()
        self._queues[ctx.request_id] = queue
        self._remember(ctx)

        bus = EventBus()

        async def enqueue(event: StreamEvent) -> None:
            await queue.put(event)

        bus.subscribe(enqueue)
        orchestrator = self._container.orchestrator_for(ctx.request)
        task = asyncio.create_task(orchestrator.run(ctx, bus))
        self._tasks.add(task)
        self._by_id[ctx.request_id] = task
        task.add_done_callback(self._tasks.discard)
        task.add_done_callback(lambda _: self._by_id.pop(ctx.request_id, None))
        return ctx.request_id

    def cancel(self, request_id: str) -> None:
        """Stops a request still running (the app closed its stream: the learner closed the
        board), so it stops writing boards and making voice."""
        task = self._by_id.get(request_id)
        if task is not None and not task.done():
            task.cancel()
        self._queues.pop(request_id, None)

    def _remember(self, ctx: RequestContext) -> None:
        self._contexts[ctx.request_id] = ctx
        while len(self._contexts) > KEEP_CONTEXTS:
            self._contexts.popitem(last=False)
