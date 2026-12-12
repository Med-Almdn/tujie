// One finished explanation as a Markdown file: front matter (for the History list), then the
// question, the source, the board's notes, what was said, and the glossary. Pure, so tested.
import type { BoardSketch, ScriptSegment, Source, Spec } from "./contracts";

export interface HistoryInput {
  spec: Spec;
  source: Source | null;
  script: ScriptSegment[];
  question: string | null;
  date: Date;
}

const quote = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

/** A board's sketch as Markdown: a table, a list, a code block or an image. */
export function sketchMarkdown(s: BoardSketch): string[] {
  if (s.kind === "analogy")
    return [`**${s.idea ?? ""}** ≈ **${s.like ?? ""}**`, "", ...(s.pairs ?? []).map((p) => `- ${p.idea} ↔ ${p.like}`)];
  if (s.kind === "screen_crop")
    return [
      ...(s.image ? [`![](${s.image})`, ""] : []),
      ...(s.pointers ?? []).map((p) => `- \`${p.quote}\` — ${p.label}`),
    ];
  if (s.kind === "plot") return (s.curves ?? []).map((c) => `- y = ${c.expr}${c.label ? ` (${c.label})` : ""}`);
  if (s.kind === "trace")
    return [...(s.code ? ["```" + (s.language ?? ""), s.code, "```", ""] : []), ...sketch({ ...s, kind: "table" })];
  return sketch(s);
}

function sketch(s: BoardSketch): string[] {
  if (s.kind === "table" && s.rows && s.rows.length > 0) {
    const [head, ...rest] = s.rows;
    return [
      `| ${head!.map(cell).join(" | ")} |`,
      `| ${head!.map(() => "---").join(" | ")} |`,
      ...rest.map((r) => `| ${r.map(cell).join(" | ")} |`),
    ];
  }
  if (s.kind === "chain") return [(s.items ?? []).join(" → ")];
  if (s.kind === "graph") {
    const name = new Map((s.nodes ?? []).map((n) => [n.id, n.label]));
    return (s.edges ?? []).map(
      (e) =>
        `- ${name.get(e.from) ?? e.from} ${e.style === "line" ? "—" : "→"} ${name.get(e.to) ?? e.to}${e.label ? ` (${e.label})` : ""}`,
    );
  }
  if (s.kind === "cycle") return [[...(s.items ?? []), s.items?.[0] ?? ""].filter(Boolean).join(" → ")];
  if (s.kind === "split") return [`${s.center ?? ""} → ${(s.items ?? []).join(" · ")}`];
  if (s.kind === "cross")
    return [`${s.center ?? ""}: ↑ ${s.up ?? ""} · ↓ ${s.down ?? ""} · ← ${s.left ?? ""} · → ${s.right ?? ""}`.trim()];
  if (s.kind === "formula")
    return ["```latex", s.formula ?? "", "```", ...(s.parts ?? []).map((p) => `- \`${p.symbol}\` — ${p.meaning}`)];
  if (s.kind === "bars") {
    const values = s.values ?? [];
    const top = Math.max(...values.map(Math.abs), 1e-9);
    return (s.items ?? []).map(
      (item, i) =>
        `- ${item}: ${"█".repeat(Math.max(1, Math.round((Math.abs(values[i] ?? 0) / top) * 12)))} ${values[i] ?? ""}${s.unit ? ` ${s.unit}` : ""}`,
    );
  }
  if (s.kind === "timeline") return (s.items ?? []).map((item, i) => `- **${s.dates?.[i] ?? ""}** ${item}`);
  if (s.kind === "compare")
    return [
      `| ${cell(s.left ?? "")} | ${cell(s.right ?? "")} |`,
      "| --- | --- |",
      ...(s.rows ?? []).map((r) => `| ${cell(r[0] ?? "")} | ${cell(r[1] ?? "")} |`),
    ];
  if (s.kind === "code") return ["```" + (s.language ?? ""), s.code ?? "", "```"];
  return [];
}

/** A file name from the title: no characters Windows forbids, at most 60 long. */
export function fileNameFor(title: string, date: Date): string {
  const hhmm = `${String(date.getHours()).padStart(2, "0")}${String(date.getMinutes()).padStart(2, "0")}`;
  const clean = title
    // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 60);
  return `${hhmm} ${clean || "Explanation"}`;
}

export function dayFolder(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export const quoteYaml = (value: string) => quote(value);

export function historyMarkdown({ spec, source, script, question, date }: HistoryInput): string {
  const zh = spec.language === "zh";
  const L = zh
    ? { q: "你的问题", src: "原文", board: "黑板", points: "要点", said: "讲解", glossary: "术语" }
    : { q: "Your question", src: "Source", board: "On the board", points: "Key points", said: "What TuJie said", glossary: "Glossary" };
  const out: string[] = [
    "---",
    `title: ${quote(spec.title)}`,
    `date: ${date.toISOString()}`,
    `language: ${spec.language}`,
    `type: ${spec.type}`,
  ];
  if (question) out.push(`question: ${quote(question)}`);
  out.push("---", "", `# ${spec.title}`, "");
  if (question) out.push(`> **${L.q}:** ${question}`, "");
  if (spec.summary) out.push(spec.summary, "");

  const text = source?.text.trim();
  if (text) out.push(`## ${L.src}`, "", ...text.split(/\r?\n/).map((l) => `> ${l}`), "");

  const labels = new Map(spec.elements.map((e) => [e.id, e.label]));
  const boards = script.filter((s) => s.board && (s.board.lines.length > 0 || s.board.sketch));
  if (boards.length > 0) {
    out.push(`## ${L.board}`, "");
    boards.forEach((s, i) => {
      const b = s.board!;
      out.push(`### ${i + 1}. ${b.heading || labels.get(s.element_id) || s.element_id}`);
      let lines = b.lines.map((l) => `- ${l}`);
      for (const mark of b.marks ?? []) lines = lines.map((l) => l.split(mark.text).join(`<mark>${mark.text}</mark>`));
      out.push(...lines);
      if (b.sketch) out.push("", ...sketch(b.sketch));
      out.push("");
    });
  }

  // A selection's drawing has no written boards: its labels (the notes on a figure, the steps of
  // a flow) are the points worth keeping.
  if (boards.length === 0) {
    const points = spec.elements.map((e) => e.label.trim()).filter((l, i, all) => l && all.indexOf(l) === i);
    if (points.length > 0) out.push(`## ${L.points}`, "", ...points.map((p) => `- ${p}`), "");
  }

  const said = script.map((s) => s.say.trim()).filter(Boolean);
  if (said.length > 0) out.push(`## ${L.said}`, "", ...said.flatMap((s) => [s, ""]));

  if (spec.glossary && spec.glossary.length > 0)
    out.push(`## ${L.glossary}`, "", ...spec.glossary.map((g) => `- **${g.en}** · ${g.zh}`), "");

  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}
