import type { Vector3 } from 'three';
import type { GameConfig } from '../config/gameConfig';
import type { Building } from '../level/types';
import type { BuildingEntry } from './sceneView';

/** Clips the segment's parameter range [t0, t1] to one slab; returns false when it misses. */
let t0 = 0;
let t1 = 1;
function clipSlab(a: number, d: number, min: number, max: number): boolean {
  if (Math.abs(d) < 1e-9) return a >= min && a <= max;
  let ta = (min - a) / d;
  let tb = (max - a) / d;
  if (ta > tb) {
    const tmp = ta;
    ta = tb;
    tb = tmp;
  }
  if (ta > t0) t0 = ta;
  if (tb < t1) t1 = tb;
  return t0 <= t1;
}

/**
 * Slab test: does the segment p0 -> p1 pass through the building's 3D box (from `yMin` up to its
 * height; yMin > 0 for tunnel bridges)? Allocation-free: runs for every building every frame.
 */
function segmentHitsBuilding(p0: Vector3, p1: Vector3, b: Building, yMin: number): boolean {
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const ax = (p0.x - b.x) * c - (p0.z - b.z) * s;
  const az = (p0.x - b.x) * s + (p0.z - b.z) * c;
  const bx = (p1.x - b.x) * c - (p1.z - b.z) * s;
  const bz = (p1.x - b.x) * s + (p1.z - b.z) * c;
  t0 = 0;
  t1 = 1;
  return (
    clipSlab(ax, bx - ax, -b.width / 2, b.width / 2) &&
    clipSlab(p0.y, p1.y - p0.y, yMin, b.height) &&
    clipSlab(az, bz - az, -b.depth / 2, b.depth / 2)
  );
}

/** Fades buildings (and tunnel bridges) that hide the taxi from the camera, and back once clear. */
export class BuildingFade {
  private readonly opacity: number[];

  constructor(private readonly entries: BuildingEntry[], private readonly cfg: GameConfig) {
    this.opacity = entries.map(() => 1);
  }

  /** targets: points on the taxi that must stay visible. enabled = false fades everything back in. */
  update(camera: Vector3, targets: readonly Vector3[], dt: number, enabled: boolean): void {
    const { opacity: faded, speed } = this.cfg.fade;
    const step = speed * dt;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]!;
      let blocking = false;
      if (enabled) {
        for (const t of targets) {
          if (segmentHitsBuilding(camera, t, e.def, e.yMin)) {
            blocking = true;
            break;
          }
        }
      }
      const goal = blocking ? faded : 1;
      const current = this.opacity[i]!;
      const next = current < goal ? Math.min(goal, current + step) : Math.max(goal, current - step);
      if (next === current) continue;
      this.opacity[i] = next;
      e.visual.setOpacity(next);
    }
  }
}
