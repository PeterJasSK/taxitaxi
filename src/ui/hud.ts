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
  private lastText = '';

  constructor(onPause: () => void) {
    byId('pause-button').addEventListener('click', onPause);
  }

  set visible(v: boolean) {
    this.root.classList.toggle('hidden', !v);
  }

  update(session: GameSession, ride: Ride): void {
    const text = `${formatTime(session.timeLeft)}|${session.score}|${ride.state}`;
    if (text === this.lastText) return;
    this.lastText = text;
    this.time.textContent = formatTime(session.timeLeft);
    this.score.textContent = String(session.score);
    this.passenger.classList.toggle('hidden', ride.state !== 'onBoard');
  }
}
