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
import { MOTION_CSS, flowEl, flowMs, raceEl, raceMs, sheenEl, stagger, waitEl } from "./motion";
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
  .board.compact { pointer-events: auto; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
                   scrollbar-color: rgba(112, 72, 239, 0.7) transparent; padding-right: 22px; }
  .board.compact .deck-head { position: sticky; top: -26px; z-index: 2; padding: 10px 0 6px; margin-top: -10px;
                              background: linear-gradient(#1f1f20 75%, rgba(31, 31, 32, 0)); }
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
  .sketch text.small { font-size: 17px; fill: rgba(243,243,243,0.6); }
  .sketch path.axis { stroke: rgba(243,243,243,0.5); stroke-width: 1.6; }
  .sketch path.dashed { stroke-dasharray: 7 6; stroke: rgba(243,243,243,0.85); }
  .sketch path.c1 { stroke: #FFD86B; stroke-width: 2.8; }
  .sketch path.c2 { stroke: #7FD1FF; stroke-width: 2.8; }
  .sketch path.c3 { stroke: #FF9BB8; stroke-width: 2.8; }
  .sketch path.c4 { stroke: #8EE6A0; stroke-width: 3; }
  .sketch path.c5 { stroke: #FFB36B; stroke-width: 3; }
  svg.sketch.graph { max-width: 100%; height: auto; }
  .sketch path.area { stroke: none; }
  .sketch circle { fill: ${palette.white}; }
  .write .sketch image.shot, .write .sketch path.area, .write .sketch path.dashed, .write .sketch circle { animation: fade 400ms ease-out var(--delay) both; }
  .trace { display: flex; gap: 0.7em; align-items: flex-start; }
  svg.sketch.screen_crop { filter: drop-shadow(0 2px 10px rgba(0, 0, 0, 0.35)); }
  .analogy { margin-top: 0.45em; font-size: 0.78em; }
  .analogy .lead { color: #FFD86B; margin-bottom: 0.25em; }
  .analogy .pairs { display: grid; grid-template-columns: auto auto 1fr; column-gap: 0.6em; row-gap: 0.15em; }
  .analogy .title { opacity: 0.75; font-size: 0.86em; border-bottom: 1px solid rgba(255, 255, 255, 0.25); }
  .analogy .is { opacity: 0.6; text-align: center; align-self: center; line-height: 1; }
  .analogy .like { color: #9FE3FF; }
  .trace .code { margin-top: 0.45em; }
  .trace table.steps tr:first-child td { color: #FFD86B; }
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
  /* A lesson: which board of how many, and the slide from one board to the next. */
  .deck-head { display: flex; align-items: center; gap: 14px; margin-bottom: calc(6px * var(--scale, 1));
               font: 600 calc(14px * var(--scale, 1)) "Segoe UI", "Microsoft YaHei", sans-serif;
               color: rgba(243, 243, 243, 0.55); letter-spacing: 0.3px; }
  .deck-head .lesson { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .deck-dots { display: flex; gap: 6px; margin-left: auto; }
  .deck-dots i { width: 8px; height: 8px; border-radius: 50%; background: rgba(243, 243, 243, 0.22); }
  .deck-dots i.on { width: 22px; border-radius: 4px; background: linear-gradient(90deg, #16C8F5, #7048EF); }
  .deck-dots i.done { background: rgba(243, 243, 243, 0.5); }
  .deck-nav { display: flex; align-items: center; gap: 10px; margin-left: auto; }
  .deck-nav .deck-dots { margin-left: 0; }
  .deck-btn { pointer-events: auto; cursor: pointer; display: grid; place-items: center;
              width: calc(30px * var(--scale, 1)); height: calc(30px * var(--scale, 1)); padding: 0;
              border-radius: 50%; border: 1px solid rgba(243, 243, 243, 0.18);
              background: rgba(255, 255, 255, 0.06); color: rgba(243, 243, 243, 0.85);
              transition: background 140ms, border-color 140ms, transform 140ms; }
  .deck-btn svg { width: 55%; height: 55%; }
  .deck-btn:hover { background: rgba(22, 200, 245, 0.18); border-color: rgba(22, 200, 245, 0.6); color: #fff; }
  .deck-btn:active { transform: scale(0.92); }
  .deck-btn:disabled { pointer-events: none; opacity: 0.25; }
  .deck-win { display: flex; align-items: center; gap: 8px; margin-left: auto; }
  .deck-nav + .deck-win { margin-left: 14px; }
  .deck-btn.close:hover { background: rgba(255, 90, 90, 0.2); border-color: rgba(255, 90, 90, 0.65); }
  .board.slide-in-next { animation: slide-in-next 420ms cubic-bezier(.2,.8,.2,1) both; }
  .board.slide-in-prev { animation: slide-in-prev 420ms cubic-bezier(.2,.8,.2,1) both; }
  .board.slide-out-next { animation: slide-out-next 380ms ease-in both; }
  .board.slide-out-prev { animation: slide-out-prev 380ms ease-in both; }
  @keyframes slide-in-next { from { opacity: 0; transform: translateX(8%); } to { opacity: 1; transform: none; } }
  @keyframes slide-in-prev { from { opacity: 0; transform: translateX(-8%); } to { opacity: 1; transform: none; } }
  @keyframes slide-out-next { to { opacity: 0; transform: translateX(-8%); } }
  @keyframes slide-out-prev { to { opacity: 0; transform: translateX(8%); } }
  .writing-hint { margin-top: 0.6em; font: italic 0.7em "Segoe UI", "Microsoft YaHei", sans-serif;
                  color: rgba(243, 243, 243, 0.45); animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  /* Lesson blocks: numbered steps, a key idea or warning, a concrete example. */
  .block.steps { counter-reset: step; }
  .block.steps .line { position: relative; padding-left: 1.7em; counter-increment: step; }
  .block.steps .line::before { content: counter(step); position: absolute; left: 0; top: 0.28em;
       width: 1.2em; height: 1.2em; border-radius: 50%; display: grid; place-items: center;
       font: 700 0.6em "Segoe UI", sans-serif; color: #0b0f1a; background: #FFD86B; }
  .block.callout, .block.example { border-radius: 14px; padding: 0.5em 0.8em 0.6em; }
  .block.callout { background: rgba(214, 181, 60, 0.10); border: 1.5px solid rgba(255, 216, 107, 0.55);
                   box-shadow: inset 5px 0 0 rgba(255, 216, 107, 0.85); }
  .block.example { background: rgba(22, 200, 245, 0.07); border: 1.5px dashed rgba(127, 211, 255, 0.55); }
  .block.example::before, .block.callout::before { display: block; margin-bottom: 0.25em;
       font: 700 0.5em "Segoe UI", "Microsoft YaHei", sans-serif; letter-spacing: 1.2px; text-transform: uppercase; }
  .block.example::before { content: attr(data-tag); color: #7FD3FF; }
  .block.callout::before { content: attr(data-tag); color: #FFD86B; }
`;
style.textContent += MOTION_CSS;
document.head.append(style);

interface Built {
  key: string;
  /** A lesson board's id (the deck), to append blocks as they arrive or slide to another board. */
  boardId?: string;
  index?: number;
  grid?: HTMLDivElement;
  ids?: string[];
  root: HTMLDivElement;
  blocks: Map<string, HTMLDivElement>;
  written: Set<string>;
}

let built: Built | null = null;
/** Lesson boards whose writing has been seen, by board (id and title): when one is drawn again
 * (back to it, the board reopened, the app reopened) it is whole and still, not written again. */
const seenBoards = new Set<string>();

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
  if (sketch.kind === "chain") return flowEl(sketch.items ?? [], face((sketch.items ?? []).join("")));
  if (sketch.kind === "bars") {
    const race = raceEl(sketch, face((sketch.items ?? []).join("")));
    if (race) return race;
  }
  if (sketch.kind === "table") {
    const table = el("table", face((sketch.rows ?? []).flat().join("")));
    for (const row of sketch.rows ?? []) {
      const tr = el("tr");
      for (const cell of row) tr.append(el("td", "", cell));
      table.append(tr);
    }
    stagger(table.rows);
    return table;
  }
  if (sketch.kind === "formula") return formulaEl(sketch);
  if (sketch.kind === "compare") return compareEl(sketch);
  if (sketch.kind === "code") return codeEl(sketch);
  if (sketch.kind === "trace") return traceEl(sketch);
  if (sketch.kind === "analogy") return analogyEl(sketch);
  const shape = sketchShape(sketch, seed);
  if (!shape) return null;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", `sketch ${sketch.kind}`);
  svg.setAttribute("viewBox", `0 0 ${shape.width} ${shape.height}`);
  svg.style.width = `calc(${shape.width}px * var(--scale, 1))`;
  if (shape.image) {
    const image = document.createElementNS(SVG, "image");
    image.setAttribute("href", shape.image.href);
    for (const key of ["x", "y", "width", "height"] as const) image.setAttribute(key, shape.image[key].toFixed(1));
    image.setAttribute("class", "shot");
    svg.append(image);
  }
  for (const fill of shape.fills ?? []) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", fill.d);
    path.setAttribute("class", "area");
    path.style.fill = HIGHLIGHT[fill.color];
    svg.append(path);
  }
  shape.strokes.forEach((d, i) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    const tone = shape.tones?.[i];
    if (tone) path.setAttribute("class", tone);
    svg.append(path);
  });
  for (const dot of shape.dots ?? []) {
    const circle = document.createElementNS(SVG, "circle");
    circle.setAttribute("cx", dot.x.toFixed(1));
    circle.setAttribute("cy", dot.y.toFixed(1));
    circle.setAttribute("r", "4.5");
    svg.append(circle);
  }
  for (const label of shape.labels) {
    const text = document.createElementNS(SVG, "text");
    text.setAttribute("x", String(label.x));
    text.setAttribute("y", String(label.y));
    text.setAttribute("text-anchor", label.align);
    text.setAttribute("class", `${face(label.text)}${label.main ? " main" : ""}${label.small ? " small" : ""}`);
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
    stagger(legend.children);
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
    const points = cells.map((cell) => el("div", "", cell));
    stagger(points);
    col.append(...points);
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

const LIKE = { latin: "Think of it like", cjk: "可以把它想成" } as const;

/** "Think of it like…": the idea and the familiar thing as two titles, each part of the one
 * beside its match in the other. */
function analogyEl(sketch: BoardSketch): HTMLDivElement {
  const pairs = sketch.pairs ?? [];
  const words = (sketch.idea ?? "") + (sketch.like ?? "") + pairs.map((p) => p.idea + p.like).join("");
  const div = el("div", `analogy ${face(words)}`);
  div.append(el("div", "lead", `${LIKE[face(words)]} ${sketch.like ?? ""}`));
  const grid = el("div", "pairs");
  grid.append(el("div", "title", sketch.idea ?? ""), el("div", "is"), el("div", "title like", sketch.like ?? ""));
  for (const pair of pairs) grid.append(el("div", "", pair.idea), el("div", "is", "↔"), el("div", "like", pair.like));
  div.append(grid);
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

/** Code beside a table of its variables, one row per step: how the values change. */
function traceEl(sketch: BoardSketch): HTMLDivElement {
  const div = el("div", "trace");
  div.append(
    codeEl({ kind: "code", code: sketch.code ?? "", ...(sketch.language ? { language: sketch.language } : {}) }),
  );
  const table = el("table", `steps ${face((sketch.rows ?? []).flat().join(""))}`);
  (sketch.rows ?? []).forEach((row) => {
    const tr = el("tr");
    for (const cell of row) tr.append(el("td", "", cell));
    table.append(tr);
  });
  stagger(table.rows);
  div.append(table);
  return div;
}

const TAGS = {
  example: { latin: "Example", cjk: "例子" },
  callout: { latin: "Key idea", cjk: "要点" },
} as const;

function blockEl(block: BoardBlockScene, seed: number): HTMLDivElement {
  const div = el("div", block.kind && block.kind !== "note" ? `block ${block.kind}` : "block");
  if (block.kind === "example" || block.kind === "callout") {
    div.dataset.tag = TAGS[block.kind][face(block.lines.join("") + (block.heading ?? ""))];
  }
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
  block.style.setProperty("--b-delay", `${start}ms`);
  let at = start;
  for (const node of block.querySelectorAll<HTMLElement>(
    ".heading, .line, .flow, .race, table, .formula, .compare, .analogy, .code",
  )) {
    const text = node.textContent ?? "";
    const boxed = node.tagName === "TABLE" || !node.matches(".heading, .line");
    const ms = node.matches(".flow")
      ? flowMs(node.querySelectorAll(".node").length)
      : node.matches(".race")
        ? raceMs(node.querySelectorAll(".track").length)
        : boxed
          ? 800
          : writeMs(text);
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
    for (const path of svg.querySelectorAll<SVGElement>("image.shot, path.area, path.dashed, circle")) {
      path.style.setProperty("--delay", `${at}ms`); // faded in, not drawn: a dash pattern stays
    }
    for (const path of svg.querySelectorAll<SVGPathElement>("path:not(.area):not(.dashed)")) {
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
  // The tall, narrow board keeps its writing readable and scrolls instead of shrinking it.
  const compact = root.classList.contains("compact");
  const [most, least] = compact ? [1.25, 0.95] : [2.1, 0.55];
  let scale = most;
  root.style.setProperty("--scale", scale.toFixed(2));
  while (root.scrollHeight > root.clientHeight + 1 && scale > least) {
    scale = Math.max(least, scale - 0.05);
    root.style.setProperty("--scale", scale.toFixed(2));
  }
}

/** A lesson board's columns: two on a wide board, never more than it has blocks (one block takes
 * the whole width). */
function deckColumns(width: number, blocks: number): number {
  return width >= 1100 && blocks > 1 ? 2 : 1;
}

function columnsFor(board: BoardScene, width: number): string {
  const n = board.deck ? deckColumns(width, board.blocks.length) : boardColumns(width, board.blocks.length);
  return `repeat(${n}, minmax(0, 1fr))`;
}

/** What the board's previous/next buttons do (set by the glass's page). */
export interface DeckNav {
  go(index: number): void;
  /** The mouse is on a button (true) or left it: the glass takes clicks only on the buttons. */
  hover(on: boolean): void;
  /** Pause the voice, or play it again. */
  toggle(): void;
  /** The board's own close button (the glass only): stop the lesson and wipe the board. */
  close?(): void;
  /** The board's size button (the glass only): smaller, or full size again. */
  size?(): void;
}

let deckNav: DeckNav | null = null;
let onButton = false;

export function setDeckNav(nav: DeckNav): void {
  deckNav = nav;
  // Mouse moves reach the click-through glass, so the button under the mouse is known; a
  // button replaced by the next board's (no mouseleave) is handled the same way.
  document.addEventListener("mousemove", (event) => {
    // The small board takes the mouse too, so it can be scrolled.
    const on =
      event.target instanceof Element && event.target.closest(".deck-btn:not(:disabled), .board.compact") !== null;
    if (on !== onButton) {
      onButton = on;
      deckNav?.hover(on);
    }
  });
}

const NAV_LABELS = {
  prev: { latin: "Previous board", cjk: "上一块黑板" },
  next: { latin: "Next board", cjk: "下一块黑板" },
  pause: { latin: "Pause (ask a question in the bar)", cjk: "暂停（可在工具栏提问）" },
  play: { latin: "Go on", cjk: "继续" },
} as const;

const PLAY_ICONS = {
  pause:
    '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="3.6" height="14" rx="1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
};

function playButton(paused: boolean, title: string): HTMLButtonElement {
  const way = paused ? "play" : "pause";
  const label = NAV_LABELS[way][face(title)];
  const button = document.createElement("button");
  button.className = `deck-btn ${way}`;
  button.type = "button";
  button.innerHTML = PLAY_ICONS[way];
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => deckNav?.toggle());
  return button;
}

const ARROWS = {
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
};

function deckButton(way: "prev" | "next", target: number, enabled: boolean, title: string): HTMLButtonElement {
  const label = NAV_LABELS[way][face(title)];
  const button = document.createElement("button");
  button.className = `deck-btn ${way}`;
  button.type = "button";
  button.innerHTML = ARROWS[way];
  button.title = label;
  button.setAttribute("aria-label", label);
  button.disabled = !enabled;
  button.addEventListener("click", () => deckNav?.go(target));
  return button;
}

const WIN_LABELS = {
  close: { latin: "Close (stops the voice)", cjk: "关闭（停止讲解）" },
  shrink: { latin: "Make the board smaller", cjk: "缩小黑板" },
  grow: { latin: "Make the board bigger", cjk: "放大黑板" },
} as const;

const WIN_ICONS = {
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  shrink:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15h4v4M19 9h-4V5M9 15l-5 5M15 9l5-5"/></svg>',
  grow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/></svg>',
};

function winButton(way: keyof typeof WIN_ICONS, title: string, action: () => void): HTMLButtonElement {
  const label = WIN_LABELS[way][face(title)];
  const button = document.createElement("button");
  button.className = `deck-btn ${way}`;
  button.type = "button";
  button.innerHTML = WIN_ICONS[way];
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", action);
  return button;
}

/** Whether the board on screen is the small one (set by drawBoard, read by the size button). */
let compactNow = false;

function deckHead(board: BoardScene): HTMLDivElement | null {
  const deck = board.deck;
  if (!deck) return null;
  const head = el("div", "deck-head");
  head.append(el("span", "lesson", deck.lessonTitle));
  if (deck.paused !== undefined) head.append(playButton(deck.paused, deck.lessonTitle));
  if (deck.count > 1) {
    const nav = el("span", "deck-nav");
    const dots = el("span", "deck-dots");
    for (let i = 0; i < deck.count; i++) dots.append(el("i", i === deck.index ? "on" : i < deck.index ? "done" : ""));
    nav.append(
      deckButton("prev", deck.index - 1, deck.index > 0, deck.lessonTitle),
      dots,
      deckButton("next", deck.index + 1, deck.index < deck.count - 1, deck.lessonTitle),
    );
    head.append(nav);
  }
  const close = deckNav?.close;
  const size = deckNav?.size;
  if (close || size) {
    const win = el("span", "deck-win");
    if (size) win.append(winButton(compactNow ? "grow" : "shrink", deck.lessonTitle, () => size()));
    if (close) win.append(winButton("close", deck.lessonTitle, () => close()));
    head.append(win);
  }
  return head;
}

function writingHint(board: BoardScene): HTMLDivElement | null {
  if (!board.deck?.writing || board.blocks.length > 0) return null;
  return waitEl(isCjkNote(board.title) ? "正在写这块黑板…" : "Writing this board…");
}

function build(board: BoardScene, rect: OverlayRect, layer: HTMLElement, previous: Built | null): Built {
  const root = el("div", "board");
  Object.assign(root.style, {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  root.append(sheenEl());
  const head = deckHead(board);
  if (head) root.append(head);
  if (board.title) root.append(el("div", "board-title", board.title), el("div", "board-under"));
  const grid = el("div", "board-grid");
  root.classList.toggle("compact", compactNow);
  grid.style.gridTemplateColumns = columnsFor(board, rect.width);
  const blocks = new Map<string, HTMLDivElement>();
  board.blocks.forEach((block, index) => {
    const div = blockEl(block, index + 1);
    blocks.set(block.id, div);
    grid.append(div);
  });
  root.append(grid);
  const hint = writingHint(board);
  if (hint) root.append(hint);
  // Another board of the same lesson: the old one slides away and this one comes in.
  const old = previous?.root;
  const deck = board.deck;
  if (deck && previous?.boardId && previous.boardId !== deck.boardId && old?.isConnected) {
    const way = (previous.index ?? 0) < deck.index ? "next" : "prev";
    old.classList.add(`slide-out-${way}`);
    root.classList.add(`slide-in-${way}`);
    layer.append(root);
    setTimeout(() => old.remove(), 400);
  } else {
    layer.replaceChildren(root);
  }
  fit(root);
  return {
    key: boardKey(board, rect),
    boardId: deck?.boardId,
    index: deck?.index,
    grid,
    ids: board.blocks.map((b) => b.id),
    root,
    blocks,
    written: new Set(),
  };
}

/** The same lesson board with more blocks written: they are added, the rest stays as drawn. */
function grow(current: Built, board: BoardScene, rect: OverlayRect): boolean {
  const ids = current.ids ?? [];
  const same =
    board.deck?.boardId !== undefined &&
    current.boardId === board.deck.boardId &&
    current.grid !== undefined &&
    board.blocks.length >= ids.length &&
    ids.every((id, i) => board.blocks[i]?.id === id) &&
    current.root.style.width === `${rect.width}px` &&
    current.root.style.height === `${rect.height}px`;
  if (!same) return false;
  // The panel moved: the board goes with it, as drawn.
  current.root.style.left = `${rect.x}px`;
  current.root.style.top = `${rect.y}px`;
  const added = board.blocks.length > ids.length;
  board.blocks.slice(ids.length).forEach((block, i) => {
    const div = blockEl(block, ids.length + i + 1);
    current.blocks.set(block.id, div);
    current.grid!.append(div);
  });
  current.ids = board.blocks.map((b) => b.id);
  const hint = current.root.querySelector(".wait");
  if (hint && board.blocks.length > 0) hint.remove();
  current.key = boardKey(board, rect);
  if (added) {
    current.grid!.style.gridTemplateColumns = columnsFor(board, rect.width);
    fit(current.root);
  }
  return true;
}

function boardKey(board: BoardScene, rect: OverlayRect): string {
  const deck = board.deck ? `${board.deck.boardId}/${board.deck.count}` : "";
  return [
    deck,
    board.title,
    compactNow,
    ...board.blocks.map((b) => b.id),
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  ].join("|");
}

/** Draws (or updates) the board; returns false when there is none, so the glass draws its notes. */
export function drawBoard(
  layer: HTMLElement,
  board: BoardScene | undefined,
  viewport: { width: number; height: number },
  avoid: OverlayRect[],
  compact = false,
  still = false,
): boolean {
  if (!board) {
    clearBoard(layer);
    return false;
  }
  const rect = boardRect(viewport, avoid, compact);
  compactNow = compact;
  const seenKey = board.deck ? `${board.deck.boardId}|${board.title}` : "";
  let isStill = still;
  if (!built || built.key !== boardKey(board, rect)) {
    if (!built || !grow(built, board, rect)) {
      built = build(board, rect, layer, built);
      isStill ||= seenBoards.has(seenKey);
    }
  }
  let start = 0; // blocks shown together (no voice, or a replay) start a moment apart
  for (const block of board.blocks) {
    const div = built.blocks.get(block.id);
    if (!div) continue;
    div.classList.toggle("shown", block.shown);
    div.classList.toggle("past", block.shown && !block.active && board.blocks.some((b) => b.active));
    div.classList.toggle("active", block.shown && block.active);
    if (block.shown && !built.written.has(block.id)) {
      built.written.add(block.id);
      // On the scrolling board, the block being written comes into view.
      if (compact) div.scrollIntoView({ behavior: isStill ? "auto" : "smooth", block: "nearest" });
      if (!isStill) {
        write(div, start);
        start += 350;
      }
    }
  }
  if (seenKey && board.blocks.some((b) => b.shown)) seenBoards.add(seenKey);
  // The sheen turns while the voice is speaking a block of this board.
  built.root.classList.toggle("speaking", board.deck?.paused === false && board.blocks.some((b) => b.active));
  return true;
}

export function clearBoard(layer: HTMLElement): void {
  built = null;
  layer.replaceChildren();
}
