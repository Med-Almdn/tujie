// One preload for every TuJie window. Sandboxed preloads must be a single file (they cannot load
// chunks), so the four bridges live here and each window gets only its own, chosen by the
// --tujie-window argument that windows.ts passes. Main still checks every IPC sender.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { BoardClock, BoardContent, BoardInit, BoardIntent, BoardState } from "@shared/glassBoard";
import type { Rect } from "@shared/geometry";
import {
  Channels,
  type BoardBridge,
  type DemoReplay,
  type ExportBridge,
  type HighlightDraw,
  type HighlighterBridge,
  type HomeBridge,
  type HomeSection,
  type InkMode,
  type OverlayBridge,
  type OverlayInit,
  type PanelBridge,
  type SelectionCaptured,
  type Settings,
  type StudyQuestion,
  type WindowKind,
} from "@shared/ipc/channels";

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const panel: PanelBridge = {
  getAgentInfo: () => ipcRenderer.invoke(Channels.agentInfo),
  getSettings: () => ipcRenderer.invoke(Channels.settingsGet),
  setSettings: (patch) => ipcRenderer.invoke(Channels.settingsSet, patch),
  showHighlight: (request) => ipcRenderer.send(Channels.highlightShow, request),
  clearHighlight: () => ipcRenderer.send(Channels.highlightClear),
  showGlass: (scene) => ipcRenderer.send(Channels.glassShow, scene),
  clearGlass: () => ipcRenderer.send(Channels.glassClear),
  hide: () => ipcRenderer.send(Channels.panelHide),
  openHome: (section) => ipcRenderer.send(Channels.homeOpen, section ?? "settings"),
  saveHistory: (entry) => ipcRenderer.send(Channels.historySave, entry),
  saveLesson: (record, voice) => ipcRenderer.send(Channels.lessonSave, record, voice),
  setDrawing: (on, doneLabel) => ipcRenderer.send(Channels.drawSet, { on, doneLabel }),
  onDrawingChanged: (callback) => subscribe<boolean>(Channels.drawChanged, callback),
  onBoardGo: (callback) => subscribe<number>(Channels.boardGo, callback),
  onBoardToggle: (callback) => subscribe<void>(Channels.boardToggle, () => callback()),
  onStudyQuestion: (callback) => subscribe<StudyQuestion>(Channels.studyQuestion, callback),
  onAskQuestion: (callback) => subscribe<string>(Channels.askQuestion, callback),
  resize: (height) => ipcRenderer.send(Channels.panelResize, height),
  onSelection: (callback) => subscribe<SelectionCaptured>(Channels.selectionCaptured, callback),
  onVoiceToggle: (callback) => subscribe<void>(Channels.voiceToggle, () => callback()),
  onSettingsChanged: (callback) => subscribe<Settings>(Channels.settingsChanged, callback),
  onDemo: (callback) => subscribe<DemoReplay>(Channels.demoReplay, callback),
  onGlassCleared: (callback) => subscribe<void>(Channels.glassCleared, () => callback()),
  openBoard: (screenRect) => ipcRenderer.send(Channels.boardOpen, screenRect),
  showBoard: (shown) => ipcRenderer.send(Channels.boardShown, shown === true),
  sendBoardContent: (content) => ipcRenderer.send(Channels.boardContent, content),
  sendBoardClock: (clock) => ipcRenderer.send(Channels.boardClock, clock),
  onBoardIntent: (callback) => subscribe<BoardIntent>(Channels.boardIntent, callback),
  onBoardState: (callback) => subscribe<BoardState>(Channels.boardState, callback),
};

const board: BoardBridge = {
  onInit: (callback) => subscribe<BoardInit | null>(Channels.boardInit, callback),
  onBounds: (callback) => subscribe<Rect>(Channels.boardBounds, callback),
  onContent: (callback) => subscribe<BoardContent>(Channels.boardContent, callback),
  onClock: (callback) => subscribe<BoardClock>(Channels.boardClock, callback),
  intent: (intent) => ipcRenderer.send(Channels.boardIntent, intent),
  setInteractive: (on) => ipcRenderer.send(Channels.boardHit, on === true),
};

const overlay: OverlayBridge = {
  onInit: (callback) => subscribe<OverlayInit>(Channels.overlayInit, callback),
  done: (rect) => ipcRenderer.send(Channels.overlayDone, rect),
};

const highlighter: HighlighterBridge = {
  onDraw: (callback) => subscribe<HighlightDraw>(Channels.highlightDraw, callback),
  onInkMode: (callback) => subscribe<InkMode>(Channels.inkMode, callback),
  onInkClear: (callback) => subscribe<void>(Channels.inkClear, () => callback()),
  inkDone: () => ipcRenderer.send(Channels.inkDone),
  boardHover: (on) => ipcRenderer.send(Channels.boardHover, on === true),
  boardNav: (index) => ipcRenderer.send(Channels.boardNav, index),
  boardPause: () => ipcRenderer.send(Channels.boardPause),
  boardClose: () => ipcRenderer.send(Channels.boardClose),
  boardSize: () => ipcRenderer.send(Channels.boardSize),
};

const home: HomeBridge = {
  getSettings: () => ipcRenderer.invoke(Channels.settingsGet),
  setSettings: (patch) => ipcRenderer.invoke(Channels.settingsSet, patch),
  setApiKey: (key) => ipcRenderer.invoke(Channels.apiKeySet, key),
  checkModel: (check) => ipcRenderer.invoke(Channels.modelCheck, check),
  listHistory: () => ipcRenderer.invoke(Channels.historyList),
  readHistory: (file) => ipcRenderer.invoke(Channels.historyRead, file),
  readLesson: (file) => ipcRenderer.invoke(Channels.lessonRead, file),
  readLessonVoice: (file, boardId) => ipcRenderer.invoke(Channels.lessonVoice, file, boardId),
  makeQuiz: (file, fresh) => ipcRenderer.invoke(Channels.quizMake, file, fresh),
  gradeAnswer: (request) => ipcRenderer.invoke(Channels.quizGrade, request),
  exportLesson: (file, format, index) => ipcRenderer.invoke(Channels.lessonExport, file, format, index),
  askInThread: (file, question) => ipcRenderer.send(Channels.studyAsk, file, question),
  ask: (question) => ipcRenderer.send(Channels.homeAsk, question),
  explainOnScreen: () => ipcRenderer.send(Channels.homeExplain),
  deleteHistory: (file) => ipcRenderer.invoke(Channels.historyDelete, file),
  openHistoryFolder: () => ipcRenderer.send(Channels.historyFolder),
  chooseHistoryDir: () => ipcRenderer.invoke(Channels.historyChooseDir),
  close: () => ipcRenderer.send(Channels.homeClose),
  minimize: () => ipcRenderer.send(Channels.homeMinimize),
  toggleMaximize: () => ipcRenderer.send(Channels.homeMaximize),
  onMaximized: (callback) => subscribe<boolean>(Channels.homeMaximized, callback),
  onSettingsChanged: (callback) => subscribe<Settings>(Channels.settingsChanged, callback),
  onHistoryChanged: (callback) => subscribe<void>(Channels.historyChanged, () => callback()),
  onShowSection: (callback) => subscribe<HomeSection>(Channels.homeSection, callback),
};

const kind = process.argv.find((arg) => arg.startsWith("--tujie-window="))?.split("=")[1] as WindowKind | undefined;

const exporter: ExportBridge = {
  onShow: (callback) => subscribe(Channels.exportShow, callback),
  ready: () => ipcRenderer.send(Channels.exportReady),
};

if (kind === "panel") contextBridge.exposeInMainWorld("tujie", panel);
else if (kind === "overlay") contextBridge.exposeInMainWorld("tujieOverlay", overlay);
else if (kind === "highlighter") contextBridge.exposeInMainWorld("tujieHighlighter", highlighter);
else if (kind === "home") contextBridge.exposeInMainWorld("tujieHome", home);
else if (kind === "export") contextBridge.exposeInMainWorld("tujieExport", exporter);
else if (kind === "board") contextBridge.exposeInMainWorld("tujieBoard", board);
