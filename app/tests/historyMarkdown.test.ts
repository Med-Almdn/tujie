import { describe, expect, it } from "vitest";
import type { Spec } from "@shared/contracts";
import { dayFolder, fileNameFor, historyMarkdown } from "@shared/historyMarkdown";

const spec = {
  version: 1,
  type: "steps",
  language: "en",
  title: 'How "attention" works',
  summary: "Each word looks at the others.",
  elements: [{ id: "e1", label: "Scores", kind: "source" }],
  glossary: [{ en: "attention", zh: "注意力" }],
  body: {},
} as unknown as Spec;

describe("historyMarkdown", () => {
  const md = historyMarkdown({
    spec,
    source: { text: "line one\nline two" } as never,
    script: [
      {
        element_id: "e1",
        read: "",
        say: "First, scores.",
        note: "",
        board: {
          lines: ["dot product of q and k"],
          marks: [{ text: "dot product", color: "yellow" }],
          sketch: { kind: "chain", items: ["q", "k", "score"] },
        },
      },
    ],
    question: "why softmax?",
    date: new Date("2026-12-10T14:32:00Z"),
  });

  it("starts with front matter the History list reads", () => {
    expect(md).toMatch(/^---\ntitle: "How \\"attention\\" works"\ndate: 2026-12-10T14:32:00.000Z/);
    expect(md).toContain('question: "why softmax?"');
  });
  it("keeps the source, the board, what was said and the glossary", () => {
    expect(md).toContain("> line one\n> line two");
    expect(md).toContain("### 1. Scores\n- <mark>dot product</mark> of q and k");
    expect(md).toContain("q → k → score");
    expect(md).toContain("First, scores.");
    expect(md).toContain("- **attention** · 注意力");
  });
});

describe("file names", () => {
  it("drop characters Windows forbids", () => {
    const d = new Date(2026, 11, 10, 9, 5);
    expect(fileNameFor('a/b: "c"?', d)).toBe("0905 a b c");
    expect(dayFolder(d)).toBe("2026-12-10");
  });
});

describe("new visuals in history", () => {
  it("keeps formulas, comparisons and code readable", () => {
    const md = historyMarkdown({
      spec,
      source: null,
      script: [
        {
          element_id: "e1",
          read: "",
          say: "",
          note: "",
          board: {
            lines: ["x"],
            sketch: { kind: "formula", formula: "E = mc^2", parts: [{ symbol: "m", meaning: "mass" }] },
          },
        },
        {
          element_id: "e1",
          read: "",
          say: "",
          note: "",
          board: { lines: ["y"], sketch: { kind: "compare", left: "TCP", right: "UDP", rows: [["safe", "fast"]] } },
        },
      ],
      question: null,
      date: new Date(),
    });
    expect(md).toContain("```latex\nE = mc^2\n```\n- `m` — mass");
    expect(md).toContain("| TCP | UDP |\n| --- | --- |\n| safe | fast |");
  });
});

describe("a selection's explanation in history", () => {
  it("keeps the figure's labels as its key points (it has no written boards)", () => {
    const figure = {
      ...spec,
      type: "figure",
      title: "Multi-Head Attention",
      elements: [
        { id: "e1", label: "Final linear projection", kind: "source" },
        { id: "e2", label: "Parallel attention heads (h)", kind: "source" },
      ],
    } as unknown as Spec;
    const md = historyMarkdown({ spec: figure, source: null, script: [], question: null, date: new Date("2026-12-12T10:00:00Z") });
    expect(md).toContain("## Key points\n\n- Final linear projection\n- Parallel attention heads (h)");
  });
});
