import { describe, expect, it } from "vitest";
import type { LessonBoard } from "@shared/contracts";
import { earlierLessons, lessonMarkdown, parseLessonRecord, type LessonRecord } from "@shared/lessonRecord";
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
  thread: null,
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

describe("a follow-up in a thread", () => {
  it("is told of the earlier lessons: titles, questions, boards and where each ended", () => {
    expect(earlierLessons([record])).toEqual([
      {
        title: "Kinetic energy",
        question: "Why squared?",
        boards: ["Board 1", "Board 101"],
        takeaway: "Think of a desk.",
      },
    ]);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...record, id: `L${i}`, title: `T${i}` }));
    expect(earlierLessons(many).map((e) => e.title)).toEqual(["T3", "T4", "T5", "T6", "T7", "T8"]);
  });
  it("keeps its thread in its file", () => {
    const followUp = { ...record, id: "L2", thread: "L1" };
    expect(lessonMarkdown(followUp)).toContain(['lesson_id: "L2"', 'thread: "L1"'].join("\n"));
    expect(parseLessonRecord(JSON.parse(JSON.stringify(followUp)))?.thread).toBe("L1");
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

describe("a lesson printed as a PDF", () => {
  it("has each board's picture and what was said, safely escaped, one board a page", async () => {
    const { lessonPrintHtml } = await import("@shared/lessonPrint");
    const html = lessonPrintHtml({ ...record, title: "a < b" }, [
      "data:image/png;base64,AA",
      "data:image/png;base64,BB",
    ]);
    expect(html).toContain("<h1>a &lt; b</h1>");
    expect(html.match(/<section>/g)).toHaveLength(2);
    expect(html).toContain('<img src="data:image/png;base64,BB"');
    expect(html).toContain('<p class="said">First, work. Think of a desk.</p>');
    expect(html).toContain("default-src 'none'");
  });
});

describe("a lesson's saved voice", () => {
  it("is read back with the record, and a broken clip entry is dropped", () => {
    const voice = [
      { boardId: "b1", file: "b1.wav", durationMs: 9000, sections: [{ elementId: "e11", ms: 0 }] },
      { boardId: "b2", file: 7 },
    ];
    const back = parseLessonRecord({ ...record, voice });
    expect(back?.voice).toEqual([voice[0]]);
  });
});
