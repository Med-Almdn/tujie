// The toolbar: a slim dark bar docked at the bottom of the screen. The explanation itself is drawn
// on the page (the glass); the bar only says what TuJie is doing and holds the controls: ask,
// example, talk, pause/replay, voice, language, close. Details (the diagram, the source, the
// glossary) open in a sheet above the bar on demand; the window grows upward to show it.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { GlossaryEntry, Language } from "@shared/contracts";
import type { AppConfig } from "@shared/appConfig";
import type { UiLanguage } from "@shared/ipc/channels";
import { t, type MessageKey } from "../i18n";
import type { Reveal } from "../state/conductor";
import type { PanelState } from "../state/panelState";
import { tokens } from "../theme/tokens";
import { GlossaryView } from "../panel/GlossaryView";
import { SourceView } from "../panel/SourceView";
import { SpecView } from "../panel/SpecView";
import { TracePanel } from "../panel/TracePanel";
import logo from "../assets/logo.png";
import { Icon } from "./icons";

export type VoiceStatus = "idle" | "listening" | "transcribing";
export type DetailsTab = "explain" | "source" | "glossary";

/** Window heights (CSS px): the bar alone, and the bar with its details sheet. */
export const BAR_WINDOW_HEIGHT = 92;
export const SHEET_WINDOW_HEIGHT = 600;

const bar = tokens.bar;
const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

export interface ToolbarProps {
  state: PanelState;
  /** Null until the user has chosen (first launch). */
  uiLanguage: UiLanguage | null;
  features: AppConfig["features"];
  voiceOutput: boolean;
  voiceStatus: VoiceStatus;
  highlightedId: string | null;
  sourceRange: [number, number] | null;
  glossary: GlossaryEntry[];
  notice: MessageKey | null;
  demo: boolean;
  glossaryExportStatus: string | null;
  narration: {
    paused: boolean;
    onPauseToggle: () => void;
    onReplay: () => void;
  } | null;
  reveal: Reveal | null;
  onExportGlossary: () => void;
  onHover: (elementId: string | null) => void;
  onTab: (tab: DetailsTab) => void;
  onExample: () => void;
  onAsk: (question: string) => void;
  onMicToggle: () => void;
  onChooseLanguage: (language: UiLanguage) => void;
  onToggleLanguage: () => void;
  onToggleVoice: () => void;
  onHide: () => void;
}

export function Toolbar(props: ToolbarProps) {
  const { state, features } = props;
  const language: Language = props.uiLanguage ?? "zh";
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<DetailsTab>("explain");
  const [question, setQuestion] = useState("");
  const busy = state.status === "waiting" || state.status === "routed" || (state.status === "drawing" && !state.spec);
  const hasExplanation = state.spec !== null;

  // A new answer closes the details: the page is where it is explained.
  useEffect(() => setOpen(false), [state.requestId]);
  useEffect(() => window.tujie.resize(open ? SHEET_WINDOW_HEIGHT : BAR_WINDOW_HEIGHT), [open]);

  const chooseTab = (next: DetailsTab) => {
    setTab(next);
    props.onTab(next);
  };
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
        padding: "14px 16px 16px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        gap: 10,
        fontFamily: bar.font,
        color: bar.ink,
      }}
    >
      {open ? (
        <Sheet {...props} language={language} tab={tab} onTab={chooseTab} onClose={() => setOpen(false)} />
      ) : null}

      <div
        style={
          {
            WebkitAppRegion: "drag",
            height: 60,
            flex: "0 0 60px",
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "0 11px 0 12px",
            borderRadius: bar.radius,
            background: bar.surface,
            border: `1px solid ${bar.border}`,
            boxShadow: `${bar.shadow}, ${bar.sheen}`,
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
          {props.uiLanguage === null ? (
            <Choose onChoose={props.onChooseLanguage} />
          ) : (
            <Middle
              {...props}
              language={language}
              busy={busy}
              hasExplanation={hasExplanation}
              question={question}
              onQuestion={setQuestion}
              onSubmit={submit}
            />
          )}
        </div>

        {props.uiLanguage !== null ? (
          <>
            {props.narration ? (
              <>
                <IconButton
                  label={t(language, props.narration.paused ? "playNarration" : "pauseNarration")}
                  onClick={props.narration.onPauseToggle}
                >
                  <Icon name={props.narration.paused ? "play" : "pause"} />
                </IconButton>
                <IconButton label={t(language, "replayNarration")} onClick={props.narration.onReplay}>
                  <Icon name="replay" />
                </IconButton>
                <Divider />
              </>
            ) : null}
            {features.exampleButton && hasExplanation ? (
              <IconButton label={t(language, "example")} disabled={busy} onClick={props.onExample}>
                <Icon name="bulb" />
              </IconButton>
            ) : null}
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
            {hasExplanation || state.status === "error" ? (
              <IconButton
                label={t(language, open ? "closeDetails" : "details")}
                pressed={open}
                onClick={() => setOpen(!open)}
              >
                <Icon name="details" />
              </IconButton>
            ) : null}
            <Divider />
            {features.voiceOutput ? (
              <IconButton label={t(language, props.voiceOutput ? "mute" : "unmute")} onClick={props.onToggleVoice}>
                <Icon name={props.voiceOutput ? "sound" : "muted"} />
              </IconButton>
            ) : null}
            <TextButton label={t(language, "language")} onClick={props.onToggleLanguage} />
          </>
        ) : null}
        <IconButton label={t(language, "hide")} onClick={props.onHide}>
          <Icon name="close" size={16} />
        </IconButton>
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
        boxShadow: bar.accentGlow,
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

function Choose({ onChoose }: { onChoose: (language: UiLanguage) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <span style={{ color: bar.muted, fontSize: 14, whiteSpace: "nowrap" }}>
        {t("zh", "chooseLanguage")} · {t("en", "chooseLanguage")}
      </span>
      <TextButton label="中文" strong onClick={() => onChoose("zh")} />
      <TextButton label="English" strong onClick={() => onChoose("en")} />
    </div>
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
        fontSize: 14.5,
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

function Divider() {
  return <span style={{ width: 1, height: 20, background: bar.border, margin: "0 3px" }} />;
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

function TextButton({ label, onClick, strong = false }: { label: string; onClick: () => void; strong?: boolean }) {
  return (
    <button
      type="button"
      className="tj-icon"
      onClick={onClick}
      style={{
        ...noDrag,
        height: 34,
        padding: strong ? "0 16px" : "0 10px",
        border: strong ? `1px solid ${bar.controlBorder}` : "none",
        borderRadius: 17,
        background: strong ? bar.control : "transparent",
        color: strong ? bar.ink : bar.muted,
        fontFamily: "inherit",
        fontSize: 13,
        fontWeight: strong ? 600 : 500,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </button>
  );
}

interface SheetProps extends ToolbarProps {
  language: Language;
  tab: DetailsTab;
  onClose: () => void;
}

/** Details on demand, above the bar: the diagram, the source text, the glossary. */
function Sheet(props: SheetProps) {
  const { state, language, features } = props;
  const tabs: { id: DetailsTab; label: MessageKey }[] = [
    { id: "explain", label: "tabExplain" },
    { id: "source", label: "tabSource" },
    ...(features.glossary ? [{ id: "glossary" as const, label: "tabGlossary" as const }] : []),
  ];
  return (
    <section
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        borderRadius: bar.sheetRadius,
        background: bar.sheetSurface,
        border: `1px solid ${bar.border}`,
        boxShadow: `${bar.shadow}, ${bar.sheen}`,
        overflow: "hidden",
        animation: "tj-rise 220ms ease-out both",
      }}
    >
      <nav
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "12px 12px 10px 18px",
        }}
      >
        <span
          style={{
            fontSize: 17,
            fontWeight: 600,
            color: bar.ink,
            letterSpacing: 0.2,
          }}
        >
          {t(language, "details")}
        </span>
        <span style={{ flex: 1 }} />
        <div
          style={{
            display: "flex",
            gap: 2,
            padding: 3,
            borderRadius: 18,
            background: bar.control,
            border: `1px solid ${bar.controlBorder}`,
            boxShadow: bar.controlSheen,
          }}
        >
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={props.tab === id ? "tj-icon tj-primary" : "tj-icon"}
              onClick={() => props.onTab(id)}
              style={{
                height: 28,
                padding: "0 14px",
                border: "none",
                borderRadius: 14,
                background: props.tab === id ? bar.accentFill : "transparent",
                boxShadow: props.tab === id ? bar.accentGlow : "none",
                color: props.tab === id ? bar.accentInk : bar.muted,
                fontFamily: "inherit",
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {t(language, label)}
            </button>
          ))}
        </div>
        <IconButton label={t(language, "closeDetails")} onClick={props.onClose}>
          <Icon name="close" size={15} />
        </IconButton>
      </nav>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflow: "auto",
          margin: "0 12px 12px",
          padding: "14px 18px",
          borderRadius: 20,
          background: bar.sheet,
          border: `1px solid ${bar.sheetBorder}`,
          color: tokens.color.ink,
          fontFamily: tokens.font.family,
        }}
      >
        {props.tab === "explain" && state.spec ? (
          <>
            <h1 style={{ fontSize: tokens.font.size.title, margin: "0 0 4px" }}>{state.spec.title}</h1>
            <p style={{ color: tokens.color.muted, marginTop: 0 }}>{state.spec.summary}</p>
            <SpecView
              spec={state.spec}
              source={state.source}
              highlightedId={props.highlightedId}
              onHover={props.onHover}
              reveal={props.reveal}
            />
          </>
        ) : null}
        {props.tab === "source" ? (
          <SourceView language={language} source={state.source} range={props.sourceRange} />
        ) : null}
        {props.tab === "glossary" ? (
          <GlossaryView
            language={language}
            entries={props.glossary}
            onExport={props.onExportGlossary}
            exportStatus={props.glossaryExportStatus}
          />
        ) : null}
        {state.status === "error" && state.error ? (
          <p role="alert" style={{ color: tokens.color.error }}>
            {t(language, "error")}: {state.error.message}
            {state.error.fallback ? <span> {t(language, "fallbackNote")}</span> : null}
          </p>
        ) : null}
        {features.tracePanel ? <TracePanel language={language} state={state} /> : null}
      </div>
    </section>
  );
}

// Hover states and the small animations, once for the whole bar.
const css = document.createElement("style");
css.textContent = `
  .tj-icon { transition: background 120ms ease, color 120ms ease; }
  .tj-icon:not(:disabled):not(.tj-primary):hover { background: ${bar.hover} !important; color: ${bar.ink} !important; }
  .tj-primary:hover { filter: brightness(1.08); }
  input::placeholder { color: ${bar.muted}; }
  @keyframes tj-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  @keyframes tj-bounce { 0%, 80%, 100% { transform: translateY(0); opacity: 0.5; } 40% { transform: translateY(-4px); opacity: 1; } }
  @keyframes tj-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
  @keyframes tj-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
if (typeof document !== "undefined") document.head.append(css);
