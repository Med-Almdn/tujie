// Draws the selection's outline into a screenshot's pixels, so a model shown the whole screen
// can tell which part the user selected.

/** TuJie's pen pink, as the BGRA bytes of a Windows bitmap. */
export const OUTLINE_BGRA = [0x6c, 0x33, 0xd6, 0xff] as const;

/**
 * Draws a rectangle `thickness` px wide just outside `rect` (pixels of the bitmap), clipped to
 * the bitmap, so the selected text itself stays unpainted. Changes `bgra` in place.
 */
export function outlineRect(
  bgra: Uint8Array,
  width: number,
  height: number,
  rect: { x: number; y: number; width: number; height: number },
  thickness = 3,
  gap = 2,
  color: readonly number[] = OUTLINE_BGRA,
): void {
  const x1 = Math.round(rect.x) - gap - thickness;
  const y1 = Math.round(rect.y) - gap - thickness;
  const x2 = Math.round(rect.x + rect.width) + gap + thickness; // exclusive
  const y2 = Math.round(rect.y + rect.height) + gap + thickness;
  const paint = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    bgra[i] = color[0]!;
    bgra[i + 1] = color[1]!;
    bgra[i + 2] = color[2]!;
    bgra[i + 3] = color[3]!;
  };
  for (let y = y1; y < y2; y++) {
    const band = y < y1 + thickness || y >= y2 - thickness;
    if (band) for (let x = x1; x < x2; x++) paint(x, y);
    else
      for (let t = 0; t < thickness; t++) {
        paint(x1 + t, y);
        paint(x2 - 1 - t, y);
      }
  }
}
