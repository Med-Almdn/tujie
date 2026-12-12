// The glass: drawing over the real document (word highlights, underlines, handwritten notes with
// arrows). The panel describes the whole picture as a GlassScene in physical screen pixels; main
// turns it into a GlassSceneDraw in the glass window's CSS pixels; the glass window places the
// notes in free space beside the selection (placeNotes, below) and draws.
// Pure: no Electron or DOM here, so placement is unit-tested.
import type { Box, OverlayRect } from "./ipc/channels";
import { InkCoverage, type InkMap } from "./inkMap";
import type { BoardScene } from "./board";

export interface GlassNote {
  /** Stable id (the element's): a note is written (animated) once, then stays. */
  id: string;
  text: string;
  /** The source words the note explains; its arrow points here. */
  anchor: Box;
  /** False for notes of elements already explained: their arrows fade. */
  active?: boolean;
  /** The element's number (1, 2, 3…): shown on the note and at the start of its words. */
  n?: number;
}

export interface GlassUnderline {
  id: string;
  /** One box per source line; each gets its own pen stroke. */
  boxes: Box[];
  n?: number;
  /** The source words (to pick a mark: numbers get circled). */
  words?: string;
  /** False for elements already explained: their marks fade while another is being explained. */
  active?: boolean;
}

export interface GlassMark {
  box: Box;
  /** The word being spoken now (stronger), or one already spoken. */
  current: boolean;
}

/** What the glass shows, in physical screen pixels (as the agent sends boxes). */
export interface GlassScene {
  /** The user's selection: notes go in the free space beside it. */
  selection: Box;
  underlines: GlassUnderline[];
  marks: GlassMark[];
  notes: GlassNote[];
  /** The dark board: when there is one, the explanation is written on it instead of beside the
   * selection. */
  board?: BoardScene;
}

export interface GlassNoteDraw {
  id: string;
  text: string;
  anchor: OverlayRect;
  active?: boolean;
  n?: number;
}

/** The same scene in CSS pixels of the glass window, plus what it must not cover. */
export interface GlassSceneDraw {
  selection: OverlayRect;
  underlines: { id: string; rects: OverlayRect[]; n?: number; words?: string; active?: boolean }[];
  marks: { rect: OverlayRect; current: boolean }[];
  notes: GlassNoteDraw[];
  /** Areas notes must not cover (the TuJie panel). */
  avoid: OverlayRect[];
  viewport: { width: number; height: number };
  /** Where the screen was blank when the user selected; notes are written there when it is known. */
  ink?: InkMap;
  board?: BoardScene;
  /** The learner made the board smaller. */
  compact?: boolean;
}

// ---- note layout ----------------------------------------------------------------------------

export const NOTE_FONT_PX = 22;
export const NOTE_MAX_WIDTH = 280;
const LINE_HEIGHT = 1.35;
const GAP = 28; // between the selection and the notes
const MARGIN = 8; // from the screen edge
const SPACING = 10; // between two notes

const CJK = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;

/** Chinese notes are written in a brush-like Kai face, others in a handwriting face. */
export function isCjkNote(text: string): boolean {
  return CJK.test(text);
}

/** Estimated size of a note at NOTE_FONT_PX: Chinese characters ~1 em, others ~0.55 em. */
export function noteSize(text: string, maxWidth = NOTE_MAX_WIDTH): { width: number; height: number } {
  let units = 0;
  for (const char of text) units += CJK.test(char) ? 1 : 0.55;
  const oneLine = units * NOTE_FONT_PX + 8;
  const lines = Math.max(1, Math.ceil(oneLine / maxWidth));
  return {
    width: Math.min(oneLine, maxWidth),
    height: Math.round(lines * NOTE_FONT_PX * LINE_HEIGHT + 6),
  };
}

/** Width of the number badge written before a numbered note. */
export const BADGE_W = 26;

/** A note's size with its number badge, if it has one. */
export function noteBox(
  note: Pick<GlassNoteDraw, "text" | "n">,
  maxWidth = NOTE_MAX_WIDTH,
): { width: number; height: number } {
  if (note.n === undefined) return noteSize(note.text, maxWidth);
  const size = noteSize(note.text, maxWidth - BADGE_W);
  return { width: size.width + BADGE_W, height: size.height };
}

export type NoteSide = "right" | "left" | "below" | "above";

export interface PlacedNote {
  id: string;
  rect: OverlayRect;
  side: NoteSide;
  /** Arrow from the note's edge to the anchor's nearest edge. */
  arrow: { from: { x: number; y: number }; to: { x: number; y: number } };
  /** False when the arrow would be long or cut through text: the matching numbers link them instead. */
  showArrow: boolean;
}

function overlaps(a: OverlayRect, b: OverlayRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function centreY(rect: OverlayRect): number {
  return rect.y + rect.height / 2;
}

/** The side of the selection with room for the widest note, away from the panel. */
function chooseSide(scene: GlassSceneDraw, width: number, height: number): NoteSide {
  const { selection: sel, viewport, avoid } = scene;
  const column = (x: number): OverlayRect => ({ x, y: sel.y, width, height: Math.max(sel.height, height) });
  const fits = (rect: OverlayRect) =>
    rect.x >= MARGIN && rect.x + rect.width <= viewport.width - MARGIN && !avoid.some((a) => overlaps(a, rect));
  if (fits(column(sel.x + sel.width + GAP))) return "right";
  if (fits(column(sel.x - GAP - width))) return "left";
  const spaceBelow = viewport.height - (sel.y + sel.height) - GAP - MARGIN;
  const spaceAbove = sel.y - GAP - MARGIN;
  // Without a free column, the side with more room wins even if the panel is there.
  if (spaceBelow >= height || spaceBelow >= spaceAbove) {
    const rightRoom = viewport.width - (sel.x + sel.width) - GAP - MARGIN;
    const leftRoom = sel.x - GAP - MARGIN;
    if (Math.max(rightRoom, leftRoom) >= width * 0.8 && spaceBelow < height)
      return rightRoom >= leftRoom ? "right" : "left";
    return "below";
  }
  return "above";
}

/** Places each note beside the selection, level with its anchor, without overlapping. */
export function placeNotes(scene: GlassSceneDraw): PlacedNote[] {
  if (scene.ink && scene.notes.length > 0) return placeInBlank(scene, scene.ink);
  const sized = scene.notes.map((note) => ({ note, size: noteBox(note) }));
  if (sized.length === 0) return [];
  const widest = Math.max(...sized.map((s) => s.size.width));
  const tallest = Math.max(...sized.map((s) => s.size.height));
  const side = chooseSide(scene, widest, tallest);
  const { selection: sel, viewport } = scene;
  const placed: PlacedNote[] = [];
  // Each arrow lands on the last underlined line of its words, at the selection's edge, so it
  // never crosses the text; the underline (same ink) carries the eye to the words themselves.
  const lastLine = new Map(scene.underlines.map((u) => [u.id, u.rects[u.rects.length - 1]]));
  const target = (note: GlassNoteDraw): OverlayRect => lastLine.get(note.id) ?? note.anchor;

  if (side === "right" || side === "left") {
    // A column; each note level with its anchor, pushed down past the one above it.
    const order = [...sized].sort((a, b) => centreY(target(a.note)) - centreY(target(b.note)));
    let nextTop = MARGIN;
    const rects = order.map(({ note, size }) => {
      const x = side === "right" ? sel.x + sel.width + GAP : sel.x - GAP - size.width;
      const y = Math.max(centreY(target(note)) - size.height / 2, nextTop);
      nextTop = y + size.height + SPACING;
      return { note, rect: { x: Math.max(MARGIN, x), y, width: size.width, height: size.height } };
    });
    // If the column runs off the bottom, slide it all up (never above the screen's top).
    const overflow = nextTop - SPACING - (viewport.height - MARGIN);
    if (overflow > 0) for (const r of rects) r.rect.y = Math.max(MARGIN, r.rect.y - overflow);
    for (const { note, rect } of rects) {
      const fromX = side === "right" ? rect.x - 4 : rect.x + rect.width + 4;
      const toX = side === "right" ? sel.x + sel.width + 2 : sel.x - 2;
      placed.push({
        id: note.id,
        rect,
        side,
        arrow: { from: { x: fromX, y: centreY(rect) }, to: { x: toX, y: centreY(target(note)) } },
        showArrow: true,
      });
    }
  } else {
    // Rows under (or over) the selection: each note as near as it can be to its words' x, left
    // to right, so the arrows run side by side instead of crossing; wrapping as needed.
    const lineOf = (note: GlassNoteDraw) => (side === "below" ? target(note) : note.anchor);
    const midX = (note: GlassNoteDraw) => lineOf(note).x + lineOf(note).width / 2;
    const order = [...sized].sort((a, b) => midX(a.note) - midX(b.note));
    const step = tallest + SPACING;
    // Rows end before the panel if it is beside the rows' band.
    const bandTop = side === "below" ? sel.y + sel.height : 0;
    const bandBottom = side === "below" ? viewport.height : sel.y;
    const rowEnd = Math.min(
      viewport.width - MARGIN,
      ...scene.avoid
        .filter((a) => a.y < bandBottom && a.y + a.height > bandTop && a.x > sel.x + widest)
        .map((a) => a.x - MARGIN),
    );
    let x = MARGIN;
    let row = 0;
    const rects = order.map(({ note, size }) => {
      x = Math.max(x, midX(note) - size.width / 2);
      if (x > MARGIN && x + size.width > rowEnd) {
        // A new row: this note goes under its own words again, as far as the row allows.
        x = Math.max(MARGIN, Math.min(midX(note) - size.width / 2, rowEnd - size.width));
        row += 1;
      }
      const y = side === "below" ? sel.y + sel.height + GAP + row * step : sel.y - GAP - tallest - row * step;
      const rect = { x: Math.min(x, Math.max(MARGIN, rowEnd - size.width)), y, ...size };
      x += size.width + SPACING * 2;
      return { note, rect };
    });
    // Rows that leave the screen slide back as one block (over the selection if they must).
    const bottom = Math.max(...rects.map((r) => r.rect.y + r.rect.height));
    const top = Math.min(...rects.map((r) => r.rect.y));
    const shift =
      bottom > viewport.height - MARGIN ? viewport.height - MARGIN - bottom : top < MARGIN ? MARGIN - top : 0;
    for (const { note, rect } of rects) {
      rect.y += shift;
      // The arrow stops at the selection's edge, under (or over) the middle of the words' line.
      const lineX = midX(note);
      placed.push({
        id: note.id,
        rect,
        side,
        arrow:
          side === "below"
            ? { from: { x: rect.x + rect.width / 2, y: rect.y - 4 }, to: { x: lineX, y: sel.y + sel.height + 2 } }
            : { from: { x: rect.x + rect.width / 2, y: rect.y + rect.height + 4 }, to: { x: lineX, y: sel.y - 2 } },
        showArrow: true,
      });
    }
  }
  return placed;
}

// ---- notes in the blank space ------------------------------------------------------------------

const STEP = 8; // search grid (CSS px)
const REACH_X = 640; // how far from its words a note may go
const REACH_Y = 260;
const CLEAN = 0.04; // ink a note may cover (a stray pixel), as a fraction of its cells
const WIDTHS = [NOTE_MAX_WIDTH, 220, 170, 130];
const SHORT_ARROW = 150; // longer arrows are left out when the numbers can link note and words
const ARROW_INK = 10; // px of text an arrow may cross (the gap between two lines)
const NO_ARROW = 30; // a note with a clean arrow is worth this much distance

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const inflate = (r: Rect, by: number): Rect => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + by * 2,
  height: r.height + by * 2,
});

/** Gaps between two rects along x and y (0 when they overlap on that axis). */
function gaps(a: Rect, b: Rect): { dx: number; dy: number } {
  return {
    dx: Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width)),
    dy: Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height)),
  };
}

/**
 * Each note, in reading order, takes the nearest spot where the screen is blank: beside its own
 * line if the margin is free (being level with the line counts most), else above or below its
 * words. Narrower wraps are tried for thin margins. Notes never cover each other, the panel or
 * the screen's edge. Only if nothing blank is in reach does a note go over the least ink.
 */
function placeInBlank(scene: GlassSceneDraw, ink: InkMap): PlacedNote[] {
  const coverage = new InkCoverage(ink);
  const { viewport, avoid } = scene;
  const lines = new Map(scene.underlines.map((u) => [u.id, u.rects]));
  const linesOf = (note: GlassNoteDraw): Rect[] => {
    const rects = lines.get(note.id);
    return rects && rects.length > 0 ? rects : [note.anchor];
  };
  const order = [...scene.notes].sort((a, b) => {
    const la = linesOf(a)[0]!;
    const lb = linesOf(b)[0]!;
    return la.y - lb.y || la.x - lb.x;
  });
  const taken: Rect[] = [];
  const placed: PlacedNote[] = [];
  for (const note of order) {
    const words = linesOf(note);
    const sizes = [...new Map(WIDTHS.map((w) => noteBox(note, w)).map((s) => [`${s.width}x${s.height}`, s])).values()];
    const numbered = note.n !== undefined;
    type Choice = { rect: Rect; score: number; line: Rect; showArrow: boolean };
    let best: Choice | null = null;
    let fallback: Choice | null = null;
    const centre = unionRect(words);
    const xMin = Math.max(MARGIN, Math.floor((centre.x - REACH_X) / STEP) * STEP);
    const xMax = Math.min(viewport.width - MARGIN, centre.x + centre.width + REACH_X);
    const yMin = Math.max(MARGIN, Math.floor((centre.y - REACH_Y) / STEP) * STEP);
    const yMax = Math.min(viewport.height - MARGIN, centre.y + centre.height + REACH_Y);
    for (const size of sizes) {
      for (let y = yMin; y + size.height <= yMax; y += STEP) {
        for (let x = xMin; x + size.width <= xMax; x += STEP) {
          const rect = { x, y, width: size.width, height: size.height };
          const padded = inflate(rect, SPACING / 2);
          if (taken.some((t) => overlaps(t, padded)) || avoid.some((a) => overlaps(a, padded))) continue;
          // The nearest of the element's lines; a note level with it reads as a margin note.
          let line = words[0]!;
          let near = Infinity;
          for (const w of words) {
            const g = gaps(rect, w);
            const d = g.dx + g.dy * 2.2;
            if (d < near) {
              near = d;
              line = w;
            }
          }
          const narrow = (NOTE_MAX_WIDTH - size.width) * 0.15;
          const share = coverage.of(rect);
          if (best && near + narrow >= best.score) continue; // cannot win: skip the arrow check
          const arrow = arrowTo(rect, line);
          const throughNote = taken.some((t) => segmentHitsRect(arrow, t));
          const tangles = placed.filter((p) => p.showArrow && segmentsCross(arrow, p.arrow)).length;
          const crossing = arrowInk(coverage, arrow);
          const length = Math.hypot(arrow.to.x - arrow.from.x, arrow.to.y - arrow.from.y);
          const clean = !throughNote && tangles === 0 && crossing <= ARROW_INK && length <= SHORT_ARROW;
          let score: number;
          let showArrow: boolean;
          if (clean) {
            score = near + narrow + crossing;
            showArrow = true;
          } else if (numbered) {
            // The numbers link this note to its words: no arrow, so nothing cuts through the text.
            score = near + narrow + NO_ARROW;
            showArrow = false;
          } else {
            if (throughNote) continue; // an unnumbered note needs its arrow: never through a note
            score = near + narrow + crossing * 1.5 + tangles * 250;
            showArrow = true;
          }
          if (share <= CLEAN) {
            if (!best || score < best.score) best = { rect, score, line, showArrow };
          } else if (!best) {
            const dirty = score + share * 4000;
            if (!fallback || dirty < fallback.score) fallback = { rect, score: dirty, line, showArrow };
          }
        }
      }
    }
    const chosen = best ?? fallback;
    if (!chosen) continue;
    taken.push(chosen.rect);
    placed.push({
      id: note.id,
      rect: chosen.rect,
      side: sideOf(chosen.rect, chosen.line),
      arrow: arrowTo(chosen.rect, chosen.line),
      showArrow: chosen.showArrow,
    });
  }
  return placed;
}

/** How far (px) an arrow runs over ink, its ends left out: arrows should not cut through text. */
function arrowInk(coverage: InkCoverage, arrow: PlacedNote["arrow"]): number {
  const { from, to } = arrow;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.floor(length / 6);
  if (n < 4) return 0;
  let hit = 0;
  for (let i = 2; i < n - 2; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    hit += coverage.of({ x: x - 1, y: y - 1, width: 2, height: 2 }) > 0 ? 1 : 0;
  }
  return (hit * length) / n;
}

type Segment = PlacedNote["arrow"];

function segmentsCross(a: Segment, b: Segment): boolean {
  const side = (p: Segment["from"], q: Segment["from"], r: Segment["from"]) =>
    Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return (
    side(a.from, a.to, b.from) * side(a.from, a.to, b.to) < 0 &&
    side(b.from, b.to, a.from) * side(b.from, b.to, a.to) < 0
  );
}

function segmentHitsRect(seg: Segment, rect: Rect): boolean {
  const n = Math.max(2, Math.ceil(Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y) / 6));
  for (let i = 1; i < n; i++) {
    const x = seg.from.x + ((seg.to.x - seg.from.x) * i) / n;
    const y = seg.from.y + ((seg.to.y - seg.from.y) * i) / n;
    if (x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.height) return true;
  }
  return false;
}

function unionRect(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

function sideOf(note: Rect, line: Rect): NoteSide {
  if (note.x >= line.x + line.width) return "right";
  if (note.x + note.width <= line.x) return "left";
  return note.y >= line.y + line.height ? "below" : "above";
}

/**
 * From the note's edge to its words' underline. Beside a line, the arrow runs in the gap under
 * the line (where the underline is), so it never strikes through words.
 */
function arrowTo(note: Rect, line: Rect): PlacedNote["arrow"] {
  const under = line.y + line.height + 3;
  switch (sideOf(note, line)) {
    case "right":
      return {
        from: { x: note.x - 4, y: clamp(under, note.y + 6, note.y + note.height - 6) },
        to: { x: line.x + line.width + 3, y: under },
      };
    case "left":
      return {
        from: { x: note.x + note.width + 4, y: clamp(under, note.y + 6, note.y + note.height - 6) },
        to: { x: line.x - 3, y: under },
      };
    case "below": {
      const x = clamp(note.x + note.width / 2, line.x + 6, line.x + line.width - 6);
      return { from: { x: clamp(x, note.x + 6, note.x + note.width - 6), y: note.y - 4 }, to: { x, y: under + 3 } };
    }
    case "above": {
      const x = clamp(note.x + note.width / 2, line.x + 6, line.x + line.width - 6);
      return {
        from: { x: clamp(x, note.x + 6, note.x + note.width - 6), y: note.y + note.height + 4 },
        to: { x, y: line.y - 3 },
      };
    }
  }
}

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

// ---- pen strokes ------------------------------------------------------------------------------

/** How a teacher would mark these words. */
export type MarkKind = "underline" | "circle" | "highlight" | "bracket";

const CIRCLE_MAX_WIDTH = 170;

/**
 * Short words and numbers are circled; a whole sentence over several lines gets a bracket in the
 * margin; other phrases over several lines are highlighted; the rest underlined.
 */
export function markKind(rects: OverlayRect[], selection: OverlayRect, words = ""): MarkKind {
  if (rects.length === 0) return "underline";
  if (rects.length === 1) {
    const width = rects[0]!.width;
    return width <= CIRCLE_MAX_WIDTH || (/\d/.test(words) && width <= CIRCLE_MAX_WIDTH * 2) ? "circle" : "underline";
  }
  const full = rects.filter((r) => r.width >= selection.width * 0.8).length;
  return rects.length >= 3 && full >= rects.length - 2 ? "bracket" : "highlight";
}

/** A hand-drawn loop around a rect, a little more than one turn (SVG path data). */
export function circlePath(rect: OverlayRect, seed: number): string {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const rx = rect.width / 2 + 9;
  const ry = rect.height / 2 + 6;
  const wobble = (n: number) => Math.sin(seed * 12.9898 + n * 78.233);
  const start = -2.4 + wobble(1) * 0.2;
  const turns = 1.12;
  const steps = 36;
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = start + (i / steps) * turns * Math.PI * 2;
    // The loop opens slowly, so its end overshoots its start like a quick pen loop.
    const grow = 1 + (i / steps) * 0.08 + wobble(i) * 0.015;
    points.push(`${(cx + Math.cos(t) * rx * grow).toFixed(1)} ${(cy + Math.sin(t) * ry * grow).toFixed(1)}`);
  }
  return `M ${points[0]} L ${points.slice(1).join(" L ")}`;
}

/** A bracket in the margin left of `x`, from `top` to `bottom` (SVG path data). */
export function bracketPath(x: number, top: number, bottom: number, seed: number): string {
  const w = Math.sin(seed * 12.9898) * 1.2;
  return `M ${(x + 9).toFixed(1)} ${(top + w).toFixed(1)} Q ${(x - 1).toFixed(1)} ${(top - 1).toFixed(1)}, ${x.toFixed(1)} ${(top + 9).toFixed(1)} L ${(x + w).toFixed(1)} ${(bottom - 9).toFixed(1)} Q ${(x - 1).toFixed(1)} ${(bottom + 1).toFixed(1)}, ${(x + 9).toFixed(1)} ${(bottom - w).toFixed(1)}`;
}

/** A highlighter stroke along a line (SVG path data; drawn thick and see-through). */
export function highlightPath(rect: OverlayRect, seed: number): string {
  const y = rect.y + rect.height * 0.55;
  const w = Math.sin(seed * 12.9898) * 1.5;
  return `M ${(rect.x - 2).toFixed(1)} ${(y + w).toFixed(1)} L ${(rect.x + rect.width + 2).toFixed(1)} ${(y - w).toFixed(1)}`;
}

/** A slightly wavy hand-drawn line under a rect (SVG path data); `seed` varies the wobble. */
export function underlinePath(rect: OverlayRect, seed: number): string {
  const y = rect.y + rect.height + 3;
  const x1 = rect.x - 2;
  const x2 = rect.x + rect.width + 2;
  const wobble = (n: number) => Math.sin(seed * 12.9898 + n * 78.233) * 1.6;
  const midA = x1 + (x2 - x1) / 3;
  const midB = x1 + ((x2 - x1) * 2) / 3;
  return `M ${x1.toFixed(1)} ${(y + wobble(1)).toFixed(1)} C ${midA.toFixed(1)} ${(y + wobble(2) + 1.5).toFixed(1)}, ${midB.toFixed(1)} ${(y + wobble(3) - 1.5).toFixed(1)}, ${x2.toFixed(1)} ${(y + wobble(4)).toFixed(1)}`;
}

/** A gently curved arrow shaft (SVG path data) and its head. */
export function arrowPaths(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { shaft: string; head: string } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  // Bend sideways by 12% of the length, for a hand-drawn curve.
  const bend = { x: (-dy / length) * length * 0.12, y: (dx / length) * length * 0.12 };
  const control = { x: from.x + dx / 2 + bend.x, y: from.y + dy / 2 + bend.y };
  const shaft = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${control.x.toFixed(1)} ${control.y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  // The head follows the curve's direction at its end (from the control point to the tip).
  const ex = to.x - control.x;
  const ey = to.y - control.y;
  const el = Math.hypot(ex, ey) || 1;
  const ux = ex / el;
  const uy = ey / el;
  const size = 10;
  const left = { x: to.x - ux * size - uy * size * 0.55, y: to.y - uy * size + ux * size * 0.55 };
  const right = { x: to.x - ux * size + uy * size * 0.55, y: to.y - uy * size - ux * size * 0.55 };
  const head = `M ${left.x.toFixed(1)} ${left.y.toFixed(1)} L ${to.x.toFixed(1)} ${to.y.toFixed(1)} L ${right.x.toFixed(1)} ${right.y.toFixed(1)}`;
  return { shaft, head };
}

/** The smallest box around several boxes (an element's lines → one anchor). */
export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}
