// The page a lesson is printed from as a PDF: its title and goal, then each board (a picture of
// it) on its own landscape page with what was said on it. Pure, so tested.
import type { LessonRecord } from "./lessonRecord";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function lessonPrintHtml(record: LessonRecord, boards: string[]): string {
  const zh = record.language === "zh";
  const pages = record.boards
    .map(
      (board, i) => `
      <section>
        <img src="${boards[i]}" alt="${escape(board.title)}">
        <p class="said">${escape(board.beats.map((b) => b.say.trim()).join(" "))}</p>
      </section>`,
    )
    .join("");
  return `<!doctype html><html lang="${zh ? "zh" : "en"}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <style>
      @page { size: A4 landscape; margin: 12mm; }
      body { font: 11pt "Segoe UI", "Microsoft YaHei", sans-serif; color: #1b1f29; margin: 0; }
      h1 { font-size: 16pt; margin: 0 0 2pt; }
      .goal { color: #555; margin: 0 0 6pt; font-size: 10pt; }
      section { page-break-after: always; break-after: page; }
      section:last-child { page-break-after: auto; break-after: auto; }
      img { display: block; max-width: 100%; max-height: 108mm; margin: 0 auto; border-radius: 10pt; }
      .said { font-size: 10pt; line-height: 1.45; margin: 4mm 0 0; }
    </style></head><body>
    <h1>${escape(record.title)}</h1>
    ${record.goal ? `<p class="goal">${escape(record.goal)}</p>` : ""}
    ${pages}
  </body></html>`;
}
