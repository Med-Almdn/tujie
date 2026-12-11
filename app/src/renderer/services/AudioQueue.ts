// Plays narration clips one after another, says which element is being spoken, and where the
// playback is (clip and time), the clock the glass follows. The player is injected so the queue
// logic is tested without real audio.
import type { Playhead } from "../state/conductor";

export interface Clip {
  elementId: string;
  url: string;
  /** The lesson board it voices: clips are played in the boards' order (see setOrder). */
  boardId?: string | null;
}

export interface Player {
  play(url: string, onEnded: () => void): void;
  stop(): void;
  pause(): void;
  resume(): void;
  /** Milliseconds into the clip being played. */
  position(): number;
}

export class HtmlAudioPlayer implements Player {
  private audio: HTMLAudioElement | null = null;

  play(url: string, onEnded: () => void): void {
    this.stop();
    const audio = new Audio(url);
    audio.onended = onEnded;
    audio.onerror = onEnded; // a broken clip must not block the rest
    this.audio = audio;
    void audio.play().catch(onEnded);
  }

  stop(): void {
    if (!this.audio) return;
    this.audio.onended = null;
    this.audio.onerror = null;
    this.audio.pause();
    this.audio = null;
  }

  pause(): void {
    this.audio?.pause();
  }

  resume(): void {
    void this.audio?.play().catch(() => undefined);
  }

  position(): number {
    return (this.audio?.currentTime ?? 0) * 1000;
  }
}

export class AudioQueue {
  private readonly pending: Clip[] = [];
  /** Every clip enqueued since the last clear, in order: a lesson can go back to one. */
  private readonly history: Clip[] = [];
  private current: Clip | null = null;
  /** Clips enqueued since the last clear: the current clip's index is counted from here. */
  private enqueued = 0;
  private muted = false;
  private paused = false;
  /** Where a clip's board is in the lesson now; null plays clips in the order they came. */
  private order: ((clip: Clip) => number) | null = null;

  constructor(
    private readonly player: Player,
    private readonly onSpeaking: (elementId: string | null) => void,
  ) {}

  enqueue(clip: Clip): void {
    if (this.muted) return;
    this.pending.push(clip);
    this.history.push(clip);
    this.enqueued += 1;
    if (!this.current && !this.paused) this.next();
  }

  /** Stops playback and forgets queued clips (new explanation, or the panel was hidden). */
  clear(): void {
    this.pending.length = 0;
    this.history.length = 0;
    this.enqueued = 0;
    this.paused = false;
    this.player.stop();
    if (this.current) {
      this.current = null;
      this.onSpeaking(null);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.clear();
  }

  pause(): void {
    this.paused = true;
    this.player.pause();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.current) this.player.resume();
    else this.next();
  }

  /** Plays clips by their board's place in the lesson: a board inserted mid-lesson (the answer
   * to a question) is played after the board it was asked on, before the ones after it, even
   * though its clip came last. */
  setOrder(order: ((clip: Clip) => number) | null): void {
    this.order = order;
  }

  /** Plays clip `index` (counted like `now().clip`) from its start, then the ones after it. */
  jump(index: number): boolean {
    const clip = this.history[index];
    if (!clip) return false;
    const order = this.order;
    const after = order
      ? this.history.filter(
          (other, i) => i !== index && (order(other) > order(clip) || (order(other) === order(clip) && i > index)),
        )
      : this.history.slice(index + 1);
    this.pending.splice(0, this.pending.length, ...after);
    this.paused = false;
    this.player.stop();
    this.current = clip;
    this.onSpeaking(clip.elementId);
    this.player.play(clip.url, () => this.next());
    return true;
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** True while a clip is playing or paused, or clips wait their turn. */
  isBusy(): boolean {
    return this.current !== null || this.pending.length > 0;
  }

  /** The clip being played (its index among the clips enqueued since the last clear) and
   * how far into it; null when nothing is playing. */
  now(): Playhead | null {
    if (!this.current) return null;
    return { clip: this.history.indexOf(this.current), ms: this.player.position() };
  }

  private next(): void {
    let at = 0;
    const order = this.order;
    if (order) {
      for (let i = 1; i < this.pending.length; i++) if (order(this.pending[i]!) < order(this.pending[at]!)) at = i;
    }
    const clip = this.pending.splice(at, 1)[0] ?? null;
    this.current = clip;
    this.onSpeaking(clip?.elementId ?? null);
    if (clip) this.player.play(clip.url, () => this.next());
  }
}
