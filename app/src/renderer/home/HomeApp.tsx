// The Home window: a sidebar (new selection, search, recent explanations, settings) beside the
// page, in the bar's look; frameless, with its own window buttons.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { HistoryEntry, HomeSection, Settings, UiLanguage } from "@shared/ipc/channels";
import { appConfig } from "@shared/appConfig";
import logo from "../assets/logo.png";
import { t } from "../i18n";
import { HistoryView } from "./HistoryView";
import { SettingsView } from "./SettingsView";
import { StartView } from "./StartView";
import { latestByTitle } from "./threads";
import { ui } from "./ui";

const systemLanguage = (): UiLanguage => (navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en");
const keys = (accelerator: string) => accelerator.replace(/CommandOrControl|CmdOrCtrl|Control/g, "Ctrl");
const SIDEBAR = 260;

type Day = "today" | "yesterday" | "earlier";
function dayOf(iso: string): Day {
  const date = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (date >= start) return "today";
  start.setDate(start.getDate() - 1);
  return date >= start ? "yesterday" : "earlier";
}
const DAY_LABEL: Record<Day, { en: string; zh: string }> = {
  today: { en: "Today", zh: "今天" },
  yesterday: { en: "Yesterday", zh: "昨天" },
  earlier: { en: "Earlier", zh: "更早" },
};

export function HomeApp() {
  const bridge = window.tujieHome;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [section, setSection] = useState<HomeSection>("home");
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [search, setSearch] = useState("");
  const [openFile, setOpenFile] = useState<{ file: string; at: number } | null>(null);
  const [maximized, setMaximized] = useState(false);
  useEffect(() => bridge.onMaximized(setMaximized), [bridge]);

  useEffect(() => {
    void bridge.getSettings().then(setSettings);
    const load = () => void bridge.listHistory().then(setEntries);
    load();
    const offSettings = bridge.onSettingsChanged(setSettings);
    const offSection = bridge.onShowSection(setSection);
    const offHistory = bridge.onHistoryChanged(load);
    return () => {
      offSettings();
      offSection();
      offHistory();
    };
  }, [bridge]);

  const recent = useMemo(() => {
    const q = search.trim().toLowerCase();
    const listed = latestByTitle(entries);
    return q ? listed.filter((e) => `${e.title} ${e.question ?? ""} ${e.excerpt}`.toLowerCase().includes(q)) : listed;
  }, [entries, search]);

  if (!settings) return null;
  const lang = settings.language ?? systemLanguage();
  const zh = lang === "zh";
  const openEntry = (file: string) => {
    setOpenFile({ file, at: Date.now() });
    setSection("history");
  };
  let lastDay: Day | null = null;

  return (
    <div style={{ display: "flex", height: "100vh", background: "#08090F" }}>
      {/* ---- the sidebar ---- */}
      <nav
        style={{
          width: SIDEBAR,
          flex: `0 0 ${SIDEBAR}px`,
          display: "flex",
          flexDirection: "column",
          background: "#0E0F17",
          borderRight: `1px solid ${ui.line}`,
          minHeight: 0,
        }}
      >
        <div
          style={
            {
              WebkitAppRegion: "drag",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "18px 18px 16px",
            } as React.CSSProperties
          }
        >
          <img src={logo} alt="" width={26} height={26} style={{ borderRadius: 7 }} />
          <span style={{ fontWeight: 650, fontSize: 16, letterSpacing: 0.1 }}>TuJie</span>
          <span
            style={{
              marginLeft: 2,
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: 0.4,
              padding: "2px 6px",
              borderRadius: 5,
              color: ui.faint,
              border: `1px solid ${ui.line}`,
            }}
          >
            BETA
          </span>
        </div>

        <div style={{ padding: "0 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            type="button"
            className="h-btn"
            onClick={() => bridge.explainOnScreen()}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              height: 40,
              padding: "0 8px 0 12px",
              borderRadius: 10,
              cursor: "pointer",
              color: ui.ink,
              font: `500 13.5px ${ui.font}`,
              background: "rgba(255,255,255,0.05)",
              border: `1px solid ${ui.line}`,
            }}
          >
            <Svg d="M12 5v14 M5 12h14" size={16} />
            <span style={{ flex: 1, textAlign: "left", whiteSpace: "nowrap" }}>{zh ? "框选讲解" : "New selection"}</span>
            <span style={{ fontSize: 10.5, whiteSpace: "nowrap", color: ui.faint }}>{keys(appConfig.hotkeys.explain)}</span>
          </button>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              height: 36,
              padding: "0 12px",
              borderRadius: 10,
              color: ui.faint,
            }}
            className="h-search"
          >
            <Svg d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4" size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={zh ? "搜索" : "Search"}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", color: ui.ink, font: `400 13px ${ui.font}` }}
            />
          </label>
          <NavItem active={section === "home"} onClick={() => setSection("home")} icon={HOME}>
            {t(lang, "homeOpen")}
          </NavItem>
        </div>

        <div className="h-scroll" style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "14px 12px 8px" }}>
          {recent.length === 0 ? (
            <div style={{ padding: "4px 10px", fontSize: 12.5, color: ui.faint, lineHeight: 1.5 }}>
              {search.trim() ? (zh ? "没有找到。" : "Nothing found.") : zh ? "讲解过的内容会出现在这里。" : "Your explanations will appear here."}
            </div>
          ) : (
            recent.map((entry) => {
              const day = dayOf(entry.date);
              const header = day !== lastDay ? DAY_LABEL[day][lang] : null;
              lastDay = day;
              const active = section === "history" && openFile?.file === entry.file;
              return (
                <div key={entry.file}>
                  {header ? (
                    <div style={{ padding: "12px 10px 6px", fontSize: 11, fontWeight: 600, color: ui.faint }}>{header}</div>
                  ) : null}
                  <button
                    type="button"
                    className="h-nav"
                    title={entry.question ?? entry.title}
                    onClick={() => openEntry(entry.file)}
                    style={{
                      width: "100%",
                      display: "block",
                      height: 32,
                      padding: "0 10px",
                      borderRadius: 8,
                      border: "none",
                      cursor: "pointer",
                      background: active ? "rgba(255,255,255,0.07)" : "transparent",
                      color: active ? ui.ink : "rgba(214, 219, 232, 0.78)",
                      font: `400 13px/32px ${ui.font}`,
                      textAlign: "left",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entry.title}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Settings */}
        <button
          type="button"
          className="h-nav"
          onClick={() => setSection("settings")}
          style={{
            margin: 12,
            padding: "10px 12px",
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            gap: 12,
            cursor: "pointer",
            textAlign: "left",
            border: `1px solid ${section === "settings" ? ui.lineStrong : ui.line}`,
            background: section === "settings" ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.02)",
            color: ui.ink,
            font: `400 13px ${ui.font}`,
          }}
        >
          <span style={{ color: section === "settings" ? ui.ink : ui.muted, display: "grid" }}>
            <Svg d={GEAR} size={17} />
          </span>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 500 }}>{t(lang, "homeSettings")}</span>
        </button>
      </nav>

      {/* ---- the page ---- */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
        <TopBar lang={lang} maximized={maximized} title={null} />
        <main style={{ flex: 1, minHeight: 0, overflow: section === "settings" ? "auto" : "hidden" }}>
          {section === "home" ? (
            <StartView language={lang} settings={settings} onSettings={setSettings} />
          ) : section === "settings" ? (
            <div style={{ padding: "12px 40px 48px", maxWidth: 760, margin: "0 auto" }}>
              <SettingsView settings={settings} language={lang} onSettings={setSettings} />
            </div>
          ) : (
            <HistoryView language={lang} openFile={openFile} hideList />
          )}
        </main>
      </div>
    </div>
  );
}

function TopBar({ lang, title, maximized }: { lang: UiLanguage; title: string | null; maximized: boolean }) {
  const bridge = window.tujieHome;
  return (
    <div
      style={
        {
          WebkitAppRegion: "drag",
          height: 48,
          flex: "0 0 48px",
          display: "flex",
          alignItems: "center",
          gap: 2,
          padding: "0 6px 0 40px",
          position: "relative",
          zIndex: 1,
        } as React.CSSProperties
      }
    >
      {title ? <span style={{ fontWeight: 600, fontSize: 15 }}>{title}</span> : null}
      <span style={{ flex: 1 }} />
      <WinButton label={t(lang, "homeMinimize")} onClick={() => bridge.minimize()}>
        <path d="M6 12h12" />
      </WinButton>
      <WinButton label={t(lang, maximized ? "homeRestore" : "homeMaximize")} onClick={() => bridge.toggleMaximize()}>
        {maximized ? <path d="M9 9V6.5h8.5V15H15 M6.5 9H15v8.5H6.5z" /> : <path d="M7 7h10v10H7z" />}
      </WinButton>
      <WinButton label={t(lang, "homeClose")} onClick={() => bridge.close()} danger>
        <path d="M7 7l10 10 M17 7L7 17" />
      </WinButton>
    </div>
  );
}

function WinButton(props: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      className={props.danger ? "h-btn h-close" : "h-btn"}
      title={props.label}
      aria-label={props.label}
      onClick={props.onClick}
      style={
        {
          WebkitAppRegion: "no-drag",
          width: 42,
          height: 32,
          display: "grid",
          placeItems: "center",
          border: "none",
          borderRadius: 7,
          background: "transparent",
          color: ui.muted,
          cursor: "pointer",
        } as React.CSSProperties
      }
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
        {props.children}
      </svg>
    </button>
  );
}

function Svg({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const HOME = "M4 11l8-7 8 7 M6 9.5V20h4.5v-5.5h3V20H18V9.5";
const GEAR =
  "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z";

function NavItem(props: { active: boolean; onClick: () => void; icon: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="h-nav"
      onClick={props.onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        height: 36,
        padding: "0 12px",
        borderRadius: 10,
        border: "none",
        cursor: "pointer",
        font: `500 13.5px ${ui.font}`,
        color: props.active ? "#fff" : ui.muted,
        background: props.active ? "rgba(255, 255, 255, 0.07)" : "transparent",
        textAlign: "left",
      }}
    >
      <Svg d={props.icon} size={16} />
      {props.children}
    </button>
  );
}
