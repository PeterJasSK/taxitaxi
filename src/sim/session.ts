import type { GameConfig } from '../config/gameConfig';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameOver';

export interface GameSession {
  phase: GamePhase;
  timeLeft: number;
  score: number;
  /** Completed rides. */
  rideCount: number;
  /** Seconds of hit cooldown remaining (0 = Normal). */
  cooldown: number;
  bestScore: number;
}

export function createSession(bestScore: number, cfg: GameConfig): GameSession {
  return { phase: 'menu', timeLeft: cfg.rules.startTime, score: 0, rideCount: 0, cooldown: 0, bestScore };
}

/** Resets everything except the phase and the best score. */
export function resetSession(s: GameSession, cfg: GameConfig): void {
  s.timeLeft = cfg.rules.startTime;
  s.score = 0;
  s.rideCount = 0;
  s.cooldown = 0;
}
