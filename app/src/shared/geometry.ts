// Pure geometry helpers shared by main and renderers. No Electron imports, so they are unit-tested.
import type { Box, OverlayRect } from "./ipc/channels";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The toolbar's place: centred at the bottom of the work area, clear of the taskbar. */
export function placeBar(workArea: Rect, size: { width: number; height: number }, gap = 16): Rect {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height - height - gap),
    width,
    height,
  };
}

/** The toolbar grown (or shrunk) to `height`, its bottom edge kept, never above the work area. */
export function resizeBar(current: Rect, height: number, workArea: Rect): Rect {
  const bottom = current.y + current.height;
  const h = Math.max(60, Math.min(Math.round(height), bottom - workArea.y));
  return { x: current.x, y: bottom - h, width: current.width, height: h };
}

/** Turns a drag from (x1, y1) to (x2, y2), in any direction, into a rectangle. */
export function rectFromDrag(x1: number, y1: number, x2: number, y2: number): OverlayRect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** A selection smaller than this (CSS px) is treated as a click and ignored. */
export const MIN_SELECTION = 8;

export function isUsableSelection(rect: OverlayRect): boolean {
  return rect.width >= MIN_SELECTION && rect.height >= MIN_SELECTION;
}

/** CSS px relative to a display → physical screen pixels box. */
export function toPhysicalBox(rect: OverlayRect, display: Rect, scaleFactor: number): Box {
  const x1 = Math.round((display.x + rect.x) * scaleFactor);
  const y1 = Math.round((display.y + rect.y) * scaleFactor);
  return [x1, y1, x1 + Math.round(rect.width * scaleFactor), y1 + Math.round(rect.height * scaleFactor)];
}

/** Physical screen pixels box → CSS px relative to a display. */
export function toDisplayRect(box: Box, display: Rect, scaleFactor: number): OverlayRect {
  const [x1, y1, x2, y2] = box;
  return {
    x: x1 / scaleFactor - display.x,
    y: y1 / scaleFactor - display.y,
    width: (x2 - x1) / scaleFactor,
    height: (y2 - y1) / scaleFactor,
  };
}
