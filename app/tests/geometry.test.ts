import { describe, expect, it } from "vitest";
import { isUsableSelection, placeBar, rectFromDrag, resizeBar, toDisplayRect, toPhysicalBox } from "@shared/geometry";

const display = { x: 1920, y: 0, width: 1280, height: 720 };

describe("geometry", () => {
  it("normalises a drag in any direction", () => {
    expect(rectFromDrag(100, 80, 20, 10)).toEqual({ x: 20, y: 10, width: 80, height: 70 });
  });

  it("ignores clicks", () => {
    expect(isUsableSelection(rectFromDrag(5, 5, 7, 9))).toBe(false);
    expect(isUsableSelection(rectFromDrag(5, 5, 50, 50))).toBe(true);
  });

  it("round-trips CSS px and physical pixels on a scaled second display", () => {
    const rect = { x: 100, y: 50, width: 200, height: 40 };
    const box = toPhysicalBox(rect, display, 1.5);
    expect(box).toEqual([3030, 75, 3330, 135]);
    expect(toDisplayRect(box, display, 1.5)).toEqual(rect);
  });

  it("docks the toolbar at the bottom centre of the work area", () => {
    const work = { x: 1920, y: 0, width: 1280, height: 680 };
    expect(placeBar(work, { width: 720, height: 92 })).toEqual({ x: 2200, y: 572, width: 720, height: 92 });
    // Never wider than the screen.
    expect(placeBar({ x: 0, y: 0, width: 600, height: 400 }, { width: 720, height: 92 }).width).toBe(600);
  });

  it("grows the toolbar upward for the details sheet and back, keeping its bottom edge", () => {
    const work = { x: 0, y: 0, width: 1280, height: 680 };
    const bar = placeBar(work, { width: 720, height: 92 });
    const open = resizeBar(bar, 600, work);
    expect(open).toEqual({ x: bar.x, y: bar.y + bar.height - 600, width: 720, height: 600 });
    expect(resizeBar(open, 92, work)).toEqual(bar);
    // Not above the work area, not smaller than the bar.
    expect(resizeBar(bar, 5000, work).y).toBe(0);
    expect(resizeBar(bar, 10, work).height).toBe(60);
  });
});
