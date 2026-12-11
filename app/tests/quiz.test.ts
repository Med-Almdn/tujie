import { describe, expect, it } from "vitest";
import type { QuizQuestion } from "@shared/contracts";
import { gradeLocally, parseQuiz, quizRequestOf, quizScore, readNumber } from "@shared/quiz";
import type { LessonRecord } from "@shared/lessonRecord";

const record: LessonRecord = {
  version: 1,
  id: "l1",
  title: "Kinetic energy",
  goal: "Why speed matters",
  language: "en",
  question: null,
  source: null,
  date: "2026-12-12T10:00:00.000Z",
  thread: null,
  boards: [
    {
      id: "b1",
      title: "Put numbers on it",
      purpose: "worked_example",
      blocks: [{ id: "e1", kind: "steps", heading: "Double the speed", lines: ["v = 10 → 50 kJ", "v = 20 → 200 kJ"] }],
      beats: [
        { block_id: "e1", say: " Double it. " },
        { block_id: "e1", say: "Four times the energy." },
      ],
    },
  ],
} as unknown as LessonRecord;

const q = (kind: QuizQuestion["kind"], answer: string): QuizQuestion => ({
  id: "q1",
  kind,
  prompt: "?",
  answer,
  explain: "Because v².",
  choices: kind === "choice" ? ["3", "6", "9"] : [],
});

describe("a quiz", () => {
  it("is made from what each board said and showed", () => {
    const request = quizRequestOf(record);
    expect(request.count).toBe(3);
    expect(request.boards[0]).toEqual({
      title: "Put numbers on it",
      said: "Double it. Four times the energy.",
      lines: ["Double the speed", "v = 10 → 50 kJ", "v = 20 → 200 kJ"],
    });
  });

  it("reads numbers as learners type them", () => {
    expect(readNumber("200,000")).toBe(200000);
    expect(readNumber("200000 J")).toBe(200000);
    expect(readNumber("0,25")).toBe(0.25);
    expect(readNumber("2e5")).toBe(200000);
    expect(readNumber("about nine")).toBeNull();
  });

  it("grades a choice and a number itself, and leaves own words to the agent", () => {
    expect(gradeLocally(q("choice", "9"), "9")?.verdict).toBe("right");
    expect(gradeLocally(q("choice", "9"), "6")).toEqual({ verdict: "wrong", feedback: "Because v²." });
    expect(gradeLocally(q("numeric", "200000"), "199,000")?.verdict).toBe("right"); // within 1%
    expect(gradeLocally(q("numeric", "200000"), "100000")?.verdict).toBe("wrong");
    expect(gradeLocally(q("short", "x"), "y")).toBeNull();
    expect(quizScore(["right", "partly", "wrong"])).toBe(1.5);
  });

  it("is read back from a saved lesson only when whole", () => {
    expect(parseQuiz({ questions: [q("short", "x")] })).not.toBeNull();
    expect(parseQuiz({ questions: [{ id: "q1" }] })).toBeNull();
    expect(parseQuiz({ questions: [] })).toBeNull();
  });
});
