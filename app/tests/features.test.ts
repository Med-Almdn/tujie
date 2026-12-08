// Demo replay and the i18n files: all pure, tested without Electron.
import { describe, expect, it } from "vitest";
import type { Source, Spec } from "@shared/contracts";
import en from "@renderer/i18n/en.json";
import zh from "@renderer/i18n/zh.json";
import { demoEvents, demoGrounding, findQuote } from "@renderer/state/demo";
import { initialPanelState, reducePanel } from "@renderer/state/panelState";
import { readJson } from "./helpers";

const pairs = readJson<{ pairs: Record<string, string> }>("fixtures", "pairs.json").pairs;
const load = (specName: string) => ({
  name: specName,
  spec: readJson<Spec>("fixtures", "specs", specName),
  source: readJson<Source>("fixtures", "sources", pairs[specName]!),
});

describe("demo replay", () => {
  it("finds quotes ignoring case and whitespace runs", () => {
    expect(findQuote("Hello   big\nWorld", "big world")).toEqual([8, 17]);
    expect(findQuote("abc", "zzz")).toBeNull();
  });

  it.each(Object.keys(pairs))("%s replays to a finished drawing with grounded source elements", (name) => {
    const replay = load(name);
    const state = demoEvents(replay).reduce(
      reducePanel,
      reducePanel(initialPanelState, { event: "local_request_started" }),
    );
    expect(state.status).toBe("done");
    expect(state.spec?.title).toBe(replay.spec.title);
    expect(state.source?.source_id).toBe(replay.source.source_id);
    expect(state.requestId).toMatch(/^demo-/);
    const sourceElements = replay.spec.elements.filter((e) => e.kind === "source");
    const grounded = demoGrounding(replay.spec, replay.source).filter((g) => g.ok);
    expect(grounded.length).toBe(sourceElements.length);
    for (const g of grounded) expect(g.boxes?.length).toBeGreaterThan(0);
  });

  it("table cells highlight their own cell box", () => {
    const { spec, source } = load("table_results.json");
    const cellElement = spec.elements.find((e) => e.anchor && "row" in e.anchor)!;
    const anchor = cellElement.anchor as { region: string; row: number; col: number };
    const cell = source.regions.find((r) => r.id === anchor.region)!.cells![anchor.row]![anchor.col]!;
    const g = demoGrounding(spec, source).find((r) => r.element_id === cellElement.id)!;
    expect(g.boxes).toEqual([cell.box ?? source.regions.find((r) => r.id === anchor.region)!.box]);
  });
});

describe("i18n", () => {
  it("en and zh have the same keys", () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
  });
});
