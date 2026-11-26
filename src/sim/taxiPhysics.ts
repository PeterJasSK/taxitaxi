import type { GameConfig } from '../config/gameConfig';
import type { InputState } from '../input/inputState';
import type { Vehicle } from './vehicle';

/**
 * Arcade taxi: scalar speed along the heading, bicycle-model yaw, no lateral slip.
 * Touch mode auto-accelerates whenever the player is not braking.
 */
export function stepTaxi(taxi: Vehicle, input: InputState, dt: number, cfg: GameConfig): void {
  const t = cfg.taxi;
  const state = taxi.taxi!;
  const throttle = input.mode === 'touch' ? !input.brake : input.throttle;

  if (input.brake) {
    if (taxi.speed > t.stopThreshold) taxi.speed = Math.max(0, taxi.speed - t.brakeDecel * dt);
    else taxi.speed = Math.max(-t.maxReverseSpeed, taxi.speed - t.accel * dt);
  } else if (throttle) {
    if (taxi.speed < 0) taxi.speed = Math.min(0, taxi.speed + t.brakeDecel * dt);
    else taxi.speed = Math.min(t.maxSpeed, taxi.speed + t.accel * dt);
  } else {
    const drop = t.coastDecel * dt;
    taxi.speed = Math.abs(taxi.speed) <= drop ? 0 : taxi.speed - Math.sign(taxi.speed) * drop;
  }

  // Steering authority shrinks with speed; positive steer angle = right.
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
