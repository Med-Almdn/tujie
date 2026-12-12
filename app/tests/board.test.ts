import { describe, expect, it } from "vitest";
import { boardColumns, boardRect, handArrow, keepTogether, markedParts, shortNumber, sketchShape } from "@shared/board";
import { glassSceneAt, sceneKey } from "@renderer/state/conductor";
import { initialPanelState, type NarrationClip } from "@renderer/state/panelState";
import type { Source } from "@shared/contracts";

describe("the board on the screen", () => {
  const screen = { width: 1600, height: 900 };
  const margin = 32; // 3.5% of the screen's short side

  it("is 90% of the room the screen leaves, and ends just above a panel in the lower half", () => {
    const panel = { x: 440, y: 800, width: 720, height: 76 };
    const rect = boardRect(screen, [panel]);
    expect(rect.width).toBe(Math.round(Math.min(1500, 1600 - margin * 2) * 0.9));
    expect(rect.height).toBe(Math.round((900 - margin * 2 - 76 - 18) * 0.9));
    expect(rect.x).toBe(Math.round(800 - rect.width / 2)); // centred on the panel
    expect(rect.y + rect.height).toBe(800 - 18);
  });

  it("goes below a panel in the upper half, and never gets wider than its maximum", () => {
    const rect = boardRect({ width: 3000, height: 1000 }, [{ x: 1250, y: 10, width: 500, height: 80 }]);
    expect(rect.width).toBe(1500 * 0.9);
    expect(rect.y).toBe(10 + 80 + 18);
  });

  it("keeps its size wherever the panel goes: the panel moves it, never resizes it", () => {
    const low = boardRect(screen, [{ x: 440, y: 800, width: 720, height: 76 }]);
    const higher = boardRect(screen, [{ x: 500, y: 760, width: 720, height: 76 }]);
    expect([higher.width, higher.height]).toEqual([low.width, low.height]);
    expect(higher.x - low.x).toBe(60);
    expect(higher.y - low.y).toBe(-40);
  });

  it("is a tall, narrow column when made smaller, still against the panel", () => {
    const panel = { x: 440, y: 800, width: 720, height: 76 };
    const full = boardRect(screen, [panel]);
    const column = boardRect(screen, [panel], true);
    expect(column.width).toBe(480); // 30% of the screen's width
    expect(column.height).toBe(full.height);
    expect(column.height).toBeGreaterThan(column.width);
    expect(column.y + column.height).toBe(800 - 18);
    expect(column.x).toBe(800 - 240);
  });

  it("stops the panel where its board would leave the screen", () => {
    const at = { x: 440, y: 800, width: 720, height: 76 };
    expect(keepTogether(screen, at)).toEqual(at); // it fits: unchanged
    const far = keepTogether(screen, { ...at, x: -300, y: 600 }); // left, and up into the board's room
    const board = boardRect(screen, [far]);
    expect(board.x).toBeGreaterThanOrEqual(margin);
    expect(board.y).toBeGreaterThanOrEqual(margin);
    expect(board.x + board.width / 2).toBe(far.x + far.width / 2); // still centred on it
    expect(board.y + board.height).toBe(far.y - 18); // still against it
    // The narrow column leaves the panel much further to go.
    const free = keepTogether(screen, { ...at, x: 0, y: 820 }, true);
    expect(free.x).toBeLessThan(far.x);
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
