import { describe, expect, it } from "vitest";
import { placeNotes, type GlassSceneDraw } from "@shared/glass";
import { buildInkMap, InkCoverage, type InkMap } from "@shared/inkMap";

/** A white BGRA screen with dark blocks (text) at the given CSS-px rects. */
function screen(width: number, height: number, scale: number, blocks: { x: number; y: number; width: number; height: number }[]) {
  const w = width * scale;
  const h = height * scale;
  const px = new Uint8Array(w * h * 4).fill(255);
  for (const b of blocks)
    for (let y = b.y * scale; y < (b.y + b.height) * scale; y++)
      for (let x = b.x * scale; x < (b.x + b.width) * scale; x++) {
        // Text-like: alternating dark and light columns, so the cell has contrast.
        const v = x % 3 === 0 ? 30 : 230;
        px.set([v, v, v, 255], (y * w + x) * 4);
      }
  return { px, w, h };
}

/** An ink map straight from CSS-px rects (cell 8, no growth). */
function mapOf(width: number, height: number, blocks: { x: number; y: number; width: number; height: number }[]): InkMap {
  const cols = width / 8;
  const rows = height / 8;
  const ink = new Uint8Array(cols * rows);
  for (const b of blocks)
    for (let r = Math.floor(b.y / 8); r < Math.ceil((b.y + b.height) / 8); r++)
      for (let c = Math.floor(b.x / 8); c < Math.ceil((b.x + b.width) / 8); c++) ink[r * cols + c] = 1;
  return { cell: 8, cols, rows, ink };
}

const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("the blank-space map", () => {
  it("marks text as ink (with a cell of air around it) and white space as blank", () => {
    const { px, w, h } = screen(160, 80, 2, [{ x: 40, y: 16, width: 40, height: 16 }]);
    const map = buildInkMap(px, w, h, 2);
    expect([map.cols, map.rows]).toEqual([20, 10]);
    const at = (x: number, y: number) => map.ink[Math.floor(y / 8) * map.cols + Math.floor(x / 8)];
    expect(at(50, 20)).toBe(1);
    expect(at(34, 20)).toBe(1); // the air around it
    expect(at(130, 60)).toBe(0);
  });

  it("treats flat dark areas as ink: a note can't be read on them", () => {
    const px = new Uint8Array(16 * 16 * 4).fill(40);
    expect(buildInkMap(px, 16, 16, 1).ink.every((v) => v === 1)).toBe(true);
  });

  it("measures how much of a rect is ink, counting off-screen as ink", () => {
    const cover = new InkCoverage(mapOf(80, 80, [{ x: 0, y: 0, width: 40, height: 80 }]));
    expect(cover.of({ x: 0, y: 0, width: 80, height: 80 })).toBeCloseTo(0.5);
    expect(cover.of({ x: 48, y: 8, width: 24, height: 24 })).toBe(0);
    expect(cover.of({ x: 64, y: 0, width: 32, height: 16 })).toBeCloseTo(0.5);
  });
});

describe("notes in the blank space", () => {
  // Like the arXiv test: a paragraph, more text right under it, the panel on the right, and a
  // blank strip between the text and the panel.
  const paragraph = { x: 40, y: 260, width: 960, height: 260 };
  const below = { x: 16, y: 540, width: 700, height: 300 };
  const panel = { x: 1200, y: 40, width: 650, height: 860 };
  const lines = [270, 320, 370, 400].map((y, i) => ({ id: `e${i}`, rects: [{ x: 300 + i * 80, y, width: 300, height: 22 }] }));
  const scene: GlassSceneDraw = {
    selection: paragraph,
    underlines: lines,
    marks: [],
    notes: lines.map((l, i) => ({ id: l.id, n: i + 1, text: ["Attention mechanism", "Solely attention-based", "Efficient training", "High BLEU score"][i]!, anchor: l.rects[0]! })),
    avoid: [panel],
    viewport: { width: 1856, height: 900 },
    ink: mapOf(1856, 904, [paragraph, below, { x: 1060, y: 40, width: 140, height: 860 }, { x: 0, y: 0, width: 1856, height: 64 }]),
  };

  it("writes every note on blank screen, never on text, the panel or another note", () => {
    const placed = placeNotes(scene);
    expect(placed).toHaveLength(4);
    const cover = new InkCoverage(scene.ink!);
    for (const p of placed) {
      expect(cover.of(p.rect)).toBeLessThanOrEqual(0.04);
      expect(overlap(p.rect, panel)).toBe(false);
      for (const q of placed) if (q !== p) expect(overlap(p.rect, q.rect)).toBe(false);
    }
  });

  it("keeps each note near its own line, and its arrow ends at that line's underline", () => {
    for (const p of placeNotes(scene)) {
      const line = lines.find((l) => l.id === p.id)!.rects[0]!;
      expect(Math.abs(p.rect.y + p.rect.height / 2 - (line.y + line.height / 2))).toBeLessThan(200);
      // Beside or below its line the arrow ends at the underline; above it, at the line's top.
      const end = p.side === "above" ? line.y - 3 : line.y + line.height + 3;
      expect(Math.abs(p.arrow.to.y - end)).toBeLessThanOrEqual(6);
      expect(p.arrow.to.x).toBeGreaterThanOrEqual(line.x - 4);
      expect(p.arrow.to.x).toBeLessThanOrEqual(line.x + line.width + 4);
    }
  });

  it("shows only short arrows that cross no text, note or other arrow; the numbers link the rest", () => {
    const placed = placeNotes(scene);
    const cover = new InkCoverage(scene.ink!);
    for (const p of placed.filter((p) => p.showArrow)) {
      const length = Math.hypot(p.arrow.to.x - p.arrow.from.x, p.arrow.to.y - p.arrow.from.y);
      expect(length).toBeLessThanOrEqual(150);
      let inked = 0;
      for (let t = 0.15; t < 0.85; t += 0.05) {
        const x = p.arrow.from.x + (p.arrow.to.x - p.arrow.from.x) * t;
        const y = p.arrow.from.y + (p.arrow.to.y - p.arrow.from.y) * t;
        if (cover.of({ x: x - 1, y: y - 1, width: 2, height: 2 }) > 0) inked++;
      }
      expect((inked / 14) * length).toBeLessThanOrEqual(16); // px over text: at most the gap to its line
    }
  });

  it("gives an unnumbered note an arrow, never through another note", () => {
    const unnumbered = { ...scene, notes: scene.notes.map((note) => ({ ...note, n: undefined })) };
    const placed = placeNotes(unnumbered);
    expect(placed.every((p) => p.showArrow)).toBe(true);
    for (const p of placed)
      for (const q of placed) {
        if (q === p) continue;
        for (let t = 0.1; t < 0.95; t += 0.05) {
          const x = p.arrow.from.x + (p.arrow.to.x - p.arrow.from.x) * t;
          const y = p.arrow.from.y + (p.arrow.to.y - p.arrow.from.y) * t;
          expect(x > q.rect.x && x < q.rect.x + q.rect.width && y > q.rect.y && y < q.rect.y + q.rect.height).toBe(false);
        }
      }
  });

  it("still places every note when the screen is full, over the least ink", () => {
    const full = { ...scene, ink: mapOf(1856, 904, [{ x: 0, y: 0, width: 1856, height: 904 }]) };
    const placed = placeNotes(full);
    expect(placed).toHaveLength(4);
    for (const p of placed) for (const q of placed) if (q !== p) expect(overlap(p.rect, q.rect)).toBe(false);
  });
});

describe("inkRects", () => {
  it("turns ink cells into rectangles inside an area, leaving out a skipped box", async () => {
    const { inkRects } = await import("@shared/inkMap");
    // 4 x 3 cells of 8 px: a 2-cell run on rows 0-1 (merged into one rect), one cell on row 2.
    const ink = new Uint8Array([1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1]);
    const map = { cell: 8, cols: 4, rows: 3, ink };
    expect(inkRects(map, { x: 0, y: 0, width: 32, height: 24 })).toEqual([
      { x: 0, y: 0, width: 16, height: 16 },
      { x: 24, y: 16, width: 8, height: 8 },
    ]);
    // The figure's own box is not text to avoid.
    expect(inkRects(map, { x: 0, y: 0, width: 32, height: 24 }, { x: 0, y: 0, width: 16, height: 16 })).toEqual([{ x: 24, y: 16, width: 8, height: 8 }]);
  });

  it("can count a flat dark margin as blank, for notes on dark sheets", async () => {
    const { buildInkMap } = await import("@shared/inkMap");
    const grey = new Uint8Array(16 * 16 * 4).fill(60);
    expect(buildInkMap(grey, 16, 16, 1, 8).ink.every((v) => v === 1)).toBe(true);
    expect(buildInkMap(grey, 16, 16, 1, 8, true).ink.every((v) => v === 0)).toBe(true);
  });
});
