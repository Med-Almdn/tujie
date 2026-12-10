// The user's own drawing on the board: pen, highlighter, arrows, boxes, circles and text notes,
// with an eraser and undo. Pure (no DOM), so every rule here is tested; the glass draws it.

export type InkTool = "pen" | "highlighter" | "arrow" | "rect" | "ellipse" | "text" | "eraser";

export interface Pt {
  x: number;
  y: number;
}

export interface StrokeShape {
  id: number;
  color: string;
  kind: "pen" | "highlighter";
  width: number;
  points: Pt[];
}

export interface BoxShape {
  id: number;
  color: string;
  kind: "arrow" | "rect" | "ellipse";
  width: number;
  from: Pt;
  to: Pt;
}

export interface TextShape {
  id: number;
  color: string;
  kind: "text";
  at: Pt;
  text: string;
  size: number;
  /** Its measured size, for the eraser. */
  w: number;
  h: number;
}

export type InkShape = StrokeShape | BoxShape | TextShape;

export const isStroke = (s: InkShape): s is StrokeShape => s.kind === "pen" || s.kind === "highlighter";
export const isBox = (s: InkShape): s is BoxShape => s.kind === "arrow" || s.kind === "rect" || s.kind === "ellipse";

export const INK_COLORS = ["#FF5A7A", "#FFD23F", "#4ADE9B", "#16C8F5", "#FFFFFF"] as const;
export const PEN_WIDTH = 3.5;
export const HIGHLIGHTER_WIDTH = 18;
export const TEXT_SIZE = 22;

const distToSegment = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** The ellipse inside the box from `from` to `to`, as points (for drawing and hit-testing). */
export function ellipsePoints(from: Pt, to: Pt, steps = 48): Pt[] {
  const cx = (from.x + to.x) / 2;
  const cy = (from.y + to.y) / 2;
  const rx = Math.abs(to.x - from.x) / 2;
  const ry = Math.abs(to.y - from.y) / 2;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  });
}

/** The two ends of an arrow's head at `to`. */
export function arrowHead(from: Pt, to: Pt, size = 16): [Pt, Pt] {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const at = (turn: number): Pt => ({
    x: to.x - size * Math.cos(angle + turn),
    y: to.y - size * Math.sin(angle + turn),
  });
  return [at(Math.PI / 7), at(-Math.PI / 7)];
}

const polyline = (points: Pt[], p: Pt): number => {
  if (points.length === 1) return Math.hypot(p.x - points[0]!.x, p.y - points[0]!.y);
  let best = Infinity;
  for (let i = 1; i < points.length; i++) best = Math.min(best, distToSegment(p, points[i - 1]!, points[i]!));
  return best;
};

/** Whether the eraser at `p` (radius `r`) touches the shape. */
export function hits(shape: InkShape, p: Pt, r: number): boolean {
  switch (shape.kind) {
    case "pen":
    case "highlighter":
      return polyline(shape.points, p) <= r + shape.width / 2;
    case "arrow":
      return distToSegment(p, shape.from, shape.to) <= r + shape.width / 2;
    case "rect": {
      const { from: a, to: b } = shape;
      const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
      return polyline(corners, p) <= r + shape.width / 2;
    }
    case "ellipse":
      return polyline(ellipsePoints(shape.from, shape.to), p) <= r + shape.width / 2;
    case "text":
      return (
        p.x >= shape.at.x - r &&
        p.x <= shape.at.x + shape.w + r &&
        p.y >= shape.at.y - r &&
        p.y <= shape.at.y + shape.h + r
      );
  }
}

/** Drops points closer than `min` px to the previous one (a steadier, lighter line). */
export function addPoint(points: Pt[], p: Pt, min = 1.5): Pt[] {
  const last = points[points.length - 1];
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < min) return points;
  return [...points, p];
}

type Step = { add: InkShape } | { remove: InkShape[] };

/** The drawing and its history: every change can be undone and redone. */
export class InkDoc {
  private shapes: InkShape[] = [];
  private done: Step[] = [];
  private undone: Step[] = [];
  private next = 1;

  all(): readonly InkShape[] {
    return this.shapes;
  }

  newId(): number {
    return this.next++;
  }

  add(shape: InkShape): void {
    this.apply({ add: shape });
    this.done.push({ add: shape });
    this.undone = [];
  }

  /** Erases what the eraser at `p` touches; true when something went. */
  eraseAt(p: Pt, r: number): boolean {
    const gone = this.shapes.filter((s) => hits(s, p, r));
    if (gone.length === 0) return false;
    this.apply({ remove: gone });
    this.done.push({ remove: gone });
    this.undone = [];
    return true;
  }

  clear(): void {
    if (this.shapes.length === 0) return;
    const gone = [...this.shapes];
    this.apply({ remove: gone });
    this.done.push({ remove: gone });
    this.undone = [];
  }

  undo(): boolean {
    const step = this.done.pop();
    if (!step) return false;
    this.revert(step);
    this.undone.push(step);
    return true;
  }

  redo(): boolean {
    const step = this.undone.pop();
    if (!step) return false;
    this.apply(step);
    this.done.push(step);
    return true;
  }

  canUndo(): boolean {
    return this.done.length > 0;
  }

  canRedo(): boolean {
    return this.undone.length > 0;
  }

  private apply(step: Step): void {
    if ("add" in step) this.shapes = [...this.shapes, step.add];
    else {
      const ids = new Set(step.remove.map((s) => s.id));
      this.shapes = this.shapes.filter((s) => !ids.has(s.id));
    }
  }

  private revert(step: Step): void {
    if ("add" in step) this.shapes = this.shapes.filter((s) => s.id !== step.add.id);
    else this.shapes = [...this.shapes, ...step.remove].sort((a, b) => a.id - b.id);
  }
}
