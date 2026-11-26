import type { GameConfig } from '../config/gameConfig';
import type { CoffeeSpot } from '../level/types';
import type { SimEvent } from './events';
import { addTime } from './rules';
import type { GameSession } from './session';
import type { Vehicle } from './vehicle';

/** One cup slot. `spotId` is where it stands (or will reappear); inactive cups count down `respawnIn`. */
export interface CoffeeCup {
  spotId: string;
  active: boolean;
  respawnIn: number;
}

export interface CoffeeState {
  cups: CoffeeCup[];
}

const spotDistance = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Picks a free spot: not used by another cup, at least `minSpacing` from the other cups and
 * `minTaxi` from the taxi. Falls back to the free spot farthest from the taxi.
 */
function chooseSpot(spots: CoffeeSpot[], cups: CoffeeCup[], self: CoffeeCup | null, taxi: Vehicle, minTaxi: number, cfg: GameConfig, random: () => number): CoffeeSpot {
  const byId = (id: string): CoffeeSpot => spots.find((s) => s.id === id)!;
  const others = cups.filter((c) => c !== self).map((c) => byId(c.spotId));
  const free = spots.filter((s) => s.id !== self?.spotId && !others.includes(s));
  const good = free.filter((s) => spotDistance(s, taxi) >= minTaxi && others.every((o) => spotDistance(s, o) >= cfg.coffee.minSpacing));
  if (good.length > 0) return good[Math.floor(random() * good.length)]!;
  return free.reduce((best, s) => (spotDistance(s, taxi) > spotDistance(best, taxi) ? s : best));
}

/** Fresh set of active cups (start / restart). */
export function resetCoffee(state: CoffeeState, spots: CoffeeSpot[], taxi: Vehicle, cfg: GameConfig, random: () => number): void {
  state.cups = [];
  const count = Math.min(cfg.coffee.activeCount, spots.length - 1);
  for (let i = 0; i < count; i++) {
    const cup: CoffeeCup = { spotId: '', active: true, respawnIn: 0 };
    cup.spotId = chooseSpot(spots, state.cups, null, taxi, 0, cfg, random).id;
    state.cups.push(cup);
  }
}

/**
 * Collects any active cup the taxi drives through (+time, capped; boost), and respawns collected
 * cups elsewhere after `respawnTime`. Independent of rides and hit cooldown.
 */
export function stepCoffee(
  state: CoffeeState,
  spots: CoffeeSpot[],
  taxi: Vehicle,
  session: GameSession,
  dt: number,
  cfg: GameConfig,
  random: () => number,
  events: SimEvent[],
): void {
  const c = cfg.coffee;
  for (const cup of state.cups) {
    if (!cup.active) {
      cup.respawnIn -= dt;
      if (cup.respawnIn <= 0) {
        cup.spotId = chooseSpot(spots, state.cups, cup, taxi, c.respawnMinDistance, cfg, random).id;
        cup.active = true;
      }
      continue;
    }
    const spot = spots.find((s) => s.id === cup.spotId)!;
    if (spotDistance(spot, taxi) > c.triggerRadius) continue;
    cup.active = false;
    cup.respawnIn = c.respawnTime;
    const before = session.timeLeft;
    session.timeLeft = addTime(session.timeLeft, c.timeBonus, cfg.rules);
    taxi.taxi!.boostTime = c.boostTime;
    events.push({ type: 'coffeeCollected', spotId: spot.id, x: spot.x, z: spot.z, timeBonus: session.timeLeft - before });
  }
}
