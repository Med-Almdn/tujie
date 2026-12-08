// The dark board: the explanation handwritten on a dark sheet over the screen, one block per
// element (a heading, a few lines with highlighter on key words, sometimes a small sketch), each
// written when the voice reaches it. This file is the pure part: the board's place on the screen,
// its columns, where highlighter goes in a line, and the sketches' strokes and labels.
// No DOM here, so all of it is unit-tested; the glass window draws it.
import type { BoardSketch } from "./contracts";
import type { OverlayRect } from "./ipc/channels";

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
}

export interface BoardScene {
  title: string;
  blocks: BoardBlockScene[];
}

// ---- the board on the screen --------------------------------------------------------------

const MARGIN = 0.035; // of the screen, around the board
const MAX_WIDTH = 1500;
const TOOLBAR_GAP = 18;

/** Where the board goes: most of the screen, centred, ending above the toolbar when it sits in
 * the lower half of the screen. */
export function boardRect(viewport: { width: number; height: number }, avoid: OverlayRect[]): OverlayRect {
  const margin = Math.round(Math.min(viewport.width, viewport.height) * MARGIN);
  const width = Math.min(MAX_WIDTH, viewport.width - margin * 2);
  let bottom = viewport.height - margin;
  for (const rect of avoid) {
    if (rect.y > viewport.height / 2) bottom = Math.min(bottom, rect.y - TOOLBAR_GAP);
  }
  const top = margin;
  return { x: Math.round((viewport.width - width) / 2), y: top, width, height: Math.max(200, bottom - top) };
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
}

export interface SketchShape {
  width: number;
  height: number;
  /** Pen strokes (SVG path data), in drawing order. */
  strokes: string[];
  labels: SketchLabel[];
}

interface Point {
  x: number;
  y: number;
}

/** A small, repeatable wobble, so strokes look drawn by hand. */
function wobble(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 2;
}

const f = (n: number) => n.toFixed(1);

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
function handLine(a: Point, b: Point, seed: number): string {
  return handArrow(a, b, seed)[0]!;
}

/** The strokes and labels of an SVG sketch, or null for kinds drawn as text (chain, table). */
export function sketchShape(sketch: BoardSketch, seed = 1): SketchShape | null {
  if (sketch.kind === "cross") return crossShape(sketch, seed);
  if (sketch.kind === "cycle") return cycleShape(sketch.items ?? [], seed);
  if (sketch.kind === "split") return splitShape(sketch.center ?? "", sketch.items ?? [], seed);
  return null;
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
