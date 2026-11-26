import { Vector3 } from 'three';
import type { GameConfig, QualityTier } from '../../config/gameConfig';
import type { CityDecor, LevelDefinition, Vec2 } from '../../level/types';
import { MeshBuilder, rgb, shade } from './geometryKit';
import { GROUND, TUNNEL } from './palette';

// Street surface: asphalt at y = 0, raised sidewalks with kerbs, road paint, plaza paving and,
// on tiers without a shadow map, soft dark strips at building feet. One merged geometry.

const MARKING_Y = 0.012;
const KERB_STRIP = 0.25;
const AO_WIDTH = 1.4;
const ARC_SEGMENTS = 24;
const PLAZA_GRID = 3;
/** Cobble-line spacing on passage floors. */
const PASSAGE_GRID = 1.5;
/** Contour edges on the far outer ground square get no kerb. */
const OUTER_EDGE = 399;

export function buildGround(level: LevelDefinition, decor: CityDecor, cfg: GameConfig, tier: QualityTier): MeshBuilder {
  const b = new MeshBuilder();
  const sh = cfg.visuals.sidewalkHeight;
  const up = new Vector3(0, 1, 0);
  const asphalt = rgb(GROUND.asphalt);

  for (const s of level.surface.straights) b.flatRect(s.x, s.z, s.width, s.depth, 0, 0, asphalt);
  for (const a of level.surface.arcs) {
    for (let i = 0; i < ARC_SEGMENTS; i++) {
      const t0 = a.startAngle + (Math.PI / 2) * (i / ARC_SEGMENTS);
      const t1 = a.startAngle + (Math.PI / 2) * ((i + 1) / ARC_SEGMENTS);
      const p = (r: number, t: number): Vector3 => new Vector3(a.centerX + Math.cos(t) * r, 0, a.centerZ + Math.sin(t) * r);
      b.orientedTri(p(a.innerRadius, t0), p(a.outerRadius, t0), p(a.outerRadius, t1), up, asphalt);
      b.orientedTri(p(a.innerRadius, t0), p(a.outerRadius, t1), p(a.innerRadius, t1), up, asphalt);
    }
  }

  const sidewalk = rgb(GROUND.sidewalk);
  const kerb = rgb(GROUND.kerb);
  for (const poly of decor.sidewalks) {
    b.polygon(poly.outer, poly.holes, sh, sidewalk);
    for (const contour of [poly.outer, ...poly.holes]) kerbs(b, contour, sh, kerb);
  }

  const p = level.surface.plaza;
  b.flatRect(p.x, p.z, p.width, p.depth, 0, sh + 0.012, rgb(GROUND.plaza));
  const line = rgb(GROUND.plazaLine);
  for (let o = -p.width / 2; o <= p.width / 2 + 1e-6; o += PLAZA_GRID) {
    b.flatRect(p.x + o, p.z, 0.08, p.depth, 0, sh + 0.02, line);
    b.flatRect(p.x, p.z + o, p.width, 0.08, 0, sh + 0.02, line);
  }

  // Passage floors: darker alley paving with cross joints, on top of the block's sidewalk slab.
  const floor = rgb(TUNNEL.floor);
  const joint = rgb(TUNNEL.floorLine);
  for (const f of decor.passageFloors) {
    b.flatRect(f.x, f.z, f.width, f.depth, f.heading, sh + 0.012, floor);
    const alongX = f.width > f.depth;
    const length = alongX ? f.width : f.depth;
    for (let o = -length / 2 + PASSAGE_GRID; o < length / 2; o += PASSAGE_GRID) {
      if (alongX) b.flatRect(f.x + o, f.z, 0.06, f.depth, 0, sh + 0.02, joint);
      else b.flatRect(f.x, f.z + o, f.width, 0.06, 0, sh + 0.02, joint);
    }
  }

  const marking = rgb(GROUND.marking);
  for (const m of level.surface.markings) b.flatRect(m.x, m.z, m.width, m.depth, m.heading, MARKING_Y, marking);
  for (const m of [...decor.crosswalks, ...decor.edgeLines, ...decor.parkingTicks]) b.flatRect(m.x, m.z, m.width, m.depth, m.heading, MARKING_Y, marking);

  if (tier.blobShadows) {
    const dark = shade(GROUND.sidewalk, 0.62);
    for (const bd of level.buildings) {
      b.pushAt(bd.x, sh + 0.006, bd.z, bd.heading);
      const hw = bd.width / 2;
      const hd = bd.depth / 2;
      const o = AO_WIDTH;
      const v = (x: number, z: number): Vector3 => new Vector3(x, 0, z);
      b.gradientQuad(v(-hw, hd), v(hw, hd), v(hw + o, hd + o), v(-hw - o, hd + o), dark, dark, sidewalk, sidewalk);
      b.gradientQuad(v(hw, -hd), v(-hw, -hd), v(-hw - o, -hd - o), v(hw + o, -hd - o), dark, dark, sidewalk, sidewalk);
      b.gradientQuad(v(hw, hd), v(hw, -hd), v(hw + o, -hd - o), v(hw + o, hd + o), dark, dark, sidewalk, sidewalk);
      b.gradientQuad(v(-hw, -hd), v(-hw, hd), v(-hw - o, hd + o), v(-hw - o, -hd - o), dark, dark, sidewalk, sidewalk);
      b.pop();
    }
  }
  return b;
}

/** Kerb face toward the road plus a light kerb-stone strip along the edge. Land lies left of each edge. */
function kerbs(b: MeshBuilder, contour: Vec2[], sh: number, color: ReturnType<typeof rgb>): void {
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < contour.length; i++) {
    const p = contour[i]!;
    const q = contour[(i + 1) % contour.length]!;
    if (Math.abs(p.x) >= OUTER_EDGE || Math.abs(p.z) >= OUTER_EDGE) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const lx = -dz / len;
    const lz = dx / len;
    const out = new Vector3(-lx, 0, -lz);
    const a = new Vector3(p.x, 0, p.z);
    const c = new Vector3(q.x, 0, q.z);
    const at = new Vector3(p.x, sh, p.z);
    const ct = new Vector3(q.x, sh, q.z);
    b.orientedTri(a, c, ct, out, color);
    b.orientedTri(a, ct, at, out, color);
    const y = sh + 0.01;
    const s = KERB_STRIP;
    b.orientedTri(new Vector3(p.x, y, p.z), new Vector3(q.x, y, q.z), new Vector3(q.x + lx * s, y, q.z + lz * s), up, color);
    b.orientedTri(new Vector3(p.x, y, p.z), new Vector3(q.x + lx * s, y, q.z + lz * s), new Vector3(p.x + lx * s, y, p.z + lz * s), up, color);
  }
}
