// Level data shapes. Ground plane is x/z (metres); heading h has forward (sin h, cos h).

export interface Vec2 {
  x: number;
  z: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Pose {
  x: number;
  z: number;
  heading: number;
}

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  signalled: boolean;
  /** Ring-road corner: centreline radius of the curve through this node. */
  cornerRadius?: number;
}

export interface RoadSegment {
  id: string;
  fromNode: string;
  toNode: string;
  /** Curved segment (ring corner): arc centre and centreline radius. */
  curve?: { centerX: number; centerZ: number; radius: number };
}

export interface Building {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  heading: number;
  color: string;
}

export type ObstacleKind = 'lamp' | 'signalPole' | 'planter';

export interface StaticObstacle {
  id: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  heading: number;
}

export interface ParkedCar {
  id: string;
  x: number;
  z: number;
  heading: number;
  color: string;
  /** Render hint only (hitbox unchanged): a delivery van instead of the seeded car body. */
  body?: 'van';
}

/** Shortcut through a city block, between the walls of its buildings (no collider of its own). */
export interface Passage {
  id: string;
  /** Centre of the passage. */
  x: number;
  z: number;
  /** Direction of travel: 'x' = runs along the x axis. */
  axis: 'x' | 'z';
  width: number;
  /** Building-face to building-face, along `axis`. */
  length: number;
  /** A building bridge spans the middle of the passage (render only). */
  covered: boolean;
}

/** Point where a coffee cup can appear. */
export interface CoffeeSpot {
  id: string;
  x: number;
  z: number;
}

export type LightAxis = 'ns' | 'ew';

export interface TrafficLight {
  id: string;
  nodeId: string;
  x: number;
  z: number;
  /** Seconds into the cycle at reset. */
  phaseOffset: number;
  /** Signal heads drawn on the corner poles: position and the axis each one shows. */
  heads: { x: number; z: number; axis: LightAxis }[];
}

export interface StopLine {
  /** Arc-length distance along the route. */
  distance: number;
  lightId: string;
  axis: LightAxis;
  x: number;
  z: number;
  heading: number;
}

export interface Route {
  id: string;
  /** Closed loop of RoadNode ids (authoring form). */
  nodeSequence: string[];
  /** Built lane-centre polyline (closed: last point connects back to the first). */
  points: Vec2[];
  /** Arc length at each point; cumulative[points.length] is the loop length. */
  cumulative: number[];
  length: number;
  stopLines: StopLine[];
}

export type AiKind = 'civilian' | 'police';

export interface AiCarPlacement {
  id: string;
  routeId: string;
  kind: AiKind;
  startDistance: number;
  color: string;
}

export interface Spot {
  id: string;
  /** Kerbside point in the parking strip where the taxi stops. */
  x: number;
  z: number;
  /** Direction of travel along the kerb. */
  heading: number;
  /** Sidewalk point where the passenger waits / alights. */
  passengerX: number;
  passengerZ: number;
}

/** Flat road-surface pieces for rendering (straight rectangles and ring-corner arcs). */
export interface RoadSurface {
  straights: { x: number; z: number; width: number; depth: number }[];
  arcs: { centerX: number; centerZ: number; innerRadius: number; outerRadius: number; startAngle: number }[];
  /** Lane-marking dashes and stop bars (flat rectangles). */
  markings: { x: number; z: number; width: number; depth: number; heading: number }[];
  plaza: { x: number; z: number; width: number; depth: number };
}

export interface LevelDefinition {
  bounds: Bounds;
  spawn: Pose;
  nodes: RoadNode[];
  roads: RoadSegment[];
  surface: RoadSurface;
  buildings: Building[];
  obstacles: StaticObstacle[];
  parkedCars: ParkedCar[];
  trafficLights: TrafficLight[];
  routes: Route[];
  aiCars: AiCarPlacement[];
  spots: Spot[];
  passages: Passage[];
  coffeeSpots: CoffeeSpot[];
}

// --- Render-only decor (derived from the level; never read by the simulation) -------------

/** Closed polygon on the ground plane; `holes` are cut out of `outer`. */
export interface Polygon2 {
  outer: Vec2[];
  holes: Vec2[][];
}

/** Building side in the building's local frame (local +z = forward along `heading`). */
export type BuildingSide = '+x' | '-x' | '+z' | '-z';

export type BuildingStyle = 'shopRow' | 'office' | 'apartment' | 'brickCorner' | 'hotel';

export interface BuildingDecor {
  style: BuildingStyle;
  /** Sides that face a road (get shopfronts and full window rows). */
  streetSides: BuildingSide[];
  /** Upper storeys above the ground floor. */
  storeys: number;
  seed: number;
}

export type PlanterKind = 'tree' | 'shrubs' | 'flowers' | 'fountain';

export interface FlatStrip {
  x: number;
  z: number;
  width: number;
  depth: number;
  heading: number;
}

export interface CityDecor {
  /** Raised sidewalk / block areas (everything that is not road). */
  sidewalks: Polygon2[];
  /** Zebra crossing stripes. */
  crosswalks: FlatStrip[];
  /** Solid lines between lanes and parking strips. */
  edgeLines: FlatStrip[];
  /** Short lines separating parking bays. */
  parkingTicks: FlatStrip[];
  buildings: Record<string, BuildingDecor>;
  /**
   * Signal heads on the corner poles. `facing` = heading the lenses point to (toward oncoming
   * traffic); `armHeading` / `armLength` = mast arm from the pole over the controlled lane.
   */
  trafficHeads: { lightId: string; axis: LightAxis; x: number; z: number; facing: number; armHeading: number; armLength: number }[];
  /** Street lamps: `heading` points the arm over the road. */
  lamps: { id: string; x: number; z: number; heading: number }[];
  planters: Record<string, PlanterKind>;
  /** Building bridges over covered passages: a box from `yMin` to `def.height`, no collider. */
  tunnels: TunnelDecor[];
  /** Alley paving on the floor of every passage. */
  passageFloors: FlatStrip[];
}

export interface TunnelDecor {
  passageId: string;
  /** Footprint (x, z, width, depth, heading) and top (`height`) of the bridge, as a Building. */
  def: Building;
  yMin: number;
  /** Style / seed shared with the buildings either side; street sides = the two open faces. */
  decor: BuildingDecor;
}
