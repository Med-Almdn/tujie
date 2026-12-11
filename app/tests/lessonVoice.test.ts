import { describe, expect, it } from "vitest";
import { blocksAt, fixWavSizes, voiceFileName } from "@shared/lessonVoice";

function wav(dataBytes: number, placeholder: boolean): Uint8Array {
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const put = (at: number, text: string) => [...text].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  view.setUint32(4, placeholder ? 0xffffffff : 36 + dataBytes, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  put(36, "data");
  view.setUint32(40, placeholder ? 0xffffffff : dataBytes, true);
  return out;
}

describe("a saved voice", () => {
  it("gets the real sizes in a streamed WAV's header", () => {
    const fixed = new DataView(fixWavSizes(wav(1000, true)).buffer);
    expect(fixed.getUint32(4, true)).toBe(1036);
    expect(fixed.getUint32(40, true)).toBe(1000);
    const plain = new Uint8Array([1, 2, 3]);
    expect(fixWavSizes(plain)).toBe(plain);
  });

  it("is saved under a board's own name only", () => {
    expect(voiceFileName("b101", "audio/wav")).toBe("b101.wav");
    expect(voiceFileName("../x", "audio/wav")).toBeNull();
    expect(voiceFileName("b1", "text/html")).toBeNull();
  });

  it("writes a block on the board when the voice reaches it", () => {
    const sections = [
      { elementId: "e101", ms: 0 },
      { elementId: "e103", ms: 4000 },
    ];
    const ids = ["e101", "e102", "e103"];
    const early = blocksAt(sections, ids, 1000);
    expect([...early.shown].sort()).toEqual(["e101", "e102"]); // e102 is not spoken: with e101
    expect(early.active).toBe("e101");
    expect(blocksAt(sections, ids, 4500).active).toBe("e103");
    expect(blocksAt([], ids, 0).shown.size).toBe(3);
  });
});
