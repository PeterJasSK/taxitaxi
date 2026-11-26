import type { GameConfig } from '../config/gameConfig';
import { poseAt } from '../level/routeBuilder';
import type { Route } from '../level/types';
import { forwardOf, obbOverlap, rightOf } from './math2d';
import { lightColor, type LightRuntime } from './trafficLights';
import { vehicleObb, type Vehicle } from './vehicle';

const STOP_LOOKAHEAD = 40;
const STOP_MARGIN = 0.5;

/**
 * AI cars follow their route polylines by arc length. They stop for red lights and keep spacing
 * to other AI cars, never steer or brake for the taxi, and only hold position while their next
 * move would overlap it (no push-through).
 */
export function stepAiCars(
  cars: Vehicle[],
  routes: Map<string, Route>,
  lights: Map<string, LightRuntime>,
  taxi: Vehicle,
  dt: number,
  cfg: GameConfig,
): void {
  const v = cfg.vehicles;
  for (const car of cars) {
    const ai = car.ai!;
    const route = routes.get(ai.routeId)!;
    const kind = car.kind === 'police' ? v.police : v.civilian;
    let target = kind.cruiseSpeed;

    // Traffic light at the next stop line.
    const front = ai.distance + car.halfLength;
    let stoppedAtRed = false;
    let nearest: { gap: number; lightId: string; axis: 'ns' | 'ew' } | null = null;
    for (const sl of route.stopLines) {
      const gap = (((sl.distance - front) % route.length) + route.length) % route.length;
      if (gap < STOP_LOOKAHEAD && (!nearest || gap < nearest.gap)) nearest = { gap, lightId: sl.lightId, axis: sl.axis };
    }
    if (nearest) {
      const light = lights.get(nearest.lightId)!;
      const color = lightColor(light, nearest.axis, cfg);
      const canStop = (car.speed * car.speed) / (2 * v.aiBrakeDecel) < nearest.gap;
      if (color === 'red' || (color === 'amber' && canStop)) {
        target = Math.min(target, Math.sqrt(2 * v.aiComfortDecel * Math.max(0, nearest.gap - STOP_MARGIN)));
        stoppedAtRed = car.speed < 0.2 && nearest.gap < 2;
      }
    }

    // Spacing to the nearest AI car ahead (oncoming traffic ignored).
    let blockedByCar = false;
    if (ai.ghostTime <= 0) {
      const f = forwardOf(car.heading);
      const r = rightOf(car.heading);
      let bestGap = Infinity;
      for (const other of cars) {
        if (other === car) continue;
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const ahead = dx * f.x + dz * f.z;
        if (ahead <= 0 || ahead > v.sensorRange) continue;
        if (Math.abs(dx * r.x + dz * r.z) > v.sensorHalfWidth) continue;
        const of = forwardOf(other.heading);
        if (of.x * f.x + of.z * f.z < -0.5) continue;
        bestGap = Math.min(bestGap, ahead - car.halfLength - other.halfLength);
      }
      if (bestGap < Infinity) {
        const vFollow = Math.sqrt(2 * v.aiComfortDecel * Math.max(0, bestGap - v.followDistance));
        if (vFollow < target) {
          target = vFollow;
          blockedByCar = vFollow < 0.1;
        }
      }
    }

    if (car.speed < target) car.speed = Math.min(target, car.speed + v.aiAccel * dt);
    else car.speed = Math.max(target, car.speed - v.aiBrakeDecel * dt);

    // Deadlock breaker: after being blocked by another AI car too long, ignore spacing briefly.
    if (blockedByCar && car.speed < 0.1) {
      ai.blockedTime += dt;
      if (ai.blockedTime > v.blockedGhostTimeout) {
        ai.ghostTime = v.ghostDuration;
        ai.blockedTime = 0;
      }
    } else {
      ai.blockedTime = 0;
    }
    ai.ghostTime = Math.max(0, ai.ghostTime - dt);
    ai.state = stoppedAtRed ? 'stoppedAtRed' : 'driving';

    const nextDistance = ai.distance + car.speed * dt;
    const pose = poseAt(route, nextDistance);
    const next = { x: pose.x, z: pose.z, heading: pose.heading, halfLength: car.halfLength, halfWidth: car.halfWidth };
    if (car.speed > 0 && obbOverlap(next, vehicleObb(taxi))) {
      car.speed = 0;
      continue;
    }
    ai.distance = nextDistance % route.length;
    car.x = pose.x;
    car.z = pose.z;
    car.heading = pose.heading;
  }
}
