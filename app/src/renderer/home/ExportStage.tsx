// The hidden window that draws boards for export (PNG, PDF): one board at a time, at full size,
// already written (no animations), then tells main it can capture the page.
import { useEffect, useRef } from "react";
import { clearBoard, drawBoard } from "../highlighter/board";
import { lessonBoardFor } from "../state/glassScene";
import { lessonStateOf, SCREEN } from "./LessonStage";

const still = document.createElement("style");
still.textContent = `
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .deck-nav, .deck-btn { display: none !important; }
  html, body { margin: 0; overflow: hidden; background: #0B0F1A; }
`;
document.head.append(still);

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function ExportStage() {
  const layer = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const bridge = window.tujieExport;
    if (!bridge) return;
    return bridge.onShow(({ record, index }) => {
      const el = layer.current;
      if (!el) return;
      clearBoard(el);
      drawBoard(el, lessonBoardFor(lessonStateOf(record), index), SCREEN, []);
      void document.fonts.ready
        .then(frame)
        .then(frame)
        .then(() => bridge.ready());
    });
  }, []);
  return <div ref={layer} style={{ width: SCREEN.width, height: SCREEN.height }} />;
}
