import type { AudioConfig } from '../config/gameConfig';
import type { AudioEngine } from './audioEngine';

// Synthesised sound effects: oscillators and filtered noise with short envelopes, built per
// play from one shared noise buffer. Arcade-flavoured on purpose; no audio files.

type Wave = OscillatorType;

interface Voice {
  end: number;
  stop: () => void;
}

const NOISE_SECONDS = 1;

export class Sfx {
  private noise: AudioBuffer | null = null;
  private readonly voices: Voice[] = [];

  constructor(private readonly engine: AudioEngine, private readonly cfg: AudioConfig) {
    engine.onReady(() => {
      const ctx = engine.ctx!;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    });
  }

  // --- Recipes ---------------------------------------------------------------------------

  /** Static hit (wall, pole, planter): low thud + scrape, scaled by impact 0..1. */
  thud(intensity: number): void {
    const k = clamp01(intensity);
    this.noiseBurst(0, 0.18, 'lowpass', 320, 1, 0.9 * k);
    this.tone(0, 0.22, 'sine', 90, 38, 0.8 * k);
    this.noiseBurst(0.01, 0.22, 'bandpass', 2400, 1.2, 0.25 * k);
  }

  /** Car crash: crunchy noise + metallic ring, scaled by impact 0..1. */
  crash(intensity: number): void {
    const k = 0.45 + 0.55 * clamp01(intensity);
    this.noiseBurst(0, 0.4, 'lowpass', 1800, 0.8, 0.9 * k);
    this.noiseBurst(0, 0.12, 'highpass', 3500, 0.7, 0.35 * k);
    this.tone(0, 0.25, 'sine', 110, 45, 0.7 * k);
    this.tone(0.01, 0.3, 'square', 523, 480, 0.07 * k);
    this.tone(0.01, 0.35, 'square', 787, 700, 0.05 * k);
  }

  /** Short police siren whoop. */
  siren(): void {
    this.sweep(0.05, 0.6, 'sawtooth', [680, 1150, 680], 0.12, 2200);
  }

  /** "Time lost": descending blip. */
  penalty(): void {
    this.tone(0.06, 0.28, 'square', 660, 200, 0.12);
  }

  /** Door thunk + rising two-note chime. */
  pickUp(): void {
    this.noiseBurst(0, 0.08, 'lowpass', 500, 1, 0.5);
    this.note(0.06, 0.18, 'triangle', 1046.5, 0.3);
    this.note(0.16, 0.3, 'triangle', 1568, 0.3);
  }

  /** Ka-ching: click, quick arpeggio and a bell. */
  delivered(): void {
    this.noiseBurst(0, 0.05, 'highpass', 4000, 0.7, 0.4);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.note(0.04 + i * 0.065, 0.16, 'square', f, 0.09));
    this.note(0.3, 0.7, 'sine', 2093, 0.25);
    this.note(0.3, 0.7, 'sine', 2637, 0.18);
  }

  /** Coffee: slurp sweep + bubbles. */
  coffee(): void {
    this.noiseSweep(0, 0.28, 400, 1800, 0.45);
    for (let i = 0; i < 3; i++) this.tone(0.12 + i * 0.07, 0.08, 'sine', 300 + i * 150, 900 + i * 200, 0.22);
  }

  /** Descending three-note sting. */
  gameOver(): void {
    [392, 329.63, 261.63].forEach((f, i) => this.note(i * 0.26, i === 2 ? 0.8 : 0.28, 'triangle', f, 0.35));
    this.note(0.52, 0.8, 'sine', 130.81, 0.25);
  }

  click(): void {
    this.tone(0, 0.04, 'sine', 1300, 900, 0.18);
  }

  /** Low-time warning tick. */
  tick(): void {
    this.note(0, 0.07, 'square', 1000, 0.12);
  }

  // --- Building blocks --------------------------------------------------------------------

  private get ready(): boolean {
    return this.engine.running && this.engine.sfxBus !== null;
  }

  /** Registers a voice; drops the oldest when the voice limit is reached. */
  private voice(end: number, nodes: AudioScheduledSourceNode[]): void {
    while (this.voices.length >= this.cfg.maxVoices) this.voices.shift()!.stop();
    const v: Voice = {
      end,
      stop: () => {
        for (const n of nodes) {
          try {
            n.stop();
          } catch {
            // Already stopped.
          }
        }
      },
    };
    this.voices.push(v);
    nodes[0]!.onended = () => {
      const i = this.voices.indexOf(v);
      if (i >= 0) this.voices.splice(i, 1);
    };
  }

  private envelope(t0: number, dur: number, peak: number): GainNode {
    const ctx = this.engine.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + Math.min(0.01, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(this.engine.sfxBus!);
    return g;
  }

  private tone(delay: number, dur: number, wave: Wave, f0: number, f1: number, peak: number): void {
    if (!this.ready || peak <= 0) return;
    const ctx = this.engine.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    osc.connect(this.envelope(t0, dur, peak));
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    this.voice(t0 + dur, [osc]);
  }

  private note(delay: number, dur: number, wave: Wave, f: number, peak: number): void {
    this.tone(delay, dur, wave, f, f, peak);
  }

  /** Oscillator gliding through several frequencies, through a lowpass. */
  private sweep(delay: number, dur: number, wave: Wave, freqs: number[], peak: number, cutoff: number): void {
    if (!this.ready) return;
    const ctx = this.engine.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = wave;
    freqs.forEach((f, i) => osc.frequency.linearRampToValueAtTime(f, t0 + (dur * i) / (freqs.length - 1)));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    osc.connect(filter).connect(this.envelope(t0, dur, peak));
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    this.voice(t0 + dur, [osc]);
  }

  private noiseSource(t0: number, dur: number): AudioBufferSourceNode {
    const ctx = this.engine.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.start(t0, Math.random() * (NOISE_SECONDS - Math.min(dur, NOISE_SECONDS * 0.9)));
    src.stop(t0 + dur + 0.02);
    return src;
  }

  private noiseBurst(delay: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number): void {
    if (!this.ready || !this.noise || peak <= 0) return;
    const ctx = this.engine.ctx!;
    const t0 = ctx.currentTime + delay;
    const src = this.noiseSource(t0, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    src.connect(filter).connect(this.envelope(t0, dur, peak));
    this.voice(t0 + dur, [src]);
  }

  /** Band-passed noise whose centre glides f0 -> f1 (slurp). */
  private noiseSweep(delay: number, dur: number, f0: number, f1: number, peak: number): void {
    if (!this.ready || !this.noise) return;
    const ctx = this.engine.ctx!;
    const t0 = ctx.currentTime + delay;
    const src = this.noiseSource(t0, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    src.connect(filter).connect(this.envelope(t0, dur, peak));
    this.voice(t0 + dur, [src]);
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
