import { screen, type BrowserWindow, type Display, type Rectangle, type WebContents } from "electron";
import { keepTogether } from "@shared/board";
import { holdEscape } from "./escapeKey";
import type { GlassScene, GlassSceneDraw } from "@shared/glass";
import type { InkMap } from "@shared/inkMap";
import { Channels, type Box, type HighlightDraw, type OverlayRect } from "@shared/ipc/channels";
import { physicalToDisplayRect } from "./screenCoords";
import { createHighlighterWindow } from "./windows";

export interface GlassOptions {
  /** Screen areas (DIP) the notes must not cover: the panel, when it is shown. */
  avoid: () => Rectangle[];
  /** Called when the user wipes the glass with Esc. */
  onEscape: () => void;
  /** Called when drawing on the board starts or stops. */
  onDrawing?: (on: boolean) => void;
}

/** The glass: a click-through window over the real screen, on the display of the selection.
 * It shows the hover boxes (where an element came from) and the glass scene (notes, underlines,
 * word marks). While the scene is shown, Esc wipes it. */
export class Highlighter {
  private win: BrowserWindow | null = null;
  private displayId: number | null = null;
  private hover: Box[] = [];
  private scene: GlassScene | null = null;
  private escapeHeld = false;
  private ink: { displayId: number; map: InkMap } | null = null;
  /** The same moment for the board, whose notes sit on dark sheets (flat dark areas are blank). */
  private boardInk: { displayId: number; map: InkMap } | null = null;
  private drawing = false;
  private buttonHover = false;
  private doneLabel = "Done";
  private drawDisplay: Display | null = null;
  private compact = false;

  constructor(private readonly options: GlassOptions = { avoid: () => [], onEscape: () => undefined }) {}

  show(boxes: Box[]): void {
    this.hover = boxes;
    this.render();
  }

  clearHover(): void {
    this.hover = [];
    this.render();
  }

  /** Where the display was blank when the user selected (the screenshot of that moment). */
  setInk(displayId: number, map: InkMap | null, boardMap?: InkMap): void {
    this.ink = map ? { displayId, map } : null;
    this.boardInk = map ? { displayId, map: boardMap ?? map } : null;
  }

  /** The blank-space map of `displayId`, if the last selection was made on it. */
  inkOf(displayId: number): InkMap | undefined {
    return this.boardInk?.displayId === displayId ? this.boardInk.map : undefined;
  }

  showScene(scene: GlassScene): void {
    this.scene = scene;
    this.render();
  }

  clearScene(): void {
    this.scene = null;
    this.buttonHover = false;
    this.render();
  }

  /** Wipes everything (a new selection, the panel hidden), the user's drawing too. */
  clear(): void {
    this.hover = [];
    this.scene = null;
    this.drawing = false;
    this.buttonHover = false;
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(Channels.inkClear);
    this.render();
    this.options.onDrawing?.(false);
  }

  /** Drawing on the board: the glass takes the mouse and the keyboard until Done or Esc. */
  setDrawing(on: boolean, doneLabel = this.doneLabel): void {
    this.doneLabel = doneLabel;
    if (on === this.drawing) return;
    this.drawing = on;
    if (on) {
      const anchor = this.scene?.selection ?? this.hover[0];
      this.drawDisplay = anchor
        ? physicalToDisplayRect(anchor).display
        : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    }
    this.render();
    this.options.onDrawing?.(on);
  }

  get isDrawing(): boolean {
    return this.drawing;
  }

  /** Whether an IPC message came from the glass. */
  owns(sender: WebContents): boolean {
    return this.win !== null && !this.win.isDestroyed() && sender === this.win.webContents;
  }

  destroy(): void {
    this.setEscape(false);
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }

  private render(): void {
    this.setEscape(this.scene !== null || this.drawing);
    const anchor = this.scene?.selection ?? this.hover[0];
    if (!anchor && !this.drawing) {
      if (this.win && !this.win.isDestroyed()) {
        this.win.webContents.send(Channels.highlightDraw, { rects: [], scene: null } satisfies HighlightDraw);
        this.mode(this.win);
        this.win.hide();
      }
      return;
    }
    // Everything is drawn on the display of the selection (or of the first hover box).
    const display = anchor ? physicalToDisplayRect(anchor).display : this.drawDisplay!;
    const win = this.windowFor(display);
    const local = (box: Box): OverlayRect | null => {
      const placed = physicalToDisplayRect(box);
      return placed.display.id === display.id ? placed.rect : null;
    };
    const rects = this.hover.map(local).filter((r): r is OverlayRect => r !== null);
    const draw: HighlightDraw = { rects, scene: this.scene ? this.sceneDraw(this.scene, display, local) : null };
    const send = () => {
      win.webContents.send(Channels.highlightDraw, draw);
      this.mode(win);
      if (this.drawing) {
        win.show();
        win.focus();
      } else win.showInactive();
    };
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
    else send();
  }

  private sceneDraw(scene: GlassScene, display: Display, local: (box: Box) => OverlayRect | null): GlassSceneDraw {
    const many = (boxes: Box[]) => boxes.map(local).filter((r): r is OverlayRect => r !== null);
    const selection = local(scene.selection)!;
    return {
      selection,
      underlines: scene.underlines.map((u) => ({
        id: u.id,
        rects: many(u.boxes),
        n: u.n,
        words: u.words,
        active: u.active,
      })),
      marks: scene.marks.flatMap((m) => {
        const rect = local(m.box);
        return rect ? [{ rect, current: m.current }] : [];
      }),
      notes: scene.notes.map((n) => ({
        id: n.id,
        text: n.text,
        anchor: local(n.anchor) ?? selection,
        active: n.active,
        n: n.n,
      })),
      avoid: this.options
        .avoid()
        .map((r) => ({ x: r.x - display.bounds.x, y: r.y - display.bounds.y, width: r.width, height: r.height })),
      viewport: { width: display.bounds.width, height: display.bounds.height },
      ink: this.ink?.displayId === display.id ? this.ink.map : undefined,
      board: scene.board,
      compact: this.compact,
    };
  }

  /** The board smaller, or full size again. */
  toggleCompact(): void {
    this.compact = !this.compact;
    this.render();
  }

  /** Where the panel may go (screen DIP) so that the board against it stays whole on the screen:
   * the panel and the board are one piece. `bounds` itself when there is no board. */
  keepPanel(bounds: Rectangle): Rectangle {
    if (!this.scene?.board) return bounds;
    const { display } = physicalToDisplayRect(this.scene.selection);
    const area = display.bounds;
    const local = { x: bounds.x - area.x, y: bounds.y - area.y, width: bounds.width, height: bounds.height };
    const kept = keepTogether({ width: area.width, height: area.height }, local, this.compact);
    return { ...bounds, x: kept.x + area.x, y: kept.y + area.y };
  }

  /** Draws again where things are now (the panel moved, and the board goes with it). */
  refresh(): void {
    if (this.scene) this.render();
  }

  /** The mouse is over a button on the board (or left it): take clicks there only. */
  setButtonHover(on: boolean): void {
    this.buttonHover = on;
    if (this.win && !this.win.isDestroyed() && !this.drawing) this.clicks(this.win);
  }

  /** Click-through (mouse moves still reach the page, so it can tell when the mouse is on a
   * board button), taking clicks over a button, or (drawing) taking the mouse and keys. */
  private mode(win: BrowserWindow): void {
    this.clicks(win);
    win.setFocusable(this.drawing);
    win.webContents.send(Channels.inkMode, { on: this.drawing, doneLabel: this.doneLabel });
  }

  private clicks(win: BrowserWindow): void {
    if (this.drawing || this.buttonHover) win.setIgnoreMouseEvents(false);
    else win.setIgnoreMouseEvents(true, { forward: true });
  }

  /** Esc is taken only while there is something on the glass, then given back. */
  private setEscape(wanted: boolean): void {
    if (wanted === this.escapeHeld) return;
    // Esc is shared with the selection's board (main/escapeKey.ts): the last one to ask has it.
    this.escapeHeld = wanted;
    holdEscape(
      "glass",
      wanted
        ? () => {
            // While drawing, Esc only ends drawing; the next Esc wipes the glass.
            if (this.drawing) return this.setDrawing(false);
            this.clear();
            this.options.onEscape();
          }
        : null,
    );
  }

  private windowFor(display: Display): BrowserWindow {
    if (!this.win || this.win.isDestroyed() || this.displayId !== display.id) {
      if (this.win && !this.win.isDestroyed()) this.win.destroy();
      this.win = createHighlighterWindow(display);
      this.displayId = display.id;
    }
    return this.win;
  }
}
