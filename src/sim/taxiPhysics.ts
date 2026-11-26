import type { GameConfig } from '../config/gameConfig';
import type { InputState } from '../input/inputState';
import type { Vehicle } from './vehicle';

/**
 * Arcade taxi: scalar speed along the heading, bicycle-model yaw, no lateral slip.
 * Touch mode auto-accelerates whenever the player is not braking. A coffee boost raises the
 * speed cap and acceleration; afterwards the cap eases back down instead of snapping.
 */
export function stepTaxi(taxi: Vehicle, input: InputState, dt: number, cfg: GameConfig): void {
  const t = cfg.taxi;
  const c = cfg.coffee;
  const state = taxi.taxi!;
  const throttle = input.mode === 'touch' ? !input.brake : input.throttle;

  const boosted = state.boostTime > 0;
  state.boostTime = Math.max(0, state.boostTime - dt);
  const capGoal = boosted ? t.maxSpeed * c.boostSpeedMul : t.maxSpeed;
  const capFall = (t.maxSpeed * (c.boostSpeedMul - 1) * dt) / c.boostFadeTime;
  state.speedCap = capGoal >= state.speedCap ? capGoal : Math.max(capGoal, state.speedCap - capFall);
  const accel = boosted ? t.accel * c.boostAccelMul : t.accel;

  if (input.brake) {
    if (taxi.speed > t.stopThreshold) taxi.speed = Math.max(0, taxi.speed - t.brakeDecel * dt);
    else taxi.speed = Math.max(-t.maxReverseSpeed, taxi.speed - t.accel * dt);
  } else if (throttle) {
    if (taxi.speed < 0) taxi.speed = Math.min(0, taxi.speed + t.brakeDecel * dt);
    else taxi.speed = Math.min(state.speedCap, taxi.speed + accel * dt);
  } else {
    const drop = t.coastDecel * dt;
    taxi.speed = Math.abs(taxi.speed) <= drop ? 0 : taxi.speed - Math.sign(taxi.speed) * drop;
  }

  // Steering authority shrinks with speed (base cap, so a boost does not add grip); positive = right.
  const speedRatio = Math.min(1, Math.abs(taxi.speed) / t.maxSpeed);
  const authority = 1 - (1 - t.highSpeedSteerFactor) * speedRatio;
  const steerInput = (input.steerRight ? 1 : 0) - (input.steerLeft ? 1 : 0);
  const target = steerInput * t.maxSteerAngle * authority;
  const maxDelta = t.steerSpeed * dt;
  state.steerAngle += Math.max(-maxDelta, Math.min(maxDelta, target - state.steerAngle));

  const yawRate = (-taxi.speed * Math.tan(state.steerAngle)) / t.wheelbase;
  taxi.heading += yawRate * dt;
  taxi.x += Math.sin(taxi.heading) * taxi.speed * dt;
  taxi.z += Math.cos(taxi.heading) * taxi.speed * dt;
}
