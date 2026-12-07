import { describe, expect, it } from "vitest";
import { AudioQueue, type Player } from "@renderer/services/AudioQueue";

class FakePlayer implements Player {
  played: string[] = [];
  private onEnded: (() => void) | null = null;
  play(url: string, onEnded: () => void) {
    this.played.push(url);
    this.onEnded = onEnded;
  }
  stop() {
    this.onEnded = null;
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
});
