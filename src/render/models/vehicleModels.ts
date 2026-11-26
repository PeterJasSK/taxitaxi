import { Matrix4 } from 'three';
import type { GameConfig, QualityTier, VehicleDimensions } from '../../config/gameConfig';
import { seedFor } from '../../level/cityDecor';
import { MeshBuilder, rgb, type Rgb } from './geometryKit';
import { VEHICLE } from './palette';
import { signUv } from './signAtlas';

// Procedural cars fitted to their hitbox (origin on the ground at the footprint centre, +z =
// forward). Parts are split by material so the render layer can tint paint per car, light
// brake / reverse lamps, flash the police bar and spin / steer the wheels.

/** 'van' is only used where the level asks for it (passage delivery vans), never seeded. */
export type BodyType = 'sedan' | 'hatch' | 'suv' | 'van';
export type VehicleModelKind = 'taxi' | 'civilian' | 'police';

export interface VehicleParts {
  /** White vertex colours: the paint material (or a tint when baked) gives the colour. */
  paint: MeshBuilder;
  detail: MeshBuilder;
  glass: MeshBuilder;
  tail: MeshBuilder;
  reverse: MeshBuilder;
  /** One wheel at the origin, axle along x. */
  wheel: MeshBuilder;
  /** Wheel centres (y = wheel radius): front-left, front-right, rear-left, rear-right. */
  wheelPositions: Array<{ x: number; y: number; z: number }>;
  barRed: MeshBuilder | null;
  barBlue: MeshBuilder | null;
}

const BODY_TYPES: BodyType[] = ['sedan', 'hatch', 'suv'];

/**
 * Open taxi layout (local metres; +x = driver side, +z = forward), shared with the rider rig.
 * Hip points are where seated riders' hips go; the grip is where a flung-out passenger hangs on.
 */
export const TAXI_COCKPIT = {
  seatTop: 0.9,
  driverHip: { x: 0.4, y: 0.88, z: 0.05 },
  /** Passenger seats: front passenger seat, then the back bench left / middle / right. */
  seats: [
    { x: -0.4, y: 0.88, z: 0.05 },
    { x: 0.45, y: 0.88, z: -0.9 },
    { x: 0, y: 0.88, z: -0.9 },
    { x: -0.45, y: 0.88, z: -0.9 },
  ],
  /** Riders on the bench can slide this far either side of the centre. */
  benchHalf: 0.72,
  /** Fraction of the half length behind the centre where the roll bar stands. */
  rollBarZ: 0.62,
  rollBarTop: 1.5,
  steering: { x: 0.4, y: 1.12, z: 0.62 },
};
const WINDSHIELD_RUN = 0.32;
const WINDSHIELD_RISE = 0.42;
/** Delivery vans stand taller than their hitbox (parts above the hitbox are allowed). */
export const VAN_HEIGHT = 2.2;
/** Cargo box of a van: from this height up to the roof, from the rear to `VAN_CAB` × half length. */
const VAN_SILL = 1.0;
const VAN_CAB = 0.15;

export function bodyTypeFor(id: string): BodyType {
  return BODY_TYPES[seedFor(id) % BODY_TYPES.length]!;
}

interface Shape {
  lower: Array<[number, number]>;
  cabin: Array<[number, number]>;
  roof: { z0: number; z1: number };
  floor: number;
}

/** Side profiles in (z, y); `a` = half length, `h` = roof height. */
function shapeFor(type: BodyType, a: number, h: number): Shape {
  switch (type) {
    case 'sedan':
      return {
        lower: [[a, 0.32], [a, 0.66], [a - 0.2, 0.8], [a * 0.44, 0.88], [-a * 0.55, 0.9], [-a + 0.15, 0.86], [-a, 0.7], [-a, 0.32]],
        cabin: [[a * 0.44, 0.88], [a * 0.08, h - 0.05], [-a * 0.38, h - 0.05], [-a * 0.55, 0.9]],
        roof: { z0: -a * 0.37, z1: a * 0.07 },
        floor: 0.32,
      };
    case 'hatch':
      return {
        lower: [[a, 0.32], [a, 0.66], [a - 0.2, 0.8], [a * 0.5, 0.86], [-a + 0.1, 0.9], [-a, 0.75], [-a, 0.32]],
        cabin: [[a * 0.5, 0.86], [a * 0.12, h - 0.05], [-a * 0.72, h - 0.05], [-a + 0.12, 0.9]],
        roof: { z0: -a * 0.72, z1: a * 0.11 },
        floor: 0.32,
      };
    case 'suv':
      return {
        lower: [[a, 0.36], [a, 0.78], [a - 0.25, 0.95], [a * 0.55, 1.0], [-a + 0.05, 1.0], [-a, 0.85], [-a, 0.36]],
        cabin: [[a * 0.55, 1.0], [a * 0.3, h - 0.05], [-a + 0.15, h - 0.05], [-a + 0.07, 1.0]],
        roof: { z0: -a + 0.16, z1: a * 0.29 },
        floor: 0.36,
      };
    case 'van':
      return {
        lower: [[a, 0.36], [a, 0.85], [a - 0.2, 1.0], [a * 0.55, VAN_SILL + 0.05], [-a, VAN_SILL + 0.05], [-a, 0.36]],
        cabin: [[a * 0.55, VAN_SILL + 0.05], [a * 0.3, h - 0.1], [a * VAN_CAB, h - 0.1], [a * VAN_CAB, VAN_SILL + 0.05]],
        roof: { z0: -a + 0.05, z1: a * 0.3 },
        floor: 0.36,
      };
  }
}

/** Panel lying flat on top of the car, readable from behind (camera) — roof labels. */
function roofLabel(b: MeshBuilder, y: number, z: number, w: number, d: number, label: string): void {
  b.pushAt(0, y, z, Math.PI);
  b.push(new Matrix4().makeRotationX(-Math.PI / 2));
  b.panel(0, 0, 0, w, d, rgb('#ffffff'), signUv(label));
  b.pop();
  b.pop();
}

/** Panel on a car side (side = +1 → local +x face). Panel x runs along the car. */
function sidePanel(b: MeshBuilder, side: 1 | -1, halfWidth: number, z: number, y: number, w: number, h: number, color: Rgb): void {
  b.pushAt(side * (halfWidth + 0.004), 0, 0, side * (Math.PI / 2));
  b.panel(-side * z, y, 0, w, h, color);
  b.pop();
}

export function buildVehicle(kind: VehicleModelKind, type: BodyType, dims: VehicleDimensions, cfg: GameConfig, tier: QualityTier): VehicleParts {
  const high = tier.detail === 'high';
  const a = dims.length / 2;
  const w = dims.width;
  const hw = w / 2;
  const h = dims.height;
  const r = cfg.visuals.wheelRadius;
  const shape = shapeFor(type, a, h);
  const white = rgb('#ffffff');

  // The taxi is a cabriolet: no roof, just a windshield, an open cockpit and a roll bar.
  const open = kind === 'taxi';
  const paint = new MeshBuilder();
  paint.extrudeX(shape.lower, hw, white);
  if (type === 'van') paint.box(0, VAN_SILL, (-a + a * VAN_CAB) / 2, w, h - VAN_SILL, a * (1 + VAN_CAB), white);
  if (!open) {
    paint.box(0, h - 0.07, (shape.roof.z0 + shape.roof.z1) / 2, w - 0.3, 0.07, shape.roof.z1 - shape.roof.z0, white);
    const pillarZ = (shape.roof.z0 + shape.roof.z1) / 2 - 0.05;
    for (const s of [1, -1]) paint.box(s * (hw - 0.17), shape.cabin[0]![1], pillarZ, 0.07, h - shape.cabin[0]![1] - 0.06, 0.14, white);
  }

  const glass = new MeshBuilder();
  if (open) {
    const [z0, y0] = shape.cabin[0]!;
    glass.extrudeX([[z0, y0], [z0 - WINDSHIELD_RUN, y0 + WINDSHIELD_RISE], [z0 - WINDSHIELD_RUN - 0.05, y0 + WINDSHIELD_RISE], [z0 - 0.05, y0]], hw - 0.14, rgb(VEHICLE.glass));
  } else {
    glass.extrudeX(shape.cabin, hw - 0.14, rgb(VEHICLE.glass));
  }

  const detail = new MeshBuilder();
  const trim = rgb(VEHICLE.trim);
  const bumper = rgb(VEHICLE.bumper);
  const floor = shape.floor;
  detail.box(0, floor - 0.04, a - 0.08, w - 0.04, 0.24, 0.18, bumper);
  detail.box(0, floor - 0.04, -a + 0.08, w - 0.04, 0.24, 0.18, bumper);
  for (const facing of [0, Math.PI]) {
    detail.pushAt(0, 0, 0, facing);
    detail.panel(0, floor + 0.07, a + 0.012, 0.5, 0.12, rgb(VEHICLE.plate));
    detail.pop();
  }
  detail.panel(0, floor + 0.25, a + 0.005, w * 0.42, 0.14, trim);
  for (const s of [1, -1]) {
    detail.panel(s * (hw - 0.3), floor + 0.3, a + 0.006, 0.36, 0.13, rgb(VEHICLE.headlight));
    detail.box(s * hw, shape.cabin[0]![1] - 0.02, shape.cabin[0]![0] - 0.1, 0.16, 0.1, 0.12, trim);
    if (high) detail.box(s * (hw - 0.01), floor - 0.04, 0, 0.04, 0.12, a * 1.1, trim);
  }

  const tail = new MeshBuilder();
  const reverse = new MeshBuilder();
  tail.pushAt(0, 0, 0, Math.PI);
  reverse.pushAt(0, 0, 0, Math.PI);
  for (const s of [1, -1]) {
    tail.panel(s * (hw - 0.28), floor + 0.36, a + 0.008, 0.36, 0.14, white);
    reverse.panel(s * (hw - 0.55), floor + 0.36, a + 0.008, 0.14, 0.1, white);
  }
  tail.pop();
  reverse.pop();

  let barRed: MeshBuilder | null = null;
  let barBlue: MeshBuilder | null = null;
  const roofMid = (shape.roof.z0 + shape.roof.z1) / 2;
  if (kind === 'taxi') {
    cockpit(detail, a, hw, shape, high);
    // TAXI sign on the roll bar.
    const barTop = TAXI_COCKPIT.rollBarTop;
    const barZ = -a * TAXI_COCKPIT.rollBarZ;
    detail.box(0, barTop, barZ, 0.8, 0.26, 0.34, rgb(VEHICLE.roofSign));
    for (const facing of [0, Math.PI]) {
      detail.pushAt(0, 0, barZ, facing);
      detail.panel(0, barTop + 0.13, 0.172, 0.72, 0.2, white, signUv('TAXI'));
      detail.pop();
    }
    roofLabel(detail, barTop + 0.262, barZ, 0.72, 0.28, 'TAXI');
    // Checker band along both sides.
    const squares = high ? Math.floor((a * 1.3) / 0.2) : 0;
    for (const s of [1, -1] as const) {
      if (squares === 0) {
        sidePanel(detail, s, hw, 0, 0.66, a * 1.3, 0.12, rgb(VEHICLE.checkerDark));
        continue;
      }
      for (let i = 0; i < squares; i++) {
        for (let row = 0; row < 2; row++) {
          const dark = (i + row) % 2 === 0;
          sidePanel(detail, s, hw, -a * 0.65 + 0.1 + i * 0.2, 0.63 + row * 0.1, 0.2, 0.1, rgb(dark ? VEHICLE.checkerDark : VEHICLE.checkerLight));
        }
      }
    }
  } else if (kind === 'police') {
    for (const s of [1, -1] as const) sidePanel(detail, s, hw, 0, 0.6, a * 0.9, 0.3, rgb(VEHICLE.policeBlue));
    roofLabel(detail, h + 0.002, shape.roof.z0 + 0.45, Math.min(1.2, w - 0.5), 0.36, 'POLICE');
    const barZ = shape.roof.z1 - 0.3;
    detail.box(0, h, barZ, w * 0.72, 0.1, 0.32, rgb(VEHICLE.barBase));
    barRed = new MeshBuilder();
    barBlue = new MeshBuilder();
    barRed.box(w * 0.18, h + 0.1, barZ, w * 0.32, 0.14, 0.28, white);
    barBlue.box(-w * 0.18, h + 0.1, barZ, w * 0.32, 0.14, 0.28, white);
  } else if (type === 'suv' && high) {
    for (const s of [1, -1]) detail.box(s * (hw - 0.32), h, roofMid, 0.06, 0.08, (shape.roof.z1 - shape.roof.z0) * 0.9, trim);
  }

  const wheel = new MeshBuilder();
  const segments = high ? 12 : 8;
  wheel.cylinderX(0, 0, 0, r, 0.24, segments, rgb(VEHICLE.tyre), rgb(VEHICLE.tyre));
  wheel.cylinderX(0, 0, 0, r * 0.58, 0.26, segments, rgb(VEHICLE.hub));
  // Spokes so the spin reads.
  for (const s of [1, -1]) {
    wheel.box(s * 0.131, -r * 0.55, 0, 0.01, r * 1.1, 0.07, trim, { top: false });
    wheel.push(new Matrix4().makeRotationX(Math.PI / 2));
    wheel.box(s * 0.131, -r * 0.55, 0, 0.01, r * 1.1, 0.07, trim, { top: false });
    wheel.pop();
  }

  const wheelbase = kind === 'taxi' ? cfg.taxi.wheelbase : dims.length * 0.61;
  const wx = hw - 0.11;
  const wheelPositions = [
    { x: wx, y: r, z: wheelbase / 2 },
    { x: -wx, y: r, z: wheelbase / 2 },
    { x: wx, y: r, z: -wheelbase / 2 },
    { x: -wx, y: r, z: -wheelbase / 2 },
  ];

  return { paint, detail, glass, tail, reverse, wheel, wheelPositions, barRed, barBlue };
}

/** Open cockpit of the cabriolet taxi: dark tub, door rails, seats, steering wheel, roll bar. */
function cockpit(b: MeshBuilder, a: number, hw: number, shape: Shape, high: boolean): void {
  const c = TAXI_COCKPIT;
  const front = shape.cabin[0]![0] - 0.08;
  const back = -a * c.rollBarZ - 0.12;
  const inner = hw - 0.12;
  const tubY = 0.89;
  b.box(0, tubY, (front + back) / 2, inner * 2, 0.02, front - back, rgb(VEHICLE.interior));
  for (const s of [1, -1]) b.box(s * (hw - 0.06), tubY, (front + back) / 2, 0.12, 0.07, front - back, rgb(VEHICLE.trim));
  b.box(0, tubY, back - 0.06, inner * 2, 0.07, 0.12, rgb(VEHICLE.trim));

  const seat = rgb(VEHICLE.seat);
  const seatDark = rgb(VEHICLE.seatDark);
  // Front buckets (driver + empty passenger seat) and the rear bench.
  for (const x of [c.driverHip.x, -c.driverHip.x]) {
    b.box(x, tubY, c.driverHip.z - 0.05, 0.5, 0.1, 0.5, seat);
    b.box(x, tubY, c.driverHip.z - 0.3, 0.5, 0.55, 0.1, seatDark);
    if (high) b.box(x, tubY + 0.55, c.driverHip.z - 0.3, 0.26, 0.14, 0.09, seatDark);
  }
  const benchZ = c.seats[1]!.z;
  b.box(0, tubY, benchZ - 0.02, inner * 2 - 0.1, 0.1, 0.5, seat);
  b.box(0, tubY, benchZ - 0.28, inner * 2 - 0.1, 0.5, 0.1, seatDark);

  // Steering wheel on a short column.
  const sw = c.steering;
  b.push(new Matrix4().makeRotationX(-1.1).setPosition(sw.x, sw.y, sw.z));
  b.cylinder(0, -0.015, 0, 0.19, 0.19, 0.03, high ? 12 : 8, rgb(VEHICLE.steering));
  b.pop();
  b.box(sw.x, tubY, sw.z + 0.1, 0.06, sw.y - tubY - 0.05, 0.06, rgb(VEHICLE.steering));

  // Roll bar: two posts and a cross bar the TAXI sign sits on.
  const barZ = -a * c.rollBarZ;
  const bar = rgb(VEHICLE.rollBar);
  for (const s of [1, -1]) b.box(s * (hw - 0.16), tubY, barZ, 0.08, c.rollBarTop - tubY, 0.08, bar);
  b.box(0, c.rollBarTop - 0.08, barZ, hw * 2 - 0.24, 0.08, 0.08, bar);
}
