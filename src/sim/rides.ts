import type { GameConfig } from '../config/gameConfig';
import type { Spot, Vec2 } from '../level/types';
import { distance } from './math2d';
import { bonusForRide } from './rules';
import type { Vehicle } from './vehicle';

export type RideState = 'waitingForPickup' | 'onBoard' | 'delivered';

export interface Ride {
  number: number;
  pickupSpotId: string;
  dropoffSpotId: string;
  bonus: number;
  state: RideState;
}

function pick(candidates: Spot[], fallback: Spot[], from: Vec2, random: () => number): Spot {
  if (candidates.length > 0) return candidates[Math.floor(random() * candidates.length)]!;
  // Nothing satisfies the spacing: use the farthest spot.
  return fallback.reduce((best, s) => (distance(s, from) > distance(best, from) ? s : best));
}

/**
 * Chooses ride n: pick-up far enough from the taxi (and not the last drop-off), drop-off far
 * enough from the pick-up.
 */
export function chooseRide(
  n: number,
  spots: Spot[],
  from: Vec2,
  lastDropoffId: string | null,
  cfg: GameConfig,
  random: () => number,
): Ride {
  const r = cfg.rides;
  const pool = spots.filter((s) => s.id !== lastDropoffId);
  const pickup = pick(pool.filter((s) => distance(s, from) >= r.minPickupDistance), pool, from, random);
  const others = spots.filter((s) => s.id !== pickup.id);
  const dropoff = pick(others.filter((s) => distance(s, pickup) >= r.minRideDistance), others, pickup, random);
  return { number: n, pickupSpotId: pickup.id, dropoffSpotId: dropoff.id, bonus: bonusForRide(n, cfg.rules), state: 'waitingForPickup' };
}

/** Taxi reached a spot: close enough and slow enough (no full stop required). */
export function reachedSpot(taxi: Vehicle, spot: Spot, cfg: GameConfig): boolean {
  return distance(taxi, spot) <= cfg.rides.triggerRadius && Math.abs(taxi.speed) <= cfg.rides.triggerMaxSpeed;
}

/** Spot the compass points at: the passenger while empty, the destination while occupied. */
export const currentTargetId = (ride: Ride): string => (ride.state === 'onBoard' ? ride.dropoffSpotId : ride.pickupSpotId);
