import type { AudioConfig } from '../config/gameConfig';

const MUTE_RAMP = 0.05;

type AudioContextCtor = typeof AudioContext;

/**
 * One AudioContext with gain buses: sfx + music -> master -> speakers. Browsers only let audio
 * start inside a user gesture, so the context is created by the first `unlock()` (click / tap /
 * key); `onReady` listeners then build their nodes. Without Web Audio everything is a silent no-op.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  sfxBus: GainNode | null = null;
  musicBus: GainNode | null = null;
  private master: GainNode | null = null;
  private hidden = false;
  private failed = false;
  private readonly readyListeners: Array<() => void> = [];

  constructor(private readonly cfg: AudioConfig, private soundOn: boolean, private musicOn: boolean) {}

  /** Runs `fn` once the context exists (immediately if it already does). */
  onReady(fn: () => void): void {
    if (this.ctx) fn();
    else this.readyListeners.push(fn);
  }

  private create(): void {
    const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext) as AudioContextCtor | undefined;
    try {
      if (!Ctor) throw new Error('no Web Audio');
      const ctx = new Ctor();
      this.master = ctx.createGain();
      this.master.gain.value = this.cfg.master;
      this.master.connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.soundOn ? this.cfg.sfx : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? this.cfg.music : 0;
      this.musicBus.connect(this.master);
      this.ctx = ctx;
    } catch {
      this.failed = true;
      return;
    }
    for (const fn of this.readyListeners.splice(0)) fn();
  }

  /** Current audio clock (0 without Web Audio). */
  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /** True once the context runs (after a user gesture). */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Call from a user gesture (click / tap / key). Safe to call often. */
  unlock(): void {
    if (this.failed || this.hidden) return;
    if (!this.ctx) this.create();
    if (!this.ctx || this.ctx.state === 'running') return;
    this.ctx.resume().catch(() => undefined);
  }

  /** Tab hidden / portrait overlay: silence everything until visible again. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend().catch(() => undefined);
    else this.ctx.resume().catch(() => undefined);
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    this.ramp(this.sfxBus, on ? this.cfg.sfx : 0);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.ramp(this.musicBus, on ? this.cfg.music : 0);
  }

  private ramp(node: GainNode | null, value: number): void {
    if (!node || !this.ctx) return;
    const g = node.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(value, this.ctx.currentTime, MUTE_RAMP / 3);
  }
}
