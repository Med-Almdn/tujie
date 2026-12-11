// Quiz me, under a saved lesson: three questions made from it, one at a time. A choice or a
// number is graded here at once; own words are graded by the agent. Each answer gets its
// verdict and why; the end shows the score and which boards to look at again.
import { useEffect, useState, type CSSProperties } from "react";
import type { GradeResult, Quiz, QuizQuestion } from "@shared/contracts";
import type { UiLanguage } from "@shared/ipc/channels";
import type { LessonRecord } from "@shared/lessonRecord";
import { gradeLocally, quizScore } from "@shared/quiz";
import { Button, ui } from "./ui";

interface Answered {
  answer: string;
  result: GradeResult | null;
  grading: boolean;
  error?: string;
}

type Stage =
  | { kind: "idle" }
  | { kind: "making"; fresh: boolean }
  | { kind: "error"; message: string }
  | { kind: "asking"; quiz: Quiz; at: number; answers: Answered[] }
  | { kind: "done"; quiz: Quiz; answers: Answered[] };

const words = {
  en: {
    quizMe: "Quiz me",
    intro: "Three questions to check it stuck. About 2 minutes.",
    making: "Writing your questions… (about 10 seconds)",
    of: (a: number, b: number) => `Question ${a} of ${b}`,
    check: "Check",
    grading: "Grading…",
    next: "Next question",
    score: "See my score",
    right: "Right",
    partly: "Partly right",
    wrong: "Not quite",
    answer: "Answer:",
    model: "A good answer:",
    got: (n: number, of: number) => `You got ${n} of ${of}.`,
    review: "Look again at:",
    allRight: "All right: this lesson stuck.",
    again: "Try these again",
    fresh: "New questions",
    typeNumber: "Type a number",
    typeWords: "Answer in your own words",
    offline: "TuJie's agent isn't running. Start it, then try again.",
    oldAgent: "The agent is from before Quiz me. Restart it, then try again.",
    timeout: "That took too long. Try again.",
    failed: "Couldn't do that just now. Try again.",
    retry: "Try again",
  },
  zh: {
    quizMe: "测一测",
    intro: "三道题，看看你是否真的懂了。大约 2 分钟。",
    making: "正在出题……（约 10 秒）",
    of: (a: number, b: number) => `第 ${a} 题，共 ${b} 题`,
    check: "检查",
    grading: "正在批改……",
    next: "下一题",
    score: "看成绩",
    right: "正确",
    partly: "部分正确",
    wrong: "不太对",
    answer: "答案：",
    model: "参考答案：",
    got: (n: number, of: number) => `你答对了 ${n} / ${of}。`,
    review: "再看看这些黑板：",
    allRight: "全对：这一课你已经掌握了。",
    again: "再做一遍",
    fresh: "换一组题",
    typeNumber: "输入一个数字",
    typeWords: "用你自己的话回答",
    offline: "TuJie 的智能体没有运行。请先启动它，再试一次。",
    oldAgent: "智能体版本太旧，不支持测验。请重启它，再试一次。",
    timeout: "用时太长了，请再试一次。",
    failed: "暂时无法完成，请再试一次。",
    retry: "再试一次",
  },
};

function errorText(w: (typeof words)["en"], error: string): string {
  if (error === "offline") return w.offline;
  if (error === "old-agent") return w.oldAgent;
  if (error === "timeout") return w.timeout;
  return w.failed;
}

const card: CSSProperties = {
  maxWidth: 760,
  margin: "22px auto 0",
  padding: "18px 20px",
  borderRadius: 16,
  border: `1px solid ${ui.line}`,
  background: ui.raised,
};

const verdictColor = { right: ui.ok, partly: "#F5C84A", wrong: ui.error } as const;

export function QuizView(props: { record: LessonRecord; file: string; language: UiLanguage }) {
  const w = words[props.language === "zh" ? "zh" : "en"];
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  useEffect(() => setStage({ kind: "idle" }), [props.file]);

  const start = async (fresh: boolean) => {
    setStage({ kind: "making", fresh });
    const made = await window.tujieHome.makeQuiz(props.file, fresh);
    if ("error" in made) {
      setStage({ kind: "error", message: errorText(w, made.error) });
      return;
    }
    const answers = made.ok.questions.map(() => ({ answer: "", result: null, grading: false }));
    setStage({ kind: "asking", quiz: made.ok, at: 0, answers });
  };

  if (stage.kind === "idle" || stage.kind === "error" || stage.kind === "making") {
    return (
      <div style={{ ...card, display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ flex: 1, fontSize: 13.5, color: stage.kind === "error" ? ui.error : ui.muted }}>
          {stage.kind === "making" ? w.making : stage.kind === "error" ? stage.message : w.intro}
        </div>
        <Button primary disabled={stage.kind === "making"} onClick={() => void start(false)}>
          {stage.kind === "error" ? w.retry : w.quizMe}
        </Button>
      </div>
    );
  }

  if (stage.kind === "done") {
    const verdicts = stage.answers.map((a) => a.result?.verdict ?? "wrong");
    const missed = [
      ...new Set(
        stage.quiz.questions
          .filter((q, i) => verdicts[i] !== "right" && typeof q.board === "number")
          .map((q) => q.board as number),
      ),
    ].filter((b) => b < props.record.boards.length);
    return (
      <div style={card}>
        <div style={{ fontSize: 18, fontWeight: 600, color: ui.ink, marginBottom: 8 }}>
          {w.got(quizScore(verdicts), verdicts.length)}
        </div>
        <div style={{ fontSize: 13.5, color: ui.muted, marginBottom: 14 }}>
          {missed.length === 0 && verdicts.every((v) => v === "right") ? (
            w.allRight
          ) : missed.length > 0 ? (
            <>
              {w.review}{" "}
              {missed.map((b, i) => (
                <span key={b} style={{ color: ui.ink }}>
                  {i > 0 ? " · " : ""}
                  {b + 1}. {props.record.boards[b]!.title}
                </span>
              ))}
            </>
          ) : null}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Button
            onClick={() =>
              setStage({
                kind: "asking",
                quiz: stage.quiz,
                at: 0,
                answers: stage.quiz.questions.map(() => ({ answer: "", result: null, grading: false })),
              })
            }
          >
            {w.again}
          </Button>
          <Button primary onClick={() => void start(true)}>
            {w.fresh}
          </Button>
        </div>
      </div>
    );
  }

  const { quiz, at, answers } = stage;
  const question = quiz.questions[at]!;
  const current = answers[at]!;
  const last = at === quiz.questions.length - 1;
  const set = (patch: Partial<Answered>) =>
    setStage((s) =>
      s.kind === "asking" && s.quiz === quiz
        ? { ...s, answers: s.answers.map((a, i) => (i === at ? { ...a, ...patch } : a)) }
        : s,
    );

  const check = async (answer: string) => {
    if (!answer.trim() || current.result || current.grading) return;
    const local = gradeLocally(question, answer);
    if (local) {
      set({ answer, result: local });
      return;
    }
    set({ answer, grading: true, error: undefined });
    const graded = await window.tujieHome.gradeAnswer({
      language: props.record.language,
      prompt: question.prompt,
      expected: question.answer,
      explain: question.explain,
      answer: answer.slice(0, 2000),
    });
    if ("error" in graded) set({ grading: false, error: errorText(w, graded.error) });
    else set({ grading: false, result: graded.ok });
  };

  return (
    <div style={card}>
      <div style={{ fontSize: 11.5, color: ui.faint, fontWeight: 600, letterSpacing: 0.4, marginBottom: 8 }}>
        {w.of(at + 1, quiz.questions.length).toUpperCase()}
      </div>
      <div style={{ fontSize: 16, lineHeight: 1.6, color: ui.ink, marginBottom: 14 }}>{question.prompt}</div>
      <AnswerInput
        key={`${at}-${quiz.questions.length}`}
        question={question}
        answered={current}
        placeholder={question.kind === "numeric" ? w.typeNumber : w.typeWords}
        checkLabel={current.grading ? w.grading : w.check}
        onCheck={(a) => void check(a)}
      />
      {current.error ? <div style={{ color: ui.error, fontSize: 13, marginTop: 10 }}>{current.error}</div> : null}
      {current.result ? (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 14.5, color: verdictColor[current.result.verdict] }}>
            {current.result.verdict === "right" ? "✓ " : current.result.verdict === "partly" ? "◐ " : "✗ "}
            {w[current.result.verdict]}
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 14, lineHeight: 1.65, color: ui.ink }}>{current.result.feedback}</p>
          {question.kind === "short" ? (
            <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.6, color: ui.muted }}>
              {w.model} {question.answer}
            </p>
          ) : current.result.verdict !== "right" ? (
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: ui.muted }}>
              {w.answer} <span style={{ color: ui.ink }}>{question.answer}</span>
            </p>
          ) : null}
          <div style={{ marginTop: 14 }}>
            <Button
              primary
              onClick={() =>
                setStage(last ? { kind: "done", quiz, answers } : { kind: "asking", quiz, at: at + 1, answers })
              }
            >
              {last ? w.score : w.next}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AnswerInput(props: {
  question: QuizQuestion;
  answered: Answered;
  placeholder: string;
  checkLabel: string;
  onCheck: (answer: string) => void;
}) {
  const { question, answered } = props;
  const [text, setText] = useState(answered.answer);
  const locked = answered.result !== null || answered.grading;

  if (question.kind === "choice") {
    return (
      <div style={{ display: "grid", gap: 8 }}>
        {(question.choices ?? []).map((choice) => {
          const picked = answered.answer === choice;
          const right = answered.result && choice === question.answer;
          const border = right ? ui.ok : picked && answered.result ? ui.error : ui.lineStrong;
          return (
            <button
              key={choice}
              type="button"
              disabled={locked}
              onClick={() => props.onCheck(choice)}
              style={{
                textAlign: "left",
                padding: "10px 14px",
                borderRadius: 12,
                border: `1px solid ${border}`,
                background: picked ? "rgba(255,255,255,0.06)" : "transparent",
                color: ui.ink,
                font: `400 14px ${ui.font}`,
                cursor: locked ? "default" : "pointer",
              }}
            >
              {choice}
            </button>
          );
        })}
      </div>
    );
  }

  const field: CSSProperties = {
    flex: 1,
    padding: "10px 14px",
    borderRadius: 12,
    border: `1px solid ${ui.line}`,
    background: ui.panel,
    color: ui.ink,
    font: `400 14px ${ui.font}`,
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        props.onCheck(text);
      }}
      style={{ display: "flex", gap: 8, alignItems: "flex-start" }}
    >
      {question.kind === "numeric" ? (
        <input
          className="h-input"
          value={text}
          disabled={locked}
          inputMode="decimal"
          maxLength={40}
          placeholder={props.placeholder}
          onChange={(event) => setText(event.target.value)}
          style={{ ...field, height: 40, padding: "0 14px" }}
        />
      ) : (
        <textarea
          className="h-input"
          value={text}
          disabled={locked}
          rows={3}
          maxLength={2000}
          placeholder={props.placeholder}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) props.onCheck(text);
          }}
          style={{ ...field, resize: "vertical" }}
        />
      )}
      <Button primary disabled={locked || !text.trim()} onClick={() => props.onCheck(text)}>
        {props.checkLabel}
      </Button>
    </form>
  );
}
