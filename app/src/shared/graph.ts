// A `graph` sketch: boxes or circles joined by arrows (a pipeline, an architecture, a network, a
// tree, a graph an algorithm walks), drawn by hand on a small grid. The nodes come in their
// order, each edge after them, so the board draws the picture the way a tutor would. Pure.
import type { BoardSketch } from "./contracts";
import {
  f,
  handArrow,
  wobble,
  type BoardColor,
  type Point,
  type SketchLabel,
  type SketchShape,
  type StrokeTone,
} from "./board";

const PAD = 18;
const ROW_H = 104;
const BOX_H = 48;
const BOX_MIN = 80;
const BOX_MAX = 176;
const RADIUS = 25;
const GAP = 5; // between an arrow's tip and the node it points at

/** A stroke's colour on the board, by highlighter colour. */
const EDGE_TONE: Record<BoardColor, StrokeTone> = { yellow: "c1", blue: "c2", pink: "c3", green: "c4", orange: "c5" };

type GraphNode = NonNullable<BoardSketch["nodes"]>[number];
type GraphEdge = NonNullable<BoardSketch["edges"]>[number];

interface Placed {
  node: GraphNode;
  c: Point;
  /** Half its width and height (a circle: its radius twice). */
  hw: number;
  hh: number;
  circle: boolean;
}

const cjk = (text: string) => /[㐀-鿿]/.test(text);

/** How wide a label is written on the board (22px handwriting). */
export function labelWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + (cjk(ch) ? 22 : 11.5), 0);
}

/** Grid places from the edges when the model gave none: each node one column right of the
 * nodes that point at it, stacked in a column in order. An edge back to a node listed earlier
 * (a loop, a way back) moves nothing, so a cycle stays readable left to right. */
export function layoutNodes(nodes: GraphNode[], edges: GraphEdge[]): { col: number; row: number }[] {
  if (nodes.every((n) => n.col != null && n.row != null)) {
    return nodes.map((n) => ({ col: n.col!, row: n.row! }));
  }
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const rank = nodes.map(() => 0);
  for (let lap = 0; lap < nodes.length; lap++) {
    let moved = false;
    for (const e of edges) {
      if (e.style === "dashed") continue; // a way back does not push a node on
      const a = index.get(e.from);
      const b = index.get(e.to);
      if (a === undefined || b === undefined || b < a) continue;
      if (rank[b]! < rank[a]! + 1) {
        rank[b] = rank[a]! + 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const rows = new Map<number, number>();
  return rank.map((col) => {
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    return { col, row };
  });
}

/** The point where the line from a node's centre towards `to` leaves the node, `GAP` beyond. */
function rim(p: Placed, to: Point): Point {
  const dx = to.x - p.c.x;
  const dy = to.y - p.c.y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = p.circle
    ? p.hw
    : Math.min(dx === 0 ? Infinity : p.hw / Math.abs(dx), dy === 0 ? Infinity : p.hh / Math.abs(dy)) * length;
  const t = (reach + GAP) / length;
  return { x: p.c.x + dx * t, y: p.c.y + dy * t };
}

/** A box with rounded corners, drawn as one wobbly stroke. */
function boxPath(p: Placed, seed: number): string {
  const r = 12;
  const w = (k: number) => wobble(seed * 5 + k) * 1.4;
  const x0 = p.c.x - p.hw;
  const x1 = p.c.x + p.hw;
  const y0 = p.c.y - p.hh;
  const y1 = p.c.y + p.hh;
  return [
    `M ${f(x0 + r)} ${f(y0 + w(1))}`,
    `L ${f(x1 - r)} ${f(y0 + w(2))}`,
    `Q ${f(x1)} ${f(y0)} ${f(x1 + w(3))} ${f(y0 + r)}`,
    `L ${f(x1 + w(4))} ${f(y1 - r)}`,
    `Q ${f(x1)} ${f(y1)} ${f(x1 - r)} ${f(y1 + w(5))}`,
    `L ${f(x0 + r)} ${f(y1 + w(6))}`,
    `Q ${f(x0)} ${f(y1)} ${f(x0 + w(7))} ${f(y1 - r)}`,
    `L ${f(x0 + w(8))} ${f(y0 + r)}`,
    `Q ${f(x0)} ${f(y0)} ${f(x0 + r)} ${f(y0 + w(1))}`,
  ].join(" ");
}

/** A circle, drawn as two arcs from its left side. */
function circlePath(p: Placed, seed: number): string {
  const r = p.hw + wobble(seed) * 0.8;
  const x = p.c.x - r;
  return `M ${f(x)} ${f(p.c.y)} a ${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a ${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
}

/** Whether the straight line between two centres runs through node `p` (with a margin). */
function crosses(a: Point, b: Point, p: Placed): boolean {
  for (let k = 1; k < 24; k++) {
    const x = a.x + ((b.x - a.x) * k) / 24;
    const y = a.y + ((b.y - a.y) * k) / 24;
    if (Math.abs(x - p.c.x) < p.hw + 6 && Math.abs(y - p.c.y) < p.hh + 6) return true;
  }
  return false;
}

/** A curved arrow through `control`: the shaft, and the head along the curve's end. */
function curvedArrow(a: Point, control: Point, b: Point): [string, string] {
  const shaft = `M ${f(a.x)} ${f(a.y)} Q ${f(control.x)} ${f(control.y)} ${f(b.x)} ${f(b.y)}`;
  const length = Math.hypot(b.x - control.x, b.y - control.y) || 1;
  const ux = (b.x - control.x) / length;
  const uy = (b.y - control.y) / length;
  const size = 9;
  const left = { x: b.x - ux * size - uy * size * 0.6, y: b.y - uy * size + ux * size * 0.6 };
  const right = { x: b.x - ux * size + uy * size * 0.6, y: b.y - uy * size - ux * size * 0.6 };
  return [shaft, `M ${f(left.x)} ${f(left.y)} L ${f(b.x)} ${f(b.y)} L ${f(right.x)} ${f(right.y)}`];
}

export function graphShape(sketch: BoardSketch, seed: number): SketchShape | null {
  const nodes = sketch.nodes ?? [];
  const edges = (sketch.edges ?? []).filter(
    (e) => nodes.some((n) => n.id === e.from) && nodes.some((n) => n.id === e.to) && e.from !== e.to,
  );
  if (nodes.length < 2) return null;
  const places = layoutNodes(nodes, edges);
  const sizes = nodes.map((n) => {
    const circle = n.shape === "circle";
    const text = labelWidth(n.label);
    // A circle's label longer than about 3 letters is written beside it, not in it.
    const hw = circle ? RADIUS : Math.min(BOX_MAX, Math.max(BOX_MIN, text + 30)) / 2;
    return { circle, hw, hh: circle ? RADIUS : BOX_H / 2 };
  });
  const colW = Math.max(150, ...sizes.map((s) => s.hw * 2 + 54));
  const cols = Math.max(...places.map((p) => p.col)) + 1;
  const rows = Math.max(...places.map((p) => p.row)) + 1;
  const width = PAD * 2 + cols * colW;
  const height = PAD * 2 + rows * ROW_H;
  const placed: Placed[] = nodes.map((node, i) => ({
    node,
    c: { x: PAD + (places[i]!.col + 0.5) * colW, y: PAD + (places[i]!.row + 0.5) * ROW_H },
    ...sizes[i]!,
  }));
  const byId = new Map(placed.map((p) => [p.node.id, p]));
  const strokes: string[] = [];
  const tones: (StrokeTone | null)[] = [];
  const fills: { d: string; color: BoardColor }[] = [];
  const labels: SketchLabel[] = [];

  placed.forEach((p, i) => {
    const d = p.circle ? circlePath(p, seed + i) : boxPath(p, seed + i);
    if (p.node.color) fills.push({ d, color: p.node.color });
    strokes.push(d);
    tones.push(null);
    const inside = !p.circle || labelWidth(p.node.label) <= p.hw * 2 - 8;
    labels.push(
      inside
        ? { x: p.c.x, y: p.c.y + 7, text: p.node.label, align: "middle", main: p.circle }
        : { x: p.c.x, y: p.c.y + p.hh + 24, text: p.node.label, align: "middle" },
    );
  });

  edges.forEach((e, i) => {
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    // Two edges between the same nodes (there and back) are drawn side by side.
    const back = edges.some((o) => o.from === e.to && o.to === e.from);
    const dx = b.c.x - a.c.x;
    const dy = b.c.y - a.c.y;
    const length = Math.hypot(dx, dy) || 1;
    // The normal pointing up (or left): the side an edge bends to and its label goes.
    let nx = -dy / length;
    let ny = dx / length;
    if (ny > 0 || (ny === 0 && nx > 0)) [nx, ny] = [-nx, -ny];
    const tone: StrokeTone | null = e.style === "dashed" ? "dashed" : e.color ? EDGE_TONE[e.color] : null;
    const blockers = placed.filter((p) => p !== a && p !== b && crosses(a.c, b.c, p));
    let shaft: string;
    let head: string;
    let mid: Point;
    if (blockers.length > 0) {
      // A straight line would run through another node: an arc over it.
      const clear = Math.max(...blockers.map((p) => p.hh)) + 26;
      const control = { x: (a.c.x + b.c.x) / 2 + nx * clear * 2, y: (a.c.y + b.c.y) / 2 + ny * clear * 2 };
      const start = rim(a, control);
      const end = rim(b, control);
      [shaft, head] = curvedArrow(start, control, end);
      mid = { x: (start.x + end.x) / 4 + control.x / 2, y: (start.y + end.y) / 4 + control.y / 2 };
    } else {
      const shift = back ? 8 : 0;
      const from = rim(a, b.c);
      const to = rim(b, a.c);
      const start = { x: from.x + nx * shift, y: from.y + ny * shift };
      const end = { x: to.x + nx * shift, y: to.y + ny * shift };
      [shaft, head] = handArrow(start, end, seed * 3 + i) as [string, string];
      mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    }
    strokes.push(shaft);
    tones.push(tone);
    if (e.style !== "line") {
      strokes.push(head);
      tones.push(tone === "dashed" ? null : (tone ?? null));
    }
    if (e.label) {
      // Beside the edge's middle, on its upper side (an edge drawn back: on its own side).
      const side = back && blockers.length === 0 && e.from > e.to ? -1 : 1;
      labels.push({ x: mid.x + nx * 16 * side, y: mid.y + ny * 16 * side + 6, text: e.label, align: "middle" });
    }
  });

  return { width, height, strokes, tones, fills, labels };
}
