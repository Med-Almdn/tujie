import { describe, expect, it } from "vitest";
import type { StreamEvent } from "@shared/contracts";
import { initialPanelState, reducePanel, type PanelAction } from "@renderer/state/panelState";
import { readJsonLines } from "./helpers";

describe("panel reducer", () => {
  it("replays a recorded explanation to a finished panel", () => {
    const events = readJsonLines<StreamEvent>("fixtures", "events", "explain_flow.jsonl");
    const actions: PanelAction[] = [{ event: "local_request_started" }, ...events];
    const state = actions.reduce(reducePanel, initialPanelState);

    expect(state.status).toBe("done");
    expect(state.visualType).toBe("flow");
    expect(state.spec?.elements).toHaveLength(4);
    expect(state.partialSpec).toBeNull();
    expect(state.trace.map((step) => step.step)).toEqual(["route", "fill"]);
    expect(state.totalCostCny).toBeCloseTo(0.0502);
  });

  it("shows the partial spec while drawing", () => {
    const events = readJsonLines<StreamEvent>("fixtures", "events", "explain_flow.jsonl");
    const upToPartial = events.slice(0, events.findIndex((e) => e.event === "spec_partial") + 1);
    const state = upToPartial.reduce(reducePanel, initialPanelState);
    expect(state.status).toBe("drawing");
    expect(state.partialSpec?.elements).toHaveLength(2);
  });

  it("keeps the error and its fallback", () => {
    const state = reducePanel(initialPanelState, {
      event: "error",
      request_id: "r",
      code: "model_timeout",
      message: "The model took too long.",
      fallback: "text_card",
    });
    expect(state.status).toBe("error");
    expect(state.error).toEqual({ code: "model_timeout", message: "The model took too long.", fallback: "text_card" });
  });

  it("updates a clip played while it was being made when its exact timings arrive", () => {
    const audio = (streaming: boolean, duration_ms: number, ms: number): StreamEvent => ({
      event: "audio",
      request_id: "r",
      element_id: "e1",
      url: "/audio/live",
      duration_ms,
      part: "say",
      streaming,
      sections: [
        { element_id: "e1", ms: 0 },
        { element_id: "e2", ms },
      ],
    });
    const first = reducePanel(initialPanelState, audio(true, 30000, 15000));
    const exact = reducePanel(first, audio(false, 28000, 12400));
    expect(exact.narration).toHaveLength(1);
    expect(exact.narration[0]).toMatchObject({ durationMs: 28000, sections: [{ ms: 0 }, { ms: 12400 }] });
  });

  it("keeps the drawing during a follow-up and queues narration", () => {
    const events = readJsonLines<StreamEvent>("fixtures", "events", "explain_flow.jsonl");
    const done = events.reduce(reducePanel, initialPanelState);
    const asking = reducePanel(done, { event: "local_followup_started", question: "why scale?" });
    expect(asking.status).toBe("waiting");
    expect(asking.spec).toBe(done.spec);
    expect(asking.question).toBe("why scale?");
    const spoken = reducePanel(asking, {
      event: "audio",
      request_id: "r",
      element_id: "e1",
      url: "/a.mp3",
      duration_ms: 900,
    });
    expect(spoken.narration).toEqual([
      { elementId: "e1", url: "/a.mp3", durationMs: 900, part: null, marks: [], sections: [], boardId: null },
    ]);
    const read = reducePanel(spoken, {
      event: "audio",
      request_id: "r",
      element_id: "e2",
      url: "/b.wav",
      duration_ms: 1200,
      part: "read",
      marks: [{ ms: 100, start: 0, end: 8, words: [0] }],
    });
    expect(read.narration[1]).toMatchObject({ part: "read", marks: [{ ms: 100, words: [0] }] });
  });

  it("keeps the narration script and clears it for a new request or follow-up", () => {
    const segment = {
      element_id: "e1",
      read: "dot product of the query with each key",
      read_language: "en" as const,
      say: "Each query is compared with every key.",
      note: "compare q·k",
      words: [{ text: "dot", box: [10, 20, 30, 14] as [number, number, number, number] }],
    };
    const scripted = reducePanel(initialPanelState, {
      event: "script",
      request_id: "r",
      language: "en",
      segments: [segment],
    });
    expect(scripted.script).toEqual([segment]);
    expect(reducePanel(scripted, { event: "local_followup_started", question: null }).script).toEqual([]);
    expect(reducePanel(scripted, { event: "local_request_started" }).script).toEqual([]);
  });
  it("places a board by its id when an answer was inserted before it", () => {
    const outline = (id: string) => ({ id, title: `Board ${id}`, purpose: "intuition" as const });
    const plan = (ids: string[]): PanelAction =>
      ({
        event: "lesson_plan",
        request_id: "r",
        lesson_id: "L",
        title: "T",
        goal: "G",
        language: "en",
        boards: ids.map(outline),
      }) as PanelAction;
    // The lesson's own request still counts b2 as its board 1 (index 1).
    const b2 = {
      event: "lesson_board",
      request_id: "r",
      lesson_id: "L",
      index: 1,
      complete: true,
      board: { id: "b2", title: "Board b2", purpose: "intuition", blocks: [], beats: [] },
    } as unknown as PanelAction;
    const asked = reducePanel(reducePanel(initialPanelState, plan(["b1", "b2"])), {
      event: "local_aside_started",
      question: "why?",
    });
    expect(asked.lesson?.outline).toHaveLength(2); // the lesson stays while the answer comes
    const state = [plan(["b1", "b101", "b2"]), b2].reduce(reducePanel, asked);
    expect(state.lesson?.boards.map((b) => b?.id ?? null)).toEqual([null, null, "b2"]);
    expect(state.lesson?.complete).toEqual([false, false, true]);
  });
  it("keeps board 1 when the whole lesson plan arrives after it", () => {
    const outline = (id: string) => ({ id, title: `Board ${id}`, purpose: "intuition" as const });
    const plan = (ids: string[]): PanelAction =>
      ({
        event: "lesson_plan",
        request_id: "r",
        lesson_id: "L",
        title: "T",
        goal: "G",
        language: "en",
        boards: ids.map(outline),
      }) as PanelAction;
    const board = {
      event: "lesson_board",
      request_id: "r",
      lesson_id: "L",
      index: 0,
      complete: true,
      board: {
        id: "b1",
        title: "Board b1",
        purpose: "intuition",
        blocks: [{ id: "e101", kind: "text", lines: ["x"] }],
        beats: [{ say: "x" }],
      },
    } as unknown as PanelAction;
    const state = [plan(["b1"]), board, plan(["b1", "b2", "b3"])].reduce(reducePanel, initialPanelState);
    expect(state.lesson?.outline).toHaveLength(3);
    expect(state.lesson?.boards[0]?.id).toBe("b1");
    expect(state.lesson?.complete).toEqual([true, false, false]);
    expect(state.lesson?.boards.slice(1)).toEqual([null, null]);
  });
});
