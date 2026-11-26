import type { AudioConfig } from '../config/gameConfig';
import type { AudioEngine } from './audioEngine';

const SMOOTH = 0.06;
const DETUNE_RATIO = 1.012;

/**
 * Continuous engine voice: two detuned oscillators (sawtooth + square an octave down) through a
 * lowpass. Created once and left running; `update` steers pitch / brightness / level with
 * smoothed parameter targets, and level 0 while not driving.
 */
export class EngineSound {
  private saw: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;

  constructor(private readonly engine: AudioEngine, private readonly cfg: AudioConfig) {
    engine.onReady(() => this.build());
  }

  private build(): void {
    const ctx = this.engine.ctx!;
    const cfg = this.cfg;
    this.saw = ctx.createOscillator();
    this.saw.type = 'sawtooth';
    this.sub = ctx.createOscillator();
    this.sub.type = 'square';
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 2;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.saw.connect(this.filter);
    this.sub.connect(subGain).connect(this.filter);
    this.filter.connect(this.gain).connect(this.engine.sfxBus!);
    this.saw.frequency.value = cfg.engineIdleHz;
    this.sub.frequency.value = cfg.engineIdleHz / 2;
    this.saw.start();
    this.sub.start();
  }

  /**
   * speedRatio = |speed| / base max speed (above 1 while boosted); throttle = accelerating;
   * active = false silences the engine (menu, pause, game over).
   */
  update(active: boolean, speedRatio: number, throttle: boolean, boosted: boolean, reversing: boolean): void {
    if (!this.saw || !this.sub || !this.filter || !this.gain) return;
    const t = this.engine.now;
    const c = this.cfg;
    const r = Math.max(0, speedRatio);
    let hz = c.engineIdleHz + (c.engineMaxHz - c.engineIdleHz) * Math.min(1, r);
    if (r > 1) hz += (c.engineBoostHz - c.engineMaxHz) * Math.min(1, (r - 1) / 0.3);
    if (reversing) hz *= 0.8;
    const load = throttle ? 1 : 0.55;
    const cutoff = 350 + 2600 * Math.min(1.3, r) * load + (boosted ? 800 : 0);
    const level = active ? c.engineVolume * (0.45 + 0.4 * load + 0.15 * Math.min(1, r)) : 0;
    this.saw.frequency.setTargetAtTime(hz, t, SMOOTH);
    this.sub.frequency.setTargetAtTime((hz / 2) * DETUNE_RATIO, t, SMOOTH);
    this.filter.frequency.setTargetAtTime(cutoff, t, SMOOTH);
    this.gain.gain.setTargetAtTime(level, t, active ? SMOOTH : 0.03);
  }
}
