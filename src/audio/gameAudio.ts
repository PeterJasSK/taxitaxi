import type { GameConfig } from '../config/gameConfig';
import type { InputState } from '../input/inputState';
import type { SimEvent } from '../sim/events';
import type { GamePhase } from '../sim/session';
import type { World } from '../sim/world';
import { AudioEngine } from './audioEngine';
import { EngineSound } from './engineSound';
import { Music } from './music';
import { Sfx } from './sfx';

/**
 * The only consumer of audio: turns sim events, phase changes and per-frame taxi state into
 * sound. The simulation never imports anything from here.
 */
export class GameAudio {
  private readonly engine: AudioEngine;
  private readonly sfx: Sfx;
  private readonly motor: EngineSound;
  private readonly music: Music;
  private phase: GamePhase = 'menu';
  private lastTickSecond = Infinity;

  constructor(private readonly cfg: GameConfig, soundOn: boolean, musicOn: boolean) {
    this.engine = new AudioEngine(cfg.audio, soundOn, musicOn);
    this.sfx = new Sfx(this.engine, cfg.audio);
    this.motor = new EngineSound(this.engine, cfg.audio);
    this.music = new Music(this.engine);
    // Any gesture anywhere may start the audio context (browsers require one).
    const unlock = (): void => this.engine.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /** Begins loading the music file (call once the menu is showing). */
  loadMusic(url: string): void {
    this.music.load(url);
    this.music.play();
  }

  setSound(on: boolean): void {
    this.engine.setSound(on);
  }

  setMusic(on: boolean): void {
    this.engine.setMusic(on);
  }

  /** Tab hidden or portrait overlay shown. */
  setHidden(hidden: boolean): void {
    this.engine.setHidden(hidden);
  }

  click(): void {
    this.engine.unlock();
    this.sfx.click();
  }

  onPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    if (phase === 'paused') this.music.duck(this.cfg.audio.musicPauseDuck);
    else if (phase === 'gameOver') this.music.stop();
    else {
      if (prev === 'gameOver' || prev === 'paused' || prev === 'menu') this.music.play();
      this.music.duck(1);
    }
    if (phase !== 'playing') this.lastTickSecond = Infinity;
  }

  onEvents(events: SimEvent[]): void {
    const minImpact = this.cfg.audio.minImpactSpeed;
    const big = this.cfg.feedback.bigImpactSpeed * 1.5;
    for (const e of events) {
      switch (e.type) {
        case 'contact':
          if (e.otherKind === 'static') {
            if (e.impactSpeed >= minImpact) this.sfx.thud(e.impactSpeed / big);
          } else {
            this.sfx.crash(e.impactSpeed / big);
            if (e.otherKind === 'police') this.sfx.siren();
          }
          break;
        case 'penaltyHit':
          this.sfx.penalty();
          break;
        case 'pickedUp':
          this.sfx.pickUp();
          break;
        case 'delivered':
          this.sfx.delivered();
          break;
        case 'coffeeCollected':
          this.sfx.coffee();
          break;
        case 'gameOver':
          this.sfx.gameOver();
          break;
      }
    }
  }

  /** Per frame: engine voice and the low-time warning tick. */
  update(world: World, input: InputState): void {
    const taxi = world.taxi;
    const state = taxi.taxi!;
    const playing = this.phase === 'playing';
    const throttle = input.mode === 'touch' ? !input.brake : input.throttle;
    this.motor.update(playing, Math.abs(taxi.speed) / this.cfg.taxi.maxSpeed, playing && throttle, state.boostTime > 0, taxi.speed < -0.1);

    const timeLeft = world.session.timeLeft;
    if (!playing || timeLeft >= this.cfg.audio.lowTimeWarning || timeLeft <= 0) {
      this.lastTickSecond = Infinity;
      return;
    }
    const second = Math.ceil(timeLeft);
    if (second < this.lastTickSecond) {
      this.lastTickSecond = second;
      this.sfx.tick();
    }
  }
}
