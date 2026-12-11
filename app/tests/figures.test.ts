import { describe, expect, it } from "vitest";
import { parseExpr, sampleExpr } from "@shared/expr";
import { cropShape, figureShape, niceRange, plotShape } from "@shared/figures";
import { sketchShape } from "@shared/board";

describe("expressions", () => {
  it.each([
    ["x^2", 3, 9],
    ["-x^2", 3, -9],
    ["2x^2 + 1", 2, 9],
    ["3(x+1)", 1, 6],
    ["0.5*x**2 - 1", 2, 1],
    ["sin(pi/2) * x", 4, 4],
    ["e^x", 0, 1],
    ["sqrt(x) + ln(e)", 4, 3],
    ["|x - 5|", 2, 3],
    ["2^-x", 1, 0.5],
  ])("reads %s as the agent does", (text, x, y) => {
    expect(parseExpr(text)(x)).toBeCloseTo(y, 9);
  });

  it.each(["", "x +", "alert(1)", "constructor", "x)("])("refuses %s", (text) => {
    expect(() => parseExpr(text)).toThrow();
  });

  it("leaves a gap where the function is undefined", () => {
    expect(sampleExpr(parseExpr("ln(x)"), -1)).toBeNull();
    expect(sampleExpr(parseExpr("1/x"), 0)).toBeNull();
  });
});

describe("plot", () => {
  it("draws axes, the curve in its colour, and named points with the tangent between them", () => {
    const shape = plotShape(
      {
        kind: "plot",
        curves: [{ expr: "x^2", label: "f(x) = x²" }],
        x_range: [-2, 2],
        points: [
          { name: "P", x: 1, y: 1 },
          { name: "Q", x: 2, y: 3, label: "" },
        ],
        segments: [{ from: "P", to: "Q", style: "dashed", label: "tangent" }],
      },
      1,
    )!;
    expect(shape.tones).toContain("axis");
    expect(shape.tones).toContain("c1");
    expect(shape.tones).toContain("dashed");
    expect(shape.dots).toHaveLength(2);
    const texts = shape.labels.map((l) => l.text);
    expect(texts).toEqual(expect.arrayContaining(["f(x) = x²", "P", "tangent", "-2", "2"]));
    expect(texts).not.toContain("Q"); // an empty label hides the name
  });

  it("breaks a curve at an asymptote instead of drawing a wall", () => {
    const shape = plotShape({ kind: "plot", curves: [{ expr: "1/x" }], x_range: [-3, 3], y_range: [-4, 4] }, 1)!;
    const curve = shape.strokes[shape.tones!.indexOf("c1")]!;
    expect(curve.match(/M/g)!.length).toBeGreaterThanOrEqual(2);
    expect(curve).not.toContain("NaN");
  });

  it("rounds the axis ends to readable numbers, from 0 when nothing is below it", () => {
    expect(niceRange([0, 4.26])).toEqual([0, 5]);
    expect(niceRange([-0.2, 4.26])).toEqual([0, 5]);
    expect(niceRange([-3.1, 7.9])).toEqual([-5, 10]);
  });

  it("draws nothing for a curve it cannot read", () => {
    expect(plotShape({ kind: "plot", curves: [{ expr: "foo(x)" }] }, 1)).toBeNull();
  });
});

describe("figure", () => {
  it("draws a right triangle to scale, shaded, with its right angle and side labels", () => {
    const shape = figureShape(
      {
        kind: "figure",
        points: [
          { name: "A", x: 0, y: 0 },
          { name: "B", x: 4, y: 0 },
          { name: "C", x: 4, y: 3 },
        ],
        polygons: [{ points: ["A", "B", "C"], color: "yellow" }],
        segments: [{ from: "A", to: "C", label: "c = 5" }],
        angles: [{ at: "B", from: "A", to: "C", right: true }],
      },
      1,
    )!;
    expect(shape.fills).toHaveLength(1);
    expect(shape.dots).toHaveLength(3);
    // to scale: AB (4 units) is 4/3 of BC (3 units) on the board
    const [a, b, c] = shape.dots!;
    expect(Math.abs(b!.x - a!.x) / Math.abs(c!.y - b!.y)).toBeCloseTo(4 / 3, 5);
    expect(c!.y).toBeLessThan(b!.y); // y goes up
    expect(shape.labels.map((l) => l.text)).toEqual(expect.arrayContaining(["A", "B", "C", "c = 5"]));
  });

  it("is reached through sketchShape", () => {
    expect(
      sketchShape({
        kind: "figure",
        points: [
          { name: "O", x: 0, y: 0 },
          { name: "V", x: 3, y: 2 },
        ],
        segments: [{ from: "O", to: "V", style: "arrow" }],
      }),
    ).not.toBeNull();
  });
});

describe("cropShape", () => {
  const crop = {
    kind: "screen_crop" as const,
    image: "data:image/png;base64,AAAA",
    image_size: [720, 200],
    pointers: [
      { quote: "b", label: "lower", box: [100, 150, 200, 170] },
      { quote: "a", label: "upper", box: [100, 20, 200, 40] },
    ],
  };

  it("scales the piece of screen down and labels each ring from a column on its right", () => {
    const shape = cropShape(crop as never, 1)!;
    expect(shape.image).toMatchObject({ width: 360, height: 100 });
    expect(shape.labels.map((l) => l.text)).toEqual(["upper", "lower"]); // top to bottom
    for (const label of shape.labels) expect(label.x).toBeGreaterThan(360);
    expect(shape.labels[1]!.y - shape.labels[0]!.y).toBeGreaterThanOrEqual(34);
    expect(shape.tones!.filter((t) => t === "c1")).toHaveLength(8); // two rings of four sides
  });

  it("draws nothing without an image or a found pointer", () => {
    expect(cropShape({ ...crop, image: null } as never, 1)).toBeNull();
    expect(cropShape({ ...crop, pointers: [{ quote: "x", label: "y" }] } as never, 1)).toBeNull();
  });
});
