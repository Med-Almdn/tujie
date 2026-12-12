import { describe, expect, it } from "vitest";
import { boardColumns, boardRect, handArrow, markedParts, shortNumber, sketchShape } from "@shared/board";
import { glassSceneAt, sceneKey } from "@renderer/state/conductor";
import { initialPanelState, type NarrationClip } from "@renderer/state/panelState";
import type { Source } from "@shared/contracts";

describe("the board on the screen", () => {
  it("covers most of the screen and ends above a toolbar in the lower half", () => {
    const rect = boardRect({ width: 1600, height: 900 }, [{ x: 440, y: 800, width: 720, height: 76 }]);
    expect(rect.x).toBe(Math.round((1600 - rect.width) / 2));
    expect(rect.y + rect.height).toBe(800 - 18);
    expect(rect.width).toBeGreaterThan(1400);
  });

  it("goes below a panel in the upper half, and never gets wider than its maximum", () => {
    const rect = boardRect({ width: 3000, height: 1000 }, [{ x: 1250, y: 10, width: 500, height: 80 }]);
    expect(rect.width).toBe(1500);
    expect(rect.y).toBe(10 + 80 + 18);
    expect(rect.y + rect.height).toBe(1000 - 35);
  });

  it("follows the panel: centred on it, kept on the screen", () => {
    const panel = { x: 100, y: 800, width: 720, height: 76 };
    const moved = boardRect({ width: 1600, height: 900 }, [panel], true);
    expect(moved.x).toBe(32); // the screen's margin: it does not leave the screen
    const right = boardRect({ width: 1600, height: 900 }, [{ ...panel, x: 840 }], true);
    expect(right.x + right.width).toBeLessThanOrEqual(1600 - 32);
    expect(right.x).toBeGreaterThan(moved.x);
  });

  it("is smaller when compact, and still ends just above the panel", () => {
    const panel = { x: 440, y: 800, width: 720, height: 76 };
    const full = boardRect({ width: 1600, height: 900 }, [panel]);
    const small = boardRect({ width: 1600, height: 900 }, [panel], true);
    expect(small.width).toBeLessThan(full.width * 0.7);
    expect(small.height).toBeLessThan(full.height * 0.7);
    expect(small.y + small.height).toBe(800 - 18);
  });

  it("uses more columns on a wide board with many blocks", () => {
    expect(boardColumns(700, 6)).toBe(1);
    expect(boardColumns(1200, 1)).toBe(1);
    expect(boardColumns(1200, 6)).toBe(2);
    expect(boardColumns(1400, 6)).toBe(3);
  });
});

describe("highlighter in a line", () => {
  it("cuts the line around each mark, in order, skipping overlaps and missing text", () => {
    const parts = markedParts("faster air → lower pressure", [
      { text: "lower pressure", color: "yellow" },
      { text: "faster", color: "green" },
      { text: "pressure", color: "pink" },
      { text: "nowhere", color: "blue" },
    ]);
    expect(parts).toEqual([
      { text: "faster", color: "green" },
      { text: " air → " },
      { text: "lower pressure", color: "yellow" },
    ]);
    expect(markedParts("plain", [])).toEqual([{ text: "plain" }]);
  });
});

describe("sketches", () => {
  it("draws a cross with one arrow (shaft and head) and one label per side given", () => {
    const shape = sketchShape({ kind: "cross", up: "Lift", down: "Weight", items: [], rows: [] })!;
    expect(shape.strokes).toHaveLength(4);
    expect(shape.labels.map((l) => l.text)).toEqual(["Lift", "Weight"]);
  });

  it("draws a cycle with an arc and a head between each pair, and a split with a line per item", () => {
    const cycle = sketchShape({ kind: "cycle", items: ["a", "b", "c"], rows: [] })!;
    expect(cycle.strokes).toHaveLength(6);
    const split = sketchShape({ kind: "split", center: "x", items: ["a", "b"], rows: [] })!;
    expect(split.strokes).toHaveLength(2);
    expect(split.labels[0]).toMatchObject({ text: "x", main: true });
  });

  it("leaves chains and tables to text", () => {
    expect(sketchShape({ kind: "chain", items: ["a", "b"], rows: [] })).toBeNull();
    expect(sketchShape({ kind: "table", items: [], rows: [["a", "b"]] })).toBeNull();
  });

  it("draws arrows the same way every time", () => {
    expect(handArrow({ x: 0, y: 0 }, { x: 100, y: 0 }, 3)).toEqual(handArrow({ x: 0, y: 0 }, { x: 100, y: 0 }, 3));
  });
});

describe("the board follows the voice", () => {
  const source = { screen_rect: [100, 200, 900, 400], origin: "ocr" } as unknown as Source;
  const script = ["e1", "e2"].map((id) => ({
    element_id: id,
    read: "",
    say: `say ${id}`,
    note: `note ${id}`,
    words: [],
    board: { lines: [`line ${id}`], marks: [] },
  }));
  const clip: NarrationClip = {
    elementId: "e1",
    url: "/all",
    durationMs: 6000,
    part: "say",
    marks: [],
    sections: [
      { elementId: "e1", ms: 0 },
      { elementId: "e2", ms: 3000 },
    ],
  };
  const spec = { title: "Boiling" } as unknown as typeof initialPanelState.spec;
  const state = { ...initialPanelState, source, script, spec, narration: [clip] };

  it("shows every block without a voice, and none before it starts", () => {
    expect(glassSceneAt(state, null)?.board?.blocks.map((b) => b.shown)).toEqual([true, true]);
    expect(glassSceneAt(state, { clip: -1, ms: 0 })?.board?.blocks.map((b) => b.shown)).toEqual([false, false]);
    expect(glassSceneAt(state, null)?.board?.title).toBe("Boiling");
  });

  it("writes each block when the voice reaches its element", () => {
    const first = glassSceneAt(state, { clip: 0, ms: 1000 })!;
    expect(first.board?.blocks.map((b) => [b.id, b.shown, b.active])).toEqual([
      ["e1", true, true],
      ["e2", false, false],
    ]);
    const second = glassSceneAt(state, { clip: 0, ms: 3500 })!;
    expect(second.board?.blocks.map((b) => [b.shown, b.active])).toEqual([
      [true, false],
      [true, true],
    ]);
    expect(sceneKey(first)).not.toBe(sceneKey(second));
  });
});

describe("new sketches", () => {
  it("draws bars to scale with their values written", () => {
    const shape = sketchShape({ kind: "bars", items: ["A", "B"], values: [50, 100], unit: "%" })!;
    expect(shape.labels.map((l) => l.text)).toEqual(["A", "50%", "B", "100%"]);
    const ends = shape.labels.filter((l) => l.main).map((l) => l.x);
    expect(ends[1]! - 130).toBeGreaterThan((ends[0]! - 130) * 1.6);
  });
  it("puts every event of a timeline on the line, left to right", () => {
    const shape = sketchShape({ kind: "timeline", items: ["a", "b", "c"], dates: ["1", "2", "3"] })!;
    const xs = shape.labels.filter((l) => l.main).map((l) => l.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(Math.max(...xs)).toBeLessThan(shape.width);
  });
  it("writes numbers short", () => {
    expect(shortNumber(1_500_000)).toBe("1.5M");
    expect(shortNumber(12.5, "kg")).toBe("12.5 kg");
    expect(shortNumber(3.14159)).toBe("3.14");
  });
});
