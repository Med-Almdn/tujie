// Composition root of the main process: builds the windows and services, then wires hotkeys,
// tray and IPC to them. The explain flow itself lives in explainFlow.ts.
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, dialog, globalShortcut, ipcMain, screen, session, shell, type BrowserWindow } from "electron";
import { config as loadEnv } from "dotenv";
import { appConfig } from "@shared/appConfig";
import { placeBar, resizeBar } from "@shared/geometry";
import type { GlassScene } from "@shared/glass";
import {
  Channels,
  type AgentInfo,
  type HighlightRequest,
  type HistorySave,
  type StudyQuestion,
  type HomeSection,
  type ModelCheck,
  type Settings,
} from "@shared/ipc/channels";
import { AgentRuntime } from "./agentRuntime";
import { dayFolder, fileNameFor, historyMarkdown } from "@shared/historyMarkdown";
import {
  defaultHistoryDir,
  deleteHistory,
  listHistory,
  readHistory,
  readLesson,
  readVoice,
  saveQuiz,
  threadUpTo,
  writeHistory,
  writeLesson,
} from "./history";
import { earlierLessons, lessonMarkdown, parseLessonRecord } from "@shared/lessonRecord";
import type { VoiceClipData } from "@shared/lessonVoice";
import type { GradeRequest } from "@shared/contracts";
import { gradeAnswer, makeQuiz } from "./quiz";

const isGradeRequest = (v: unknown): v is GradeRequest =>
  !!v &&
  typeof v === "object" &&
  ["prompt", "expected", "answer", "language"].every((k) => typeof (v as Record<string, unknown>)[k] === "string");
import { allowAgentCors } from "./agentCors";
import { listDemos, loadDemo } from "./demo";
import { closeDemoPage, showDemoPage } from "./demoPage";
import { shiftRun } from "@shared/demoRun";
import { ExplainFlow } from "./explainFlow";
import { Board } from "./board";
import { safeSend } from "./safeSend";
import { displayMapOf, physicalToDisplayRect } from "./screenCoords";
import type { BoardClock, BoardContent, BoardIntent } from "@shared/glassBoard";
import { Highlighter } from "./highlighter";
import { registerHotkeys } from "./hotkeys";
import { SettingsStore } from "./settings";
import { boardImages, lessonPdf } from "./lessonExport";
import { createTray } from "./tray";
import { WindowsHelper } from "./windowsHelper";
import { createHomeWindow, createPanelWindow } from "./windows";

/**
 * .env holds TUJIE_TOKEN (shared with the agent). Packaged, it is read from next to the exe
 * (for the portable build, next to the portable .exe the user launched); in dev, from the repo root.
 */
function envPath(): string {
  if (!app.isPackaged) return join(__dirname, "../../../.env");
  const exeDir = process.env.PORTABLE_EXECUTABLE_DIR ?? dirname(process.execPath);
  return join(exeDir, ".env");
}

const env = envPath();
if (existsSync(env)) loadEnv({ path: env });

function agentInfo(): AgentInfo {
  const token = process.env.TUJIE_TOKEN;
  if (!token) throw new Error(`TUJIE_TOKEN is not set: put a .env with TUJIE_TOKEN at ${env}`);
  return { baseUrl: process.env.TUJIE_AGENT_URL ?? appConfig.agent.defaultBaseUrl, token };
}

if (!app.requestSingleInstanceLock()) app.quit();

void app.whenReady().then(() => {
  const settings = new SettingsStore();
  const helper = new WindowsHelper();
  helper.start();
  const panel = createPanelWindow(appConfig.panel);
  /** Shows the bar at the bottom middle of the screen with the mouse (where it always opens). */
  const showPanel = () => {
    if (!panel.isVisible()) {
      const [width, height] = panel.getSize() as [number, number];
      const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      panel.setBounds(placeBar(workArea, { width, height }));
    }
    panel.show();
  };
  // Opening the app shows the bar right away, bottom middle.
  panel.once("ready-to-show", showPanel);
  const highlighter = new Highlighter({
    avoid: () => (panel.isVisible() ? [panel.getBounds()] : []),
    onEscape: () => panel.webContents.send(Channels.glassCleared),
    onDrawing: (on) => panel.webContents.send(Channels.drawChanged, on),
  });
  const flow = new ExplainFlow({ panel, helper, highlighter, settings, config: appConfig });

  // A selection is explained on Ilias's glass board (main/board.ts): a layer over the whole
  // display that draws the answer beside the selection, with its own pill. A typed question gets
  // the lesson board in the highlighter instead.
  const board = new Board({
    onState: (open) => safeSend(panel, Channels.boardState, { open }),
    onClose: () => closeBoard(),
  });
  board.prepare();
  /** The board closes: the panel is told (it stops the voice). */
  const closeBoard = () => {
    if (!board.isOpen()) return;
    safeSend(panel, Channels.boardIntent, { kind: "close" } satisfies BoardIntent);
    board.hide();
    highlighter.clear();
  };
  const boardHotkey = appConfig.hotkeys.explain.replace(/CommandOrControl|CmdOrCtrl|Control/g, "Ctrl");
  const runtime = new AgentRuntime(agentInfo);
  runtime.push(settings.get().model, settings.apiKey());

  // Settings and History: one window, opened from the bar's button or the tray.
  let home: BrowserWindow | null = null;
  const openHome = (section: HomeSection) => {
    if (!home || home.isDestroyed()) {
      home = createHomeWindow();
      home.webContents.once("did-finish-load", () => home?.webContents.send(Channels.homeSection, section));
      home.on("closed", () => (home = null));
      // The window's own maximise button shows maximise or restore.
      const created = home;
      const tell = () => created.webContents.send(Channels.homeMaximized, created.isMaximized());
      created.on("maximize", tell);
      created.on("unmaximize", tell);
      // The bar stays in view above the Home window (the Home page is not a replacement for it).
      const keepBar = () => {
        if (!panel.isVisible()) return;
        panel.setAlwaysOnTop(true, "screen-saver", 1);
        panel.moveTop();
      };
      created.on("show", keepBar);
      created.on("focus", keepBar);
    } else {
      home.webContents.send(Channels.homeSection, section);
      if (home.isMinimized()) home.restore();
      home.show();
      home.focus();
    }
  };
  const historyDir = () => settings.get().historyDir ?? defaultHistoryDir();
  // First run: show Settings once (model, voice, language), then save so it is not shown again.
  if (settings.firstRun) {
    settings.set({});
    openHome("settings");
  }

  // Only the panel may use the microphone (push-to-talk); every other permission is refused.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media" && webContents === panel.webContents && appConfig.features.voiceInput);
  });

  allowAgentCors(session.defaultSession, process.env.TUJIE_AGENT_URL ?? appConfig.agent.defaultBaseUrl);

  // IPC: only the panel's own webContents is answered.
  const fromPanel = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => event.sender === panel.webContents;
  const fromHome = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    home !== null && !home.isDestroyed() && event.sender === home.webContents;
  const trusted = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => fromPanel(event) || fromHome(event);
  ipcMain.handle(Channels.agentInfo, (event) => (fromPanel(event) ? agentInfo() : null));
  ipcMain.handle(Channels.settingsGet, (event) => (trusted(event) ? settings.get() : null));
  ipcMain.handle(Channels.settingsSet, (event, patch: Partial<Settings>) =>
    trusted(event) ? settings.set(patch) : null,
  );
  ipcMain.on(Channels.homeOpen, (event, section: HomeSection) => {
    if (!fromPanel(event)) return;
    openHome(section === "history" || section === "settings" ? section : "home");
  });
  ipcMain.handle(Channels.apiKeySet, (event, key: string | null) =>
    fromHome(event) ? settings.setApiKey(typeof key === "string" ? key : null) : null,
  );
  ipcMain.handle(Channels.modelCheck, (event, check: ModelCheck) =>
    fromHome(event) ? runtime.check(check, settings.apiKey()) : null,
  );
  ipcMain.handle(Channels.historyList, (event) => (fromHome(event) ? listHistory(historyDir()) : []));
  ipcMain.handle(Channels.historyRead, (event, file: string) =>
    fromHome(event) && typeof file === "string" ? readHistory(historyDir(), file) : null,
  );
  ipcMain.handle(Channels.historyDelete, (event, file: string) =>
    fromHome(event) && typeof file === "string" ? deleteHistory(historyDir(), file) : false,
  );
  ipcMain.on(Channels.historySave, (event, entry: HistorySave) => {
    if (!fromPanel(event) || !settings.get().historyEnabled) return;
    if (!entry?.spec || typeof entry.spec.title !== "string" || !Array.isArray(entry.spec.elements)) return;
    try {
      const date = new Date();
      const markdown = historyMarkdown({
        spec: entry.spec,
        source: entry.source ?? null,
        script: Array.isArray(entry.script) ? entry.script : [],
        question: typeof entry.question === "string" ? entry.question : null,
        date,
      });
      writeHistory(historyDir(), dayFolder(date), fileNameFor(entry.spec.title, date), markdown);
      if (home && !home.isDestroyed()) home.webContents.send(Channels.historyChanged);
    } catch (error) {
      console.warn("[history] not saved:", error);
    }
  });
  ipcMain.handle(Channels.quizMake, async (event, file: unknown, fresh: unknown) => {
    if (!fromHome(event) || typeof file !== "string") return { error: "bad request" };
    const record = readLesson(historyDir(), file);
    if (!record) return { error: "no lesson" };
    if (record.quiz && fresh !== true) return { ok: record.quiz };
    const made = await makeQuiz(agentInfo(), record);
    if ("ok" in made) saveQuiz(historyDir(), file, made.ok);
    return made;
  });
  ipcMain.handle(Channels.quizGrade, (event, request: unknown) =>
    fromHome(event) && isGradeRequest(request) ? gradeAnswer(agentInfo(), request) : { error: "bad request" },
  );
  ipcMain.handle(Channels.lessonRead, (event, file: string) =>
    fromHome(event) && typeof file === "string" ? readLesson(historyDir(), file) : null,
  );
  // A board as a PNG, or the lesson as a PDF, saved where the user picks.
  ipcMain.handle(Channels.lessonExport, async (event, file: unknown, format: unknown, index: unknown) => {
    if (!fromHome(event) || !home || typeof file !== "string" || (format !== "png" && format !== "pdf")) return null;
    const record = readLesson(historyDir(), file);
    if (!record) return null;
    const at = typeof index === "number" && index >= 0 && index < record.boards.length ? Math.floor(index) : 0;
    const name = fileNameFor(record.title, new Date(record.date)).replace(/^\d{4} /, "");
    const picked = await dialog.showSaveDialog(home, {
      defaultPath: join(app.getPath("documents"), format === "png" ? `${name} - ${at + 1}.png` : `${name}.pdf`),
      filters: [format === "png" ? { name: "PNG", extensions: ["png"] } : { name: "PDF", extensions: ["pdf"] }],
    });
    if (picked.canceled || !picked.filePath) return null;
    try {
      const data = format === "png" ? (await boardImages(record, [at]))[0]!.toPNG() : await lessonPdf(record);
      writeFileSync(picked.filePath, data);
      return picked.filePath;
    } catch (error) {
      console.warn("[export] failed:", error);
      return null;
    }
  });
  // A follow-up asked on a saved lesson: the panel teaches it on the screen, told of the thread.
  // The Home page: a new question is taught on the screen; "select on screen" starts a selection.
  // The Home window is minimised so the answer (or the page to select from) is in view.
  ipcMain.on(Channels.homeAsk, (event, question: unknown) => {
    if (!fromHome(event) || typeof question !== "string" || !question.trim()) return;
    home?.minimize();
    if (!panel.isVisible()) showPanel();
    panel.webContents.send(Channels.askQuestion, question.trim().slice(0, 500));
  });
  ipcMain.on(Channels.homeExplain, (event) => {
    if (!fromHome(event)) return;
    home?.minimize();
    closeDemoPage();
    closeBoard();
    setTimeout(() => void flow.run(), 250); // after the Home window is out of the way
  });
  ipcMain.on(Channels.studyAsk, (event, file: unknown, question: unknown) => {
    if (!fromHome(event) || typeof file !== "string" || typeof question !== "string" || !question.trim()) return;
    const lessons = threadUpTo(historyDir(), file);
    if (lessons.length === 0) return;
    const study: StudyQuestion = {
      question: question.trim().slice(0, 500),
      thread: lessons[0]!.thread ?? lessons[0]!.id,
      earlier: earlierLessons(lessons),
    };
    if (!panel.isVisible()) showPanel();
    panel.webContents.send(Channels.studyQuestion, study);
  });
  // Each lesson's file, by lesson id: saved again (an answer board was added) in the same file.
  const lessonFiles = new Map<string, string>();
  ipcMain.handle(Channels.lessonVoice, (event, file: unknown, boardId: unknown) =>
    fromHome(event) && typeof file === "string" && typeof boardId === "string"
      ? readVoice(historyDir(), file, boardId)
      : null,
  );
  ipcMain.on(Channels.lessonSave, (event, value: unknown, voice: unknown) => {
    if (!fromPanel(event) || !settings.get().historyEnabled) return;
    const record = parseLessonRecord(value);
    if (!record) return;
    try {
      const date = new Date(record.date);
      const file = writeLesson(
        historyDir(),
        dayFolder(date),
        fileNameFor(record.title, date),
        lessonMarkdown(record),
        record,
        lessonFiles.get(record.id),
        Array.isArray(voice) ? (voice as VoiceClipData[]) : [],
      );
      lessonFiles.set(record.id, file);
      if (home && !home.isDestroyed()) home.webContents.send(Channels.historyChanged);
    } catch (error) {
      console.warn("[history] lesson not saved:", error);
    }
  });
  ipcMain.on(Channels.historyFolder, (event) => {
    if (fromHome(event)) void shell.openPath(historyDir());
  });
  ipcMain.handle(Channels.historyChooseDir, async (event) => {
    if (!fromHome(event) || !home) return settings.get();
    const picked = await dialog.showOpenDialog(home, {
      defaultPath: historyDir(),
      properties: ["openDirectory", "createDirectory"],
    });
    return picked.canceled || !picked.filePaths[0] ? settings.get() : settings.set({ historyDir: picked.filePaths[0] });
  });
  ipcMain.on(Channels.homeClose, (event) => fromHome(event) && home?.close());
  ipcMain.on(Channels.homeMinimize, (event) => fromHome(event) && home?.minimize());
  ipcMain.on(Channels.homeMaximize, (event) => {
    if (!fromHome(event) || !home) return;
    if (home.isMaximized()) home.unmaximize();
    else home.maximize();
  });
  ipcMain.on(Channels.highlightShow, (event, request: HighlightRequest) => {
    if (fromPanel(event) && Array.isArray(request?.boxes)) highlighter.show(request.boxes);
  });
  ipcMain.on(Channels.highlightClear, (event) => fromPanel(event) && highlighter.clearHover());
  ipcMain.on(Channels.glassShow, (event, scene: GlassScene) => {
    if (!fromPanel(event) || !Array.isArray(scene?.selection) || !Array.isArray(scene.notes)) return;
    highlighter.showScene(scene);
    if (scene.board) keepTogether(); // a board appears: the panel moves if the board would not fit
  });
  ipcMain.on(Channels.glassClear, (event) => fromPanel(event) && highlighter.clearScene());
  ipcMain.on(Channels.drawSet, (event, request: { on?: unknown; doneLabel?: unknown }) => {
    if (!fromPanel(event)) return;
    const label = typeof request?.doneLabel === "string" ? request.doneLabel.slice(0, 20) : undefined;
    highlighter.setDrawing(request?.on === true, label);
  });
  ipcMain.on(Channels.inkDone, (event) => highlighter.owns(event.sender) && highlighter.setDrawing(false));
  ipcMain.on(Channels.boardHover, (event, on: unknown) => {
    if (highlighter.owns(event.sender)) highlighter.setButtonHover(on === true);
  });
  ipcMain.on(Channels.boardNav, (event, index: unknown) => {
    if (!highlighter.owns(event.sender) || typeof index !== "number" || !Number.isInteger(index) || index < 0) return;
    panel.webContents.send(Channels.boardGo, index);
  });
  // The board's own close button: like Esc (the panel stops the voice and the lesson).
  ipcMain.on(Channels.boardClose, (event) => {
    if (!highlighter.owns(event.sender)) return;
    highlighter.clear();
    panel.webContents.send(Channels.glassCleared);
  });
  // The panel and the board are one piece: the panel stops where the board would leave the screen
  // (dragging it drags the board), and a board made bigger moves the panel if it must.
  const keepTogether = () => {
    const bounds = panel.getBounds();
    const kept = highlighter.keepPanel(bounds);
    if (kept.x !== bounds.x || kept.y !== bounds.y) panel.setBounds(kept);
  };
  ipcMain.on(Channels.boardSize, (event) => {
    if (!highlighter.owns(event.sender)) return;
    highlighter.toggleCompact();
    keepTogether();
  });
  panel.on("will-move", (event, bounds) => {
    const kept = highlighter.keepPanel(bounds);
    if (kept.x === bounds.x && kept.y === bounds.y) return;
    event.preventDefault();
    panel.setBounds(kept);
  });
  // The board is against the panel: when the panel moves, it goes with it.
  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  panel.on("move", () => {
    if (moveTimer) return;
    moveTimer = setTimeout(() => {
      moveTimer = null;
      highlighter.refresh();
    }, 16);
  });
  ipcMain.on(Channels.boardPause, (event) => {
    if (highlighter.owns(event.sender)) panel.webContents.send(Channels.boardToggle);
  });
  ipcMain.on(Channels.panelResize, (event, height: number) => {
    if (!fromPanel(event) || typeof height !== "number" || !Number.isFinite(height)) return;
    const { workArea } = screen.getDisplayMatching(panel.getBounds());
    panel.setBounds(resizeBar(panel.getBounds(), height, workArea));
  });
  ipcMain.on(Channels.panelHide, (event) => {
    if (!fromPanel(event)) return;
    highlighter.clear();
    closeDemoPage();
    panel.hide();
  });

  // Demo mode: replay a recorded drawing with no agent; the toolbar docks at the bottom as usual.
  // A recording (a whole live run, with voice) also shows its page.
  const playDemo = (name: string) => {
    const loaded = loadDemo(name);
    if (!loaded) return;
    closeDemoPage();
    highlighter.clear();
    let replay = loaded.replay;
    const [width, height] = panel.getSize() as [number, number];
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    if (loaded.page) {
      const shown = showDemoPage(loaded.page, "Sample page · TuJie demo (recorded, offline)");
      replay = shiftRun(replay, shown.origin.x, shown.origin.y);
      highlighter.setInk(shown.display.id, shown.ink);
    }
    panel.setBounds(placeBar(workArea, { width, height }));
    const send = () => {
      panel.webContents.send(Channels.demoReplay, replay);
      panel.show();
    };
    if (panel.webContents.isLoading()) panel.webContents.once("did-finish-load", send);
    else send();
  };

  // The selection's board: the panel opens it over the selection, streams the answer and the
  // clock to it, and hears back what the user asks on it.
  ipcMain.on(Channels.boardOpen, (event, rect: unknown) => {
    if (!fromPanel(event) || !Array.isArray(rect) || rect.length !== 4) return;
    if (!rect.every((n) => typeof n === "number" && Number.isFinite(n))) return;
    const selection = rect as [number, number, number, number];
    const { display } = physicalToDisplayRect(selection);
    board.show({
      bounds: { ...display.bounds },
      workArea: { ...display.workArea },
      hotkey: boardHotkey,
      display: displayMapOf(display),
      backdrop: { blur: null, sharp: null, paper: "transparent" },
      selection,
      demo: false,
      ink: highlighter.inkOf(display.id),
    });
    // The bar is the app's one panel: it stays, above the board.
    panel.setAlwaysOnTop(true, "screen-saver", 1);
    if (panel.isVisible()) panel.moveTop();
  });
  ipcMain.on(Channels.boardShown, (event, shown: unknown) => {
    if (!fromPanel(event)) return;
    if (shown === true) {
      board.reshow();
      panel.setAlwaysOnTop(true, "screen-saver", 1);
      if (panel.isVisible()) panel.moveTop();
    } else if (board.isOpen()) {
      board.hide();
      highlighter.clear();
    }
  });
  ipcMain.on(Channels.boardContent, (event, content: BoardContent) => {
    if (fromPanel(event) && content && typeof content === "object") board.sendContent(content);
  });
  ipcMain.on(Channels.boardClock, (event, clock: BoardClock) => {
    if (fromPanel(event) && typeof clock?.ms === "number") board.sendClock(clock);
  });
  ipcMain.on(Channels.boardHit, (event, on: unknown) => {
    if (board.isBoard(event.sender)) board.setInteractive(on === true);
  });
  ipcMain.on(Channels.boardIntent, (event, intent: BoardIntent) => {
    if (!board.isBoard(event.sender) || typeof intent?.kind !== "string") return;
    if (intent.kind === "close") return closeBoard();
    if (intent.kind === "fit") return intent.bounds && typeof intent.bounds === "object" ? board.fit(intent.bounds) : undefined;
    safeSend(panel, Channels.boardIntent, intent);
  });

  const tray = createTray(
    {
      explain: () => {
        closeDemoPage();
        closeBoard();
        void flow.run();
      },
      showPanel,
      hidePanel: () => {
        // Tell the panel too (as Esc does), or it would draw the board again as the answer goes on.
        panel.webContents.send(Channels.glassCleared);
        closeBoard();
        highlighter.clear();
        closeDemoPage();
        panel.hide();
      },
      demos: listDemos(),
      playDemo,
      setLanguage: (language) => settings.set({ language }),
      openHome: (section) => openHome(section),
      quit: () => app.quit(),
    },
    () => settings.get().language,
    appConfig.hotkeys.explain,
  );

  let lastModel = JSON.stringify(settings.get().model) + settings.get().apiKey.hint;
  settings.onChange((current) => {
    panel.webContents.send(Channels.settingsChanged, current);
    if (home && !home.isDestroyed()) home.webContents.send(Channels.settingsChanged, current);
    tray.refresh();
    const model = JSON.stringify(current.model) + current.apiKey.hint;
    if (model !== lastModel) {
      lastModel = model;
      runtime.push(current.model, settings.apiKey());
    }
  });

  registerHotkeys(appConfig.hotkeys, {
    explain: () => {
      closeDemoPage();
      return flow.run();
    },
    talk: () => {
      if (!appConfig.features.voiceInput) return;
      // globalShortcut cannot see key release, so push-to-talk is a toggle: press to start, press to stop.
      if (!panel.isVisible()) showPanel();
      panel.webContents.send(Channels.voiceToggle);
    },
  });

  // `--demo=flow_attention.json` (or TUJIE_DEMO) opens straight into a recorded drawing:
  // handy as a presenter's desktop shortcut when the network is gone.
  const startDemo = process.argv.find((arg) => arg.startsWith("--demo="))?.slice(7) ?? process.env.TUJIE_DEMO;
  if (startDemo) panel.webContents.once("did-finish-load", () => setTimeout(() => playDemo(startDemo), 300));

  app.on("second-instance", showPanel);
  app.on("before-quit", () => {
    (globalThis as { tujieQuitting?: boolean }).tujieQuitting = true;
  });
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    helper.stop();
    highlighter.destroy();
    board.destroy();
  });
});

// The app lives in the tray: closing windows does not quit it.
app.on("window-all-closed", () => undefined);
