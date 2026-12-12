// One screenshot of one display, taken only when the hotkey fires. Kept in memory, never on disk.
import { desktopCapturer, nativeImage, type Display, type NativeImage } from "electron";
import { buildInkMap, type InkMap } from "@shared/inkMap";
import { outlineRect } from "@shared/outline";
import type { OverlayRect } from "@shared/ipc/channels";

export async function captureDisplay(display: Display): Promise<NativeImage> {
  const thumbnailSize = {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize });
  const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!source) throw new Error("No screen available to capture");
  return source.thumbnail;
}

/** Crops the screenshot to the selected rectangle (given in CSS px relative to the display). */
export function cropSelection(screenshot: NativeImage, rect: OverlayRect, display: Display): NativeImage {
  const size = screenshot.getSize();
  const scaleX = size.width / display.size.width;
  const scaleY = size.height / display.size.height;
  return screenshot.crop({
    x: Math.round(rect.x * scaleX),
    y: Math.round(rect.y * scaleY),
    width: Math.max(1, Math.round(rect.width * scaleX)),
    height: Math.max(1, Math.round(rect.height * scaleY)),
  });
}

/** Where the display was blank in the screenshot (for writing notes in empty space). */
export function inkMapOf(screenshot: NativeImage, display: Display, darkIsBlank = false): InkMap {
  const { width, height } = screenshot.getSize();
  return buildInkMap(new Uint8Array(screenshot.toBitmap()), width, height, width / display.size.width, undefined, darkIsBlank);
}

/**
 * The whole display as context for the model: scaled down to at most `maxWidth` px, the selection
 * (CSS px relative to the display) outlined in pink, as a JPEG. Built in memory, sent once.
 */
export function screenContextJpeg(
  screenshot: NativeImage,
  rect: OverlayRect,
  display: Display,
  maxWidth: number,
): Buffer {
  const size = screenshot.getSize();
  const small = size.width > maxWidth ? screenshot.resize({ width: maxWidth, quality: "good" }) : screenshot;
  const { width, height } = small.getSize();
  const bgra = new Uint8Array(small.toBitmap());
  const sx = width / display.size.width;
  const sy = height / display.size.height;
  outlineRect(bgra, width, height, {
    x: rect.x * sx,
    y: rect.y * sy,
    width: rect.width * sx,
    height: rect.height * sy,
  });
  return nativeImage.createFromBitmap(Buffer.from(bgra), { width, height }).toJPEG(80);
}
