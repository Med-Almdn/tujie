"""HTTP + WebSocket routes. No business logic here: it all lives in the pipeline.

Auth: every route but /health needs the token, in the `X-TuJie-Token` header, or in `?token=`
where the caller cannot set headers (the WebSocket and <audio> elements).
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import logging
import os
import re
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import StreamingResponse

from tujie_agent import __version__
from tujie_agent.api.hub import TERMINAL, RequestHub
from tujie_agent.container import Container
from tujie_agent.contracts import (
    PROTOCOL_VERSION,
    ExplainAccepted,
    ExplainRequest,
    FollowupRequest,
    GlossaryResponse,
    GradeRequest,
    GradeResult,
    HealthResponse,
    Quiz,
    QuizRequest,
    VoiceRequest,
    VoiceResult,
)
from tujie_agent.pipeline.errors import ConfigError, ModelTimeoutError, ModelUnavailableError
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.quiz import QuizMaker
from tujie_agent.runtime_models import (
    ALL_ROLES,
    ModelRuntime,
    RuntimeModels,
    RuntimeStatus,
    RuntimeTest,
    test_runtime,
)

log = logging.getLogger(__name__)

UNPROCESSABLE = 422  # Starlette renamed the constant; the number is stable


BYTE_RANGE = re.compile(r"bytes=(\d*)-(\d*)")


def clip_response(data: bytes, mime_type: str, range_header: str) -> Response:
    """A finished clip, whole or the byte range asked for: <audio> seeks with ranges (the voice
    picks a board up part-way after the learner's question was answered)."""
    headers = {"Cache-Control": "no-store", "Accept-Ranges": "bytes"}
    match = BYTE_RANGE.fullmatch(range_header.strip())
    if not match or not data or match.group(1) == match.group(2) == "":
        return Response(content=data, media_type=mime_type, headers=headers)
    first, last = match.groups()
    size = len(data)
    if first == "":  # the last N bytes
        start, end = max(size - int(last), 0), size - 1
    else:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
    if start >= size or start > end:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
    headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return Response(
        content=data[start : end + 1], status_code=206, media_type=mime_type, headers=headers
    )


def create_app(container: Container, token: str) -> FastAPI:
    warming: set[asyncio.Task[dict[str, str]]] = set()

    def warm_in_background() -> None:
        """Opens the model connections without delaying anything (never fails)."""
        task = asyncio.create_task(container.warm())
        warming.add(task)
        task.add_done_callback(warming.discard)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        warm_in_background()  # the first request then skips DNS + TCP + TLS to each provider
        yield
        for task in list(warming):
            task.cancel()
        await container.aclose()

    app = FastAPI(title="TuJie agent", version=__version__, lifespan=lifespan)
    hub = RequestHub(container)
    features = container.settings.features

    def valid(candidate: str) -> bool:
        return secrets.compare_digest(candidate.encode(), token.encode())

    def require_token(x_tujie_token: str = Header(default="")) -> None:
        if not valid(x_tujie_token):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "bad or missing X-TuJie-Token")

    def require_query_token(
        token_param: str = Query(default="", alias="token"),
        x_tujie_token: str = Header(default=""),
    ) -> None:
        if not (valid(token_param) or valid(x_tujie_token)):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "bad or missing token")

    def accepted(request_id: str) -> ExplainAccepted:
        return ExplainAccepted(request_id=request_id, stream_path=f"/stream/{request_id}")

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(status="ok", version=__version__, protocol_version=PROTOCOL_VERSION)

    @app.post("/warm", status_code=202, dependencies=[Depends(require_token)])
    async def warm() -> Response:
        """The app calls it when the hotkey is pressed: while the user drags a box, the model
        connections (idle ones are closed after a while) are opened again."""
        warm_in_background()
        return Response(status_code=202)

    @app.post("/explain", response_model=ExplainAccepted, dependencies=[Depends(require_token)])
    async def explain(request: ExplainRequest) -> ExplainAccepted:
        return accepted(hub.start(request))

    @app.post("/followup", response_model=ExplainAccepted, dependencies=[Depends(require_token)])
    async def followup(request: FollowupRequest) -> ExplainAccepted:
        if request.kind == "example" and not features.example_button:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "the Example button is turned off")
        if request.kind == "question" and not (request.question or "").strip():
            raise HTTPException(UNPROCESSABLE, "kind=question needs question")
        if request.kind == "language" and request.language is None:
            raise HTTPException(UNPROCESSABLE, "kind=language needs language")
        request_id = hub.start_followup(request)
        if request_id is None:
            # 409, not 404: the app reads 404 as "this agent has no /followup".
            raise HTTPException(status.HTTP_409_CONFLICT, "unknown or expired request_id")
        return accepted(request_id)

    @app.post("/voice", response_model=VoiceResult, dependencies=[Depends(require_token)])
    async def voice(request: VoiceRequest) -> VoiceResult:
        if container.asr is None:
            raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "voice input is not available")
        try:
            audio = base64.b64decode(request.audio_base64, validate=True)
        except (binascii.Error, ValueError) as error:
            raise HTTPException(UNPROCESSABLE, "bad audio_base64") from error
        if not audio:
            raise HTTPException(UNPROCESSABLE, "empty audio")
        try:
            text, language = await container.asr.transcribe(audio, request.mime_type)
        except ModelTimeoutError as error:
            raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, error.message) from error
        except ModelUnavailableError as error:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, error.message) from error
        log.info("voice: %d bytes of %s -> %d chars", len(audio), request.mime_type, len(text))
        if os.environ.get("TUJIE_DEBUG_VOICE"):
            # Keeps the last recording, to hear what the microphone gave.
            (Path.home() / ".tujie" / f"last_voice.{request.mime_type.split('/')[-1]}").write_bytes(
                audio
            )
        return VoiceResult(text=text, language=language)

    runtime = container.runtime or RuntimeModels(container.gateway)
    quizzes = QuizMaker(container.gateway, PromptLibrary())

    @app.post("/quiz", response_model=Quiz, dependencies=[Depends(require_token)])
    async def quiz(request: QuizRequest) -> Quiz:
        """A few questions that check a finished lesson was understood."""
        try:
            return await quizzes.quiz(request)
        except ModelTimeoutError as error:
            raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, error.message) from error
        except ModelUnavailableError as error:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, error.message) from error

    @app.post("/quiz/grade", response_model=GradeResult, dependencies=[Depends(require_token)])
    async def grade(request: GradeRequest) -> GradeResult:
        """A learner's own words, judged against the question's model answer."""
        if not request.answer.strip():
            raise HTTPException(UNPROCESSABLE, "empty answer")
        try:
            return await quizzes.grade(request)
        except ModelTimeoutError as error:
            raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, error.message) from error
        except ModelUnavailableError as error:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, error.message) from error

    def runtime_status() -> RuntimeStatus:
        gateway = container.gateway
        models = {r: gateway.models_for(r) for r in ALL_ROLES if gateway.has(r)}
        return RuntimeStatus(mode=runtime.mode, models=models)

    @app.put("/runtime/models", response_model=RuntimeStatus, dependencies=[Depends(require_token)])
    async def set_models(request: ModelRuntime) -> RuntimeStatus:
        """The user's model choice from Settings: their own API, a local model, or the default."""
        try:
            runtime.apply(request)
        except ConfigError as error:
            raise HTTPException(UNPROCESSABLE, error.message) from error
        return runtime_status()

    @app.get("/runtime/models", response_model=RuntimeStatus, dependencies=[Depends(require_token)])
    async def get_models() -> RuntimeStatus:
        return runtime_status()

    @app.post(
        "/runtime/models/test", response_model=RuntimeTest, dependencies=[Depends(require_token)]
    )
    async def check_models(request: ModelRuntime) -> RuntimeTest:
        """Checks an address, key and model before the user saves them."""
        return await test_runtime(request)

    @app.get(
        "/document/{document_id}/glossary",
        response_model=GlossaryResponse,
        dependencies=[Depends(require_token)],
    )
    async def glossary(document_id: str) -> GlossaryResponse:
        if not features.glossary:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "the glossary is turned off")
        return GlossaryResponse(
            document_id=document_id, entries=container.glossary.list(document_id)
        )

    @app.get("/audio/{audio_id}", dependencies=[Depends(require_query_token)])
    async def audio(
        audio_id: str, range_header: str = Header(default="", alias="Range")
    ) -> Response:
        # A clip still being made is sent as it arrives, so the voice starts early.
        live = container.audio.live(audio_id)
        if live is not None:
            chunks, mime_type = live
            return StreamingResponse(
                chunks, media_type=mime_type, headers={"Cache-Control": "no-store"}
            )
        clip = container.audio.get(audio_id)
        if clip is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown audio")
        data, mime_type = clip
        return clip_response(data, mime_type, range_header)

    @app.websocket("/stream/{request_id}")
    async def stream(websocket: WebSocket, request_id: str) -> None:
        if not valid(websocket.query_params.get("token", "")):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        if not hub.has(request_id):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="unknown request")
            return
        await websocket.accept()
        try:
            while True:
                event = await hub.next_event(request_id)
                await websocket.send_text(event.model_dump_json(by_alias=True))
                if event.event in TERMINAL:
                    break
        except WebSocketDisconnect:
            hub.cancel(request_id)
            return
        await websocket.close()

    return app
