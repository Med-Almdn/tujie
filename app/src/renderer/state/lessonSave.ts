// When a lesson is saved to History, and what is saved: once every board is written, and again
// when an answer to a question was added (same lesson id: its files are written over).
import type { LessonBoard } from "@shared/contracts";
import type { LessonRecord } from "@shared/lessonRecord";
import type { PanelState } from "./panelState";

/** A key that changes when the lesson has more finished boards; null while it is not finished. */
export function lessonSaveKey(state: Pick<PanelState, "status" | "lesson" | "requestId">): string | null {
  const lesson = state.lesson;
  if (state.status !== "done" || !lesson || state.requestId?.startsWith("demo-")) return null;
  if (lesson.boards.length === 0 || !lesson.complete.every(Boolean)) return null;
  return `${lesson.id}:${lesson.boards.length}`;
}

export function lessonRecord(
  state: Pick<PanelState, "lesson" | "language" | "source">,
  first: { date: Date; question: string | null; thread?: string | null },
  /** Only the boards that were written to their end (a lesson stopped half-way). */
  onlyComplete = false,
): LessonRecord | null {
  const lesson = state.lesson;
  if (!lesson) return null;
  const boards = lesson.boards.filter(
    (b, i): b is LessonBoard => b !== null && b.blocks.length > 0 && (!onlyComplete || lesson.complete[i] === true),
  );
  if (boards.length === 0) return null;
  return {
    version: 1,
    id: lesson.id,
    title: lesson.title,
    goal: lesson.goal,
    language: state.language ?? "en",
    question: first.question,
    source: state.source?.text.trim() || null,
    date: first.date.toISOString(),
    boards,
    thread: first.thread ?? null,
  };
}
