import { gameConfig } from '../config/gameConfig';
import { buildRoute, type RouteBuildParams } from './routeBuilder';
import type {
  AiCarPlacement,
  AiKind,
  Building,
  CoffeeSpot,
  LevelDefinition,
  ParkedCar,
  Passage,
  Pose,
  RoadNode,
  RoadSegment,
  RoadSurface,
  Spot,
  StaticObstacle,
  TrafficLight,
} from './types';

// ---------------------------------------------------------------------------
// Layout: ring road (centreline ±90 m, curved corners) + internal streets at ±30 m
// forming a 3x3 block grid; centre block is the planter plaza. Right-hand traffic.
// Roads are 12 m kerb-to-kerb (2.5 parking + 3.5 lane + 3.5 lane + 2.5 parking),
// sidewalks 3 m. Perimeter buildings outside the ring close the city.
// ---------------------------------------------------------------------------

export const GRID = [-90, -30, 30, 90] as const;
export const ROAD_HALF_WIDTH = 6;
export const SIDEWALK = 3;
export const LANE_OFFSET = 1.75;
export const PARKING_OFFSET = 4.75;
const PASSENGER_OFFSET = 7.6;
export const LAMP_OFFSET = 6.4; // at the kerb end of the sidewalk, clear of awnings and facades
export const RING = 90;
export const CORNER_RADIUS = 20;
export const CORNER_PIVOT = RING - CORNER_RADIUS; // 70
export const BUILD_EDGE = ROAD_HALF_WIDTH + SIDEWALK; // building faces 9 m from a street centreline
export const PERIMETER_INNER = RING + BUILD_EDGE; // 99
const PERIMETER_DEPTH = 16;
export const SIGNAL_POLE_OFFSET = 7.2;
export const STOP_LINE_DISTANCE = 8;

const ROUTE_PARAMS: RouteBuildParams = {
  laneOffset: LANE_OFFSET,
  junctionRightRadius: 6,
  junctionLeftRadius: 9.5,
  stopLineDistance: STOP_LINE_DISTANCE,
  arcStep: (5 * Math.PI) / 180,
};

const BUILDING_COLORS = ['#b9b4ab', '#a7adb5', '#c9bfae', '#9fa6a0', '#c2b3b3', '#b0b8c4', '#d0c8b8', '#a39e96'];
const BUILDING_HEIGHTS = [12, 22, 9, 28, 16, 10, 25, 14, 19, 8, 30, 13, 18, 11, 24, 15];
const CAR_COLORS = ['#c0392b', '#2e5fa8', '#e8e8e8', '#2f8f4e', '#9aa3ab', '#d9822b', '#6c3fa0', '#2b2b2b', '#7a1f2b', '#3e8da8'];

// --- Nodes & roads ----------------------------------------------------------

const nodeId = (i: number, j: number): string => `n${i}${j}`;
const isInner = (i: number): boolean => i === 1 || i === 2;
const isOuter = (i: number): boolean => i === 0 || i === 3;

const nodes: RoadNode[] = [];
for (let i = 0; i < 4; i++) {
  for (let j = 0; j < 4; j++) {
    const node: RoadNode = { id: nodeId(i, j), x: GRID[i]!, z: GRID[j]!, signalled: isInner(i) && isInner(j) };
    if (isOuter(i) && isOuter(j)) node.cornerRadius = CORNER_RADIUS;
    nodes.push(node);
  }
}
const nodeById = new Map(nodes.map((n) => [n.id, n]));

const roads: RoadSegment[] = [];
for (let a = 0; a < 4; a++) {
  for (let b = 0; b < 3; b++) {
    roads.push({ id: `v${a}${b}`, fromNode: nodeId(a, b), toNode: nodeId(a, b + 1) });
    roads.push({ id: `h${b}${a}`, fromNode: nodeId(b, a), toNode: nodeId(b + 1, a) });
  }
}
for (const seg of roads) {
  const corner = [seg.fromNode, seg.toNode].map((id) => nodeById.get(id)!).find((n) => n.cornerRadius !== undefined);
  if (corner) {
    seg.curve = {
      centerX: Math.sign(corner.x) * CORNER_PIVOT,
      centerZ: Math.sign(corner.z) * CORNER_PIVOT,
      radius: CORNER_RADIUS,
    };
  }
}

// --- Road surface (render data) --------------------------------------------

function buildSurface(): RoadSurface {
  const straights: RoadSurface['straights'] = [];
  const markings: RoadSurface['markings'] = [];
  const trim = (v: number): number => Math.max(-CORNER_PIVOT, Math.min(CORNER_PIVOT, v));

  for (const seg of roads) {
    const a = nodeById.get(seg.fromNode)!;
    const b = nodeById.get(seg.toNode)!;
    const vertical = a.x === b.x;
    const ringSegment = vertical ? Math.abs(a.x) === RING : Math.abs(a.z) === RING;
    let s0 = vertical ? a.z : a.x;
    let s1 = vertical ? b.z : b.x;
    if (ringSegment) {
      s0 = trim(s0);
      s1 = trim(s1);
    }
    const c = vertical ? a.x : a.z;
    const mid = (s0 + s1) / 2;
    const len = s1 - s0;
    straights.push(vertical
      ? { x: c, z: mid, width: ROAD_HALF_WIDTH * 2, depth: len }
      : { x: mid, z: c, width: len, depth: ROAD_HALF_WIDTH * 2 });

    // Dashed centre line, kept clear of junctions.
    const startClear = Math.abs(s0) === CORNER_PIVOT ? s0 + 1 : s0 + 9;
    const endClear = Math.abs(s1) === CORNER_PIVOT ? s1 - 1 : s1 - 9;
    for (let s = startClear + 1.5; s <= endClear - 1.5; s += 6) {
      markings.push(vertical
        ? { x: c, z: s, width: 0.15, depth: 3, heading: 0 }
        : { x: s, z: c, width: 0.15, depth: 3, heading: Math.PI / 2 });
    }
  }

  // Stop bars across the incoming right lane at each signalled crossing approach.
  for (const n of nodes.filter((nd) => nd.signalled)) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const right = { x: -dz, z: dx };
      markings.push({
        x: n.x + right.x * LANE_OFFSET - dx * STOP_LINE_DISTANCE,
        z: n.z + right.z * LANE_OFFSET - dz * STOP_LINE_DISTANCE,
        width: 3.5,
        depth: 0.4,
        heading: Math.atan2(dx, dz),
      });
    }
  }

  const arcs: RoadSurface['arcs'] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      arcs.push({
        centerX: sx * CORNER_PIVOT,
        centerZ: sz * CORNER_PIVOT,
        innerRadius: CORNER_RADIUS - ROAD_HALF_WIDTH,
        outerRadius: CORNER_RADIUS + ROAD_HALF_WIDTH,
        startAngle: Math.atan2(sz, sx) - Math.PI / 4,
      });
    }
  }

  const plazaSize = (GRID[2] - GRID[1]) - 2 * BUILD_EDGE;
  return { straights, arcs, markings, plaza: { x: 0, z: 0, width: plazaSize, depth: plazaSize } };
}

// --- Buildings ----------------------------------------------------------------

const buildings: Building[] = [];
let buildingCounter = 0;

function addBuilding(x0: number, x1: number, z0: number, z1: number, heading = 0): void {
  const k = buildingCounter++;
  buildings.push({
    id: `B${String(k).padStart(3, '0')}`,
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    width: Math.abs(x1 - x0),
    depth: Math.abs(z1 - z0),
    height: BUILDING_HEIGHTS[k % BUILDING_HEIGHTS.length]!,
    heading,
    color: BUILDING_COLORS[(k * 3) % BUILDING_COLORS.length]!,
  });
}

// Shortcut passages: in every block one alley is widened so the taxi fits through, linking the
// ring road to the inner road mid-block. Half get a building bridge over them (tunnel), the open
// ones hide a delivery van. Corner-block axes are picked so no mouth opens onto a spot.
export const PASSAGE_WIDTH = 5.5;
/** Lamps / parked cars closer than this to a passage centreline (along the street) are left out. */
export const PASSAGE_MOUTH_CLEAR = 5;
const ALLEY = 2;
const PASSAGE_BLOCKS: Record<string, { id: string; axis: 'x' | 'z'; covered: boolean }> = {
  '1,0': { id: 'PA1', axis: 'z', covered: false },
  '1,2': { id: 'PA2', axis: 'z', covered: true },
  '0,1': { id: 'PA3', axis: 'x', covered: false },
  '2,1': { id: 'PA4', axis: 'x', covered: true },
  '0,0': { id: 'PA5', axis: 'z', covered: true },
  '2,0': { id: 'PA6', axis: 'x', covered: false },
  '0,2': { id: 'PA7', axis: 'x', covered: false },
  '2,2': { id: 'PA8', axis: 'z', covered: true },
};
const passages: Passage[] = [];

// Blocks between grid lines; each gets four buildings split by 2 m alleys (one widened to a passage).
for (let bx = 0; bx < 3; bx++) {
  for (let bz = 0; bz < 3; bz++) {
    if (bx === 1 && bz === 1) continue; // plaza
    const ax0 = GRID[bx]! + BUILD_EDGE;
    const ax1 = GRID[bx + 1]! - BUILD_EDGE;
    const az0 = GRID[bz]! + BUILD_EDGE;
    const az1 = GRID[bz + 1]! - BUILD_EDGE;
    const splitX = ax0 + 18 + ((bx * 3 + bz) % 3) * 2;
    const splitZ = az0 + 18 + ((bx + bz * 2) % 3) * 2;
    const cornerBlock = bx !== 1 && bz !== 1;
    const sx = bx === 0 ? -1 : 1;
    const sz = bz === 0 ? -1 : 1;

    // Alley edges; a passage widens one alley symmetrically about its centre.
    const pass = PASSAGE_BLOCKS[`${bx},${bz}`];
    const cx = splitX + ALLEY / 2;
    const cz = splitZ + ALLEY / 2;
    const halfX = pass?.axis === 'z' ? PASSAGE_WIDTH / 2 : ALLEY / 2;
    const halfZ = pass?.axis === 'x' ? PASSAGE_WIDTH / 2 : ALLEY / 2;
    if (pass) {
      passages.push(pass.axis === 'z'
        ? { id: pass.id, x: cx, z: (az0 + az1) / 2, axis: 'z', width: PASSAGE_WIDTH, length: az1 - az0, covered: pass.covered }
        : { id: pass.id, x: (ax0 + ax1) / 2, z: cz, axis: 'x', width: PASSAGE_WIDTH, length: ax1 - ax0, covered: pass.covered });
    }

    const quads: [number, number, number, number][] = [
      [ax0, cx - halfX, az0, cz - halfZ],
      [cx + halfX, ax1, az0, cz - halfZ],
      [ax0, cx - halfX, cz + halfZ, az1],
      [cx + halfX, ax1, cz + halfZ, az1],
    ];
    for (const [x0, x1, z0, z1] of quads) {
      const towardCornerX = sx > 0 ? x1 === ax1 : x0 === ax0;
      const towardCornerZ = sz > 0 ? z1 === az1 : z0 === az0;
      if (cornerBlock && towardCornerX && towardCornerZ) {
        // Outer-corner building would sit on the curved ring road: replace by an L of two boxes.
        const px = sx * CORNER_PIVOT;
        const pz = sz * CORNER_PIVOT;
        if (sx > 0) {
          addBuilding(x0, px, z0, z1);
          addBuilding(px, x1, sz > 0 ? z0 : pz, sz > 0 ? pz : z1);
        } else {
          addBuilding(px, x1, z0, z1);
          addBuilding(x0, px, sz > 0 ? z0 : pz, sz > 0 ? pz : z1);
        }
      } else {
        addBuilding(x0, x1, z0, z1);
      }
    }
  }
}

// Perimeter wall of buildings: east/west sides span the full depth, north/south fill between.
export const PERIMETER_OUTER = PERIMETER_INNER + PERIMETER_DEPTH;
for (const s of [-1, 1]) {
  for (let i = 0; i < 10; i++) {
    const a = -PERIMETER_OUTER + i * (2 * PERIMETER_OUTER / 10);
    const b = a + 2 * PERIMETER_OUTER / 10;
    addBuilding(s * PERIMETER_INNER, s * PERIMETER_OUTER, a, b);
  }
  for (let i = 0; i < 8; i++) {
    const a = -PERIMETER_INNER + i * (2 * PERIMETER_INNER / 8);
    const b = a + 2 * PERIMETER_INNER / 8;
    addBuilding(a, b, s * PERIMETER_INNER, s * PERIMETER_OUTER);
  }
}
// Diagonal buildings filling the open ground outside each curved ring corner.
for (const sx of [-1, 1]) {
  for (const sz of [-1, 1]) {
    const k = buildingCounter++;
    buildings.push({
      id: `B${String(k).padStart(3, '0')}`,
      x: sx * 97,
      z: sz * 97,
      width: 16,
      depth: 8,
      height: 18,
      heading: Math.atan2(sx, sz), // depth axis points radially out of the corner
      color: BUILDING_COLORS[(k * 3) % BUILDING_COLORS.length]!,
    });
  }
}

// --- Streets, stretches and kerbside placement --------------------------------

export interface Street {
  id: string;
  vertical: boolean;
  c: number;
  stretches: [number, number][];
}

const RING_STRETCHES: [number, number][] = [[-70, -42], [-18, 18], [42, 70]];
const INNER_STRETCHES: [number, number][] = [[-78, -42], [-18, 18], [42, 78]];

export const streets: Street[] = [
  { id: 'v-90', vertical: true, c: -90, stretches: RING_STRETCHES },
  { id: 'v90', vertical: true, c: 90, stretches: RING_STRETCHES },
  { id: 'h-90', vertical: false, c: -90, stretches: RING_STRETCHES },
  { id: 'h90', vertical: false, c: 90, stretches: RING_STRETCHES },
  { id: 'v-30', vertical: true, c: -30, stretches: INNER_STRETCHES },
  { id: 'v30', vertical: true, c: 30, stretches: INNER_STRETCHES },
  { id: 'h-30', vertical: false, c: -30, stretches: INNER_STRETCHES },
  { id: 'h30', vertical: false, c: 30, stretches: INNER_STRETCHES },
];
const streetById = new Map(streets.map((s) => [s.id, s]));

/** Point beside a street. side ±1 = positive/negative coordinate side; heading follows the lane on that side. */
function onStreet(streetId: string, along: number, side: 1 | -1, offset: number): Pose {
  const s = streetById.get(streetId)!;
  if (s.vertical) return { x: s.c + side * offset, z: along, heading: side < 0 ? 0 : Math.PI };
  return { x: along, z: s.c + side * offset, heading: side > 0 ? Math.PI / 2 : -Math.PI / 2 };
}

// --- Spots ---------------------------------------------------------------------

const SPOT_LIST: [string, number, 1 | -1][] = [
  ['v-90', -56, 1], ['v-90', 50, 1], ['v90', -50, -1], ['v90', 56, -1],
  ['h-90', -50, 1], ['h-90', 56, 1], ['h90', -56, -1], ['h90', 50, -1],
  ['v-30', -60, -1], ['v-30', 0, 1], ['v30', 60, 1], ['v30', 0, -1],
  ['h-30', 0, 1], ['h-30', 60, -1], ['h30', -60, 1], ['h30', 0, -1],
];

const spots: Spot[] = SPOT_LIST.map(([streetId, along, side], i) => {
  const p = onStreet(streetId, along, side, PARKING_OFFSET);
  const w = onStreet(streetId, along, side, PASSENGER_OFFSET);
  return { id: `S${String(i + 1).padStart(2, '0')}`, x: p.x, z: p.z, heading: p.heading, passengerX: w.x, passengerZ: w.z };
});

// Spawn in the northbound lane of x = 30, which no AI route uses, so the start is always clear.
const spawn: Pose = onStreet('v30', -62, -1, LANE_OFFSET);

const reservedAlongStrip = (streetId: string, side: number, along: number, gap: number): boolean =>
  SPOT_LIST.some(([s, a, sd]) => s === streetId && sd === side && Math.abs(a - along) < gap);

/** Where each passage meets a street: the street id, the block's side of it, and the position along it. */
const PASSAGE_MOUTHS: [string, 1 | -1, number][] = passages.flatMap((p): [string, 1 | -1, number][] => {
  const along = p.axis === 'z' ? p.x : p.z;
  const centre = p.axis === 'z' ? p.z : p.x;
  const prefix = p.axis === 'z' ? 'h' : 'v';
  return [
    [`${prefix}${centre - p.length / 2 - BUILD_EDGE}`, 1, along],
    [`${prefix}${centre + p.length / 2 + BUILD_EDGE}`, -1, along],
  ];
});

const nearPassageMouth = (streetId: string, side: number, along: number, extra: number): boolean =>
  PASSAGE_MOUTHS.some(([s, sd, a]) => s === streetId && sd === side && Math.abs(a - along) < PASSAGE_MOUTH_CLEAR + extra);

// --- Parked cars -----------------------------------------------------------------

/** Roughly every other inner parking bay is taken (the bay next to each junction stays free). */
const PARKED_PATTERN = [1, 3, 5, 7, 9];
const PARKED_PATTERN_PERIOD = 11;
const PARKING_BAY = 6;
const parkedCars: ParkedCar[] = [];
{
  const add = (x: number, z: number, heading: number, body?: 'van'): void => {
    parkedCars.push({
      id: `P${String(parkedCars.length + 1).padStart(2, '0')}`,
      x,
      z,
      heading,
      color: CAR_COLORS[(parkedCars.length * 7) % CAR_COLORS.length]!,
      ...(body ? { body } : {}),
    });
  };
  let k = 0;
  for (const street of streets) {
    for (const [s0, s1] of street.stretches) {
      const bays = Math.floor((s1 - s0) / PARKING_BAY);
      for (const side of [-1, 1] as const) {
        for (let bay = 1; bay < bays - 1; bay++) {
          const along = s0 + PARKING_BAY * (bay + 0.5);
          const pick = PARKED_PATTERN.includes(k++ % PARKED_PATTERN_PERIOD);
          if (!pick || reservedAlongStrip(street.id, side, along, 6.5) || nearPassageMouth(street.id, side, along, 2.2)) continue;
          const p = onStreet(street.id, along, side, PARKING_OFFSET);
          add(p.x, p.z, p.heading);
        }
      }
    }
  }

  // A delivery van against one wall of each open passage: squeeze past or lose time.
  const vanHalfWidth = gameConfig.vehicles.parked.width / 2;
  for (const p of passages.filter((ps) => !ps.covered)) {
    const wallOffset = -p.width / 2 + vanHalfWidth + 0.1;
    const along = p.length / 4;
    if (p.axis === 'z') add(p.x + wallOffset, p.z - along, 0, 'van');
    else add(p.x + along, p.z + wallOffset, Math.PI / 2, 'van');
  }
}

// --- Static obstacles --------------------------------------------------------------

const obstacles: StaticObstacle[] = [];
const { lamp, signalPole, planter } = gameConfig.obstacles;

for (let ix = -15; ix <= 15; ix += 5) {
  for (let iz = -15; iz <= 15; iz += 5) {
    obstacles.push({ id: `planter-${ix}-${iz}`, kind: 'planter', x: ix, z: iz, ...planter, heading: 0 });
  }
}

for (const street of streets) {
  for (const [s0, s1] of street.stretches) {
    for (const side of [-1, 1] as const) {
      for (let along = s0 + 4; along <= s1 - 4; along += 16) {
        if (reservedAlongStrip(street.id, side, along, 3) || nearPassageMouth(street.id, side, along, 0)) continue;
        const p = onStreet(street.id, along, side, LAMP_OFFSET);
        obstacles.push({ id: `lamp-${street.id}-${side}-${along}`, kind: 'lamp', x: p.x, z: p.z, ...lamp, heading: 0 });
      }
    }
  }
}

// --- Traffic lights -------------------------------------------------------------------

const trafficLights: TrafficLight[] = [];
const lightIdByNode = new Map<string, string>();
nodes.filter((n) => n.signalled).forEach((n, i) => {
  const id = `L${n.id.slice(1)}`;
  lightIdByNode.set(n.id, id);
  const o = SIGNAL_POLE_OFFSET;
  const heads: TrafficLight['heads'] = [
    { x: n.x + o, z: n.z + o, axis: 'ns' },
    { x: n.x - o, z: n.z - o, axis: 'ns' },
    { x: n.x + o, z: n.z - o, axis: 'ew' },
    { x: n.x - o, z: n.z + o, axis: 'ew' },
  ];
  trafficLights.push({ id, nodeId: n.id, x: n.x, z: n.z, phaseOffset: i * 5.5, heads });
  for (const h of heads) {
    obstacles.push({ id: `pole-${id}-${h.x}-${h.z}`, kind: 'signalPole', x: h.x, z: h.z, ...signalPole, heading: 0 });
  }
});

// --- Routes & AI cars -----------------------------------------------------------------

const RING_LOOP = ['n00', 'n10', 'n20', 'n30', 'n31', 'n32', 'n33', 'n23', 'n13', 'n03', 'n02', 'n01'];
const ROUTE_SEQUENCES: Record<string, string[]> = {
  R1: RING_LOOP,
  R2: [...RING_LOOP].reverse(),
  R3: ['n00', 'n10', 'n11', 'n12', 'n13', 'n03', 'n02', 'n01'], // west loop
  R4: ['n33', 'n23', 'n22', 'n21', 'n20', 'n30', 'n31', 'n32'], // east loop
  R5: ['n01', 'n11', 'n21', 'n31', 'n32', 'n22', 'n12', 'n02'], // cross loop over both EW streets
};

const routes = Object.entries(ROUTE_SEQUENCES).map(([id, seq]) => buildRoute(id, seq, nodeById, lightIdByNode, ROUTE_PARAMS));
const routeById = new Map(routes.map((r) => [r.id, r]));

const AI_LIST: [string, AiKind, number][] = [
  ['R1', 'civilian', 0.05], ['R1', 'civilian', 0.3], ['R1', 'civilian', 0.55], ['R1', 'police', 0.8],
  ['R2', 'civilian', 0.15], ['R2', 'civilian', 0.45], ['R2', 'civilian', 0.75],
  ['R3', 'civilian', 0.1], ['R3', 'police', 0.6],
  ['R4', 'civilian', 0.2], ['R4', 'police', 0.7],
  ['R5', 'civilian', 0.0], ['R5', 'civilian', 0.5],
];

const aiCars: AiCarPlacement[] = AI_LIST.map(([routeId, kind, fraction], i) => ({
  id: `A${String(i + 1).padStart(2, '0')}`,
  routeId,
  kind,
  startDistance: fraction * routeById.get(routeId)!.length,
  color: kind === 'police' ? '#ffffff' : CAR_COLORS[i % CAR_COLORS.length]!,
}));

// --- Coffee spots ---------------------------------------------------------------------------
// Risky places on purpose: inside the passages (past the van), in the middle of the signalled
// crossings, on the plaza rim between the planters and the kerb, and on the apex of two ring curves.

const coffeeSpots: CoffeeSpot[] = [];
{
  const add = (x: number, z: number): void => {
    coffeeSpots.push({ id: `C${String(coffeeSpots.length + 1).padStart(2, '0')}`, x, z });
  };
  for (const p of passages) {
    const along = p.covered ? 0 : p.length / 4;
    if (p.axis === 'z') add(p.x, p.z + along);
    else add(p.x - along, p.z);
  }
  for (const n of nodes.filter((nd) => nd.signalled)) add(n.x, n.z);
  const rim = (GRID[2] - GRID[1]) / 2 - BUILD_EDGE - 2;
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) add(sx * rim, sz * rim);
  const apex = CORNER_PIVOT + CORNER_RADIUS * Math.SQRT1_2;
  add(apex, -apex);
  add(-apex, apex);
}

// --- Export -----------------------------------------------------------------------------

export const cityLevel: LevelDefinition = {
  bounds: { minX: -PERIMETER_OUTER, maxX: PERIMETER_OUTER, minZ: -PERIMETER_OUTER, maxZ: PERIMETER_OUTER },
  spawn,
  nodes,
  roads,
  surface: buildSurface(),
  buildings,
  obstacles,
  parkedCars,
  trafficLights,
  routes,
  aiCars,
  spots,
  passages,
  coffeeSpots,
};
