// History: every saved explanation, newest first, grouped by day, with a search box; the chosen
// one is shown as rendered Markdown (sanitised: the files are plain text anyone can edit).
import { useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import type { HistoryEntry, UiLanguage } from "@shared/ipc/channels";
import { t } from "../i18n";
import type { LessonRecord } from "@shared/lessonRecord";
import { threadOrder } from "./threads";
import { LessonStage } from "./LessonStage";
import { QuizView } from "./QuizView";
import { Button, ui } from "./ui";

const css = document.createElement("style");
css.textContent = `
  .md { font-size: 15px; line-height: 1.7; color: ${ui.ink}; max-width: 760px; }
  .md h1 { font-size: 24px; font-weight: 600; margin: 0 0 6px; line-height: 1.3; }
  .md h2 { font-size: 17px; font-weight: 600; margin: 26px 0 8px; color: #fff; }
  .md h3 { font-size: 15px; font-weight: 600; margin: 18px 0 6px; color: ${ui.cyan}; }
  .md p { margin: 8px 0; }
  .md ul, .md ol { padding-left: 22px; margin: 8px 0; }
  .md li { margin: 3px 0; }
  .md blockquote { margin: 12px 0; padding: 10px 16px; border-left: 3px solid #7048EF;
                   background: rgba(112, 72, 239, 0.08); border-radius: 0 10px 10px 0; color: ${ui.muted}; }
  .md code { font-family: Consolas, monospace; font-size: 13px; background: rgba(255,255,255,0.07);
             padding: 1px 5px; border-radius: 5px; }
  .md pre { background: #0A0E18; border: 1px solid ${ui.line}; border-radius: 12px; padding: 14px 16px; overflow: auto; }
  .md pre code { background: none; padding: 0; }
  .md table { border-collapse: collapse; margin: 12px 0; font-size: 14px; }
  .md th, .md td { border: 1px solid ${ui.lineStrong}; padding: 6px 12px; text-align: left; }
  .md th { background: rgba(255,255,255,0.05); font-weight: 600; }
  .md img { max-width: 100%; border-radius: 12px; border: 1px solid ${ui.line}; margin: 6px 0; }
  .md hr { border: none; border-top: 1px solid ${ui.line}; margin: 22px 0; }
  .md mark { background: rgba(22, 200, 245, 0.22); color: inherit; padding: 0 3px; border-radius: 4px; }
  .md a { color: ${ui.cyan}; }
`;
document.head.append(css);

function dayLabel(iso: string, lang: UiLanguage): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return t(lang, "today");
  if (same(d, yesterday)) return t(lang, "yesterday");
  return d.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function HistoryView(props: {
  language: UiLanguage;
  /** Open this one (picked in the sidebar's Recent list); a new value opens it again. */
  openFile?: { file: string; at: number } | null;
  /** The list is in the Home sidebar (Recent): show only the opened explanation. */
  hideList?: boolean;
}) {
  const lang = props.language;
  const bridge = window.tujieHome;
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [markdown, setMarkdown] = useState<string | null>(null);
  // A lesson opens on its boards; "Text" shows its Markdown like any other explanation.
  const [lesson, setLesson] = useState<LessonRecord | null>(null);
  const [asText, setAsText] = useState(false);
  const [boardIndex, setBoardIndex] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  const save = async (format: "png" | "pdf") => {
    if (!open) return;
    setExporting(lang === "zh" ? "正在保存…" : "Saving…");
    const path = await bridge.exportLesson(open, format, boardIndex);
    setExporting(path ? (lang === "zh" ? `已保存：${path}` : `Saved: ${path}`) : null);
  };
  // A follow-up asked here: taught on the screen, then opened here once it is saved.
  const [ask, setAsk] = useState("");
  const [waiting, setWaiting] = useState<{ thread: string; since: string } | null>(null);

  const load = () => void bridge.listHistory().then(setEntries);
  useEffect(() => {
    if (!waiting || !entries) return;
    const done = entries.find((e) => e.thread === waiting.thread && e.date > waiting.since);
    if (done) {
      setWaiting(null);
      setOpen(done.file);
    }
  }, [entries, waiting]);
  const send = () => {
    const question = ask.trim();
    if (!open || !lesson || !question) return;
    bridge.askInThread(open, question);
    setWaiting({ thread: lesson.thread ?? lesson.id, since: new Date().toISOString() });
    setAsk("");
  };
  useEffect(() => {
    load();
    return bridge.onHistoryChanged(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (props.openFile) setOpen(props.openFile.file);
  }, [props.openFile]);

  // Open the newest one by default.
  useEffect(() => {
    if (!open && entries && entries.length > 0) setOpen(entries[0]!.file);
  }, [entries, open]);
  useEffect(() => {
    setMarkdown(null);
    setLesson(null);
    setAsText(false);
    setExporting(null);
    if (!open) return;
    void bridge.readHistory(open).then(setMarkdown);
    if (entries?.find((e) => e.file === open)?.lesson) void bridge.readLesson(open).then(setLesson);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per opened file
  }, [bridge, open]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!entries) return [];
    const found = q
      ? entries.filter((e) => `${e.title} ${e.question ?? ""} ${e.excerpt}`.toLowerCase().includes(q))
      : entries;
    return threadOrder(found);
  }, [entries, query]);

  const html = useMemo(() => {
    if (!markdown) return "";
    const body = markdown.replace(/^---[\s\S]*?---\s*/, "");
    return DOMPurify.sanitize(marked.parse(body, { async: false }) as string);
  }, [markdown]);

  const remove = async () => {
    if (!open || !window.confirm(t(lang, "deleteConfirm"))) return;
    await bridge.deleteHistory(open);
    setOpen(null);
    load();
  };

  if (entries && entries.length === 0)
    return (
      <div
        style={{
          display: "grid",
          placeItems: "center",
          height: "100%",
          color: ui.muted,
          fontSize: 14,
          textAlign: "center",
        }}
      >
        <div className="h-fade" style={{ maxWidth: 360, lineHeight: 1.6 }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}>🗒️</div>
          {t(lang, "historyEmpty")}
        </div>
      </div>
    );

  let lastDay = "";
  return (
    <div style={{ display: "flex", height: "100%", minHeight: 0 }}>
      <div
        style={{
          width: 300,
          flex: "0 0 300px",
          borderRight: `1px solid ${ui.line}`,
          display: props.hideList ? "none" : "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <div style={{ padding: "14px 14px 10px" }}>
          <input
            className="h-input"
            value={query}
            placeholder={t(lang, "historySearch")}
            onChange={(event) => setQuery(event.target.value)}
            style={{
              width: "100%",
              height: 36,
              padding: "0 12px",
              borderRadius: 10,
              border: `1px solid ${ui.line}`,
              background: ui.raised,
              color: ui.ink,
              font: `400 13.5px ${ui.font}`,
            }}
          />
        </div>
        <div style={{ overflowY: "auto", flex: 1, padding: "0 8px 12px" }}>
          {shown.map(({ entry, followUp, latest }) => {
            const day = dayLabel(latest, lang);
            const header = day !== lastDay ? day : null;
            lastDay = day;
            const active = entry.file === open;
            return (
              <div key={entry.file}>
                {header ? (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: ui.faint,
                      fontWeight: 600,
                      letterSpacing: 0.4,
                      padding: "12px 8px 6px",
                      textTransform: "uppercase",
                    }}
                  >
                    {header}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="h-row"
                  onClick={() => setOpen(entry.file)}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: followUp ? "8px 10px 8px 26px" : "10px 10px",
                    borderRadius: 10,
                    border: "none",
                    cursor: "pointer",
                    color: ui.ink,
                    background: active ? "rgba(52, 120, 246, 0.16)" : "transparent",
                    boxShadow: active ? "inset 2px 0 0 #16C8F5" : "none",
                    font: `400 13px ${ui.font}`,
                  }}
                >
                  <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                    <span
                      style={{
                        flex: 1,
                        fontWeight: 500,
                        fontSize: 13.5,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {followUp ? <span style={{ color: ui.faint }}>↳ </span> : null}
                      {entry.title}
                    </span>
                    <span style={{ color: ui.faint, fontSize: 11.5 }}>{time(entry.date)}</span>
                  </div>
                  <div
                    style={{
                      color: ui.muted,
                      fontSize: 12,
                      marginTop: 3,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entry.question ? `“${entry.question}”` : entry.excerpt}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className="h-scroll" style={{ flex: 1, minWidth: 0, overflowY: "auto", padding: "4px 40px 48px" }}>
        {open && markdown ? (
          <div className="h-fade" key={open} style={{ maxWidth: 860, margin: "0 auto" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 6 }}>
              {lesson && !asText ? (
                <>
                  <Button onClick={() => void save("png")}>
                    {lang === "zh" ? "保存此黑板 (PNG)" : "Board as PNG"}
                  </Button>
                  <Button onClick={() => void save("pdf")}>{lang === "zh" ? "保存整课 (PDF)" : "Lesson as PDF"}</Button>
                </>
              ) : null}
              {lesson ? (
                <Button onClick={() => setAsText((v) => !v)}>
                  {asText ? (lang === "zh" ? "黑板" : "Boards") : lang === "zh" ? "文字" : "Text"}
                </Button>
              ) : null}
              <Button danger onClick={() => void remove()}>
                {t(lang, "delete")}
              </Button>
            </div>
            {lesson && !asText ? (
              <>
                <h1 style={{ fontSize: 24, fontWeight: 600, margin: "0 0 6px", color: ui.ink }}>{lesson.title}</h1>
                {exporting ? (
                  <div style={{ color: ui.muted, fontSize: 12.5, margin: "0 0 8px", textAlign: "right" }}>
                    {exporting}
                  </div>
                ) : null}
                <LessonStage record={lesson} file={open ?? undefined} language={lang} onIndex={setBoardIndex} />
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    send();
                  }}
                  style={{ display: "flex", gap: 8, maxWidth: 760, margin: "22px auto 0" }}
                >
                  <input
                    className="h-input"
                    value={ask}
                    maxLength={500}
                    placeholder={
                      lang === "zh"
                        ? "接着问：例如“那如果速度变成三倍呢？”"
                        : "Ask a follow-up: “What if the speed triples?”"
                    }
                    onChange={(event) => setAsk(event.target.value)}
                    style={{
                      flex: 1,
                      height: 40,
                      padding: "0 14px",
                      borderRadius: 12,
                      border: `1px solid ${ui.line}`,
                      background: ui.raised,
                      color: ui.ink,
                      font: `400 14px ${ui.font}`,
                    }}
                  />
                  <Button primary onClick={send}>
                    {lang === "zh" ? "提问" : "Ask"}
                  </Button>
                </form>
                {waiting ? (
                  <div style={{ maxWidth: 760, margin: "8px auto 0", color: ui.muted, fontSize: 12.5 }}>
                    {lang === "zh"
                      ? "正在屏幕上讲解，讲完后会在这里打开。"
                      : "Teaching it on your screen; it opens here when it's done."}
                  </div>
                ) : null}
                {open ? <QuizView record={lesson} file={open} language={lang} /> : null}
              </>
            ) : (
              /* Sanitised by DOMPurify above. */
              <article className="md" dangerouslySetInnerHTML={{ __html: html }} />
            )}
          </div>
        ) : (
          <div style={{ color: ui.faint, fontSize: 14, paddingTop: 40, textAlign: "center" }}>
            {t(lang, "historyPick")}
          </div>
        )}
      </div>
    </div>
  );
}
