// Plays narration clips one after another, and says which element is being spoken.
// The player is injected so the queue logic is tested without real audio.

export interface Clip {
  elementId: string;
  url: string;
}

export interface Player {
  play(url: string, onEnded: () => void): void;
  stop(): void;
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
}

export class AudioQueue {
  private readonly pending: Clip[] = [];
  private current: Clip | null = null;
  private muted = false;

  constructor(
    private readonly player: Player,
    private readonly onSpeaking: (elementId: string | null) => void,
  ) {}

  enqueue(clip: Clip): void {
    if (this.muted) return;
    this.pending.push(clip);
    if (!this.current) this.next();
  }

  /** Stops playback and forgets queued clips (new explanation, or the panel was hidden). */
  clear(): void {
    this.pending.length = 0;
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

  private next(): void {
    const clip = this.pending.shift() ?? null;
    this.current = clip;
    this.onSpeaking(clip?.elementId ?? null);
    if (clip) this.player.play(clip.url, () => this.next());
  }
}
