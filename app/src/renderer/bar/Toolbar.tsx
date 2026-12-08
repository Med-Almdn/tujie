// The toolbar: a minimal dark pill docked at the bottom of the screen. The explanation is written
// on the dark board over the screen; the bar only says what TuJie is doing, takes a question, and
// holds the essentials: talk, voice on/off, the explanation's language (Auto by default), close.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { Language } from "@shared/contracts";
import type { AppConfig } from "@shared/appConfig";
import type { ExplainLanguage, UiLanguage } from "@shared/ipc/channels";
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
  /** The interface's language (the explanation's). */
  uiLanguage: UiLanguage;
  /** The explanation's language: auto (the selected text's) or fixed. */
  explainLanguage: ExplainLanguage;
  features: AppConfig["features"];
  voiceOutput: boolean;
  voiceStatus: VoiceStatus;
  notice: MessageKey | null;
  demo: boolean;
  onAsk: (question: string) => void;
  onMicToggle: () => void;
  onCycleLanguage: () => void;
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
          <LanguageChip language={language} value={props.explainLanguage} onClick={props.onCycleLanguage} />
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
  if (props.voiceStatus !== "idle") {
    return <Status tone="live">{t(language, props.voiceStatus === "listening" ? "listening" : "transcribing")}</Status>;
  }
  if (props.busy) {
    const text =
      state.status === "waiting" ? t(language, "waiting") : `${t(language, "routed")} ${state.visualType ?? ""}`;
    return <Status tone="busy">{text}</Status>;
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

/** The explanation's language, small: Auto follows the selected text; a click cycles Auto → 中文 → EN. */
function LanguageChip(props: { language: Language; value: ExplainLanguage; onClick: () => void }) {
  const label = props.value === "zh" ? "中文" : props.value === "en" ? "EN" : t(props.language, "languageAuto");
  return (
    <button
      type="button"
      className="tj-icon"
      aria-label={t(props.language, "explainLanguage")}
      title={t(props.language, "explainLanguage")}
      onClick={props.onClick}
      style={{
        ...noDrag,
        height: 30,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "0 9px 0 13px",
        margin: "0 4px",
        borderRadius: 15,
        border: `1px solid ${bar.chipBorder}`,
        background: bar.chip,
        color: bar.ink,
        font: `${bar.weight} 13px ${bar.font}`,
        letterSpacing: 0.2,
        cursor: "pointer",
      }}
    >
      {label}
      <span style={{ color: bar.muted }}>
        <Icon name="chevron" size={14} />
      </span>
    </button>
  );
}

function Status({ tone, children }: { tone: "busy" | "error" | "muted" | "live"; children: ReactNode }) {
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
      {tone === "live" ? <Dot color={bar.live} /> : null}
      {tone === "error" ? <Dot color={bar.live} still /> : null}
      {tone === "busy" ? <Dots /> : null}
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          ...(tone === "busy"
            ? {
                background: `linear-gradient(90deg, ${bar.muted} 0%, ${bar.ink} 45%, ${bar.muted} 90%)`,
                backgroundSize: "200% 100%",
                WebkitBackgroundClip: "text",
                color: "transparent",
                animation: "tj-shimmer 1.8s linear infinite",
              }
            : {}),
        }}
      >
        {children}
      </span>
    </div>
  );
}

function Dot({ color, still = false }: { color: string; still?: boolean }) {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        background: color,
        flex: "0 0 8px",
        animation: still ? undefined : "tj-breathe 1s ease-in-out infinite",
      }}
    />
  );
}

function Dots() {
  return (
    <span style={{ display: "flex", gap: 4 }} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: 5,
            height: 5,
            borderRadius: 3,
            background: bar.busy,
            animation: `tj-bounce 1.1s ease-in-out ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </span>
  );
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
  .tj-icon:not(:disabled):not(.tj-primary):hover { background: ${bar.hover} !important; color: ${bar.ink} !important; }
  .tj-primary:hover { filter: brightness(1.08); }
  input::placeholder { color: ${bar.muted}; }
  @keyframes tj-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  @keyframes tj-glow { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
  @keyframes tj-bounce { 0%, 80%, 100% { transform: translateY(0); opacity: 0.5; } 40% { transform: translateY(-4px); opacity: 1; } }
  @keyframes tj-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
  @keyframes tj-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
if (typeof document !== "undefined") document.head.append(css);
