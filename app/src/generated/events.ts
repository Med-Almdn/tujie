/* Generated from contracts/ by scripts/codegen-ts.mjs. Do not edit. */

/**
 * Events sent from the agent to the app over WS /stream/{request_id}. The `event` field tells them apart. A lesson (the tutor profile) is sent as lesson_plan, then lesson_board events (each board again as it grows), with audio events naming their board.
 */
export type StreamEvent =
  | RoutedEvent
  | SpecPartialEvent
  | SpecFinalEvent
  | HookEvent
  | ScriptEvent
  | AudioEvent
  | TraceEvent
  | DoneEvent
  | ErrorEvent
  | LessonPlanEvent
  | LessonBoardEvent;
export type VisualTypeName =
  | "flow"
  | "formula"
  | "stepper"
  | "concept_map"
  | "timeline"
  | "comparison"
  | "table"
  | "code_trace"
  | "text_card"
  | "figure";
export type Language = "zh" | "en";
export type ElementId = string;
export type RegionKind = "text" | "formula" | "table" | "code" | "figure";
/**
 * Screen rectangle in pixels: [x1, y1, x2, y2].
 *
 * @minItems 4
 * @maxItems 4
 */
export type Box = [number, number, number, number];
/**
 * Language of `read` (the source's), which may differ from the explanation's.
 */
export type Language1 = "zh" | "en";
/**
 * What a board does for the learner: build intuition, define, show an example, work one through, compare to something familiar, show a picture, correct a common mistake, sum up, or check understanding, or answer a question the learner asked mid-lesson.
 */
export type BoardPurpose =
  | "intuition"
  | "definition"
  | "example"
  | "worked_example"
  | "analogy"
  | "visual"
  | "mistake"
  | "summary"
  | "check"
  | "answer";
/**
 * Unique in the lesson (e1, e2, ... across all boards), so audio sections can point at it.
 */
export type ElementId1 = string;
/**
 * note = heading + lines (+ sketch); steps = numbered steps, worked one by one; callout = a boxed key idea or warning; example = a boxed concrete case.
 */
export type LessonBlockKind = "note" | "steps" | "callout" | "example";
/**
 * The block written while this is said; several beats in a row may share one block.
 */
export type ElementId2 = string;

export interface RoutedEvent {
  event: "routed";
  request_id: string;
  protocol_version: 1;
  visual_type: VisualTypeName;
  language: Language;
}
export interface SpecPartialEvent {
  event: "spec_partial";
  request_id: string;
  /**
   * The spec as parsed so far; may be incomplete.
   */
  spec: {};
}
export interface SpecFinalEvent {
  event: "spec_final";
  request_id: string;
  spec: Spec;
  grounding: GroundingResult[];
  /**
   * The Source, so renderers can draw table cells and code lines and highlight quotes.
   */
  source?: Source | null;
}
/**
 * What a model fills and a renderer draws. `body` is validated separately against contracts/visuals/<type>.json.
 */
export interface Spec {
  version: 1;
  type: VisualTypeName;
  language: Language;
  title: string;
  summary: string;
  /**
   * @minItems 1
   * @maxItems 40
   */
  elements: [Element, ...Element[]];
  glossary?: GlossaryEntry[];
  body: {};
}
/**
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "Element".
 */
export interface Element {
  id: ElementId;
  label: string;
  term_en?: string | null;
  kind: "source" | "added";
  /**
   * Required when kind is 'source' (enforced by the checker).
   */
  anchor?: QuoteAnchor | CellAnchor | LinesAnchor | BoxAnchor | null;
}
/**
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "QuoteAnchor".
 */
export interface QuoteAnchor {
  quote: string;
}
/**
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "CellAnchor".
 */
export interface CellAnchor {
  region: string;
  row: number;
  col: number;
  value: string;
}
/**
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "LinesAnchor".
 */
export interface LinesAnchor {
  region: string;
  from_line: number;
  to_line: number;
  quote: string;
}
/**
 * Part of a figure, chart or image in the selection (a curve, a panel, an axis): [x1, y1, x2, y2] in pixels of the selection's crop, origin top left. Only on a figure region; the checker turns it into a screen box in the grounding.
 *
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "BoxAnchor".
 */
export interface BoxAnchor {
  /**
   * @minItems 4
   * @maxItems 4
   */
  box: [number, number, number, number];
}
/**
 * This interface was referenced by `Spec`'s JSON-Schema
 * via the `definition` "GlossaryEntry".
 */
export interface GlossaryEntry {
  en: string;
  zh: string;
}
export interface GroundingResult {
  element_id: ElementId;
  ok: boolean;
  /**
   * @minItems 2
   * @maxItems 2
   */
  char_range?: [number, number] | null;
  /**
   * Screen boxes of the anchored text, one per line it spans (pixels of the screen it was captured on).
   */
  boxes?: [number, number, number, number][];
  /**
   * The source words the anchor covers, each with its screen box, in reading order. Filled for OCR'd selections whose OCR gives word boxes; narration lights them up one by one.
   */
  words?: GroundedWord[];
  reason?: string | null;
}
export interface GroundedWord {
  text: string;
  /**
   * @minItems 4
   * @maxItems 4
   */
  box: [number, number, number, number];
}
/**
 * What the user selected, after ingest. Built by the agent, never by a model.
 */
export interface Source {
  /**
   * sha256 of the normalised text.
   */
  source_id: string;
  origin: "clipboard" | "ocr" | "question";
  text: string;
  regions: Region[];
  screen_rect: Box;
  document_id: string;
  question?: string | null;
}
/**
 * This interface was referenced by `Source`'s JSON-Schema
 * via the `definition` "Region".
 */
export interface Region {
  id: string;
  kind: RegionKind;
  box: Box;
  supported?: boolean;
  /**
   * The region's words. For a figure: the labels OCR found in it (axes, legend, caption), if any.
   */
  text?: string | null;
  latex?: string | null;
  cells?: Cell[][] | null;
  /**
   * Code lines, 1-based when referenced by an anchor.
   */
  lines?: string[] | null;
  /**
   * Programming language of a code region.
   */
  language?: string | null;
}
/**
 * This interface was referenced by `Source`'s JSON-Schema
 * via the `definition` "Cell".
 */
export interface Cell {
  text: string;
  /**
   * @minItems 4
   * @maxItems 4
   */
  box?: [number, number, number, number] | null;
}
/**
 * The explanation's first sentence, written by a small fast call as soon as the selection is read, long before the drawing: shown at once in the card, then spoken. Sent once with its text, then again with its audio (url, duration and word marks) when it is spoken. The narrator's lesson keeps this hook.
 */
export interface HookEvent {
  event: "hook";
  request_id: string;
  language: Language;
  /**
   * One plain sentence (at most about 16 words, or 30 Chinese characters).
   */
  text: string;
  /**
   * The spoken hook's audio; null until it is spoken.
   */
  url?: string | null;
  duration_ms?: number;
  /**
   * Word start times in the spoken hook (positions in `text`).
   */
  marks?: WordMark[];
}
/**
 * When one spoken word starts in an audio clip, and where it is in the clip's text.
 */
export interface WordMark {
  /**
   * Start of the word in the clip, in milliseconds.
   */
  ms: number;
  /**
   * First character of the word in the spoken text (the segment's read or say).
   */
  start: number;
  /**
   * One past its last character.
   */
  end: number;
  /**
   * For a read clip: the indexes of the segment's on-screen words this spoken word covers.
   */
  words?: number[];
}
/**
 * The narration script, in drawing order. Sent right after spec_final with each element's source words to read (say and note still empty), then again, whole, each time the narrator finishes an element: each script event replaces the previous one. Audio for it follows in `audio` events, in playing order; an element's say clip always comes after a script event in which its say is written.
 */
export interface ScriptEvent {
  event: "script";
  request_id: string;
  language: Language;
  segments: ScriptSegment[];
  lesson?: Lesson;
}
/**
 * What TuJie says and writes for one element: it reads the element's source words aloud (lighting them up on screen), explains them, and writes a short note on the glass beside them.
 */
export interface ScriptSegment {
  element_id: ElementId;
  /**
   * The element's source text, read aloud first: its anchor's words as they are on screen. Empty for an added element.
   */
  read: string;
  read_language?: Language1;
  /**
   * The spoken explanation that follows, in the spec's language: one or two short sentences.
   */
  say: string;
  /**
   * The short note written on the glass beside the words (at most about 10 words, or 16 Chinese characters).
   */
  note: string;
  /**
   * The screen words of `read`, in reading order, when the selection was OCR'd.
   */
  words?: GroundedWord[];
  board?: BoardBlock;
  motion?: Motion;
}
/**
 * The element's block on the dark board.
 */
export interface BoardBlock {
  /**
   * A short question or heading over the block.
   */
  heading?: string;
  /**
   * 1 to 3 short handwritten lines; arrows and symbols welcome (→, =, +, ↑, ↓).
   */
  lines: string[];
  marks?: BoardMark[];
  sketch?: BoardSketch;
}
/**
 * A highlighter stroke over words of one of the block's lines.
 */
export interface BoardMark {
  /**
   * The highlighted words, exactly as they appear in one of the lines.
   */
  text: string;
  color: "yellow" | "green" | "orange" | "blue" | "pink";
}
/**
 * A small hand-drawn visual: cross = four labelled arrows from a centre (forces, directions); chain = a → b → c; cycle = items in a loop; split = one centre branching to items; table = a few rows of cells; formula = one formula typeset, with its symbols labelled; bars = a few quantities as bars; timeline = events on a dated line; compare = two things side by side; code = a few lines of code with the key ones lit. plot = curves y = f(x) on axes, with points and lines (tangents, secants); figure = geometry drawn to scale: points, segments, arrows (vectors), polygons, circles, angle marks; trace = a few lines of code beside a table of the variables' values, step by step. screen_crop = a piece of the user's own selection, cut out by the agent, with arrows from labels to the words they explain; analogy = "think of it like...": the idea beside a familiar thing, part matched to part; graph = boxes or circles joined by arrows (a pipeline, an architecture, a network, a tree, a state machine, a graph an algorithm walks), laid out on a small grid.
 */
export interface BoardSketch {
  kind:
    | "cross"
    | "chain"
    | "cycle"
    | "split"
    | "table"
    | "formula"
    | "bars"
    | "timeline"
    | "compare"
    | "code"
    | "plot"
    | "figure"
    | "trace"
    | "screen_crop"
    | "analogy"
    | "graph";
  /**
   * chain, cycle, split, bars, timeline: the labels, in order.
   */
  items?: string[];
  /**
   * split and cross: the label in the middle (optional for cross).
   */
  center?: string;
  up?: string;
  down?: string;
  /**
   * cross: the left arrow. compare: the left column's title.
   */
  left?: string;
  /**
   * cross: the right arrow. compare: the right column's title.
   */
  right?: string;
  /**
   * table: the rows, the first one is the header. compare: [left, right] pairs, one per point. trace: the header (the variables, the first column the line or step) then one row per step.
   */
  rows?: string[][];
  /**
   * formula: the formula in LaTeX, e.g. rac{a}{b} = c^2.
   */
  formula?: string;
  /**
   * formula: its symbols and what each means.
   */
  parts?: {
    /**
     * The symbol in LaTeX, as in the formula.
     */
    symbol: string;
    meaning: string;
  }[];
  /**
   * bars: one number per item.
   */
  values?: number[];
  /**
   * bars: the unit of the values (%, kg, ¥…).
   */
  unit?: string;
  /**
   * timeline: one date or step label per item.
   */
  dates?: string[];
  /**
   * code, trace: up to 8 lines, newline-separated.
   */
  code?: string;
  /**
   * code: the programming language.
   */
  language?: string;
  /**
   * code: the 1-based lines to light up.
   */
  focus?: number[];
  /**
   * plot: the functions of x to draw, at most 3.
   */
  curves?: {
    /**
     * In x: numbers, + - * / ^, parentheses, sin cos tan exp ln log sqrt abs, pi, e. E.g. 0.5*x^2 - 1.
     */
    expr: string;
    label?: string;
  }[];
  /**
   * plot: [min, max] of x.
   *
   * @minItems 2
   * @maxItems 2
   */
  x_range?: [number, number];
  /**
   * plot: [min, max] of y; from the curves when absent.
   *
   * @minItems 2
   * @maxItems 2
   */
  y_range?: [number, number];
  /**
   * plot: the x axis.
   */
  x_label?: string;
  /**
   * plot: the y axis.
   */
  y_label?: string;
  /**
   * plot, figure: named points, in the plot's or the figure's coordinates.
   */
  points?: {
    name: string;
    x: number;
    y: number;
    /**
     * Written beside the point; the name when absent, nothing when empty.
     */
    label?: string;
  }[];
  /**
   * plot, figure: lines between two named points.
   */
  segments?: {
    from: string;
    to: string;
    label?: string;
    style?: "line" | "arrow" | "dashed";
  }[];
  /**
   * figure: shapes through named points, lightly shaded.
   */
  polygons?: {
    points: string[];
    color?: "yellow" | "green" | "orange" | "blue" | "pink";
  }[];
  /**
   * figure: circles around a named point.
   */
  circles?: {
    center: string;
    radius: number;
    label?: string;
  }[];
  /**
   * figure: the angle at a named point between two others.
   */
  angles?: {
    at: string;
    from: string;
    to: string;
    label?: string;
    /**
     * Drawn as a small square.
     */
    right?: boolean;
  }[];
  /**
   * screen_crop: the cut-out piece of the selection, a data:image/png;base64 URL. Set by the agent, never by a model.
   */
  image?: string | null;
  /**
   * screen_crop: [width, height] of the image in pixels.
   *
   * @minItems 2
   * @maxItems 2
   */
  image_size?: [number, number];
  /**
   * screen_crop: what to point at. The model gives the quote (words exactly as on screen) and the label; the agent finds the words and sets the box (pixels of the image).
   */
  pointers?: {
    quote: string;
    label: string;
    /**
     * @minItems 4
     * @maxItems 4
     */
    box?: [number, number, number, number];
  }[];
  /**
   * analogy: the idea being explained, in a few words.
   */
  idea?: string | null;
  /**
   * analogy: the familiar thing it is like.
   */
  like?: string | null;
  /**
   * analogy: each part of the idea matched to its part in the familiar thing.
   */
  pairs?: {
    idea: string;
    like: string;
  }[];
  /**
   * graph: the boxes or circles, each placed on a small grid (col 0-4 left to right, row 0-3 top to bottom).
   */
  nodes?: {
    /**
     * Short and unique, used by edges.
     */
    id: string;
    /**
     * Written in the node, at most 3 English words or 6 Chinese characters.
     */
    label: string;
    /**
     * Grid column, 0 at the left. Without col and row the nodes are laid out from the edges.
     */
    col?: number;
    /**
     * Grid row, 0 at the top.
     */
    row?: number;
    /**
     * circle for the nodes of a graph or tree (short labels: A, B, 3), box for steps, parts and layers.
     */
    shape?: "box" | "circle";
    /**
     * Fills the node: what the narration is pointing at (the start, the current node, the result).
     */
    color?: "yellow" | "green" | "orange" | "blue" | "pink";
  }[];
  /**
   * graph: the connections between nodes.
   */
  edges?: {
    /**
     * A node's id.
     */
    from: string;
    /**
     * A node's id.
     */
    to: string;
    /**
     * Written beside the edge: a weight, a message, what flows along it.
     */
    label?: string;
    /**
     * arrow: directed; line: undirected (a graph's edge); dashed: optional, skipped or back.
     */
    style?: "arrow" | "line" | "dashed";
    /**
     * Draws the edge in colour: a chosen path, the edge being used.
     */
    color?: "yellow" | "green" | "orange" | "blue" | "pink";
  }[];
}
/**
 * The visual action played while `say` is spoken. Absent: the element is simply drawn in (show).
 */
export interface Motion {
  /**
   * show: draw the targets in. focus: dim the rest, glow the targets. flow: a pulse travels from targets[0] to targets[1] along their edge. callout: a label slides out from targets[0]. transform: targets[0] morphs into targets[1]. compare: the targets slide side by side, `label` names the difference. count: targets[0]'s number counts up. trace: a chart line or figure part draws itself and its key point pulses.
   */
  action: "show" | "focus" | "flow" | "callout" | "transform" | "compare" | "count" | "trace";
  /**
   * @minItems 1
   * @maxItems 3
   */
  targets: [ElementId] | [ElementId, ElementId] | [ElementId, ElementId, ElementId];
  /**
   * Short text the action shows (a callout's words, a compare's difference): at most about 6 words, or 12 Chinese characters.
   */
  label?: string;
}
/**
 * The intuition the whole explanation builds toward: shown and said before the first beat. Absent until the narrator has written it.
 */
export interface Lesson {
  /**
   * The core idea in one plain sentence (at most about 16 words, or 30 Chinese characters).
   */
  hook: string;
  /**
   * One everyday comparison that makes the idea click (at most about 20 words). Empty when no honest analogy fits.
   */
  analogy?: string;
}
export interface AudioEvent {
  event: "audio";
  request_id: string;
  element_id: ElementId;
  url: string;
  duration_ms: number;
  /**
   * With a script: whether this clip reads the source words aloud or explains them.
   */
  part?: "read" | "say";
  /**
   * Word start times, when the voice reports them (Windows voices do).
   */
  marks?: WordMark[];
  /**
   * For one clip that explains several elements in turn: where each one starts. element_id is then the first of them.
   */
  sections?: ClipSection[];
  /**
   * The clip is still being made: it plays as it arrives, and duration_ms and sections are estimates. When it is finished, an audio event with the same url and streaming false gives the exact values.
   */
  streaming?: boolean;
  /**
   * In a lesson: the board this clip speaks (one clip per board).
   */
  board_id?: string;
  /**
   * The words spoken in this clip (the segment's read or say), for the captions; word marks point into it.
   */
  text?: string;
}
/**
 * Where the explanation of one element starts inside a clip that explains several.
 */
export interface ClipSection {
  element_id: ElementId;
  /**
   * Start of this element's part of the clip, in milliseconds.
   */
  ms: number;
}
export interface TraceEvent {
  event: "trace";
  request_id: string;
  step: string;
  model?: string | null;
  ms: number;
  tokens_in?: number;
  tokens_out?: number;
  cost_cny?: number;
  note?: string | null;
}
export interface DoneEvent {
  event: "done";
  request_id: string;
  total_ms: number;
  total_cost_cny: number;
  /**
   * When the request's milestones were reached. Optional, for the trace panel and benchmarks: never needed to show the answer.
   */
  timings?: Timings | null;
}
/**
 * Milliseconds from the start of the request to each milestone; null when it was not reached (a cache hit sends no spec_partial, a silent run no audio).
 */
export interface Timings {
  /**
   * The routed event.
   */
  routed_ms?: number | null;
  /**
   * The first hook event (its text).
   */
  hook_ms?: number | null;
  /**
   * The first spec_partial event.
   */
  first_partial_ms?: number | null;
  /**
   * The spec_final event.
   */
  spec_final_ms?: number | null;
  /**
   * The first script event in which an element's explanation (say) is written.
   */
  first_script_ms?: number | null;
  /**
   * The first audio event.
   */
  first_audio_ms?: number | null;
  /**
   * The done event.
   */
  done_ms?: number | null;
}
export interface ErrorEvent {
  event: "error";
  request_id: string;
  code: string;
  message: string;
  fallback?: string | null;
}
export interface LessonPlanEvent {
  event: "lesson_plan";
  request_id: string;
  lesson_id: string;
  title: string;
  /**
   * What the learner will understand by the end, in one sentence.
   */
  goal: string;
  language: Language;
  /**
   * @minItems 1
   */
  boards: [BoardOutline, ...BoardOutline[]];
  /**
   * What was selected (or asked): the glass places the board and notes around it.
   */
  source?: Source | null;
}
export interface BoardOutline {
  id: string;
  title: string;
  purpose: BoardPurpose;
  /**
   * For the board writer: what this board must get across and with what (the example, the picture).
   */
  plan?: string;
}
export interface LessonBoardEvent {
  event: "lesson_board";
  request_id: string;
  lesson_id: string;
  index: number;
  board: LessonBoard;
  /**
   * False while the board is still being written (sent again with each new block); true for its final form.
   */
  complete?: boolean;
}
export interface LessonBoard {
  id: string;
  title: string;
  purpose: BoardPurpose;
  /**
   * @minItems 1
   */
  blocks: [LessonBlock, ...LessonBlock[]];
  /**
   * @minItems 1
   */
  beats: [Beat, ...Beat[]];
}
export interface LessonBlock {
  id: ElementId1;
  kind: LessonBlockKind;
  heading?: string;
  /**
   * Handwritten lines; for steps, one step per line.
   */
  lines: string[];
  marks?: BoardMark[];
  sketch?: BoardSketch;
}
export interface Beat {
  block_id: ElementId2;
  /**
   * What the tutor says, in natural spoken sentences.
   */
  say: string;
}
