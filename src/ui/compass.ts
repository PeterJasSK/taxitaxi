import type { Vec2 } from '../level/types';

/**
 * Arrow from the taxi to the current target, relative to the camera's forward direction
 * (screen up). Green = go to the passenger, orange = go to the destination.
 */
export class Compass {
  private readonly root = document.getElementById('compass')!;
  private readonly arrow = document.getElementById('compass-arrow')!;

  update(from: Vec2, to: Vec2, cameraYaw: number, target: 'pickup' | 'dropoff'): void {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const forward = dx * Math.sin(cameraYaw) + dz * Math.cos(cameraYaw);
    const right = -dx * Math.cos(cameraYaw) + dz * Math.sin(cameraYaw);
    const angle = Math.atan2(right, forward);
    this.arrow.style.transform = `rotate(${angle}rad)`;
    this.root.classList.toggle('pickup', target === 'pickup');
    this.root.classList.toggle('dropoff', target === 'dropoff');
  }
}
