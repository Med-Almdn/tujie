// The panel's controller: connects the bridge (main process), the agent client, the audio queue
// and the recorder to the reducer state, and hands plain props to <Panel>.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { FollowupRequest, GlossaryEntry, StreamEvent } from "@shared/contracts";
import { appConfig } from "@shared/appConfig";
import type { Settings, UiLanguage } from "@shared/ipc/channels";
import { t, type MessageKey } from "./i18n";
import type { VoiceStatus } from "./panel/Composer";
import { Panel, type PanelTab } from "./panel/Panel";
import { Welcome } from "./panel/Welcome";
import { AgentClient, NotSupportedError } from "./services/AgentClient";
import { AudioQueue, HtmlAudioPlayer } from "./services/AudioQueue";
import { Recorder } from "./services/Recorder";
import { glossaryFileName, glossaryMarkdown } from "./panel/glossaryMarkdown";
import { demoEvents } from "./state/demo";
import { glassSceneFor } from "./state/glassScene";
import { groundingFor, initialPanelState, reducePanel } from "./state/panelState";

const features = appConfig.features;

export function App() {
  const [state, dispatch] = useReducer(reducePanel, initialPanelState);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [demo, setDemo] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [documentHint, setDocumentHint] = useState<string | null>(null);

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
        if (error instanceof NotSupportedError) {
          setNotice("followupUnavailable");
          dispatch({ event: "local_failed", message: error.message });
        } else {
          dispatch({ event: "local_failed", message: error instanceof Error ? error.message : String(error) });
        }
      }
    },
    [audio, client],
  );

  // Settings: load once, follow changes from the tray.
  useEffect(() => {
    void window.tujie.getSettings().then(setSettings);
    return window.tujie.onSettingsChanged(setSettings);
  }, []);

  useEffect(() => {
    audio().setMuted(!(features.voiceOutput && (settings?.voiceOutput ?? true)));
  }, [audio, settings?.voiceOutput]);

  // A new selection from the hotkey.
  useEffect(() => {
    const unsubscribe = window.tujie.onSelection((selection) => {
      dispatch({ event: "local_request_started" });
      setDemo(false);
      setGlossary([]);
      setExportStatus(null);
      setDocumentHint(selection.documentHint);
      void runStream((agent, onEvent) =>
        agent.explain(
          {
            screen_rect: selection.screenRect,
            crop_png_base64: selection.cropPngBase64,
            clipboard_text: selection.clipboardText,
            document_hint: selection.documentHint,
            language_override: settingsRef.current?.language ?? null,
          },
          onEvent,
        ),
      );
    });
    return () => {
      unsubscribe();
      closeStreamRef.current?.();
      audioRef.current?.clear();
    };
  }, [runStream]);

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
      setGlossary([]);
      setExportStatus(null);
      setDocumentHint(null);
      dispatch({ event: "local_request_started" });
      // A short pause between events so the demo reads like a live run.
      demoEvents(replay).forEach((event, i) => timers.push(setTimeout(() => dispatch(event), 350 * (i + 1))));
    });
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, [audio]);

  // Narration: play each new clip once, in order.
  useEffect(() => {
    if (!clientRef.current) return;
    const fresh = state.narration.slice(playedRef.current);
    playedRef.current = state.narration.length;
    for (const clip of fresh) audio().enqueue({ elementId: clip.elementId, url: clientRef.current.audioUrl(clip.url) });
  }, [audio, state.narration]);

  // Hover (or narration) → highlight the element's source on the real screen.
  const highlightedId = hoveredId ?? speakingId;
  const grounding = highlightedId ? groundingFor(state, highlightedId) : undefined;
  useEffect(() => {
    if (grounding?.boxes && grounding.boxes.length > 0) window.tujie.showHighlight({ boxes: grounding.boxes });
    else window.tujie.clearHighlight();
  }, [grounding]);

  // The glass: the script's notes and underlines, drawn over the real document. Esc wipes it
  // (and stops the voice) until the next answer.
  const [glassWipedFor, setGlassWipedFor] = useState<string | null>(null);
  const { source, script, grounding: allGrounding } = state;
  const scene = useMemo(() => glassSceneFor({ source, script, grounding: allGrounding }), [source, script, allGrounding]);
  useEffect(() => {
    if (scene && glassWipedFor !== state.requestId) window.tujie.showGlass(scene);
    else window.tujie.clearGlass();
  }, [scene, glassWipedFor, state.requestId]);
  useEffect(
    () =>
      window.tujie.onGlassCleared(() => {
        audioRef.current?.clear();
        setGlassWipedFor(stateRef.current.requestId);
      }),
    [],
  );

  const followup = useCallback(
    (request: Omit<FollowupRequest, "request_id">) => {
      const requestId = stateRef.current.requestId;
      if (!requestId) return;
      if (requestId.startsWith("demo-")) return setNotice("demoNoFollowup");
      dispatch({ event: "local_followup_started", question: request.kind === "question" ? (request.question ?? null) : null });
      void runStream((agent, onEvent) => agent.followup({ request_id: requestId, ...request }, onEvent));
    },
    [runStream],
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
      if (result.text.trim()) followup({ kind: "question", question: result.text.trim() });
    } catch (error) {
      console.error("[voice]", error);
      setVoiceStatus("idle");
      setNotice("voiceUnavailable");
    }
  }, [audio, client, followup]);

  // The talk hotkey toggles recording.
  useEffect(() => window.tujie.onVoiceToggle(() => void toggleMic()), [toggleMic]);

  const loadGlossary = useCallback(async () => {
    const documentId = stateRef.current.source?.document_id;
    if (!documentId || stateRef.current.requestId?.startsWith("demo-")) return;
    try {
      setGlossary((await (await client()).glossary(documentId)).entries);
    } catch {
      setGlossary(stateRef.current.spec?.glossary ?? []);
    }
  }, [client]);

  const exportGlossary = async (entries: GlossaryEntry[], language: UiLanguage) => {
    const date = new Date();
    const markdown = glossaryMarkdown(entries, { language, title: state.spec?.title ?? null, documentHint, date });
    try {
      const result = await window.tujie.exportGlossary({ markdown, suggestedName: glossaryFileName(date) });
      if (result.saved) setExportStatus(t(language, "exportSaved", { path: result.path ?? "" }));
    } catch (error) {
      console.error("[glossary export]", error);
      setExportStatus(t(language, "exportFailed"));
    }
  };

  const setLanguage = (language: UiLanguage) => void window.tujie.setSettings({ language }).then(setSettings);

  if (!settings) return null;
  if (settings.language === null) return <Welcome onChoose={setLanguage} />;
  const uiLanguage = settings.language;
  const shownGlossary = glossary.length > 0 ? glossary : (state.spec?.glossary ?? []);

  return (
    <Panel
      state={state}
      uiLanguage={uiLanguage}
      features={features}
      voiceOutput={settings.voiceOutput}
      voiceStatus={voiceStatus}
      highlightedId={highlightedId}
      sourceRange={grounding?.char_range ?? null}
      glossary={shownGlossary}
      notice={notice}
      demo={demo}
      glossaryExportStatus={exportStatus}
      onExportGlossary={() => void exportGlossary(shownGlossary, uiLanguage)}
      onHover={setHoveredId}
      onTab={(tab: PanelTab) => tab === "glossary" && void loadGlossary()}
      onExample={() => followup({ kind: "example" })}
      onAsk={(question) => followup({ kind: "question", question })}
      onMicToggle={() => void toggleMic()}
      onToggleLanguage={() => {
        const next: UiLanguage = uiLanguage === "zh" ? "en" : "zh";
        setLanguage(next);
        // Re-explain what is on screen in the new language.
        if (state.spec && state.spec.language !== next) followup({ kind: "language", language: next });
      }}
      onToggleVoice={() => void window.tujie.setSettings({ voiceOutput: !settings.voiceOutput }).then(setSettings)}
      onHide={() => {
        audio().clear();
        window.tujie.hide();
      }}
    />
  );
}
