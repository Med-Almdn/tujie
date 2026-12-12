import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "@shared/ipc/channels";
import { latestByTitle, threadOrder } from "@renderer/home/threads";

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

describe("the sidebar's Recent list", () => {
  it("lists each title once, newest first, keeping the newest file of a repeated title", () => {
    const titled = (file: string, title: string, date: string): HistoryEntry => ({ ...entry(file, date, null), title });
    const listed = latestByTitle([
      titled("a1", "What a prime number is", "2026-12-12T09:00:00Z"),
      titled("b", "Adam update rule", "2026-12-12T10:00:00Z"),
      titled("a2", "what a prime number is ", "2026-12-12T11:00:00Z"),
    ]);
    expect(listed.map((e) => e.file)).toEqual(["a2", "b"]);
  });
});
