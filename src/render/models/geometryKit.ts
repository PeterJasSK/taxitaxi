import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import type { Vec2 } from '../../level/types';

// Procedural model toolkit: every model is built from coloured primitive parts that are
// transformed and appended to one non-indexed geometry (position, normal, color, uv).
// Faces are flat-shaded (per-triangle normals) for the low-poly look.

/** uv every part uses unless it is a sign label: a solid white texel of the sign atlas. */
export const WHITE_UV: readonly [number, number] = [0.004, 0.996];

export type Rgb = Color;

const colorCache = new Map<string, Color>();

/** Linear-space colour from a hex string (cached; never mutate the result). */
export function rgb(hex: string): Color {
  let c = colorCache.get(hex);
  if (!c) {
    c = new Color(hex);
    colorCache.set(hex, c);
  }
  return c;
}

/** Colour scaled by a factor (shading tweaks: darker sides, lighter tops). */
export function shade(hex: string, factor: number): Color {
  return rgb(hex).clone().multiplyScalar(factor);
}

export interface UvRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface BoxFaces {
  top?: boolean;
  bottom?: boolean;
  sides?: boolean;
  /** Per-face colour overrides. */
  topColor?: Color;
}

const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpC = new Vector3();
const tmpN = new Vector3();
const tmpE1 = new Vector3();
const tmpE2 = new Vector3();

/**
 * Collects flat-shaded, vertex-coloured triangles. `matrix` is the current local-to-model
 * transform; `push` / `pop` nest transforms so parts can be authored in their own frame.
 */
export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private matrix = new Matrix4();
  private readonly stack: Matrix4[] = [];

  get triangleCount(): number {
    return this.pos.length / 9;
  }

  get isEmpty(): boolean {
    return this.pos.length === 0;
  }

  /** Applies `m` on top of the current transform until the matching `pop`. */
  push(m: Matrix4): this {
    this.stack.push(this.matrix);
    this.matrix = this.matrix.clone().multiply(m);
    return this;
  }

  /** Shortcut: translate (x, y, z) then rotate about y by `heading`. */
  pushAt(x: number, y: number, z: number, heading = 0): this {
    return this.push(new Matrix4().makeRotationY(heading).setPosition(x, y, z));
  }

  pop(): this {
    this.matrix = this.stack.pop() ?? new Matrix4();
    return this;
  }

  /** Triangle in local coordinates; normal from the winding (counter-clockwise = front). */
  tri(a: Vector3, b: Vector3, c: Vector3, color: Color, uvs?: [number, number, number, number, number, number]): void {
    tmpA.copy(a).applyMatrix4(this.matrix);
    tmpB.copy(b).applyMatrix4(this.matrix);
    tmpC.copy(c).applyMatrix4(this.matrix);
    tmpE1.subVectors(tmpB, tmpA);
    tmpE2.subVectors(tmpC, tmpA);
    tmpN.crossVectors(tmpE1, tmpE2).normalize();
    this.pos.push(tmpA.x, tmpA.y, tmpA.z, tmpB.x, tmpB.y, tmpB.z, tmpC.x, tmpC.y, tmpC.z);
    for (let i = 0; i < 3; i++) {
      this.nor.push(tmpN.x, tmpN.y, tmpN.z);
      this.col.push(color.r, color.g, color.b);
    }
    if (uvs) this.uv.push(...uvs);
    else for (let i = 0; i < 3; i++) this.uv.push(WHITE_UV[0], WHITE_UV[1]);
  }

  /** Quad a-b-c-d, counter-clockwise seen from its front. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color, uv?: UvRect): void {
    if (uv) {
      this.tri(a, b, c, color, [uv.u0, uv.v0, uv.u1, uv.v0, uv.u1, uv.v1]);
      this.tri(a, c, d, color, [uv.u0, uv.v0, uv.u1, uv.v1, uv.u0, uv.v1]);
    } else {
      this.tri(a, b, c, color);
      this.tri(a, c, d, color);
    }
  }

  /**
   * Axis-aligned box: centred on (cx, cz) in x/z, from y0 to y0 + h. Bottom face skipped by
   * default (never seen from the chase camera).
   */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, color: Color, faces: BoxFaces = {}): void {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y1 = y0 + h;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
    if (faces.sides !== false) {
      this.quad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), color); // +z
      this.quad(v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), color); // -z
      this.quad(v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), color); // +x
      this.quad(v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), color); // -x
    }
    if (faces.top !== false) this.quad(v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0), faces.topColor ?? color);
    if (faces.bottom) this.quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), color);
  }

  /** Vertical cylinder / cone frustum centred on (cx, cz), from y0 to y0 + h. */
  cylinder(cx: number, y0: number, cz: number, rBottom: number, rTop: number, h: number, segments: number, color: Color, capColor?: Color): void {
    const y1 = y0 + h;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p = (r: number, a: number, y: number): Vector3 => new Vector3(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r);
      if (rTop > 0) this.quad(p(rBottom, a0, y0), p(rBottom, a1, y0), p(rTop, a1, y1), p(rTop, a0, y1), color);
      else this.tri(p(rBottom, a0, y0), p(rBottom, a1, y0), new Vector3(cx, y1, cz), color);
      if (rTop > 0) this.tri(new Vector3(cx, y1, cz), p(rTop, a0, y1), p(rTop, a1, y1), capColor ?? color);
    }
  }

  /** Horizontal cylinder along local x (wheels, tanks lying down), centred at (cx, cy, cz). */
  cylinderX(cx: number, cy: number, cz: number, r: number, length: number, segments: number, color: Color, capColor?: Color): void {
    this.push(new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(cx - length / 2, cy, cz));
    this.cylinder(0, 0, 0, r, r, length, segments, color, capColor);
    // Cylinder() only caps the top; add the other end.
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri(new Vector3(0, 0, 0), new Vector3(Math.sin(a1) * r, 0, Math.cos(a1) * r), new Vector3(Math.sin(a0) * r, 0, Math.cos(a0) * r), capColor ?? color);
    }
    this.pop();
  }

  /** Low-poly blob (octahedron-based sphere) for foliage, heads, bushes. */
  blob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: Color, rings = 3, segments = 6): void {
    const p = (ring: number, seg: number): Vector3 => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segments) * Math.PI * 2;
      return new Vector3(cx + Math.sin(phi) * Math.sin(theta) * rx, cy + Math.cos(phi) * ry, cz + Math.sin(phi) * Math.cos(theta) * rz);
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = p(r, s);
        const b = p(r + 1, s);
        const c = p(r + 1, s + 1);
        const d = p(r, s + 1);
        if (r === 0) this.tri(a, b, c, color);
        else if (r === rings - 1) this.tri(a, b, d, color);
        else this.quad(a, b, c, d, color);
      }
    }
  }

  /**
   * Prism: a polygon profile in the (z, y) plane extruded along x from -halfWidth to +halfWidth.
   * Used for car bodies, awnings and roofs. `sideColor` colours the two profile caps.
   */
  extrudeX(profile: Array<[number, number]>, halfWidth: number, color: Color, sideColor?: Color): void {
    let area = 0;
    profile.forEach(([z0, y0], i) => {
      const [z1, y1] = profile[(i + 1) % profile.length]!;
      area += z0 * y1 - z1 * y0;
    });
    const pts = area >= 0 ? profile : [...profile].reverse();
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [z0, y0] = pts[i]!;
      const [z1, y1] = pts[(i + 1) % n]!;
      // Counter-clockwise profile: outward is to the right of the edge direction.
      const out = new Vector3(0, -(z1 - z0), y1 - y0);
      const a = new Vector3(halfWidth, y0, z0);
      const b = new Vector3(-halfWidth, y0, z0);
      const c = new Vector3(-halfWidth, y1, z1);
      const d = new Vector3(halfWidth, y1, z1);
      this.orientedTri(a, b, c, out, color);
      this.orientedTri(a, c, d, out, color);
    }
    const tris = ShapeUtils.triangulateShape(pts.map(([z, y]) => new Vector2(z, y)), []);
    const side = sideColor ?? color;
    for (const [ia, ib, ic] of tris) {
      const pa = pts[ia!]!;
      const pb = pts[ib!]!;
      const pc = pts[ic!]!;
      for (const sx of [1, -1]) {
        const x = sx * halfWidth;
        this.orientedTri(new Vector3(x, pa[1], pa[0]), new Vector3(x, pb[1], pb[0]), new Vector3(x, pc[1], pc[0]), new Vector3(sx, 0, 0), side);
      }
    }
  }

  /** Triangle wound so its normal points along `outward` (local space). */
  orientedTri(a: Vector3, b: Vector3, c: Vector3, outward: Vector3, color: Color): void {
    tmpE1.subVectors(b, a);
    tmpE2.subVectors(c, a);
    tmpN.crossVectors(tmpE1, tmpE2);
    if (tmpN.dot(outward) >= 0) this.tri(a, b, c, color);
    else this.tri(a, c, b, color);
  }

  /** Flat horizontal polygon (with holes) at height y, facing up. Coordinates are x/z. */
  polygon(outer: Vec2[], holes: Vec2[][], y: number, color: Color): void {
    const contour = outer.map((p) => new Vector2(p.x, p.z));
    const holeVecs = holes.map((h) => h.map((p) => new Vector2(p.x, p.z)));
    const all = [...outer, ...holes.flat()];
    const tris = ShapeUtils.triangulateShape(contour, holeVecs);
    const up = new Vector3(0, 1, 0);
    for (const [a, b, c] of tris) {
      const pa = all[a!]!;
      const pb = all[b!]!;
      const pc = all[c!]!;
      this.orientedTri(new Vector3(pa.x, y, pa.z), new Vector3(pb.x, y, pb.z), new Vector3(pc.x, y, pc.z), up, color);
    }
  }

  /** Flat rectangle facing up, centred on (x, z), rotated by heading (local z = forward). */
  flatRect(x: number, z: number, width: number, depth: number, heading: number, y: number, color: Color): void {
    this.pushAt(x, y, z, heading);
    const hw = width / 2;
    const hd = depth / 2;
    this.quad(new Vector3(-hw, 0, hd), new Vector3(hw, 0, hd), new Vector3(hw, 0, -hd), new Vector3(-hw, 0, -hd), color);
    this.pop();
  }

  /** Vertical rectangle facing +z in local space (signs, windows), centre (cx, cy), at depth z. */
  panel(cx: number, cy: number, z: number, w: number, h: number, color: Color, uv?: UvRect): void {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    this.quad(new Vector3(x0, y0, z), new Vector3(x1, y0, z), new Vector3(x1, y1, z), new Vector3(x0, y1, z), color, uv);
  }

  /**
   * Appends another builder's triangles (in its model space), transformed by the current
   * matrix; `tint` multiplies their colours (bakes a paint colour into static batches).
   */
  append(other: MeshBuilder, tint?: Color): void {
    const normalMatrix = new Matrix3().getNormalMatrix(this.matrix);
    const v = new Vector3();
    for (let i = 0; i < other.pos.length; i += 3) {
      v.set(other.pos[i]!, other.pos[i + 1]!, other.pos[i + 2]!).applyMatrix4(this.matrix);
      this.pos.push(v.x, v.y, v.z);
      v.set(other.nor[i]!, other.nor[i + 1]!, other.nor[i + 2]!).applyMatrix3(normalMatrix).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(other.col[i]! * (tint?.r ?? 1), other.col[i + 1]! * (tint?.g ?? 1), other.col[i + 2]! * (tint?.b ?? 1));
    }
    this.uv.push(...other.uv);
  }

  /** Upward-facing quad with a colour per corner (soft gradients such as ground AO). */
  gradientQuad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, ca: Color, cb: Color, cc: Color, cd: Color): void {
    const start = this.col.length;
    this.orientedTri(a, b, c, new Vector3(0, 1, 0), ca);
    this.orientedTri(a, c, d, new Vector3(0, 1, 0), ca);
    // orientedTri may swap b/c; recolour by matching positions.
    const corners: Array<[Vector3, Color]> = [[a, ca], [b, cb], [c, cc], [d, cd]];
    const world = new Vector3();
    for (let i = start; i < this.col.length; i += 3) {
      world.set(this.pos[i]!, this.pos[i + 1]!, this.pos[i + 2]!);
      let best = corners[0]!;
      let bestDist = Infinity;
      for (const corner of corners) {
        const dist = tmpA.copy(corner[0]).applyMatrix4(this.matrix).distanceToSquared(world);
        if (dist < bestDist) {
          bestDist = dist;
          best = corner;
        }
      }
      this.col[i] = best[1].r;
      this.col[i + 1] = best[1].g;
      this.col[i + 2] = best[1].b;
    }
  }

  /** Multiplies the colours of every triangle whose vertices sit below `y` (fake ground AO). */
  darkenBelow(y: number, factor: number): void {
    for (let i = 0; i < this.pos.length; i += 3) {
      if (this.pos[i + 1]! < y) {
        this.col[i] = this.col[i]! * factor;
        this.col[i + 1] = this.col[i + 1]! * factor;
        this.col[i + 2] = this.col[i + 2]! * factor;
      }
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/**
 * Splits a non-indexed geometry into up to four pieces by triangle centroid quadrant (x / z
 * sign), so frustum and shadow culling can skip the parts of a city-wide batch that are off
 * screen. Empty quadrants are dropped.
 */
export function splitByQuadrant(g: BufferGeometry): BufferGeometry[] {
  const names = Object.keys(g.attributes);
  const pos = g.getAttribute('position');
  const triCount = pos.count / 3;
  const buckets: number[][] = [[], [], [], []];
  for (let t = 0; t < triCount; t++) {
    const i = t * 3;
    const cx = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2);
    const cz = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2);
    buckets[(cx >= 0 ? 1 : 0) + (cz >= 0 ? 2 : 0)]!.push(t);
  }
  const out: BufferGeometry[] = [];
  for (const tris of buckets) {
    if (tris.length === 0) continue;
    const piece = new BufferGeometry();
    for (const name of names) {
      const src = g.getAttribute(name);
      const size = src.itemSize;
      const arr = new Float32Array(tris.length * 3 * size);
      const data = src.array as Float32Array;
      tris.forEach((t, k) => arr.set(data.subarray(t * 3 * size, (t + 1) * 3 * size), k * 3 * size));
      piece.setAttribute(name, new Float32BufferAttribute(arr, size));
    }
    piece.computeBoundingSphere();
    piece.computeBoundingBox();
    out.push(piece);
  }
  g.dispose();
  return out;
}
