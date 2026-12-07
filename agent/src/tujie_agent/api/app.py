"""HTTP + WebSocket routes. No business logic here: it all lives in the pipeline."""

from __future__ import annotations

import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect, status

from tujie_agent import __version__
from tujie_agent.api.hub import TERMINAL, RequestHub
from tujie_agent.container import Container
from tujie_agent.contracts import PROTOCOL_VERSION, ExplainAccepted, ExplainRequest, HealthResponse


def create_app(container: Container, token: str) -> FastAPI:
    app = FastAPI(title="TuJie agent", version=__version__)
    hub = RequestHub(container)

    def require_token(x_tujie_token: str = Header(default="")) -> None:
        if not secrets.compare_digest(x_tujie_token, token):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "bad or missing X-TuJie-Token")

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(status="ok", version=__version__, protocol_version=PROTOCOL_VERSION)

    @app.post("/explain", response_model=ExplainAccepted, dependencies=[Depends(require_token)])
    async def explain(request: ExplainRequest) -> ExplainAccepted:
        request_id = hub.start(request)
        return ExplainAccepted(request_id=request_id, stream_path=f"/stream/{request_id}")

    @app.websocket("/stream/{request_id}")
    async def stream(websocket: WebSocket, request_id: str) -> None:
        if not secrets.compare_digest(websocket.query_params.get("token", ""), token):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        if not hub.has(request_id):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="unknown request")
            return
        await websocket.accept()
        try:
            while True:
                event = await hub.next_event(request_id)
                await websocket.send_text(event.model_dump_json())
                if event.event in TERMINAL:
                    break
        except WebSocketDisconnect:
            return
        await websocket.close()

    return app
