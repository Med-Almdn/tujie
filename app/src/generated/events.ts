/* Generated from contracts/ by scripts/codegen-ts.mjs. Do not edit. */

/**
 * Events sent from the agent to the app over WS /stream/{request_id}. The `event` field tells them apart.
 */
export type StreamEvent =
  RoutedEvent | SpecPartialEvent | SpecFinalEvent | AudioEvent | TraceEvent | DoneEvent | ErrorEvent;
export type VisualTypeName =
  "flow" | "formula" | "stepper" | "concept_map" | "timeline" | "comparison" | "table" | "code_trace" | "text_card";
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
  anchor?: QuoteAnchor | CellAnchor | LinesAnchor | null;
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
  origin: "clipboard" | "ocr";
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
export interface AudioEvent {
  event: "audio";
  request_id: string;
  element_id: ElementId;
  url: string;
  duration_ms: number;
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
}
export interface ErrorEvent {
  event: "error";
  request_id: string;
  code: string;
  message: string;
  fallback?: string | null;
}
