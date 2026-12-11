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
    GradeRequest,
    GradeResult,
    HealthResponse,
    Quiz,
    QuizBoard,
    QuizQuestion,
    QuizRequest,
    VoiceRequest,
    VoiceResult,
)
from tujie_agent.generated.events import (
    AudioEvent,
    Beat,
    BoardBlock,
    BoardMark,
    BoardOutline,
    BoardSketch,
    ClipSection,
    DoneEvent,
    ErrorEvent,
    GroundedWord,
    GroundingResult,
    LessonBlock,
    LessonBoard,
    LessonBoardEvent,
    LessonPlanEvent,
    RoutedEvent,
    ScriptEvent,
    ScriptSegment,
    SpecFinalEvent,
    SpecPartialEvent,
    TraceEvent,
    WordMark,
)
from tujie_agent.generated.events import (
    Part as SketchPart,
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
from tujie_agent.generated.visuals.code_trace import CodeTraceBody
from tujie_agent.generated.visuals.comparison import ComparisonBody
from tujie_agent.generated.visuals.concept_map import ConceptMapBody
from tujie_agent.generated.visuals.flow import FlowBody, FlowEdge
from tujie_agent.generated.visuals.formula import FormulaBody
from tujie_agent.generated.visuals.stepper import StepperBody
from tujie_agent.generated.visuals.table import TableBody
from tujie_agent.generated.visuals.text_card import TextCardBody
from tujie_agent.generated.visuals.timeline import TimelineBody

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
    | ScriptEvent
    | AudioEvent
    | TraceEvent
    | DoneEvent
    | ErrorEvent
    | LessonPlanEvent
    | LessonBoardEvent
)
Anchor = QuoteAnchor | CellAnchor | LinesAnchor

__all__ = [
    "PROTOCOL_VERSION",
    "Anchor",
    "AudioEvent",
    "Beat",
    "BoardBlock",
    "BoardMark",
    "BoardOutline",
    "BoardSketch",
    "Cell",
    "CellAnchor",
    "ClipSection",
    "CodeTraceBody",
    "ComparisonBody",
    "ConceptMapBody",
    "DoneEvent",
    "Element",
    "ErrorEvent",
    "ExplainAccepted",
    "ExplainRequest",
    "FlowBody",
    "FlowEdge",
    "FollowupRequest",
    "FormulaBody",
    "GlossaryEntry",
    "GlossaryResponse",
    "GradeRequest",
    "GradeResult",
    "GroundedWord",
    "GroundingResult",
    "HealthResponse",
    "Language",
    "LessonBlock",
    "LessonBoard",
    "LessonBoardEvent",
    "LessonPlanEvent",
    "LinesAnchor",
    "Quiz",
    "QuizBoard",
    "QuizQuestion",
    "QuizRequest",
    "QuoteAnchor",
    "Region",
    "RegionKind",
    "RoutedEvent",
    "ScriptEvent",
    "ScriptSegment",
    "SketchPart",
    "Source",
    "Spec",
    "SpecFinalEvent",
    "SpecPartialEvent",
    "StepperBody",
    "StreamEvent",
    "TableBody",
    "TextCardBody",
    "TimelineBody",
    "TraceEvent",
    "VisualTypeName",
    "VoiceRequest",
    "VoiceResult",
    "WordMark",
]
