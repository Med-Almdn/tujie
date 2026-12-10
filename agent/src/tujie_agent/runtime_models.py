"""The user's own models, chosen in the app's Settings: a cloud API (their key) or a local model
(Ollama, LM Studio: text only). They replace config.yaml's model set while the agent runs;
`default` puts config.yaml's back."""

from __future__ import annotations

import time
from typing import Literal

from pydantic import BaseModel, Field

from tujie_agent.adapters.models import OpenAICompatibleClient
from tujie_agent.gateway import (
    CostingClient,
    FallbackChain,
    ModelGateway,
    RetryingClient,
    TimeoutClient,
)
from tujie_agent.pipeline.errors import ConfigError, ModelTimeoutError, ModelUnavailableError
from tujie_agent.ports.models import Message, ModelClient, Role

TEXT_ROLES: tuple[Role, ...] = ("router", "filler", "narrator", "planner")
ALL_ROLES: tuple[Role, ...] = (*TEXT_ROLES, "vision")
LOCAL_URL = "http://127.0.0.1:11434/v1"  # Ollama's OpenAI-compatible endpoint
# A local model on a laptop CPU/GPU is several times slower than a cloud one.
LOCAL_SLOWDOWN = 4.0


class ModelRuntime(BaseModel):
    mode: Literal["default", "cloud", "local"]
    base_url: str | None = Field(default=None, max_length=500)
    api_key: str | None = Field(default=None, max_length=500)
    text_model: str | None = Field(default=None, max_length=200)
    vision_model: str | None = Field(default=None, max_length=200)
    """Cloud only: reads charts, formulas and the page around the selection. Local is text only."""


class RuntimeStatus(BaseModel):
    mode: Literal["default", "cloud", "local"]
    models: dict[str, list[str]]


class RuntimeTest(BaseModel):
    ok: bool
    ms: int
    message: str


def _client(runtime: ModelRuntime, model: str) -> ModelClient:
    base_url = (runtime.base_url or (LOCAL_URL if runtime.mode == "local" else "")).strip()
    if not base_url:
        raise ConfigError("the API address is missing")
    if not model.strip():
        raise ConfigError("the model name is missing")
    # Local servers ignore the key, but the header must not be empty.
    key = (runtime.api_key or "").strip() or ("local" if runtime.mode == "local" else "")
    if not key:
        raise ConfigError("the API key is missing")
    return OpenAICompatibleClient(base_url=base_url, api_key=key, model=model.strip())


def chains_for(runtime: ModelRuntime) -> dict[Role, FallbackChain]:
    """One model per role: the text model for router, filler and narrator; the vision model
    (cloud only, when given) for vision."""
    text = _client(runtime, runtime.text_model or "")

    def wrap(client: ModelClient) -> ModelClient:
        return CostingClient(RetryingClient(TimeoutClient(client)), {})

    chains: dict[Role, FallbackChain] = {role: FallbackChain([wrap(text)]) for role in TEXT_ROLES}
    if runtime.mode == "cloud" and (runtime.vision_model or "").strip():
        chains["vision"] = FallbackChain([wrap(_client(runtime, runtime.vision_model or ""))])
    return chains


class RuntimeModels:
    """Holds config.yaml's models so `default` can put them back."""

    def __init__(self, gateway: ModelGateway) -> None:
        self._gateway = gateway
        self._default = gateway.snapshot()
        self.mode: Literal["default", "cloud", "local"] = "default"

    def apply(self, runtime: ModelRuntime) -> None:
        if runtime.mode == "default":
            self._gateway.replace(*self._default)
        else:
            chains = chains_for(runtime)
            _, timeouts, streams = self._default
            if runtime.mode == "local":
                timeouts = {role: t * LOCAL_SLOWDOWN for role, t in timeouts.items()}
                streams = {role: t * LOCAL_SLOWDOWN for role, t in streams.items()}
            self._gateway.replace(chains, timeouts, streams)
        self.mode = runtime.mode


async def test_runtime(runtime: ModelRuntime, timeout_s: float = 20.0) -> RuntimeTest:
    """Asks the text model for one word, to check the address, key and model name."""
    started = time.perf_counter()
    try:
        client = _client(runtime, runtime.text_model or "")
        await client.complete(
            [Message(role="user", content="Reply with exactly: OK")],
            json_output=False,
            timeout_s=timeout_s,
        )
    except ConfigError as error:
        return RuntimeTest(ok=False, ms=0, message=error.message)
    except (ModelUnavailableError, ModelTimeoutError) as error:
        ms = int((time.perf_counter() - started) * 1000)
        return RuntimeTest(ok=False, ms=ms, message=str(error)[:300])
    ms = int((time.perf_counter() - started) * 1000)
    return RuntimeTest(ok=True, ms=ms, message="connected")
