from __future__ import annotations

import time
from dataclasses import dataclass, field

from tujie_agent.contracts import (
    ExplainRequest,
    FollowupRequest,
    GroundingResult,
    Language,
    Source,
    Spec,
    VisualTypeName,
)


@dataclass
class Route:
    visual_type: VisualTypeName
    language: Language
    level: str = "standard"
    main_region: str | None = None
    needs_vision: bool = False
    reason: str = ""


@dataclass
class RequestContext:
    """Shared state of one request. Steps read and write it; they never call each other."""

    request_id: str
    request: ExplainRequest
    default_language: Language = "zh"
    followup: FollowupRequest | None = None
    """Set when this request follows up an earlier one (Example, a question, a language switch)."""
    source: Source | None = None
    route: Route | None = None
    spec: Spec | None = None
    grounding: list[GroundingResult] = field(default_factory=list)
    cost_cny: float = 0.0
    started_at: float = field(default_factory=time.perf_counter)
    finished: bool = False

    def elapsed_ms(self) -> int:
        return int((time.perf_counter() - self.started_at) * 1000)
