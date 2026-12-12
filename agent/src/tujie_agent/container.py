"""Composition root: the ONLY place that knows which concrete classes are used.

It reads Settings and wires adapters, registries, the gateway and the pipeline together.
Tests build the same container with fakes: `build_container(settings, client_factory=...,
adapters=Adapters(...))` (see tests/conftest.py), so no test needs the network or a key.
"""

from __future__ import annotations

import logging
import os
import threading
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path

from tujie_agent.adapters.models import AnthropicMessagesClient, OpenAICompatibleClient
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
from tujie_agent.gateway import (
    CostingClient,
    FallbackChain,
    ModelGateway,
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


@dataclass
class Container:
    settings: Settings
    orchestrator: Orchestrator
    gateway: ModelGateway
    cache: CacheRepo
    glossary: GlossaryRepo
    audio: AudioRepo
    asr: AsrEngine | None = None
    """None when no speech recogniser is available: POST /voice then answers 501."""
    adapters: Adapters = field(default_factory=Adapters)
    runtime: RuntimeModels | None = None
    """The user's own models (Settings), swapped in while the agent runs."""


def _provider_url_and_key(settings: Settings, provider_name: str) -> tuple[str, str]:
    provider = settings.providers[provider_name]
    base_url = os.environ.get(provider.base_url_env or "", "").strip() or provider.base_url or ""
    return base_url, os.environ.get(provider.api_key_env, "")


def real_client_factory(settings: Settings) -> ClientFactory:
    def build(choice: ModelChoice) -> ModelClient:
        base_url, api_key = _provider_url_and_key(settings, choice.provider)
        if not base_url or not api_key:
            provider = settings.providers[choice.provider]
            missing = provider.base_url_env if not base_url else provider.api_key_env
            raise ConfigError(f"{missing} is not set in .env (needed by {choice.provider})")
        if settings.providers[choice.provider].api == "anthropic":
            return AnthropicMessagesClient(base_url=base_url, api_key=api_key, model=choice.model)
        return OpenAICompatibleClient(base_url=base_url, api_key=api_key, model=choice.model)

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
    for role, choices in settings.roles.items():
        clients: list[ModelClient] = [
            CostingClient(RetryingClient(TimeoutClient(client_factory(choice))), prices)
            for choice in choices
        ]
        chains[role] = FallbackChain(clients)
    return ModelGateway(chains, settings.timeouts_s, settings.stream_timeouts_s)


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

    factory = client_factory or real_client_factory(settings)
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
        fixtures_dir=settings.resolve_path(fixtures) if fixtures else None,
        gateway=gateway,
        prompts=PromptLibrary(fixtures_dir=settings.resolve_path(fixtures) if fixtures else None),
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

    return Container(
        settings=settings,
        orchestrator=orchestrator,
        gateway=gateway,
        cache=cache,
        glossary=glossary,
        audio=audio,
        asr=used.asr,
        adapters=used,
        runtime=RuntimeModels(gateway),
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
