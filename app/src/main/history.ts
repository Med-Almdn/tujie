// History: every explanation is saved as a Markdown file, one folder per day, in the user's
// history folder (Documents/TuJie History by default). This module lists, reads and deletes
// them for the History page; the files stay plain Markdown, readable anywhere.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, normalize, relative, sep } from "node:path";
import { app } from "electron";
import type { HistoryEntry } from "@shared/ipc/channels";
import type { Quiz } from "@shared/contracts";
import { LESSON_SUFFIX, parseLessonRecord, type LessonRecord } from "@shared/lessonRecord";
import {
  fixWavSizes,
  VOICE_FOLDER_SUFFIX,
  voiceFileName,
  type SavedVoiceClip,
  type VoiceClipData,
} from "@shared/lessonVoice";

export function defaultHistoryDir(): string {
  return join(app.getPath("documents"), "TuJie History");
}

/** A path inside the history folder, or null when `file` tries to leave it. */
export function inside(dir: string, file: string): string | null {
  const full = normalize(join(dir, file));
  const rel = relative(dir, full);
  if (!rel || rel.startsWith("..") || rel.includes(`..${sep}`) || !full.toLowerCase().endsWith(".md")) return null;
  return full;
}

/** The front matter a saved file starts with (see historyFile.ts). */
export function parseFrontMatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const out: Record<string, string> = {};
  if (!match) return out;
  for (const line of match[1]!.split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at > 0)
      out[line.slice(0, at).trim()] = line
        .slice(at + 1)
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .replace(/\\(["\\])/g, "$1");
  }
  return out;
}

function excerptOf(text: string): string {
  const body = text.replace(/^---[\s\S]*?---/, "");
  const line = body
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#>*\-\s|]+/, "").trim())
    .find((l) => l.length > 20 && !l.startsWith("!["));
  return (line ?? "").slice(0, 160);
}

export function listHistory(dir: string): HistoryEntry[] {
  if (!existsSync(dir)) return [];
  const entries: HistoryEntry[] = [];
  for (const day of readdirSync(dir)) {
    const dayDir = join(dir, day);
    if (!statSync(dayDir).isDirectory()) continue;
    for (const name of readdirSync(dayDir)) {
      if (!name.endsWith(".md")) continue;
      const full = join(dayDir, name);
      try {
        const text = readFileSync(full, "utf8");
        const meta = parseFrontMatter(text);
        entries.push({
          file: `${day}/${name}`,
          title: meta.title || name.replace(/\.md$/, ""),
          date: meta.date || statSync(full).mtime.toISOString(),
          question: meta.question || null,
          excerpt: excerptOf(text),
          lesson: existsSync(sidecar(full)),
          lessonId: meta.lesson_id || null,
          thread: meta.thread || null,
        });
      } catch {
        // An unreadable file is skipped, not fatal.
      }
    }
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

export function readHistory(dir: string, file: string): string | null {
  const full = inside(dir, file);
  return full && existsSync(full) ? readFileSync(full, "utf8") : null;
}

export function deleteHistory(dir: string, file: string): boolean {
  const full = inside(dir, file);
  if (!full || !existsSync(full)) return false;
  rmSync(full);
  rmSync(sidecar(full), { force: true });
  rmSync(voiceFolder(full), { recursive: true, force: true });
  return true;
}

/** Where a lesson's board clips are kept, beside its Markdown file. */
function voiceFolder(markdownPath: string): string {
  return markdownPath.replace(/\.md$/i, VOICE_FOLDER_SUFFIX);
}

/** Saves the board clips; returns what the record lists of them (clips that are not a board's,
 * or empty, are skipped). */
function writeVoice(markdownPath: string, clips: VoiceClipData[]): SavedVoiceClip[] {
  const saved: SavedVoiceClip[] = [];
  for (const clip of clips) {
    const name = voiceFileName(clip.boardId, clip.mime);
    if (!name || !(clip.data instanceof Uint8Array) || clip.data.length === 0) continue;
    mkdirSync(voiceFolder(markdownPath), { recursive: true });
    writeFileSync(join(voiceFolder(markdownPath), name), fixWavSizes(clip.data));
    saved.push({ boardId: clip.boardId, file: name, durationMs: clip.durationMs, sections: clip.sections });
  }
  return saved;
}

/** A saved board's clip, or null. */
export function readVoice(dir: string, file: string, boardId: string): Uint8Array | null {
  const full = inside(dir, file);
  const record = readLesson(dir, file);
  const clip = record?.voice?.find((v) => v.boardId === boardId);
  if (!full || !clip || voiceFileName(clip.boardId, "audio/wav") === null) return null;
  const path = join(voiceFolder(full), clip.file);
  if (!/^b\d{1,4}\.(wav|mp3|ogg)$/.test(clip.file) || !existsSync(path)) return null;
  return new Uint8Array(readFileSync(path));
}

/** Where a lesson's boards are kept, beside its Markdown file. */
function sidecar(markdownPath: string): string {
  return markdownPath.replace(/\.md$/i, LESSON_SUFFIX);
}

/** The lessons of `file`'s thread up to and including it, oldest first: what a follow-up asked
 * on it builds on. */
export function threadUpTo(dir: string, file: string): LessonRecord[] {
  const own = readLesson(dir, file);
  if (!own) return [];
  const thread = own.thread ?? own.id;
  const others = listHistory(dir)
    .filter((e) => e.lesson && e.file !== file && (e.lessonId === thread || e.thread === thread))
    .map((e) => readLesson(dir, e.file))
    .filter((r): r is LessonRecord => r !== null && r.date <= own.date);
  return [...others, own].sort((a, b) => a.date.localeCompare(b.date));
}

export function readLesson(dir: string, file: string): LessonRecord | null {
  const full = inside(dir, file);
  if (!full || !existsSync(sidecar(full))) return null;
  try {
    return parseLessonRecord(JSON.parse(readFileSync(sidecar(full), "utf8")));
  } catch {
    return null;
  }
}

/** Keeps a quiz made from a saved lesson with it. */
export function saveQuiz(dir: string, file: string, quiz: Quiz): void {
  const full = inside(dir, file);
  const record = readLesson(dir, file);
  if (full && record) writeFileSync(sidecar(full), JSON.stringify({ ...record, quiz }), "utf8");
}

/** Writes a lesson: its Markdown and its boards. `file` (from an earlier save of the same lesson)
 * is written over; returns the Markdown's path relative to the folder. */
export function writeLesson(
  dir: string,
  day: string,
  name: string,
  markdown: string,
  record: LessonRecord,
  file?: string,
  voice: VoiceClipData[] = [],
): string {
  const again = file ? inside(dir, file) : null;
  const saved = again && existsSync(again) ? file! : writeHistory(dir, day, name, markdown);
  const full = inside(dir, saved)!;
  if (saved === file) writeFileSync(full, markdown, "utf8");
  const clips = writeVoice(full, voice);
  writeFileSync(sidecar(full), JSON.stringify({ ...record, voice: clips }), "utf8");
  return saved;
}

/** Writes one explanation; returns its path relative to the folder. */
export function writeHistory(dir: string, day: string, name: string, markdown: string): string {
  const dayDir = join(dir, day);
  mkdirSync(dayDir, { recursive: true });
  let file = `${name}.md`;
  for (let n = 2; existsSync(join(dayDir, file)); n++) file = `${name} (${n}).md`;
  writeFileSync(join(dayDir, file), markdown, "utf8");
  return `${day}/${file}`;
}
