import { Matrix4 } from 'three';
import type { QualityTier } from '../../config/gameConfig';
import { seededRandom, seedFor } from '../../level/cityDecor';
import type { CityDecor, LevelDefinition, PlanterKind } from '../../level/types';
import type { LightColor } from '../../sim/trafficLights';
import { MeshBuilder, rgb } from './geometryKit';
import { FURNITURE } from './palette';

// Street lamps, traffic-light poles with mast arms, and plaza planters, all merged into the
// static batch. Lit traffic-light lenses go into separate builders per light / axis / colour so
// the render layer can switch them on and off.

const LENS_Y: Record<LightColor, number> = { red: 0.86, amber: 0.52, green: 0.18 };
const HEAD_HEIGHT = 1.05;
const POLE_HEAD_Y = 2.3;
const ARM_Y = 5.25;

export interface FurnitureOut {
  body: MeshBuilder;
  glass: MeshBuilder;
  /** Lit lens geometry keyed `${lightId}:${axis}:${color}`. */
  lenses: Map<string, MeshBuilder>;
}

export function lensKey(lightId: string, axis: string, color: LightColor): string {
  return `${lightId}:${axis}:${color}`;
}

export function buildStreetFurniture(level: LevelDefinition, decor: CityDecor, tier: QualityTier, out: FurnitureOut): void {
  const high = tier.detail === 'high';
  const { body } = out;
  const seg = high ? 8 : 5;

  for (const l of decor.lamps) {
    body.pushAt(l.x, 0, l.z, l.heading);
    body.cylinder(0, 0, 0, 0.16, 0.13, 0.5, seg, rgb(FURNITURE.poleBase));
    body.cylinder(0, 0.5, 0, 0.09, 0.07, 4.4, seg, rgb(FURNITURE.pole));
    body.box(0, 4.82, 0.85, 0.08, 0.08, 1.7, rgb(FURNITURE.pole));
    body.box(0, 4.7, 1.75, 0.3, 0.16, 0.62, rgb(FURNITURE.lampHead));
    body.box(0, 4.64, 1.75, 0.22, 0.06, 0.46, rgb(FURNITURE.lampGlow), { top: false, bottom: true });
    body.pop();
  }

  for (const h of decor.trafficHeads) {
    body.cylinder(h.x, 0, h.z, 0.2, 0.16, 0.4, seg, rgb(FURNITURE.poleBase));
    body.cylinder(h.x, 0.4, h.z, 0.12, 0.1, ARM_Y + 0.2, seg, rgb(FURNITURE.pole));
    body.pushAt(h.x, 0, h.z, h.armHeading);
    body.box(0, ARM_Y, h.armLength / 2, 0.12, 0.14, h.armLength, rgb(FURNITURE.pole));
    body.pop();
    const ax = h.x + Math.sin(h.armHeading) * h.armLength;
    const az = h.z + Math.cos(h.armHeading) * h.armLength;
    signalHead(out, h.lightId, h.axis, h.x, POLE_HEAD_Y, h.z, h.facing, high, 0.2);
    signalHead(out, h.lightId, h.axis, ax, ARM_Y - HEAD_HEIGHT - 0.05, az, h.facing, high, 0);
  }

  for (const o of level.obstacles.filter((ob) => ob.kind === 'planter')) {
    planter(out, o.x, o.z, o.width, o.height, decor.planters[o.id] ?? 'shrubs', seededRandom(seedFor(o.id)), high);
  }
}

/** Housing with three lenses facing +z of `facing`; `offset` pushes it in front of the pole. */
function signalHead(out: FurnitureOut, lightId: string, axis: string, x: number, y: number, z: number, facing: number, high: boolean, offset: number): void {
  const { body } = out;
  body.pushAt(x, y, z, facing);
  body.box(0, 0, offset, 0.42, HEAD_HEIGHT, 0.3, rgb(FURNITURE.signalHousing));
  if (high) body.box(0, -0.08, offset - 0.17, 0.62, HEAD_HEIGHT + 0.16, 0.04, rgb(FURNITURE.signalBack));
  for (const color of ['red', 'amber', 'green'] as const) {
    const ly = LENS_Y[color];
    lens(body, ly, offset + 0.15, 0.12, rgb(FURNITURE.lensOff));
    if (high) body.box(0, ly + 0.12, offset + 0.25, 0.3, 0.03, 0.2, rgb(FURNITURE.signalHousing));
    const key = lensKey(lightId, axis, color);
    let lit = out.lenses.get(key);
    if (!lit) {
      lit = new MeshBuilder();
      out.lenses.set(key, lit);
    }
    lit.pushAt(x, y, z, facing);
    lens(lit, ly, offset + 0.16, 0.13, rgb('#ffffff'));
    lit.pop();
  }
  body.pop();
}

function lens(b: MeshBuilder, y: number, z: number, r: number, color: ReturnType<typeof rgb>): void {
  b.push(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y, z));
  b.cylinder(0, 0, 0, r, r, 0.045, 8, color);
  b.pop();
}

function planter(out: FurnitureOut, x: number, z: number, size: number, height: number, kind: PlanterKind, rnd: () => number, high: boolean): void {
  const { body, glass } = out;
  const stone = rgb(FURNITURE.planterStone);
  const top = rgb(FURNITURE.planterTop);
  body.pushAt(x, 0, z, 0);
  if (kind === 'fountain') {
    body.cylinder(0, 0, 0, size / 2 - 0.05, size / 2 - 0.05, height, 8, stone, top);
    glass.cylinder(x, height, z, size / 2 - 0.3, size / 2 - 0.3, 0.02, 8, rgb(FURNITURE.water));
    body.cylinder(0, height, 0, 0.25, 0.2, 0.9, 8, rgb(FURNITURE.stone));
    body.cylinder(0, height + 0.9, 0, 0.45, 0.85, 0.25, 8, rgb(FURNITURE.stone), top);
    glass.cylinder(x, height + 1.15, z, 0.75, 0.75, 0.02, 8, rgb(FURNITURE.water));
    glass.cylinder(x, height + 1.15, z, 0.14, 0, 0.9, 6, rgb(FURNITURE.waterJet));
    body.pop();
    return;
  }

  const t = 0.25;
  const half = size / 2;
  body.box(0, 0, half - t / 2, size, height, t, stone, { topColor: top });
  body.box(0, 0, -half + t / 2, size, height, t, stone, { topColor: top });
  body.box(half - t / 2, 0, 0, t, height, size - 2 * t, stone, { topColor: top });
  body.box(-half + t / 2, 0, 0, t, height, size - 2 * t, stone, { topColor: top });
  body.box(0, 0, 0, size - 2 * t, height - 0.1, size - 2 * t, rgb(FURNITURE.soil), { sides: false });
  const soilTop = height - 0.1;
  const inner = half - t - 0.3;

  if (kind === 'tree') {
    const lean = rnd() * Math.PI * 2;
    body.cylinder(0, soilTop, 0, 0.2, 0.13, 2.5, 6, rgb(FURNITURE.trunk));
    const canopy = (i: number): ReturnType<typeof rgb> => rgb(FURNITURE.foliage[(i + Math.floor(rnd() * 4)) % FURNITURE.foliage.length]!);
    body.blob(0, soilTop + 3.1, 0, 1.9, 1.35, 1.9, canopy(0), 3, high ? 8 : 6);
    if (high) {
      for (let i = 1; i <= 2; i++) {
        const a = lean + i * 2.3;
        body.blob(Math.sin(a) * 0.8, soilTop + 3.6 + i * 0.3, Math.cos(a) * 0.8, 1.25, 1.0, 1.25, canopy(i), 3, 6);
      }
    }
  } else if (kind === 'shrubs') {
    const n = high ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const r = 0.45 + rnd() * 0.35;
      body.blob((rnd() * 2 - 1) * inner, soilTop + r * 0.5, (rnd() * 2 - 1) * inner, r, r * 0.8, r, rgb(FURNITURE.shrub[i % FURNITURE.shrub.length]!), 2, high ? 6 : 5);
    }
  } else {
    const n = high ? 18 : 7;
    body.blob(0, soilTop, 0, inner, 0.18, inner, rgb(FURNITURE.shrub[1]!), 2, 6);
    for (let i = 0; i < n; i++) {
      body.box((rnd() * 2 - 1) * inner, soilTop + 0.08, (rnd() * 2 - 1) * inner, 0.24, 0.22, 0.24, rgb(FURNITURE.flowers[Math.floor(rnd() * FURNITURE.flowers.length)]!));
    }
  }
  body.pop();
}
