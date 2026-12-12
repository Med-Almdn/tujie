// A selection's explanation, played as Ilias's app plays it: his reducer, his glass board (its own
// window over the selection, with its pill), his clock (the voice's playhead, or a steady pen when
// there is no voice) and what the user asks on the board. Ported from his panel (renderer/App.tsx
// in heyilias/Tujie); the panel itself is ours, so only its conducting is here.
// A typed question with nothing selected never comes here: it is a lesson (state/panelState.ts).
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { FollowupRequest, StreamEvent } from "@shared/contracts";
import type { BoardClock, BoardIntent } from "@shared/glassBoard";
import type { GlassScene } from "@shared/glass";
import type { SelectionCaptured, Settings, UiLanguage } from "@shared/ipc/channels";
import type { AgentClient } from "../services/AgentClient";
import { AudioQueue, HtmlAudioPlayer } from "../services/AudioQueue";
import { steadyEnd } from "../motion/beats";
import { playheadMs, startSteady, steadyMs, toggleSteady, type SteadyClock } from "../board/timeline";
import { boardClockOf, boardContentOf, clockChanged, isVoiced } from "./boardFeed";
import { glassSceneAt, sceneKey, type Playhead } from "./conductor";
import { isFallbackCard } from "./friendlyError";
import { initialPanelState, reducePanel, type PanelState as SelectionState } from "./selectionState";

/** How long the finished drawing stays on the page after the voice ends (board closed). */
const GLASS_LINGER_MS = 6000;

export interface SelectionPlayerOptions {
  client: () => Promise<AgentClient>;
  settings: Settings | null;
  setSettings: (settings: Settings) => void;
  /** The voice is wanted (the feature and the user's setting). */
  voiceOn: boolean;
}

export interface SelectionPlayer {
  /** Opens the board over the selection and explains it (with the user's question, if any). */
  explain(selection: SelectionCaptured, question: string | null): void;
  /** Stops the stream and the voice, and puts the board away. */
  stop(): void;
  /** A selection is being explained (or was, and its board is still open). */
  active: boolean;
  /** What the explanation is at: the bar shows its title, its progress and its errors. */
  view: Pick<SelectionState, "status" | "visualType" | "spec" | "error" | "requestId">;
  /** A question typed (or spoken) in the bar about this selection. */
  ask(question: string): void;
  /** The board is on screen (the bar's board button shows it lit). */
  boardShown: boolean;
  /** The bar's board button: put the board away (the voice pauses) or bring it back. */
  toggleBoard(): void;
}

export function useSelectionPlayer({ client, settings, setSettings, voiceOn }: SelectionPlayerOptions): SelectionPlayer {
  const [state, dispatch] = useReducer(reducePanel, initialPanelState);
  const [active, setActive] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [languageChoice, setLanguageChoice] = useState<"auto" | "zh" | "en">("auto");
  const languageChoiceRef = useRef<"auto" | "zh" | "en">("auto");
  const stateRef = useRef(state);
  const activeRef = useRef(false);
  useEffect(() => {
    stateRef.current = state;
    activeRef.current = active;
  });
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const closeStreamRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<AudioQueue | null>(null);
  const playedRef = useRef(0);
  const clientRef = useRef<AgentClient | null>(null);
  const lastRunRef = useRef<((fresh?: boolean) => void) | null>(null);

  const audio = useCallback(() => {
    audioRef.current ??= new AudioQueue(new HtmlAudioPlayer(), () => undefined);
    return audioRef.current;
  }, []);
  useEffect(() => audio().setMuted(!voiceOn), [audio, voiceOn]);

  /** Runs one streamed request (explain or follow-up); a newer one replaces it. */
  const runStream = useCallback(
    async (start: (agent: AgentClient, onEvent: (event: StreamEvent) => void) => Promise<() => void>) => {
      closeStreamRef.current?.();
      audio().clear();
      playedRef.current = 0;
      try {
        const agent = await client();
        clientRef.current = agent;
        closeStreamRef.current = await start(agent, dispatch);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        dispatch({ event: "local_failed", message });
      }
    },
    [audio, client],
  );

  const explain = useCallback(
    (selection: SelectionCaptured, question: string | null) => {
      setActive(true);
      setHoveredId(null);
      setGlassWipedFor(null);
      window.tujie.openBoard(selection.screenRect);
      const run = (fresh = false) => {
        dispatch({ event: "local_request_started" });
        void runStream((agent, onEvent) =>
          agent.explain(
            {
              screen_rect: selection.screenRect,
              crop_png_base64: selection.cropPngBase64,
              screen_jpeg_base64: selection.screenJpegBase64,
              clipboard_text: selection.clipboardText,
              document_hint: selection.documentHint,
              question: question?.trim() || null,
              // Auto follows the question's language; 中 / EN on the board is kept for every new
              // selection until Auto is picked again.
              language_override: languageChoiceRef.current === "auto" ? null : languageChoiceRef.current,
              fresh,
            },
            onEvent,
          ),
        );
      };
      lastRunRef.current = run;
      run();
    },
    [runStream],
  );

  const stop = useCallback(() => {
    closeStreamRef.current?.();
    closeStreamRef.current = null;
    audioRef.current?.clear();
    if (activeRef.current) window.tujie.showBoard(false);
    window.tujie.clearGlass();
    setActive(false);
  }, []);

  // History: each finished explanation of a selection is saved once, as a typed question's is,
  // so it shows in Recent (a fallback card, which says the drawing failed, is not).
  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    const id = state.requestId;
    if (state.status !== "done" || !state.spec || !id || id.startsWith("demo-") || savedRef.current === id) return;
    if (isFallbackCard(state.spec)) return;
    savedRef.current = id;
    window.tujie.saveHistory({
      spec: state.spec,
      source: state.source,
      script: state.script,
      question: state.question ?? state.source?.question ?? null,
    });
  }, [state.status, state.spec, state.requestId, state.source, state.script, state.question]);

  // Narration: play each new clip once, in order.
  useEffect(() => {
    const fresh = state.narration.slice(playedRef.current);
    if (fresh.length === 0 || !clientRef.current) return;
    playedRef.current = state.narration.length;
    for (const clip of fresh) audio().enqueue({ elementId: clip.elementId, url: clientRef.current.audioUrl(clip.url) });
  }, [audio, state.narration]);

  // The clock, conducted by the narration: every 50 ms the playhead (which clip, how far into
  // it) is sent to the board. Without a voice a steady pen runs instead. With the board closed
  // (it failed to open) the glass on the page draws the answer, as in Ilias's app.
  const [glassWipedFor, setGlassWipedFor] = useState<string | null>(null);
  const lastHeadRef = useRef<Playhead | null>(null);
  const endedAtRef = useRef<number | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const boardOpenRef = useRef(false);
  const steadyRef = useRef<{ spec: unknown; clock: SteadyClock; end: number } | null>(null);
  const lastClockRef = useRef<BoardClock | null>(null);
  useEffect(() => {
    lastHeadRef.current = null;
    endedAtRef.current = null;
  }, [state.requestId]);
  useEffect(
    () =>
      window.tujie.onBoardState(({ open }) => {
        boardOpenRef.current = open;
        lastClockRef.current = null;
        setBoardOpen(open);
      }),
    [],
  );
  useEffect(() => {
    if (!active) return;
    let lastKey = "";
    const timer = setInterval(() => {
      const s = stateRef.current;
      const queue = audioRef.current;
      let scene: GlassScene | null;
      const voiced = isVoiced(s, voiceOn);
      const steady = steadyNow(s.spec);
      let voice: { ms: number; playing: boolean } | null = null;
      let ended = false;
      if (glassWipedFor !== null && glassWipedFor === s.requestId) scene = null;
      else if (!voiced) scene = glassSceneAt(s, null);
      else {
        const now = queue?.now() ?? null;
        if (now) {
          lastHeadRef.current = now;
          endedAtRef.current = null;
        }
        ended =
          !now &&
          !queue?.isBusy() &&
          s.status === "done" &&
          s.narration.length > 0 &&
          lastHeadRef.current?.clip === s.narration.length - 1;
        if (ended) {
          endedAtRef.current ??= Date.now();
          scene = Date.now() - endedAtRef.current < GLASS_LINGER_MS ? glassSceneAt(s, null) : null;
        } else {
          const head = lastHeadRef.current ?? { clip: -1, ms: 0 };
          scene = glassSceneAt(s, head);
          if (lastHeadRef.current) voice = { ms: playheadMs(s.narration, head), playing: now !== null && !queue?.isPaused() };
        }
      }
      const clock = boardClockOf({ now: Date.now(), steady, voiced, voice, ended });
      // A selection is shown on the board only, never as notes on the glass: with the board
      // closed or hidden nothing is drawn (Esc closed the board a tick before it stopped the
      // player, and the notes drawn in that tick stayed on screen).
      scene = null;
      if (boardOpenRef.current) {
        if (clockChanged(lastClockRef.current, clock)) {
          lastClockRef.current = clock;
          window.tujie.sendBoardClock(clock);
        }
      }
      const key = sceneKey(scene);
      if (key === lastKey) return;
      lastKey = key;
      if (scene) window.tujie.showGlass(scene);
      else window.tujie.clearGlass();
    }, 50);
    /** The steady pen for this spec (it restarts when a new drawing arrives). */
    function steadyNow(spec: typeof stateRef.current.spec): { ms: number; end: number; paused: boolean } | null {
      const at = Date.now();
      if (!spec) return null;
      if (steadyRef.current?.spec !== spec) {
        const s = stateRef.current;
        steadyRef.current = { spec, clock: startSteady(at), end: steadyEnd(spec, s.script, s.lesson) };
      }
      const { clock, end } = steadyRef.current;
      return { ms: steadyMs(clock, at), end, paused: clock.pausedAt !== null };
    }
    return () => clearInterval(timer);
  }, [active, voiceOn, glassWipedFor]);

  // The board draws what the player knows: send it each change (main drops it while closed).
  useEffect(() => {
    if (!boardOpen || !active) return;
    window.tujie.sendBoardContent(
      boardContentOf(state, {
        uiLanguage: settings?.language ?? (navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en"),
        voiced: isVoiced(state, voiceOn),
        hoveredId,
        demo: false,
        online,
        languageChoice,
      }),
    );
  }, [active, boardOpen, state, settings?.language, voiceOn, hoveredId, online, languageChoice]);

  const togglePause = useCallback(() => {
    if (!isVoiced(stateRef.current, voiceOn)) {
      // No voice: pause the board's steady pen instead.
      const steady = steadyRef.current;
      if (steady) steady.clock = toggleSteady(steady.clock, Date.now());
      return;
    }
    const queue = audio();
    if (queue.isPaused()) queue.resume();
    else queue.pause();
    // The pen pauses with the voice (it runs on its own clock, ahead of the audio).
    const steady = steadyRef.current;
    if (steady && (steady.clock.pausedAt !== null) !== queue.isPaused()) steady.clock = toggleSteady(steady.clock, Date.now());
  }, [audio, voiceOn]);

  /** The board's replay: the voice from the start, or (no voice) the steady pen from the start. */
  const replay = useCallback(() => {
    if (steadyRef.current) steadyRef.current.clock = startSteady(Date.now());
    const s = stateRef.current;
    if (!isVoiced(s, voiceOn) || s.narration.length === 0 || !clientRef.current) return;
    const queue = audio();
    queue.clear();
    lastHeadRef.current = null;
    endedAtRef.current = null;
    setGlassWipedFor(null);
    for (const clip of s.narration) queue.enqueue({ elementId: clip.elementId, url: clientRef.current.audioUrl(clip.url) });
    playedRef.current = s.narration.length;
  }, [audio, voiceOn]);

  const followup = useCallback(
    (request: Omit<FollowupRequest, "request_id">) => {
      const requestId = stateRef.current.requestId;
      if (!requestId) return;
      lastRunRef.current = () => followup(request);
      dispatch({ event: "local_followup_started", question: request.kind === "question" ? (request.question ?? null) : null });
      void runStream((agent, onEvent) => agent.followup({ request_id: requestId, ...request }, onEvent));
    },
    [runStream],
  );


  // What the user asks for on the board.
  const intentRef = useRef<(intent: BoardIntent) => void>(() => undefined);
  useEffect(() => window.tujie.onBoardIntent((intent) => activeRef.current && intentRef.current(intent)), []);
  intentRef.current = (intent: BoardIntent) => {
    switch (intent.kind) {
      case "toggle-pause":
        return togglePause();
      case "replay":
        return replay();
      case "redraw":
        // A drawing that came out wrong: draw it again, past the cache (which it then replaces).
        if (stateRef.current.status !== "error") lastRunRef.current?.(true);
        return;
      case "retry":
        if (stateRef.current.status === "error" || isFallbackCard(stateRef.current.spec)) lastRunRef.current?.();
        return;
      case "example":
        return followup({ kind: "example" });
      case "ask":
        return followup({ kind: "question", question: intent.question });
      case "hover":
        return setHoveredId(intent.elementId);
      case "close":
        // The board was closed: stop the voice and the stream, and keep the glass quiet.
        closeStreamRef.current?.();
        closeStreamRef.current = null;
        audio().clear();
        setHoveredId(null);
        setGlassWipedFor(stateRef.current.requestId);
        window.tujie.clearGlass();
        setActive(false);
        return;
      case "mic":
        return; // the bar's microphone asks about the selection
      case "language": {
        // "auto" follows the question's language; zh/en re-explain in it, and new selections too.
        languageChoiceRef.current = intent.language;
        setLanguageChoice(intent.language);
        if (intent.language === "auto") return;
        const next: UiLanguage = intent.language;
        void window.tujie.setSettings({ language: next }).then(setSettings);
        const spec = stateRef.current.spec;
        if (spec && spec.language !== next) followup({ kind: "language", language: next });
        return;
      }
      case "panel":
      case "fit":
        return; // main handles these
    }
  };

  const toggleBoard = useCallback(() => {
    if (boardOpenRef.current) {
      audioRef.current?.pause();
      window.tujie.showBoard(false);
    } else {
      window.tujie.showBoard(true);
      audioRef.current?.resume();
    }
  }, []);

  return {
    explain,
    stop,
    active,
    view: state,
    ask: (question: string) => followup({ kind: "question", question }),
    boardShown: boardOpen,
    toggleBoard,
  };
}
