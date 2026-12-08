// The glass over the real screen (the window ignores the mouse). It draws:
// - hover boxes: where the element under the pointer came from;
// - the glass scene: source lines underlined in pen, words lit up as they are spoken, and short
//   handwritten notes beside the selection with arrows to the words they explain.
// A note or underline is animated (written) the first time it appears, then stays still.
import type { HighlightDraw, OverlayRect } from "@shared/ipc/channels";
import {
  NOTE_FONT_PX,
  NOTE_MAX_WIDTH,
  arrowPaths,
  isCjkNote,
  placeNotes,
  underlinePath,
  type GlassSceneDraw,
} from "@shared/glass";
import { color, tokens } from "@renderer/theme/tokens";

const PAD = 3;
const SVG = "http://www.w3.org/2000/svg";
const pen = tokens.glass;

const style = document.createElement("style");
style.textContent = `
  .layer { position: fixed; inset: 0; pointer-events: none; }
  svg.layer { width: 100vw; height: 100vh; overflow: visible; }
  .stroke { fill: none; stroke: ${pen.pen}; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round;
            filter: drop-shadow(0 0 1.5px ${pen.halo}); }
  .stroke.draw { animation: draw var(--ms) ease-out var(--delay) both; }
  .stroke.faded { opacity: 0.22; transition: opacity 400ms ease; }
  @keyframes draw { from { stroke-dashoffset: var(--len); } to { stroke-dashoffset: 0; } }
  .note { position: fixed; color: ${pen.pen}; font-size: ${NOTE_FONT_PX}px; line-height: 1.35;
          background: ${pen.paper}; border-radius: 6px; padding: 0 4px; box-sizing: content-box;
          max-width: ${NOTE_MAX_WIDTH}px; white-space: normal; word-break: break-word;
          text-shadow: 0 0 2px ${pen.halo}, 0 0 4px ${pen.halo}, 0 0 8px ${pen.halo};
          transform: rotate(-1.2deg); transition: left 250ms ease, top 250ms ease; }
  .note.latin { font-family: ${pen.handwriting}; }
  .note.cjk { font-family: ${pen.brush}; font-weight: 600; }
  .note.write { animation: write var(--ms) steps(var(--steps), end) var(--delay) both; }
  @keyframes write { from { clip-path: inset(-6px 100% -6px -6px); } to { clip-path: inset(-6px -6px -6px -6px); } }
  .badge, .num { box-sizing: content-box; width: 18px; height: 18px; border: 2px solid ${pen.pen}; border-radius: 50%;
          background: ${pen.paper}; color: ${pen.pen}; font: 700 12px/18px "Segoe UI", sans-serif; text-align: center;
          text-shadow: none; }
  .badge { position: fixed; width: 14px; height: 14px; border-width: 1.6px; font-size: 10px; line-height: 14px;
           background: transparent; text-shadow: 0 0 2px #fff, 0 0 3px #fff;
           animation: pop 280ms ease-out var(--delay) both; }
  .num { display: inline-block; margin-right: 6px; vertical-align: 3px; transform: rotate(1.2deg); }
  @keyframes pop { from { transform: scale(0.2); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .mark { position: fixed; border-radius: 3px; mix-blend-mode: multiply; transition: background 120ms ease; }
  .hover { position: fixed; border: 3px solid ${color.highlight}; background: ${color.highlightFill};
           border-radius: 4px; box-sizing: border-box; box-shadow: 0 0 0 2px rgba(0,0,0,0.15); }
`;
document.head.append(style);

const hoverLayer = div("layer");
const markLayer = div("layer");
const strokes = document.createElementNS(SVG, "svg");
strokes.setAttribute("class", "layer");
const noteLayer = div("layer");
document.body.append(hoverLayer, markLayer, strokes, noteLayer);

interface DrawnNote {
  el: HTMLDivElement;
  shaft: SVGPathElement;
  head: SVGPathElement;
}
interface DrawnUnderline {
  paths: SVGPathElement[];
  badge: HTMLDivElement | null;
}
const underlines = new Map<string, DrawnUnderline>();
const notes = new Map<string, DrawnNote>();

function div(className: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  return el;
}

function place(el: HTMLElement, rect: OverlayRect, pad = 0): void {
  Object.assign(el.style, {
    left: `${rect.x - pad}px`,
    top: `${rect.y - pad}px`,
    width: `${rect.width + pad * 2}px`,
    height: `${rect.height + pad * 2}px`,
  });
}

/** A pen stroke that draws itself in `ms` after `delay` ms. */
function stroke(d: string, ms: number, delay: number): SVGPathElement {
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  path.setAttribute("class", "stroke draw");
  strokes.append(path);
  const length = Math.ceil(path.getTotalLength());
  path.style.strokeDasharray = `${length}`;
  path.style.setProperty("--len", `${length}`);
  path.style.setProperty("--ms", `${ms}ms`);
  path.style.setProperty("--delay", `${delay}ms`);
  return path;
}

/** A stroke that changes shape keeps a solid line: its dash length follows its new length. */
function reshape(path: SVGPathElement, d: string): void {
  path.setAttribute("d", d);
  const length = Math.ceil(path.getTotalLength());
  path.style.strokeDasharray = `${length}`;
  path.style.setProperty("--len", `${length}`);
}

function writingMs(text: string): number {
  return Math.min(1800, Math.max(450, [...text].length * (isCjkNote(text) ? 150 : 70)));
}

function drawHover(rects: OverlayRect[]): void {
  hoverLayer.replaceChildren(
    ...rects.map((rect) => {
      const box = div("hover");
      place(box, rect, PAD);
      return box;
    }),
  );
}

function drawMarks(scene: GlassSceneDraw): void {
  markLayer.replaceChildren(
    ...scene.marks.map(({ rect, current }) => {
      const mark = div("mark");
      place(mark, rect, 2);
      mark.style.background = current ? pen.markNow : pen.mark;
      return mark;
    }),
  );
}

function drawUnderlines(scene: GlassSceneDraw): void {
  const wanted = new Set(scene.underlines.map((u) => u.id));
  for (const [id, drawn] of underlines) {
    if (!wanted.has(id)) {
      drawn.paths.forEach((p) => p.remove());
      drawn.badge?.remove();
      underlines.delete(id);
    }
  }
  for (const { id, rects, n } of scene.underlines) {
    if (underlines.has(id)) continue;
    // Line after line, like one pen moving down the paragraph.
    let delay = 0;
    const paths = rects.map((rect, index) => {
      const ms = Math.min(700, Math.max(220, rect.width * 0.9));
      const path = stroke(underlinePath(rect, id.length * 7 + index), ms, delay);
      delay += ms;
      return path;
    });
    // The element's number at the start of its words, matching the number on its note.
    let badge: HTMLDivElement | null = null;
    const first = rects[0];
    if (n !== undefined && first) {
      badge = div("badge");
      badge.textContent = String(n);
      // A footnote-style mark just above the first letter: in the gap between lines, see-through.
      badge.style.left = `${first.x - 9}px`;
      badge.style.top = `${first.y - 12}px`;
      badge.style.setProperty("--delay", "0ms");
      noteLayer.append(badge);
    }
    underlines.set(id, { paths, badge });
  }
}

function drawNotes(scene: GlassSceneDraw): void {
  const placed = placeNotes(scene);
  const wanted = new Set(placed.map((p) => p.id));
  for (const [id, drawn] of notes) {
    if (!wanted.has(id)) {
      drawn.el.remove();
      drawn.shaft.remove();
      drawn.head.remove();
      notes.delete(id);
    }
  }
  const byId = new Map(scene.notes.map((n) => [n.id, n]));
  let delay = 0; // new notes are written one after another
  for (const note of placed) {
    const { shaft, head } = arrowPaths(note.arrow.from, note.arrow.to);
    const existing = notes.get(note.id);
    const faded = byId.get(note.id)?.active === false;
    if (existing) {
      existing.el.style.left = `${note.rect.x}px`;
      existing.el.style.top = `${note.rect.y}px`;
      existing.el.style.maxWidth = `${note.rect.width}px`;
      reshape(existing.shaft, shaft);
      reshape(existing.head, head);
      existing.shaft.style.visibility = existing.head.style.visibility = note.showArrow ? "" : "hidden";
      existing.shaft.classList.toggle("faded", faded);
      existing.head.classList.toggle("faded", faded);
      continue;
    }
    const text = byId.get(note.id)?.text ?? "";
    const el = div(`note write ${isCjkNote(text) ? "cjk" : "latin"}`);
    const n = byId.get(note.id)?.n;
    if (n !== undefined) {
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = String(n);
      el.append(num);
    }
    el.append(text);
    el.style.left = `${note.rect.x}px`;
    el.style.top = `${note.rect.y}px`;
    el.style.maxWidth = `${note.rect.width}px`;
    const ms = writingMs(text);
    el.style.setProperty("--ms", `${ms}ms`);
    el.style.setProperty("--steps", `${Math.max(4, [...text].length * 2)}`);
    el.style.setProperty("--delay", `${delay}ms`);
    noteLayer.append(el);
    // The arrow is drawn once the note is written.
    const shaftPath = stroke(shaft, 380, delay + ms);
    const headPath = stroke(head, 160, delay + ms + 360);
    if (!note.showArrow) shaftPath.style.visibility = headPath.style.visibility = "hidden";
    notes.set(note.id, { el, shaft: shaftPath, head: headPath });
    delay += ms + 600;
  }
}

function wipe(): void {
  markLayer.replaceChildren();
  noteLayer.replaceChildren();
  strokes.replaceChildren();
  underlines.clear();
  notes.clear();
}

window.tujieHighlighter.onDraw(({ rects, scene }: HighlightDraw) => {
  drawHover(rects);
  if (!scene) return wipe();
  drawMarks(scene);
  drawUnderlines(scene);
  drawNotes(scene);
});
