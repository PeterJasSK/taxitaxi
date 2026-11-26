import type { GameConfig } from '../config/gameConfig';
import { neutralInput, type InputState } from '../input/inputState';
import type { LevelDefinition, Route, Spot } from '../level/types';
import { stepAiCars } from './aiTraffic';
import { resolveTaxi, staticCollider, vehicleCollider, type Collider } from './collision';
import type { SimEvent } from './events';
import {
  createAlightingPassenger,
  createWaitingPassenger,
  startBoarding,
  stepPassengers,
  type Passenger,
} from './passenger';
import { chooseRide, reachedSpot, type Ride } from './rides';
import { addTime, penaltyFor, tickCooldown } from './rules';
import { createSession, resetSession, type GameSession } from './session';
import { stepTaxi } from './taxiPhysics';
import { createLights, resetLights, stepLights, type LightRuntime } from './trafficLights';
import {
  createAiCar,
  createParkedCar,
  createTaxi,
  resetAiCar,
  resetTaxi,
  storePrevious,
  type Vehicle,
} from './vehicle';

/** Owns all simulation state. Rendering and UI only read it and consume step events. */
export class World {
  readonly session: GameSession;
  readonly taxi: Vehicle;
  readonly aiCars: Vehicle[];
  readonly parkedCars: Vehicle[];
  readonly lights: LightRuntime[];
  readonly routes: Map<string, Route>;
  readonly spots: Map<string, Spot>;
  /** Buildings, street furniture and parked cars. */
  readonly staticColliders: Collider[];
  ride!: Ride;
  passengers: Passenger[] = [];

  private readonly lightById: Map<string, LightRuntime>;
  private lastDropoffId: string | null = null;
  private passengerCounter = 0;

  constructor(
    readonly level: LevelDefinition,
    readonly cfg: GameConfig,
    bestScore: number,
    private readonly random: () => number = Math.random,
  ) {
    this.session = createSession(bestScore, cfg);
    this.routes = new Map(level.routes.map((r) => [r.id, r]));
    this.spots = new Map(level.spots.map((s) => [s.id, s]));
    this.taxi = createTaxi(level.spawn, cfg);
    this.aiCars = level.aiCars.map((p) => createAiCar(p, this.routes.get(p.routeId)!, cfg));
    this.parkedCars = level.parkedCars.map((p) => createParkedCar(p, cfg));
    this.lights = createLights(level.trafficLights);
    this.lightById = new Map(this.lights.map((l) => [l.id, l]));
    this.staticColliders = [
      ...level.buildings.map((b) => staticCollider(b.id, { x: b.x, z: b.z, heading: b.heading, halfLength: b.depth / 2, halfWidth: b.width / 2 })),
      ...level.obstacles.map((o) => staticCollider(o.id, { x: o.x, z: o.z, heading: o.heading, halfLength: o.depth / 2, halfWidth: o.width / 2 })),
      ...this.parkedCars.map(vehicleCollider),
    ];
    this.reset();
  }

  /** Restart semantics: time, score, rides, cooldown, taxi at spawn, traffic and lights to start. */
  reset(): void {
    resetSession(this.session, this.cfg);
    resetTaxi(this.taxi, this.level.spawn);
    for (const car of this.aiCars) resetAiCar(car, this.routes.get(car.ai!.routeId)!);
    resetLights(this.lights);
    this.lastDropoffId = null;
    this.passengers = [];
    this.newRide(1);
  }

  startPlaying(): void {
    this.reset();
    this.session.phase = 'playing';
  }

  pause(): void {
    if (this.session.phase === 'playing') this.session.phase = 'paused';
  }

  resume(): void {
    if (this.session.phase === 'paused') this.session.phase = 'playing';
  }

  storePrevious(): void {
    storePrevious(this.taxi);
    for (const car of this.aiCars) storePrevious(car);
  }

  /** One fixed step: lights -> AI -> taxi -> collisions/penalties -> rides -> timer/game over. */
  step(dt: number, input: InputState): SimEvent[] {
    const events: SimEvent[] = [];
    const s = this.session;
    if (s.phase === 'paused') return events;
    const playing = s.phase === 'playing';

    stepLights(this.lights, dt);
    stepAiCars(this.aiCars, this.routes, this.lightById, this.taxi, dt, this.cfg);
    stepTaxi(this.taxi, playing ? input : neutralInput(), dt, this.cfg);

    const colliders = [...this.staticColliders, ...this.aiCars.map(vehicleCollider)];
    const contacts = resolveTaxi(this.taxi, colliders, this.cfg);
    const previous = this.taxi.taxi!.contacts;
    for (const c of contacts.values()) {
      if (previous.has(c.id)) continue;
      events.push({ type: 'contact', otherKind: c.kind, impactSpeed: c.impactSpeed, x: c.x, z: c.z });
      const penalty = penaltyFor(c.kind, this.cfg.rules);
      if (playing && penalty !== null && s.cooldown <= 0) {
        s.timeLeft -= penalty;
        s.cooldown = this.cfg.rules.hitCooldown;
        events.push({ type: 'penaltyHit', otherKind: c.kind, amount: penalty, x: c.x, z: c.z });
      }
    }
    this.taxi.taxi!.contacts = new Set(contacts.keys());

    // A penalty that empties the timer ends the game this step; no ride bonus can save it.
    if (playing && s.timeLeft > 0) this.stepRide(events);
    this.passengers = stepPassengers(this.passengers, this.taxi, dt, this.cfg);

    if (playing) {
      s.timeLeft -= dt;
      s.cooldown = tickCooldown(s.cooldown, dt);
      if (s.timeLeft <= 0) {
        s.timeLeft = 0;
        s.phase = 'gameOver';
        const newBest = s.score > s.bestScore;
        if (newBest) s.bestScore = s.score;
        events.push({ type: 'gameOver', score: s.score, bestScore: s.bestScore, newBest });
      }
    }
    return events;
  }

  private stepRide(events: SimEvent[]): void {
    const s = this.session;
    const ride = this.ride;
    if (ride.state === 'waitingForPickup') {
      if (!reachedSpot(this.taxi, this.spots.get(ride.pickupSpotId)!, this.cfg)) return;
      s.timeLeft = addTime(s.timeLeft, ride.bonus, this.cfg.rules);
      ride.state = 'onBoard';
      const waiting = this.passengers.find((p) => p.state === 'waiting');
      if (waiting) startBoarding(waiting);
      events.push({ type: 'pickedUp', rideNumber: ride.number, bonus: ride.bonus });
    } else if (ride.state === 'onBoard') {
      const dropoff = this.spots.get(ride.dropoffSpotId)!;
      if (!reachedSpot(this.taxi, dropoff, this.cfg)) return;
      s.timeLeft = addTime(s.timeLeft, ride.bonus, this.cfg.rules);
      s.score += 1;
      s.rideCount += 1;
      ride.state = 'delivered';
      this.passengers = this.passengers.filter((p) => p.state !== 'inTaxi' && p.state !== 'boarding');
      this.passengers.push(createAlightingPassenger(this.nextPassengerId(), this.taxi, dropoff));
      events.push({ type: 'delivered', rideNumber: ride.number, bonus: ride.bonus, score: s.score });
      this.lastDropoffId = dropoff.id;
      this.newRide(ride.number + 1);
    }
  }

  private newRide(n: number): void {
    this.ride = chooseRide(n, this.level.spots, this.taxi, this.lastDropoffId, this.cfg, this.random);
    this.passengers.push(createWaitingPassenger(this.nextPassengerId(), this.spots.get(this.ride.pickupSpotId)!));
  }

  private nextPassengerId(): string {
    this.passengerCounter += 1;
    return `passenger-${this.passengerCounter}`;
  }
}
