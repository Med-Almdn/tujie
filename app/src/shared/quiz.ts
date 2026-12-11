// Quiz me: what the agent is told of a lesson to make its questions, and the answers the app
// grades itself (a choice, a number). Own words go to the agent. Pure, so tested.
import type { GradeResult, Quiz, QuizQuestion, QuizRequest } from "./contracts";
import type { LessonRecord } from "./lessonRecord";

export const QUIZ_SIZE = 3;
const SAID_MAX = 4000;
const LINE_MAX = 300;
const LINES_MAX = 60;
const BOARDS_MAX = 12;

/** The lesson as the agent makes a quiz from it: each board's title, what was said, what was
 * written. */
export function quizRequestOf(record: LessonRecord, count = QUIZ_SIZE): QuizRequest {
  const boards = record.boards.slice(0, BOARDS_MAX).map((board) => ({
    title: board.title.slice(0, 200),
    said: board.beats
      .map((b) => b.say.trim())
      .join(" ")
      .slice(0, SAID_MAX),
    lines: board.blocks
      .flatMap((block) => [...(block.heading ? [block.heading] : []), ...block.lines])
      .slice(0, LINES_MAX)
      .map((line) => line.slice(0, LINE_MAX)),
  }));
  return {
    title: record.title.slice(0, 200),
    goal: record.goal ? record.goal.slice(0, 500) : null,
    language: record.language,
    boards: boards as QuizRequest["boards"],
    count,
  };
}

/** A number as a learner may type it: "200,000", "2e5", "200000 J", "0,25" (a decimal comma). */
export function readNumber(text: string): number | null {
  let t = text.trim().replace(/[\s_]/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?/.test(t)) t = t.replace(/,/g, "");
  else t = t.replace(",", ".");
  const match = /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?/i.exec(t);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

/** The verdict on a choice or a number; null for own words (the agent grades those). */
export function gradeLocally(question: QuizQuestion, answer: string): GradeResult | null {
  if (question.kind === "short") return null;
  if (question.kind === "choice") {
    const right = answer.trim() === question.answer.trim();
    return { verdict: right ? "right" : "wrong", feedback: question.explain };
  }
  const expected = readNumber(question.answer);
  const given = readNumber(answer);
  if (expected === null || given === null) return { verdict: "wrong", feedback: question.explain };
  // Within 1% (rounding a step on the way), or exactly for 0.
  const close = expected === 0 ? Math.abs(given) < 1e-9 : Math.abs(given - expected) <= Math.abs(expected) * 0.01;
  return { verdict: close ? "right" : "wrong", feedback: question.explain };
}

/** "Right" counts 1, "partly" half. */
export function quizScore(verdicts: GradeResult["verdict"][]): number {
  return verdicts.reduce((sum, v) => sum + (v === "right" ? 1 : v === "partly" ? 0.5 : 0), 0);
}

/** A quiz read back from a saved lesson, or null if it is not one. */
export function parseQuiz(value: unknown): Quiz | null {
  if (!value || typeof value !== "object") return null;
  const questions = (value as { questions?: unknown }).questions;
  if (!Array.isArray(questions) || questions.length === 0) return null;
  const ok = questions.every(
    (q) =>
      q &&
      typeof q === "object" &&
      typeof q.id === "string" &&
      ["choice", "short", "numeric"].includes(q.kind) &&
      typeof q.prompt === "string" &&
      typeof q.answer === "string" &&
      typeof q.explain === "string",
  );
  return ok ? (value as Quiz) : null;
}
