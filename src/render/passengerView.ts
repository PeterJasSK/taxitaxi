import type { Scene } from 'three';
import type { GameConfig } from '../config/gameConfig';
import type { Passenger } from '../sim/passenger';
import type { World } from '../sim/world';
import { createPassengerVisual, type PassengerVisual } from './visualFactory';

// Passenger lifecycle and poses: waiting = facing the street and waving, boarding / alighting
// = walk cycle along the sim's path, fading into / out of the taxi door. Reads sim state only.

const WAVE_ARM_ANGLE = -2.6;
const WAVE_AMPLITUDE = 0.35;
const WALK_SWING = 0.6;
const FADE_TAIL = 0.3;

interface Entry {
  visual: PassengerVisual;
  facing: number;
}

export class PassengerView {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly scene: Scene, private readonly world: World, private readonly cfg: GameConfig) {}

  /** Positions of visible passengers (for blob shadows). */
  get visible(): Passenger[] {
    return this.world.passengers.filter((p) => p.state !== 'inTaxi');
  }

  update(time: number): void {
    const alive = new Set<string>();
    for (const p of this.world.passengers) {
      alive.add(p.id);
      let e = this.entries.get(p.id);
      if (!e) {
        e = { visual: createPassengerVisual(p.id), facing: 0 };
        this.entries.set(p.id, e);
        this.scene.add(e.visual.root);
      }
      this.pose(p, e, time);
    }
    for (const [id, e] of this.entries) {
      if (alive.has(id)) continue;
      this.scene.remove(e.visual.root);
      e.visual.dispose();
      this.entries.delete(id);
    }
  }

  private pose(p: Passenger, e: Entry, time: number): void {
    const { visual } = e;
    const v = this.cfg.visuals;
    const sh = v.sidewalkHeight;
    visual.root.visible = p.state !== 'inTaxi';
    if (!visual.root.visible) return;

    let y = sh;
    let opacity = 1;
    let scale = 1;
    const walking = p.state === 'boarding' || p.state === 'alighting';
    if (p.state === 'waiting') {
      const spot = this.world.spots.get(this.world.ride.pickupSpotId);
      if (spot) e.facing = Math.atan2(spot.x - p.x, spot.z - p.z);
      const wave = Math.sin(time * v.passengerWaveHz * Math.PI * 2);
      visual.arms[1]!.rotation.set(0, 0, WAVE_ARM_ANGLE + WAVE_AMPLITUDE * wave);
      visual.arms[0]!.rotation.set(0, 0, 0.08 + 0.04 * wave);
      for (const leg of visual.legs) leg.rotation.set(0, 0, 0);
    } else if (walking) {
      const dx = p.state === 'boarding' ? p.x - p.fromX : p.toX - p.fromX;
      const dz = p.state === 'boarding' ? p.z - p.fromZ : p.toZ - p.fromZ;
      if (Math.hypot(dx, dz) > 0.05) e.facing = Math.atan2(dx, dz);
      const swing = Math.sin(time * v.passengerWalkHz * Math.PI * 2) * WALK_SWING;
      visual.legs[0]!.rotation.set(swing, 0, 0);
      visual.legs[1]!.rotation.set(-swing, 0, 0);
      visual.arms[0]!.rotation.set(-swing * 0.8, 0, 0);
      visual.arms[1]!.rotation.set(swing * 0.8, 0, 0);
      if (p.state === 'boarding') {
        // Step off the kerb into the taxi door, shrinking and fading at the end.
        const t = Math.min(1, p.stateTime / this.cfg.rides.boardingDuration);
        y = sh * (1 - t);
        const tail = Math.max(0, (t - (1 - FADE_TAIL)) / FADE_TAIL);
        opacity = 1 - tail;
        scale = 1 - 0.3 * tail;
      } else {
        const t = Math.min(1, p.stateTime / this.cfg.rides.alightingDuration);
        y = sh * t;
        opacity = Math.min(1, t / 0.15, (1 - t) / 0.4);
      }
    }
    visual.root.position.set(p.x, y, p.z);
    visual.root.rotation.y = e.facing;
    visual.root.scale.setScalar(scale);
    visual.setOpacity(Math.max(0, opacity));
  }
}
