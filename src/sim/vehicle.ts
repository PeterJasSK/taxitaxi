import type { GameConfig } from '../config/gameConfig';
import { poseAt } from '../level/routeBuilder';
import type { AiCarPlacement, ParkedCar, Pose, Route } from '../level/types';
import type { Obb } from './math2d';

export type VehicleKind = 'taxi' | 'civilian' | 'police' | 'parked';

export interface AiState {
  routeId: string;
  startDistance: number;
  distance: number;
  state: 'driving' | 'stoppedAtRed' | 'stunned';
  blockedTime: number;
  ghostTime: number;
  /** Seconds left standing still after a hit by the taxi (free body, pushable). */
  stunTime: number;
  /** Sliding velocity while stunned (world x / z, m/s). */
  knockVx: number;
  knockVz: number;
  /** Seconds left merging from `recoverFrom` back onto the route pose. */
  recoverTime: number;
  recoverFrom: Pose;
}

export interface TaxiState {
  steerAngle: number;
  /** Ids of everything the taxi touched last step (to detect new hits). */
  contacts: Set<string>;
  /** Seconds of coffee boost left (0 = none). */
  boostTime: number;
  /** Speed cap currently in force; eases back down after a boost. */
  speedCap: number;
}

export interface Vehicle {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  heading: number;
  prevX: number;
  prevZ: number;
  prevHeading: number;
  /** m/s along heading (negative = reverse). */
  speed: number;
  halfLength: number;
  halfWidth: number;
  height: number;
  color: string;
  ai?: AiState;
  taxi?: TaxiState;
}

function base(id: string, kind: VehicleKind, pose: Pose, dims: { length: number; width: number; height: number }, color: string): Vehicle {
  return {
    id,
    kind,
    x: pose.x,
    z: pose.z,
    heading: pose.heading,
    prevX: pose.x,
    prevZ: pose.z,
    prevHeading: pose.heading,
    speed: 0,
    halfLength: dims.length / 2,
    halfWidth: dims.width / 2,
    height: dims.height,
    color,
  };
}

export function createTaxi(spawn: Pose, cfg: GameConfig): Vehicle {
  const taxi = base('taxi', 'taxi', spawn, cfg.taxi, '#f2c200');
  taxi.taxi = { steerAngle: 0, contacts: new Set(), boostTime: 0, speedCap: cfg.taxi.maxSpeed };
  return taxi;
}

export function resetTaxi(taxi: Vehicle, spawn: Pose, cfg: GameConfig): void {
  setPose(taxi, spawn);
  taxi.speed = 0;
  taxi.taxi = { steerAngle: 0, contacts: new Set(), boostTime: 0, speedCap: cfg.taxi.maxSpeed };
}

export function createAiCar(p: AiCarPlacement, route: Route, cfg: GameConfig): Vehicle {
  const car = base(p.id, p.kind, poseAt(route, p.startDistance), cfg.vehicles[p.kind], p.color);
  car.ai = {
    routeId: p.routeId,
    startDistance: p.startDistance,
    distance: p.startDistance,
    state: 'driving',
    blockedTime: 0,
    ghostTime: 0,
    stunTime: 0,
    knockVx: 0,
    knockVz: 0,
    recoverTime: 0,
    recoverFrom: { x: 0, z: 0, heading: 0 },
  };
  return car;
}

export function resetAiCar(car: Vehicle, route: Route): void {
  const ai = car.ai!;
  ai.distance = ai.startDistance;
  ai.state = 'driving';
  ai.blockedTime = 0;
  ai.ghostTime = 0;
  ai.stunTime = 0;
  ai.knockVx = 0;
  ai.knockVz = 0;
  ai.recoverTime = 0;
  car.speed = 0;
  setPose(car, poseAt(route, ai.distance));
}

export function createParkedCar(p: ParkedCar, cfg: GameConfig): Vehicle {
  return base(p.id, 'parked', p, cfg.vehicles.parked, p.color);
}

/** Moves the vehicle without interpolating from the old position. */
export function setPose(v: Vehicle, pose: Pose): void {
  v.x = v.prevX = pose.x;
  v.z = v.prevZ = pose.z;
  v.heading = v.prevHeading = pose.heading;
}

export function storePrevious(v: Vehicle): void {
  v.prevX = v.x;
  v.prevZ = v.z;
  v.prevHeading = v.heading;
}

export function vehicleObb(v: Vehicle): Obb {
  return { x: v.x, z: v.z, heading: v.heading, halfLength: v.halfLength, halfWidth: v.halfWidth };
}
