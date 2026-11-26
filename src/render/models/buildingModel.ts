import { Matrix4 } from 'three';
import type { GameConfig, QualityTier } from '../../config/gameConfig';
import { seededRandom } from '../../level/cityDecor';
import type { Building, BuildingDecor, BuildingSide, BuildingStyle } from '../../level/types';
import { MeshBuilder, rgb, shade, type Rgb } from './geometryKit';
import { AWNING_STRIPE, AWNINGS, ROOF, SHOP_DOOR, SIGN_BOARD, STYLES, TUNNEL } from './palette';
import { SHOP_LABELS, signUv } from './signAtlas';

// Procedural building fitted exactly to its footprint (origin at ground, centred, +z = local
// forward). Street sides get shopfronts and full window rows; other sides stay plain. The roof
// carries parapets and seeded props. Output: an opaque body (sign atlas + vertex colours) and
// a glass part.

export interface BuildingGeometry {
  body: MeshBuilder;
  glass: MeshBuilder;
}

interface StyleShape {
  windowW: number;
  windowH: number;
  spacing: number;
  cornice: boolean;
  bands: boolean;
  balconies: boolean;
  shutters: boolean;
  curtainWall: boolean;
  parapet: number;
}

const SHAPES: Record<BuildingStyle, StyleShape> = {
  shopRow: { windowW: 1.2, windowH: 1.6, spacing: 2.8, cornice: true, bands: false, balconies: false, shutters: true, curtainWall: false, parapet: 0.6 },
  brickCorner: { windowW: 1.1, windowH: 1.8, spacing: 2.6, cornice: true, bands: true, balconies: false, shutters: false, curtainWall: false, parapet: 0.8 },
  apartment: { windowW: 1.6, windowH: 1.5, spacing: 3.4, cornice: false, bands: false, balconies: true, shutters: false, curtainWall: false, parapet: 0.9 },
  office: { windowW: 0, windowH: 0, spacing: 1.6, cornice: false, bands: false, balconies: false, shutters: false, curtainWall: true, parapet: 1.1 },
  hotel: { windowW: 1.3, windowH: 1.7, spacing: 2.6, cornice: true, bands: true, balconies: false, shutters: false, curtainWall: false, parapet: 0.7 },
};

const SIDES: BuildingSide[] = ['+z', '-z', '+x', '-x'];
const PARAPET_THICKNESS = 0.3;
const ROOF_MARGIN = 1.2;
const PROP_CELL = 3.2;
const SHOP_BAY = 7;

function pick<T>(list: readonly T[], rnd: () => number): T {
  return list[Math.floor(rnd() * list.length)]!;
}

/** Facade frame: origin at the side's midpoint on the ground, facade plane z = 0 facing +z. */
function sideFrame(side: BuildingSide, w: number, d: number): { m: Matrix4; length: number } {
  switch (side) {
    case '+z':
      return { m: new Matrix4().setPosition(0, 0, d / 2), length: w };
    case '-z':
      return { m: new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -d / 2), length: w };
    case '+x':
      return { m: new Matrix4().makeRotationY(Math.PI / 2).setPosition(w / 2, 0, 0), length: d };
    case '-x':
      return { m: new Matrix4().makeRotationY(-Math.PI / 2).setPosition(-w / 2, 0, 0), length: d };
  }
}

interface Ctx {
  body: MeshBuilder;
  glass: MeshBuilder;
  rnd: () => number;
  shape: StyleShape;
  style: BuildingStyle;
  wall: Rgb;
  trim: Rgb;
  frame: Rgb;
  glassTint: Rgb;
  high: boolean;
  gf: number;
  sh: number;
  storeys: number;
}

/** Window rows of a bridge start this far above its underside. */
const BRIDGE_SILL = 0.4;

/**
 * `elevated` builds a tunnel bridge: the box sits on its own underside (placed at the tunnel
 * clearance by the caller), so there is no shopfront; it gets a dark soffit with a lit strip.
 */
export function buildBuilding(def: Building, decor: BuildingDecor, cfg: GameConfig, tier: QualityTier, elevated = false): BuildingGeometry {
  const rnd = seededRandom(decor.seed);
  const pal = STYLES[decor.style];
  const shape = SHAPES[decor.style];
  const roofHex = pick(pal.roof, rnd);
  const ctx: Ctx = {
    body: new MeshBuilder(),
    glass: new MeshBuilder(),
    rnd,
    shape,
    style: decor.style,
    wall: rgb(pick(pal.walls, rnd)),
    trim: rgb(pal.trim),
    frame: rgb(pal.frame),
    glassTint: rgb(pick(pal.glass, rnd)),
    high: tier.detail === 'high',
    gf: elevated ? BRIDGE_SILL : cfg.visuals.groundFloorHeight,
    sh: cfg.visuals.storeyHeight,
    storeys: decor.storeys,
  };
  const { body, glass } = ctx;
  const w = def.width;
  const d = def.depth;
  const h = def.height;

  body.box(0, 0, 0, w, h, d, ctx.wall, { topColor: rgb(roofHex) });
  if (elevated) soffit(body, w, d);

  let hotelSign = decor.style === 'hotel';
  for (const side of SIDES) {
    const { m, length } = sideFrame(side, w, d);
    const street = decor.streetSides.includes(side);
    body.push(m);
    glass.push(m);
    upperFacade(ctx, length, street);
    if (street && !elevated) {
      groundFloor(ctx, length, hotelSign);
      if (hotelSign) rooftopSign(ctx, length, h, side === '+z' || side === '-z' ? d : w);
      hotelSign = false;
    }
    body.pop();
    glass.pop();
  }

  roof(ctx, w, d, h, cfg.visuals.roofPropDensity);
  if (tier.blobShadows && !elevated) body.darkenBelow(1, 0.72);
  return { body, glass };
}

/** Underside of a bridge: dark ceiling with a lit strip down the middle of the passage. */
function soffit(body: MeshBuilder, w: number, d: number): void {
  body.box(0, -0.25, 0, w, 0.25, d, rgb(TUNNEL.soffit), { bottom: true, top: false });
  const alongX = w > d;
  body.box(0, -0.27, 0, alongX ? w - 1 : 0.35, 0.02, alongX ? 0.35 : d - 1, rgb(TUNNEL.light), { bottom: true, top: false, sides: false });
}

// --- Facades -----------------------------------------------------------------------

function upperFacade(c: Ctx, length: number, street: boolean): void {
  const { body, glass, shape, gf, sh, storeys } = c;
  const top = gf + storeys * sh;
  if (shape.curtainWall) {
    for (let k = 0; k < storeys; k++) {
      glass.panel(0, gf + k * sh + sh / 2, 0.03, length - 0.8, sh - 0.9, c.glassTint);
    }
    if (c.high || street) {
      const count = Math.floor((length - 0.8) / shape.spacing);
      for (let i = 0; i <= count; i++) {
        const x = -(count * shape.spacing) / 2 + i * shape.spacing;
        body.box(x, gf, 0.04, 0.1, top - gf, 0.12, c.frame, { top: false });
      }
    }
    return;
  }

  const spacing = street ? shape.spacing : shape.spacing * 2;
  const n = Math.max(1, Math.floor((length - 1.2) / spacing));
  const x0 = -((n - 1) * spacing) / 2;
  const shutters = shape.shutters && c.rnd() < 0.6;
  const shutterColor = shade(pick(AWNINGS, c.rnd), 0.85);
  for (let k = 0; k < storeys; k++) {
    const base = gf + k * sh;
    const cy = base + 0.9 + shape.windowH / 2;
    for (let i = 0; i < n; i++) {
      const cx = x0 + i * spacing;
      glass.panel(cx, cy, 0.03, shape.windowW, shape.windowH, c.glassTint);
      if (!street) continue;
      if (c.high) {
        body.box(cx, cy - shape.windowH / 2 - 0.1, 0.06, shape.windowW + 0.25, 0.1, 0.18, c.frame);
        body.box(cx, cy + shape.windowH / 2, 0.04, shape.windowW + 0.2, 0.14, 0.1, c.frame);
        if (shutters) {
          const off = shape.windowW / 2 + 0.25;
          body.panel(cx - off, cy, 0.035, 0.42, shape.windowH, shutterColor);
          body.panel(cx + off, cy, 0.035, 0.42, shape.windowH, shutterColor);
        }
      }
      if (shape.balconies && i % 2 === 0) {
        body.box(cx, base + 0.05, 0.55, shape.windowW + 0.9, 0.16, 1.1, c.trim);
        if (c.high) body.box(cx, base + 0.21, 1.07, shape.windowW + 0.9, 0.85, 0.06, c.frame);
      }
    }
    if (shape.bands && k > 0) body.box(0, base - 0.09, 0.05, length, 0.18, 0.1, c.trim, { top: c.high });
  }
}

function groundFloor(c: Ctx, length: number, lobby: boolean): void {
  const { body, glass, gf } = c;
  body.box(0, gf - 0.2, 0.08, length, 0.2, 0.16, c.trim);
  if (lobby || c.style === 'office') {
    glass.panel(0, (gf - 0.6) / 2 + 0.2, 0.03, length - 1.0, gf - 1.0, c.glassTint);
    if (c.high) {
      const pillars = Math.max(1, Math.round((length - 0.8) / 4));
      for (let i = 0; i <= pillars; i++) {
        body.box(-length / 2 + 0.4 + (i * (length - 0.8)) / pillars, 0, 0.08, 0.4, gf - 0.2, 0.16, c.trim, { top: false });
      }
    }
    body.panel(0, 1.2, 0.05, 2.0, 2.4, rgb(SHOP_DOOR));
    body.box(0, 3.0, 1.1, Math.min(5, length - 1), 0.2, 2.2, rgb(SIGN_BOARD));
    if (lobby) body.panel(0, 3.1, 2.205, Math.min(3.2, length - 1.5), 0.42, rgb('#ffffff'), signUv('HOTEL'));
    return;
  }

  const bays = Math.max(1, Math.round(length / SHOP_BAY));
  const bayW = length / bays;
  for (let b = 0; b < bays; b++) {
    const cx = -length / 2 + bayW * (b + 0.5);
    const awning = pick(AWNINGS, c.rnd);
    const label = pick(SHOP_LABELS, c.rnd);
    body.box(cx - bayW / 2 + 0.2, 0, 0.08, 0.4, gf - 0.2, 0.16, c.trim, { top: false });
    if (b === bays - 1) body.box(cx + bayW / 2 - 0.2, 0, 0.08, 0.4, gf - 0.2, 0.16, c.trim, { top: false });
    body.panel(cx - bayW / 2 + 1.0, 1.15, 0.04, 0.95, 2.3, rgb(SHOP_DOOR));
    glass.panel(cx + 0.45, 1.575, 0.03, bayW - 2.4, 2.45, c.glassTint);
    if (c.high) body.box(cx + 0.45, 0, 0.06, bayW - 2.2, 0.35, 0.12, c.trim);

    // Sloped awning, striped on the high tier.
    const awningW = bayW - 0.7;
    const profile: Array<[number, number]> = [[0, 3.3], [0, 3.1], [1.3, 2.65], [1.3, 2.85]];
    const stripes = c.high ? Math.max(2, Math.round(awningW / 0.55)) : 1;
    const stripeW = awningW / stripes;
    for (let s = 0; s < stripes; s++) {
      const color = s % 2 === 0 || !c.high ? rgb(awning) : rgb(AWNING_STRIPE);
      body.pushAt(cx - awningW / 2 + stripeW * (s + 0.5), 0, 0);
      body.extrudeX(profile, stripeW / 2, color);
      body.pop();
    }

    body.box(cx, 3.38, 0.09, bayW - 1.0, 0.55, 0.18, rgb(SIGN_BOARD));
    body.panel(cx, 3.655, 0.185, Math.min(bayW - 1.4, 3.6), 0.44, rgb('#ffffff'), signUv(label));
  }
}

/** Big HOTEL board standing on the roof edge above the first street side. */
function rooftopSign(c: Ctx, length: number, height: number, depthAcross: number): void {
  const w = Math.min(length * 0.6, 10);
  const back = Math.min(1.6, depthAcross / 4);
  c.body.box(0, height, -back, w, 2.2, 0.25, rgb(SIGN_BOARD));
  c.body.panel(0, height + 1.1, -back + 0.13, w - 0.4, 1.8, rgb('#ffffff'), signUv('HOTEL'));
}

// --- Roof ------------------------------------------------------------------------------

function roof(c: Ctx, w: number, d: number, h: number, density: number): void {
  const { body, rnd, shape } = c;
  const t = PARAPET_THICKNESS;
  const parapet = c.wall.clone().multiplyScalar(0.92);
  body.box(0, h, d / 2 - t / 2, w, shape.parapet, t, parapet);
  body.box(0, h, -d / 2 + t / 2, w, shape.parapet, t, parapet);
  body.box(w / 2 - t / 2, h, 0, t, shape.parapet, d - 2 * t, parapet);
  body.box(-w / 2 + t / 2, h, 0, t, shape.parapet, d - 2 * t, parapet);
  if (shape.cornice) body.box(0, h - 0.6, 0, w + 0.5, 0.4, d + 0.5, c.trim);

  const innerW = w - 2 * ROOF_MARGIN;
  const innerD = d - 2 * ROOF_MARGIN;
  if (innerW < PROP_CELL || innerD < PROP_CELL) return;

  const cells: Array<[number, number]> = [];
  const nx = Math.floor(innerW / PROP_CELL);
  const nz = Math.floor(innerD / PROP_CELL);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      cells.push([-innerW / 2 + (i + 0.5) * (innerW / nx), -innerD / 2 + (j + 0.5) * (innerD / nz)]);
    }
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }

  let free = cells;
  if (c.style === 'office') {
    const pw = w * 0.35;
    const pd = d * 0.35;
    body.box(0, h, 0, pw, 2.8, pd, rgb(ROOF.hut), { topColor: shade(ROOF.gravel, 0.95) });
    free = cells.filter(([x, z]) => Math.abs(x) > pw / 2 + 1.6 || Math.abs(z) > pd / 2 + 1.6);
  }

  const garden = h <= 12 && rnd() < 0.45;
  if (garden) {
    body.box(0, h, 0, innerW + 0.8, 0.25, innerD + 0.8, rgb(ROOF.garden), { sides: c.high });
  }

  const area = innerW * innerD;
  let count = Math.round(Math.max(1, area / 55) * density * (c.high ? 1 : 0.5));
  count = Math.min(count, free.length);
  for (let i = 0; i < count; i++) {
    const [x, z] = free[i]!;
    if (garden) {
      body.blob(x, h + 0.55, z, 0.8 + rnd() * 0.4, 0.55, 0.8 + rnd() * 0.4, rgb(rnd() < 0.5 ? ROOF.garden : ROOF.gardenDark), 2, c.high ? 6 : 4);
      continue;
    }
    if (i === 0 && area > 120) hut(body, x, h, z);
    else if (i === 1 && h >= 14 && c.style !== 'office') tank(body, x, h, z, c.high);
    else {
      const r = rnd();
      if (r < 0.45) acUnit(body, x, h, z, rnd() * Math.PI);
      else if (r < 0.65) vent(body, x, h, z);
      else if (r < 0.85 && h <= 18) solar(body, x, h, z);
      else if (h >= 20) antenna(body, x, h, z);
      else acUnit(body, x, h, z, 0);
    }
  }
}

function acUnit(b: MeshBuilder, x: number, y: number, z: number, heading: number): void {
  b.pushAt(x, y, z, heading);
  b.box(0, 0, 0, 1.4, 0.9, 1.0, rgb(ROOF.hvac));
  b.cylinder(0.25, 0.9, 0, 0.34, 0.34, 0.05, 8, rgb(ROOF.hvacDark));
  b.pop();
}

function vent(b: MeshBuilder, x: number, y: number, z: number): void {
  b.cylinder(x, y, z, 0.22, 0.22, 0.8, 6, rgb(ROOF.vent));
  b.cylinder(x, y + 0.8, z, 0.34, 0, 0.28, 6, rgb(ROOF.vent));
}

function tank(b: MeshBuilder, x: number, y: number, z: number, high: boolean): void {
  if (high) for (const [lx, lz] of [[0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]] as const) b.box(x + lx, y, z + lz, 0.12, 1.2, 0.12, rgb(ROOF.tankMetal), { top: false });
  else b.box(x, y, z, 1.6, 1.2, 1.6, rgb(ROOF.tankMetal));
  b.cylinder(x, y + 1.2, z, 1.1, 1.1, 1.8, high ? 10 : 6, rgb(ROOF.tankWood));
  b.cylinder(x, y + 3.0, z, 1.15, 0, 0.6, high ? 10 : 6, rgb(ROOF.tankMetal));
}

function hut(b: MeshBuilder, x: number, y: number, z: number): void {
  b.box(x, y, z, 2.6, 2.6, 2.4, rgb(ROOF.hut), { topColor: shade(ROOF.hut, 0.85) });
  b.panel(x, y + 1.05, z + 1.205, 0.9, 2.0, rgb(SHOP_DOOR));
}

function antenna(b: MeshBuilder, x: number, y: number, z: number): void {
  b.cylinder(x, y, z, 0.07, 0.04, 4.5, 4, rgb(ROOF.antenna));
  b.box(x, y + 3, z, 1.2, 0.05, 0.05, rgb(ROOF.antenna));
  b.box(x, y + 3.8, z, 0.8, 0.05, 0.05, rgb(ROOF.antenna));
}

function solar(b: MeshBuilder, x: number, y: number, z: number): void {
  for (const dz of [-0.9, 0.3]) {
    b.push(new Matrix4().makeRotationX(-0.35).setPosition(x, y + 0.35, z + dz));
    b.box(0, 0, 0, 2.4, 0.06, 1.0, rgb(ROOF.solarFrame), { topColor: rgb(ROOF.solar) });
    b.pop();
  }
}
