// The conductor's rule: one clock (the narration's playhead) decides what the glass shows.
// - An element's source lines are underlined when the voice reaches it (its read clip starts).
// - While its source words are read aloud, each spoken word lights up its words on screen; the
//   word being spoken is darker, the ones already read stay lit until the element is done.
// - Its note is written when the explanation (its say clip) starts.
// - Elements already explained keep their underline and note; the next ones are not drawn yet.
// Pure, so every moment of a narration can be tested.
import type { Box } from "@shared/ipc/channels";
import type { GlassMark, GlassScene } from "@shared/glass";
import { glassSceneFor } from "./glassScene";
import type { NarrationClip, PanelState } from "./panelState";

/** Where the narration is: which clip (in arrival order) and how far into it. */
export interface Playhead {
  clip: number;
  ms: number;
}

type SceneState = Pick<PanelState, "source" | "script" | "grounding" | "narration"> &
  Partial<Pick<PanelState, "spec" | "lesson">>;

/** In a lesson: the board the voice is on at `head` (its clip names it); null if unknown. */
export function lessonBoardAt(state: Pick<PanelState, "narration" | "lesson">, head: Playhead | null): number | null {
  const boardId = head ? state.narration[head.clip]?.boardId : null;
  const index = boardId && state.lesson ? state.lesson.outline.findIndex((b) => b.id === boardId) : -1;
  return index >= 0 ? index : null;
}

/** Where the voice picks a board up again after the learner's question was answered: the clip it
 * was stopped in, from the start of the block being spoken (heard again whole, so the sentence
 * makes sense). Null when it was not speaking `boardId` (the learner had moved to another board). */
export function comeBackPoint(
  narration: NarrationClip[],
  head: Playhead | null,
  boardId: string | undefined,
): { clip: number; ms: number } | null {
  const clip = head ? narration[head.clip] : undefined;
  if (!head || !clip || !boardId || clip.boardId !== boardId) return null;
  const starts = clip.sections.map((section) => section.ms).filter((ms) => ms <= head.ms);
  return { clip: head.clip, ms: starts.length > 0 ? Math.max(...starts) : 0 };
}

/** One element's turn in the narration: a clip, or one section of a clip that explains several. */
interface Turn {
  elementId: string;
  part: NarrationClip["part"];
}

/** The turns the voice has reached at `head`, in order; the last one is being spoken. */
export function turnsAt(narration: NarrationClip[], head: Playhead): Turn[] {
  const turns: Turn[] = [];
  narration.slice(0, head.clip + 1).forEach((clip, index) => {
    if (clip.sections.length === 0) {
      turns.push({ elementId: clip.elementId, part: clip.part });
      return;
    }
    const playing = index === head.clip;
    clip.sections.forEach((section, i) => {
      if (i === 0 || !playing || section.ms <= head.ms) turns.push({ elementId: section.elementId, part: clip.part });
    });
  });
  return turns;
}

/** The glass at `head`. Without a playhead (no voice) everything is shown at once. */
export function glassSceneAt(state: SceneState, head: Playhead | null, boardIndex = 0): GlassScene | null {
  const full = glassSceneFor(state, boardIndex);
  if (!full || head === null) return full;
  const turns = turnsAt(state.narration, head);
  if (turns.length === 0) {
    const board = full.board && { ...full.board, blocks: full.board.blocks.map((b) => ({ ...b, shown: false })) };
    return { ...full, underlines: [], notes: [], marks: [], ...(board ? { board } : {}) };
  }

  const reached = new Set(turns.map((c) => c.elementId));
  // A note is written when its explanation starts; narration without a script has no "say"
  // clips, so there the note comes with the element's first clip.
  const explained = new Set(turns.filter((c) => c.part !== "read").map((c) => c.elementId));
  const current = turns[turns.length - 1]!;
  const clip = state.narration[head.clip];
  return {
    selection: full.selection,
    underlines: full.underlines
      .filter((u) => reached.has(u.id))
      .map((u) => ({ ...u, active: u.id === current.elementId })),
    notes: full.notes.filter((n) => explained.has(n.id)).map((n) => ({ ...n, active: n.id === current.elementId })),
    marks: clip && clip.part === "read" ? marksAt(state, clip, head.ms) : [],
    ...(full.board
      ? {
          board: {
            ...full.board,
            blocks: full.board.blocks.map((b) => ({
              ...b,
              shown: reached.has(b.id),
              active: b.id === current.elementId,
            })),
          },
        }
      : {}),
  };
}

/** The words lit up `ms` into a read clip: all spoken so far, the last one marked current. */
export function marksAt(state: Pick<PanelState, "script">, clip: NarrationClip, ms: number): GlassMark[] {
  const words = state.script.find((s) => s.element_id === clip.elementId)?.words ?? [];
  const spoken = clip.marks.filter((m) => m.ms <= ms);
  const marks: GlassMark[] = [];
  spoken.forEach((mark, index) => {
    const now = index === spoken.length - 1;
    for (const i of mark.words ?? []) {
      const word = words[i];
      if (word) marks.push({ box: word.box as Box, current: now });
    }
  });
  return marks;
}

/** A short key for a scene: the glass is redrawn only when it changes. */
export function sceneKey(scene: GlassScene | null): string {
  if (!scene) return "none";
  const current = scene.marks.filter((m) => m.current).map((m) => m.box.join(","));
  return [
    scene.underlines.map((u) => `${u.id}${u.active === false ? "-" : ""}`).join(","),
    scene.notes.map((n) => `${n.id}${n.active === false ? "-" : ""}`).join(","),
    scene.marks.length,
    current.join(";"),
    (scene.board?.blocks ?? []).map((b) => `${b.shown ? "+" : "-"}${b.active ? "*" : ""}`).join(""),
    scene.board?.deck
      ? `${scene.board.deck.boardId}${scene.board.deck.writing ? "…" : ""}${scene.board.deck.paused ? "‖" : ""}`
      : "",
  ].join("|");
}

/**
 * What the diagram in the panel shows at `head`: the elements the voice has not reached yet are
 * held back, the one being explained is marked current. Elements the narration never speaks
 * about (no script segment) are always shown. `null` means show the whole diagram as it is.
 */
export interface Reveal {
  hidden: string[];
  current: string | null;
}

export function revealAt(state: Pick<PanelState, "script" | "narration">, head: Playhead | null): Reveal | null {
  if (head === null) return null;
  const spoken = new Set(state.script.map((s) => s.element_id));
  for (const clip of state.narration) {
    spoken.add(clip.elementId);
    for (const section of clip.sections) spoken.add(section.elementId);
  }
  const turns = turnsAt(state.narration, head);
  const reached = new Set(turns.map((c) => c.elementId));
  const current = turns.length > 0 ? turns[turns.length - 1]!.elementId : null;
  return { hidden: [...spoken].filter((id) => !reached.has(id)), current };
}

/** A short key for a reveal: the panel re-renders only when it changes. */
export function revealKey(reveal: Reveal | null): string {
  return reveal ? `${reveal.hidden.join(",")}|${reveal.current ?? ""}` : "all";
}
