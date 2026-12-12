// The dark board: the explanation handwritten on a dark sheet over the screen, one block per
// element (a heading, a few lines with highlighter on key words, sometimes a small sketch), each
// written when the voice reaches it. This file is the pure part: the board's place on the screen,
// its columns, where highlighter goes in a line, and the sketches' strokes and labels.
// No DOM here, so all of it is unit-tested; the glass window draws it.
import type { BoardSketch } from "./contracts";
import type { OverlayRect } from "./ipc/channels";
import { cropShape, figureShape, plotShape } from "./figures";
import { graphShape } from "./graph";

export type BoardColor = "yellow" | "green" | "orange" | "blue" | "pink";

export interface BoardBlockScene {
  /** The element's id: a block is written (animated) once, then stays. */
  id: string;
  heading?: string;
  lines: string[];
  marks: { text: string; color: BoardColor }[];
  sketch?: BoardSketch;
  /** False until the voice reaches the element: the block keeps its place but is not drawn. */
  shown: boolean;
  /** The block being explained now. */
  active: boolean;
  /** Lesson blocks: numbered steps, a boxed key idea or warning, a boxed example. */
  kind?: "note" | "steps" | "callout" | "example";
}

/** In a lesson: which board of how many, for the dots and the slide between boards. */
export interface BoardDeck {
  /** The board's id: when it changes, the old board slides out and the new one in. */
  boardId: string;
  index: number;
  count: number;
  lessonTitle: string;
  /** The board is still being written. */
  writing: boolean;
  /** The voice is paused (the pause button shows play); undefined without a voice. */
  paused?: boolean;
}

export interface BoardScene {
  title: string;
  blocks: BoardBlockScene[];
  deck?: BoardDeck;
}

// ---- the board on the screen --------------------------------------------------------------

const MARGIN = 0.035; // of the screen, around the board
const MAX_WIDTH = 1500;
const TOOLBAR_GAP = 18;

/** The full board's share of the room the screen leaves it (the learner asked for 10% less). */
export const BOARD_SCALE = 0.9;
/** The small board is a tall column: this share of the screen's width, within these bounds. */
const COLUMN_SHARE = 0.3;
const COLUMN_MIN = 420;
const COLUMN_MAX = 560;

type Viewport = { width: number; height: number };

/** The board's size, the same wherever the panel is: the panel moves the board, never resizes
 * it. Full: 90% of the screen's width (up to MAX_WIDTH) and of the height the panel leaves.
 * Compact: a tall column as high as the full board. */
export function boardSize(viewport: Viewport, panel: OverlayRect | undefined, compact = false) {
  const margin = Math.round(Math.min(viewport.width, viewport.height) * MARGIN);
  const room = viewport.height - margin * 2 - (panel ? panel.height + TOOLBAR_GAP : 0);
  const height = Math.round(Math.max(200, room) * BOARD_SCALE);
  const full = Math.round(Math.min(MAX_WIDTH, viewport.width - margin * 2) * BOARD_SCALE);
  const column = Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, viewport.width * COLUMN_SHARE)));
  return { width: compact ? Math.min(column, full) : full, height, margin };
}

/** Whether the board sits above the panel (a panel in the lower half) or below it. */
function boardAbove(viewport: Viewport, panel: OverlayRect): boolean {
  return panel.y + panel.height / 2 > viewport.height / 2;
}

/** Where the board goes: against the TuJie panel, so the two are one piece. Above the panel when
 * it sits in the lower half of the screen (the board ends just over it), below it when it is in
 * the upper half; centred on the panel. Kept on the screen: `keepTogether` moves the panel so the
 * board never has to leave it. Without a panel, centred. `compact` is the tall, narrow board. */
export function boardRect(viewport: Viewport, avoid: OverlayRect[], compact = false): OverlayRect {
  const panel = avoid[0];
  const { width, height, margin } = boardSize(viewport, panel, compact);
  const clampX = (x: number) =>
    Math.min(Math.max(Math.round(x), margin), Math.max(margin, viewport.width - margin - width));
  const clampY = (y: number) =>
    Math.min(Math.max(Math.round(y), margin), Math.max(margin, viewport.height - margin - height));
  if (!panel) {
    return { x: clampX((viewport.width - width) / 2), y: clampY((viewport.height - height) / 2), width, height };
  }
  const x = clampX(panel.x + panel.width / 2 - width / 2);
  const y = boardAbove(viewport, panel)
    ? clampY(panel.y - TOOLBAR_GAP - height)
    : clampY(panel.y + panel.height + TOOLBAR_GAP);
  return { x, y, width, height };
}

/** The panel moved to `panel`: where it may go so that its board, centred on it and against it,
 * stays whole on the screen. Dragging the panel then drags the board, and both stop together at
 * the screen's edge. Unchanged when the board fits. */
export function keepTogether(viewport: Viewport, panel: OverlayRect, compact = false): OverlayRect {
  const { width, height, margin } = boardSize(viewport, panel, compact);
  const half = Math.max(width, panel.width) / 2;
  const centre = Math.min(
    Math.max(panel.x + panel.width / 2, margin + half),
    Math.max(margin + half, viewport.width - margin - half),
  );
  let y = panel.y;
  if (boardAbove(viewport, panel)) {
    y = Math.max(y, margin + height + TOOLBAR_GAP);
    y = Math.min(y, viewport.height - panel.height);
  } else {
    y = Math.min(y, viewport.height - margin - height - TOOLBAR_GAP - panel.height);
    y = Math.max(y, 0);
  }
  return { ...panel, x: Math.round(centre - panel.width / 2), y: Math.round(y) };
}

/** Columns of blocks: more on a wide board with many blocks. */
export function boardColumns(width: number, blocks: number): number {
  if (width < 760 || blocks <= 1) return 1;
  if (width >= 1300 && blocks >= 5) return 3;
  return 2;
}

// ---- highlighter in a line ------------------------------------------------------------------

export interface LinePart {
  text: string;
  color?: BoardColor;
}

/** A line cut into plain parts and highlighted parts (the first place each mark's text appears;
 * marks that overlap an earlier one are left out). */
export function markedParts(line: string, marks: { text: string; color: BoardColor }[]): LinePart[] {
  const spans: { start: number; end: number; color: BoardColor }[] = [];
  for (const mark of marks) {
    const start = mark.text ? line.indexOf(mark.text) : -1;
    if (start < 0) continue;
    const end = start + mark.text.length;
    if (spans.some((s) => start < s.end && end > s.start)) continue;
    spans.push({ start, end, color: mark.color });
  }
  spans.sort((a, b) => a.start - b.start);
  const parts: LinePart[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) parts.push({ text: line.slice(at, span.start) });
    parts.push({ text: line.slice(span.start, span.end), color: span.color });
    at = span.end;
  }
  if (at < line.length) parts.push({ text: line.slice(at) });
  return parts;
}

// ---- sketches ---------------------------------------------------------------------------------

export interface SketchLabel {
  x: number;
  y: number;
  text: string;
  align: "start" | "middle" | "end";
  /** The centre label of a split or cross: written larger. */
  main?: boolean;
  /** Axis numbers and names: written smaller and dimmer. */
  small?: boolean;
}

/** How a stroke is drawn: an axis (thin, dim), dashed, or a colour (1-3 a curve's own; 4 green
 * and 5 orange for a graph's coloured edges). */
export type StrokeTone = "axis" | "dashed" | "c1" | "c2" | "c3" | "c4" | "c5";

export interface SketchShape {
  width: number;
  height: number;
  /** Pen strokes (SVG path data), in drawing order. */
  strokes: string[];
  /** Per stroke, when not plain chalk. */
  tones?: (StrokeTone | null)[];
  /** Shaded areas, drawn under the strokes. */
  fills?: { d: string; color: BoardColor }[];
  /** Marked points (small filled dots). */
  dots?: Point[];
  labels: SketchLabel[];
  /** A picture under everything else (screen_crop: the piece of the user's screen). */
  image?: { href: string; x: number; y: number; width: number; height: number };
}

export interface Point {
  x: number;
  y: number;
}

/** A small, repeatable wobble, so strokes look drawn by hand. */
export function wobble(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 2;
}

export const f = (n: number) => n.toFixed(1);

/** A nearly straight hand-drawn arrow from `a` to `b`: a slightly bowed shaft and an open head. */
export function handArrow(a: Point, b: Point, seed: number): string[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const bow = wobble(seed) * Math.min(6, length * 0.05);
  const control = { x: a.x + dx / 2 + (-dy / length) * bow, y: a.y + dy / 2 + (dx / length) * bow };
  const shaft = `M ${f(a.x)} ${f(a.y)} Q ${f(control.x)} ${f(control.y)} ${f(b.x)} ${f(b.y)}`;
  const ux = (b.x - control.x) / (Math.hypot(b.x - control.x, b.y - control.y) || 1);
  const uy = (b.y - control.y) / (Math.hypot(b.x - control.x, b.y - control.y) || 1);
  const size = 9;
  const left = { x: b.x - ux * size - uy * size * 0.6, y: b.y - uy * size + ux * size * 0.6 };
  const right = { x: b.x - ux * size + uy * size * 0.6, y: b.y - uy * size - ux * size * 0.6 };
  return [shaft, `M ${f(left.x)} ${f(left.y)} L ${f(b.x)} ${f(b.y)} L ${f(right.x)} ${f(right.y)}`];
}

/** A hand-drawn line (no head). */
export function handLine(a: Point, b: Point, seed: number): string {
  return handArrow(a, b, seed)[0]!;
}

/** The strokes and labels of an SVG sketch, or null for kinds drawn as text (chain, table). */
export function sketchShape(sketch: BoardSketch, seed = 1): SketchShape | null {
  if (sketch.kind === "cross") return crossShape(sketch, seed);
  if (sketch.kind === "cycle") return cycleShape(sketch.items ?? [], seed);
  if (sketch.kind === "split") return splitShape(sketch.center ?? "", sketch.items ?? [], seed);
  if (sketch.kind === "bars") return barsShape(sketch.items ?? [], sketch.values ?? [], sketch.unit ?? "", seed);
  if (sketch.kind === "timeline") return timelineShape(sketch.items ?? [], sketch.dates ?? [], seed);
  if (sketch.kind === "plot") return plotShape(sketch, seed);
  if (sketch.kind === "figure") return figureShape(sketch, seed);
  if (sketch.kind === "screen_crop") return cropShape(sketch, seed);
  if (sketch.kind === "graph") return graphShape(sketch, seed);
  return null;
}

/** A number as written on a bar: short, no trailing zeros. */
export function shortNumber(value: number, unit = ""): string {
  const abs = Math.abs(value);
  const text =
    abs >= 1e9
      ? `${+(value / 1e9).toFixed(1)}B`
      : abs >= 1e6
        ? `${+(value / 1e6).toFixed(1)}M`
        : abs >= 1e4
          ? `${+(value / 1e3).toFixed(1)}k`
          : `${+value.toFixed(abs < 10 ? 2 : 1)}`;
  return unit === "%" ? `${text}%` : unit ? `${text} ${unit}` : text;
}

/** Quantities as horizontal bars (from zero), each hatched by hand, its value at the end. */
function barsShape(items: string[], values: number[], unit: string, seed: number): SketchShape {
  const n = Math.min(items.length, values.length);
  const row = 40;
  const labelWidth = 130;
  const barMax = 230;
  const width = labelWidth + barMax + 90;
  const height = n * row + 8;
  const top = Math.max(...values.slice(0, n).map(Math.abs), 1e-9);
  const strokes: string[] = [];
  const labels: SketchLabel[] = [];
  for (let i = 0; i < n; i++) {
    const y = 6 + i * row;
    const length = Math.max(6, (Math.abs(values[i]!) / top) * barMax);
    const x0 = labelWidth;
    const x1 = x0 + length;
    const h = row - 16;
    const w = (k: number) => wobble(seed * 7 + i * 3 + k) * 1.5;
    // The bar's outline, then a few hatch strokes inside it.
    strokes.push(
      `M ${f(x0)} ${f(y + w(1))} L ${f(x1 + w(2))} ${f(y + w(3))} L ${f(x1 + w(4))} ${f(y + h)} L ${f(x0)} ${f(y + h + w(5))} Z`,
    );
    for (let x = x0 + 10; x < x1 - 4; x += 14)
      strokes.push(`M ${f(x)} ${f(y + h - 2)} L ${f(Math.min(x + 10, x1 - 2))} ${f(y + 3)}`);
    labels.push({ x: labelWidth - 12, y: y + h - 3, text: items[i]!, align: "end" });
    labels.push({ x: x1 + 10, y: y + h - 3, text: shortNumber(values[i]!, unit), align: "start", main: true });
  }
  strokes.push(handLine({ x: labelWidth, y: 0 }, { x: labelWidth, y: height }, seed));
  return { width, height, strokes, labels };
}

/** Events along a line: dates above their tick, the event below (alternating rows when many). */
function timelineShape(items: string[], dates: string[], seed: number): SketchShape {
  const n = Math.min(items.length, dates.length);
  const step = n > 4 ? 105 : 130;
  const width = 40 + (n - 1) * step + 40 + 40;
  const many = n > 3;
  const height = many ? 150 : 110;
  const y = 46;
  const strokes: string[] = [...handArrow({ x: 10, y }, { x: width - 8, y }, seed)];
  const labels: SketchLabel[] = [];
  for (let i = 0; i < n; i++) {
    const x = 50 + i * step;
    strokes.push(`M ${f(x)} ${f(y - 8)} L ${f(x)} ${f(y + 8)}`);
    labels.push({ x, y: y - 16, text: dates[i]!, align: "middle", main: true });
    labels.push({ x, y: y + 36 + (many && i % 2 === 1 ? 34 : 0), text: items[i]!, align: "middle" });
  }
  return { width, height, strokes, labels };
}

/** Four forces or directions from one point, each labelled past its arrow's tip. */
function crossShape(sketch: BoardSketch, seed: number): SketchShape {
  const width = 360;
  const height = 230;
  const c = { x: width / 2, y: height / 2 };
  const strokes: string[] = [];
  const labels: SketchLabel[] = [];
  const reach = { x: 92, y: 72 };
  const sides: [string | null | undefined, Point, SketchLabel][] = [
    [sketch.up, { x: c.x, y: c.y - reach.y }, { x: c.x, y: c.y - reach.y - 12, text: "", align: "middle" }],
    [sketch.down, { x: c.x, y: c.y + reach.y }, { x: c.x, y: c.y + reach.y + 26, text: "", align: "middle" }],
    [sketch.left, { x: c.x - reach.x, y: c.y }, { x: c.x - reach.x - 8, y: c.y + 6, text: "", align: "end" }],
    [sketch.right, { x: c.x + reach.x, y: c.y }, { x: c.x + reach.x + 8, y: c.y + 6, text: "", align: "start" }],
  ];
  sides.forEach(([text, tip, label], index) => {
    if (!text) return;
    strokes.push(...handArrow(c, tip, seed + index));
    labels.push({ ...label, text });
  });
  if (sketch.center) labels.push({ x: c.x + 10, y: c.y - 10, text: sketch.center, align: "start", main: true });
  return { width, height, strokes, labels };
}

/** Items around a circle, with arrows from each to the next. */
function cycleShape(items: string[], seed: number): SketchShape {
  const width = 380;
  const height = 250;
  const c = { x: width / 2, y: height / 2 + 4 };
  const r = { x: 128, y: 86 };
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
  const at = (a: number) => ({ x: c.x + r.x * Math.cos(a), y: c.y + r.y * Math.sin(a) });
  const labels: SketchLabel[] = items.map((text, i) => {
    const p = at(angle(i));
    return { x: p.x, y: p.y + 6, text, align: "middle" };
  });
  const strokes: string[] = [];
  const gap = Math.min(0.5, Math.PI / items.length) * 0.75; // leave room for the labels
  items.forEach((_, i) => {
    const from = angle(i) + gap;
    const to = angle(i + 1) - gap;
    const steps = 8;
    const points = Array.from({ length: steps + 1 }, (_, k) => at(from + ((to - from) * k) / steps));
    const d = points.map((p, k) => `${k === 0 ? "M" : "L"} ${f(p.x)} ${f(p.y)}`).join(" ");
    const last = points[steps]!;
    const before = points[steps - 1]!;
    strokes.push(d, handArrow(before, last, seed + i)[1]!);
  });
  return { width, height, strokes, labels };
}

/** One thing on the left, its parts or kinds listed on the right with a line to each. */
function splitShape(center: string, items: string[], seed: number): SketchShape {
  const width = 400;
  const row = 36;
  const height = Math.max(110, items.length * row + 20);
  const c = { x: 112, y: height / 2 };
  const strokes: string[] = [];
  const labels: SketchLabel[] = [{ x: c.x - 6, y: c.y + 7, text: center, align: "end", main: true }];
  items.forEach((text, i) => {
    const y = 10 + row / 2 + i * row;
    strokes.push(handLine({ x: c.x + 6, y: c.y }, { x: 186, y: y - 4 }, seed + i));
    labels.push({ x: 194, y: y + 2, text, align: "start" });
  });
  return { width, height, strokes, labels };
}
