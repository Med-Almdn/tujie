// Composition root of the main process: builds the windows and services, then wires hotkeys,
// tray and IPC to them. The explain flow itself lives in explainFlow.ts.
import { join } from "node:path";
import { app, globalShortcut, ipcMain, session } from "electron";
import { config as loadEnv } from "dotenv";
import { appConfig } from "@shared/appConfig";
import { Channels, type AgentInfo, type HighlightRequest, type Settings } from "@shared/ipc/channels";
import { ExplainFlow } from "./explainFlow";
import { Highlighter } from "./highlighter";
import { registerHotkeys } from "./hotkeys";
import { SettingsStore } from "./settings";
import { createTray } from "./tray";
import { WindowsHelper } from "./windowsHelper";
import { createPanelWindow } from "./windows";

loadEnv({ path: join(__dirname, "../../../.env") });

function agentInfo(): AgentInfo {
  const token = process.env.TUJIE_TOKEN;
  if (!token) throw new Error("TUJIE_TOKEN is not set: copy .env.example to .env and fill it in.");
  return { baseUrl: process.env.TUJIE_AGENT_URL ?? appConfig.agent.defaultBaseUrl, token };
}

if (!app.requestSingleInstanceLock()) app.quit();

void app.whenReady().then(() => {
  const settings = new SettingsStore();
  const helper = new WindowsHelper();
  helper.start();
  const highlighter = new Highlighter();
  const panel = createPanelWindow(appConfig.panel);
  const flow = new ExplainFlow({ panel, helper, highlighter, settings, config: appConfig });

  // Only the panel may use the microphone (push-to-talk); every other permission is refused.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media" && webContents === panel.webContents && appConfig.features.voiceInput);
  });

  // IPC: only the panel's own webContents is answered.
  const fromPanel = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => event.sender === panel.webContents;
  ipcMain.handle(Channels.agentInfo, (event) => (fromPanel(event) ? agentInfo() : null));
  ipcMain.handle(Channels.settingsGet, (event) => (fromPanel(event) ? settings.get() : null));
  ipcMain.handle(Channels.settingsSet, (event, patch: Partial<Settings>) => (fromPanel(event) ? settings.set(patch) : null));
  ipcMain.on(Channels.highlightShow, (event, request: HighlightRequest) => {
    if (fromPanel(event) && Array.isArray(request?.boxes)) highlighter.show(request.boxes);
  });
  ipcMain.on(Channels.highlightClear, (event) => fromPanel(event) && highlighter.clear());
  ipcMain.on(Channels.panelHide, (event) => {
    if (!fromPanel(event)) return;
    highlighter.clear();
    panel.hide();
  });

  const tray = createTray(
    {
      explain: () => void flow.run(),
      showPanel: () => panel.show(),
      setLanguage: (language) => settings.set({ language }),
      quit: () => app.quit(),
    },
    () => settings.get().language,
    appConfig.hotkeys.explain,
  );

  settings.onChange((current) => {
    panel.webContents.send(Channels.settingsChanged, current);
    tray.refresh();
  });

  registerHotkeys(appConfig.hotkeys, {
    explain: () => flow.run(),
    talk: () => {
      if (!appConfig.features.voiceInput) return;
      // globalShortcut cannot see key release, so push-to-talk is a toggle: press to start, press to stop.
      if (!panel.isVisible()) panel.show();
      panel.webContents.send(Channels.voiceToggle);
    },
  });

  // First launch: show the panel so the user can choose a language.
  if (settings.get().language === null) panel.once("ready-to-show", () => panel.show());

  app.on("second-instance", () => panel.show());
  app.on("before-quit", () => {
    (globalThis as { tujieQuitting?: boolean }).tujieQuitting = true;
  });
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    helper.stop();
    highlighter.destroy();
  });
});

// The app lives in the tray: closing windows does not quit it.
app.on("window-all-closed", () => undefined);
