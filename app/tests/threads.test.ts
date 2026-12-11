import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "@shared/ipc/channels";
import { threadOrder } from "@renderer/home/threads";

const entry = (file: string, date: string, lessonId: string | null, thread: string | null = null): HistoryEntry => ({
  file,
  title: file,
  date,
  question: null,
  excerpt: "",
  lesson: lessonId !== null,
  lessonId,
  thread,
});

describe("History's list", () => {
  it("keeps a thread together: its first lesson, then its follow-ups; newest thread first", () => {
    const listed = threadOrder([
      entry("other", "2026-12-11T09:00:00Z", "B"),
      entry("follow 2", "2026-12-11T12:00:00Z", "A3", "A"),
      entry("first", "2026-12-11T08:00:00Z", "A"),
      entry("follow 1", "2026-12-11T10:00:00Z", "A2", "A"),
      entry("old answer", "2026-12-10T08:00:00Z", null),
    ]);
    expect(listed.map((l) => [l.entry.file, l.followUp])).toEqual([
      ["first", false],
      ["follow 1", true],
      ["follow 2", true],
      ["other", false],
      ["old answer", false],
    ]);
    expect(listed[0]!.latest).toBe("2026-12-11T12:00:00Z"); // listed under the thread's latest day
  });

  it("does not indent a follow-up whose first lesson is not listed (deleted or not found)", () => {
    expect(threadOrder([entry("follow", "2026-12-11T10:00:00Z", "A2", "A")])[0]!.followUp).toBe(false);
  });
});
