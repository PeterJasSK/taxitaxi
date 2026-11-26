import type { Ride } from '../sim/rides';
import type { GameSession } from '../sim/session';

const byId = (id: string): HTMLElement => document.getElementById(id)!;

/** One decimal, rounded up so 0.0 only appears once time has really run out. */
export function formatTime(seconds: number): string {
  return Math.max(0, Math.ceil(seconds * 10 - 1e-6) / 10).toFixed(1);
}

export class Hud {
  private readonly root = byId('hud');
  private readonly time = byId('hud-time').querySelector<HTMLElement>('.hud-value')!;
  private readonly score = byId('hud-score').querySelector<HTMLElement>('.hud-value')!;
  private readonly passenger = byId('hud-passenger');
  private readonly coffee = byId('hud-coffee');
  private readonly coffeeFill = byId('hud-coffee-fill');
  private lastText = '';
  private lastBoost = -1;

  constructor(onPause: () => void) {
    byId('pause-button').addEventListener('click', onPause);
  }

  // Show / hide by visibility, never display, so nothing reflows during play.
  set visible(v: boolean) {
    this.root.classList.toggle('hud-off', !v);
  }

  /** boost = fraction of the coffee boost left (0 = none). */
  update(session: GameSession, ride: Ride, boost: number): void {
    const level = Math.ceil(boost * 50) / 50;
    if (level !== this.lastBoost) {
      this.lastBoost = level;
      this.coffee.classList.toggle('hud-off', level <= 0);
      this.coffeeFill.style.transform = `scaleX(${level})`;
    }
    const text = `${formatTime(session.timeLeft)}|${session.score}|${ride.state}`;
    if (text === this.lastText) return;
    this.lastText = text;
    this.time.textContent = formatTime(session.timeLeft);
    this.score.textContent = String(session.score);
    this.passenger.classList.toggle('hud-off', ride.state !== 'onBoard');
  }
}
