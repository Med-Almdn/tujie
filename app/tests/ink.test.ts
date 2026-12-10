import { describe, expect, it } from "vitest";
import { InkDoc, addPoint, arrowHead, hits, type InkShape, type StrokeShape } from "@shared/ink";

const line = (id: number): StrokeShape => ({
  id,
  kind: "pen",
  color: "#fff",
  width: 4,
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
});

describe("hit-testing", () => {
  it("touches a pen line near it, not far from it", () => {
    expect(hits(line(1), { x: 50, y: 6 }, 5)).toBe(true);
    expect(hits(line(1), { x: 50, y: 20 }, 5)).toBe(false);
  });
  it("touches a box on its edge, not in its empty middle", () => {
    const box: InkShape = {
      id: 1,
      kind: "rect",
      color: "#fff",
      width: 3,
      from: { x: 0, y: 0 },
      to: { x: 100, y: 100 },
    };
    expect(hits(box, { x: 100, y: 50 }, 4)).toBe(true);
    expect(hits(box, { x: 50, y: 50 }, 4)).toBe(false);
  });
  it("touches a text note anywhere in its box", () => {
    const note: InkShape = {
      id: 1,
      kind: "text",
      color: "#fff",
      at: { x: 10, y: 10 },
      text: "hi",
      size: 20,
      w: 40,
      h: 24,
    };
    expect(hits(note, { x: 30, y: 20 }, 2)).toBe(true);
    expect(hits(note, { x: 90, y: 20 }, 2)).toBe(false);
  });
});

describe("InkDoc", () => {
  it("undoes and redoes adds, erases and clears", () => {
    const doc = new InkDoc();
    doc.add(line(doc.newId()));
    doc.add({
      ...line(doc.newId()),
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
      ],
    });
    expect(doc.eraseAt({ x: 50, y: 0 }, 4)).toBe(true);
    expect(doc.all().map((s) => s.id)).toEqual([2]);
    doc.undo();
    expect(doc.all().map((s) => s.id)).toEqual([1, 2]);
    doc.clear();
    expect(doc.all()).toHaveLength(0);
    doc.undo();
    expect(doc.all()).toHaveLength(2);
    doc.redo();
    expect(doc.all()).toHaveLength(0);
  });
  it("forgets redo after a new change", () => {
    const doc = new InkDoc();
    doc.add(line(doc.newId()));
    doc.undo();
    doc.add(line(doc.newId()));
    expect(doc.canRedo()).toBe(false);
  });
});

describe("helpers", () => {
  it("skips points too close together", () => {
    expect(addPoint([{ x: 0, y: 0 }], { x: 0.5, y: 0.5 })).toHaveLength(1);
    expect(addPoint([{ x: 0, y: 0 }], { x: 5, y: 0 })).toHaveLength(2);
  });
  it("puts the arrow head behind the tip", () => {
    const [a, b] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(a.x).toBeLessThan(100);
    expect(b.x).toBeLessThan(100);
    expect(a.y).toBeCloseTo(-b.y);
  });
});
