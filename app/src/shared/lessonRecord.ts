// A finished lesson as it is kept in History: `<name>.md` to read anywhere, and beside it
// `<name>.lesson.json` (this record) so the Study window can show its boards again. Pure, so
// tested; `parseLessonRecord` checks a file the user may have edited.
import type { EarlierLesson, Language, LessonBoard } from "./contracts";
import { quoteYaml, sketchMarkdown } from "./historyMarkdown";
import type { SavedVoiceClip } from "./lessonVoice";
import type { Quiz } from "./contracts";
import { parseQuiz } from "./quiz";

export interface LessonRecord {
  version: 1;
  /** The lesson's id: saving it again (an answer board was added) replaces the files. */
  id: string;
  title: string;
  goal: string;
  language: Language;
  question: string | null;
  /** The text the lesson was about (the user's selection), if any. */
  source: string | null;
  /** ISO date-time. */
  date: string;
  /** The boards in lesson order, answers to questions included. */
  boards: LessonBoard[];
  /** The id of the first lesson of its thread (follow-ups asked in the Study window); null for
   * a lesson that starts one. */
  thread: string | null;
  /** Each board's voice, saved beside the lesson (set when the files are written). */
  voice?: SavedVoiceClip[];
  /** The last quiz made from it (Quiz me), asked again until new questions are wanted. */
  quiz?: Quiz;
}

/** At most this many earlier lessons go with a follow-up (the latest ones). */
export const EARLIER_MAX = 6;

/** What a follow-up is told of the thread's lessons so far (oldest first), so it builds on them. */
export function earlierLessons(records: LessonRecord[]): EarlierLesson[] {
  const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  return records.slice(-EARLIER_MAX).map((r) => {
    const last = r.boards[r.boards.length - 1];
    const takeaway = last?.beats[last.beats.length - 1]?.say.trim();
    return {
      title: cut(r.title, 200),
      question: r.question ? cut(r.question, 500) : null,
      // The generated type spells "at most 12" as tuples: the slice keeps to it.
      boards: r.boards.slice(0, 12).map((b) => cut(b.title, 200)) as EarlierLesson["boards"],
      takeaway: takeaway ? cut(takeaway, 600) : null,
    };
  });
}

export const LESSON_SUFFIX = ".lesson.json";

const PURPOSE: Record<string, { en: string; zh: string }> = {
  intuition: { en: "Intuition", zh: "直觉" },
  definition: { en: "Definition", zh: "定义" },
  example: { en: "Example", zh: "例子" },
  worked_example: { en: "Worked example", zh: "例题" },
  analogy: { en: "Analogy", zh: "类比" },
  visual: { en: "Picture", zh: "图解" },
  mistake: { en: "Common mistake", zh: "常见误区" },
  summary: { en: "Summary", zh: "小结" },
  check: { en: "Check", zh: "想一想" },
  answer: { en: "Your question", zh: "你的提问" },
};

/** The lesson as Markdown: front matter for the History list, then each board with what was said. */
export function lessonMarkdown(record: LessonRecord): string {
  const zh = record.language === "zh";
  const L = zh
    ? { q: "你的问题", goal: "目标", said: "讲解", src: "原文" }
    : { q: "Your question", goal: "Goal", said: "What TuJie said", src: "Source" };
  const out: string[] = [
    "---",
    `title: ${quoteYaml(record.title)}`,
    `date: ${record.date}`,
    `language: ${record.language}`,
    "type: lesson",
  ];
  if (record.question) out.push(`question: ${quoteYaml(record.question)}`);
  out.push(`lesson_id: ${quoteYaml(record.id)}`);
  if (record.thread) out.push(`thread: ${quoteYaml(record.thread)}`);
  out.push("---", "", `# ${record.title}`, "");
  if (record.question) out.push(`> **${L.q}:** ${record.question}`, "");
  if (record.goal) out.push(`*${L.goal}:* ${record.goal}`, "");
  const text = record.source?.trim();
  if (text) out.push(`## ${L.src}`, "", ...text.split(/\r?\n/).map((l) => `> ${l}`), "");

  record.boards.forEach((board, i) => {
    const purpose = PURPOSE[board.purpose]?.[zh ? "zh" : "en"] ?? board.purpose;
    out.push(`## ${i + 1}. ${board.title}`, "", `*${purpose}*`, "");
    for (const block of board.blocks) {
      if (block.heading) out.push(`### ${block.heading}`);
      let lines =
        block.kind === "steps" ? block.lines.map((l, n) => `${n + 1}. ${l}`) : block.lines.map((l) => `- ${l}`);
      for (const mark of block.marks ?? [])
        lines = lines.map((l) => l.split(mark.text).join(`<mark>${mark.text}</mark>`));
      out.push(...lines);
      if (block.sketch) out.push("", ...sketchMarkdown(block.sketch));
      out.push("");
    }
    const said = board.beats.map((b) => b.say.trim()).filter(Boolean);
    if (said.length > 0) out.push(`**${L.said}:**`, "", ...said.flatMap((s) => [`> ${s}`, ">"]).slice(0, -1), "");
  });
  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

const isText = (v: unknown): v is string => typeof v === "string";

function isBoard(v: unknown): v is LessonBoard {
  if (!v || typeof v !== "object") return false;
  const b = v as Record<string, unknown>;
  return (
    isText(b.id) &&
    isText(b.title) &&
    isText(b.purpose) &&
    Array.isArray(b.blocks) &&
    b.blocks.length > 0 &&
    b.blocks.every((k) => k && typeof k === "object" && isText(k.id) && Array.isArray(k.lines)) &&
    Array.isArray(b.beats) &&
    b.beats.every((x) => x && typeof x === "object" && isText(x.say))
  );
}

function isVoice(v: unknown): v is SavedVoiceClip {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return (
    isText(c.boardId) &&
    isText(c.file) &&
    typeof c.durationMs === "number" &&
    Array.isArray(c.sections) &&
    c.sections.every((s) => s && typeof s === "object" && isText(s.elementId) && typeof s.ms === "number")
  );
}

/** A record read from a file, or null when it is not one (edited, broken, another version). */
export function parseLessonRecord(value: unknown): LessonRecord | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (r.version !== 1 || !isText(r.id) || !isText(r.title) || !isText(r.date)) return null;
  if (r.language !== "en" && r.language !== "zh") return null;
  if (!Array.isArray(r.boards) || r.boards.length === 0 || !r.boards.every(isBoard)) return null;
  return {
    version: 1,
    id: r.id,
    title: r.title,
    goal: isText(r.goal) ? r.goal : "",
    language: r.language,
    question: isText(r.question) ? r.question : null,
    source: isText(r.source) ? r.source : null,
    date: r.date,
    boards: r.boards,
    thread: isText(r.thread) ? r.thread : null,
    ...(Array.isArray(r.voice) ? { voice: r.voice.filter(isVoice) } : {}),
    ...(parseQuiz(r.quiz) ? { quiz: parseQuiz(r.quiz)! } : {}),
  };
}
