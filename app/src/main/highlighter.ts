import { screen, type BrowserWindow, type Display } from "electron";
import { toDisplayRect } from "@shared/geometry";
import { Channels, type Box, type HighlightDraw } from "@shared/ipc/channels";
import { createHighlighterWindow } from "./windows";

/** Draws boxes over the real screen (click-through), on the display where the selection was. */
export class Highlighter {
  private win: BrowserWindow | null = null;
  private displayId: number | null = null;

  show(boxes: Box[]): void {
    if (boxes.length === 0) return this.clear();
    const [x1, y1] = boxes[0]!;
    const display = screen.getDisplayNearestPoint(screen.screenToDipPoint({ x: x1, y: y1 }));
    const win = this.windowFor(display);
    const draw: HighlightDraw = {
      rects: boxes.map((box) => toDisplayRect(box, display.bounds, display.scaleFactor)),
    };
    const send = () => {
      win.webContents.send(Channels.highlightDraw, draw);
      win.showInactive();
    };
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
    else send();
  }

  clear(): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send(Channels.highlightDraw, { rects: [] } satisfies HighlightDraw);
    this.win.hide();
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }

  private windowFor(display: Display): BrowserWindow {
    if (!this.win || this.win.isDestroyed() || this.displayId !== display.id) {
      this.destroy();
      this.win = createHighlighterWindow(display);
      this.displayId = display.id;
    }
    return this.win;
  }
}
