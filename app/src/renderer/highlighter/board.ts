// Draws the dark board on the glass: a dark sheet over the screen with the answer's title and one
// handwritten block per element. Blocks keep their place from the start (hidden until the voice
// reaches them), so the board never reflows while it is being written; each block is written
// once (lines, then highlighter, then its sketch), then stays.
import {
  boardColumns,
  boardRect,
  markedParts,
  sketchShape,
  type BoardBlockScene,
  type BoardColor,
  type BoardScene,
} from "@shared/board";
import type { BoardSketch } from "@shared/contracts";
import { isCjkNote } from "@shared/glass";
import type { OverlayRect } from "@shared/ipc/channels";
import { tokens } from "@renderer/theme/tokens";
import katex from "katex";
import "katex/dist/katex.min.css";

const SVG = "http://www.w3.org/2000/svg";
const pen = tokens.glass;
const palette = tokens.palette;

const HIGHLIGHT: Record<BoardColor, string> = {
  yellow: "rgba(214, 181, 60, 0.55)",
  green: "rgba(120, 178, 104, 0.55)",
  orange: "rgba(214, 124, 52, 0.58)",
  blue: "rgba(81, 122, 196, 0.62)",
  pink: "rgba(196, 84, 122, 0.55)",
};

const style = document.createElement("style");
style.textContent = `
  .board { position: fixed; box-sizing: border-box; overflow: hidden; pointer-events: none;
           border-radius: 28px; padding: 26px 34px 30px;
           background: radial-gradient(120% 60% at 50% 120%, rgba(36, 70, 113, 0.85) 0%, rgba(36, 70, 113, 0) 70%),
                       linear-gradient(180deg, #1f1f20 0%, ${palette.charcoal} 45%, #191b20 100%);
           border: 1px solid rgba(243, 243, 243, 0.10);
           box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08);
           color: ${palette.white}; font-size: calc(26px * var(--scale, 1));
           animation: board-in 260ms ease-out both; }
  @keyframes board-in { from { opacity: 0; transform: scale(0.985); } to { opacity: 1; transform: none; } }
  .board-title { font: 700 calc(30px * var(--scale, 1)) "Segoe UI", "Microsoft YaHei", sans-serif;
                 letter-spacing: 0.2px; margin-bottom: calc(18px * var(--scale, 1)); }
  .board-grid { display: grid; gap: calc(26px * var(--scale, 1)) calc(46px * var(--scale, 1)); align-items: start; }
  .block { visibility: hidden; transition: opacity 500ms ease; }
  .block.shown { visibility: visible; }
  .block.shown.past { opacity: 0.8; }
  .heading { font: italic 400 0.66em "Segoe UI", "Microsoft YaHei", sans-serif; color: ${palette.gray};
             margin-bottom: 0.35em; }
  .line { line-height: 1.5; white-space: pre-wrap; }
  .latin { font-family: ${pen.handwriting}; }
  .cjk { font-family: ${pen.brush}; font-weight: 600; }
  .hl { background-repeat: no-repeat; background-position: 0 85%; background-size: 100% 62%;
        border-radius: 3px; padding: 0 2px; margin: 0 -2px; }
  .write .hl { animation: marker 420ms ease-out var(--hl-delay) both; }
  @keyframes marker { from { background-size: 0% 62%; } to { background-size: 100% 62%; } }
  .write .line, .write .heading, .write .chain, .write table, .write .formula, .write .compare, .write .code { animation: write var(--ms) steps(var(--steps), end) var(--delay) both; }
  @keyframes write { from { clip-path: inset(-8px 100% -8px -8px); } to { clip-path: inset(-8px -8px -8px -8px); } }
  .sketch { display: block; margin-top: 0.4em; overflow: visible; }
  .sketch path { fill: none; stroke: ${palette.white}; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .write .sketch path { animation: draw var(--ms) ease-out var(--delay) both; }
  @keyframes draw { from { stroke-dashoffset: var(--len); } to { stroke-dashoffset: 0; } }
  .sketch text { fill: ${palette.white}; font-size: 22px; }
  .sketch text.main { font-size: 25px; }
  .write .sketch text { animation: fade 300ms ease-out var(--delay) both; }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
  .chain { margin-top: 0.3em; line-height: 1.6; }
  .chain .arrow { margin: 0 0.35em; color: ${palette.gray}; }
  .board table { margin-top: 0.45em; border-collapse: collapse; font-size: 0.7em; }
  .board td { border: 1.5px solid rgba(243, 243, 243, 0.32); padding: 0.25em 0.7em; }
  .board tr:first-child td { background: rgba(243, 243, 243, 0.08); color: ${palette.gray}; }
  .formula { margin-top: 0.4em; }
  .formula .tex { font-size: 1.25em; color: #fff; padding: 0.15em 0.2em; }
  .formula .katex { font-size: 1em; }
  .formula .katex-display { margin: 0.15em 0; text-align: left; }
  .formula .katex-display > .katex { text-align: left; }
  .formula .tex-error { font-family: Consolas, monospace; font-size: 0.8em; color: ${palette.gray}; }
  .formula .legend { display: grid; grid-template-columns: auto 1fr; gap: 0.15em 0.6em; margin-top: 0.35em;
                     font-size: 0.72em; align-items: baseline; }
  .formula .legend .sym { color: #FFD86B; text-align: right; }
  .formula .legend .sym .katex { font-size: 1.1em; }
  .formula .legend .means { color: ${palette.gray}; }
  .formula .legend .means::before { content: "— "; opacity: 0.6; }
  .compare { display: grid; grid-template-columns: 1fr auto 1fr; margin-top: 0.45em; font-size: 0.74em; }
  .compare .side { display: flex; flex-direction: column; gap: 0.25em; }
  .compare .side.r { text-align: left; }
  .compare .title { font-weight: 700; font-size: 1.12em; padding-bottom: 0.2em; margin-bottom: 0.15em;
                    border-bottom: 2px solid rgba(243, 243, 243, 0.35); }
  .compare .l .title { color: #7FD3FF; } .compare .r .title { color: #FF9FC2; }
  .compare .vs { align-self: stretch; display: grid; place-items: center; margin: 0 0.7em; color: ${palette.gray};
                 font: italic 0.9em "Segoe UI", sans-serif; border-left: 1.5px dashed rgba(243,243,243,0.25);
                 padding-left: 0.7em; }
  .code { margin-top: 0.45em; font: 0.6em/1.55 "Cascadia Code", Consolas, monospace; background: rgba(0, 0, 0, 0.28);
          border: 1px solid rgba(243, 243, 243, 0.14); border-radius: 10px; padding: 0.55em 0.8em; white-space: pre;
          overflow: hidden; }
  .code .cl { display: block; padding: 0 0.4em; margin: 0 -0.4em; border-radius: 4px; color: rgba(243,243,243,0.55); }
  .code.all .cl { color: #fff; }
  .code .cl.on { color: #fff; background: rgba(214, 181, 60, 0.28); }
  .code .n { display: inline-block; width: 1.6em; color: rgba(243,243,243,0.3); user-select: none; }
  .code .lang { float: right; font-size: 0.8em; color: rgba(243,243,243,0.4); }
`;
document.head.append(style);

interface Built {
  key: string;
  root: HTMLDivElement;
  blocks: Map<string, HTMLDivElement>;
  written: Set<string>;
}

let built: Built | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const face = (text: string) => (isCjkNote(text) ? "cjk" : "latin");

function writeMs(text: string): number {
  return Math.min(1600, Math.max(380, [...text].length * (isCjkNote(text) ? 120 : 55)));
}

function lineEl(line: string, marks: BoardBlockScene["marks"]): HTMLDivElement {
  const div = el("div", `line ${face(line)}`);
  for (const part of markedParts(line, marks)) {
    if (!part.color) {
      div.append(part.text);
      continue;
    }
    const span = el("span", "hl", part.text);
    span.style.backgroundImage = `linear-gradient(${HIGHLIGHT[part.color]}, ${HIGHLIGHT[part.color]})`;
    div.append(span);
  }
  return div;
}

function sketchEl(sketch: BoardSketch, seed: number): Element | null {
  if (sketch.kind === "chain") {
    const div = el("div", `chain ${face((sketch.items ?? []).join(""))}`);
    (sketch.items ?? []).forEach((item, i) => {
      if (i > 0) div.append(el("span", "arrow", "→"));
      div.append(item);
    });
    return div;
  }
  if (sketch.kind === "table") {
    const table = el("table", face((sketch.rows ?? []).flat().join("")));
    for (const row of sketch.rows ?? []) {
      const tr = el("tr");
      for (const cell of row) tr.append(el("td", "", cell));
      table.append(tr);
    }
    return table;
  }
  if (sketch.kind === "formula") return formulaEl(sketch);
  if (sketch.kind === "compare") return compareEl(sketch);
  if (sketch.kind === "code") return codeEl(sketch);
  const shape = sketchShape(sketch, seed);
  if (!shape) return null;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "sketch");
  svg.setAttribute("viewBox", `0 0 ${shape.width} ${shape.height}`);
  svg.style.width = `calc(${shape.width}px * var(--scale, 1))`;
  for (const d of shape.strokes) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  for (const label of shape.labels) {
    const text = document.createElementNS(SVG, "text");
    text.setAttribute("x", String(label.x));
    text.setAttribute("y", String(label.y));
    text.setAttribute("text-anchor", label.align);
    text.setAttribute("class", `${face(label.text)}${label.main ? " main" : ""}`);
    text.textContent = label.text;
    svg.append(text);
  }
  return svg;
}

/** LaTeX typeset by KaTeX; on an error, the source as text (never a red error on the board). */
function tex(source: string, display: boolean): HTMLElement {
  const span = el("span");
  try {
    katex.render(source, span, { displayMode: display, throwOnError: true, output: "html", strict: "ignore" });
  } catch {
    span.className = "tex-error";
    span.textContent = source;
  }
  return span;
}

function formulaEl(sketch: BoardSketch): HTMLDivElement {
  const div = el("div", "formula");
  const main = el("div", "tex");
  main.append(tex(sketch.formula ?? "", true));
  div.append(main);
  if (sketch.parts && sketch.parts.length > 0) {
    const legend = el("div", "legend");
    for (const part of sketch.parts) {
      const sym = el("span", "sym");
      sym.append(tex(part.symbol, false));
      legend.append(sym, el("span", `means ${face(part.meaning)}`, part.meaning));
    }
    div.append(legend);
  }
  return div;
}

function compareEl(sketch: BoardSketch): HTMLDivElement {
  const rows = sketch.rows ?? [];
  const div = el("div", `compare ${face(rows.flat().join("") + (sketch.left ?? ""))}`);
  const side = (which: "l" | "r", title: string, cells: string[]) => {
    const col = el("div", `side ${which}`);
    col.append(el("div", "title", title));
    for (const cell of cells) col.append(el("div", "", cell));
    return col;
  };
  div.append(
    side(
      "l",
      sketch.left ?? "",
      rows.map((r) => r[0] ?? ""),
    ),
    el("div", "vs", "vs"),
    side(
      "r",
      sketch.right ?? "",
      rows.map((r) => r[1] ?? ""),
    ),
  );
  return div;
}

function codeEl(sketch: BoardSketch): HTMLDivElement {
  const div = el("div", "code");
  if (sketch.language) div.append(el("span", "lang", sketch.language));
  const focus = new Set(sketch.focus ?? []);
  // With no focus line, every line is written bright.
  if (focus.size === 0) div.classList.add("all");
  (sketch.code ?? "").split("\n").forEach((line, i) => {
    const row = el("span", focus.has(i + 1) ? "cl on" : "cl");
    row.append(el("span", "n", String(i + 1)), line || " ");
    div.append(row);
  });
  return div;
}

function blockEl(block: BoardBlockScene, seed: number): HTMLDivElement {
  const div = el("div", "block");
  if (block.heading) div.append(el("div", "heading", block.heading));
  for (const line of block.lines) div.append(lineEl(line, block.marks));
  const sketch = block.sketch ? sketchEl(block.sketch, seed) : null;
  if (sketch) div.append(sketch);
  return div;
}

/** Animates a block being written: heading and lines one after another, each line's highlighter
 * once it is written, then the sketch's strokes. Returns when it ends (ms after `start`). */
function write(block: HTMLDivElement, start: number): number {
  block.classList.add("write");
  let at = start;
  for (const node of block.querySelectorAll<HTMLElement>(".heading, .line, .chain, table, .formula, .compare, .code")) {
    const text = node.textContent ?? "";
    const boxed = node.tagName === "TABLE" || !node.matches(".heading, .line, .chain");
    const ms = boxed ? 800 : writeMs(text);
    node.style.setProperty("--ms", `${ms}ms`);
    node.style.setProperty("--steps", `${Math.max(4, [...text].length * 2)}`);
    node.style.setProperty("--delay", `${at}ms`);
    at += ms;
    node.querySelectorAll<HTMLElement>(".hl").forEach((hl) => hl.style.setProperty("--hl-delay", `${at}ms`));
    if (node.querySelector(".hl")) at += 300;
    at += 120;
  }
  const svg = block.querySelector("svg.sketch");
  if (svg) {
    for (const path of svg.querySelectorAll("path")) {
      const length = Math.ceil(path.getTotalLength());
      const ms = Math.min(600, Math.max(160, length * 3));
      path.style.strokeDasharray = `${length}`;
      path.style.setProperty("--len", `${length}`);
      path.style.setProperty("--ms", `${ms}ms`);
      path.style.setProperty("--delay", `${at}ms`);
      at += ms * 0.6;
    }
    for (const text of svg.querySelectorAll<SVGTextElement>("text")) {
      text.style.setProperty("--delay", `${at}ms`);
      at += 120;
    }
  }
  return at;
}

/** The largest writing (up to 1.3×) at which every block, shown or not, fits on the board. */
function fit(root: HTMLDivElement): void {
  let scale = 1.3;
  root.style.setProperty("--scale", "1.3");
  while (root.scrollHeight > root.clientHeight + 1 && scale > 0.55) {
    scale -= 0.06;
    root.style.setProperty("--scale", scale.toFixed(2));
  }
}

function build(board: BoardScene, rect: OverlayRect, layer: HTMLElement): Built {
  const root = el("div", "board");
  Object.assign(root.style, {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  if (board.title) root.append(el("div", "board-title", board.title));
  const grid = el("div", "board-grid");
  grid.style.gridTemplateColumns = `repeat(${boardColumns(rect.width, board.blocks.length)}, minmax(0, 1fr))`;
  const blocks = new Map<string, HTMLDivElement>();
  board.blocks.forEach((block, index) => {
    const div = blockEl(block, index + 1);
    blocks.set(block.id, div);
    grid.append(div);
  });
  root.append(grid);
  layer.replaceChildren(root);
  fit(root);
  return { key: boardKey(board, rect), root, blocks, written: new Set() };
}

function boardKey(board: BoardScene, rect: OverlayRect): string {
  return [board.title, ...board.blocks.map((b) => b.id), rect.x, rect.y, rect.width, rect.height].join("|");
}

/** Draws (or updates) the board; returns false when there is none, so the glass draws its notes. */
export function drawBoard(
  layer: HTMLElement,
  board: BoardScene | undefined,
  viewport: { width: number; height: number },
  avoid: OverlayRect[],
): boolean {
  if (!board) {
    clearBoard(layer);
    return false;
  }
  const rect = boardRect(viewport, avoid);
  if (!built || built.key !== boardKey(board, rect)) built = build(board, rect, layer);
  let start = 0; // blocks shown together (no voice, or a replay) start a moment apart
  for (const block of board.blocks) {
    const div = built.blocks.get(block.id);
    if (!div) continue;
    div.classList.toggle("shown", block.shown);
    div.classList.toggle("past", block.shown && !block.active && board.blocks.some((b) => b.active));
    if (block.shown && !built.written.has(block.id)) {
      built.written.add(block.id);
      write(div, start);
      start += 350;
    }
  }
  return true;
}

export function clearBoard(layer: HTMLElement): void {
  built = null;
  layer.replaceChildren();
}
