# Generated from contracts/ by scripts/codegen.py. Do not edit.

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel

from . import common
from . import source as source_1
from . import spec as spec_1


class RoutedEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["routed"]
    request_id: str
    protocol_version: Literal[1]
    visual_type: Literal[
        "flow",
        "formula",
        "stepper",
        "concept_map",
        "timeline",
        "comparison",
        "table",
        "code_trace",
        "text_card",
        "figure",
    ] = Field(..., title="VisualTypeName")
    language: Literal["zh", "en"] = Field(..., title="Language")


class SpecPartialEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["spec_partial"]
    request_id: str
    spec: dict[str, Any]
    """
    The spec as parsed so far; may be incomplete.
    """


class Lesson(BaseModel):
    """
    The explanation's opening: the one-sentence intuition, then one concrete analogy, both in the spec's language and grounded in the selection's meaning.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    hook: str
    """
    The core idea in one plain sentence (at most about 16 words, or 30 Chinese characters).
    """
    analogy: str | None = None
    """
    One everyday comparison that makes the idea click (at most about 20 words). Empty when no honest analogy fits.
    """


class Motion(BaseModel):
    """
    The one visual action that plays while a segment is spoken. The app animates it on the voice clock; the model only picks the action and its targets.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    action: Literal[
        "show", "focus", "flow", "callout", "transform", "compare", "count", "trace"
    ]
    """
    show: draw the targets in. focus: dim the rest, glow the targets. flow: a pulse travels from targets[0] to targets[1] along their edge. callout: a label slides out from targets[0]. transform: targets[0] morphs into targets[1]. compare: the targets slide side by side, `label` names the difference. count: targets[0]'s number counts up. trace: a chart line or figure part draws itself and its key point pulses.
    """
    targets: list[common.ElementId] = Field(..., max_length=3, min_length=1)
    label: str | None = None
    """
    Short text the action shows (a callout's words, a compare's difference): at most about 6 words, or 12 Chinese characters.
    """


class Box(RootModel[list[int]]):
    root: list[int] = Field(..., max_length=4, min_length=4)


class GroundedWord(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    text: str
    box: list[int] = Field(..., max_length=4, min_length=4)


class WordMark(BaseModel):
    """
    When one spoken word starts in an audio clip, and where it is in the clip's text.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    ms: int = Field(..., ge=0)
    """
    Start of the word in the clip, in milliseconds.
    """
    start: int = Field(..., ge=0)
    """
    First character of the word in the spoken text (the segment's read or say).
    """
    end: int = Field(..., ge=0)
    """
    One past its last character.
    """
    words: list[int] | None = []
    """
    For a read clip: the indexes of the segment's on-screen words this spoken word covers.
    """


class ClipSection(BaseModel):
    """
    Where the explanation of one element starts inside a clip that explains several.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    ms: int = Field(..., ge=0)
    """
    Start of this element's part of the clip, in milliseconds.
    """


class BoardMark(BaseModel):
    """
    A highlighter stroke over words of one of the block's lines.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    text: str
    """
    The highlighted words, exactly as they appear in one of the lines.
    """
    color: Literal["yellow", "green", "orange", "blue", "pink"]


class Part(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    symbol: str
    """
    The symbol in LaTeX, as in the formula.
    """
    meaning: str


class Curve(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    expr: str
    """
    In x: numbers, + - * / ^, parentheses, sin cos tan exp ln log sqrt abs, pi, e. E.g. 0.5*x^2 - 1.
    """
    label: str | None = None


class Point(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    name: str
    x: float
    y: float
    label: str | None = None
    """
    Written beside the point; the name when absent, nothing when empty.
    """


class Segment(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    from_: str = Field(..., alias="from")
    to: str
    label: str | None = None
    style: Literal["line", "arrow", "dashed"] | None = "line"


class Polygon(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    points: list[str]
    color: Literal["yellow", "green", "orange", "blue", "pink"] | None = None


class Circle(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    center: str
    radius: float
    label: str | None = None


class Angle(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    at: str
    from_: str = Field(..., alias="from")
    to: str
    label: str | None = None
    right: bool | None = False
    """
    Drawn as a small square.
    """


class Pointer(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    quote: str
    label: str
    box: list[int] | None = Field(None, max_length=4, min_length=4)


class Pair(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    idea: str
    like: str


class Node(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    id: str
    """
    Short and unique, used by edges.
    """
    label: str
    """
    Written in the node, at most 3 English words or 6 Chinese characters.
    """
    col: int | None = None
    """
    Grid column, 0 at the left. Without col and row the nodes are laid out from the edges.
    """
    row: int | None = None
    """
    Grid row, 0 at the top.
    """
    shape: Literal["box", "circle"] | None = "box"
    """
    circle for the nodes of a graph or tree (short labels: A, B, 3), box for steps, parts and layers.
    """
    color: Literal["yellow", "green", "orange", "blue", "pink"] | None = None
    """
    Fills the node: what the narration is pointing at (the start, the current node, the result).
    """


class Edge(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    from_: str = Field(..., alias="from")
    """
    A node's id.
    """
    to: str
    """
    A node's id.
    """
    label: str | None = None
    """
    Written beside the edge: a weight, a message, what flows along it.
    """
    style: Literal["arrow", "line", "dashed"] | None = "arrow"
    """
    arrow: directed; line: undirected (a graph's edge); dashed: optional, skipped or back.
    """
    color: Literal["yellow", "green", "orange", "blue", "pink"] | None = None
    """
    Draws the edge in colour: a chosen path, the edge being used.
    """


class BoardSketch(BaseModel):
    """
    A small hand-drawn visual: cross = four labelled arrows from a centre (forces, directions); chain = a → b → c; cycle = items in a loop; split = one centre branching to items; table = a few rows of cells; formula = one formula typeset, with its symbols labelled; bars = a few quantities as bars; timeline = events on a dated line; compare = two things side by side; code = a few lines of code with the key ones lit. plot = curves y = f(x) on axes, with points and lines (tangents, secants); figure = geometry drawn to scale: points, segments, arrows (vectors), polygons, circles, angle marks; trace = a few lines of code beside a table of the variables' values, step by step. screen_crop = a piece of the user's own selection, cut out by the agent, with arrows from labels to the words they explain; analogy = "think of it like...": the idea beside a familiar thing, part matched to part; graph = boxes or circles joined by arrows (a pipeline, an architecture, a network, a tree, a state machine, a graph an algorithm walks), laid out on a small grid.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    kind: Literal[
        "cross",
        "chain",
        "cycle",
        "split",
        "table",
        "formula",
        "bars",
        "timeline",
        "compare",
        "code",
        "plot",
        "figure",
        "trace",
        "screen_crop",
        "analogy",
        "graph",
    ]
    items: list[str] | None = []
    """
    chain, cycle, split, bars, timeline: the labels, in order.
    """
    center: str | None = None
    """
    split and cross: the label in the middle (optional for cross).
    """
    up: str | None = None
    down: str | None = None
    left: str | None = None
    """
    cross: the left arrow. compare: the left column's title.
    """
    right: str | None = None
    """
    cross: the right arrow. compare: the right column's title.
    """
    rows: list[list[str]] | None = []
    """
    table: the rows, the first one is the header. compare: [left, right] pairs, one per point. trace: the header (the variables, the first column the line or step) then one row per step.
    """
    formula: str | None = None
    """
    formula: the formula in LaTeX, e.g. rac{a}{b} = c^2.
    """
    parts: list[Part] | None = Field([], validate_default=True)
    """
    formula: its symbols and what each means.
    """
    values: list[float] | None = []
    """
    bars: one number per item.
    """
    unit: str | None = None
    """
    bars: the unit of the values (%, kg, ¥…).
    """
    dates: list[str] | None = []
    """
    timeline: one date or step label per item.
    """
    code: str | None = None
    """
    code, trace: up to 8 lines, newline-separated.
    """
    language: str | None = None
    """
    code: the programming language.
    """
    focus: list[int] | None = []
    """
    code: the 1-based lines to light up.
    """
    curves: list[Curve] | None = Field([], validate_default=True)
    """
    plot: the functions of x to draw, at most 3.
    """
    x_range: list[float] | None = Field(None, max_length=2, min_length=2)
    """
    plot: [min, max] of x.
    """
    y_range: list[float] | None = Field(None, max_length=2, min_length=2)
    """
    plot: [min, max] of y; from the curves when absent.
    """
    x_label: str | None = None
    """
    plot: the x axis.
    """
    y_label: str | None = None
    """
    plot: the y axis.
    """
    points: list[Point] | None = Field([], validate_default=True)
    """
    plot, figure: named points, in the plot's or the figure's coordinates.
    """
    segments: list[Segment] | None = Field([], validate_default=True)
    """
    plot, figure: lines between two named points.
    """
    polygons: list[Polygon] | None = Field([], validate_default=True)
    """
    figure: shapes through named points, lightly shaded.
    """
    circles: list[Circle] | None = Field([], validate_default=True)
    """
    figure: circles around a named point.
    """
    angles: list[Angle] | None = Field([], validate_default=True)
    """
    figure: the angle at a named point between two others.
    """
    image: str | None = None
    """
    screen_crop: the cut-out piece of the selection, a data:image/png;base64 URL. Set by the agent, never by a model.
    """
    image_size: list[int] | None = Field(None, max_length=2, min_length=2)
    """
    screen_crop: [width, height] of the image in pixels.
    """
    pointers: list[Pointer] | None = Field([], validate_default=True)
    """
    screen_crop: what to point at. The model gives the quote (words exactly as on screen) and the label; the agent finds the words and sets the box (pixels of the image).
    """
    idea: str | None = None
    """
    analogy: the idea being explained, in a few words.
    """
    like: str | None = None
    """
    analogy: the familiar thing it is like.
    """
    pairs: list[Pair] | None = Field([], validate_default=True)
    """
    analogy: each part of the idea matched to its part in the familiar thing.
    """
    nodes: list[Node] | None = Field([], validate_default=True)
    """
    graph: the boxes or circles, each placed on a small grid (col 0-4 left to right, row 0-3 top to bottom).
    """
    edges: list[Edge] | None = Field([], validate_default=True)
    """
    graph: the connections between nodes.
    """


class BoardBlock(BaseModel):
    """
    What is written on the dark board for one element while it is explained: a heading, a few handwritten lines with highlighter on the key words, and sometimes a small sketch.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    heading: str | None = None
    """
    A short question or heading over the block.
    """
    lines: list[str]
    """
    1 to 3 short handwritten lines; arrows and symbols welcome (→, =, +, ↑, ↓).
    """
    marks: list[BoardMark] | None = Field([], validate_default=True)
    sketch: BoardSketch | None = None


class ScriptSegment(BaseModel):
    """
    What TuJie says and writes for one element: it reads the element's source words aloud (lighting them up on screen), explains them, and writes a short note on the glass beside them.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    read: str
    """
    The element's source text, read aloud first: its anchor's words as they are on screen. Empty for an added element.
    """
    read_language: Literal["zh", "en"] | None = Field(None, title="Language")
    """
    Language of `read` (the source's), which may differ from the explanation's.
    """
    say: str
    """
    The spoken explanation that follows, in the spec's language: one or two short sentences.
    """
    note: str
    """
    The short note written on the glass beside the words (at most about 10 words, or 16 Chinese characters).
    """
    words: list[GroundedWord] | None = Field([], validate_default=True)
    """
    The screen words of `read`, in reading order, when the selection was OCR'd.
    """
    board: BoardBlock | None = None
    """
    The element's block on the dark board.
    """
    motion: Motion | None = None
    """
    The visual action played while `say` is spoken. Absent: the element is simply drawn in (show).
    """


class AudioEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["audio"]
    request_id: str
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    url: str
    duration_ms: int = Field(..., ge=0)
    part: Literal["read", "say"] | None = None
    """
    With a script: whether this clip reads the source words aloud or explains them.
    """
    marks: list[WordMark] | None = Field([], validate_default=True)
    """
    Word start times, when the voice reports them (Windows voices do).
    """
    sections: list[ClipSection] | None = Field([], validate_default=True)
    """
    For one clip that explains several elements in turn: where each one starts. element_id is then the first of them.
    """
    streaming: bool | None = False
    """
    The clip is still being made: it plays as it arrives, and duration_ms and sections are estimates. When it is finished, an audio event with the same url and streaming false gives the exact values.
    """
    board_id: str | None = Field(None, pattern="^b[0-9]+$")
    """
    In a lesson: the board this clip speaks (one clip per board).
    """
    text: str | None = ""
    """
    The words spoken in this clip (the segment's read or say), for the captions; word marks point into it.
    """


class TraceEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["trace"]
    request_id: str
    step: str
    model: str | None = None
    ms: int = Field(..., ge=0)
    tokens_in: int | None = Field(0, ge=0)
    tokens_out: int | None = Field(0, ge=0)
    cost_cny: float | None = Field(0, ge=0.0)
    note: str | None = None


class Timings(BaseModel):
    """
    Milliseconds from the start of the request to each milestone; null when it was not reached (a cache hit sends no spec_partial, a silent run no audio).
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    routed_ms: int | None = Field(None, ge=0)
    """
    The routed event.
    """
    hook_ms: int | None = Field(None, ge=0)
    """
    The first hook event (its text).
    """
    first_partial_ms: int | None = Field(None, ge=0)
    """
    The first spec_partial event.
    """
    spec_final_ms: int | None = Field(None, ge=0)
    """
    The spec_final event.
    """
    first_script_ms: int | None = Field(None, ge=0)
    """
    The first script event in which an element's explanation (say) is written.
    """
    first_audio_ms: int | None = Field(None, ge=0)
    """
    The first audio event.
    """
    done_ms: int | None = Field(None, ge=0)
    """
    The done event.
    """


class ErrorEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["error"]
    request_id: str
    code: str
    message: str
    fallback: str | None = None


class LessonBlock(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    """
    Unique in the lesson (e1, e2, ... across all boards), so audio sections can point at it.
    """
    kind: Literal["note", "steps", "callout", "example"] = Field(
        ..., title="LessonBlockKind"
    )
    """
    note = heading + lines (+ sketch); steps = numbered steps, worked one by one; callout = a boxed key idea or warning; example = a boxed concrete case.
    """
    heading: str | None = None
    lines: list[str]
    """
    Handwritten lines; for steps, one step per line.
    """
    marks: list[BoardMark] | None = Field([], validate_default=True)
    sketch: BoardSketch | None = None


class Beat(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    block_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    """
    The block written while this is said; several beats in a row may share one block.
    """
    say: str
    """
    What the tutor says, in natural spoken sentences.
    """


class LessonBoard(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    id: str = Field(..., pattern="^b[0-9]+$")
    title: str
    purpose: Literal[
        "intuition",
        "definition",
        "example",
        "worked_example",
        "analogy",
        "visual",
        "mistake",
        "summary",
        "check",
        "answer",
    ] = Field(..., title="BoardPurpose")
    """
    What a board does for the learner: build intuition, define, show an example, work one through, compare to something familiar, show a picture, correct a common mistake, sum up, or check understanding, or answer a question the learner asked mid-lesson.
    """
    blocks: list[LessonBlock] = Field(..., min_length=1)
    beats: list[Beat] = Field(..., min_length=1)


class BoardOutline(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    id: str = Field(..., pattern="^b[0-9]+$")
    title: str
    purpose: Literal[
        "intuition",
        "definition",
        "example",
        "worked_example",
        "analogy",
        "visual",
        "mistake",
        "summary",
        "check",
        "answer",
    ] = Field(..., title="BoardPurpose")
    """
    What a board does for the learner: build intuition, define, show an example, work one through, compare to something familiar, show a picture, correct a common mistake, sum up, or check understanding, or answer a question the learner asked mid-lesson.
    """
    plan: str | None = None
    """
    For the board writer: what this board must get across and with what (the example, the picture).
    """


class LessonBoardEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["lesson_board"]
    request_id: str
    lesson_id: str
    index: int = Field(..., ge=0)
    board: LessonBoard
    complete: bool | None = False
    """
    False while the board is still being written (sent again with each new block); true for its final form.
    """


class ScriptEvent(BaseModel):
    """
    The narration script, in drawing order. Sent right after spec_final with each element's source words to read (say and note still empty), then again, whole, each time the narrator finishes an element: each script event replaces the previous one. Audio for it follows in `audio` events, in playing order; an element's say clip always comes after a script event in which its say is written.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["script"]
    request_id: str
    language: Literal["zh", "en"] = Field(..., title="Language")
    segments: list[ScriptSegment]
    lesson: Lesson | None = None
    """
    The intuition the whole explanation builds toward: shown and said before the first beat. Absent until the narrator has written it.
    """


class HookEvent(BaseModel):
    """
    The explanation's first sentence, written by a small fast call as soon as the selection is read, long before the drawing: shown at once in the card, then spoken. Sent once with its text, then again with its audio (url, duration and word marks) when it is spoken. The narrator's lesson keeps this hook.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["hook"]
    request_id: str
    language: Literal["zh", "en"] = Field(..., title="Language")
    text: str
    """
    One plain sentence (at most about 16 words, or 30 Chinese characters).
    """
    url: str | None = None
    """
    The spoken hook's audio; null until it is spoken.
    """
    duration_ms: int | None = Field(0, ge=0)
    marks: list[WordMark] | None = Field([], validate_default=True)
    """
    Word start times in the spoken hook (positions in `text`).
    """


class GroundingResult(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    element_id: str = Field(..., pattern="^e[0-9]+$", title="ElementId")
    ok: bool
    char_range: list[int] | None = Field(None, max_length=2, min_length=2)
    boxes: list[Box] | None = Field([], validate_default=True)
    """
    Screen boxes of the anchored text, one per line it spans (pixels of the screen it was captured on).
    """
    words: list[GroundedWord] | None = Field([], validate_default=True)
    """
    The source words the anchor covers, each with its screen box, in reading order. Filled for OCR'd selections whose OCR gives word boxes; narration lights them up one by one.
    """
    reason: str | None = None


class DoneEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["done"]
    request_id: str
    total_ms: int = Field(..., ge=0)
    total_cost_cny: float = Field(..., ge=0.0)
    timings: Timings | None = None
    """
    When the request's milestones were reached. Optional, for the trace panel and benchmarks: never needed to show the answer.
    """


class SpecFinalEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["spec_final"]
    request_id: str
    spec: spec_1.Spec
    grounding: list[GroundingResult]
    source: source_1.Source | None = None
    """
    The Source, so renderers can draw table cells and code lines and highlight quotes.
    """


class LessonPlanEvent(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    event: Literal["lesson_plan"]
    request_id: str
    lesson_id: str
    title: str
    goal: str
    """
    What the learner will understand by the end, in one sentence.
    """
    language: Literal["zh", "en"] = Field(..., title="Language")
    boards: list[BoardOutline] = Field(..., min_length=1)
    source: source_1.Source | None = None
    """
    What was selected (or asked): the glass places the board and notes around it.
    """


class StreamEvent(
    RootModel[
        RoutedEvent
        | SpecPartialEvent
        | SpecFinalEvent
        | HookEvent
        | ScriptEvent
        | AudioEvent
        | TraceEvent
        | DoneEvent
        | ErrorEvent
        | LessonPlanEvent
        | LessonBoardEvent
    ]
):
    root: (
        RoutedEvent
        | SpecPartialEvent
        | SpecFinalEvent
        | HookEvent
        | ScriptEvent
        | AudioEvent
        | TraceEvent
        | DoneEvent
        | ErrorEvent
        | LessonPlanEvent
        | LessonBoardEvent
    ) = Field(..., title="StreamEvent")
    """
    Events sent from the agent to the app over WS /stream/{request_id}. The `event` field tells them apart. A lesson (the tutor profile) is sent as lesson_plan, then lesson_board events (each board again as it grows), with audio events naming their board.
    """
