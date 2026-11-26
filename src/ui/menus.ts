import type { GamePhase, GameSession } from '../sim/session';

const byId = (id: string): HTMLElement => document.getElementById(id)!;

export interface MenuCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
}

/** Start, pause and game-over screens. */
export class Menus {
  private readonly start = byId('menu-start');
  private readonly pause = byId('menu-pause');
  private readonly gameOver = byId('menu-gameover');

  constructor(callbacks: MenuCallbacks) {
    byId('start-button').addEventListener('click', callbacks.onStart);
    byId('resume-button').addEventListener('click', callbacks.onResume);
    byId('pause-restart-button').addEventListener('click', callbacks.onRestart);
    byId('restart-button').addEventListener('click', callbacks.onRestart);
  }

  /** Removes the startup "Loading city…" screen once the scene is built and compiled. */
  hideLoading(): void {
    byId('loading').classList.add('hidden');
  }

  show(phase: GamePhase, session: GameSession): void {
    this.start.classList.toggle('hidden', phase !== 'menu');
    this.pause.classList.toggle('hidden', phase !== 'paused');
    this.gameOver.classList.toggle('hidden', phase !== 'gameOver');
    if (phase === 'gameOver') {
      byId('gameover-score').textContent = `Score: ${session.score}`;
      byId('gameover-best').textContent = `Best: ${session.bestScore}`;
    }
  }
}
