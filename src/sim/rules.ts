import type { GameConfig } from '../config/gameConfig';
import type { ColliderKind } from './collision';

type Rules = GameConfig['rules'];

/** Bonus for ride n (1-based), awarded at pick-up and again at drop-off. */
export function bonusForRide(n: number, rules: Rules): number {
  return Math.max(rules.bonusMin, rules.bonusStart * rules.bonusDecay ** (n - 1));
}

/**
 * Adds time, never exceeding the cap. The start time may sit above the cap (head start):
 * a bonus then never lowers the time.
 */
export function addTime(timeLeft: number, amount: number, rules: Rules): number {
  return Math.max(timeLeft, Math.min(rules.maxTime, timeLeft + amount));
}

/** Seconds lost for hitting a collider kind; null = no penalty (solid only). */
export function penaltyFor(kind: ColliderKind, rules: Rules): number | null {
  switch (kind) {
    case 'civilian':
      return rules.penaltyCivilian;
    case 'parked':
      return rules.penaltyParked;
    case 'police':
      return rules.penaltyPolice;
    case 'static':
      return null;
  }
}

export const tickCooldown = (cooldown: number, dt: number): number => Math.max(0, cooldown - dt);
