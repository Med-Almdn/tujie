// The toolbar: a minimal dark pill docked at the bottom of the screen. The explanation is written
// on the dark board over the screen; the bar only says what TuJie is doing, takes a question, and
// holds the essentials: talk, voice on/off, the explanation's language (Auto by default), close.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
/** Extra window height while the language menu is open above the bar. */
const MENU_ROOM = 150;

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
  /** The microphone's spectrum while listening (0-255 per band), so the bars follow the voice. */
  voiceLevels?: () => Uint8Array | null;
  notice: MessageKey | null;
  demo: boolean;
  onAsk: (question: string) => void;
  onMicToggle: () => void;
  onLanguage: (language: ExplainLanguage) => void;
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
          <LanguageMenu language={language} value={props.explainLanguage} onChoose={props.onLanguage} />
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

const LANGUAGES: ExplainLanguage[] = ["auto", "zh", "en"];

function languageLabel(language: Language, value: ExplainLanguage): string {
  return value === "zh" ? "中文" : value === "en" ? "English" : t(language, "languageAuto");
}

/**
 * The explanation's language: a small chip that opens a menu above the bar. Auto follows the
 * selected text; 中文 and English fix it. The window grows upward while the menu is open.
 */
function LanguageMenu(props: {
  language: Language;
  value: ExplainLanguage;
  onChoose: (value: ExplainLanguage) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const short = props.value === "zh" ? "中文" : props.value === "en" ? "EN" : t(props.language, "languageAuto");

  useEffect(() => {
    if (!open) return;
    window.tujie.resize(BAR_WINDOW_HEIGHT + MENU_ROOM);
    const close = () => setOpen(false);
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", close);
      window.tujie.resize(BAR_WINDOW_HEIGHT);
    };
  }, [open]);

  const choose = (value: ExplainLanguage) => {
    setOpen(false);
    props.onChoose(value);
  };

  return (
    <div ref={root} style={{ position: "relative", ...noDrag }}>
      <button
        type="button"
        className="tj-icon"
        aria-label={t(props.language, "explainLanguage")}
        title={t(props.language, "explainLanguage")}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        style={{
          height: 30,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "0 9px 0 13px",
          margin: "0 4px",
          borderRadius: 15,
          border: `1px solid ${open ? "rgba(255, 255, 255, 0.28)" : bar.chipBorder}`,
          background: open ? bar.hover : bar.chip,
          color: bar.ink,
          font: `${bar.weight} 13px ${bar.font}`,
          letterSpacing: 0.2,
          cursor: "pointer",
        }}
      >
        {short}
        <span
          style={{
            color: bar.muted,
            display: "inline-flex",
            transition: "transform 160ms ease",
            transform: open ? "rotate(180deg)" : "none",
          }}
        >
          <Icon name="chevron" size={14} />
        </span>
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label={t(props.language, "explainLanguage")}
          style={{
            position: "absolute",
            right: 0,
            bottom: "calc(100% + 14px)",
            minWidth: 210,
            padding: 6,
            borderRadius: 16,
            border: "1px solid transparent",
            background: `${bar.surface} padding-box, ${bar.rim} border-box`,
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
            animation: "tj-rise 140ms ease-out",
          }}
        >
          {LANGUAGES.map((value) => {
            const selected = value === props.value;
            return (
              <button
                key={value}
                type="button"
                role="option"
                aria-selected={selected}
                className="tj-option"
                onClick={() => choose(value)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  border: "none",
                  borderRadius: 10,
                  background: selected ? "rgba(255, 255, 255, 0.06)" : "transparent",
                  color: bar.ink,
                  font: `${bar.weight} 13.5px ${bar.font}`,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  {languageLabel(props.language, value)}
                  {value === "auto" ? (
                    <span style={{ display: "block", fontSize: 11.5, color: bar.muted, marginTop: 2 }}>
                      {t(props.language, "languageAutoHint")}
                    </span>
                  ) : null}
                </span>
                <span style={{ width: 16, color: "#16C8F5", display: "inline-flex" }}>
                  {selected ? <Icon name="check" size={16} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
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
  .tj-icon:not(:disabled):not(.tj-primary):hover { background: ${bar.hover} !important; color: ${bar.ink} !important; }
  .tj-primary:hover { filter: brightness(1.08); }
  .tj-option:hover { background: ${bar.hover} !important; }
  input::placeholder { color: ${bar.muted}; }
  @keyframes tj-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  @keyframes tj-glow { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
  @keyframes tj-voice { 0%, 100% { transform: scaleY(0.14); } 50% { transform: scaleY(1); } }
  @keyframes tj-travel { 0%, 100% { transform: scaleY(0.14); opacity: 0.55; } 50% { transform: scaleY(0.62); opacity: 1; } }
  @keyframes tj-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
if (typeof document !== "undefined") document.head.append(css);
