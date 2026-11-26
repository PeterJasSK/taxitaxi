import type { GamePhase, GameSession } from '../sim/session';
import type { Settings } from '../storage/settings';

const byId = (id: string): HTMLElement => document.getElementById(id)!;

export interface MenuCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  /** Sound / Music switch flipped (start screen or pause panel). */
  onSetting: (key: keyof Settings, on: boolean) => void;
  /** Any menu button pressed (UI click sound). */
  onClick: () => void;
}

/** Start, pause and game-over screens, the Sound / Music switches and the controls card. */
export class Menus {
  private readonly start = byId('menu-start');
  private readonly pause = byId('menu-pause');
  private readonly gameOver = byId('menu-gameover');
  private readonly switches = [...document.querySelectorAll<HTMLButtonElement>('[data-setting]')];

  constructor(callbacks: MenuCallbacks, settings: Settings) {
    const button = (id: string, action: () => void): void => {
      byId(id).addEventListener('click', () => {
        callbacks.onClick();
        action();
      });
    };
    button('start-button', callbacks.onStart);
    button('resume-button', callbacks.onResume);
    button('pause-restart-button', callbacks.onRestart);
    button('restart-button', callbacks.onRestart);

    for (const sw of this.switches) {
      sw.addEventListener('click', () => {
        const key = sw.dataset.setting as keyof Settings;
        const on = sw.getAttribute('aria-checked') !== 'true';
        this.setSwitch(key, on);
        callbacks.onSetting(key, on);
        callbacks.onClick();
      });
    }
    this.setSwitch('sound', settings.sound);
    this.setSwitch('music', settings.music);

    // Explain the controls of the device in hand.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    document.querySelector('.controls-card')?.classList.toggle('touch', touch);
  }

  /** Keeps every copy of a switch (start screen + pause panel) in the same state. */
  private setSwitch(key: keyof Settings, on: boolean): void {
    for (const sw of this.switches) if (sw.dataset.setting === key) sw.setAttribute('aria-checked', String(on));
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
