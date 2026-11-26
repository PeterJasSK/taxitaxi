import type { AudioEngine } from './audioEngine';

/** Length of the music loop in the source file (Sunny City, 120 bpm, 40 bars). */
const LOOP_SECONDS = 80;
const FADE = 0.4;

/**
 * Looped CC0 music track. Downloaded in the background after the menu shows and decoded once the
 * audio context exists (first gesture). If the file fails to load the game simply has no music.
 */
export class Music {
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private duckGain: GainNode | null = null;
  private wanted = false;

  constructor(private readonly engine: AudioEngine) {}

  load(url: string): void {
    const data = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`music ${r.status}`))));
    data.catch(() => undefined);
    this.engine.onReady(() => {
      const ctx = this.engine.ctx!;
      this.duckGain = ctx.createGain();
      this.duckGain.connect(this.engine.musicBus!);
      data
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.buffer = buffer;
          if (this.wanted) this.startSource();
        })
        .catch(() => undefined);
    });
  }

  /** Starts the loop (no-op if already playing). */
  play(): void {
    this.wanted = true;
    if (!this.source) this.startSource();
  }

  /** Fades out and stops (game over). */
  stop(): void {
    this.wanted = false;
    const src = this.source;
    const ctx = this.engine.ctx;
    if (!src || !ctx || !this.duckGain) return;
    this.source = null;
    this.duckGain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 3);
    src.stop(ctx.currentTime + FADE);
  }

  /** Lower the music (pause screen) or restore it. */
  duck(factor: number): void {
    const ctx = this.engine.ctx;
    if (!ctx || !this.duckGain || !this.source) return;
    this.duckGain.gain.setTargetAtTime(factor, ctx.currentTime, 0.1);
  }

  private startSource(): void {
    const ctx = this.engine.ctx;
    if (!ctx || !this.buffer || !this.duckGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(LOOP_SECONDS, this.buffer.duration);
    src.connect(this.duckGain);
    this.duckGain.gain.cancelScheduledValues(ctx.currentTime);
    this.duckGain.gain.setValueAtTime(0, ctx.currentTime);
    this.duckGain.gain.setTargetAtTime(1, ctx.currentTime, FADE / 3);
    src.start();
    this.source = src;
  }
}
