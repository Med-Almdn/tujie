"""Settings: config.yaml (behaviour) + environment / .env (secrets), validated at startup."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field, model_validator

from tujie_agent.ports.models import Role

AGENT_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = AGENT_DIR.parent


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ServerSettings(_Strict):
    host: str = "127.0.0.1"
    port: int = 8765


class PipelineSettings(_Strict):
    steps: list[str]
    fixture_spec: str | None = None


class Features(_Strict):
    voice_input: bool = True
    example_button: bool = True
    glossary: bool = True
    trace_panel: bool = True


class VisualSettings(_Strict):
    enabled: list[str]


class GroundingSettings(_Strict):
    fuzzy_threshold: int = Field(90, ge=50, le=100)
    max_ungrounded_ratio: float = Field(0.2, ge=0, le=1)


class Limits(_Strict):
    source_chars: int = 1500


class ProviderSettings(_Strict):
    base_url: str | None = None
    base_url_env: str | None = None
    api_key_env: str

    @model_validator(mode="after")
    def _one_url(self) -> ProviderSettings:
        if (self.base_url is None) == (self.base_url_env is None):
            raise ValueError("set exactly one of base_url or base_url_env")
        return self


class ModelChoice(_Strict):
    provider: str
    model: str


class Settings(_Strict):
    server: ServerSettings = ServerSettings()
    pipeline: PipelineSettings
    features: Features = Features()
    visuals: VisualSettings
    default_language: Literal["zh", "en"] = "zh"
    grounding: GroundingSettings = GroundingSettings()
    limits: Limits = Limits()
    timeouts_s: dict[Role, float]
    providers: dict[str, ProviderSettings]
    roles: dict[Role, list[ModelChoice]]
    prices_cny_per_million: dict[str, tuple[float, float]] = {}

    @model_validator(mode="after")
    def _roles_use_known_providers(self) -> Settings:
        for role, chain in self.roles.items():
            if not chain:
                raise ValueError(f"role '{role}' has no models")
            for choice in chain:
                if choice.provider not in self.providers:
                    raise ValueError(f"role '{role}' uses unknown provider '{choice.provider}'")
            if role not in self.timeouts_s:
                raise ValueError(f"role '{role}' has no timeout in timeouts_s")
        return self

    def resolve_path(self, value: str) -> Path:
        path = Path(value)
        return path if path.is_absolute() else (AGENT_DIR / path).resolve()


def load_settings(path: Path | None = None) -> Settings:
    load_dotenv(REPO_DIR / ".env")
    config_path = path or Path(os.environ.get("TUJIE_CONFIG", AGENT_DIR / "config.yaml"))
    with open(config_path, encoding="utf-8") as handle:
        return Settings.model_validate(yaml.safe_load(handle))
