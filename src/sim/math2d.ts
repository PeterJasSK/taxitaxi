import type { Vec2 } from '../level/types';

/** Oriented box on the ground plane. Length runs along the heading (forward = (sin h, cos h)). */
export interface Obb {
  x: number;
  z: number;
  heading: number;
  halfLength: number;
  halfWidth: number;
}

export interface Penetration {
  depth: number;
  /** Unit normal pointing from box B toward box A (direction to push A out). */
  nx: number;
  nz: number;
}

export const forwardOf = (h: number): Vec2 => ({ x: Math.sin(h), z: Math.cos(h) });
/** Right-hand side of a heading (y up, ground x/z). */
export const rightOf = (h: number): Vec2 => ({ x: -Math.cos(h), z: Math.sin(h) });

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export function inflate(b: Obb, margin: number): Obb {
  return { ...b, halfLength: b.halfLength + margin, halfWidth: b.halfWidth + margin };
}

export function obbCorners(b: Obb): Vec2[] {
  const f = forwardOf(b.heading);
  const r = rightOf(b.heading);
  return [
    [1, 1], [1, -1], [-1, -1], [-1, 1],
  ].map(([sl, sw]) => ({
    x: b.x + f.x * b.halfLength * sl! + r.x * b.halfWidth * sw!,
    z: b.z + f.z * b.halfLength * sl! + r.z * b.halfWidth * sw!,
  }));
}

/** Separating-axis test. Returns the minimum penetration (pushing A out of B) or null. */
export function obbOverlap(a: Obb, b: Obb): Penetration | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const ra = Math.hypot(a.halfLength, a.halfWidth);
  const rb = Math.hypot(b.halfLength, b.halfWidth);
  if (dx * dx + dz * dz > (ra + rb) * (ra + rb)) return null;

  const fa = forwardOf(a.heading);
  const sa = rightOf(a.heading);
  const fb = forwardOf(b.heading);
  const sb = rightOf(b.heading);
  let best: Penetration | null = null;

  for (const axis of [fa, sa, fb, sb]) {
    const projA = a.halfLength * Math.abs(fa.x * axis.x + fa.z * axis.z) + a.halfWidth * Math.abs(sa.x * axis.x + sa.z * axis.z);
    const projB = b.halfLength * Math.abs(fb.x * axis.x + fb.z * axis.z) + b.halfWidth * Math.abs(sb.x * axis.x + sb.z * axis.z);
    const d = dx * axis.x + dz * axis.z;
    const overlap = projA + projB - Math.abs(d);
    if (overlap <= 0) return null;
    if (!best || overlap < best.depth) {
      const sign = d > 0 ? -1 : 1;
      best = { depth: overlap, nx: axis.x * sign, nz: axis.z * sign };
    }
  }
  return best;
}
