// Plots and figures on the dark board, as strokes and labels (pure, unit-tested; the glass draws
// them). A plot is y = f(x) curves on axes, with named points and lines between them (a tangent,
// a secant, a step). A figure is geometry drawn to scale: points, segments and vectors,
// shaded polygons, circles and angle marks. The agent has already checked that every curve
// parses and every name exists; anything that still does not hold is skipped, not drawn wrong.
import type { BoardSketch } from "./contracts";
import { f, handArrow, handLine, shortNumber, wobble } from "./board";
import type { BoardColor, Point, SketchLabel, SketchShape, StrokeTone } from "./board";
import { parseExpr, sampleExpr, type Fn } from "./expr";

type Named = NonNullable<BoardSketch["points"]>[number];

class Pen {
  strokes: string[] = [];
  tones: (StrokeTone | null)[] = [];
  fills: { d: string; color: BoardColor }[] = [];
  dots: Point[] = [];
  labels: SketchLabel[] = [];

  stroke(d: string, tone: StrokeTone | null = null): void {
    this.strokes.push(d);
    this.tones.push(tone);
  }

  segment(a: Point, b: Point, style: "line" | "arrow" | "dashed" | undefined, seed: number, tone?: StrokeTone): void {
    if (style === "arrow") for (const d of handArrow(a, b, seed)) this.stroke(d, tone ?? null);
    else this.stroke(handLine(a, b, seed), style === "dashed" ? "dashed" : (tone ?? null));
  }

  shape(width: number, height: number): SketchShape {
    return {
      width,
      height,
      strokes: this.strokes,
      tones: this.tones,
      fills: this.fills,
      dots: this.dots,
      labels: this.labels,
    };
  }
}

const CURVE_TONES: StrokeTone[] = ["c1", "c2", "c3"];

/** A short, readable number for an axis end: 2, -3.5, 0.25, 1000. */
function tick(value: number): string {
  return shortNumber(Math.abs(value) < 1e-9 ? 0 : value);
}

/** A label beside point `p`, pushed away from `from` (the figure's middle) so it sits outside. */
function besidePoint(p: Point, from: Point, text: string): SketchLabel {
  const dx = p.x - from.x;
  const dy = p.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const x = p.x + (dx / length) * 16;
  const y = p.y + (dy / length) * 16 + 7;
  const align = Math.abs(dx / length) < 0.35 ? "middle" : dx > 0 ? "start" : "end";
  return { x, y, text, align };
}

/** A label at the middle of a→b, beside the line (on the side away from `away`). */
function besideSegment(a: Point, b: Point, away: Point, text: string): SketchLabel {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let nx = -(b.y - a.y) / length;
  let ny = (b.x - a.x) / length;
  if (nx * (away.x - mid.x) + ny * (away.y - mid.y) > 0) {
    nx = -nx;
    ny = -ny;
  }
  const x = mid.x + nx * 16;
  const y = mid.y + ny * 16 + 7;
  return { x, y, text, align: Math.abs(nx) < 0.35 ? "middle" : nx > 0 ? "start" : "end" };
}

// ---- plot ---------------------------------------------------------------------------------

const PLOT = { width: 440, height: 290, left: 46, right: 24, top: 22, bottom: 36 };
const SAMPLES = 160;

interface Curve {
  fn: Fn;
  label?: string;
}

/** y = f(x) on axes. The y range is the one given, else what the curves and points reach. */
export function plotShape(sketch: BoardSketch, seed: number): SketchShape | null {
  const [x0, x1] = sketch.x_range ?? [-5, 5];
  if (!(x1 > x0)) return null;
  const curves: Curve[] = [];
  for (const c of sketch.curves ?? []) {
    try {
      curves.push({ fn: parseExpr(c.expr), ...(c.label ? { label: c.label } : {}) });
    } catch {
      // not a function of x: skipped
    }
  }
  const points = sketch.points ?? [];
  if (curves.length === 0 && points.length === 0) return null;

  const xs = Array.from({ length: SAMPLES + 1 }, (_, i) => x0 + ((x1 - x0) * i) / SAMPLES);
  const values = curves.map((c) => xs.map((x) => sampleExpr(c.fn, x)));
  let [y0, y1] = sketch.y_range ?? niceRange(yRange(values, points));
  if (!(y1 > y0)) [y0, y1] = [y0 - 1, y0 + 1];

  const { width, height, left, right, top, bottom } = PLOT;
  const px = (x: number) => left + ((x - x0) / (x1 - x0)) * (width - left - right);
  const py = (y: number) => height - bottom - ((y - y0) / (y1 - y0)) * (height - top - bottom);
  const pen = new Pen();

  // Axes: through zero when zero is in range, else along the frame's edge.
  const ax = y0 <= 0 && 0 <= y1 ? py(0) : height - bottom;
  const ay = x0 <= 0 && 0 <= x1 ? px(0) : left;
  for (const d of handArrow({ x: left - 6, y: ax }, { x: width - 6, y: ax }, seed)) pen.stroke(d, "axis");
  for (const d of handArrow({ x: ay, y: height - bottom + 6 }, { x: ay, y: 6 }, seed + 1)) pen.stroke(d, "axis");
  pen.labels.push({ x: px(x0), y: ax + 22, text: tick(x0), align: "middle", small: true });
  pen.labels.push({ x: px(x1), y: ax + 22, text: tick(x1), align: "end", small: true });
  pen.labels.push({ x: ay - 8, y: py(y1) + 6, text: tick(y1), align: "end", small: true });
  if (y0 < 0 || ay !== px(0)) pen.labels.push({ x: ay - 8, y: py(y0) + 6, text: tick(y0), align: "end", small: true });
  if (sketch.x_label) pen.labels.push({ x: width - 4, y: ax - 10, text: sketch.x_label, align: "end", small: true });
  if (sketch.y_label) pen.labels.push({ x: ay + 10, y: 18, text: sketch.y_label, align: "start", small: true });

  // Curves: one path each, broken where undefined, off the plot, or jumping (an asymptote).
  const span = y1 - y0;
  curves.forEach((curve, k) => {
    const ys = values[k]!;
    let d = "";
    let open = false;
    let last: { x: number; y: number } | null = null;
    xs.forEach((x, i) => {
      const y = ys[i];
      const inside = y !== null && y !== undefined && y >= y0 - span * 0.05 && y <= y1 + span * 0.05;
      const jump = last !== null && y !== null && y !== undefined && Math.abs(y - last.y) > span * 0.6;
      if (!inside || jump) {
        open = false;
        last = inside ? { x, y: y! } : null;
        if (!inside) return;
      }
      const clamped = Math.min(Math.max(y!, y0), y1);
      d += `${open ? "L" : "M"} ${f(px(x))} ${f(py(clamped))} `;
      open = true;
      last = { x, y: y! };
    });
    if (d) pen.stroke(d.trim(), CURVE_TONES[k]!);
    if (curve.label) {
      // Written near the curve's right end that is on the plot.
      const at = [...xs.keys()].reverse().find((i) => ys[i] !== null && ys[i]! >= y0 && ys[i]! <= y1);
      if (at !== undefined)
        pen.labels.push({ x: px(xs[at]!) - 4, y: py(ys[at]!) - 12, text: curve.label, align: "end" });
    }
  });

  // On a plot a point's label goes above and left of it, off the curve through it.
  drawNamed(
    pen,
    sketch,
    points,
    (p) => ({ x: px(p.x), y: py(p.y) }),
    seed,
    (q, _name, text) => ({
      x: q.x - 10,
      y: q.y - 12,
      text,
      align: "end",
    }),
  );
  return pen.shape(width, height);
}

/** Axis ends rounded to a readable step (4.26 -> 4.5), from 0 when nothing goes below it. */
export function niceRange([low, high]: [number, number]): [number, number] {
  const step = niceStep((high - low) / 5);
  const nice = (v: number, up: boolean) => (up ? Math.ceil(v / step) : Math.floor(v / step)) * step;
  return [low >= -step * 0.5 && low < 0 ? 0 : nice(low, false), nice(high, true)];
}

function niceStep(raw: number): number {
  const power = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}

function yRange(values: (number | null)[][], points: Named[]): [number, number] {
  const ys = [...values.flat().filter((y): y is number => y !== null), ...points.map((p) => p.y)];
  if (ys.length === 0) return [-5, 5];
  // Ignore the extreme tails (an asymptote's spike): the 3rd to 97th percentile.
  const sorted = [...ys].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.03)]!;
  const hi = sorted[Math.ceil(sorted.length * 0.97) - 1]!;
  const low = Math.min(lo, ...points.map((p) => p.y));
  const high = Math.max(hi, ...points.map((p) => p.y));
  const pad = (high - low || 2) * 0.12;
  return [low >= 0 && low - pad < 0 ? 0 : low - pad, high + pad];
}

/** Segments between named points, the points as dots, and their labels. */
function drawNamed(
  pen: Pen,
  sketch: BoardSketch,
  points: Named[],
  place: (p: Named) => Point,
  seed: number,
  labelAt?: (q: Point, name: string, text: string) => SketchLabel,
): Map<string, Point> {
  const at = new Map(points.map((p) => [p.name, place(p)]));
  const xs = [...at.values()];
  const middle = xs.length
    ? { x: xs.reduce((s, p) => s + p.x, 0) / xs.length, y: xs.reduce((s, p) => s + p.y, 0) / xs.length }
    : { x: 0, y: 0 };
  (sketch.segments ?? []).forEach((s, i) => {
    const a = at.get(s.from);
    const b = at.get(s.to);
    if (!a || !b) return;
    pen.segment(a, b, s.style, seed + 10 + i);
    if (s.label) pen.labels.push(besideSegment(a, b, middle, s.label));
  });
  for (const p of points) {
    const q = at.get(p.name)!;
    pen.dots.push(q);
    const text = p.label ?? p.name;
    if (text) pen.labels.push({ ...(labelAt ? labelAt(q, p.name, text) : besidePoint(q, middle, text)), main: true });
  }
  return at;
}

// ---- figure -------------------------------------------------------------------------------

const FIGURE = { maxWidth: 400, maxHeight: 270, pad: 34 };

/** Geometry drawn to scale (one unit is the same length across and up), y up. */
export function figureShape(sketch: BoardSketch, seed: number): SketchShape | null {
  const points = sketch.points ?? [];
  if (points.length < 2) return null;
  const byName = new Map(points.map((p) => [p.name, p]));
  // The extent: every point and every circle's edge.
  let minX = Math.min(...points.map((p) => p.x));
  let maxX = Math.max(...points.map((p) => p.x));
  let minY = Math.min(...points.map((p) => p.y));
  let maxY = Math.max(...points.map((p) => p.y));
  for (const c of sketch.circles ?? []) {
    const p = byName.get(c.center);
    if (!p) continue;
    minX = Math.min(minX, p.x - c.radius);
    maxX = Math.max(maxX, p.x + c.radius);
    minY = Math.min(minY, p.y - c.radius);
    maxY = Math.max(maxY, p.y + c.radius);
  }
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const { maxWidth, maxHeight, pad } = FIGURE;
  const scale = Math.min((maxWidth - 2 * pad) / spanX, (maxHeight - 2 * pad) / spanY);
  const width = Math.max(160, spanX * scale + 2 * pad);
  const height = Math.max(120, spanY * scale + 2 * pad);
  const ox = (width - spanX * scale) / 2;
  const oy = (height - spanY * scale) / 2;
  const place = (p: { x: number; y: number }): Point => ({
    x: ox + (p.x - minX) * scale,
    y: height - oy - (p.y - minY) * scale,
  });
  const pen = new Pen();
  const at = new Map(points.map((p) => [p.name, place(p)]));

  (sketch.polygons ?? []).forEach((poly, i) => {
    const corners = poly.points.map((n) => at.get(n)).filter((p): p is Point => p !== undefined);
    if (corners.length < 3) return;
    const d = corners.map((p, k) => `${k === 0 ? "M" : "L"} ${f(p.x)} ${f(p.y)}`).join(" ") + " Z";
    pen.fills.push({ d, color: poly.color ?? "blue" });
    corners.forEach((p, k) => pen.stroke(handLine(p, corners[(k + 1) % corners.length]!, seed + 30 + i * 7 + k)));
  });

  (sketch.circles ?? []).forEach((c, i) => {
    const center = at.get(c.center);
    if (!center) return;
    const r = c.radius * scale;
    const steps = 48;
    const w = (k: number) => 1 + wobble(seed + 50 + i * 5 + k) * 0.015;
    const d = Array.from({ length: steps + 1 }, (_, k) => {
      const a = (k / steps) * Math.PI * 2;
      return `${k === 0 ? "M" : "L"} ${f(center.x + r * w(k % 6) * Math.cos(a))} ${f(center.y + r * w(k % 6) * Math.sin(a))}`;
    }).join(" ");
    pen.stroke(d);
    if (c.label)
      pen.labels.push({ x: center.x + r * 0.72 + 6, y: center.y - r * 0.72 - 6, text: c.label, align: "start" });
  });

  for (const angle of sketch.angles ?? []) {
    const v = at.get(angle.at);
    const a = at.get(angle.from);
    const b = at.get(angle.to);
    if (!v || !a || !b) continue;
    const ua = unit(v, a);
    const ub = unit(v, b);
    if (angle.right) {
      const s = 14;
      const p1 = { x: v.x + ua.x * s, y: v.y + ua.y * s };
      const p2 = { x: p1.x + ub.x * s, y: p1.y + ub.y * s };
      const p3 = { x: v.x + ub.x * s, y: v.y + ub.y * s };
      pen.stroke(`M ${f(p1.x)} ${f(p1.y)} L ${f(p2.x)} ${f(p2.y)} L ${f(p3.x)} ${f(p3.y)}`);
    } else {
      const r = 24;
      const start = Math.atan2(ua.y, ua.x);
      let sweep = Math.atan2(ub.y, ub.x) - start;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const steps = 12;
      const d = Array.from({ length: steps + 1 }, (_, k) => {
        const t = start + (sweep * k) / steps;
        return `${k === 0 ? "M" : "L"} ${f(v.x + r * Math.cos(t))} ${f(v.y + r * Math.sin(t))}`;
      }).join(" ");
      pen.stroke(d);
    }
    if (angle.label) {
      const bx = ua.x + ub.x;
      const by = ua.y + ub.y;
      const length = Math.hypot(bx, by) || 1;
      pen.labels.push({
        x: v.x + (bx / length) * 44,
        y: v.y + (by / length) * 44 + 7,
        text: angle.label,
        align: "middle",
      });
    }
  }

  // A point at the centre of a circle has its label outside the circle.
  const ring = new Map((sketch.circles ?? []).map((c) => [c.center, c.radius * scale]));
  const middle = { x: width / 2, y: height / 2 };
  drawNamed(
    pen,
    sketch,
    points,
    (p) => at.get(p.name)!,
    seed,
    (q, name, text) => {
      const label = besidePoint(q, middle, text);
      const r = ring.get(name);
      if (!r) return label;
      const ux = label.x - q.x;
      const uy = label.y - 7 - q.y;
      const length = Math.hypot(ux, uy) || 1;
      return { ...label, x: q.x + (ux / length) * (r + 12), y: q.y + (uy / length) * (r + 12) + 7 };
    },
  );
  return pen.shape(width, height);
}

function unit(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

const CROP_WIDTH = 360; // the piece of the screen, drawn at most this wide
const CROP_LABELS = 210; // the column of labels to its right
const LABEL_GAP = 34;

/** A piece of the user's screen with a hand-drawn ring around each quoted part and an arrow to it
 * from its label, in a column on the right. Labels keep the pointers' top-to-bottom order. */
export function cropShape(sketch: BoardSketch, seed: number): SketchShape | null {
  const [w, h] = sketch.image_size ?? [];
  const pointers = (sketch.pointers ?? []).filter((p) => p.box?.length === 4);
  if (!sketch.image || !w || !h || pointers.length === 0) return null;
  const s = Math.min(1, CROP_WIDTH / w);
  const iw = w * s;
  const ih = h * s;
  const height = Math.max(ih, pointers.length * LABEL_GAP + 8);
  const top = (height - ih) / 2;
  const pen = new Pen();
  const rings = pointers
    .map((p) => {
      const [x1, y1, x2, y2] = p.box!.map((v) => v * s) as [number, number, number, number];
      return { label: p.label, x1: x1 - 3, y1: top + y1 - 3, x2: x2 + 3, y2: top + y2 + 3 };
    })
    .sort((a, b) => a.y1 + a.y2 - (b.y1 + b.y2));
  // Each label as level with its ring as it can be, never closer than LABEL_GAP to the one above.
  const ys: number[] = [];
  rings.forEach((r, i) => ys.push(Math.max((r.y1 + r.y2) / 2, i ? ys[i - 1]! + LABEL_GAP : 14)));
  const over = ys.length ? ys[ys.length - 1]! - (height - 12) : 0;
  if (over > 0) for (let i = 0; i < ys.length; i++) ys[i] = Math.max(14 + i * LABEL_GAP, ys[i]! - over);
  rings.forEach((r, i) => {
    const corners: Point[] = [
      { x: r.x1, y: r.y1 },
      { x: r.x2, y: r.y1 },
      { x: r.x2, y: r.y2 },
      { x: r.x1, y: r.y2 },
    ];
    corners.forEach((c, k) => pen.stroke(handLine(c, corners[(k + 1) % 4]!, seed + i * 7 + k), "c1"));
    const y = ys[i]!;
    pen.segment({ x: iw + 18, y }, { x: r.x2 + 4, y: (r.y1 + r.y2) / 2 }, "arrow", seed + i * 13);
    pen.labels.push({ x: iw + 24, y: y + 6, text: r.label, align: "start" });
  });
  return { ...pen.shape(iw + CROP_LABELS, height), image: { href: sketch.image, x: 0, y: top, width: iw, height: ih } };
}
