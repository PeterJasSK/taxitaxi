import type { GameConfig } from '../config/gameConfig';
import { seedFor } from '../level/cityDecor';
import { wrapAngle } from '../sim/math2d';
import type { Vehicle } from '../sim/vehicle';
import type { VehicleVisual } from './visualFactory';

// Render-side vehicle animation from sim state only: wheel spin, front-wheel steer, brake and
// reverse lamps, police light bar. Keeps its own per-vehicle history (never touches the sim).

const STEER_SMOOTHING = 10;
const MIN_STEER_SPEED = 0.5;
const REVERSE_SPEED = -0.1;

interface AnimState {
  spin: number;
  steer: number;
  lastSpeed: number;
  sinceSpeedChange: number;
  brakeHold: number;
  policePhase: number;
}

export class VehicleAnimator {
  private readonly states = new Map<string, AnimState>();

  constructor(private readonly cfg: GameConfig) {}

  update(v: Vehicle, visual: VehicleVisual, dt: number, time: number): void {
    const vis = this.cfg.visuals;
    let s = this.states.get(v.id);
    if (!s) {
      s = { spin: 0, steer: 0, lastSpeed: v.speed, sinceSpeedChange: 0, brakeHold: 0, policePhase: (seedFor(v.id) % 1000) / 1000 };
      this.states.set(v.id, s);
    }

    s.spin += (v.speed * dt) / vis.wheelRadius;
    for (const w of visual.wheels) w.rotation.x = s.spin;

    const target = v.taxi ? v.taxi.steerAngle : this.aiSteer(v);
    s.steer += (target - s.steer) * Math.min(1, dt * STEER_SMOOTHING);
    for (const p of visual.frontPivots) p.rotation.y = s.steer;

    // Brake lamps: speed falling faster than the threshold (measured between sim updates).
    s.sinceSpeedChange += dt;
    if (v.speed !== s.lastSpeed) {
      const decel = (Math.abs(s.lastSpeed) - Math.abs(v.speed)) / Math.max(s.sinceSpeedChange, 1e-3);
      if (decel > vis.brakeLightDecel) s.brakeHold = vis.brakeLightHold;
      s.lastSpeed = v.speed;
      s.sinceSpeedChange = 0;
    }
    s.brakeHold = Math.max(0, s.brakeHold - dt);
    visual.setLights(s.brakeHold > 0 || (v.ai !== undefined && v.ai.state !== 'driving'), v.speed < REVERSE_SPEED);

    if (v.kind === 'police') {
      const phase = Math.floor((time + s.policePhase) * vis.policeLightHz * 2) % 2;
      visual.setPoliceBar(phase === 0 ? 'red' : 'blue');
    }
  }

  /** AI cars have no steering state: derive the wheel angle from the last step's yaw rate. */
  private aiSteer(v: Vehicle): number {
    if (Math.abs(v.speed) < MIN_STEER_SPEED) return 0;
    const yawRate = wrapAngle(v.heading - v.prevHeading) * this.cfg.sim.stepHz;
    const wheelbase = v.halfLength * 2 * 0.61;
    const steer = Math.atan((yawRate * wheelbase) / v.speed);
    const max = this.cfg.taxi.maxSteerAngle;
    return Math.max(-max, Math.min(max, steer));
  }
}
