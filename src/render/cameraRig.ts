import { Vector3, type PerspectiveCamera } from 'three';
import type { GameConfig } from '../config/gameConfig';
import type { Pose } from '../level/types';
import { wrapAngle } from '../sim/math2d';

export type CameraMode = 'chase' | 'menu';

/** Steep chase camera behind the taxi, menu showcase orbit, and presentation-only shake. */
export class CameraRig {
  /** Smoothed yaw the chase view rotates with (screen up = this heading). */
  yaw = 0;
  private readonly position = new Vector3();
  private readonly lookAt = new Vector3();
  private readonly goalPosition = new Vector3();
  private readonly goalLookAt = new Vector3();
  private orbitAngle = 0;
  private shakeAmplitude = 0;
  private shakeDuration = 0;
  private shakeTime = 0;

  /** Chase offsets in use: the desktop defaults, or the closer phone framing. */
  private readonly chase: { height: number; distance: number; lookAhead: number };

  constructor(private readonly camera: PerspectiveCamera, private readonly cfg: GameConfig, mobile = false) {
    this.chase = mobile ? cfg.camera.mobileChase : cfg.camera;
  }

  /** Jumps straight to the chase position (on Start / Restart). */
  snap(taxi: Pose): void {
    this.yaw = taxi.heading;
    this.chaseTarget(taxi, this.position, this.lookAt);
  }

  shake(amplitude: number, duration: number): void {
    // A stronger or longer shake replaces a weaker one that is still running.
    const remaining = this.shakeAmplitude * Math.max(0, 1 - this.shakeTime / Math.max(this.shakeDuration, 1e-6));
    if (amplitude < remaining) return;
    this.shakeAmplitude = amplitude;
    this.shakeDuration = duration;
    this.shakeTime = 0;
  }

  update(mode: CameraMode, taxi: Pose, dt: number): void {
    const c = this.cfg.camera;
    if (mode === 'menu') {
      const m = c.menuShot;
      this.orbitAngle += m.orbitSpeed * dt;
      this.position.set(m.centerX + Math.sin(this.orbitAngle) * m.radius, m.height, m.centerZ + Math.cos(this.orbitAngle) * m.radius);
      this.lookAt.set(m.centerX, 0, m.centerZ);
      this.yaw = this.orbitAngle + Math.PI;
    } else {
      this.yaw += wrapAngle(taxi.heading - this.yaw) * (1 - Math.exp(-c.yawSmoothing * dt));
      this.chaseTarget(taxi, this.goalPosition, this.goalLookAt);
      const k = 1 - Math.exp(-c.positionSmoothing * dt);
      this.position.lerp(this.goalPosition, k);
      this.lookAt.lerp(this.goalLookAt, k);
    }

    this.camera.position.copy(this.position);
    if (this.shakeTime < this.shakeDuration) {
      this.shakeTime += dt;
      const a = this.shakeAmplitude * Math.max(0, 1 - this.shakeTime / this.shakeDuration);
      this.camera.position.x += (Math.random() * 2 - 1) * a;
      this.camera.position.y += (Math.random() * 2 - 1) * a;
      this.camera.position.z += (Math.random() * 2 - 1) * a;
    }
    this.camera.lookAt(this.lookAt);
  }

  /** Point the camera looks at (used to centre shadows). */
  get focus(): Vector3 {
    return this.lookAt;
  }

  private chaseTarget(taxi: Pose, pos: Vector3, look: Vector3): void {
    const c = this.chase;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    pos.set(taxi.x - fx * c.distance, c.height, taxi.z - fz * c.distance);
    look.set(taxi.x + fx * c.lookAhead, 0, taxi.z + fz * c.lookAhead);
  }
}
