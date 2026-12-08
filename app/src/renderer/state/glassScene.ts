// What the glass shows for the current answer: the script's notes beside the selection, each
// element's source lines underlined. Pure, from panel state (the conductor adds timing later).
// Lines and words have boxes only when the text was read from the screen (OCR); copied text
// has none, so its notes point at the selection as a whole.
import type { Box } from "@shared/ipc/channels";
import { unionBox, type GlassScene } from "@shared/glass";
import type { BoardScene } from "@shared/board";
import type { PanelState } from "./panelState";

type SceneState = Pick<PanelState, "source" | "script" | "grounding"> & Partial<Pick<PanelState, "spec">>;

/** The dark board for a script whose segments carry board blocks; every block shown. */
export function boardFor(state: SceneState): BoardScene | undefined {
  const blocks = state.script.flatMap((segment) =>
    segment.board && segment.board.lines.length > 0
      ? [
          {
            id: segment.element_id,
            heading: segment.board.heading ?? undefined,
            lines: segment.board.lines,
            marks: segment.board.marks ?? [],
            sketch: segment.board.sketch ?? undefined,
            shown: true,
            active: false,
          },
        ]
      : [],
  );
  return blocks.length > 0 ? { title: state.spec?.title ?? "", blocks } : undefined;
}

/** The scene for a finished script, or null when there is nothing to draw on the screen. */
export function glassSceneFor(state: SceneState): GlassScene | null {
  const selection = state.source?.screen_rect as Box | undefined;
  if (!selection || state.script.length === 0) return null;
  const board = boardFor(state);
  const scene: GlassScene = { selection, underlines: [], marks: [], notes: [], ...(board ? { board } : {}) };
  let n = 0;
  for (const segment of state.script) {
    if (!segment.note && !state.grounding.some((g) => g.element_id === segment.element_id && g.ok)) continue;
    n += 1;
    const grounding = state.grounding.find((g) => g.element_id === segment.element_id && g.ok);
    const boxes = (grounding?.boxes ?? []) as Box[];
    if (boxes.length > 0) scene.underlines.push({ id: segment.element_id, boxes, n, words: segment.read || undefined });
    if (segment.note) {
      scene.notes.push({ id: segment.element_id, text: segment.note, anchor: unionBox(boxes) ?? selection, n });
    }
  }
  return scene.board || scene.notes.length > 0 || scene.underlines.length > 0 ? scene : null;
}
