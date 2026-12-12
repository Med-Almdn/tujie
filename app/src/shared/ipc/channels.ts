// Every IPC channel between the Electron main process and the renderers is declared here, once.
// Main, preloads and renderers import these names and types; nobody uses raw channel strings.
import type {
  EarlierLesson,
  GradeRequest,
  GradeResult,
  Quiz,
  ScriptSegment,
  Source,
  Spec,
  StreamEvent,
} from "../contracts";
import type { BoardClock, BoardContent, BoardInit, BoardIntent, BoardState } from "../glassBoard";
import type { Rect } from "../geometry";
import type { GlassScene, GlassSceneDraw } from "../glass";
import type { LessonRecord } from "../lessonRecord";
import type { VoiceClipData } from "../lessonVoice";

/** The agent's answer to Quiz me, or why there is none: "offline" (agent not running),
 * "timeout", "old-agent" (an agent from before Quiz me), or the agent's status. */
export type QuizAnswer<T> = { ok: T } | { error: string };

/** [x1, y1, x2, y2] */
export type Box = [number, number, number, number];

/** The interface's language. Explanations always follow the selected text (or the question). */
export type UiLanguage = "zh" | "en";

/** Which TuJie window a renderer is; the preload exposes only that window's bridge. */
export type WindowKind = "panel" | "overlay" | "highlighter" | "home" | "export" | "board";

/** default: the models in the agent's config. cloud: the user's own API key. local: a model on
 * this computer (Ollama, LM Studio), text only. */
export type ModelMode = "default" | "cloud" | "local";

export interface ModelSettings {
  mode: ModelMode;
  /** A preset id from providers.ts ("custom" for any other OpenAI-compatible API). */
  provider: string;
  baseUrl: string;
  textModel: string;
  localUrl: string;
  localModel: string;
}

export interface Settings {
  /** The interface's language; null follows the system's. */
  language: UiLanguage | null;
  /** Speak explanations aloud. */
  voiceOutput: boolean;
  model: ModelSettings;
  /** Save each explanation as a Markdown file. */
  historyEnabled: boolean;
  /** Where; null = Documents/TuJie History. */
  historyDir: string | null;
  /** Read only: whether a key is saved, and its last characters. The key never leaves main. */
  apiKey: { set: boolean; hint: string };
}

/** What the Settings page sends to check a model before saving it. */
export interface ModelCheck {
  model: ModelSettings;
  /** A key typed but not saved yet; else the saved one is used. */
  apiKey?: string;
}

export interface ModelCheckResult {
  ok: boolean;
  ms: number;
  message: string;
}

/** What the panel sends when an explanation finishes. */
export interface HistorySave {
  spec: Spec;
  source: Source | null;
  script: ScriptSegment[];
  question: string | null;
}

/** One saved explanation in the history folder. */
export interface HistoryEntry {
  /** Path relative to the history folder, e.g. "2026-12-10/1432 Photosynthesis.md". */
  file: string;
  title: string;
  /** ISO date-time. */
  date: string;
  question: string | null;
  excerpt: string;
  /** A lesson: its boards can be shown again (see `readLesson`). */
  lesson: boolean;
  /** A lesson's own id, and its thread's (the first lesson's id) when it is a follow-up. */
  lessonId: string | null;
  thread: string | null;
}

/** A follow-up asked in the Study window, sent to the panel to teach. */
export interface StudyQuestion {
  question: string;
  /** The thread it continues: the first lesson's id. */
  thread: string;
  earlier: EarlierLesson[];
}

export interface SelectionCaptured {
  /** Exact text copied from the selected app, if any. */
  clipboardText: string | null;
  /** The selected box, as a PNG (base64, no data: prefix). */
  cropPngBase64: string | null;
  /** The whole display, scaled down, with the selection outlined, as a JPEG (base64), if enabled. */
  screenJpegBase64: string | null;
  /** The selected box in physical screen pixels. */
  screenRect: Box;
  /** Title of the window the user was reading. */
  documentHint: string | null;
}

/** Demo mode: a recorded drawing and the source it was drawn from, replayed with no agent. */
export interface DemoReplay {
  /** Fixture file name, e.g. "flow_attention.json". */
  name: string;
  spec: Spec;
  source: Source;
  /** A recorded live run: its events (voice, script, words) replayed instead of just the drawing. */
  events?: StreamEvent[];
  /** The run's voice clips (WAV bytes); its audio events point at them as `demo-clip:<n>`. */
  clips?: Uint8Array[];
}

export interface AgentInfo {
  baseUrl: string;
  token: string;
}

/** A rectangle in the overlay window, in CSS pixels relative to its display. */
export interface OverlayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayInit {
  screenshotDataUrl: string;
  language: UiLanguage;
}

export interface HighlightRequest {
  /** Boxes in physical screen pixels (as the agent sends them). */
  boxes: Box[];
}

export interface HighlightDraw {
  /** Hover boxes in CSS pixels relative to the highlighter (glass) window. */
  rects: OverlayRect[];
  /** The glass drawing (notes, underlines, word marks), if any. */
  scene: GlassSceneDraw | null;
}

export const Channels = {
  // panel
  selectionCaptured: "selection:captured", // main → panel
  voiceToggle: "voice:toggle", // main → panel
  settingsChanged: "settings:changed", // main → panel
  agentInfo: "agent:info", // panel → main (invoke)
  settingsGet: "settings:get", // panel → main (invoke)
  settingsSet: "settings:set", // panel → main (invoke)
  highlightShow: "highlight:show", // panel → main
  highlightClear: "highlight:clear", // panel → main
  glassShow: "glass:show", // panel → main
  glassClear: "glass:clear", // panel → main
  glassCleared: "glass:cleared", // main → panel (the user pressed Esc)
  panelHide: "panel:hide", // panel → main
  panelResize: "panel:resize", // panel → main (the toolbar opens or closes its details)
  demoReplay: "demo:replay", // main → panel
  homeOpen: "home:open", // panel → main (the settings button)
  // home (settings and history)
  apiKeySet: "settings:api-key", // home → main (invoke)
  modelCheck: "settings:model-check", // home → main (invoke)
  historyList: "history:list", // home → main (invoke)
  historyRead: "history:read", // home → main (invoke)
  historyFolder: "history:folder", // home → main (open in Explorer)
  historyChooseDir: "history:choose-dir", // home → main (invoke: folder picker)
  historyDelete: "history:delete", // home → main (invoke)
  historyChanged: "history:changed", // main → home
  historySave: "history:save", // panel → main (a finished explanation)
  lessonSave: "history:save-lesson", // panel → main (a finished lesson, LessonRecord)
  lessonRead: "history:read-lesson", // home → main (invoke: a saved lesson's boards)
  lessonVoice: "history:lesson-voice", // home → main (invoke: a saved board's voice)
  quizMake: "study:quiz", // home → main (invoke: a saved lesson's quiz, made by the agent)
  quizGrade: "study:grade", // home → main (invoke: own words graded by the agent)
  studyAsk: "study:ask", // home → main (a follow-up to a saved lesson: its file and the question)
  studyQuestion: "study:question", // main → panel (StudyQuestion: teach it)
  homeAsk: "home:ask", // home → main (a new question typed on the Home page)
  homeExplain: "home:explain", // home → main (select something on screen to explain)
  askQuestion: "panel:ask-question", // main → panel (a new question to teach, from Home)
  lessonExport: "history:export", // home → main (invoke: save a board as PNG or the lesson as PDF)
  exportShow: "export:show", // main → export window (draw this board of this lesson)
  exportReady: "export:ready", // export window → main (drawn: capture it now)
  // drawing on the board
  drawSet: "draw:set", // panel → main ({ on, doneLabel })
  drawChanged: "draw:changed", // main → panel (boolean)
  inkMode: "ink:mode", // main → highlighter ({ on, doneLabel })
  inkClear: "ink:clear", // main → highlighter
  inkDone: "ink:done", // highlighter → main (Done, Esc)
  // a lesson's boards: the board's own previous/next buttons
  boardHover: "board:hover", // highlighter → main (boolean: the mouse is on a button)
  boardNav: "board:nav", // highlighter → main (board index)
  boardGo: "board:go", // main → panel (board index)
  boardPause: "board:pause", // highlighter → main (the board's pause / play button)
  boardToggle: "board:toggle", // main → panel (pause or resume the voice)
  boardClose: "board:close", // highlighter → main (the board's close button)
  boardSize: "board:size", // highlighter → main (the board's size button)
  homeSection: "home:section", // main → home (which section to show)
  homeClose: "home:close", // home → main
  homeMinimize: "home:minimize", // home → main
  homeMaximize: "home:maximize", // home → main (maximise, or restore when maximised)
  homeMaximized: "home:maximized", // main → home (boolean: the window is maximised)
  // overlay
  overlayInit: "overlay:init", // main → overlay
  overlayDone: "overlay:done", // overlay → main
  // highlighter
  highlightDraw: "highlight:draw", // main → highlighter
  // the glass board
  boardOpen: "board:open", // panel → main (open the board over this selection, physical px)
  boardShown: "board:shown", // panel → main (the bar's board button: put the board away / back)
  boardInit: "board:init", // main → board
  boardBounds: "board:bounds", // main → board (it was moved)
  boardContent: "board:content", // panel → main → board
  boardClock: "board:clock", // panel → main → board
  boardIntent: "board:intent", // board → main (→ panel)
  boardHit: "board:hit", // board → main (the pointer is over the card or the pill, or not)
  boardState: "board:state", // main → panel (opened / closed)
} as const;

/** `window.tujie` in the panel. */
export interface PanelBridge {
  getAgentInfo(): Promise<AgentInfo>;
  getSettings(): Promise<Settings>;
  setSettings(patch: Partial<Settings>): Promise<Settings>;
  showHighlight(request: HighlightRequest): void;
  clearHighlight(): void;
  /** Draws on the real screen; replaces the previous scene. */
  showGlass(scene: GlassScene): void;
  clearGlass(): void;
  hide(): void;
  /** Opens Settings and History. */
  openHome(section?: HomeSection): void;
  /** Saves a finished explanation to the history folder (when History is on). */
  saveHistory(entry: HistorySave): void;
  /** Saves a finished lesson (again, when an answer board was added) when History is on. */
  saveLesson(record: LessonRecord, voice: VoiceClipData[]): void;
  /** Turns drawing on the board on or off (the glass takes the mouse while on). */
  setDrawing(on: boolean, doneLabel: string): void;
  onDrawingChanged(callback: (on: boolean) => void): () => void;
  /** The board's previous/next button was clicked: show this board of the lesson. */
  onBoardGo(callback: (index: number) => void): () => void;
  /** The board's pause / play button was clicked. */
  onBoardToggle(callback: () => void): () => void;
  /** A follow-up asked in the Study window. */
  onStudyQuestion(callback: (question: StudyQuestion) => void): () => void;
  /** A new question typed on the Home page: taught like one typed in the bar. */
  onAskQuestion(callback: (question: string) => void): () => void;
  /** The toolbar's window height (CSS px): it grows upward when its details open. */
  resize(height: number): void;
  /** Each returns an unsubscribe function. */
  onSelection(callback: (selection: SelectionCaptured) => void): () => void;
  onVoiceToggle(callback: () => void): () => void;
  onSettingsChanged(callback: (settings: Settings) => void): () => void;
  onDemo(callback: (replay: DemoReplay) => void): () => void;
  /** The glass was wiped by the user (Esc). */
  onGlassCleared(callback: () => void): () => void;
  /** Opens the selection's board over this rectangle (physical px). */
  openBoard(screenRect: [number, number, number, number]): void;
  /** The bar's board button and close: false puts the selection's board away, true brings it back. */
  showBoard(shown: boolean): void;
  /** The board draws what the panel knows; these stream it there (ignored while it is closed). */
  sendBoardContent(content: BoardContent): void;
  sendBoardClock(clock: BoardClock): void;
  /** What the user asked for on the board (pause, replay, a follow-up, hover, close). */
  onBoardIntent(callback: (intent: BoardIntent) => void): () => void;
  onBoardState(callback: (state: BoardState) => void): () => void;
}

/** `window.tujieBoard` in the glass board. */
export interface BoardBridge {
  /** A new explanation, or null: the board was put away (draw nothing). */
  onInit(callback: (init: BoardInit | null) => void): () => void;
  onBounds(callback: (bounds: Rect) => void): () => void;
  onContent(callback: (content: BoardContent) => void): () => void;
  onClock(callback: (clock: BoardClock) => void): () => void;
  intent(intent: BoardIntent): void;
  /** The board covers the display and lets clicks through, except over its card and pill. */
  setInteractive(on: boolean): void;
}

export type HomeSection = "home" | "history" | "settings";

/** `window.tujieExport` in the hidden window that draws boards for export. */
export interface ExportBridge {
  onShow(callback: (job: { record: LessonRecord; index: number }) => void): () => void;
  /** The board is drawn, fonts loaded: main can capture the page. */
  ready(): void;
}

/** `window.tujieHome` in the settings and history window. */
export interface HomeBridge {
  getSettings(): Promise<Settings>;
  setSettings(patch: Partial<Omit<Settings, "apiKey">>): Promise<Settings>;
  /** Saves (or, with null, removes) the API key, encrypted by the system. */
  setApiKey(key: string | null): Promise<Settings>;
  checkModel(check: ModelCheck): Promise<ModelCheckResult>;
  listHistory(): Promise<HistoryEntry[]>;
  readHistory(file: string): Promise<string | null>;
  /** A saved lesson's boards, for the Study page; null when the file has none. */
  readLesson(file: string): Promise<LessonRecord | null>;
  /** The lesson's quiz: the one kept with it, or (`fresh`, or none yet) new questions. */
  makeQuiz(file: string, fresh: boolean): Promise<QuizAnswer<Quiz>>;
  /** A learner's own words graded against the question's model answer. */
  gradeAnswer(request: GradeRequest): Promise<QuizAnswer<GradeResult>>;
  /** A saved lesson board's voice (a WAV), or null when it has none. */
  readLessonVoice(file: string, boardId: string): Promise<Uint8Array | null>;
  /** Asks a follow-up to the saved lesson `file`: taught on the screen, knowing its thread. */
  askInThread(file: string, question: string): void;
  /** A new question from the Home page: taught on the screen (the Home window steps aside). */
  ask(question: string): void;
  /** Starts a selection on screen, as the explain hotkey does. */
  explainOnScreen(): void;
  /** Saves board `index` of the saved lesson as a PNG, or the whole lesson as a PDF, where the
   * user picks; the path saved to, or null (cancelled or failed). */
  exportLesson(file: string, format: "png" | "pdf", index: number): Promise<string | null>;
  deleteHistory(file: string): Promise<boolean>;
  openHistoryFolder(): void;
  chooseHistoryDir(): Promise<Settings>;
  close(): void;
  minimize(): void;
  /** Maximises the window, or restores it when it is maximised. */
  toggleMaximize(): void;
  onMaximized(callback: (maximized: boolean) => void): () => void;
  onSettingsChanged(callback: (settings: Settings) => void): () => void;
  onHistoryChanged(callback: () => void): () => void;
  /** The section to show (the bar's button opens Settings; the tray can open History). */
  onShowSection(callback: (section: HomeSection) => void): () => void;
}

/** `window.tujieOverlay` in the selection overlay. */
export interface OverlayBridge {
  onInit(callback: (init: OverlayInit) => void): () => void;
  done(rect: OverlayRect | null): void;
}

/** `window.tujieHighlighter` in the screen highlighter. */
export interface InkMode {
  on: boolean;
  doneLabel: string;
}

export interface HighlighterBridge {
  onDraw(callback: (draw: HighlightDraw) => void): () => void;
  onInkMode(callback: (mode: InkMode) => void): () => void;
  onInkClear(callback: () => void): () => void;
  /** The user left drawing (Done or Esc). */
  inkDone(): void;
  /** The mouse is over (or left) a button on the board: the glass takes clicks only there. */
  boardHover(on: boolean): void;
  /** Show this board of the lesson. */
  boardNav(index: number): void;
  /** Pause the lesson's voice, or play it again. */
  boardPause(): void;
  /** Close the board and stop the lesson. */
  boardClose(): void;
  /** Make the board smaller, or full size again. */
  boardSize(): void;
}
