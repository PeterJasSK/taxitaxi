import { gameConfig } from '../config/gameConfig';
import {
  CORNER_PIVOT,
  CORNER_RADIUS,
  GRID,
  LAMP_OFFSET,
  LANE_OFFSET,
  PARKING_OFFSET,
  PERIMETER_INNER,
  ROAD_HALF_WIDTH,
  SIGNAL_POLE_OFFSET,
  cityLevel,
  streets,
} from './cityLevel';
import type {
  Building,
  BuildingDecor,
  BuildingSide,
  BuildingStyle,
  CityDecor,
  FlatStrip,
  LevelDefinition,
  Passage,
  PlanterKind,
  Polygon2,
  TunnelDecor,
  Vec2,
} from './types';

// Render-only decor derived from the level layout: sidewalk polygons, road paint, building
// styles and street-facing sides, signal-head facing, lamp arms, planter contents.
// Deterministic (seeded) so the city looks the same on every load. Never read by the sim.

const ARC_STEP = (5 * Math.PI) / 180;
const OUTER_GROUND = 400;
const CROSSWALK_CENTER = 7;
const CROSSWALK_DEPTH = 1.6;
const CROSSWALK_STRIPE = 0.5;
const LINE_WIDTH = 0.12;
const PARKING_BAY = 6;
/** How far out from a facade we probe for a road when deciding whether it faces a street. */
const STREET_PROBE = 9;
/** |coordinate| of the inner road edge of the ring road (block corners toward the curves). */
const RING_EDGE_INNER = GRID[3] - ROAD_HALF_WIDTH;

/** Small deterministic PRNG (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash mixed with the global visual seed. */
export function seedFor(id: string): number {
  let h = 0x811c9dc5 ^ gameConfig.visuals.seed;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function signedArea(points: Vec2[]): number {
  let a = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    a += p.x * q.z - q.x * p.z;
  });
  return a / 2;
}

/** Outer contours counter-clockwise, holes clockwise (x/z treated as x/y): land is always on the left. */
function orient(points: Vec2[], ccw: boolean): Vec2[] {
  return signedArea(points) > 0 === ccw ? points : [...points].reverse();
}

function arcPoints(cx: number, cz: number, r: number, from: number, to: number): Vec2[] {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / ARC_STEP));
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
  }
  return pts;
}

// --- Sidewalks ----------------------------------------------------------------

function buildSidewalks(): Polygon2[] {
  const polys: Polygon2[] = [];
  const inner = CORNER_RADIUS - ROAD_HALF_WIDTH;
  for (let bx = 0; bx < 3; bx++) {
    for (let bz = 0; bz < 3; bz++) {
      const x0 = GRID[bx]! + ROAD_HALF_WIDTH;
      const x1 = GRID[bx + 1]! - ROAD_HALF_WIDTH;
      const z0 = GRID[bz]! + ROAD_HALF_WIDTH;
      const z1 = GRID[bz + 1]! - ROAD_HALF_WIDTH;
      const corners: Vec2[] = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
      const ringCorner = bx !== 1 && bz !== 1;
      if (!ringCorner) {
        polys.push({ outer: corners, holes: [] });
        continue;
      }
      // The block corner toward the curved ring road follows the inner kerb of the arc.
      const sx = bx === 0 ? -1 : 1;
      const sz = bz === 0 ? -1 : 1;
      const mid = Math.atan2(sz, sx);
      const arc = arcPoints(sx * CORNER_PIVOT, sz * CORNER_PIVOT, inner, mid - Math.PI / 4, mid + Math.PI / 4);
      const outer: Vec2[] = [];
      for (const c of corners) {
        if (c.x !== sx * RING_EDGE_INNER || c.z !== sz * RING_EDGE_INNER) {
          outer.push(c);
          continue;
        }
        const prev = outer[outer.length - 1] ?? corners[corners.length - 1]!;
        const a0 = arc[0]!;
        const a1 = arc[arc.length - 1]!;
        const forward = Math.hypot(a0.x - prev.x, a0.z - prev.z) <= Math.hypot(a1.x - prev.x, a1.z - prev.z);
        outer.push(...(forward ? arc : [...arc].reverse()));
      }
      polys.push({ outer: orient(outer, true), holes: [] });
    }
  }

  // Everything outside the ring road: big square with the rounded ring as a hole.
  const outerRadius = CORNER_RADIUS + ROAD_HALF_WIDTH;
  const hole: Vec2[] = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz], i) => {
    const start = (i * Math.PI) / 2;
    hole.push(...arcPoints(sx! * CORNER_PIVOT, sz! * CORNER_PIVOT, outerRadius, start, start + Math.PI / 2));
  });
  const g = OUTER_GROUND;
  polys.push({
    outer: orient([{ x: -g, z: -g }, { x: g, z: -g }, { x: g, z: g }, { x: -g, z: g }], true),
    holes: [orient(hole, false)],
  });
  return polys;
}

// --- Road paint ---------------------------------------------------------------

function buildCrosswalks(level: LevelDefinition): FlatStrip[] {
  const strips: FlatStrip[] = [];
  const stripes = Math.floor((ROAD_HALF_WIDTH * 2) / (CROSSWALK_STRIPE * 2));
  for (const n of level.nodes.filter((nd) => nd.signalled)) {
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const heading = Math.atan2(ux, uz);
      for (let k = 0; k < stripes; k++) {
        const across = -ROAD_HALF_WIDTH + CROSSWALK_STRIPE * (2 * k + 1);
        strips.push({
          x: n.x + ux * CROSSWALK_CENTER + uz * across,
          z: n.z + uz * CROSSWALK_CENTER - ux * across,
          width: CROSSWALK_STRIPE,
          depth: CROSSWALK_DEPTH,
          heading,
        });
      }
    }
  }
  return strips;
}

function stripAlong(vertical: boolean, c: number, offset: number, along: number, alongLength: number, acrossLength: number): FlatStrip {
  return vertical
    ? { x: c + offset, z: along, width: acrossLength, depth: alongLength, heading: 0 }
    : { x: along, z: c + offset, width: alongLength, depth: acrossLength, heading: 0 };
}

function buildStreetLines(): { edgeLines: FlatStrip[]; parkingTicks: FlatStrip[] } {
  const edgeLines: FlatStrip[] = [];
  const parkingTicks: FlatStrip[] = [];
  const edge = LANE_OFFSET * 2;
  const stripWidth = (PARKING_OFFSET - edge) * 2;
  for (const s of streets) {
    for (const [s0, s1] of s.stretches) {
      for (const side of [-1, 1]) {
        edgeLines.push(stripAlong(s.vertical, s.c, side * edge, (s0 + s1) / 2, s1 - s0, LINE_WIDTH));
        for (let along = s0; along <= s1 + 1e-6; along += PARKING_BAY) {
          parkingTicks.push(stripAlong(s.vertical, s.c, side * PARKING_OFFSET, along, LINE_WIDTH, stripWidth));
        }
      }
    }
  }
  return { edgeLines, parkingTicks };
}

// --- Buildings ------------------------------------------------------------------

function onRoad(p: Vec2, level: LevelDefinition): boolean {
  for (const r of level.surface.straights) {
    if (Math.abs(p.x - r.x) <= r.width / 2 && Math.abs(p.z - r.z) <= r.depth / 2) return true;
  }
  for (const a of level.surface.arcs) {
    const dx = p.x - a.centerX;
    const dz = p.z - a.centerZ;
    const r = Math.hypot(dx, dz);
    if (r < a.innerRadius || r > a.outerRadius) continue;
    if (Math.sign(dx) === Math.sign(a.centerX) && Math.sign(dz) === Math.sign(a.centerZ)) return true;
  }
  return false;
}

function insideBuilding(p: Vec2, b: Building): boolean {
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= b.width / 2 && Math.abs(lz) <= b.depth / 2;
}

/** World position of a point given in the building's local frame. */
function toWorld(b: Building, lx: number, lz: number): Vec2 {
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
}

function streetSides(b: Building, level: LevelDefinition): BuildingSide[] {
  const probes: [BuildingSide, number, number][] = [
    ['+x', b.width / 2 + STREET_PROBE, 0],
    ['-x', -b.width / 2 - STREET_PROBE, 0],
    ['+z', 0, b.depth / 2 + STREET_PROBE],
    ['-z', 0, -b.depth / 2 - STREET_PROBE],
  ];
  return probes
    .filter(([, lx, lz]) => {
      const p = toWorld(b, lx, lz);
      return onRoad(p, level) && !level.buildings.some((o) => o !== b && insideBuilding(p, o));
    })
    .map(([side]) => side);
}

function pickStyle(height: number, rnd: () => number): BuildingStyle {
  const r = rnd();
  if (height >= 24) return r < 0.6 ? 'office' : 'hotel';
  if (height <= 12) return r < 0.7 ? 'shopRow' : 'brickCorner';
  if (r < 0.35) return 'apartment';
  if (r < 0.6) return 'brickCorner';
  if (r < 0.85) return 'shopRow';
  return 'hotel';
}

/**
 * Inner-city buildings that touch with no alley (the split L-corner pairs) share one style and
 * seed so they read as one corner building. Perimeter buildings are excluded: they form a
 * continuous wall and should keep varying.
 */
function cornerPartners(level: LevelDefinition): Map<Building, Building> {
  const inner = level.buildings.filter((b) => b.heading === 0 && Math.abs(b.x) < PERIMETER_INNER && Math.abs(b.z) < PERIMETER_INNER);
  const root = new Map<Building, Building>();
  const touches = (a: Building, b: Building): boolean => {
    const gapX = Math.abs(a.x - b.x) - (a.width + b.width) / 2;
    const gapZ = Math.abs(a.z - b.z) - (a.depth + b.depth) / 2;
    return (Math.abs(gapX) < 1e-6 && gapZ < 0) || (Math.abs(gapZ) < 1e-6 && gapX < 0);
  };
  inner.forEach((a, i) => {
    for (const b of inner.slice(i + 1)) {
      if (touches(a, b) && !root.has(b)) root.set(b, root.get(a) ?? a);
    }
  });
  return root;
}

/** Unit vector across a passage (perpendicular to travel). */
const acrossOf = (p: Passage): Vec2 => (p.axis === 'z' ? { x: 1, z: 0 } : { x: 0, z: 1 });
const alongOf = (p: Passage): Vec2 => (p.axis === 'z' ? { x: 0, z: 1 } : { x: 1, z: 0 });

/** The buildings either side of a passage near its middle (the cross alley may run through the centre). */
function passageNeighbours(p: Passage, level: LevelDefinition): [Building, Building] | null {
  const a = acrossOf(p);
  const f = alongOf(p);
  const reach = p.width / 2 + 1;
  for (const offset of [0, 3, -3, 5, -5]) {
    const probe = (side: number): Building | undefined => {
      const q = { x: p.x + f.x * offset + a.x * side * reach, z: p.z + f.z * offset + a.z * side * reach };
      return level.buildings.find((b) => insideBuilding(q, b));
    };
    const left = probe(-1);
    const right = probe(1);
    if (left && right) return [left, right];
  }
  return null;
}

/** The two buildings beside a covered passage share one style + seed with its bridge. */
function tunnelPartners(level: LevelDefinition, partners: Map<Building, Building>): void {
  for (const p of level.passages.filter((ps) => ps.covered)) {
    const pair = passageNeighbours(p, level);
    if (!pair) continue;
    const lead = partners.get(pair[0]) ?? pair[0];
    partners.set(pair[1], lead);
  }
}

function buildBuildingDecor(level: LevelDefinition): Record<string, BuildingDecor> {
  const v = gameConfig.visuals;
  const out: Record<string, BuildingDecor> = {};
  const partners = cornerPartners(level);
  tunnelPartners(level, partners);
  for (const b of level.buildings) {
    const lead = partners.get(b) ?? b;
    const seed = seedFor(lead.id);
    out[b.id] = {
      style: pickStyle(lead.height, seededRandom(seed)),
      streetSides: streetSides(b, level),
      storeys: Math.max(1, Math.floor((b.height - v.groundFloorHeight) / v.storeyHeight)),
      seed,
    };
  }
  return out;
}

// --- Street furniture -------------------------------------------------------------

function buildTrafficHeads(level: LevelDefinition): CityDecor['trafficHeads'] {
  const heads: CityDecor['trafficHeads'] = [];
  for (const light of level.trafficLights) {
    for (const h of light.heads) {
      const sx = Math.sign(h.x - light.x);
      const sz = Math.sign(h.z - light.z);
      // Each head is the near-right signal of one approach: it faces away from the junction
      // along its axis, and its arm reaches back across the road to that approach's lane.
      const facing = h.axis === 'ns' ? Math.atan2(0, sz) : Math.atan2(sx, 0);
      const armHeading = h.axis === 'ns' ? Math.atan2(-sx, 0) : Math.atan2(0, -sz);
      heads.push({ lightId: light.id, axis: h.axis, x: h.x, z: h.z, facing, armHeading, armLength: SIGNAL_POLE_OFFSET - LANE_OFFSET });
    }
  }
  return heads;
}

function buildLamps(level: LevelDefinition): CityDecor['lamps'] {
  const lamps: CityDecor['lamps'] = [];
  for (const o of level.obstacles.filter((ob) => ob.kind === 'lamp')) {
    const s = streets.find((st) => Math.abs(Math.abs((st.vertical ? o.x : o.z) - st.c) - LAMP_OFFSET) < 0.01);
    if (!s) continue;
    const toward = Math.sign(s.c - (s.vertical ? o.x : o.z));
    lamps.push({ id: o.id, x: o.x, z: o.z, heading: s.vertical ? Math.atan2(toward, 0) : Math.atan2(0, toward) });
  }
  return lamps;
}

function buildPlanters(level: LevelDefinition): Record<string, PlanterKind> {
  const out: Record<string, PlanterKind> = {};
  for (const o of level.obstacles.filter((ob) => ob.kind === 'planter')) {
    const ring = Math.round(Math.max(Math.abs(o.x), Math.abs(o.z)) / 5);
    const even = Math.round((o.x + o.z) / 5) % 2 === 0;
    let kind: PlanterKind = 'flowers';
    if (ring === 0) kind = 'fountain';
    else if (ring === 3) kind = even ? 'tree' : 'shrubs';
    else if (ring === 2) kind = even ? 'flowers' : 'shrubs';
    out[o.id] = kind;
  }
  return out;
}

// --- Passages ---------------------------------------------------------------------

/** Bridge volume over the middle of each covered passage, styled like the buildings either side. */
function buildTunnels(level: LevelDefinition, buildingDecor: Record<string, BuildingDecor>): TunnelDecor[] {
  const v = gameConfig.visuals;
  const tunnels: TunnelDecor[] = [];
  for (const p of level.passages.filter((ps) => ps.covered)) {
    const pair = passageNeighbours(p, level);
    if (!pair) continue;
    // Top at the lower neighbour, but always tall enough for at least one storey above the opening.
    const top = Math.max(v.tunnelClearance + v.storeyHeight + 0.6, Math.min(pair[0].height, pair[1].height));
    const lead = buildingDecor[pair[0].id]!;
    const def: Building = {
      id: `T-${p.id}`,
      x: p.x,
      z: p.z,
      width: p.axis === 'z' ? p.width : v.tunnelLength,
      depth: p.axis === 'z' ? v.tunnelLength : p.width,
      height: top,
      heading: 0,
      color: pair[0].color,
    };
    tunnels.push({
      passageId: p.id,
      def,
      yMin: v.tunnelClearance,
      decor: {
        style: lead.style,
        streetSides: p.axis === 'z' ? ['+z', '-z'] : ['+x', '-x'],
        storeys: Math.max(1, Math.floor((top - v.tunnelClearance - 0.4) / v.storeyHeight)),
        seed: lead.seed,
      },
    });
  }
  return tunnels;
}

function buildPassageFloors(level: LevelDefinition): FlatStrip[] {
  return level.passages.map((p) => ({
    x: p.x,
    z: p.z,
    width: p.axis === 'z' ? p.width : p.length,
    depth: p.axis === 'z' ? p.length : p.width,
    heading: 0,
  }));
}

const buildingDecor = buildBuildingDecor(cityLevel);

export const cityDecor: CityDecor = {
  sidewalks: buildSidewalks(),
  crosswalks: buildCrosswalks(cityLevel),
  ...buildStreetLines(),
  buildings: buildingDecor,
  trafficHeads: buildTrafficHeads(cityLevel),
  lamps: buildLamps(cityLevel),
  planters: buildPlanters(cityLevel),
  tunnels: buildTunnels(cityLevel, buildingDecor),
  passageFloors: buildPassageFloors(cityLevel),
};
