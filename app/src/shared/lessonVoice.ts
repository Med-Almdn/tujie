// A lesson's voice, kept with it in History: one clip per board, with where each block's part
// starts, so the Study page plays it and writes the board in step. Pure, so tested.

/** A board's clip as the panel sends it to be saved. */
export interface VoiceClipData {
  boardId: string;
  mime: string;
  durationMs: number;
  sections: { elementId: string; ms: number }[];
  data: Uint8Array;
}

/** A saved board clip, as the lesson's record lists it. */
export interface SavedVoiceClip {
  boardId: string;
  /** The file's name in the lesson's voice folder. */
  file: string;
  durationMs: number;
  sections: { elementId: string; ms: number }[];
}

export const VOICE_FOLDER_SUFFIX = ".voice";

/** A safe file name for a board's clip ("b101.wav"); null for an id that is not a board's. */
export function voiceFileName(boardId: string, mime: string): string | null {
  if (!/^b\d{1,4}$/.test(boardId)) return null;
  const ext = mime.includes("mpeg") ? "mp3" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : null;
  return ext ? `${boardId}.${ext}` : null;
}

const ascii = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/** A WAV that was streamed carries placeholder sizes in its header (the length was not known
 * yet): they are set from the bytes, so players can seek in it and know its duration. Other
 * files come back as they are. */
export function fixWavSizes(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 44 || !ascii(bytes, 0, "RIFF") || !ascii(bytes, 8, "WAVE")) return bytes;
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(4, out.length - 8, true);
  // Find the "data" chunk: its size is the rest of the file.
  let at = 12;
  while (at + 8 <= out.length) {
    const size = view.getUint32(at + 4, true);
    if (ascii(out, at, "data")) {
      view.setUint32(at + 4, out.length - at - 8, true);
      return out;
    }
    at += 8 + size + (size % 2);
  }
  return out;
}

/** The blocks the voice has reached at `ms` into a board's clip, and the one being spoken. */
export function blocksAt(
  sections: { elementId: string; ms: number }[],
  blockIds: string[],
  ms: number,
): { shown: Set<string>; active: string | null } {
  if (sections.length === 0) return { shown: new Set(blockIds), active: null };
  const reached = sections.filter((s) => s.ms <= ms);
  const shown = new Set(reached.map((s) => s.elementId));
  // A block the voice does not speak of is written with the block before it.
  let previous = true;
  for (const id of blockIds) {
    const spoken = sections.some((s) => s.elementId === id);
    if (!spoken && previous) shown.add(id);
    previous = shown.has(id);
  }
  return { shown, active: reached[reached.length - 1]?.elementId ?? null };
}
