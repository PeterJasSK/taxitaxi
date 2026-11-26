import type { GameConfig } from '../config/gameConfig';
import type { Spot } from '../level/types';
import { rightOf } from './math2d';
import type { Vehicle } from './vehicle';

export type PassengerState = 'waiting' | 'boarding' | 'inTaxi' | 'alighting' | 'gone';

/** Visual passenger. Boarding/alighting never delays gameplay. */
export interface Passenger {
  id: string;
  state: PassengerState;
  x: number;
  z: number;
  stateTime: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

function taxiDoor(taxi: Vehicle): { x: number; z: number } {
  const r = rightOf(taxi.heading);
  return { x: taxi.x + r.x * (taxi.halfWidth + 0.3), z: taxi.z + r.z * (taxi.halfWidth + 0.3) };
}

export function createWaitingPassenger(id: string, spot: Spot): Passenger {
  const x = spot.passengerX;
  const z = spot.passengerZ;
  return { id, state: 'waiting', x, z, stateTime: 0, fromX: x, fromZ: z, toX: x, toZ: z };
}

export function startBoarding(p: Passenger): void {
  p.state = 'boarding';
  p.stateTime = 0;
  p.fromX = p.x;
  p.fromZ = p.z;
}

export function createAlightingPassenger(id: string, taxi: Vehicle, spot: Spot): Passenger {
  const door = taxiDoor(taxi);
  return {
    id,
    state: 'alighting',
    x: door.x,
    z: door.z,
    stateTime: 0,
    fromX: door.x,
    fromZ: door.z,
    toX: spot.passengerX,
    toZ: spot.passengerZ,
  };
}

/** Advances passenger animations; returns the list without passengers that are gone. */
export function stepPassengers(list: Passenger[], taxi: Vehicle, dt: number, cfg: GameConfig): Passenger[] {
  for (const p of list) {
    p.stateTime += dt;
    if (p.state === 'boarding') {
      const door = taxiDoor(taxi);
      const t = Math.min(1, p.stateTime / cfg.rides.boardingDuration);
      p.x = p.fromX + (door.x - p.fromX) * t;
      p.z = p.fromZ + (door.z - p.fromZ) * t;
      if (t >= 1) {
        p.state = 'inTaxi';
        p.stateTime = 0;
      }
    } else if (p.state === 'inTaxi') {
      p.x = taxi.x;
      p.z = taxi.z;
    } else if (p.state === 'alighting') {
      const t = Math.min(1, p.stateTime / cfg.rides.alightingDuration);
      p.x = p.fromX + (p.toX - p.fromX) * t;
      p.z = p.fromZ + (p.toZ - p.fromZ) * t;
      if (t >= 1) p.state = 'gone';
    }
  }
  return list.filter((p) => p.state !== 'gone');
}
