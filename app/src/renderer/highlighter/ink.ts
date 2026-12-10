// Drawing on the board: a canvas over the glass and a floating palette in the bar's style. Off,
// the glass ignores the mouse as before; on (the bar's pen button), the glass takes the mouse
// and the palette shows. Esc or Done gives the mouse back; the drawing stays until the next
// selection or until the user clears it.
import {
  HIGHLIGHTER_WIDTH,
  INK_COLORS,
  InkDoc,
  PEN_WIDTH,
  TEXT_SIZE,
  addPoint,
  arrowHead,
  ellipsePoints,
  isBox,
  isStroke,
  type InkShape,
  type InkTool,
  type Pt,
} from "@shared/ink";

const FONT = `"Segoe Print", "Ink Free", "KaiTi", "STKaiti", cursive`;
const ERASER = 14;

const style = document.createElement("style");
style.textContent = `
  .ink-canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; }
  body.drawing .ink-canvas { pointer-events: auto; }
  body.drawing[data-tool="pen"] .ink-canvas, body.drawing[data-tool="highlighter"] .ink-canvas,
  body.drawing[data-tool="arrow"] .ink-canvas, body.drawing[data-tool="rect"] .ink-canvas,
  body.drawing[data-tool="ellipse"] .ink-canvas { cursor: crosshair; }
  body.drawing[data-tool="text"] .ink-canvas { cursor: text; }
  body.drawing[data-tool="eraser"] .ink-canvas { cursor: cell; }
  .ink-palette { position: fixed; left: 50%; bottom: 72px; transform: translate(-50%, 16px); opacity: 0;
    display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 16px;
    border: 1.5px solid transparent; pointer-events: none;
    background: linear-gradient(#0B0F1A, #0B0F1A) padding-box,
      linear-gradient(100deg, #16C8F5, #3478F6 25%, #7048EF 50%, #A43CE0 75%, #E34BCB) border-box; transition: opacity 160ms ease, transform 160ms ease;
    box-shadow: 0 12px 32px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06);
    font: 500 12px "Inter", "Microsoft YaHei UI", sans-serif; user-select: none; }
  body.drawing .ink-palette { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
  .ink-btn { width: 36px; height: 36px; display: grid; place-items: center; border: none; border-radius: 10px;
    background: transparent; color: rgba(230,234,242,0.78); cursor: pointer; transition: background 100ms, color 100ms; }
  .ink-btn:hover { background: rgba(255,255,255,0.08); color: #fff; }
  .ink-btn.on { background: rgba(52,120,246,0.28); color: #fff; box-shadow: inset 0 0 0 1px rgba(22,200,245,0.55); }
  .ink-btn:disabled { opacity: 0.3; cursor: default; background: transparent; }
  .ink-sep { width: 1px; height: 22px; background: rgba(255,255,255,0.12); margin: 0 4px; }
  .ink-dot { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0;
    box-shadow: inset 0 0 0 2px #0B0F1A; transition: transform 100ms; }
  .ink-dot:hover { transform: scale(1.12); }
  .ink-dot.on { border-color: #fff; }
  .ink-done { height: 36px; padding: 0 14px; border: none; border-radius: 10px; color: #fff; cursor: pointer;
    font: 600 13px "Inter", "Microsoft YaHei UI", sans-serif;
    background: linear-gradient(100deg, #16C8F5, #3478F6 30%, #7048EF 65%, #E34BCB); }
  .ink-done:hover { filter: brightness(1.1); }
  /* Beside the board: a slim column next to its edge. */
  .ink-palette.side { flex-direction: column; gap: 2px; bottom: auto; left: var(--x); top: var(--y);
    padding: 8px 6px; border-radius: 22px; transform: translate(var(--slide), -50%) scale(0.96);
    transition: opacity 180ms ease, transform 220ms cubic-bezier(.2,.9,.3,1.2);
    box-shadow: 0 18px 44px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06), 0 0 28px rgba(112,72,239,0.18); }
  body.drawing .ink-palette.side { transform: translate(0, -50%) scale(1); }
  .ink-palette.side .ink-sep { width: 20px; height: 1px; margin: 6px 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent); }
  .ink-palette.side .ink-btn { width: 38px; height: 38px; border-radius: 12px; position: relative; }
  .ink-palette.side .ink-btn:hover:not(:disabled) { transform: scale(1.06); }
  .ink-palette.side .ink-btn { transition: background 120ms, color 120ms, transform 120ms; }
  /* The active tool carries the current color under its icon. */
  .ink-palette.side .ink-btn.on::after { content: ""; position: absolute; left: 11px; right: 11px; bottom: 4px;
    height: 3px; border-radius: 2px; background: var(--ink); box-shadow: 0 0 6px var(--ink); }
  .ink-palette.side .ink-dot { width: 20px; height: 20px; margin: 3px 0; }
  .ink-palette.side .ink-dot.on { border-color: transparent; transform: scale(1.15);
    box-shadow: inset 0 0 0 2px #0B0F1A, 0 0 0 2px #fff, 0 0 10px var(--ink); }
  .ink-palette.side .ink-done { width: 38px; height: 38px; padding: 0; border-radius: 12px; margin-top: 2px;
    display: grid; place-items: center; box-shadow: 0 4px 14px rgba(52,120,246,0.45); }
  .ink-palette.side .ink-done:hover { transform: scale(1.06); }
  .ink-done .ink-done-icon { display: none; }
  .ink-palette.side .ink-done .ink-done-icon { display: block; }
  .ink-palette.side .ink-done .ink-done-label { display: none; }
  .ink-text { position: fixed; min-width: 40px; outline: none; border: 1.5px dashed rgba(255,255,255,0.6);
    border-radius: 6px; padding: 2px 6px; background: rgba(11,15,26,0.35); white-space: pre;
    font-size: ${TEXT_SIZE}px; line-height: 1.25; font-family: ${FONT}; }
`;
document.head.append(style);

const ICONS: Record<InkTool | "undo" | "redo" | "clear", string> = {
  pen: "M4 20l4-1 11-11-3-3L5 16l-1 4z M14 6l3 3",
  highlighter: "M9 15l-4 4h5l2-2 M9 15l7-11 4 3-7 11z M9 15l4 3",
  arrow: "M5 19L19 5 M10 5h9v9",
  rect: "M4 6h16v12H4z",
  ellipse: "M12 5c5 0 9 3.1 9 7s-4 7-9 7-9-3.1-9-7 4-7 9-7z",
  text: "M5 6V4h14v2 M12 4v16 M9 20h6",
  eraser: "M8 20h12 M4 15l9-10 7 7-8 8H8z M9 10l6 6",
  undo: "M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3",
  clear: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
};

const icon = (d: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

export interface InkLayer {
  setMode(on: boolean): void;
  /** Where drawing is allowed (the board); null: nowhere. */
  setArea(area: Area | null): void;
  clear(): void;
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

const inside = (a: Area, p: Pt) => p.x >= a.x && p.x <= a.x + a.width && p.y >= a.y && p.y <= a.y + a.height;
const clamp = (a: Area, p: Pt): Pt => ({
  x: Math.min(Math.max(p.x, a.x), a.x + a.width),
  y: Math.min(Math.max(p.y, a.y), a.y + a.height),
});

export function createInk(labels: { done: string }, onDone: () => void): InkLayer {
  const doc = new InkDoc();
  let tool: InkTool = "pen";
  let color: string = INK_COLORS[0];
  let drawing: InkShape | null = null;
  let erasing = false;
  let on = false;
  let area: Area | null = null;
  document.body.dataset.tool = tool;

  const canvas = document.createElement("canvas");
  canvas.className = "ink-canvas";
  const ctx = canvas.getContext("2d")!;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint();
  };

  // The palette.
  const palette = document.createElement("div");
  palette.className = "ink-palette";
  const toolButtons = new Map<InkTool, HTMLButtonElement>();
  const button = (name: keyof typeof ICONS, title: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.className = "ink-btn";
    b.title = title;
    b.innerHTML = icon(ICONS[name]);
    b.addEventListener("click", onClick);
    palette.append(b);
    return b;
  };
  const sep = () => palette.append(Object.assign(document.createElement("div"), { className: "ink-sep" }));
  const TOOLS: [InkTool, string][] = [
    ["pen", "Pen (P)"],
    ["highlighter", "Highlighter (H)"],
    ["arrow", "Arrow (A)"],
    ["rect", "Box (R)"],
    ["ellipse", "Circle (O)"],
    ["text", "Text (T)"],
    ["eraser", "Eraser (E)"],
  ];
  for (const [name, title] of TOOLS)
    toolButtons.set(
      name,
      button(name, title, () => choose(name)),
    );
  sep();
  const dots = INK_COLORS.map((c) => {
    const dot = document.createElement("button");
    dot.className = "ink-dot";
    dot.style.background = c;
    dot.title = c;
    dot.addEventListener("click", () => {
      color = c;
      refresh();
    });
    palette.append(dot);
    return dot;
  });
  sep();
  const undoBtn = button("undo", "Undo (Ctrl+Z)", () => {
    if (doc.undo()) {
      paint();
      refresh();
    }
  });
  const redoBtn = button("redo", "Redo (Ctrl+Y)", () => {
    if (doc.redo()) {
      paint();
      refresh();
    }
  });
  const clearBtn = button("clear", "Clear all", () => {
    doc.clear();
    paint();
    refresh();
  });
  sep();
  const done = document.createElement("button");
  done.className = "ink-done";
  done.innerHTML = `<span class="ink-done-icon">${icon("M5 12.5l4.5 4.5L19 7.5")}</span><span class="ink-done-label"></span>`;
  done.querySelector(".ink-done-label")!.textContent = labels.done;
  done.title = labels.done;
  done.addEventListener("click", () => onDone());
  palette.append(done);

  document.body.append(canvas, palette);
  window.addEventListener("resize", resize);
  resize();

  // Beside the board's right edge; on its left if there is no room; over its edge at worst.
  const SIDE = 54;
  const GAP = 14;
  function placePalette() {
    palette.classList.toggle("side", area !== null);
    if (!area) return;
    let x = area.x + area.width + GAP;
    let slide = -12;
    if (x + SIDE > innerWidth - 4) {
      x = area.x - GAP - SIDE;
      slide = 12;
      if (x < 4) x = area.x + area.width - SIDE - 8;
    }
    palette.style.setProperty("--x", `${Math.round(x)}px`);
    const half = (palette.offsetHeight || 640) / 2;
    const y = Math.min(Math.max(area.y + area.height / 2, half + 8), innerHeight - half - 8);
    palette.style.setProperty("--y", `${Math.round(y)}px`);
    palette.style.setProperty("--slide", `${slide}px`);
  }
  window.addEventListener("resize", placePalette);

  function choose(next: InkTool) {
    commitText();
    tool = next;
    document.body.dataset.tool = next;
    refresh();
  }

  function refresh() {
    for (const [name, b] of toolButtons) b.classList.toggle("on", name === tool);
    dots.forEach((d, i) => d.classList.toggle("on", INK_COLORS[i] === color));
    palette.style.setProperty("--ink", color);
    undoBtn.disabled = !doc.canUndo();
    redoBtn.disabled = !doc.canRedo();
    clearBtn.disabled = doc.all().length === 0;
  }
  refresh();

  // Drawing.
  function drawShape(s: InkShape) {
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (s.kind !== "text") {
      ctx.lineWidth = s.width;
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = s.kind === "highlighter" ? 0 : 3;
    }
    if (s.kind === "pen" || s.kind === "highlighter") {
      if (s.kind === "highlighter") {
        ctx.globalAlpha = 0.35;
        ctx.lineCap = "butt";
      }
      const pts = s.points;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      if (pts.length === 1) ctx.lineTo(pts[0]!.x + 0.1, pts[0]!.y);
      // Smooth: through the midpoints, with each point as the control.
      for (let i = 1; i < pts.length - 1; i++) {
        const mid = { x: (pts[i]!.x + pts[i + 1]!.x) / 2, y: (pts[i]!.y + pts[i + 1]!.y) / 2 };
        ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, mid.x, mid.y);
      }
      if (pts.length > 1) ctx.lineTo(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y);
      ctx.stroke();
    } else if (s.kind === "arrow") {
      const [a, b] = arrowHead(s.from, s.to, 10 + s.width * 2);
      ctx.beginPath();
      ctx.moveTo(s.from.x, s.from.y);
      ctx.lineTo(s.to.x, s.to.y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(s.to.x, s.to.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (s.kind === "rect") {
      const x = Math.min(s.from.x, s.to.x);
      const y = Math.min(s.from.y, s.to.y);
      ctx.beginPath();
      ctx.roundRect(x, y, Math.abs(s.to.x - s.from.x), Math.abs(s.to.y - s.from.y), 6);
      ctx.stroke();
    } else if (s.kind === "ellipse") {
      const pts = ellipsePoints(s.from, s.to);
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    } else if (s.kind === "text") {
      ctx.font = `${s.size}px ${FONT}`;
      ctx.textBaseline = "top";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 4;
      s.text.split("\n").forEach((line, i) => ctx.fillText(line, s.at.x, s.at.y + i * s.size * 1.25));
    }
    ctx.restore();
  }

  function paint() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!area) return;
    // Only the board is drawn on: anything reaching past its edge is cut there.
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.width, area.height);
    ctx.clip();
    for (const s of doc.all()) drawShape(s);
    if (drawing) drawShape(drawing);
    ctx.restore();
  }

  const point = (e: PointerEvent): Pt => {
    const p = { x: e.clientX, y: e.clientY };
    return area ? clamp(area, p) : p;
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!on || e.button !== 0 || !area || !inside(area, { x: e.clientX, y: e.clientY })) return;
    const p = point(e);
    if (tool === "text") {
      startText(p);
      e.preventDefault();
      return;
    }
    commitText();
    canvas.setPointerCapture(e.pointerId);
    if (tool === "eraser") {
      erasing = true;
      if (doc.eraseAt(p, ERASER)) {
        paint();
        refresh();
      }
      return;
    }
    const id = doc.newId();
    if (tool === "pen" || tool === "highlighter")
      drawing = { id, kind: tool, color, width: tool === "pen" ? PEN_WIDTH : HIGHLIGHTER_WIDTH, points: [p] };
    else drawing = { id, kind: tool, color, width: PEN_WIDTH, from: p, to: p };
    paint();
  });

  canvas.addEventListener("pointermove", (e) => {
    // Off the board the pen does nothing, and the cursor says so.
    canvas.style.cursor = area && inside(area, { x: e.clientX, y: e.clientY }) ? "" : "not-allowed";
    const p = point(e);
    if (erasing) {
      if (doc.eraseAt(p, ERASER)) {
        paint();
        refresh();
      }
      return;
    }
    const d = drawing;
    if (!d) return;
    if (isStroke(d)) {
      for (const ev of e.getCoalescedEvents?.() ?? [e]) d.points = addPoint(d.points, point(ev));
    } else if (isBox(d)) {
      let to = p;
      // Shift: a straight (45°) arrow, a square, a circle.
      if (e.shiftKey) {
        const dx = p.x - d.from.x;
        const dy = p.y - d.from.y;
        if (d.kind === "arrow") {
          const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          to = { x: d.from.x + len * Math.cos(angle), y: d.from.y + len * Math.sin(angle) };
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          to = { x: d.from.x + Math.sign(dx || 1) * side, y: d.from.y + Math.sign(dy || 1) * side };
        }
      }
      d.to = to;
    }
    paint();
  });

  const finish = () => {
    erasing = false;
    if (!drawing) return;
    const s = drawing;
    drawing = null;
    const tiny = isBox(s) && Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) < 4;
    if (!tiny) doc.add(s);
    paint();
    refresh();
  };
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);

  // Text notes: click, type, then Enter (Shift+Enter for a new line), Esc or click elsewhere.
  let editor: HTMLDivElement | null = null;
  function startText(at: Pt) {
    commitText();
    const el = document.createElement("div");
    el.className = "ink-text";
    el.contentEditable = "plaintext-only";
    el.style.left = `${at.x - 8}px`;
    el.style.top = `${at.y - TEXT_SIZE * 0.7}px`;
    el.style.color = color;
    el.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commitText();
      } else if (e.key === "Escape") {
        el.textContent = "";
        commitText();
      }
    });
    document.body.append(el);
    editor = el;
    requestAnimationFrame(() => el.focus());
  }
  function commitText() {
    const el = editor;
    if (!el) return;
    editor = null;
    const text = (el.innerText || "").replace(/\s+$/, "");
    const box = el.getBoundingClientRect();
    el.remove();
    if (!text) return;
    doc.add({
      id: doc.newId(),
      kind: "text",
      color: el.style.color,
      at: { x: box.left + 7.5, y: box.top + 3.5 },
      text,
      size: TEXT_SIZE,
      w: box.width - 15,
      h: box.height - 7,
    });
    paint();
    refresh();
  }

  // Keys (the glass has the focus while drawing).
  window.addEventListener("keydown", (e) => {
    if (!on || editor) return;
    const key = e.key.toLowerCase();
    const command = e.ctrlKey || e.metaKey;
    if (command && (key === "z" || key === "y")) {
      const changed = key === "y" || e.shiftKey ? doc.redo() : doc.undo();
      if (changed) {
        paint();
        refresh();
      }
    } else if (e.key === "Escape") onDone();
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const shortcut: Record<string, InkTool> = {
        p: "pen",
        h: "highlighter",
        a: "arrow",
        r: "rect",
        o: "ellipse",
        t: "text",
        e: "eraser",
      };
      if (shortcut[key]) choose(shortcut[key]!);
      const n = Number(key);
      if (n >= 1 && n <= INK_COLORS.length) {
        color = INK_COLORS[n - 1]!;
        refresh();
      }
    }
  });

  return {
    setMode(next) {
      on = next;
      if (!next) {
        commitText();
        finish();
      }
      document.body.classList.toggle("drawing", next);
    },
    setArea(next) {
      const same =
        next &&
        area &&
        next.x === area.x &&
        next.y === area.y &&
        next.width === area.width &&
        next.height === area.height;
      if (same || (!next && !area)) return;
      area = next;
      placePalette();
      paint();
    },
    clear() {
      editor?.remove();
      editor = null;
      drawing = null;
      if (doc.all().length > 0) doc.clear();
      paint();
      refresh();
    },
  };
}
