import type { GameConfig } from '../config/gameConfig';
import { poseAt } from '../level/routeBuilder';
import type { Route } from '../level/types';
import { pushOutOfStatics, type Collider } from './collision';
import { lerpAngle, type Obb } from './math2d';
import { lightColor, type LightRuntime } from './trafficLights';
import type { Vehicle } from './vehicle';

const STOP_LOOKAHEAD = 40;
const STOP_MARGIN = 0.5;

// Scratch box reused every step (no allocation in the per-car loop).
const slideBox: Obb = { x: 0, z: 0, heading: 0, halfLength: 0, halfWidth: 0 };

/**
 * AI cars follow their route polylines by arc length. They stop for red lights and keep spacing
 * to other AI cars and never steer or brake for the taxi: they only stop once they touch it
 * (contact stuns them, see World.stun / stepStunned).
 */
export function stepAiCars(
  cars: Vehicle[],
  routes: Map<string, Route>,
  lights: Map<string, LightRuntime>,
  statics: Collider[],
  dt: number,
  cfg: GameConfig,
): void {
  const v = cfg.vehicles;
  for (const car of cars) {
    const ai = car.ai!;
    if (ai.stunTime > 0) {
      stepStunned(car, statics, dt, cfg);
      continue;
    }
    const route = routes.get(ai.routeId)!;
    const kind = car.kind === 'police' ? v.police : v.civilian;
    let target = kind.cruiseSpeed;

    // Traffic light at the next stop line.
    const front = ai.distance + car.halfLength;
    let stoppedAtRed = false;
    let nearestGap = Infinity;
    let nearestLine: Route['stopLines'][number] | null = null;
    for (const sl of route.stopLines) {
      const gap = (((sl.distance - front) % route.length) + route.length) % route.length;
      if (gap < STOP_LOOKAHEAD && gap < nearestGap) {
        nearestGap = gap;
        nearestLine = sl;
      }
    }
    if (nearestLine) {
      const light = lights.get(nearestLine.lightId)!;
      const color = lightColor(light, nearestLine.axis, cfg);
      const canStop = (car.speed * car.speed) / (2 * v.aiBrakeDecel) < nearestGap;
      if (color === 'red' || (color === 'amber' && canStop)) {
        target = Math.min(target, Math.sqrt(2 * v.aiComfortDecel * Math.max(0, nearestGap - STOP_MARGIN)));
        stoppedAtRed = car.speed < 0.2 && nearestGap < 2;
      }
    }

    // Spacing to the nearest AI car ahead (oncoming traffic ignored).
    let blockedByCar = false;
    if (ai.ghostTime <= 0) {
      // forward = (sin h, cos h), right = (-cos h, sin h)
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      let bestGap = Infinity;
      for (const other of cars) {
        if (other === car) continue;
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > v.sensorRange) continue;
        if (Math.abs(-dx * fz + dz * fx) > v.sensorHalfWidth) continue;
        if (Math.sin(other.heading) * fx + Math.cos(other.heading) * fz < -0.5) continue;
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
    if (ai.recoverTime > 0) {
      // Merge from where the car was knocked to back onto its lane.
      ai.recoverTime = Math.max(0, ai.recoverTime - dt);
      const t = 1 - ai.recoverTime / v.recoverTime;
      const k = t * t * (3 - 2 * t);
      const from = ai.recoverFrom;
      pose.x = from.x + (pose.x - from.x) * k;
      pose.z = from.z + (pose.z - from.z) * k;
      pose.heading = lerpAngle(from.heading, pose.heading, k);
    }
    ai.distance = nextDistance % route.length;
    car.x = pose.x;
    car.z = pose.z;
    car.heading = pose.heading;
  }
}

/**
 * A car the taxi hit: it does not drive, it only slides to a stop (and can be shoved by the taxi,
 * see resolveTaxi), staying out of buildings and parked cars. When the stun ends it merges back
 * onto its route from wherever it ended up.
 */
function stepStunned(car: Vehicle, statics: Collider[], dt: number, cfg: GameConfig): void {
  const ai = car.ai!;
  const v = cfg.vehicles;
  ai.state = 'stunned';
  car.speed = 0;
  const speed = Math.hypot(ai.knockVx, ai.knockVz);
  if (speed > 0) {
    const k = Math.max(0, speed - v.knockFriction * dt) / speed;
    ai.knockVx *= k;
    ai.knockVz *= k;
    car.x += ai.knockVx * dt;
    car.z += ai.knockVz * dt;
    slideBox.x = car.x;
    slideBox.z = car.z;
    slideBox.heading = car.heading;
    slideBox.halfLength = car.halfLength;
    slideBox.halfWidth = car.halfWidth;
    pushOutOfStatics(car, slideBox, statics);
  }
  ai.stunTime = Math.max(0, ai.stunTime - dt);
  if (ai.stunTime > 0) return;
  ai.knockVx = ai.knockVz = 0;
  ai.recoverTime = v.recoverTime;
  ai.recoverFrom.x = car.x;
  ai.recoverFrom.z = car.z;
  ai.recoverFrom.heading = car.heading;
  ai.state = 'driving';
}
