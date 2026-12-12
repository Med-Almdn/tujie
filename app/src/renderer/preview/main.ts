// The board preview (dev only): recorded lesson boards drawn by the real glass board code over a
// pretend page, the voice simulated by revealing one block after another. The pill at the bottom
// stands in for the TuJie panel: drag it and the board follows, like the real one.
import type { BoardScene } from "@shared/board";
import type { OverlayRect } from "@shared/ipc/channels";
import { clearBoard, drawBoard, setDeckNav } from "../highlighter/board";
import samples from "./samples.json";

interface SampleBlock {
  id: string;
  kind?: "note" | "steps" | "callout" | "example";
  heading?: string | null;
  lines: string[];
  marks?: { text: string; color: "yellow" | "green" | "orange" | "blue" | "pink" }[] | null;
  sketch?: Record<string, unknown> | null;
}
interface Sample {
  id: string;
  title: string;
  boards: { id: string; title: string; blocks: SampleBlock[] }[];
}

const lessons = samples as unknown as Sample[];
const params = new URLSearchParams(location.search);
const state = {
  lesson: Math.max(
    0,
    lessons.findIndex((l) => l.id === params.get("lesson")),
  ),
  board: Number(params.get("board") ?? 0),
  compact: params.get("compact") === "1",
  revealed: params.has("still") ? 99 : 0,
  waiting: params.get("waiting") === "1",
};
const PANEL = { width: 520, height: 60 };
const panel: OverlayRect = {
  x: Math.round(innerWidth / 2 - PANEL.width / 2),
  y: innerHeight - PANEL.height - 24,
  ...PANEL,
};

document.head.append(
  Object.assign(document.createElement("style"), {
    textContent: `
  body { font: 16px/1.6 Georgia, serif; color: #222; background: #f4f1ea; }
  .page { max-width: 820px; margin: 40px auto; padding: 0 30px; column-count: 2; column-gap: 40px; }
  .page h1 { column-span: all; font-size: 26px; }
  .layer { position: fixed; inset: 0; pointer-events: none; z-index: 5; }
  .pill { z-index: 6; }
  .pill { position: fixed; height: 60px; border-radius: 30px; display: flex; align-items: center; gap: 12px;
          padding: 0 22px; box-sizing: border-box; color: #e8eaf0; font: 600 15px "Segoe UI", sans-serif;
          background: linear-gradient(#0d0e14, #0d0e14) padding-box, linear-gradient(90deg, #16C8F5, #7048EF, #E040C8) border-box;
          border: 2px solid transparent; cursor: grab; user-select: none; box-shadow: 0 12px 30px -10px rgba(0,0,0,.7); }
  .pill:active { cursor: grabbing; }
  .controls { position: fixed; left: 10px; top: 10px; z-index: 10; display: flex; gap: 6px; flex-wrap: wrap;
              font: 12px "Segoe UI", sans-serif; }
  .controls button, .controls select { font: inherit; padding: 4px 8px; }
`,
  }),
);

const page = document.createElement("article");
page.className = "page";
page.innerHTML = `<h1>Polymerase chain reaction</h1>${"<p>PCR copies a short stretch of DNA millions of times. Each cycle has three steps: denaturation separates the two strands at about 95 °C, annealing lets short primers bind at 50–65 °C, and extension builds new strands at 72 °C. Because each cycle doubles the target, thirty cycles give about a billion copies.</p>".repeat(9)}`;
const layer = document.createElement("div");
layer.className = "layer";
const pill = document.createElement("div");
pill.className = "pill";
pill.textContent = "图解 TuJie  ·  drag me";
const controls = document.createElement("div");
controls.className = "controls";
document.body.append(page, layer, pill, controls);

function scene(): BoardScene {
  const lesson = lessons[state.lesson]!;
  const at = Math.min(state.board, lesson.boards.length - 1);
  const board = lesson.boards[at]!;
  const blocks = state.waiting ? [] : board.blocks;
  return {
    title: board.title,
    blocks: blocks.map((b, i) => ({
      id: b.id,
      heading: b.heading ?? undefined,
      lines: b.lines,
      marks: b.marks ?? [],
      sketch: (b.sketch ?? undefined) as BoardScene["blocks"][number]["sketch"],
      kind: b.kind,
      shown: i < state.revealed,
      active: i === state.revealed - 1,
    })),
    deck: {
      boardId: `${lesson.id}/${board.id}`,
      index: at,
      count: lesson.boards.length,
      lessonTitle: lesson.title,
      writing: state.waiting,
      paused: false,
    },
  };
}

function draw(): void {
  Object.assign(pill.style, { left: `${panel.x}px`, top: `${panel.y}px`, width: `${panel.width}px` });
  drawBoard(layer, scene(), { width: innerWidth, height: innerHeight }, [panel], state.compact);
}

let timer: ReturnType<typeof setInterval> | null = null;
function play(): void {
  if (timer) clearInterval(timer);
  state.revealed = 0;
  draw();
  timer = setInterval(() => {
    const total = scene().blocks.length;
    if (state.revealed >= total) {
      if (timer) clearInterval(timer);
      return;
    }
    state.revealed += 1;
    draw();
  }, 1800);
}

function button(label: string, action: () => void): void {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", action);
  controls.append(b);
}
const select = document.createElement("select");
lessons.forEach((l, i) => select.append(new Option(`${l.id}: ${l.title}`, String(i))));
select.value = String(state.lesson);
select.addEventListener("change", () => {
  state.lesson = Number(select.value);
  state.board = 0;
  clearBoard(layer);
  play();
});
controls.append(select);
button("replay", () => {
  clearBoard(layer);
  play();
});
button("waiting", () => {
  state.waiting = !state.waiting;
  clearBoard(layer);
  draw();
});

setDeckNav({
  go: (index) => {
    state.board = index;
    play();
  },
  hover: () => undefined,
  toggle: () => undefined,
  close: () => clearBoard(layer),
  size: () => {
    state.compact = !state.compact;
    draw();
  },
});

// Drag the pretend panel: the board goes with it.
let grab: { dx: number; dy: number } | null = null;
pill.addEventListener("pointerdown", (event) => {
  grab = { dx: event.clientX - panel.x, dy: event.clientY - panel.y };
  pill.setPointerCapture(event.pointerId);
});
pill.addEventListener("pointermove", (event) => {
  if (!grab) return;
  panel.x = Math.round(event.clientX - grab.dx);
  panel.y = Math.round(event.clientY - grab.dy);
  draw();
});
pill.addEventListener("pointerup", () => (grab = null));
addEventListener("resize", draw);

if (state.revealed > 0 || state.waiting) draw();
else play();
