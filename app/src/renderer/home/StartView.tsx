// The Home page: a greeting, one box to ask anything (taught on the screen, like the bar), and a
// few questions to start from.
import { useState } from "react";
import type { Settings, UiLanguage } from "@shared/ipc/channels";
import { ui } from "./ui";

interface Suggestion {
  icon: string;
  tint: string;
  title: { en: string; zh: string };
  question: { en: string; zh: string };
}

const SUGGESTIONS: Suggestion[] = [
  {
    icon: "M5 19c3-1 4-5 6-9s3-5 8-6 M4 8h7 M14 15h6",
    tint: "#16C8F5",
    title: { en: "Understand a formula", zh: "看懂一个公式" },
    question: { en: "Why does kinetic energy grow with the square of speed?", zh: "为什么动能和速度的平方成正比？" },
  },
  {
    icon: "M5 5h6v6H5z M13 13h6v6h-6z M11 8h4a2 2 0 0 1 2 2v3",
    tint: "#8B6CFF",
    title: { en: "Learn how it works", zh: "弄懂一个原理" },
    question: { en: "How does attention work in a transformer?", zh: "Transformer 里的注意力机制是怎么工作的？" },
  },
  {
    icon: "M8 4v16 M16 4v16 M4 9h8 M12 15h8",
    tint: "#E34BCB",
    title: { en: "Compare two ideas", zh: "比较两个概念" },
    question: { en: "What is the difference between precision and recall?", zh: "精确率和召回率有什么区别？" },
  },
];

function greeting(lang: UiLanguage): string {
  const hour = new Date().getHours();
  if (lang === "zh") return hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function StartView(props: { language: UiLanguage; settings: Settings; onSettings: (settings: Settings) => void }) {
  const lang = props.language;
  const zh = lang === "zh";
  const bridge = window.tujieHome;
  const [question, setQuestion] = useState("");
  const ask = (text: string) => {
    const q = text.trim();
    if (!q) return;
    bridge.ask(q);
    setQuestion("");
  };
  const ready = question.trim().length > 0;

  return (
    <div style={{ position: "relative", height: "100%", overflow: "auto", marginTop: -48 }}>
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "radial-gradient(50% 38% at 50% 34%, rgba(112, 72, 239, 0.20), transparent 72%), radial-gradient(30% 26% at 64% 52%, rgba(227, 75, 203, 0.08), transparent 70%)",
        }}
      />
      <div
        className="h-fade"
        style={{
          position: "relative",
          minHeight: "100%",
          maxWidth: 680,
          margin: "0 auto",
          padding: "0 32px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 650, letterSpacing: -0.6, textAlign: "center" }}>
          {greeting(lang)}
          {zh ? "，" : ", "}
          <span style={{ background: ui.rim, WebkitBackgroundClip: "text", color: "transparent" }}>
            {zh ? "想弄懂什么？" : "what shall we learn?"}
          </span>
        </h1>
        <p style={{ margin: "10px 0 28px", color: ui.faint, fontSize: 14, textAlign: "center" }}>
          {zh ? "提一个问题，TuJie 会在屏幕上边画边讲。" : "Ask a question and TuJie draws and explains it on your screen."}
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask(question);
          }}
          className="h-composer"
          style={{
            borderRadius: 16,
            padding: "14px 14px 10px 16px",
            background: "rgba(16, 18, 30, 0.9)",
            border: `1px solid ${ui.lineStrong}`,
            boxShadow: "0 24px 70px rgba(10, 6, 30, 0.55)",
          }}
        >
          <textarea
            value={question}
            autoFocus
            rows={2}
            placeholder={zh ? "问 TuJie 任何问题…" : "Ask TuJie anything…"}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                ask(question);
              }
            }}
            style={{
              width: "100%",
              resize: "none",
              border: "none",
              outline: "none",
              background: "transparent",
              color: ui.ink,
              font: `400 15px/1.55 ${ui.font}`,
              padding: 0,
            }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
            <span style={{ flex: 1 }} />
            <button
              type="submit"
              className="h-btn"
              disabled={!ready}
              aria-label={zh ? "提问" : "Ask"}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                border: "none",
                display: "grid",
                placeItems: "center",
                cursor: ready ? "pointer" : "default",
                background: ready ? ui.rim : "rgba(255,255,255,0.08)",
                color: ready ? "#fff" : ui.faint,
                transition: "background 160ms ease",
              }}
            >
              <Svg d="M12 19V5 M6 11l6-6 6 6" size={16} />
            </button>
          </div>
        </form>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 18 }}>
          {SUGGESTIONS.map((s) => (
            <button
              key={s.title.en}
              type="button"
              className="h-card"
              onClick={() => ask(s.question[lang])}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 10,
                textAlign: "left",
                padding: 14,
                borderRadius: 12,
                cursor: "pointer",
                color: ui.ink,
                background: "rgba(255,255,255,0.025)",
                border: `1px solid ${ui.line}`,
                font: `400 12.5px/1.45 ${ui.font}`,
              }}
            >
              <span style={{ color: s.tint, display: "grid" }}>
                <Svg d={s.icon} size={17} />
              </span>
              <span style={{ fontWeight: 600, fontSize: 13.5 }}>{s.title[lang]}</span>
              <span style={{ color: ui.faint }}>{s.question[lang]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Svg({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
