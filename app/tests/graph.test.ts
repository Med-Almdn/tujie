import { describe, expect, it } from "vitest";
import { graphShape, layoutNodes } from "../src/shared/graph";
import type { BoardSketch } from "../src/shared/contracts";

const dijkstra: BoardSketch = {
  kind: "graph",
  nodes: [
    { id: "A", label: "A", col: 0, row: 1, shape: "circle", color: "yellow" },
    { id: "B", label: "B", col: 1, row: 0, shape: "circle" },
    { id: "C", label: "C", col: 1, row: 2, shape: "circle" },
    { id: "D", label: "D", col: 2, row: 1, shape: "circle" },
  ],
  edges: [
    { from: "A", to: "B", label: "4", style: "line" },
    { from: "A", to: "C", label: "1", style: "line", color: "green" },
    { from: "C", to: "D", label: "2", style: "line", color: "green" },
    { from: "B", to: "D", label: "5", style: "line" },
  ],
};

describe("graph sketch", () => {
  it("places nodes on their grid cells and draws one stroke per node and line edge", () => {
    const shape = graphShape(dijkstra, 1)!;
    expect(shape.width).toBe(18 * 2 + 3 * 150);
    expect(shape.height).toBe(18 * 2 + 3 * 104);
    expect(shape.strokes).toHaveLength(4 + 4); // undirected: no arrow heads
    expect(shape.fills).toEqual([{ d: shape.strokes[0], color: "yellow" }]);
    expect(shape.tones!.slice(4)).toEqual([null, "c4", "c4", null]);
    // Node labels inside the circles, then the weights.
    expect(shape.labels.map((l) => l.text)).toEqual(["A", "B", "C", "D", "4", "1", "2", "5"]);
  });

  it("puts arrow heads on directed edges, and dashes a way back", () => {
    const shape = graphShape(
      {
        kind: "graph",
        nodes: [
          { id: "x", label: "input" },
          { id: "y", label: "attention" },
          { id: "z", label: "output" },
        ],
        edges: [
          { from: "x", to: "y" },
          { from: "y", to: "z" },
          { from: "z", to: "x", style: "dashed" },
        ],
      },
      2,
    )!;
    // 3 boxes, 2 arrows (shaft + head) and a dashed shaft with its head.
    expect(shape.strokes).toHaveLength(3 + 4 + 2);
    expect(shape.tones![7]).toBe("dashed");
  });

  it("lays nodes out from the edges when no grid place is given", () => {
    const places = layoutNodes(
      [
        { id: "a", label: "a" },
        { id: "b", label: "b" },
        { id: "c", label: "c" },
        { id: "d", label: "d" },
      ],
      [
        { from: "a", to: "b" },
        { from: "a", to: "c" },
        { from: "b", to: "d" },
        { from: "c", to: "d" },
        { from: "d", to: "a" }, // a cycle stops after a lap
      ],
    );
    expect(places).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
      { col: 2, row: 0 },
    ]);
  });

  it("starts arrows at the edge of a node, not its centre", () => {
    const shape = graphShape(
      {
        kind: "graph",
        nodes: [
          { id: "a", label: "a", col: 0, row: 0, shape: "circle" },
          { id: "b", label: "b", col: 1, row: 0, shape: "circle" },
        ],
        edges: [{ from: "a", to: "b", style: "line" }],
      },
      1,
    )!;
    const start = shape.strokes[2]!.match(/^M ([\d.]+) ([\d.]+)/)!;
    // Centre at 18 + 75 = 93, radius 25 and a 5 px gap.
    expect(Number(start[1])).toBeCloseTo(93 + 30, 0);
  });

  it("needs two nodes", () => {
    expect(graphShape({ kind: "graph", nodes: [{ id: "a", label: "a" }], edges: [] }, 1)).toBeNull();
  });
});
