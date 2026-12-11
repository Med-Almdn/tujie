import { describe, expect, it } from "vitest";
import type { LessonBoard } from "@shared/contracts";
import { lessonMarkdown, parseLessonRecord, type LessonRecord } from "@shared/lessonRecord";
import { lessonRecord, lessonSaveKey } from "@renderer/state/lessonSave";
import { initialPanelState, type PanelState } from "@renderer/state/panelState";

const board = (id: string, purpose: LessonBoard["purpose"] = "intuition"): LessonBoard =>
  ({
    id,
    title: `Board ${id}`,
    purpose,
    blocks: [
      {
        id: `e${id}1`,
        kind: "steps",
        heading: "Work it out",
        lines: ["W = F d", "F = m a"],
        marks: [{ text: "F d", color: "yellow" }],
      },
      {
        id: `e${id}2`,
        kind: "note",
        lines: ["A cache is close by"],
        sketch: { kind: "analogy", idea: "CPU cache", like: "a desk", pairs: [{ idea: "RAM", like: "the library" }] },
      },
    ],
    beats: [
      { block_id: `e${id}1`, say: "First, work." },
      { block_id: `e${id}2`, say: "Think of a desk." },
    ],
  }) as LessonBoard;

const record: LessonRecord = {
  version: 1,
  id: "L1",
  title: "Kinetic energy",
  goal: "See why v squared",
  language: "en",
  question: "Why squared?",
  source: null,
  date: "2026-12-11T10:00:00.000Z",
  boards: [board("1"), board("101", "answer")],
};

describe("a saved lesson", () => {
  it("reads as Markdown: each board, its blocks, its sketch and what was said", () => {
    const md = lessonMarkdown(record);
    expect(md).toContain('title: "Kinetic energy"');
    expect(md).toContain("type: lesson");
    expect(md).toContain("## 1. Board 1");
    expect(md).toContain("## 2. Board 101\n\n*Your question*");
    expect(md).toContain("1. W = <mark>F d</mark>");
    expect(md).toContain("**CPU cache** ≈ **a desk**");
    expect(md).toContain("- RAM ↔ the library");
    expect(md).toContain("> First, work.\n>\n> Think of a desk.");
  });

  it("is read back from its file, and a broken or edited file is refused", () => {
    expect(parseLessonRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
    expect(parseLessonRecord({ ...record, version: 2 })).toBeNull();
    expect(parseLessonRecord({ ...record, boards: [] })).toBeNull();
    expect(parseLessonRecord({ ...record, boards: [{ id: "b1" }] })).toBeNull();
    expect(parseLessonRecord("nope")).toBeNull();
  });
});

describe("when a lesson is saved", () => {
  const lesson = (complete: boolean[]): PanelState =>
    ({
      ...initialPanelState,
      status: "done",
      requestId: "r1",
      language: "en",
      lesson: {
        id: "L1",
        title: "T",
        goal: "G",
        outline: complete.map((_, i) => ({ id: `b${i + 1}`, title: "", purpose: "intuition" })),
        boards: complete.map((_, i) => board(String(i + 1))),
        complete,
      },
    }) as PanelState;

  it("once every board is written, again when an answer board is added", () => {
    expect(lessonSaveKey(lesson([true, false]))).toBeNull();
    expect(lessonSaveKey(lesson([true, true]))).toBe("L1:2");
    expect(lessonSaveKey(lesson([true, true, true]))).toBe("L1:3");
    expect(lessonSaveKey({ ...lesson([true]), status: "drawing" } as PanelState)).toBeNull();
    expect(lessonSaveKey({ ...lesson([true]), requestId: "demo-x" })).toBeNull();
  });

  it("keeps the lesson's own question and date", () => {
    const saved = lessonRecord(lesson([true, true]), { date: new Date(record.date), question: "Why squared?" });
    expect(saved?.question).toBe("Why squared?");
    expect(saved?.date).toBe(record.date);
    expect(saved?.boards.map((b) => b.id)).toEqual(["1", "2"]);
  });
});
