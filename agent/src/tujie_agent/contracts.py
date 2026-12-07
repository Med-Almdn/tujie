"""The one place the agent imports contract models from.

Everything re-exported here is generated from ../contracts by `scripts/codegen.py`.
To change a type, change the JSON schema and re-run codegen; never edit generated/.
"""

from typing import Literal

from tujie_agent.generated.api import (
    ExplainAccepted,
    ExplainRequest,
    FollowupRequest,
    GlossaryResponse,
    HealthResponse,
    VoiceRequest,
    VoiceResult,
)
from tujie_agent.generated.events import (
    AudioEvent,
    DoneEvent,
    ErrorEvent,
    GroundingResult,
    RoutedEvent,
    SpecFinalEvent,
    SpecPartialEvent,
    TraceEvent,
)
from tujie_agent.generated.source import Cell, Region, Source
from tujie_agent.generated.spec import (
    CellAnchor,
    Element,
    GlossaryEntry,
    LinesAnchor,
    QuoteAnchor,
    Spec,
)
from tujie_agent.generated.visuals.flow import FlowBody, FlowEdge
from tujie_agent.generated.visuals.text_card import TextCardBody

PROTOCOL_VERSION = 1

# Codegen inlines these enums into the models; named aliases are kept here for type hints.
# tests/test_wiring.py fails if they ever drift from contracts/common.json.
Language = Literal["zh", "en"]
RegionKind = Literal["text", "formula", "table", "code", "figure"]
VisualTypeName = Literal[
    "flow",
    "formula",
    "stepper",
    "concept_map",
    "timeline",
    "comparison",
    "table",
    "code_trace",
    "text_card",
]

StreamEvent = (
    RoutedEvent
    | SpecPartialEvent
    | SpecFinalEvent
    | AudioEvent
    | TraceEvent
    | DoneEvent
    | ErrorEvent
)
Anchor = QuoteAnchor | CellAnchor | LinesAnchor

__all__ = [
    "PROTOCOL_VERSION",
    "Anchor",
    "AudioEvent",
    "Cell",
    "CellAnchor",
    "DoneEvent",
    "Element",
    "ErrorEvent",
    "ExplainAccepted",
    "ExplainRequest",
    "FlowBody",
    "FlowEdge",
    "FollowupRequest",
    "GlossaryEntry",
    "GlossaryResponse",
    "GroundingResult",
    "HealthResponse",
    "Language",
    "LinesAnchor",
    "QuoteAnchor",
    "Region",
    "RegionKind",
    "RoutedEvent",
    "Source",
    "Spec",
    "SpecFinalEvent",
    "SpecPartialEvent",
    "StreamEvent",
    "TextCardBody",
    "TraceEvent",
    "VisualTypeName",
    "VoiceRequest",
    "VoiceResult",
]
