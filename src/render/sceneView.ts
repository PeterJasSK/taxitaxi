import { Group, type Object3D, type Scene } from 'three';
import type { GameConfig, QualityTier } from '../config/gameConfig';
import type { Building, CityDecor, Pose } from '../level/types';
import { lerpAngle } from '../sim/math2d';
import { lightColor } from '../sim/trafficLights';
import type { Vehicle } from '../sim/vehicle';
import type { World } from '../sim/world';
import { BlobShadows } from './blobShadows';
import { PassengerView } from './passengerView';
import { VehicleAnimator } from './vehicleAnimator';
import {
  createBuildingVisual,
  createCityStatic,
  createDestinationMarker,
  createPassengerVisual,
  createPickupMarker,
  createVehicleVisual,
  type BuildingVisual,
  type MarkerVisual,
  type TrafficLightVisual,
  type VehicleVisual,
} from './visualFactory';

const MARKER_LIFT = 0.03;
const BLOB_LIFT = 0.02;

export interface BuildingEntry {
  def: Building;
  visual: BuildingVisual;
}

/** Interpolated pose of a vehicle between the last two simulation steps. */
export function interpolatedPose(v: Vehicle, alpha: number): Pose {
  return {
    x: v.prevX + (v.x - v.prevX) * alpha,
    z: v.prevZ + (v.z - v.prevZ) * alpha,
    heading: lerpAngle(v.prevHeading, v.heading, alpha),
  };
}

/** Builds the static city from level + decor data and keeps dynamic visuals in sync with the world. */
export class SceneView {
  readonly buildings: BuildingEntry[] = [];
  private readonly taxiVisual: VehicleVisual;
  private readonly aiVisuals = new Map<string, VehicleVisual>();
  private readonly lights: TrafficLightVisual;
  private readonly pickupMarker: MarkerVisual;
  private readonly destinationMarker: MarkerVisual;
  private readonly passengers: PassengerView;
  private readonly animator: VehicleAnimator;
  private readonly blobs: BlobShadows | null;
  private lastTime = 0;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly cfg: GameConfig,
    tier: QualityTier,
    decor: CityDecor,
  ) {
    const level = world.level;
    const city = createCityStatic(level, decor, cfg, tier);
    scene.add(city.root);
    this.lights = city.lights;

    for (const def of level.buildings) {
      const visual = createBuildingVisual(def, decor.buildings[def.id]!, cfg, tier);
      scene.add(visual.root);
      this.buildings.push({ def, visual });
    }

    const t = cfg.taxi;
    this.taxiVisual = createVehicleVisual('taxi', world.taxi.id, '', { length: t.length, width: t.width, height: t.height }, cfg, tier);
    scene.add(this.taxiVisual.root);

    for (const car of world.aiCars) {
      const kind = car.kind === 'police' ? 'police' : 'civilian';
      const visual = createVehicleVisual(kind, car.id, car.color, cfg.vehicles[kind], cfg, tier);
      this.aiVisuals.set(car.id, visual);
      scene.add(visual.root);
    }

    this.pickupMarker = createPickupMarker(cfg);
    this.destinationMarker = createDestinationMarker(cfg);
    scene.add(this.pickupMarker.root, this.destinationMarker.root);

    this.passengers = new PassengerView(scene, world, cfg);
    this.animator = new VehicleAnimator(cfg);
    const blobCapacity = 1 + world.aiCars.length + world.parkedCars.length + 4;
    this.blobs = tier.blobShadows ? new BlobShadows(scene, blobCapacity) : null;
  }

  /**
   * Shader pre-warm: temporarily shows every hidden visual and adds one of each lazily used
   * variant (fading building, passenger) so `compile` builds all programs up front.
   * Returns a function that restores the scene.
   */
  prepareWarmUp(): () => void {
    const hidden: Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    const extras = new Group();
    const fading = this.buildings[0];
    if (fading) fading.visual.setOpacity(0.5);
    const passenger = createPassengerVisual('warm-up');
    extras.add(passenger.root);
    this.scene.add(extras);
    return () => {
      for (const o of hidden) o.visible = false;
      if (fading) fading.visual.setOpacity(1);
      this.scene.remove(extras);
      passenger.dispose();
    };
  }

  update(alpha: number, time: number): void {
    const dt = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    const w = this.world;
    this.blobs?.begin();

    this.syncVehicle(w.taxi, this.taxiVisual, alpha, dt, time);
    const cooldown = w.session.cooldown;
    this.taxiVisual.setFlash(cooldown > 0 && Math.floor(cooldown * this.cfg.feedback.flashHz * 2) % 2 === 0);
    for (const car of w.aiCars) this.syncVehicle(car, this.aiVisuals.get(car.id)!, alpha, dt, time);
    if (this.blobs) {
      for (const car of w.parkedCars) this.blobs.add(car.x, BLOB_LIFT, car.z, car.heading, car.halfWidth * 2, car.halfLength * 2);
    }

    for (const light of w.lights) {
      for (const axis of ['ns', 'ew'] as const) this.lights.setState(light.id, axis, lightColor(light, axis, this.cfg));
    }

    this.updateRide(time);
    this.passengers.update(time);
    if (this.blobs) {
      const p = this.cfg.passenger;
      for (const pass of this.passengers.visible) this.blobs.add(pass.x, this.cfg.visuals.sidewalkHeight + BLOB_LIFT, pass.z, 0, p.width, p.depth);
      this.blobs.end();
    }
  }

  private syncVehicle(v: Vehicle, visual: VehicleVisual, alpha: number, dt: number, time: number): void {
    const pose = interpolatedPose(v, alpha);
    visual.root.position.set(pose.x, 0, pose.z);
    visual.root.rotation.y = pose.heading;
    this.animator.update(v, visual, dt, time);
    this.blobs?.add(pose.x, BLOB_LIFT, pose.z, pose.heading, v.halfWidth * 2, v.halfLength * 2);
  }

  private updateRide(time: number): void {
    const ride = this.world.ride;
    const pickup = this.world.spots.get(ride.pickupSpotId)!;
    const dropoff = this.world.spots.get(ride.dropoffSpotId)!;
    const lift = this.cfg.visuals.sidewalkHeight + MARKER_LIFT;
    this.pickupMarker.root.visible = ride.state === 'waitingForPickup' && this.world.session.phase !== 'menu';
    this.pickupMarker.root.position.set(pickup.x, lift, pickup.z);
    this.destinationMarker.root.visible = ride.state === 'onBoard';
    this.destinationMarker.root.position.set(dropoff.x, lift, dropoff.z);
    if (this.pickupMarker.root.visible) this.pickupMarker.update(time);
    if (this.destinationMarker.root.visible) this.destinationMarker.update(time);
  }
}
