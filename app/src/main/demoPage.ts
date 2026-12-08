// The page a recorded demo was made on, shown in a plain window so the glass can draw over it
// exactly as it did over the real document. The image keeps its physical size (one image pixel
// per screen pixel), so the recording's word boxes still land on its words.
import { BrowserWindow, nativeImage, screen, type Display, type Rectangle } from "electron";
import { buildInkMap, INK_CELL, type InkMap } from "@shared/inkMap";
import type { DemoPage } from "./demo";

const PAD = 36; // white margin around the page, like paper (DIP)
const CAPTION = 30;
const NOTES = 360; // blank right margin, like a printed page: the notes are written there

let window: BrowserWindow | null = null;

export function closeDemoPage(): void {
  if (window && !window.isDestroyed()) window.close();
  window = null;
}

/**
 * Opens the page near the top left of the display under the cursor. Returns the window's bounds
 * (DIP, for placing the panel) and where the image's top-left pixel is on screen (physical, for
 * moving the recording's boxes).
 */
export function showDemoPage(
  page: DemoPage,
  caption: string,
): { bounds: Rectangle; origin: { x: number; y: number }; display: Display; ink: InkMap } {
  closeDemoPage();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const scale = display.scaleFactor;
  const width = page.width / scale;
  const height = page.height / scale;
  const bounds: Rectangle = {
    x: display.workArea.x + 48,
    y: display.workArea.y + 96,
    width: Math.ceil(width + PAD * 2 + NOTES),
    height: Math.ceil(height + PAD * 2 + CAPTION + 120),
  };
  const html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>TuJie demo page</title></head>
<body style="margin:0;background:#fff;overflow:hidden;font:13px Segoe UI,sans-serif;color:#888">
<img src="data:image/png;base64,${page.png.toString("base64")}" style="position:absolute;left:${PAD}px;top:${PAD}px;width:${width}px;height:${height}px">
<div style="position:absolute;left:${PAD}px;bottom:10px">${caption}</div>
</body></html>`;
  window = new BrowserWindow({
    ...bounds,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: "#ffffff",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  window.setMenu(null);
  void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  window.once("ready-to-show", () => window?.showInactive());
  const origin = screen.dipToScreenPoint({ x: bounds.x + PAD, y: bounds.y + PAD });
  return { bounds, origin, display, ink: pageInk(page, display, bounds) };
}

/** The demo's blank space: the page window, minus the page's own ink; the rest of the screen is unknown. */
function pageInk(page: DemoPage, display: Display, bounds: Rectangle): InkMap {
  const cell = INK_CELL;
  const cols = Math.ceil(display.bounds.width / cell);
  const rows = Math.ceil(display.bounds.height / cell);
  const ink = new Uint8Array(cols * rows).fill(1);
  const left = bounds.x - display.bounds.x;
  const top = bounds.y - display.bounds.y;
  for (let r = Math.ceil(top / cell) + 1; r < Math.floor((top + bounds.height) / cell) - 1; r++)
    for (let c = Math.ceil(left / cell) + 1; c < Math.floor((left + bounds.width) / cell) - 1; c++)
      if (r >= 0 && r < rows && c >= 0 && c < cols) ink[r * cols + c] = 0;
  const image = nativeImage.createFromBuffer(page.png);
  const own = buildInkMap(new Uint8Array(image.toBitmap()), page.width, page.height, display.scaleFactor, cell);
  const dc = Math.round((left + PAD) / cell);
  const dr = Math.round((top + PAD) / cell);
  for (let r = 0; r < own.rows; r++)
    for (let c = 0; c < own.cols; c++) {
      const rr = r + dr;
      const cc = c + dc;
      if (own.ink[r * own.cols + c] && rr >= 0 && rr < rows && cc >= 0 && cc < cols) ink[rr * cols + cc] = 1;
    }
  return { cell, cols, rows, ink };
}
