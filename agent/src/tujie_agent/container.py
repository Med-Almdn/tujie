"""Composition root: the ONLY place that knows which concrete classes are used.

It reads Settings and wires adapters, registries, the gateway and the pipeline together.
Tests build the same container with fakes: `build_container(settings, client_factory=...,
adapters=Adapters(...))` (see tests/conftest.py), so no test needs the network or a key.
"""

from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from tujie_agent.adapters.models import (
    AnthropicMessagesClient,
    OpenAICompatibleClient,
    with_capabilities,
)
from tujie_agent.adapters.ocr import (
    PaddleLayoutDetector,
    PaddleOcrEngine,
    WindowsOcrEngine,
    ocr_available,
    windows_ocr_available,
)
from tujie_agent.adapters.storage import (
    InMemoryAudio,
    InMemoryCache,
    InMemoryGlossary,
    SqliteCache,
    SqliteDatabase,
    SqliteGlossary,
)
from tujie_agent.adapters.tls import tls
from tujie_agent.adapters.voice import (
    CosyVoiceTts,
    FallbackAsr,
    FallbackTts,
    GatewayTts,
    KokoroTts,
    QwenAsr,
    QwenTts,
    SenseVoiceAsr,
    TranscriptionAsr,
    WindowsTts,
    kokoro_available,
    sensevoice_available,
    windows_voices_available,
)
from tujie_agent.anchors import build_anchor_registry
from tujie_agent.config import ModelChoice, Settings
from tujie_agent.contracts import ExplainRequest
from tujie_agent.gateway import (
    CostingClient,
    FallbackChain,
    ModelGateway,
    ModelHealth,
    RetryingClient,
    TimeoutClient,
)
from tujie_agent.pipeline.errors import ConfigError, ModelUnavailableError
from tujie_agent.pipeline.fallback_card import TextCardFallback
from tujie_agent.pipeline.orchestrator import Orchestrator
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.steps import StepDeps, build_step_registry
from tujie_agent.ports.models import ModelClient, Role
from tujie_agent.ports.ocr import LayoutDetector, OcrEngine
from tujie_agent.ports.storage import AudioRepo, CacheRepo, GlossaryRepo
from tujie_agent.ports.voice import AsrEngine, TtsEngine
from tujie_agent.readers import build_reader_registry
from tujie_agent.runtime_models import RuntimeModels
from tujie_agent.visuals import build_visual_registry

log = logging.getLogger(__name__)

ClientFactory = Callable[[ModelChoice], ModelClient]


@dataclass
class Adapters:
    """The vendor adapters besides the models. None = not available (the feature degrades)."""

    ocr: OcrEngine | None = None
    layout: LayoutDetector | None = None
    tts: TtsEngine | None = None
    asr: AsrEngine | None = None


KEEPALIVE_S = 120.0  # httpx closes idle connections after 5 s by default: too soon to stay warm
WARM_TIMEOUT_S = 5.0


class ProviderConnections:
    """One HTTP client per model provider, shared by all its models, so every call reuses a warm
    connection. `warm()` opens them ahead of the first request (at startup, and when the app
    says a selection is coming) with a cheap GET /models: no tokens, no cost. It never raises:
    a provider without a key is skipped, one that fails is only logged."""

    def __init__(
        self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self._settings = settings
        self._transport = transport
        self._clients: dict[str, httpx.AsyncClient] = {}

    def client(self, provider: str) -> httpx.AsyncClient:
        if provider not in self._clients:
            self._clients[provider] = httpx.AsyncClient(
                verify=tls(),
                transport=self._transport,
                limits=httpx.Limits(keepalive_expiry=KEEPALIVE_S),
            )
        return self._clients[provider]

    def used(self) -> list[str]:
        """The providers that serve a role, in config order."""
        names = [choice.provider for chain in self._settings.roles.values() for choice in chain]
        return list(dict.fromkeys(names))

    async def warm(self) -> dict[str, str]:
        """provider -> "<ms> ms", "no key" or the error, for the log and the tests."""

        async def one(provider: str) -> tuple[str, str]:
            base_url, api_key = _provider_url_and_key(self._settings, provider)
            if not base_url or not api_key:
                return provider, "no key"
            started = time.perf_counter()
            try:
                await self.client(provider).get(
                    f"{base_url.rstrip('/')}/models",
                    headers=_auth_headers(self._settings, provider, api_key),
                    timeout=WARM_TIMEOUT_S,
                )
            except Exception as error:  # warming is best effort
                return provider, f"failed ({type(error).__name__})"
            return provider, f"{int((time.perf_counter() - started) * 1000)} ms"

        results = dict(await asyncio.gather(*(one(p) for p in self.used())))
        log.info("warmed model connections: %s", results)
        return results

    async def aclose(self) -> None:
        clients, self._clients = list(self._clients.values()), {}
        for client in clients:
            await client.aclose()


@dataclass
class Container:
    settings: Settings
    orchestrator: Orchestrator
    """Runs a selection: a box drawn on the screen, or selected text."""
    gateway: ModelGateway
    cache: CacheRepo
    glossary: GlossaryRepo
    audio: AudioRepo
    asr: AsrEngine | None = None
    """None when no speech recogniser is available: POST /voice then answers 501."""
    adapters: Adapters = field(default_factory=Adapters)
    runtime: RuntimeModels | None = None
    """The user's own models (Settings), swapped in while the agent runs."""
    connections: ProviderConnections | None = None
    """The shared provider connections; None when the models are fakes (tests)."""
    question_orchestrator: Orchestrator | None = None
    """Runs a typed question with nothing selected (`pipeline.question_profile`, the tutor's
    lesson); None: `orchestrator` runs every request."""

    def orchestrator_for(self, request: ExplainRequest) -> Orchestrator:
        """A selection (a picture or selected text) gets Ilias's explanation on the selection;
        a question alone gets the tutor's lesson."""
        selected = bool(request.crop_png_base64) or bool((request.clipboard_text or "").strip())
        if selected or self.question_orchestrator is None:
            return self.orchestrator
        return self.question_orchestrator

    async def warm(self) -> dict[str, str]:
        voice = getattr(self.adapters.tts, "warm", None)
        voice_task = asyncio.create_task(asyncio.to_thread(voice)) if callable(voice) else None
        results = await self.connections.warm() if self.connections is not None else {}
        if voice_task is not None:
            await voice_task
        return results

    async def aclose(self) -> None:
        if self.connections is not None:
            await self.connections.aclose()


def _auth_headers(settings: Settings, provider: str, api_key: str) -> dict[str, str]:
    if settings.providers[provider].api == "anthropic":
        return {"x-api-key": api_key, "anthropic-version": "2023-06-01"}
    return {"Authorization": f"Bearer {api_key}"}


def _provider_url_and_key(settings: Settings, provider_name: str) -> tuple[str, str]:
    provider = settings.providers[provider_name]
    base_url = os.environ.get(provider.base_url_env or "", "").strip() or provider.base_url or ""
    return base_url, os.environ.get(provider.api_key_env, "")


def real_client_factory(
    settings: Settings, connections: ProviderConnections | None = None
) -> ClientFactory:
    def build(choice: ModelChoice) -> ModelClient:
        base_url, api_key = _provider_url_and_key(settings, choice.provider)
        if not base_url or not api_key:
            provider = settings.providers[choice.provider]
            missing = provider.base_url_env if not base_url else provider.api_key_env
            raise ConfigError(f"{missing} is not set in .env (needed by {choice.provider})")
        http = connections.client(choice.provider) if connections is not None else None
        if settings.providers[choice.provider].api == "anthropic":
            return AnthropicMessagesClient(
                base_url=base_url, api_key=api_key, model=choice.model, http=http
            )
        return OpenAICompatibleClient(
            base_url=base_url, api_key=api_key, model=choice.model, http=http
        )

    return build


def real_adapters(settings: Settings) -> Adapters:
    """Real adapters for whatever is installed and has a key. Missing ones are logged, not fatal:
    the agent still explains clipboard text without OCR, and draws without voice."""
    adapters = Adapters()
    if settings.ocr.engine == "hybrid":
        if windows_ocr_available():
            adapters.ocr = WindowsOcrEngine()
        elif ocr_available():
            adapters.ocr = PaddleOcrEngine(settings.ocr.lang)
        if ocr_available() and settings.ocr.layout:
            layout = PaddleLayoutDetector(settings.ocr.layout_model)
            # Load and run it once now: the first run takes ~10 s, later ones ~2 s.
            threading.Thread(target=layout.warm_up, name="layout-load", daemon=True).start()
            adapters.layout = layout
        elif not ocr_available():
            log.warning("PaddleOCR is not installed (uv sync --extra ocr): no layout model")
        if adapters.ocr is None:
            log.warning("no OCR engine: clipboard text only")
    elif settings.ocr.engine == "windows":
        if windows_ocr_available():
            adapters.ocr = WindowsOcrEngine()
        else:
            log.warning("Windows OCR is not available (not Windows, or no OCR language)")
    elif settings.ocr.engine == "paddle":
        if ocr_available():
            adapters.ocr = PaddleOcrEngine(settings.ocr.lang)
            if settings.ocr.layout:
                adapters.layout = PaddleLayoutDetector(settings.ocr.layout_model)
        else:
            log.warning("PaddleOCR is not installed (uv sync --extra ocr): clipboard text only")
    voice = settings.voice
    base_url, api_key = _provider_url_and_key(settings, voice.provider)
    tts_url, tts_key = _provider_url_and_key(settings, voice.tts_provider or voice.provider)
    local = (
        WindowsTts(voice.windows_voices, voice.windows_rate)
        if voice.tts_engine in ("windows", "gateway", "qwen", "kokoro")
        and windows_voices_available()
        else None
    )
    cloud: TtsEngine | None = None
    if voice.tts_engine == "kokoro" and kokoro_available(voice.kokoro_dir):
        kokoro = KokoroTts(
            voice.kokoro_dir,
            voices={str(lang): sid for lang, sid in voice.kokoro_voices.items()},
            speed=voice.kokoro_speed,
            num_threads=voice.kokoro_threads,
        )
        # Load the model now, off the request path.
        threading.Thread(target=kokoro.warm_up, name="kokoro-load", daemon=True).start()
        cloud = kokoro  # "primary": the Windows voice backs it up below
    elif voice.tts_engine == "kokoro":
        log.warning("no Kokoro in %s: run scripts/download_kokoro.py", voice.kokoro_dir)
    if voice.tts_engine == "qwen" and tts_key and tts_url:
        cloud = QwenTts(
            base_url=tts_url,
            api_key=tts_key,
            model=voice.gateway_tts_model,
            voices=dict(voice.gateway_voices),
            timeout_s=voice.tts_timeout_s,
        )
    elif voice.tts_engine == "gateway" and tts_key and tts_url:
        cloud = GatewayTts(
            base_url=tts_url,
            api_key=tts_key,
            model=voice.gateway_tts_model,
            voices=dict(voice.gateway_voices),
            timeout_s=voice.tts_timeout_s,
        )
    if cloud is not None:
        adapters.tts = FallbackTts(cloud, local) if local else cloud
    elif voice.tts_engine in ("windows", "gateway", "qwen", "kokoro"):
        if voice.tts_engine in ("gateway", "qwen"):
            log.warning("no key for the %s voice: the Windows voice speaks", voice.tts_engine)
        adapters.tts = local
        if local is None:
            log.warning("no Windows voice is installed: narration is off")
    elif voice.tts_engine == "bailian" and api_key:
        adapters.tts = CosyVoiceTts(
            api_key=api_key,
            model=voice.tts_model,
            voices=dict(voice.voices),
            sample_rate=voice.sample_rate,
            timeout_s=voice.tts_timeout_s,
        )
    cloud_asr: AsrEngine | None = None
    if api_key and base_url and voice.asr_api in ("local", "transcriptions"):
        # With `local`, the transcription endpoint is the backup when SenseVoice fails.
        cloud_asr = TranscriptionAsr(
            base_url=base_url,
            api_key=api_key,
            model=voice.asr_model,
            timeout_s=voice.asr_timeout_s,
        )
    elif api_key and base_url:
        cloud_asr = QwenAsr(
            base_url=base_url,
            api_key=api_key,
            model=voice.asr_model,
            timeout_s=voice.asr_timeout_s,
        )
    if voice.asr_api == "local" and sensevoice_available(voice.sensevoice_dir):
        local_asr = SenseVoiceAsr(
            voice.sensevoice_dir, num_threads=voice.asr_threads, timeout_s=voice.asr_timeout_s
        )
        # Load the model now, off the request path: the first question is then as fast as any.
        threading.Thread(target=local_asr.warm_up, name="sensevoice-load", daemon=True).start()
        adapters.asr = FallbackAsr(local_asr, cloud_asr) if cloud_asr else local_asr
    else:
        if voice.asr_api == "local":
            log.warning(
                "no SenseVoice in %s (or no ffmpeg): run scripts/download_sensevoice.py",
                voice.sensevoice_dir,
            )
        adapters.asr = cloud_asr
    if adapters.asr is None:
        log.warning("no speech recogniser: voice input is off")
    return adapters


def build_gateway(settings: Settings, client_factory: ClientFactory) -> ModelGateway:
    prices = {model: (p[0], p[1]) for model, p in settings.prices_cny_per_million.items()}
    chains: dict[Role, FallbackChain] = {}
    health = ModelHealth(cooldown_s=settings.model_cooldown_s)  # shared: one outage, all roles
    for role, choices in settings.roles.items():
        first_token_s = settings.first_token_timeouts_s.get(role)
        # A timeout is not retried: the next model of the chain is tried instead (speed).
        clients: list[ModelClient] = [
            CostingClient(
                RetryingClient(
                    TimeoutClient(
                        with_capabilities(client_factory(choice), vision=choice.vision),
                        first_token_s,
                    ),
                    retry_timeouts=False,
                ),
                prices,
            )
            for choice in choices
        ]
        chains[role] = FallbackChain(clients, health)
    return ModelGateway(
        chains, settings.timeouts_s, settings.stream_timeouts_s, settings.hedge_after_s
    )


def _storage(settings: Settings) -> tuple[CacheRepo, GlossaryRepo]:
    path = settings.storage.sqlite_path
    if not path:
        return InMemoryCache(), InMemoryGlossary()
    db = SqliteDatabase(Path(path).expanduser())
    return SqliteCache(db), SqliteGlossary(db)


def build_container(
    settings: Settings,
    *,
    client_factory: ClientFactory | None = None,
    lazy_models: bool = True,
    adapters: Adapters | None = None,
) -> Container:
    visuals = build_visual_registry()
    unknown = set(settings.visuals.enabled) - visuals.keys()
    if unknown:
        raise ConfigError(f"visuals.enabled lists types with no agent module: {sorted(unknown)}")
    if "text_card" not in settings.visuals.enabled:
        raise ConfigError("visuals.enabled must include text_card: it is the fallback")

    connections = ProviderConnections(settings) if client_factory is None else None
    factory = client_factory or real_client_factory(settings, connections)
    if lazy_models and client_factory is None:
        factory = _lazy(factory)
    gateway = build_gateway(settings, factory)

    if adapters is None:
        tls()  # load the certificate store now, not on the event loop at the first request
    used = adapters if adapters is not None else real_adapters(settings)
    if not settings.features.voice_input:
        used = Adapters(ocr=used.ocr, layout=used.layout, tts=used.tts, asr=None)
    cache, glossary = _storage(settings)
    audio = InMemoryAudio()
    fixtures = settings.pipeline.fixtures_dir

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
        source_chars=settings.limits.source_chars,
        repair_budget_s=settings.limits.repair_budget_s,
        lesson_hook=settings.features.lesson_hook,
        lesson_prompts=settings.features.lesson_prompts,
        second_repair_budget_s=settings.limits.second_repair_budget_s,
        skip_router_for=frozenset(settings.routing.skip_router_for),
        router_budget_s=settings.routing.router_budget_s,
        fixtures_dir=settings.resolve_path(fixtures) if fixtures else None,
        gateway=gateway,
        prompts=PromptLibrary(
            fixtures_dir=settings.resolve_path(fixtures) if fixtures else None,
            version=settings.prompts.version,
            pinned=settings.prompts.pinned,
        ),
        # The filler is sent the selection's picture only if its first model can see it.
        crop_to_filler=settings.features.crop_to_filler and settings.roles["filler"][0].vision,
        filler_chooses_type=settings.features.filler_chooses_type,
        narration_in_fill=settings.features.narration_in_fill,
        hook_sees_images=settings.features.crop_to_filler and settings.roles["narrator"][0].vision,
        table_tour=settings.features.table_tour
        and settings.features.crop_to_filler
        and settings.roles["filler"][0].vision,
        ocr=used.ocr,
        layout=used.layout,
        tts=used.tts,
        audio=audio,
        glossary=glossary,
        cache=cache,
        # Windows voices are free; the price is CosyVoice's.
        tts_cny_per_10k_chars=(
            settings.voice.tts_cny_per_10k_chars
            if settings.voice.tts_engine in ("bailian", "gateway", "qwen")
            else 0.0
        ),
    )
    step_registry = build_step_registry()
    orchestrator = Orchestrator(
        [step_registry.get(name)(deps) for name in settings.pipeline.steps],
        fallback=TextCardFallback(deps.checker),
    )
    question_steps = settings.pipeline.question_steps
    question_orchestrator = (
        Orchestrator(
            [step_registry.get(name)(deps) for name in question_steps],
            fallback=TextCardFallback(deps.checker),
        )
        if question_steps is not None and question_steps != settings.pipeline.steps
        else None
    )

    return Container(
        settings=settings,
        orchestrator=orchestrator,
        question_orchestrator=question_orchestrator,
        gateway=gateway,
        cache=cache,
        glossary=glossary,
        audio=audio,
        asr=used.asr,
        adapters=used,
        runtime=RuntimeModels(gateway),
        connections=connections,
    )


def _lazy(factory: ClientFactory) -> ClientFactory:
    """Delays reading API keys until a model is first used, so the agent starts without keys."""

    class LazyClient:
        def __init__(self, choice: ModelChoice) -> None:
            self._choice = choice
            self._client: ModelClient | None = None

        @property
        def model(self) -> str:
            return self._choice.model

        def _get(self) -> ModelClient:
            if self._client is None:
                try:
                    self._client = factory(self._choice)
                except ConfigError as error:
                    # A missing key is an unavailable model: the gateway falls back, then the
                    # fallback policy shows a text card, and the trace says which key is missing.
                    raise ModelUnavailableError(error.message) from error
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
