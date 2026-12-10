// The toolbar: a minimal dark pill docked at the bottom of the screen. The explanation is written
// on the dark board over the screen; the bar asks what to explain about a fresh selection (Enter
// with nothing typed = explain), says what TuJie is doing, takes follow-up questions, and holds
// the essentials: talk, show/hide the board, voice on/off, close.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Language } from "@shared/contracts";
import type { AppConfig } from "@shared/appConfig";
import type { UiLanguage } from "@shared/ipc/channels";
import { t, type MessageKey } from "../i18n";
import type { PanelState } from "../state/panelState";
import { tokens } from "../theme/tokens";
import logo from "../assets/logo.png";
import { Icon } from "./icons";

export type VoiceStatus = "idle" | "listening" | "transcribing";
/** The toolbar window's height (CSS px). */
export const BAR_WINDOW_HEIGHT = 104;

const bar = tokens.bar;
const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

export interface ToolbarProps {
  state: PanelState;
  /** The interface's language. */
  uiLanguage: UiLanguage;
  features: AppConfig["features"];
  voiceOutput: boolean;
  voiceStatus: VoiceStatus;
  /** The microphone's spectrum while listening (0-255 per band), so the bars follow the voice. */
  voiceLevels?: () => Uint8Array | null;
  notice: MessageKey | null;
  demo: boolean;
  /** A fresh selection is waiting for the user's question. */
  asking: boolean;
  /** Explains the waiting selection; null or empty = a plain explanation. */
  onExplain: (question: string | null) => void;
  onCancelAsk: () => void;
  onAsk: (question: string) => void;
  onMicToggle: () => void;
  /** Words the microphone heard, to put in the text field; `onDictationUsed` once they are there. */
  dictation: { text: string; id: number } | null;
  onDictationUsed: () => void;
  boardShown: boolean;
  canToggleBoard: boolean;
  onToggleBoard: () => void;
  /** A lesson of several boards: which one is shown, and going to another. */
  lessonNav?: { index: number; count: number; onGo: (index: number) => void };
  /** Drawing on the screen with the pen palette. */
  drawing: boolean;
  onToggleDraw: () => void;
  /** Opens Settings and History. */
  onOpenHome: () => void;
  onToggleVoice: () => void;
  onHide: () => void;
}

export function Toolbar(props: ToolbarProps) {
  const { state, features } = props;
  const language: Language = props.uiLanguage;
  const [question, setQuestion] = useState("");
  const busy = state.status === "waiting" || state.status === "routed" || (state.status === "drawing" && !state.spec);
  const hasExplanation = state.spec !== null;

  useEffect(() => window.tujie.resize(BAR_WINDOW_HEIGHT), []);

  // Heard words after an explanation: into the follow-up field (the ask field takes them otherwise).
  const { dictation, onDictationUsed, asking } = props;
  useEffect(() => {
    if (!dictation || asking || !hasExplanation) return;
    setQuestion((current) => joinWords(current, dictation.text));
    onDictationUsed();
    window.focus();
  }, [dictation, asking, hasExplanation, onDictationUsed]);

  const submit = () => {
    const text = question.trim();
    if (!text || busy || !hasExplanation) return;
    props.onAsk(text);
    setQuestion("");
  };

  return (
    <div
      style={{
        height: "100vh",
        boxSizing: "border-box",
        // Room around the pill for its glow: a glow cut off by the window's edge shows as a box.
        padding: "22px 24px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        gap: 10,
        fontFamily: bar.font,
        fontWeight: bar.weight,
        color: bar.ink,
      }}
    >
      <div style={{ position: "relative", flex: "0 0 60px", height: 60 }}>
        {/* The glow: the rim's colours, blurred, behind the pill; it breathes while TuJie works. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 2,
            borderRadius: bar.radius,
            background: bar.rim,
            filter: `blur(${bar.glowBlur}px)`,
            opacity: bar.glowOpacity,
            animation: busy ? "tj-glow 1.6s ease-in-out infinite" : undefined,
          }}
        />
        <div
          style={
            {
              WebkitAppRegion: "drag",
              position: "relative",
              height: "100%",
              boxSizing: "border-box",
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "0 10px 0 11px",
              borderRadius: bar.radius,
              // A thin rim of colour: the rim gradient shows through a transparent border.
              border: "2px solid transparent",
              background: `${bar.surface} padding-box, ${bar.rim} border-box`,
              boxShadow: bar.sheen,
              userSelect: "none",
            } as CSSProperties
          }
        >
          <Mark busy={busy} />
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              alignItems: "center",
              ...noDrag,
            }}
          >
            <Middle
              {...props}
              language={language}
              busy={busy}
              hasExplanation={hasExplanation}
              question={question}
              onQuestion={setQuestion}
              onSubmit={submit}
            />
          </div>

          {features.voiceInput ? (
            <IconButton
              label={t(language, props.voiceStatus === "listening" ? "micStop" : "mic")}
              pressed={props.voiceStatus === "listening"}
              live={props.voiceStatus === "listening"}
              disabled={props.voiceStatus === "transcribing"}
              onClick={props.onMicToggle}
            >
              <Icon name="mic" />
            </IconButton>
          ) : null}
          {features.voiceOutput ? (
            <IconButton label={t(language, props.voiceOutput ? "mute" : "unmute")} onClick={props.onToggleVoice}>
              <Icon name={props.voiceOutput ? "sound" : "muted"} />
            </IconButton>
          ) : null}
          {props.lessonNav && props.lessonNav.count > 1 ? (
            <div className="tj-deck" role="group" aria-label={t(language, "boards")}>
              <IconButton
                label={t(language, "prevBoard")}
                disabled={props.lessonNav.index === 0}
                onClick={() => props.lessonNav!.onGo(props.lessonNav!.index - 1)}
              >
                <Icon name="prev" size={16} />
              </IconButton>
              <span className="tj-deck-count">
                {props.lessonNav.index + 1}/{props.lessonNav.count}
              </span>
              <IconButton
                label={t(language, "nextBoard")}
                disabled={props.lessonNav.index >= props.lessonNav.count - 1}
                onClick={() => props.lessonNav!.onGo(props.lessonNav!.index + 1)}
              >
                <Icon name="next" size={16} />
              </IconButton>
            </div>
          ) : null}
          {props.canToggleBoard ? (
            <IconButton
              label={t(language, props.boardShown ? "hideBoard" : "showBoard")}
              pressed={props.boardShown}
              onClick={props.onToggleBoard}
            >
              <Icon name="board" />
            </IconButton>
          ) : null}
          {props.drawing || (props.canToggleBoard && props.boardShown) ? (
            // Drawing is on the board, so the pen is offered only while a board is shown.
            <IconButton
              label={t(language, props.drawing ? "stopDrawing" : "draw")}
              pressed={props.drawing}
              onClick={props.onToggleDraw}
            >
              <Icon name="pen" />
            </IconButton>
          ) : null}
          <IconButton label={t(language, "homeSettings")} onClick={props.onOpenHome}>
            <Icon name="gear" />
          </IconButton>
          <IconButton label={t(language, "hide")} onClick={props.onHide}>
            <Icon name="close" size={16} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

/** TuJie's logo; it breathes while TuJie works. */
function Mark({ busy }: { busy: boolean }) {
  return (
    <img
      src={logo}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{
        width: 38,
        height: 38,
        flex: "0 0 38px",
        borderRadius: 11,
        animation: busy ? "tj-breathe 1.4s ease-in-out infinite" : undefined,
        marginRight: 6,
      }}
    />
  );
}

interface MiddleProps extends ToolbarProps {
  language: Language;
  busy: boolean;
  hasExplanation: boolean;
  question: string;
  onQuestion: (text: string) => void;
  onSubmit: () => void;
}

/** What the bar says: progress, a problem, the voice listening, or the ask field. */
function Middle(props: MiddleProps) {
  const { state, language } = props;
  if (props.asking && props.voiceStatus === "idle") return <AskField {...props} />;
  if (props.voiceStatus !== "idle") {
    const listening = props.voiceStatus === "listening";
    return (
      <Wave
        mode={listening ? "listening" : "working"}
        label={t(language, listening ? "listening" : "transcribing")}
        levels={listening ? props.voiceLevels : undefined}
      />
    );
  }
  if (props.busy) {
    const text =
      state.status === "waiting" ? t(language, "waiting") : `${t(language, "routed")} ${state.visualType ?? ""}`;
    return <Wave mode="working" label={text} />;
  }
  if (state.status === "error" && state.error) {
    return (
      <Status tone="error">
        {t(language, "error")}: {state.error.message}
      </Status>
    );
  }
  if (props.notice) return <Status tone="muted">{t(language, props.notice)}</Status>;
  if (!props.hasExplanation) return <Status tone="muted">{t(language, "idle")}</Status>;
  const title = state.spec?.title ?? "";
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        gap: 8,
        minWidth: 0,
      }}
    >
      {props.demo ? <Pill>{t(language, "demoShort")}</Pill> : null}
      <input
        value={props.question}
        placeholder={title ? t(language, "askAbout", { title }) : t(language, "askPlaceholder")}
        onChange={(event) => props.onQuestion(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && props.onSubmit()}
        style={{
          flex: 1,
          minWidth: 0,
          background: "transparent",
          border: "none",
          outline: "none",
          color: bar.ink,
          caretColor: bar.accent,
          fontFamily: "inherit",
          fontSize: 15,
          fontWeight: bar.weight,
          padding: "8px 4px",
        }}
      />
      {props.question.trim() ? (
        <IconButton label={t(language, "ask")} primary onClick={props.onSubmit}>
          <Icon name="send" />
        </IconButton>
      ) : null}
    </div>
  );
}

/** A fresh selection: what should TuJie explain? Enter with nothing typed explains it all. */
function AskField(props: MiddleProps) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    window.focus();
    input.current?.focus();
  }, []);
  const { dictation, onDictationUsed } = props;
  useEffect(() => {
    if (!dictation) return;
    setText((current) => joinWords(current, dictation.text));
    onDictationUsed();
    input.current?.focus();
  }, [dictation, onDictationUsed]);
  const go = () => props.onExplain(text.trim() || null);
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <input
        ref={input}
        value={text}
        placeholder={props.notice ? t(props.language, props.notice) : t(props.language, "askOrExplain")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") go();
          if (event.key === "Escape") props.onCancelAsk();
        }}
        style={{
          flex: 1,
          minWidth: 0,
          background: "transparent",
          border: "none",
          outline: "none",
          color: bar.ink,
          caretColor: "#16C8F5",
          fontFamily: "inherit",
          fontSize: 15,
          fontWeight: bar.weight,
          padding: "8px 4px",
        }}
      />
      <button
        type="button"
        className="tj-explain"
        onClick={go}
        style={{
          height: 32,
          padding: "0 14px",
          borderRadius: 16,
          border: "none",
          background: bar.rim,
          color: "#fff",
          font: `500 13px ${bar.font}`,
          cursor: "pointer",
          whiteSpace: "nowrap",
          ...noDrag,
        }}
      >
        {text.trim() ? t(props.language, "ask") : t(props.language, "explain")} ↵
      </button>
    </div>
  );
}

/** Adds heard words after what is typed already. */
function joinWords(current: string, heard: string): string {
  return current.trim() ? `${current.trimEnd()} ${heard}` : heard;
}

function Status({ tone, children }: { tone: "error" | "muted"; children: ReactNode }) {
  const color = tone === "error" ? bar.error : tone === "muted" ? bar.muted : bar.ink;
  return (
    <div
      role="status"
      style={{
        flex: 1,
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontSize: 15,
        fontWeight: bar.weight,
        color,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {tone === "error" ? <Dot color={bar.live} /> : null}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        background: color,
        flex: "0 0 8px",
      }}
    />
  );
}

const WAVE_BARS = 56;
/** The rim's colours, left to right: cyan, electric blue, purple, violet, magenta. */
const WAVE_STOPS = [
  [22, 200, 245],
  [52, 120, 246],
  [112, 72, 239],
  [164, 60, 224],
  [227, 75, 203],
];

function waveColor(at: number): string {
  const x = at * (WAVE_STOPS.length - 1);
  const i = Math.min(WAVE_STOPS.length - 2, Math.floor(x));
  const f = x - i;
  const [a, b] = [WAVE_STOPS[i]!, WAVE_STOPS[i + 1]!];
  return `rgb(${[0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * f)).join(",")})`;
}

/** The bars' resting height (a fraction of full). */
const WAVE_FLOOR = 0.12;

/**
 * The bar's voice: a row of slim bars in the rim's colours. While listening they follow the
 * microphone (low pitches in the middle, higher ones toward the ends); while TuJie reads or thinks
 * a calm wave travels along them. Without a meter, listening falls back to bars on their own rhythms.
 */
function Wave({
  mode,
  label,
  levels,
}: {
  mode: "listening" | "working";
  label: string;
  levels?: (() => Uint8Array | null) | undefined;
}) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const metered = mode === "listening" && levels !== undefined;

  useEffect(() => {
    if (!metered) return;
    const heights = new Float32Array(WAVE_BARS).fill(WAVE_FLOOR);
    const mid = (WAVE_BARS - 1) / 2;
    let frame = 0;
    const tick = () => {
      const bins = levels();
      for (let i = 0; i < WAVE_BARS; i++) {
        const edge = Math.abs(i - mid) / mid; // 0 in the middle, 1 at the ends
        const band = bins ? (bins[2 + Math.round(edge * 34)] ?? 0) / 255 : 0;
        const target = Math.min(
          1,
          Math.max(WAVE_FLOOR, band ** 1.3 * 1.4 * (0.8 + 0.4 * jitter(i)) * (1 - edge * 0.3)),
        );
        const now = heights[i]!;
        // Rise fast, fall slowly: speech reads as a lively, smooth shape.
        heights[i] = now + (target - now) * (target > now ? 0.55 : 0.15);
        bars.current[i]?.style.setProperty("transform", `scaleY(${heights[i]!.toFixed(3)})`);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [metered, levels]);

  return (
    <div
      role="status"
      aria-label={label}
      title={label}
      style={{
        flex: 1,
        minWidth: 0,
        height: 36,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      {Array.from({ length: WAVE_BARS }, (_, i) => {
        const r = jitter(i);
        return (
          <span
            key={i}
            ref={(el) => {
              bars.current[i] = el;
            }}
            aria-hidden="true"
            style={{
              flex: "0 0 3px",
              height: 28,
              borderRadius: 2,
              background: waveColor(i / (WAVE_BARS - 1)),
              transformOrigin: "center",
              transform: `scaleY(${WAVE_FLOOR})`,
              animation: metered
                ? undefined
                : mode === "listening"
                  ? `tj-voice ${(0.55 + r * 0.7).toFixed(2)}s ease-in-out ${(-r * 1.2).toFixed(2)}s infinite`
                  : `tj-travel 1.8s ease-in-out ${(i * -0.06).toFixed(2)}s infinite`,
            }}
          />
        );
      })}
    </div>
  );
}

/** A fixed pseudo-random 0-1 per bar, so neighbours never move in step. */
function jitter(i: number): number {
  return Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        fontSize: 11.5,
        padding: "3px 8px",
        borderRadius: 999,
        background: bar.accentSoft,
        border: `1px solid ${bar.accentSoftBorder}`,
        color: bar.accentSoftInk,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

interface IconButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  pressed?: boolean;
  live?: boolean;
  disabled?: boolean;
  /** The blue, filled button (send). */
  primary?: boolean;
}

/** A round glass button: a faint steel-blue fill and a ring; steel blue and filled when primary. */
function IconButton({
  label,
  onClick,
  children,
  pressed = false,
  live = false,
  disabled = false,
  primary = false,
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={primary ? "tj-icon tj-primary" : "tj-icon"}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...noDrag,
        width: 36,
        height: 36,
        flex: "0 0 36px",
        display: "grid",
        placeItems: "center",
        boxSizing: "border-box",
        border: primary ? "none" : `1px solid ${bar.controlBorder}`,
        borderRadius: 18,
        background: primary ? bar.accentFill : pressed ? bar.pressed : bar.control,
        boxShadow: primary ? bar.accentGlow : bar.controlSheen,
        color: primary ? bar.accentInk : live ? bar.live : pressed ? bar.ink : bar.muted,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {children}
    </button>
  );
}

const css = document.createElement("style");
css.textContent = `
  .tj-icon { transition: background 120ms ease, color 120ms ease; }
  .tj-deck { display: flex; align-items: center; gap: 0; padding: 0 2px; border-radius: 10px;
    background: rgba(255,255,255,0.05); }
  .tj-deck-count { min-width: 30px; text-align: center; font: 600 12px "Inter", "Microsoft YaHei UI", sans-serif;
    color: rgba(230,234,242,0.85); font-variant-numeric: tabular-nums; }
  .tj-icon:not(:disabled):not(.tj-primary):hover { background: ${bar.hover} !important; color: ${bar.ink} !important; }
  .tj-primary:hover { filter: brightness(1.08); }
  .tj-explain { transition: filter 120ms ease, transform 120ms ease; }
  .tj-explain:hover { filter: brightness(1.12); }
  .tj-explain:active { transform: scale(0.97); }
  input::placeholder { color: ${bar.muted}; }
  @keyframes tj-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  @keyframes tj-glow { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
  @keyframes tj-voice { 0%, 100% { transform: scaleY(0.14); } 50% { transform: scaleY(1); } }
  @keyframes tj-travel { 0%, 100% { transform: scaleY(0.14); opacity: 0.55; } 50% { transform: scaleY(0.62); opacity: 1; } }
  @keyframes tj-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
if (typeof document !== "undefined") document.head.append(css);
