import { describe, expect, it } from "vitest";
import { OUTLINE_BGRA, outlineRect } from "@shared/outline";

const pink = (bgra: Uint8Array, w: number, x: number, y: number) =>
  Array.from(bgra.slice((y * w + x) * 4, (y * w + x) * 4 + 4)).join() === OUTLINE_BGRA.join();

describe("outlineRect", () => {
  it("draws just outside the selection and leaves its inside alone", () => {
    const w = 40;
    const h = 30;
    const bgra = new Uint8Array(w * h * 4);
    outlineRect(bgra, w, h, { x: 10, y: 10, width: 20, height: 10 }, 2, 1);
    expect(pink(bgra, w, 7, 7)).toBe(true); // outer corner
    expect(pink(bgra, w, 8, 15)).toBe(true); // left side
    expect(pink(bgra, w, 31, 15)).toBe(true); // right side
    expect(pink(bgra, w, 9, 15)).toBe(false); // the gap
    expect(pink(bgra, w, 10, 10)).toBe(false); // the selection itself
    expect(pink(bgra, w, 20, 15)).toBe(false);
    expect(pink(bgra, w, 6, 15)).toBe(false); // beyond the line
  });

  it("clips at the bitmap's edges", () => {
    const bgra = new Uint8Array(10 * 10 * 4);
    expect(() => outlineRect(bgra, 10, 10, { x: 0, y: 0, width: 10, height: 10 })).not.toThrow();
    expect(bgra.length).toBe(400);
  });
});
