import type { LightAxis, RoadNode, Route, StopLine, Vec2 } from './types';

export interface RouteBuildParams {
  /** Lane centre offset to the right of the road centreline (right-hand traffic). */
  laneOffset: number;
  /** Lane-centre turn radii at junctions without a cornerRadius. */
  junctionRightRadius: number;
  junctionLeftRadius: number;
  /** Stop line distance before the centre of a signalled node. */
  stopLineDistance: number;
  /** Angular step used to sample turn arcs. */
  arcStep: number;
}

const rightOf = (d: Vec2): Vec2 => ({ x: -d.z, z: d.x });
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

function direction(a: Vec2, b: Vec2): Vec2 {
  const len = dist(a, b);
  return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
}

function nodeAt(nodes: Map<string, RoadNode>, id: string): RoadNode {
  const node = nodes.get(id);
  if (!node) throw new Error(`Unknown road node ${id}`);
  return node;
}

/**
 * Builds a closed lane-centre polyline from a loop of grid nodes. All turns in the level are
 * 90 degrees; each turn is filleted with an arc. Stop lines are placed before signalled nodes.
 */
export function buildRoute(
  id: string,
  nodeSequence: string[],
  nodes: Map<string, RoadNode>,
  lightIdByNode: Map<string, string>,
  params: RouteBuildParams,
): Route {
  const points: Vec2[] = [];
  const cumulative: number[] = [];
  const pendingStops: { pointIndex: number; lightId: string; axis: LightAxis; at: Vec2; heading: number }[] = [];
  const n = nodeSequence.length;
  const o = params.laneOffset;

  const push = (p: Vec2): void => {
    const last = points[points.length - 1];
    if (last && dist(last, p) < 1e-6) return;
    points.push(p);
  };

  for (let i = 0; i < n; i++) {
    const a = nodeAt(nodes, nodeSequence[(i - 1 + n) % n]!);
    const b = nodeAt(nodes, nodeSequence[i]!);
    const c = nodeAt(nodes, nodeSequence[(i + 1) % n]!);
    const dIn = direction(a, b);
    const dOut = direction(b, c);
    const rIn = rightOf(dIn);
    const rOut = rightOf(dOut);
    const cross = dIn.x * dOut.z - dIn.z * dOut.x;
    const inLinePoint = { x: b.x + rIn.x * o, z: b.z + rIn.z * o };

    // Remember where the stop line is on the incoming straight; resolved after the entry point.
    const lightId = lightIdByNode.get(b.id);
    if (b.signalled && lightId) {
      const at = { x: inLinePoint.x - dIn.x * params.stopLineDistance, z: inLinePoint.z - dIn.z * params.stopLineDistance };
      pendingStops.push({
        pointIndex: points.length - 1,
        lightId,
        axis: Math.abs(dIn.z) > Math.abs(dIn.x) ? 'ns' : 'ew',
        at,
        heading: Math.atan2(dIn.x, dIn.z),
      });
    }

    if (Math.abs(cross) < 1e-6) {
      push(inLinePoint);
      continue;
    }

    const corner = { x: b.x + rIn.x * o + rOut.x * o, z: b.z + rIn.z * o + rOut.z * o };
    const rightTurn = dOut.x * rIn.x + dOut.z * rIn.z > 0;
    const r = b.cornerRadius !== undefined
      ? b.cornerRadius + (rightTurn ? -o : o)
      : rightTurn ? params.junctionRightRadius : params.junctionLeftRadius;
    const t1 = { x: corner.x - dIn.x * r, z: corner.z - dIn.z * r };
    const center = { x: t1.x + dOut.x * r, z: t1.z + dOut.z * r };
    const startAngle = Math.atan2(t1.z - center.z, t1.x - center.x);
    // The arc runs from -dOut to +dIn around the centre; its rotation sign equals the cross sign.
    const steps = Math.max(2, Math.ceil(Math.PI / 2 / params.arcStep));
    for (let s = 0; s <= steps; s++) {
      const ang = startAngle + Math.sign(cross) * (Math.PI / 2) * (s / steps);
      push({ x: center.x + Math.cos(ang) * r, z: center.z + Math.sin(ang) * r });
    }
  }

  let total = 0;
  for (let i = 0; i < points.length; i++) {
    cumulative.push(total);
    total += dist(points[i]!, points[(i + 1) % points.length]!);
  }
  cumulative.push(total);

  const stopLines: StopLine[] = pendingStops.map((s) => {
    // The stop point lies on the straight that starts at the last point emitted before the node.
    const idx = (s.pointIndex + points.length) % points.length;
    const from = points[idx]!;
    const along = cumulative[idx]! + dist(from, s.at);
    return { distance: along % total, lightId: s.lightId, axis: s.axis, x: s.at.x, z: s.at.z, heading: s.heading };
  });
  stopLines.sort((p, q) => p.distance - q.distance);

  return { id, nodeSequence, points, cumulative, length: total, stopLines };
}

/** Point and heading at an arc-length distance along a closed route. */
export function poseAt(route: Route, distance: number): { x: number; z: number; heading: number } {
  const p = pointAt(route, distance);
  const ahead = pointAt(route, distance + 1);
  const behind = pointAt(route, distance - 1);
  return { x: p.x, z: p.z, heading: Math.atan2(ahead.x - behind.x, ahead.z - behind.z) };
}

export function pointAt(route: Route, distance: number): Vec2 {
  const L = route.length;
  const d = ((distance % L) + L) % L;
  const cum = route.cumulative;
  let lo = 0;
  let hi = route.points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid]! <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = route.points[lo]!;
  const b = route.points[(lo + 1) % route.points.length]!;
  const segLen = cum[lo + 1]! - cum[lo]!;
  const t = segLen > 0 ? (d - cum[lo]!) / segLen : 0;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
