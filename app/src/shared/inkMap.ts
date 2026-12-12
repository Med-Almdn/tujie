// Where the screen is blank: a coarse map of the display, taken from the screenshot made when the
// user selected, so notes can be written in empty margins instead of over the page's text.
// A cell is "ink" if it holds anything (text, lines, pictures, dark backgrounds); blank cells are
// light and flat. Pure: unit-tested without Electron.

/** In CSS px of the display, like everything the glass draws. */
export interface InkMap {
  /** Size of one cell (CSS px). */
  cell: number;
  cols: number;
  rows: number;
  /** One byte per cell, row by row: 1 = ink (or unknown), 0 = blank. */
  ink: Uint8Array;
}

export const INK_CELL = 8;
const RANGE = 28; // luminance spread (0-255) above which a cell holds something
const LIGHT = 170; // flat cells darker than this are backgrounds a note can't be read on

/**
 * Builds the map from a BGRA bitmap of the whole display (`width` × `height` physical pixels,
 * `scale` physical pixels per CSS px). Ink is grown by one cell, so notes keep a little air.
 */
export function buildInkMap(
  bgra: Uint8Array,
  width: number,
  height: number,
  scale: number,
  cell = INK_CELL,
  /** A flat dark area (a viewer's grey margin) counts as blank: for notes on dark sheets. */
  darkIsBlank = false,
): InkMap {
  const cols = Math.ceil(width / scale / cell);
  const rows = Math.ceil(height / scale / cell);
  const raw = new Uint8Array(cols * rows);
  const span = cell * scale;
  const step = Math.max(1, Math.floor(scale)); // about one sample per CSS px
  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor(row * span);
    const y1 = Math.min(height, Math.floor((row + 1) * span));
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * span);
      const x1 = Math.min(width, Math.floor((col + 1) * span));
      let min = 255;
      let max = 0;
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y += step) {
        let i = (y * width + x0) * 4;
        for (let x = x0; x < x1; x += step, i += step * 4) {
          const lum = (bgra[i + 2]! * 77 + bgra[i + 1]! * 150 + bgra[i]! * 29) >> 8;
          if (lum < min) min = lum;
          if (lum > max) max = lum;
          sum += lum;
          n++;
        }
      }
      raw[row * cols + col] = n === 0 || max - min > RANGE || (!darkIsBlank && sum / n < LIGHT) ? 1 : 0;
    }
  }
  const ink = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      let hit = 0;
      for (let dy = -1; dy <= 1 && !hit; dy++)
        for (let dx = -1; dx <= 1 && !hit; dx++) {
          const r = row + dy;
          const c = col + dx;
          if (r >= 0 && r < rows && c >= 0 && c < cols) hit = raw[r * cols + c]!;
        }
      ink[row * cols + col] = hit;
    }
  return { cell, cols, rows, ink };
}

/** Answers "how much of this rect is ink?" in constant time (a summed-area table). */
export class InkCoverage {
  private readonly sums: Int32Array;

  constructor(private readonly map: InkMap) {
    const { cols, rows, ink } = map;
    this.sums = new Int32Array((cols + 1) * (rows + 1));
    for (let r = 0; r < rows; r++) {
      let line = 0;
      for (let c = 0; c < cols; c++) {
        line += ink[r * cols + c]!;
        this.sums[(r + 1) * (cols + 1) + c + 1] = this.sums[r * (cols + 1) + c + 1]! + line;
      }
    }
  }

  /** Fraction (0-1) of the cells under `rect` that are ink; cells off the map count as ink. */
  of(rect: { x: number; y: number; width: number; height: number }): number {
    const { cell, cols, rows } = this.map;
    const c0 = Math.floor(rect.x / cell);
    const r0 = Math.floor(rect.y / cell);
    const c1 = Math.ceil((rect.x + rect.width) / cell);
    const r1 = Math.ceil((rect.y + rect.height) / cell);
    const total = Math.max(1, (c1 - c0) * (r1 - r0));
    const cc0 = Math.max(0, c0);
    const rr0 = Math.max(0, r0);
    const cc1 = Math.min(cols, c1);
    const rr1 = Math.min(rows, r1);
    const inside = Math.max(0, cc1 - cc0) * Math.max(0, rr1 - rr0);
    if (inside === 0) return 1;
    const w = cols + 1;
    const s = this.sums;
    const ink = s[rr1 * w + cc1]! - s[rr0 * w + cc1]! - s[rr1 * w + cc0]! + s[rr0 * w + cc0]!;
    return (ink + (total - inside)) / total;
  }
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The ink of `map` inside `within` and outside `skip`, as rectangles (CSS px): runs of ink cells
 * along each row, merged down while the run below is the same. For a planner that keeps notes
 * off the page's text.
 */
export function inkRects(map: InkMap, within: Area, skip?: Area): Area[] {
  const { cell, cols, rows, ink } = map;
  const c0 = Math.max(0, Math.floor(within.x / cell));
  const r0 = Math.max(0, Math.floor(within.y / cell));
  const c1 = Math.min(cols, Math.ceil((within.x + within.width) / cell));
  const r1 = Math.min(rows, Math.ceil((within.y + within.height) / cell));
  const skipped = (r: number, c: number) =>
    !!skip && c * cell >= skip.x && (c + 1) * cell <= skip.x + skip.width && r * cell >= skip.y && (r + 1) * cell <= skip.y + skip.height;
  const open = new Map<string, Area>();
  const out: Area[] = [];
  for (let r = r0; r < r1; r++) {
    const seen = new Set<string>();
    let c = c0;
    while (c < c1) {
      if (!ink[r * cols + c] || skipped(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < c1 && ink[r * cols + c] && !skipped(r, c)) c++;
      const key = `${start}:${c}`;
      seen.add(key);
      const above = open.get(key);
      if (above) above.height += cell;
      else open.set(key, { x: start * cell, y: r * cell, width: (c - start) * cell, height: cell });
    }
    for (const [key, rect] of open)
      if (!seen.has(key)) {
        out.push(rect);
        open.delete(key);
      }
  }
  out.push(...open.values());
  return out;
}
