import type { GameConfig } from '../config/gameConfig';
import { forwardOf, obbOverlap, type Obb } from './math2d';
import { vehicleObb, type Vehicle, type VehicleKind } from './vehicle';

export type ColliderKind = 'static' | Exclude<VehicleKind, 'taxi'>;

export interface Collider {
  id: string;
  kind: ColliderKind;
  obb: Obb;
  /** Velocity of a moving collider (AI cars), for impact speed. */
  vx: number;
  vz: number;
  /** Set for AI cars: they are lighter than the taxi and get shoved instead of blocking it. */
  vehicle?: Vehicle;
}

export interface Contact {
  id: string;
  kind: ColliderKind;
  /** Closing speed along the contact normal, m/s. */
  impactSpeed: number;
  x: number;
  z: number;
}

const ITERATIONS = 3;

export function staticCollider(id: string, obb: Obb): Collider {
  return { id, kind: 'static', obb, vx: 0, vz: 0 };
}

/** `movable` = an AI car the taxi can shove (mass ratio cfg.vehicles.aiMassRatio). */
export function vehicleCollider(v: Vehicle, movable = false): Collider {
  const f = forwardOf(v.heading);
  return { id: v.id, kind: v.kind as ColliderKind, obb: vehicleObb(v), vx: f.x * v.speed, vz: f.z * v.speed, ...(movable ? { vehicle: v } : {}) };
}

/** Refreshes a moving vehicle's collider in place (no allocation per step). */
export function updateVehicleCollider(c: Collider, v: Vehicle): void {
  const o = c.obb;
  o.x = v.x;
  o.z = v.z;
  o.heading = v.heading;
  const ai = v.ai;
  if (ai && ai.stunTime > 0) {
    c.vx = ai.knockVx;
    c.vz = ai.knockVz;
  } else {
    c.vx = Math.sin(v.heading) * v.speed;
    c.vz = Math.cos(v.heading) * v.speed;
  }
}

/**
 * Pushes a shoved / sliding AI car out of every non-movable collider (buildings, street furniture,
 * parked cars) and drops the part of its slide velocity that points into them. `obb` must match
 * the car's pose and is kept in sync.
 */
export function pushOutOfStatics(car: Vehicle, obb: Obb, colliders: Collider[]): void {
  const ai = car.ai!;
  for (const s of colliders) {
    if (s.vehicle) continue;
    const pen = obbOverlap(obb, s.obb);
    if (!pen) continue;
    car.x += pen.nx * pen.depth;
    car.z += pen.nz * pen.depth;
    obb.x = car.x;
    obb.z = car.z;
    const vn = ai.knockVx * pen.nx + ai.knockVz * pen.nz;
    if (vn < 0) {
      ai.knockVx -= vn * pen.nx;
      ai.knockVz -= vn * pen.nz;
    }
  }
}

/** Reused result map: valid until the next resolveTaxi call. */
const contactScratch = new Map<string, Contact>();

/** Reused taxi box: updated in place as the taxi is pushed out of colliders. */
const taxiObb: Obb = { x: 0, z: 0, heading: 0, halfLength: 0, halfWidth: 0 };

function setTaxiObb(taxi: Vehicle, margin: number): Obb {
  taxiObb.x = taxi.x;
  taxiObb.z = taxi.z;
  taxiObb.heading = taxi.heading;
  taxiObb.halfLength = taxi.halfLength + margin;
  taxiObb.halfWidth = taxi.halfWidth + margin;
  return taxiObb;
}

/**
 * Pushes the taxi out of everything it overlaps, reduces / bounces its speed, and returns every
 * collider in contact this step (touching within cfg.taxi.contactMargin counts as contact).
 * The returned map is reused by the next call.
 */
export function resolveTaxi(taxi: Vehicle, colliders: Collider[], cfg: GameConfig): Map<string, Contact> {
  const contacts = contactScratch;
  contacts.clear();
  const e = cfg.taxi.collisionBounce;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    let moved = false;
    const box = setTaxiObb(taxi, 0);
    const fx = Math.sin(taxi.heading);
    const fz = Math.cos(taxi.heading);
    for (const c of colliders) {
      const pen = obbOverlap(box, c.obb);
      if (!pen) continue;
      moved = true;
      const vx = fx * taxi.speed;
      const vz = fz * taxi.speed;
      const impact = Math.max(0, -((vx - c.vx) * pen.nx + (vz - c.vz) * pen.nz));
      const car = c.vehicle;

      if (car) {
        // Lighter AI car: split the overlap by mass and exchange momentum along the normal.
        const invCar = 1 / cfg.vehicles.aiMassRatio;
        const taxiShare = 1 / (1 + invCar);
        taxi.x += pen.nx * pen.depth * taxiShare;
        taxi.z += pen.nz * pen.depth * taxiShare;
        car.x -= pen.nx * pen.depth * (1 - taxiShare);
        car.z -= pen.nz * pen.depth * (1 - taxiShare);
        c.obb.x = car.x;
        c.obb.z = car.z;
        pushOutOfStatics(car, c.obb, colliders);
        const rel = (vx - c.vx) * pen.nx + (vz - c.vz) * pen.nz;
        if (rel < 0) {
          const j = (-(1 + e) * rel) / (1 + invCar);
          taxi.speed = (vx + j * pen.nx) * fx + (vz + j * pen.nz) * fz;
          c.vx -= j * invCar * pen.nx;
          c.vz -= j * invCar * pen.nz;
        }
        car.ai!.knockVx = c.vx;
        car.ai!.knockVz = c.vz;
      } else {
        taxi.x += pen.nx * pen.depth;
        taxi.z += pen.nz * pen.depth;
        const vn = vx * pen.nx + vz * pen.nz;
        if (vn < 0) {
          const nvx = vx - (1 + e) * vn * pen.nx;
          const nvz = vz - (1 + e) * vn * pen.nz;
          taxi.speed = nvx * fx + nvz * fz;
        }
      }
      box.x = taxi.x;
      box.z = taxi.z;
      record(contacts, c, impact, taxi, pen.nx, pen.nz);
    }
    if (!moved) break;
  }

  // Touching without overlap (e.g. an AI car that stopped against the taxi) still counts.
  const near = setTaxiObb(taxi, cfg.taxi.contactMargin);
  const fx = Math.sin(taxi.heading);
  const fz = Math.cos(taxi.heading);
  for (const c of colliders) {
    if (contacts.has(c.id)) continue;
    const pen = obbOverlap(near, c.obb);
    if (!pen) continue;
    const impact = Math.max(0, -((fx * taxi.speed - c.vx) * pen.nx + (fz * taxi.speed - c.vz) * pen.nz));
    record(contacts, c, impact, taxi, pen.nx, pen.nz);
  }
  return contacts;
}

function record(contacts: Map<string, Contact>, c: Collider, impact: number, taxi: Vehicle, nx: number, nz: number): void {
  const prev = contacts.get(c.id);
  if (prev && prev.impactSpeed >= impact) return;
  // Contact point: taxi surface in the direction of the obstacle.
  const reach = Math.abs(nx * Math.sin(taxi.heading) + nz * Math.cos(taxi.heading)) * taxi.halfLength +
    Math.abs(-nx * Math.cos(taxi.heading) + nz * Math.sin(taxi.heading)) * taxi.halfWidth;
  contacts.set(c.id, { id: c.id, kind: c.kind, impactSpeed: impact, x: taxi.x - nx * reach, z: taxi.z - nz * reach });
}
