// Saves a lesson's boards as pictures: one board as a PNG, or the whole lesson as a PDF (each
// board on its own page, with what was said under it). The boards are drawn by the glass's own
// renderer in a hidden window, then captured.
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserWindow, ipcMain, type NativeImage } from "electron";
import { Channels } from "@shared/ipc/channels";
import type { LessonRecord } from "@shared/lessonRecord";
import { lessonPrintHtml } from "@shared/lessonPrint";
import { createExportWindow } from "./windows";

const DRAW_TIMEOUT_MS = 15_000;
const REPAINT_MS = 120;
/** The page a board is laid out on (as in the Study window). */
const SCREEN = { width: 1600, height: 900 };

function loaded(win: BrowserWindow): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!win.webContents.isLoading()) return resolve();
    win.webContents.once("did-finish-load", () => resolve());
    win.webContents.once("did-fail-load", (_e, _code, reason) => reject(new Error(reason)));
  });
}

function drawn(win: BrowserWindow): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ipcMain.removeListener(Channels.exportReady, done);
      reject(new Error("the board was not drawn in time"));
    }, DRAW_TIMEOUT_MS);
    const done = (event: Electron.IpcMainEvent) => {
      if (event.sender !== win.webContents) return;
      clearTimeout(timer);
      ipcMain.removeListener(Channels.exportReady, done);
      resolve();
    };
    ipcMain.on(Channels.exportReady, done);
  });
}

const viewport = (win: BrowserWindow) =>
  win.webContents.executeJavaScript("[innerWidth, innerHeight]") as Promise<[number, number]>;

/** Board `indices` of the lesson, as pictures. */
export async function boardImages(record: LessonRecord, indices: number[]): Promise<NativeImage[]> {
  const win = createExportWindow();
  try {
    await loaded(win);
    // Windows keeps a window within the screen, so the page may be smaller than a board: it is
    // zoomed out until one fits, then the board is cut from the capture.
    const [width, height] = await viewport(win);
    win.webContents.setZoomFactor(Math.min(1, (width / SCREEN.width) * 0.99, (height / SCREEN.height) * 0.99));
    const images: NativeImage[] = [];
    for (const index of indices) {
      const ready = drawn(win);
      win.webContents.send(Channels.exportShow, { record, index });
      await ready;
      // A hidden window does not repaint on its own: without this the last board comes back.
      win.webContents.invalidate();
      await new Promise((resolve) => setTimeout(resolve, REPAINT_MS));
      const page = await win.webContents.capturePage();
      const scale = page.getSize().width / (await viewport(win))[0];
      images.push(
        page.crop({ x: 0, y: 0, width: Math.round(SCREEN.width * scale), height: Math.round(SCREEN.height * scale) }),
      );
    }
    return images;
  } finally {
    win.destroy();
  }
}

export async function lessonPdf(record: LessonRecord): Promise<Buffer> {
  const images = await boardImages(
    record,
    record.boards.map((_, i) => i),
  );
  const file = join(tmpdir(), `tujie-lesson-${process.pid}-${Date.now()}.html`);
  writeFileSync(
    file,
    lessonPrintHtml(
      record,
      images.map((image) => image.toDataURL()),
    ),
    "utf8",
  );
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await win.loadFile(file);
    return await win.webContents.printToPDF({ landscape: true, printBackground: true, pageSize: "A4" });
  } finally {
    win.destroy();
    rmSync(file, { force: true });
  }
}
