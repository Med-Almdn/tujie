"""Connects running requests to their WebSocket: events are queued until the app reads them."""

from __future__ import annotations

import asyncio
import uuid

from tujie_agent.container import Container
from tujie_agent.contracts import ExplainRequest, StreamEvent
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.events import EventBus

TERMINAL = {"done", "error"}


class RequestHub:
    def __init__(self, container: Container) -> None:
        self._container = container
        self._queues: dict[str, asyncio.Queue[StreamEvent]] = {}
        self._tasks: set[asyncio.Task[None]] = set()

    def start(self, request: ExplainRequest) -> str:
        request_id = uuid.uuid4().hex
        queue: asyncio.Queue[StreamEvent] = asyncio.Queue()
        self._queues[request_id] = queue

        bus = EventBus()

        async def enqueue(event: StreamEvent) -> None:
            await queue.put(event)

        bus.subscribe(enqueue)
        language = request.language_override or self._container.settings.default_language
        ctx = RequestContext(request_id=request_id, request=request, default_language=language)
        task = asyncio.create_task(self._container.orchestrator.run(ctx, bus))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return request_id

    def has(self, request_id: str) -> bool:
        return request_id in self._queues

    async def next_event(self, request_id: str) -> StreamEvent:
        event = await self._queues[request_id].get()
        if event.event in TERMINAL:
            self._queues.pop(request_id, None)
        return event
