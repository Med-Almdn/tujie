"""Composition root: the ONLY place that knows which concrete classes are used.

It reads Settings and wires adapters, registries, the gateway and the pipeline together.
Tests build the same container with fakes (see tests/conftest.py).
"""

from __future__ import annotations

import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass

from tujie_agent.adapters.models import OpenAICompatibleClient
from tujie_agent.adapters.storage import InMemoryAudio, InMemoryCache, InMemoryGlossary
from tujie_agent.anchors import build_anchor_registry
from tujie_agent.config import ModelChoice, Settings
from tujie_agent.gateway import (
    CostingClient,
    FallbackChain,
    ModelGateway,
    RetryingClient,
    TimeoutClient,
)
from tujie_agent.pipeline.errors import ConfigError
from tujie_agent.pipeline.orchestrator import Orchestrator
from tujie_agent.pipeline.steps import StepDeps, build_step_registry
from tujie_agent.ports.models import ModelClient, Role
from tujie_agent.ports.storage import AudioRepo, CacheRepo, GlossaryRepo
from tujie_agent.ports.voice import AsrEngine
from tujie_agent.readers import build_reader_registry
from tujie_agent.visuals import build_visual_registry

ClientFactory = Callable[[ModelChoice], ModelClient]


@dataclass
class Container:
    settings: Settings
    orchestrator: Orchestrator
    gateway: ModelGateway
    cache: CacheRepo
    glossary: GlossaryRepo
    audio: AudioRepo
    asr: AsrEngine | None = None
    """None until a real speech recogniser is wired in: POST /voice then answers 501."""


def real_client_factory(settings: Settings) -> ClientFactory:
    def build(choice: ModelChoice) -> ModelClient:
        provider = settings.providers[choice.provider]
        base_url = provider.base_url or os.environ.get(provider.base_url_env or "", "")
        api_key = os.environ.get(provider.api_key_env, "")
        if not base_url or not api_key:
            missing = provider.base_url_env if not base_url else provider.api_key_env
            raise ConfigError(f"{missing} is not set in .env (needed by {choice.provider})")
        return OpenAICompatibleClient(base_url=base_url, api_key=api_key, model=choice.model)

    return build


def build_gateway(settings: Settings, client_factory: ClientFactory) -> ModelGateway:
    prices = {model: (p[0], p[1]) for model, p in settings.prices_cny_per_million.items()}
    chains: dict[Role, FallbackChain] = {}
    for role, choices in settings.roles.items():
        clients: list[ModelClient] = [
            CostingClient(RetryingClient(TimeoutClient(client_factory(choice))), prices)
            for choice in choices
        ]
        chains[role] = FallbackChain(clients)
    return ModelGateway(chains, settings.timeouts_s)


def build_container(
    settings: Settings,
    *,
    client_factory: ClientFactory | None = None,
    lazy_models: bool = True,
    asr: AsrEngine | None = None,
) -> Container:
    visuals = build_visual_registry()
    unknown = set(settings.visuals.enabled) - visuals.keys()
    if unknown:
        raise ConfigError(f"visuals.enabled lists types with no agent module: {sorted(unknown)}")

    deps = StepDeps(
        readers=build_reader_registry(settings.limits.source_chars),
        anchors=build_anchor_registry(settings.grounding.fuzzy_threshold),
        visuals=visuals,
        enabled_visuals=frozenset(settings.visuals.enabled),
        max_ungrounded_ratio=settings.grounding.max_ungrounded_ratio,
        fixture_spec_path=(
            settings.resolve_path(settings.pipeline.fixture_spec)
            if settings.pipeline.fixture_spec
            else None
        ),
    )
    step_registry = build_step_registry()
    orchestrator = Orchestrator([step_registry.get(name)(deps) for name in settings.pipeline.steps])

    factory = client_factory or real_client_factory(settings)
    if lazy_models and client_factory is None:
        factory = _lazy(factory)
    gateway = build_gateway(settings, factory)

    return Container(
        settings=settings,
        orchestrator=orchestrator,
        gateway=gateway,
        cache=InMemoryCache(),
        glossary=InMemoryGlossary(),
        audio=InMemoryAudio(),
        asr=asr if settings.features.voice_input else None,
    )


def _lazy(factory: ClientFactory) -> ClientFactory:
    """Delays reading API keys until a model is first used, so the walking skeleton runs
    without keys."""

    class LazyClient:
        def __init__(self, choice: ModelChoice) -> None:
            self._choice = choice
            self._client: ModelClient | None = None

        @property
        def model(self) -> str:
            return self._choice.model

        def _get(self) -> ModelClient:
            if self._client is None:
                self._client = factory(self._choice)
            return self._client

        async def complete(self, messages, *, json_output, timeout_s):  # type: ignore[no-untyped-def]
            return await self._get().complete(
                messages, json_output=json_output, timeout_s=timeout_s
            )

        def stream(self, messages, *, timeout_s):  # type: ignore[no-untyped-def]
            return self._get().stream(messages, timeout_s=timeout_s)

    return LazyClient


def role_models(container: Container) -> Mapping[Role, list[str]]:
    return {role: container.gateway.models_for(role) for role in container.settings.roles}
