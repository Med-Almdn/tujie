// The Home window's small kit: cards, rows, toggles, segmented choices and buttons, in the bar's
// look (navy #0B0F1A, Inter, the neon rim as the accent).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export const ui = {
  bg: "#0B0F1A",
  panel: "#111726",
  raised: "#161D2E",
  line: "rgba(255, 255, 255, 0.08)",
  lineStrong: "rgba(255, 255, 255, 0.16)",
  ink: "#EEF1F6",
  muted: "rgba(206, 212, 224, 0.68)",
  faint: "rgba(206, 212, 224, 0.42)",
  cyan: "#16C8F5",
  rim: "linear-gradient(100deg, #16C8F5 0%, #3478F6 25%, #7048EF 50%, #A43CE0 75%, #E34BCB 100%)",
  ok: "#4ADE9B",
  error: "#FF7A93",
  font: '"Inter", "Microsoft YaHei UI", system-ui, sans-serif',
};

const css = document.createElement("style");
css.textContent = `
  * { box-sizing: border-box; }
  body { font-family: ${ui.font}; color: ${ui.ink}; -webkit-font-smoothing: antialiased; }
  ::selection { background: rgba(52, 120, 246, 0.45); }
  ::-webkit-scrollbar { width: 10px; height: 10px; }
  ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.10); border-radius: 5px; border: 2px solid transparent; background-clip: padding-box; }
  ::-webkit-scrollbar-thumb:hover { background-color: rgba(255,255,255,0.18); }
  .h-btn { transition: background 120ms ease, border-color 120ms ease, filter 120ms ease, transform 100ms ease; }
  .h-btn:hover:not(:disabled) { background: rgba(255,255,255,0.08); }
  .h-btn.primary:hover:not(:disabled) { filter: brightness(1.1); background: ${ui.rim}; }
  .h-btn:active:not(:disabled) { transform: scale(0.98); }
  .h-input { transition: border-color 120ms ease, background 120ms ease; }
  .h-input:focus { border-color: rgba(139, 108, 255, 0.6) !important; background: rgba(0,0,0,0.35) !important; outline: none; box-shadow: 0 0 0 3px rgba(112,72,239,0.14); }
  .h-nav { transition: background 120ms ease, color 120ms ease; }
  .h-nav:hover { background: rgba(255,255,255,0.05); color: ${ui.ink}; }
  .h-row { transition: background 120ms ease; }
  .h-card { transition: border-color 140ms ease, background 140ms ease, transform 140ms ease; }
  .h-card:hover { border-color: rgba(255,255,255,0.16) !important; background: rgba(255,255,255,0.05) !important; transform: translateY(-1px); }
  .h-search { transition: background 120ms ease; }
  .h-search:hover, .h-search:focus-within { background: rgba(255,255,255,0.04); }
  .h-close:hover:not(:disabled) { background: #C42B1C !important; color: #fff !important; }
  .h-composer { transition: border-color 160ms ease, box-shadow 160ms ease; }
  .h-composer:focus-within { border-color: rgba(139, 108, 255, 0.55) !important; box-shadow: 0 24px 70px rgba(10, 6, 30, 0.55), 0 0 0 4px rgba(112, 72, 239, 0.12) !important; }
  .h-scroll::-webkit-scrollbar { width: 6px; }
  .h-scroll::-webkit-scrollbar-thumb { border: none; background: rgba(255,255,255,0.08); }
  .h-grouprow + .h-grouprow { border-top: 1px solid rgba(255,255,255,0.06); }
  .h-row:hover { background: rgba(255,255,255,0.04); }
  @keyframes h-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .h-fade { animation: h-in 180ms ease-out both; }
`;
document.head.append(css);

export function Group(props: { label: string; children: ReactNode }) {
  return (
    <section className="h-fade" style={{ marginBottom: 28 }}>
      <h2 style={{ margin: "0 0 10px 4px", fontSize: 11.5, fontWeight: 600, letterSpacing: 0.8, color: ui.faint, textTransform: "uppercase" }}>
        {props.label}
      </h2>
      <div className="h-group" style={{ borderRadius: 14, border: `1px solid ${ui.line}`, background: "rgba(255,255,255,0.025)" }}>
        {props.children}
      </div>
    </section>
  );
}

/** One setting: its name and a line about it on the left, its control on the right; `below`
 * holds what opens under it (the fields of the chosen model). */
export function Row(props: { title: string; hint?: ReactNode; control?: ReactNode; below?: ReactNode }) {
  return (
    <div className="h-grouprow" style={{ padding: "16px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: ui.ink }}>{props.title}</div>
          {props.hint ? <div style={{ fontSize: 12.5, color: ui.faint, marginTop: 3, lineHeight: 1.45 }}>{props.hint}</div> : null}
        </div>
        {props.control ? <div style={{ flex: "0 0 auto" }}>{props.control}</div> : null}
      </div>
      {props.below ? <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 14 }}>{props.below}</div> : null}
    </div>
  );
}

/** The switch alone (a Row holds its label). */
export function Switch(props: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      onClick={() => props.onChange(!props.on)}
      style={{
        width: 38,
        height: 22,
        borderRadius: 11,
        padding: 2,
        border: "none",
        cursor: "pointer",
        background: props.on ? "#7B5CFF" : "rgba(255,255,255,0.14)",
        transition: "background 160ms ease",
        display: "block",
      }}
    >
      <span
        style={{
          display: "block",
          width: 18,
          height: 18,
          borderRadius: 9,
          background: "#fff",
          boxShadow: "0 1px 3px rgba(0,0,0,0.35)",
          transform: props.on ? "translateX(16px)" : "none",
          transition: "transform 160ms ease",
        }}
      />
    </button>
  );
}

export function Field(props: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12.5, color: ui.muted, fontWeight: 500 }}>{props.label}</span>
      {props.children}
      {props.hint ? <span style={{ fontSize: 12, color: ui.faint }}>{props.hint}</span> : null}
    </label>
  );
}

export const inputStyle: CSSProperties = {
  height: 36,
  padding: "0 12px",
  borderRadius: 9,
  border: `1px solid ${ui.line}`,
  background: "rgba(0,0,0,0.25)",
  color: ui.ink,
  font: `400 14px ${ui.font}`,
  width: "100%",
};

export function Input(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "password";
  mono?: boolean;
}) {
  return (
    <input
      className="h-input"
      type={props.type ?? "text"}
      value={props.value}
      placeholder={props.placeholder}
      spellCheck={false}
      onChange={(event) => props.onChange(event.target.value)}
      style={{ ...inputStyle, fontFamily: props.mono ? "Consolas, monospace" : ui.font }}
    />
  );
}

/** A dropdown in the app's look (the system's own list is bright and cuts long names). Arrow
 * keys move, Enter picks, Esc or a click outside closes. */
export function Select(props: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const current = props.options.find((o) => o.value === props.value);
  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, props.options.findIndex((o) => o.value === props.value)));
    const outside = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", outside);
    return () => window.removeEventListener("mousedown", outside);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [open]);
  const pick = (value: string) => {
    props.onChange(value);
    setOpen(false);
  };
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button
        type="button"
        className="h-input"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "Escape") return setOpen(false);
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) return setOpen(true);
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((a) => (a + step + props.options.length) % props.options.length);
          }
          if (event.key === "Enter" && open) {
            event.preventDefault();
            const option = props.options[active];
            if (option) pick(option.value);
          }
        }}
        style={{
          ...inputStyle,
          display: "flex",
          alignItems: "center",
          gap: 8,
          cursor: "pointer",
          textAlign: "left",
          borderColor: open ? "rgba(139, 108, 255, 0.6)" : undefined,
        }}
      >
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {current?.label ?? ""}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ color: ui.faint, transform: open ? "rotate(180deg)" : "none", transition: "transform 140ms ease", flex: "0 0 auto" }}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <div
          role="listbox"
          className="h-fade"
          style={{
            position: "absolute",
            zIndex: 20,
            top: "calc(100% + 6px)",
            left: 0,
            minWidth: "100%",
            width: "max-content",
            maxWidth: 360,
            maxHeight: 280,
            overflowY: "auto",
            padding: 5,
            borderRadius: 11,
            background: "#151726",
            border: `1px solid ${ui.lineStrong}`,
            boxShadow: "0 18px 50px rgba(0, 0, 0, 0.55)",
          }}
        >
          {props.options.map((o, index) => {
            const chosen = o.value === props.value;
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={chosen}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(o.value)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  height: 34,
                  padding: "0 10px",
                  borderRadius: 7,
                  border: "none",
                  cursor: "pointer",
                  textAlign: "left",
                  whiteSpace: "nowrap",
                  font: `400 13.5px ${ui.font}`,
                  color: chosen ? "#fff" : "rgba(222, 226, 236, 0.85)",
                  background: index === active ? "rgba(255,255,255,0.07)" : "transparent",
                }}
              >
                <span style={{ flex: 1 }}>{o.label}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9D85FF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ visibility: chosen ? "visible" : "hidden" }}>
                  <path d="M5 12.5l4.5 4.5L19 7" />
                </svg>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      style={{
        display: "inline-flex",
        padding: 3,
        gap: 2,
        borderRadius: 10,
        background: "rgba(0,0,0,0.28)",
        border: `1px solid ${ui.line}`,
        alignSelf: "flex-start",
      }}
    >
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            className="h-btn"
            onClick={() => props.onChange(o.value)}
            style={{
              height: 28,
              padding: "0 12px",
              borderRadius: 7,
              border: "none",
              cursor: "pointer",
              font: `500 12.5px ${ui.font}`,
              color: on ? "#fff" : ui.muted,
              background: on ? "rgba(255,255,255,0.12)" : "transparent",
              boxShadow: on ? "0 1px 2px rgba(0,0,0,0.3)" : "none",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Button(props: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={props.primary ? "h-btn primary" : "h-btn"}
      disabled={props.disabled}
      onClick={props.onClick}
      style={{
        height: 32,
        padding: "0 14px",
        borderRadius: 8,
        border: props.primary ? "none" : `1px solid ${ui.lineStrong}`,
        background: props.primary ? ui.rim : "transparent",
        color: props.danger ? ui.error : "#fff",
        font: `500 13px ${ui.font}`,
        cursor: props.disabled ? "default" : "pointer",
        opacity: props.disabled ? 0.45 : 1,
        whiteSpace: "nowrap",
      }}
    >
      {props.children}
    </button>
  );
}
