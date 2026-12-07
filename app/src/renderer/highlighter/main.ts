// Draws the "this is where it came from" boxes over the real screen. The window ignores the mouse.
import type { HighlightDraw } from "@shared/ipc/channels";
import { color } from "@renderer/theme/tokens";

const PAD = 3;

window.tujieHighlighter.onDraw(({ rects }: HighlightDraw) => {
  document.body.replaceChildren(
    ...rects.map((rect) => {
      const box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed",
        left: `${rect.x - PAD}px`,
        top: `${rect.y - PAD}px`,
        width: `${rect.width + PAD * 2}px`,
        height: `${rect.height + PAD * 2}px`,
        border: `3px solid ${color.highlight}`,
        background: color.highlightFill,
        borderRadius: "4px",
        boxSizing: "border-box",
        boxShadow: "0 0 0 2px rgba(0,0,0,0.15)",
      });
      return box;
    }),
  );
});
