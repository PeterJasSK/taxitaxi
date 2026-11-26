import { MeshStandardMaterial, type Vector3 } from 'three';
import type { GameConfig } from '../config/gameConfig';
import type { Building } from '../level/types';
import type { BuildingEntry } from './sceneView';

/** Slab test: does the segment p0 -> p1 pass through the building's 3D box? */
function segmentHitsBuilding(p0: Vector3, p1: Vector3, b: Building): boolean {
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const toLocal = (p: Vector3): [number, number, number] => {
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    return [dx * c - dz * s, p.y, dx * s + dz * c];
  };
  const a = toLocal(p0);
  const d = toLocal(p1).map((v, i) => v - a[i]!) as [number, number, number];
  const min = [-b.width / 2, 0, -b.depth / 2];
  const max = [b.width / 2, b.height, b.depth / 2];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]!) < 1e-9) {
      if (a[i]! < min[i]! || a[i]! > max[i]!) return false;
      continue;
    }
    let ta = (min[i]! - a[i]!) / d[i]!;
    let tb = (max[i]! - a[i]!) / d[i]!;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/** Fades buildings that hide the taxi from the camera, and back once clear. */
export class BuildingFade {
  private readonly opacity: number[];

  constructor(private readonly entries: BuildingEntry[], private readonly cfg: GameConfig) {
    this.opacity = entries.map(() => 1);
  }

  /** targets: points on the taxi that must stay visible. enabled = false fades everything back in. */
  update(camera: Vector3, targets: Vector3[], dt: number, enabled: boolean): void {
    const { opacity: faded, speed } = this.cfg.fade;
    this.entries.forEach((e, i) => {
      const blocking = enabled && targets.some((t) => segmentHitsBuilding(camera, t, e.def));
      const goal = blocking ? faded : 1;
      const current = this.opacity[i]!;
      const step = speed * dt;
      const next = current < goal ? Math.min(goal, current + step) : Math.max(goal, current - step);
      if (next === current) return;
      this.opacity[i] = next;
      const mat = e.mesh.material as MeshStandardMaterial;
      const transparent = next < 0.999;
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.depthWrite = !transparent;
        mat.needsUpdate = true;
      }
      mat.opacity = next;
    });
  }
}
