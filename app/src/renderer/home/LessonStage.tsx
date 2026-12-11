// A saved lesson shown again, board by board: the same dark board as on the glass (drawn by the
// glass's own renderer, inside this stage), ◀ ▶ and the arrow keys to move, and under it what
// TuJie said on that board.
import { useEffect, useRef, useState } from "react";
import type { UiLanguage } from "@shared/ipc/channels";
import type { LessonRecord } from "@shared/lessonRecord";
import { clearBoard, drawBoard, setDeckNav } from "../highlighter/board";
import { lessonBoardFor } from "../state/glassScene";
import type { LessonState } from "../state/panelState";
import { ui } from "./ui";

/** The record as the panel's lesson state, every board written. */
export function lessonStateOf(record: LessonRecord): LessonState {
  return {
    id: record.id,
    title: record.title,
    goal: record.goal,
    outline: record.boards.map((b) => ({ id: b.id, title: b.title, purpose: b.purpose })),
    boards: record.boards,
    complete: record.boards.map(() => true),
  };
}

/** The board is laid out on a screen of this size (as on the glass), then scaled to the stage. */
export const SCREEN = { width: 1600, height: 900 };

export function LessonStage(props: { record: LessonRecord; language: UiLanguage; onIndex?: (index: number) => void }) {
  const { record } = props;
  const zh = props.language === "zh";
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState<number | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const layer = useRef<HTMLDivElement | null>(null);
  const count = record.boards.length;
  const go = (to: number) => setIndex(Math.min(Math.max(to, 0), count - 1));

  useEffect(() => setIndex(0), [record]);
  const { onIndex } = props;
  useEffect(() => onIndex?.(index), [index, onIndex]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry!.contentRect.width / SCREEN.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = layer.current;
    if (!el || scale === null) return;
    setDeckNav({ go, hover: () => undefined, toggle: () => undefined });
    drawBoard(el, lessonBoardFor(lessonStateOf(record), index), SCREEN, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` only reads `count`
  }, [record, index, scale !== null]);

  useEffect(() => {
    const el = layer.current;
    return () => {
      if (el) clearBoard(el);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === "ArrowRight") setIndex((i) => Math.min(i + 1, count - 1));
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  const board = record.boards[index];
  return (
    <div>
      {record.goal ? (
        <div style={{ color: ui.muted, fontSize: 13.5, margin: "0 0 12px" }}>
          <span style={{ color: ui.faint }}>{zh ? "目标：" : "Goal: "}</span>
          {record.goal}
        </div>
      ) : null}
      {/* The layer's `transform` makes the board's fixed position relative to it, not the window. */}
      <div
        ref={stage}
        style={{
          position: "relative",
          // A screen's shape: the board is laid out as it was on the glass.
          aspectRatio: "16 / 9",
          borderRadius: 18,
          overflow: "hidden",
          background: "#0A0E18",
          border: `1px solid ${ui.line}`,
        }}
      >
        <div
          ref={layer}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: SCREEN.width,
            height: SCREEN.height,
            transformOrigin: "0 0",
            transform: `scale(${scale ?? 0})`,
          }}
        />
      </div>
      {board ? (
        <div style={{ maxWidth: 760, margin: "14px auto 0" }}>
          <div style={{ fontSize: 11.5, color: ui.faint, fontWeight: 600, letterSpacing: 0.4, marginBottom: 6 }}>
            {zh ? "讲解" : "WHAT TUJIE SAID"}
          </div>
          {board.beats.map((beat, i) => (
            <p key={i} style={{ margin: "0 0 10px", fontSize: 14.5, lineHeight: 1.7, color: ui.ink }}>
              {beat.say}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
