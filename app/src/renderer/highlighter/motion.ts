// The board's motion, after the board of the heyilias/Tujie repo (Dec 2026): a pen loop and
// shimmering lines while a board is being written, chains drawn as flow diagrams (nodes popping
// in, wires growing, a glowing token running along them while the block is spoken), bars that
// grow one after another, a sheen round the board while the voice speaks, and staggered
// entrances for steps, comparisons, tables and formula parts. Only transform, opacity and
// clip-path are animated, and everything rests still when the user prefers reduced motion.
import { shortNumber } from "@shared/board";
import type { BoardSketch } from "@shared/contracts";
import { tokens } from "@renderer/theme/tokens";

const RIM = tokens.bar.rim;
/** Each node of a flow comes this long after the one before. */
export const FLOW_STEP_MS = 260;
/** Each bar starts growing this long after the one above. */
export const BAR_STEP_MS = 140;

export const MOTION_CSS = `
  .board { container-type: inline-size; border: 1.5px solid transparent;
           background: radial-gradient(120% 60% at 50% 120%, rgba(36, 70, 113, 0.85) 0%, rgba(36, 70, 113, 0) 70%) padding-box,
                       linear-gradient(180deg, #1f1f20 0%, #18181a 45%, #191b20 100%) padding-box,
                       linear-gradient(135deg, rgba(22, 200, 245, 0.55), rgba(112, 72, 239, 0.28) 45%, rgba(227, 75, 203, 0.5)) border-box; }
  .board > * { position: relative; z-index: 1; }

  /* While the voice speaks: a slow sheen of the panel's colours round the board's edge. */
  .board > .sheen { position: absolute; inset: -1.5px; z-index: 0; border-radius: inherit; padding: 2px; pointer-events: none;
                    overflow: hidden; opacity: 0; transition: opacity 600ms ease;
                    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
                    -webkit-mask-composite: xor; mask-composite: exclude; }
  .board > .sheen i { position: absolute; left: 50%; top: 50%; width: 260%; aspect-ratio: 1; margin: -130% 0 0 -130%;
                      background: conic-gradient(from 0deg, transparent 0 52%, #16C8F5 66%, #7048EF 78%, #E34BCB 88%, transparent 98%);
                      animation: tj-spin 4.2s linear infinite; }
  .board.speaking > .sheen { opacity: 0.85; }
  @keyframes tj-spin { to { transform: rotate(360deg); } }

  /* The title's underline, drawn from the left. */
  .board-under { width: calc(76px * var(--scale, 1)); height: 3px; border-radius: 2px; background: ${RIM};
                 margin: calc(-10px * var(--scale, 1)) 0 calc(18px * var(--scale, 1)); transform-origin: left;
                 animation: tj-grow-x 700ms cubic-bezier(.2,.8,.2,1) 120ms both; }

  /* A block comes up as it is written; the one being said has a glowing bar at its side. */
  .block { position: relative; }
  .block.write { animation: tj-rise 420ms cubic-bezier(.22,.8,.24,1) var(--b-delay, 0ms) both; }
  .block::after { content: ""; position: absolute; left: calc(-16px * var(--scale, 1)); top: 0.25em; bottom: 0.25em; width: 3px;
                  border-radius: 3px; background: linear-gradient(180deg, #16C8F5, #7048EF, #E34BCB);
                  box-shadow: 0 0 10px rgba(112, 72, 239, 0.75); opacity: 0; transform: scaleY(0.4); transition: opacity 300ms ease, transform 300ms ease; }
  .block.active::after { opacity: 1; transform: none; }
  @keyframes tj-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @keyframes tj-grow-x { from { transform: scaleX(0); } to { transform: none; } }
  @keyframes tj-grow-y { from { transform: scaleY(0); } to { transform: none; } }
  @keyframes tj-pop { 0% { opacity: 0; transform: translateY(6px) scale(.78); } 100% { opacity: 1; transform: none; } }
  @keyframes tj-fade-up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

  /* Waiting for a board: a pen loop in the panel's colours, and lines shimmering where the
     writing will go. */
  .wait { margin-top: 0.4em; color: rgba(243, 243, 243, 0.55); font: italic 0.62em "Segoe UI", "Microsoft YaHei", sans-serif; }
  .wait .loop { display: flex; align-items: center; gap: 0.8em; }
  .wait svg { width: 7em; height: 2em; overflow: visible; }
  .wait svg path { fill: none; stroke: url(#tj-wait-grad); stroke-width: 2.8; stroke-linecap: round; stroke-dasharray: 240 240;
                   animation: tj-loop 1.6s ease-in-out infinite; filter: drop-shadow(0 0 4px rgba(112, 72, 239, 0.7)); }
  @keyframes tj-loop { 0% { stroke-dashoffset: 240; } 55% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: -240; } }
  .wait .skel i { display: block; height: 1.1em; border-radius: 0.55em; margin-top: 1.1em;
                  background: linear-gradient(90deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.13) 40%, rgba(255,255,255,0.04) 80%);
                  background-size: 300% 100%; animation: tj-shimmer 1.8s linear infinite; }
  .wait .skel i:nth-child(1) { width: 72%; margin-top: 1.6em; }
  .wait .skel i:nth-child(2) { width: 54%; animation-delay: 150ms; }
  .wait .skel i:nth-child(3) { width: 63%; animation-delay: 300ms; }
  @keyframes tj-shimmer { from { background-position: 100% 0; } to { background-position: -200% 0; } }

  /* A chain as a flow: nodes on the panel's rim, wires between them, a token running along the
     wires while the block is said. A narrow board stacks it top to bottom. */
  .flow { display: flex; flex-wrap: wrap; align-items: center; row-gap: 0.55em; margin-top: 0.5em; font-size: 0.78em; }
  .flow .node { padding: 0.3em 0.8em; border-radius: 0.75em; border: 1.5px solid transparent; color: #fff; line-height: 1.3;
                background: linear-gradient(#1c2130, #1c2130) padding-box, ${RIM} border-box;
                box-shadow: 0 8px 18px -10px rgba(0, 0, 0, 0.7), 0 0 16px -6px rgba(112, 72, 239, 0.85); }
  .flow .wire { position: relative; flex: none; width: 2.3em; height: 2px; margin: 0 0.35em; transform-origin: left;
                background: linear-gradient(90deg, rgba(22, 200, 245, 0.9), rgba(227, 75, 203, 0.9)); }
  .flow .wire::after { content: ""; position: absolute; right: -2px; top: -4px; border: 5px solid transparent;
                       border-left: 7px solid rgba(227, 75, 203, 0.95); border-right: 0; }
  .flow .wire i { position: absolute; top: -3px; left: 0; width: 8px; height: 8px; border-radius: 50%; background: #fff;
                  box-shadow: 0 0 8px 2px rgba(227, 75, 203, 0.95); opacity: 0; }
  .block.active .flow .wire i { opacity: 1; animation: tj-token-x 1.5s linear infinite; animation-delay: calc(var(--i) * 180ms); }
  @keyframes tj-token-x { from { left: 0; } to { left: calc(100% - 8px); } }
  @keyframes tj-token-y { from { top: 0; } to { top: calc(100% - 8px); } }
  .write .flow .node { animation: tj-pop 380ms cubic-bezier(.3,1.5,.5,1) calc(var(--delay, 0ms) + var(--i) * ${FLOW_STEP_MS}ms) both; }
  .write .flow .wire { animation: tj-grow-x 260ms ease-out calc(var(--delay, 0ms) + var(--i) * ${FLOW_STEP_MS}ms - 130ms) both; }
  @container (max-width: 640px) {
    .flow { flex-direction: column; align-items: flex-start; }
    .flow .wire { width: 2px; height: 1.3em; margin: 0.2em 0 0.2em 1.3em; transform-origin: top;
                  background: linear-gradient(180deg, rgba(22, 200, 245, 0.9), rgba(227, 75, 203, 0.9)); }
    .flow .wire::after { right: auto; left: -4px; top: auto; bottom: -2px; border: 5px solid transparent;
                         border-top: 7px solid rgba(227, 75, 203, 0.95); border-bottom: 0; }
    .flow .wire i { left: -3px; top: 0; }
    .block.active .flow .wire i { animation-name: tj-token-y; }
    .write .flow .wire { animation-name: tj-grow-y; }
  }

  /* Bars: a gradient track per item, growing one after another, the value coming after. */
  .race { display: grid; grid-template-columns: auto minmax(5em, 1fr) auto; gap: 0.4em 0.7em; align-items: center;
          margin-top: 0.55em; width: min(100%, 30em); font: 0.6em "Segoe UI", "Microsoft YaHei", sans-serif; }
  .race .lab { color: #dfe2e8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 14em; }
  .race .track { height: 0.8em; border-radius: 0.4em; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
  .race .track i { display: block; height: 100%; width: var(--w); border-radius: inherit; background: ${RIM}; transform-origin: left;
                   box-shadow: 0 0 12px -2px rgba(112, 72, 239, 0.8); }
  .race .val { font-weight: 600; color: #fff; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  .write .race .track i { animation: tj-grow-x 900ms cubic-bezier(.2,.8,.2,1) calc(var(--delay, 0ms) + var(--i) * ${BAR_STEP_MS}ms) both; }
  .write .race .lab, .write .race .val { animation: tj-fade-up 300ms ease calc(var(--delay, 0ms) + var(--i) * ${BAR_STEP_MS}ms + 450ms) both; }

  /* Hand-drawn sketches glow a little, more while their block is said. */
  .sketch path:not(.area) { filter: drop-shadow(0 0 2.5px rgba(22, 200, 245, 0.45)); transition: filter 400ms ease; }
  .block.active .sketch path:not(.area) { filter: drop-shadow(0 0 5px rgba(22, 200, 245, 0.8)); }

  /* Steps: numbers on the panel's colours, popping in with their line. */
  .block.steps .line::before { background: ${RIM}; color: #fff; box-shadow: 0 0 10px -2px rgba(112, 72, 239, 0.8); }
  .write.block.steps .line::before { animation: tj-pop 360ms cubic-bezier(.3,1.5,.5,1) var(--delay, 0ms) both; }

  /* A comparison: the two sides slide in from their own side, then their points one by one. */
  .write .compare { animation: none; }
  .write .compare .side.l { animation: tj-from-left 520ms cubic-bezier(.22,.8,.24,1) var(--delay, 0ms) both; }
  .write .compare .side.r { animation: tj-from-right 520ms cubic-bezier(.22,.8,.24,1) calc(var(--delay, 0ms) + 120ms) both; }
  .write .compare .side > div:not(.title) { animation: tj-fade-up 300ms ease calc(var(--delay, 0ms) + 380ms + var(--i) * 140ms) both; }
  .write .compare .vs { animation: tj-pop 360ms ease calc(var(--delay, 0ms) + 260ms) both; }
  @keyframes tj-from-left { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }
  @keyframes tj-from-right { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }

  /* A table: row after row. A formula's parts: one after another, once the formula is written. */
  .write table { animation: none; }
  .write table tr { animation: tj-fade-up 320ms ease calc(var(--delay, 0ms) + var(--i) * 110ms) both; }
  .write .formula .legend > * { animation: tj-fade-up 320ms ease calc(var(--delay, 0ms) + var(--ms, 800ms) + var(--i) * 160ms) both; }

  @media (prefers-reduced-motion: reduce) {
    .board *, .board { animation: none !important; transition: none !important; }
    .board > .sheen { display: none; }
  }
`;

const SVG = "http://www.w3.org/2000/svg";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** The sheen layer that turns while the voice speaks (shown by the board's `speaking` class). */
export function sheenEl(): HTMLDivElement {
  const sheen = el("div", "sheen");
  sheen.setAttribute("aria-hidden", "true");
  sheen.append(el("i"));
  return sheen;
}

/** A pen loop and three shimmering lines: the board is being written. */
export function waitEl(label: string): HTMLDivElement {
  const wait = el("div", "wait");
  wait.setAttribute("aria-busy", "true");
  const loop = el("div", "loop");
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 120 34");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<defs><linearGradient id="tj-wait-grad" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#16C8F5"/><stop offset="0.5" stop-color="#7048EF"/><stop offset="1" stop-color="#E34BCB"/>' +
    '</linearGradient></defs><path d="M6 22 C 22 4, 34 4, 40 18 S 62 32, 72 16 S 98 4, 114 18"/>';
  loop.append(svg, el("span", "", label));
  const skel = el("div", "skel");
  skel.append(el("i"), el("i"), el("i"));
  wait.append(loop, skel);
  return wait;
}

/** A chain as a flow diagram: a node per item, a wire between each two. */
export function flowEl(items: string[], face: string): HTMLDivElement {
  const flow = el("div", `flow ${face}`);
  items.forEach((item, i) => {
    if (i > 0) {
      const wire = el("span", "wire");
      wire.style.setProperty("--i", String(i));
      wire.append(el("i"));
      flow.append(wire);
    }
    const node = el("span", "node", item);
    node.style.setProperty("--i", String(i));
    flow.append(node);
  });
  return flow;
}

/** How long a flow takes to come in once its writing starts. */
export function flowMs(items: number): number {
  return Math.max(1, items) * FLOW_STEP_MS + 260;
}

/** Bars as growing gradient tracks, longest = the largest value (by size: a negative value's
 * bar is as long as its magnitude), each with its label and value. Null without values. */
export function raceEl(sketch: BoardSketch, face: string): HTMLDivElement | null {
  const items = sketch.items ?? [];
  const values = (sketch.values ?? []).slice(0, items.length);
  if (values.length === 0 || values.length !== items.length) return null;
  const top = Math.max(...values.map((v) => Math.abs(v)), 1e-9);
  const race = el("div", `race ${face}`);
  values.forEach((value, i) => {
    const lab = el("span", "lab", items[i]!);
    const track = el("span", "track");
    const bar = el("i");
    bar.style.setProperty("--w", `${Math.max(2, (Math.abs(value) / top) * 100).toFixed(1)}%`);
    track.append(bar);
    const val = el("span", "val", shortNumber(value, sketch.unit ?? ""));
    for (const part of [lab, bar, val]) part.style.setProperty("--i", String(i));
    race.append(lab, track, val);
  });
  return race;
}

/** How long the bars take to come in once their writing starts. */
export function raceMs(items: number): number {
  return Math.max(1, items) * BAR_STEP_MS + 900;
}

/** Numbers each child (row, point, legend entry) for its staggered entrance. */
export function stagger(children: Iterable<Element>): void {
  let i = 0;
  for (const child of children) (child as HTMLElement).style.setProperty("--i", String(i++));
}
