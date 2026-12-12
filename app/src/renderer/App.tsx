// The toolbar's controller: connects the bridge (main process), the agent client, the audio queue
// and the recorder to the reducer state, and hands plain props to <Toolbar>.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ExplainRequest, FollowupRequest, StreamEvent } from "@shared/contracts";
import { appConfig } from "@shared/appConfig";
import type { GlassScene } from "@shared/glass";
import type { SelectionCaptured, Settings, StudyQuestion, UiLanguage } from "@shared/ipc/channels";
import { t, type MessageKey } from "./i18n";
import { Toolbar, type VoiceStatus } from "./bar/Toolbar";
import { useSelectionPlayer } from "./selection/useSelectionPlayer";
import { AgentClient, LessonExpiredError, NotSupportedError } from "./services/AgentClient";
import { AudioQueue, HtmlAudioPlayer } from "./services/AudioQueue";
import { Recorder } from "./services/Recorder";
import { demoEvents } from "./state/demo";
import { DEMO_CLIP, recordedEvents } from "@shared/demoRun";
import {
  comeBackPoint,
  glassSceneAt,
  lessonBoardAt,
  revealAt,
  revealKey,
  sceneKey,
  type Playhead,
  type Reveal,
} from "./state/conductor";
import type { VoiceClipData } from "@shared/lessonVoice";
import { lessonRecord, lessonSaveKey } from "./state/lessonSave";
import { groundingFor, initialPanelState, reducePanel } from "./state/panelState";

const features = appConfig.features;

function systemLanguage(): UiLanguage {
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}
/** How long the finished drawing stays on the page after the voice ends. */
const GLASS_LINGER_MS = 6000;

export function App() {
  const [state, dispatch] = useReducer(reducePanel, initialPanelState);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const [notice, setNotice] = useState<MessageKey | null>(null);
  /** What the microphone heard, waiting to be put in the bar's text field (id: each time anew). */
  const [dictation, setDictation] = useState<{ text: string; id: number } | null>(null);
  const [demo, setDemo] = useState(false);
  /** A selection waiting for the user's question (Enter with none = explain). */
  const [pending, setPending] = useState<SelectionCaptured | null>(null);
  /** The board is hidden (the board button or Esc) until shown again or the next answer. */
  const [boardHidden, setBoardHidden] = useState(false);
  const [drawing, setDrawing] = useState(false);
  useEffect(() => window.tujie.onDrawingChanged(setDrawing), []);

  const clientRef = useRef<AgentClient | null>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<AudioQueue | null>(null);
  const recorderRef = useRef<Recorder | null>(null);
  const playedRef = useRef(0);
  const stateRef = useRef(state);
  const settingsRef = useRef(settings);
  useEffect(() => {
    stateRef.current = state;
    settingsRef.current = settings;
  });

  const client = useCallback(async () => {
    clientRef.current ??= new AgentClient(await window.tujie.getAgentInfo());
    return clientRef.current;
  }, []);

  const audio = useCallback(() => {
    audioRef.current ??= new AudioQueue(new HtmlAudioPlayer(), setSpeakingId);
    return audioRef.current;
  }, []);

  // A selection is explained on Ilias's glass board, as his app does (selection/); a typed
  // question with nothing selected gets our lesson board.
  const selection = useSelectionPlayer({
    client,
    settings,
    setSettings,
    voiceOn: features.voiceOutput && (settings?.voiceOutput ?? true),
  });
  const selectionRef = useRef(selection);
  useEffect(() => {
    selectionRef.current = selection;
  });

  /** Runs one streamed request (explain or follow-up); a newer one replaces it. */
  const runStream = useCallback(
    async (start: (agent: AgentClient, onEvent: (event: StreamEvent) => void) => Promise<() => void>) => {
      closeStreamRef.current?.();
      audio().clear();
      playedRef.current = 0;
      setNotice(null);
      try {
        closeStreamRef.current = await start(await client(), dispatch);
      } catch (error) {
        if (error instanceof LessonExpiredError) {
          setNotice("lessonExpired");
          dispatch({ event: "local_stopped" });
        } else if (error instanceof NotSupportedError) {
          setNotice("followupUnavailable");
          dispatch({ event: "local_failed", message: error.message });
        } else {
          dispatch({ event: "local_failed", message: error instanceof Error ? error.message : String(error) });
        }
      }
    },
    [audio, client],
  );

  /** A question asked mid-lesson: its own stream, beside the lesson's (which goes on writing and
   * voicing its boards). Closing the lesson's stream closes this one too. */
  const runAside = useCallback(
    async (start: (agent: AgentClient, onEvent: (event: StreamEvent) => void) => Promise<() => void>) => {
      setNotice(null);
      try {
        const close = await start(await client(), dispatch);
        const lesson = closeStreamRef.current;
        closeStreamRef.current = () => {
          lesson?.();
          close();
        };
      } catch (error) {
        asideRef.current = null;
        audio().resume();
        setNotice(
          error instanceof LessonExpiredError
            ? "lessonExpired"
            : error instanceof NotSupportedError
              ? "followupUnavailable"
              : null,
        );
      }
    },
    [audio, client],
  );
  // While an answer is coming: the boards the lesson had when the question was asked. The first
  // clip of a board not among them is the answer's: the voice goes to it at once, then comes
  // back to where it was stopped (`comeBack`: that clip, from the start of the block it was on).
  const asideRef = useRef<{ boards: Set<string>; comeBack?: { clip: number; ms: number } } | null>(null);

  // Settings: load once, follow changes from the tray.
  useEffect(() => {
    void window.tujie.getSettings().then(setSettings);
    return window.tujie.onSettingsChanged(setSettings);
  }, []);

  useEffect(() => {
    audio().setMuted(!(features.voiceOutput && (settings?.voiceOutput ?? true)));
  }, [audio, settings?.voiceOutput]);

  // A new selection from the hotkey: the bar asks for a question first.
  useEffect(() => {
    const unsubscribe = window.tujie.onSelection((selection) => {
      selectionRef.current.stop();
      closeStreamRef.current?.();
      closeStreamRef.current = null;
      audioRef.current?.clear();
      setDemo(false);
      setNotice(null);
      setPending(selection);
    });
    return () => {
      unsubscribe();
      closeStreamRef.current?.();
      audioRef.current?.clear();
    };
  }, []);

  // The thread of the question being taught, when it was asked in the Study window.
  const threadRef = useRef<string | null>(null);

  /** Explains the waiting selection: the question when there is one, else a plain explanation.
   * The answer is in the selected text's language, or the question's. */
  const explainPending = useCallback(
    (question: string | null) => {
      const selected = pending;
      if (!selected) return;
      threadRef.current = null;
      setPending(null);
      if (selected.cropPngBase64 || selected.clipboardText?.trim()) {
        // Something is selected: Ilias's explanation, on his board over the selection.
        closeStreamRef.current?.();
        closeStreamRef.current = null;
        audio().clear();
        setBoardHidden(true);
        dispatch({ event: "local_stopped" });
        selectionRef.current.explain(selected, question);
        return;
      }
      setBoardHidden(false);
      dispatch({ event: "local_request_started" });
      void runStream((agent, onEvent) =>
        agent.explain(
          {
            screen_rect: selected.screenRect,
            crop_png_base64: selected.cropPngBase64,
            screen_jpeg_base64: selected.screenJpegBase64,
            clipboard_text: selected.clipboardText,
            document_hint: selected.documentHint,
            question: question?.trim() || null,
            language_override: null,
          },
          onEvent,
        ),
      );
    },
    [pending, runStream, audio],
  );

  /** A question with nothing selected: answered on its own, the board in the upper middle of
   * the screen (physical pixels, like a selection's rectangle). */
  const askAlone = useCallback(
    (question: string, study?: StudyQuestion) => {
      selectionRef.current.stop();
      threadRef.current = study ? study.thread : null;
      const scale = window.devicePixelRatio || 1;
      const w = window.screen.width * scale;
      const h = window.screen.height * scale;
      const rect = [w * 0.3, h * 0.15, w * 0.7, h * 0.35].map(Math.round) as [number, number, number, number];
      setBoardHidden(false);
      dispatch({ event: "local_request_started" });
      void runStream((agent, onEvent) =>
        agent.explain(
          {
            screen_rect: rect,
            crop_png_base64: null,
            screen_jpeg_base64: null,
            clipboard_text: null,
            document_hint: null,
            question,
            language_override: null,
            earlier: (study?.earlier ?? []) as ExplainRequest["earlier"],
          },
          onEvent,
        ),
      );
    },
    [runStream],
  );
  // A follow-up asked in the Study window (History): taught here, as part of its thread.
  useEffect(() => window.tujie.onStudyQuestion((study) => askAlone(study.question, study)), [askAlone]);
  // A new question typed on the Home page.
  useEffect(() => window.tujie.onAskQuestion((question) => askAlone(question)), [askAlone]);

  // A recorded demo's clips come with it (blob URLs); a live run's are fetched from the agent.
  const demoClipsRef = useRef<string[]>([]);
  const clipUrl = useCallback((url: string) => {
    if (url.startsWith(DEMO_CLIP)) return demoClipsRef.current[Number(url.slice(DEMO_CLIP.length))] ?? "";
    return clientRef.current ? clientRef.current.audioUrl(url) : "";
  }, []);

  // Demo mode (tray): replay a recorded drawing locally, no agent involved.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const unsubscribe = window.tujie.onDemo((replay) => {
      closeStreamRef.current?.();
      closeStreamRef.current = null;
      timers.splice(0).forEach(clearTimeout);
      audio().clear();
      playedRef.current = 0;
      setNotice(null);
      setDemo(true);
      demoClipsRef.current.forEach((url) => URL.revokeObjectURL(url));
      demoClipsRef.current = (replay.clips ?? []).map((bytes) =>
        URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/wav" })),
      );
      setBoardHidden(false);
      setPending(null);
      dispatch({ event: "local_request_started" });
      // A short pause between events so the demo reads like a live run.
      const events = replay.events ? recordedEvents(replay.events, `demo-${replay.name}`) : demoEvents(replay);
      events.forEach((event, i) => timers.push(setTimeout(() => dispatch(event), 350 * (i + 1))));
    });
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, [audio]);

  // History: each finished explanation (not the demos) is saved once, as Markdown.
  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    const id = state.requestId;
    if (state.status !== "done" || !state.spec || !id || id.startsWith("demo-") || savedRef.current === id) return;
    savedRef.current = id;
    window.tujie.saveHistory({
      spec: state.spec,
      source: state.source,
      script: state.script,
      question: state.question ?? state.source?.question ?? null,
    });
  }, [state.status, state.spec, state.requestId, state.source, state.script, state.question]);

  // A lesson is saved once all its boards are written, and again after each answer board. Its
  // first question and date are taken when it starts: a later question is an answer's, not its own.
  const lessonId = state.lesson?.id ?? null;
  const lessonStartRef = useRef<{ id: string; date: Date; question: string | null; thread: string | null } | null>(
    null,
  );
  useEffect(() => {
    if (!lessonId || lessonStartRef.current?.id === lessonId) return;
    const s = stateRef.current;
    const question = s.question ?? s.source?.question ?? null;
    lessonStartRef.current = { id: lessonId, date: new Date(), question, thread: threadRef.current };
  }, [lessonId]);
  /** Each board's voice, fetched from the agent to be saved with the lesson. A clip still being
   * made is read to its end; its exact length and block starts are taken once it is done. */
  const lessonVoice = useCallback(async (boardIds: string[]): Promise<VoiceClipData[]> => {
    const voiceOn = features.voiceOutput && (settingsRef.current?.voiceOutput ?? true);
    if (!voiceOn || !clientRef.current) return [];
    const clipFor = (id: string) => stateRef.current.narration.filter((c) => c.boardId === id).at(-1);
    const fetched = await Promise.all(
      boardIds.map(async (boardId) => {
        const clip = clipFor(boardId);
        if (!clip || clip.url.startsWith(DEMO_CLIP)) return null;
        try {
          const got = await clientRef.current?.audioBytes(clip.url);
          if (!got || got.data.length === 0) return null;
          const done = clipFor(boardId) ?? clip;
          const saved: VoiceClipData = {
            boardId,
            mime: got.mime,
            durationMs: done.durationMs,
            sections: done.sections,
            data: got.data,
          };
          return saved;
        } catch {
          return null; // the lesson is saved without this board's voice
        }
      }),
    );
    return fetched.filter((clip): clip is VoiceClipData => clip !== null);
  }, []);

  const lessonSavedRef = useRef<string | null>(null);
  const lessonKey = lessonSaveKey(state);
  useEffect(() => {
    const start = lessonStartRef.current;
    if (!lessonKey || lessonSavedRef.current === lessonKey || !start) return;
    const record = lessonRecord(stateRef.current, start);
    if (!record || record.id !== start.id) return;
    lessonSavedRef.current = lessonKey;
    void lessonVoice(record.boards.map((b) => b.id)).then((voice) => window.tujie.saveLesson(record, voice));
  }, [lessonKey, lessonVoice]);

  // Closing the board or the panel stops everything: the request (it stops writing boards and
  // making voice), the voice, the board. What was written to the end is kept in History.
  const stopAll = useCallback(() => {
    const start = lessonStartRef.current;
    const live = stateRef.current;
    const record =
      start && live.lesson && !live.requestId?.startsWith("demo-") ? lessonRecord(live, start, true) : null;
    if (
      record &&
      record.id === start?.id &&
      lessonSavedRef.current !== `${record.id}:stopped:${record.boards.length}`
    ) {
      lessonSavedRef.current = `${record.id}:stopped:${record.boards.length}`;
      void lessonVoice(record.boards.map((b) => b.id)).then((voice) => window.tujie.saveLesson(record, voice));
    }
    selectionRef.current.stop();
    closeStreamRef.current?.();
    closeStreamRef.current = null;
    asideRef.current = null;
    audio().clear();
    setPending(null);
    setBoardHidden(true);
    dispatch({ event: "local_stopped" });
  }, [audio, lessonVoice]);

  // A lesson's voice goes board by board in the lesson's order, answers included.
  const hasLesson = state.lesson !== null;
  useEffect(() => {
    audio().setOrder(
      hasLesson
        ? (clip) => {
            const at = stateRef.current.lesson?.outline.findIndex((b) => b.id === clip.boardId) ?? -1;
            return at < 0 ? Number.MAX_SAFE_INTEGER : at;
          }
        : null,
    );
  }, [audio, hasLesson]);

  // Narration: play each new clip once, in order.
  useEffect(() => {
    const fresh = state.narration.slice(playedRef.current);
    if (fresh.length === 0) return;
    if (!clientRef.current && !fresh.every((clip) => clip.url.startsWith(DEMO_CLIP))) return;
    const first = state.narration.length - fresh.length;
    playedRef.current = state.narration.length;
    for (const clip of fresh)
      audio().enqueue({ elementId: clip.elementId, url: clipUrl(clip.url), boardId: clip.boardId });
    const asked = asideRef.current;
    const answer = asked ? fresh.findIndex((clip) => clip.boardId && !asked.boards.has(clip.boardId)) : -1;
    if (answer >= 0) {
      asideRef.current = null;
      pinnedRef.current = null;
      wholeRef.current = false;
      audio().jump(first + answer, asked?.comeBack);
    }
  }, [audio, clipUrl, state.narration]);

  // The glass, conducted by the narration: every 50 ms the playhead (which clip, how far into
  // it) decides what is drawn over the real document; the glass is redrawn only when that
  // changes. Without a voice everything is drawn at once. When the narration ends the glass
  // stays a few seconds, then clears. Esc or the board button hides it (Esc also stops the voice)
  // until it is shown again or the next answer.
  const [glassActive, setGlassActive] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const voiceOn = features.voiceOutput && (settings?.voiceOutput ?? true);
  const lastHeadRef = useRef<Playhead | null>(null);
  const endedAtRef = useRef<number | null>(null);
  // Set when the user opens the board again after closing it: it is then shown whole, not
  // conducted (the voice was stopped, so the playhead would leave it half drawn).
  const wholeRef = useRef(false);
  // A lesson's board on screen: it follows the voice, unless the user went to a board the voice
  // has not reached (then that board is pinned, shown whole, and the voice waits).
  const pinnedRef = useRef<number | null>(null);
  useEffect(() => {
    lastHeadRef.current = null;
    endedAtRef.current = null;
    wholeRef.current = false;
    pinnedRef.current = null;
  }, [state.requestId]);
  useEffect(() => {
    let lastKey = "";
    let lastReveal = "all";
    const timer = setInterval(() => {
      // A selection's explanation conducts the glass itself (selection/useSelectionPlayer.ts).
      if (selectionRef.current.active) {
        lastKey = "";
        return;
      }
      const s = stateRef.current;
      const queue = audioRef.current;
      const live = queue?.now() ?? null;
      const index = pinnedRef.current ?? lessonBoardAt(s, live ?? lastHeadRef.current) ?? 0;
      let scene: GlassScene | null;
      // The diagram in the panel follows the same playhead; it is whole whenever the glass is not
      // being conducted (no voice, wiped, or the narration has ended).
      let shown: Reveal | null = null;
      const voiced = voiceOn && !(s.status === "done" && s.narration.length === 0);
      if (boardHidden) scene = null;
      else if (!voiced || wholeRef.current || pinnedRef.current !== null) scene = glassSceneAt(s, null, index);
      else {
        const now = live;
        if (now) {
          lastHeadRef.current = now;
          endedAtRef.current = null;
        }
        const ended =
          !now &&
          !queue?.isBusy() &&
          s.status === "done" &&
          s.narration.length > 0 &&
          lastHeadRef.current?.clip === s.narration.length - 1;
        if (ended) {
          endedAtRef.current ??= Date.now();
          // Notes beside the selection fade soon after the voice ends; a board stays to be read
          // until Esc, the close button or a new selection.
          const hasBoard = s.lesson !== null || s.script.some((segment) => segment.board);
          const stillShown = hasBoard || Date.now() - endedAtRef.current < GLASS_LINGER_MS;
          scene = stillShown ? glassSceneAt(s, null, index) : null;
        } else {
          const head = lastHeadRef.current ?? { clip: -1, ms: 0 };
          scene = glassSceneAt(s, head, index);
          shown = revealAt(s, head);
        }
      }
      const rk = revealKey(shown);
      if (rk !== lastReveal) {
        lastReveal = rk;
        setReveal(shown);
      }
      // The board's pause / play button: shown while a voice tells the lesson.
      if (scene?.board?.deck && voiceOn && s.narration.length > 0) {
        scene = {
          ...scene,
          board: { ...scene.board, deck: { ...scene.board.deck, paused: queue?.isPaused() ?? false } },
        };
      }
      const key = sceneKey(scene);
      if (key === lastKey) return;
      lastKey = key;
      setGlassActive(scene !== null);
      if (scene) window.tujie.showGlass(scene);
      else window.tujie.clearGlass();
    }, 50);
    return () => clearInterval(timer);
  }, [voiceOn, boardHidden]);
  useEffect(() => window.tujie.onGlassCleared(() => stopAll()), [stopAll]);

  // Narration, when the glass is not showing it → the spoken element's source on screen.
  // Inside one clip that explains several elements, the conductor knows which one is spoken.
  const spokenId = reveal?.current ?? speakingId;
  const screenId = glassActive ? null : spokenId;
  const screenGrounding = screenId ? groundingFor(state, screenId) : undefined;
  useEffect(() => {
    if (screenGrounding?.boxes && screenGrounding.boxes.length > 0)
      window.tujie.showHighlight({ boxes: screenGrounding.boxes });
    else window.tujie.clearHighlight();
  }, [screenGrounding]);

  const followup = useCallback(
    (request: Omit<FollowupRequest, "request_id">) => {
      const requestId = stateRef.current.requestId;
      if (!requestId) return;
      if (requestId.startsWith("demo-")) return setNotice("demoNoFollowup");
      const lesson = stateRef.current.lesson;
      if (lesson && request.kind === "question" && request.question) {
        // Mid-lesson: the voice stops where it is; the answer comes as a board after this one.
        const queue = audio();
        const at = pinnedRef.current ?? lessonBoardAt(stateRef.current, queue.now() ?? lastHeadRef.current) ?? 0;
        const head = queue.now();
        if (queue.isBusy()) queue.pause();
        asideRef.current = {
          boards: new Set(lesson.outline.map((b) => b.id)),
          comeBack: comeBackPoint(stateRef.current.narration, head, lesson.outline[at]?.id) ?? undefined,
        };
        dispatch({ event: "local_aside_started", question: request.question });
        const question = request.question;
        void runAside((agent, onEvent) =>
          agent.followup(
            { request_id: requestId, kind: "aside", question, after_board: lesson.outline[at]?.id ?? null },
            onEvent,
          ),
        );
        return;
      }
      dispatch({
        event: "local_followup_started",
        question: request.kind === "question" ? (request.question ?? null) : null,
      });
      void runStream((agent, onEvent) => agent.followup({ request_id: requestId, ...request }, onEvent));
    },
    [runStream, runAside, audio],
  );

  const toggleMic = useCallback(async () => {
    recorderRef.current ??= new Recorder();
    const recorder = recorderRef.current;
    try {
      if (!recorder.recording) {
        audio().clear();
        await recorder.start();
        setVoiceStatus("listening");
        return;
      }
      setVoiceStatus("transcribing");
      const recording = await recorder.stop();
      if (!recording) return setVoiceStatus("idle");
      const result = await (await client()).voice({ audio_base64: recording.base64, mime_type: recording.mimeType });
      setVoiceStatus("idle");
      const text = result.text.trim();
      if (!text) return setNotice("voiceNothingHeard");
      // Nothing selected and nothing explained yet: the question is answered on its own.
      if (!pendingRef.current && !stateRef.current.requestId && !selectionRef.current.active) return askAlone(text);
      // Otherwise the words go into the bar's text field, to check (or fix) and send with Enter.
      setDictation({ text, id: Date.now() });
    } catch (error) {
      console.error("[voice]", error);
      setVoiceStatus("idle");
      setNotice("voiceUnavailable");
    }
  }, [audio, client, askAlone]);
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  });

  const voiceLevels = useCallback(() => recorderRef.current?.levels() ?? null, []);

  // The talk hotkey toggles recording.
  useEffect(
    () =>
      window.tujie.onVoiceToggle(() => void toggleMic()),
    [toggleMic],
  );

  // The interface's language is the user's choice (Settings), else the system's.
  const uiLanguage: UiLanguage = settings?.language ?? systemLanguage();
  const hasBoard = state.script.some((segment) => segment.board) || state.spec !== null || state.lesson !== null;
  // ← / →: to a board the voice has said (or is saying), the voice goes there too and carries on;
  // to one it has not reached, that board is shown whole and the voice waits.
  const goToBoard = useCallback(
    (index: number) => {
      const lesson = state.lesson;
      if (!lesson || index < 0 || index >= lesson.outline.length) return;
      const boardId = lesson.outline[index]!.id;
      const clip = state.narration.findIndex((c) => c.boardId === boardId);
      wholeRef.current = false;
      if (clip >= 0 && voiceOn && audio().jump(clip)) {
        pinnedRef.current = null;
        lastHeadRef.current = { clip, ms: 0 };
      } else {
        pinnedRef.current = index;
        if (audio().isBusy()) audio().pause();
      }
      setBoardHidden(false);
    },
    [state.lesson, state.narration, voiceOn, audio],
  );
  // The board's own ◀ ▶ buttons (on the glass).
  useEffect(() => window.tujie.onBoardGo(goToBoard), [goToBoard]);
  // Its pause / play button: play goes on from the board on screen when the user moved to
  // another one while paused.
  useEffect(
    () =>
      window.tujie.onBoardToggle(() => {
        const queue = audio();
        if (!queue.isPaused()) return queue.isBusy() && queue.pause();
        const pinned = pinnedRef.current;
        if (pinned !== null) return goToBoard(pinned);
        queue.resume();
      }),
    [audio, goToBoard],
  );
  // Drawing happens on the board: when the board goes away, so does the pen.
  useEffect(() => {
    if (drawing && (boardHidden || !hasBoard)) window.tujie.setDrawing(false, "");
  }, [drawing, boardHidden, hasBoard]);

  if (!settings) return null;

  // A selection's explanation is the bar's subject while it is on: its title ("Ask about …"),
  // its progress and its errors; what is asked in the bar follows up on it.
  const view = selection.view;
  const barState: typeof state = selection.active
    ? { ...state, status: view.status, visualType: view.visualType, spec: view.spec, error: view.error, requestId: view.requestId, lesson: null }
    : state;

  return (
    <Toolbar
      state={barState}
      uiLanguage={uiLanguage}
      features={features}
      voiceOutput={settings.voiceOutput}
      voiceStatus={voiceStatus}
      voiceLevels={voiceLevels}
      notice={notice}
      demo={demo}
      asking={pending !== null}
      dictation={dictation}
      onDictationUsed={() => setDictation(null)}
      onExplain={explainPending}
      onCancelAsk={() => {
        setPending(null);
        window.tujie.hide();
      }}
      onAsk={(question) => (selection.active ? selection.ask(question) : followup({ kind: "question", question }))}
      onAskAlone={(question) => (selection.active ? selection.ask(question) : askAlone(question))}
      onMicToggle={() => void toggleMic()}
      boardShown={selection.active ? selection.boardShown : !boardHidden}
      canToggleBoard={(selection.active || hasBoard) && pending === null}
      onToggleBoard={() => {
        if (selection.active) return selection.toggleBoard();
        if (!boardHidden) audio().clear();
        else wholeRef.current = true;
        setBoardHidden(!boardHidden);
      }}
      onToggleVoice={() => void window.tujie.setSettings({ voiceOutput: !settings.voiceOutput }).then(setSettings)}
      onOpenHome={() => window.tujie.openHome("home")}
      drawing={drawing}
      onToggleDraw={() => window.tujie.setDrawing(!drawing, t(uiLanguage, "drawDone"))}
      onHide={() => {
        stopAll();
        window.tujie.hide();
      }}
    />
  );
}
