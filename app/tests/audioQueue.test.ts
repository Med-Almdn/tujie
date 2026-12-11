import { describe, expect, it } from "vitest";
import { AudioQueue, type Player } from "@renderer/services/AudioQueue";

class FakePlayer implements Player {
  played: string[] = [];
  private onEnded: (() => void) | null = null;
  play(url: string, onEnded: () => void, startMs = 0) {
    this.played.push(startMs ? `${url}@${startMs}` : url);
    this.ms = startMs;
    this.onEnded = onEnded;
  }
  stop() {
    this.onEnded = null;
  }
  ms = 0;
  pausedAt: number | null = null;
  pause() {
    this.pausedAt = this.ms;
  }
  resume() {
    this.pausedAt = null;
  }
  position() {
    return this.ms;
  }
  finish() {
    const done = this.onEnded;
    this.onEnded = null;
    done?.();
  }
}

describe("AudioQueue", () => {
  it("plays clips in order and reports the element being spoken", () => {
    const player = new FakePlayer();
    const speaking: (string | null)[] = [];
    const queue = new AudioQueue(player, (id) => speaking.push(id));
    queue.enqueue({ elementId: "e1", url: "a" });
    queue.enqueue({ elementId: "e2", url: "b" });
    expect(player.played).toEqual(["a"]);
    player.finish();
    player.finish();
    expect(player.played).toEqual(["a", "b"]);
    expect(speaking).toEqual(["e1", "e2", null]);
  });

  it("drops everything when muted or cleared", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    queue.setMuted(true);
    queue.enqueue({ elementId: "e1", url: "a" });
    expect(player.played).toEqual([]);
    queue.setMuted(false);
    queue.enqueue({ elementId: "e1", url: "a" });
    queue.enqueue({ elementId: "e2", url: "b" });
    queue.clear();
    player.finish();
    expect(player.played).toEqual(["a"]);
  });

  it("says where the playback is, and pauses and resumes", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    expect(queue.now()).toBeNull();
    queue.enqueue({ elementId: "e1", url: "a" });
    queue.enqueue({ elementId: "e1", url: "b" });
    player.ms = 420;
    expect(queue.now()).toEqual({ clip: 0, ms: 420 });
    player.finish();
    player.ms = 100;
    expect(queue.now()).toEqual({ clip: 1, ms: 100 });
    queue.pause();
    expect(queue.isPaused()).toBe(true);
    expect(player.pausedAt).toBe(100);
    queue.resume();
    expect(player.pausedAt).toBeNull();
    player.finish();
    expect(queue.now()).toBeNull();
    expect(queue.isBusy()).toBe(false);
  });

  it("waits while paused even when a new clip arrives, and counts clips again after a clear", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    queue.pause();
    queue.enqueue({ elementId: "e1", url: "a" });
    expect(player.played).toEqual([]);
    queue.resume();
    expect(player.played).toEqual(["a"]);
    queue.clear();
    queue.enqueue({ elementId: "e1", url: "a" });
    expect(queue.now()?.clip).toBe(0);
  });

  it("plays a board inserted mid-lesson after the one it was asked on, then goes on", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    const outline = ["b1", "b101", "b2", "b3"]; // b101: the answer to a question asked on b1
    queue.setOrder((clip) => outline.indexOf(clip.boardId ?? ""));
    queue.enqueue({ elementId: "e101", url: "one", boardId: "b1" });
    queue.enqueue({ elementId: "e201", url: "two", boardId: "b2" });
    queue.enqueue({ elementId: "e301", url: "three", boardId: "b3" });
    queue.pause(); // the learner asks while b1 is spoken
    queue.enqueue({ elementId: "e10101", url: "answer", boardId: "b101" });
    expect(queue.jump(3)).toBe(true); // its clip came last: the app goes to it
    player.finish();
    player.finish();
    expect(player.played).toEqual(["one", "answer", "two", "three"]);
  });

  it("puts a late clip in its board's place", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    const outline = ["b1", "b2", "b101", "b3"];
    queue.setOrder((clip) => outline.indexOf(clip.boardId ?? ""));
    queue.enqueue({ elementId: "e101", url: "one", boardId: "b1" });
    queue.enqueue({ elementId: "e301", url: "three", boardId: "b3" });
    queue.enqueue({ elementId: "e10101", url: "answer", boardId: "b101" });
    player.finish();
    player.finish();
    expect(player.played).toEqual(["one", "answer", "three"]);
  });

  it("after the answer, goes back to the board it was asked on, from where it stopped", () => {
    const player = new FakePlayer();
    const queue = new AudioQueue(player, () => undefined);
    const outline = ["b1", "b101", "b2"];
    queue.setOrder((clip) => outline.indexOf(clip.boardId ?? ""));
    queue.enqueue({ elementId: "e101", url: "one", boardId: "b1" });
    queue.enqueue({ elementId: "e201", url: "two", boardId: "b2" });
    queue.pause();
    queue.enqueue({ elementId: "e10101", url: "answer", boardId: "b101" });
    queue.jump(2, { clip: 0, ms: 1200 });
    player.finish();
    expect(queue.now()?.clip).toBe(0); // the glass shows board 1 again, at 1.2 s
    expect(queue.now()?.ms).toBe(1200);
    player.finish();
    player.finish();
    expect(player.played).toEqual(["one", "answer", "one@1200", "two"]);
  });
});
