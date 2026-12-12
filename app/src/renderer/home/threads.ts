// History's list order: each thread (a lesson and the follow-ups asked on it in the Study window)
// together, its first lesson on top and its follow-ups under it, oldest first; threads by their
// latest lesson, newest first. Pure, so tested.
import type { HistoryEntry } from "@shared/ipc/channels";

export interface ListedEntry {
  entry: HistoryEntry;
  /** Asked on an earlier lesson of its thread: shown indented. */
  followUp: boolean;
  /** Its thread's latest date: the day it is listed under. */
  latest: string;
}

export function threadOrder(entries: HistoryEntry[]): ListedEntry[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const entry of entries) {
    const key = entry.thread ?? entry.lessonId ?? entry.file;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const listed = [...groups.entries()].map(([key, group]) => {
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1]!.date;
    return sorted.map((entry) => ({
      entry,
      followUp: entry.thread !== null && entry.thread !== entry.lessonId && sorted.some((e) => e.lessonId === key),
      latest,
    }));
  });
  return listed.sort((a, b) => b[0]!.latest.localeCompare(a[0]!.latest)).flat();
}

/** The newest explanation of each title (the same question asked again is listed once). */
export function latestByTitle(entries: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>();
  return [...entries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((entry) => {
      const key = entry.title.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
