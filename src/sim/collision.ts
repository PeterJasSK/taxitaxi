import type { GameConfig } from '../config/gameConfig';
import { forwardOf, inflate, obbOverlap, type Obb } from './math2d';
import { vehicleObb, type Vehicle, type VehicleKind } from './vehicle';

export type ColliderKind = 'static' | Exclude<VehicleKind, 'taxi'>;

export interface Collider {
  id: string;
  kind: ColliderKind;
  obb: Obb;
  /** Velocity of a moving collider (AI cars), for impact speed. */
  vx: number;
  vz: number;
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

export function vehicleCollider(v: Vehicle): Collider {
  const f = forwardOf(v.heading);
  return { id: v.id, kind: v.kind as ColliderKind, obb: vehicleObb(v), vx: f.x * v.speed, vz: f.z * v.speed };
}

/**
 * Pushes the taxi out of everything it overlaps, reduces / bounces its speed, and returns every
 * collider in contact this step (touching within cfg.taxi.contactMargin counts as contact).
 */
export function resolveTaxi(taxi: Vehicle, colliders: Collider[], cfg: GameConfig): Map<string, Contact> {
  const contacts = new Map<string, Contact>();
  const e = cfg.taxi.collisionBounce;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    let moved = false;
    for (const c of colliders) {
      const pen = obbOverlap(vehicleObb(taxi), c.obb);
      if (!pen) continue;
      moved = true;
      taxi.x += pen.nx * pen.depth;
      taxi.z += pen.nz * pen.depth;

      const f = forwardOf(taxi.heading);
      const vx = f.x * taxi.speed;
      const vz = f.z * taxi.speed;
      const impact = Math.max(0, -((vx - c.vx) * pen.nx + (vz - c.vz) * pen.nz));
      const vn = vx * pen.nx + vz * pen.nz;
      if (vn < 0) {
        const nvx = vx - (1 + e) * vn * pen.nx;
        const nvz = vz - (1 + e) * vn * pen.nz;
        taxi.speed = nvx * f.x + nvz * f.z;
      }
      record(contacts, c, impact, taxi, pen.nx, pen.nz);
    }
    if (!moved) break;
  }

  // Touching without overlap (e.g. an AI car that stopped against the taxi) still counts.
  const near = inflate(vehicleObb(taxi), cfg.taxi.contactMargin);
  for (const c of colliders) {
    if (contacts.has(c.id)) continue;
    const pen = obbOverlap(near, c.obb);
    if (!pen) continue;
    const f = forwardOf(taxi.heading);
    const impact = Math.max(0, -((f.x * taxi.speed - c.vx) * pen.nx + (f.z * taxi.speed - c.vz) * pen.nz));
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
