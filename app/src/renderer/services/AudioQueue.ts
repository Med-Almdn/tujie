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

/** A clip played again from part-way, right after another one (see `jump`'s `comeBack`). */
interface Replay extends Clip {
  /** Its index among the clips enqueued (like `now().clip`). */
  source: number;
  startMs: number;
  /** Played right after this clip, before what comes after it. */
  after: Clip;
}

function isReplay(clip: Clip): clip is Replay {
  return "source" in clip;
}

export interface Player {
  /** Plays from `startMs` into the clip (0 when left out). */
  play(url: string, onEnded: () => void, startMs?: number): void;
  stop(): void;
  pause(): void;
  resume(): void;
  /** Milliseconds into the clip being played. */
  position(): number;
}

/** A clip that fails or stalls part-way (a streamed clip whose connection drops) is started
 * again from where it stopped, twice, before the player gives up on it and goes on. */
const RETRIES = 2;
const STALL_MS = 8000;

export class HtmlAudioPlayer implements Player {
  private audio: HTMLAudioElement | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;

  play(url: string, onEnded: () => void, startMs = 0): void {
    this.stop();
    let from = startMs;
    let tries = 0;
    const open = () => {
      const audio = new Audio(url);
      this.audio = audio;
      const current = () => this.audio === audio;
      const fail = () => {
        if (!current()) return;
        console.warn("[audio] clip failed", url, audio.error?.message, `try ${tries + 1}`);
        this.disarm();
        from = Math.max(from, audio.currentTime * 1000);
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        if (tries++ < RETRIES) setTimeout(() => current() && open(), 500);
        else onEnded();
      };
      audio.onended = () => {
        this.disarm();
        onEnded();
      };
      audio.onerror = fail;
      // Waiting for sound that does not come: after a while it is treated as a failure.
      audio.addEventListener("waiting", () => {
        this.disarm();
        this.watchdog = setTimeout(fail, STALL_MS);
      });
      for (const name of ["playing", "timeupdate"]) audio.addEventListener(name, () => this.disarm());
      if (from > 0) {
        // A clip still being streamed cannot seek: it is then played from its start.
        audio.addEventListener(
          "loadedmetadata",
          () => {
            if (Number.isFinite(audio.duration) && audio.duration * 1000 > from) audio.currentTime = from / 1000;
          },
          { once: true },
        );
      }
      void audio.play().catch(fail);
    };
    open();
  }

  private disarm(): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  stop(): void {
    this.disarm();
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

  /** Where a clip is played: its board's place, or just after the clip a replay follows. */
  private rank(clip: Clip): number {
    if (isReplay(clip)) return this.rank(clip.after) + 0.5;
    return this.order ? this.order(clip) : this.history.indexOf(clip);
  }

  /** Plays clip `index` (counted like `now().clip`) from its start, then the ones after it.
   * With `comeBack`, clip `comeBack.clip` is played again from `comeBack.ms` right after it:
   * the board the learner asked on goes on where it was stopped, after the answer. */
  jump(index: number, comeBack?: { clip: number; ms: number }): boolean {
    const clip = this.history[index];
    if (!clip) return false;
    const order = this.order;
    const after = order
      ? this.history.filter(
          (other, i) => i !== index && (order(other) > order(clip) || (order(other) === order(clip) && i > index)),
        )
      : this.history.slice(index + 1);
    const back = comeBack ? this.history[comeBack.clip] : undefined;
    if (back && comeBack && back !== clip) {
      const { clip: source, ms } = comeBack;
      const replay: Replay = { ...back, source, startMs: ms, after: clip };
      after.push(replay);
    }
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
    const clip = isReplay(this.current) ? this.current.source : this.history.indexOf(this.current);
    return { clip, ms: this.player.position() };
  }

  private next(): void {
    let at = 0;
    if (this.order || this.pending.some(isReplay)) {
      for (let i = 1; i < this.pending.length; i++)
        if (this.rank(this.pending[i]!) < this.rank(this.pending[at]!)) at = i;
    }
    const clip = this.pending.splice(at, 1)[0] ?? null;
    this.current = clip;
    this.onSpeaking(clip?.elementId ?? null);
    if (clip) this.player.play(clip.url, () => this.next(), isReplay(clip) ? clip.startMs : 0);
  }
}
