// Reducer pattern: the panel's whole state is a pure function of the events it received.
// That makes UI behaviour replayable from recorded event logs (see tests/reducer.test.ts).
import type {
  BoardOutline,
  GroundingResult,
  Language,
  LessonBoard,
  ScriptSegment,
  Source,
  Spec,
  StreamEvent,
  TraceEvent,
  VisualTypeName,
  WordMark,
} from "@shared/contracts";

export type PanelStatus = "idle" | "waiting" | "routed" | "drawing" | "done" | "error";

export interface NarrationClip {
  elementId: string;
  url: string;
  durationMs: number;
  /** With a script: the source words read aloud, or their explanation. */
  part: "read" | "say" | null;
  /** When each word starts in the clip (Windows voices report it). */
  marks: WordMark[];
  /** For one clip that explains several elements: when each one's part starts. */
  sections: { elementId: string; ms: number }[];
  /** In a lesson: the board this clip speaks. */
  boardId?: string | null;
}

/** An answer taught as a lesson: its outline at once, then each board as it is written. */
export interface LessonState {
  id: string;
  title: string;
  goal: string;
  outline: BoardOutline[];
  /** By outline position; null until the board's first blocks arrive. */
  boards: (LessonBoard | null)[];
  /** Whether each board is fully written. */
  complete: boolean[];
}

export interface PanelState {
  status: PanelStatus;
  requestId: string | null;
  visualType: VisualTypeName | null;
  language: Language | null;
  partialSpec: Partial<Spec> | null;
  spec: Spec | null;
  source: Source | null;
  grounding: GroundingResult[];
  narration: NarrationClip[];
  /** What to read aloud, say and write on the glass for each element, in narration order. */
  script: ScriptSegment[];
  lesson: LessonState | null;
  trace: TraceEvent[];
  totalMs: number | null;
  totalCostCny: number | null;
  /** The follow-up question being answered, if any. */
  question: string | null;
  error: { code: string; message: string; fallback: string | null } | null;
}

/** Events created by the app itself (not by the agent). */
export type LocalAction =
  | { event: "local_request_started" }
  | { event: "local_followup_started"; question: string | null }
  /** A question asked mid-lesson: the lesson stays, its answer comes as a new board in it. */
  | { event: "local_aside_started"; question: string }
  /** The learner closed the board: the lesson stops where it is, what was written stays. */
  | { event: "local_stopped" }
  | { event: "local_failed"; message: string };

export type PanelAction = StreamEvent | LocalAction;

export const initialPanelState: PanelState = {
  status: "idle",
  requestId: null,
  visualType: null,
  language: null,
  partialSpec: null,
  spec: null,
  source: null,
  grounding: [],
  narration: [],
  script: [],
  lesson: null,
  trace: [],
  totalMs: null,
  totalCostCny: null,
  question: null,
  error: null,
};

export function reducePanel(state: PanelState, action: PanelAction): PanelState {
  switch (action.event) {
    case "local_request_started":
      return { ...initialPanelState, status: "waiting" };
    case "local_aside_started":
      return { ...state, question: action.question };
    case "local_followup_started":
      // Keep the current drawing and its source on screen until the answer replaces them.
      return {
        ...state,
        status: "waiting",
        question: action.question,
        partialSpec: null,
        narration: [],
        script: [],
        trace: [],
        totalMs: null,
        totalCostCny: null,
        error: null,
      };
    case "local_stopped":
      return state.status === "idle" ? state : { ...state, status: "done" };
    case "local_failed":
      return { ...state, status: "error", error: { code: "local", message: action.message, fallback: null } };
    case "routed":
      return {
        ...state,
        status: "routed",
        requestId: action.request_id,
        visualType: action.visual_type,
        language: action.language,
      };
    case "spec_partial":
      return { ...state, status: "drawing", partialSpec: action.spec as Partial<Spec> };
    case "spec_final":
      return {
        ...state,
        status: "drawing",
        spec: action.spec,
        language: action.spec.language,
        visualType: action.spec.type,
        partialSpec: null,
        grounding: action.grounding ?? [],
        source: action.source ?? state.source,
      };
    case "script":
      return { ...state, script: action.segments };
    case "lesson_plan": {
      // The same lesson comes again once its whole outline is known (board 1 came first, alone):
      // boards already written keep what they have, so the learner stays where they are.
      const same = state.lesson?.id === action.lesson_id ? state.lesson : null;
      const kept = (id: string) => (same ? same.outline.findIndex((b) => b.id === id) : -1);
      return {
        ...state,
        status: "drawing",
        requestId: action.request_id,
        language: action.language,
        source: action.source ?? state.source,
        lesson: {
          id: action.lesson_id,
          title: action.title,
          goal: action.goal,
          outline: action.boards,
          boards: action.boards.map((b) => (kept(b.id) >= 0 ? same!.boards[kept(b.id)]! : null)),
          complete: action.boards.map((b) => (kept(b.id) >= 0 ? same!.complete[kept(b.id)]! : false)),
        },
      };
    }
    case "lesson_board": {
      const lesson = state.lesson;
      if (!lesson || lesson.id !== action.lesson_id) return state;
      // By the board's id: a board inserted mid-lesson (an answer) moves the ones after it, and
      // the lesson's own request still counts places without it.
      const at = lesson.outline.findIndex((b) => b.id === action.board.id);
      if (at < 0) return state;
      return {
        ...state,
        lesson: {
          ...lesson,
          boards: lesson.boards.map((b, i) => (i === at ? action.board : b)),
          complete: lesson.complete.map((c, i) => (i === at ? (action.complete ?? false) : c)),
        },
      };
    }
    case "audio": {
      const clip: NarrationClip = {
        elementId: action.element_id,
        url: action.url,
        durationMs: action.duration_ms,
        part: action.part ?? null,
        marks: action.marks ?? [],
        sections: (action.sections ?? []).map((x) => ({ elementId: x.element_id, ms: x.ms })),
        boardId: action.board_id ?? null,
      };
      // A clip played while it was being made comes again once finished, with its exact length
      // and element starts: it replaces the first event's guesses (and is not played twice).
      const known = state.narration.findIndex((c) => c.url === clip.url);
      if (known >= 0) return { ...state, narration: state.narration.map((c, i) => (i === known ? clip : c)) };
      return { ...state, narration: [...state.narration, clip] };
    }
    case "trace":
      return { ...state, trace: [...state.trace, action] };
    case "done":
      return { ...state, status: "done", totalMs: action.total_ms, totalCostCny: action.total_cost_cny };
    case "error":
      return {
        ...state,
        status: "error",
        error: { code: action.code, message: action.message, fallback: action.fallback ?? null },
      };
    case "hook":
      return state; // The opening sentence belongs to a selection's explanation (selection/selectionState.ts).
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
}

/** Grounding for one element, if the agent found it in the source. */
export function groundingFor(state: PanelState, elementId: string): GroundingResult | undefined {
  return state.grounding.find((g) => g.element_id === elementId && g.ok);
}
