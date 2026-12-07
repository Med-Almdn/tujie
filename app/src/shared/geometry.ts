// Pure geometry helpers shared by main and renderers. No Electron imports, so they are unit-tested.
import type { Box, OverlayRect } from "./ipc/channels";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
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

/**
 * Where to put the panel: to the right of the selection if it fits, else to the left,
 * else below; always fully inside the work area.
 */
export function placePanel(selection: Rect, panel: { width: number; height: number }, workArea: Rect, gap = 12): Rect {
  const right = selection.x + selection.width + gap;
  const left = selection.x - gap - panel.width;
  let x: number;
  let y = selection.y;
  if (right + panel.width <= workArea.x + workArea.width) x = right;
  else if (left >= workArea.x) x = left;
  else {
    x = selection.x;
    y = selection.y + selection.height + gap;
  }
  x = clamp(x, workArea.x, workArea.x + workArea.width - panel.width);
  y = clamp(y, workArea.y, workArea.y + workArea.height - panel.height);
  return { x: Math.round(x), y: Math.round(y), width: panel.width, height: panel.height };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}
