// A saved lesson shown again, board by board: the same dark board as on the glass (drawn by the
// glass's own renderer, inside this stage), ◀ ▶ and the arrow keys to move, and under it what
// TuJie said on that board. A lesson saved with its voice plays it (the board's ▶, or space),
// writing each block as the voice reaches it, and goes on to the next board.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UiLanguage } from "@shared/ipc/channels";
import type { LessonRecord } from "@shared/lessonRecord";
import { blocksAt } from "@shared/lessonVoice";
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

export function LessonStage(props: {
  record: LessonRecord;
  /** The lesson's file in History, to read its voice from. */
  file?: string;
  language: UiLanguage;
  onIndex?: (index: number) => void;
}) {
  const { record } = props;
  const zh = props.language === "zh";
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState<number | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const layer = useRef<HTMLDivElement | null>(null);
  const count = record.boards.length;
  const go = (to: number) => setIndex(Math.min(Math.max(to, 0), count - 1));

  useEffect(() => setIndex(0), [record]);

  // The voice: one clip a board, read when first played. `ms` is how far it is into the board's
  // clip (null: not started, so the whole board is shown).
  const board = record.boards[index];
  const voice = board ? record.voice?.find((v) => v.boardId === board.id) : undefined;
  const [playing, setPlaying] = useState(false);
  const [ms, setMs] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const loaded = useRef<{ boardId: string; url: string } | null>(null);
  const playOn = useRef(false); // play the next board's voice when it opens

  const stopVoice = useCallback(() => {
    audio.current?.pause();
    if (loaded.current) URL.revokeObjectURL(loaded.current.url);
    loaded.current = null;
    setPlaying(false);
    setMs(null);
  }, []);

  const toggle = useCallback(async () => {
    if (!voice || !props.file) return;
    const el = (audio.current ??= new Audio());
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    if (loaded.current?.boardId !== voice.boardId) {
      const bytes = await window.tujieHome?.readLessonVoice(props.file, voice.boardId);
      if (!bytes) return;
      if (loaded.current) URL.revokeObjectURL(loaded.current.url);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: voice.file.endsWith(".mp3") ? "audio/mpeg" : "audio/wav" }),
      );
      loaded.current = { boardId: voice.boardId, url };
      el.src = url;
    }
    setMs(el.currentTime * 1000);
    setPlaying(true);
    await el.play().catch(() => setPlaying(false));
  }, [voice, props.file, playing]);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  // A new board stops the last one's voice; it plays on if the voice was playing to its end.
  useEffect(() => {
    stopVoice();
    if (playOn.current) {
      playOn.current = false;
      void toggleRef.current();
    }
  }, [index, record, stopVoice]);
  useEffect(() => stopVoice, [stopVoice]);

  useEffect(() => {
    const el = audio.current;
    if (!playing || !el) return;
    let frame = 0;
    const tick = () => {
      setMs(el.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const ended = () => {
      setPlaying(false);
      setMs(null);
      if (index < count - 1) {
        playOn.current = true;
        setIndex(index + 1);
      }
    };
    el.addEventListener("ended", ended);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("ended", ended);
    };
  }, [playing, index, count]);

  // What is written: every block, or those the voice has reached. Redrawn only when that changes.
  const blockIds = useMemo(() => board?.blocks.map((b) => b.id) ?? [], [board]);
  const at = voice && ms !== null ? blocksAt(voice.sections, blockIds, ms) : null;
  const writtenKey = at ? `${[...at.shown].join(",")}|${at.active}` : "all";
  const scene = useMemo(() => {
    const full = lessonBoardFor(lessonStateOf(record), index);
    const blocks = at
      ? full.blocks.map((b) => ({ ...b, shown: at.shown.has(b.id), active: b.id === at.active }))
      : full.blocks;
    return { ...full, blocks, deck: full.deck && { ...full.deck, paused: voice && props.file ? !playing : undefined } };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` is keyed by `writtenKey`
  }, [record, index, writtenKey, playing, voice, props.file]);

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
    setDeckNav({ go, hover: () => undefined, toggle: () => void toggleRef.current() });
    drawBoard(el, scene, SCREEN, [], false, at === null); // not played: whole and still
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` only reads `count`
  }, [scene, scale !== null]);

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
      if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        void toggleRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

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
