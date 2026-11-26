import { DoubleSide, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, type Scene } from 'three';
import type { GameConfig, QualityTier } from '../config/gameConfig';
import type { Building, CityDecor, Pose } from '../level/types';
import { lerpAngle } from '../sim/math2d';
import { lightColor } from '../sim/trafficLights';
import type { Vehicle } from '../sim/vehicle';
import type { World } from '../sim/world';
import { BlobShadows } from './blobShadows';
import { coffeeRingMaterial } from './models/coffeeModel';
import { COFFEE } from './models/palette';
import { PassengerView } from './passengerView';
import { RiderView } from './riderView';
import { VehicleAnimator } from './vehicleAnimator';
import {
  createBuildingVisual,
  createCityStatic,
  createCoffeeVisual,
  createDestinationMarker,
  createPickupMarker,
  createVehicleVisual,
  type BuildingVisual,
  type CoffeeVisual,
  type MarkerVisual,
  type TrafficLightVisual,
  type VehicleVisual,
} from './visualFactory';

const MARKER_LIFT = 0.03;
const BLOB_LIFT = 0.02;
const LIGHT_AXES = ['ns', 'ew'] as const;
const TRAIL_LENGTH = 3.2;
const TRAIL_OPACITY = 0.75;

export interface BuildingEntry {
  def: Building;
  visual: BuildingVisual;
  /** Underside of the fade box: 0 for buildings, the clearance for tunnel bridges. */
  yMin: number;
}

/** Interpolated pose of a vehicle between the last two simulation steps (written into `out`). */
export function interpolatedPose(v: Vehicle, alpha: number, out: Pose = { x: 0, z: 0, heading: 0 }): Pose {
  out.x = v.prevX + (v.x - v.prevX) * alpha;
  out.z = v.prevZ + (v.z - v.prevZ) * alpha;
  out.heading = lerpAngle(v.prevHeading, v.heading, alpha);
  return out;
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
  private readonly riders: RiderView;
  private readonly animator: VehicleAnimator;
  private readonly blobs: BlobShadows | null;
  private readonly coffee = new Map<string, CoffeeVisual>();
  private readonly trailMaterial: MeshBasicMaterial;
  private readonly trail: Object3D[] = [];
  private readonly pose: Pose = { x: 0, z: 0, heading: 0 };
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
      this.buildings.push({ def, visual, yMin: 0 });
    }
    for (const tunnel of decor.tunnels) {
      const visual = createBuildingVisual(tunnel.def, tunnel.decor, cfg, tier, tunnel.yMin);
      scene.add(visual.root);
      this.buildings.push({ def: tunnel.def, visual, yMin: tunnel.yMin });
    }

    const t = cfg.taxi;
    this.taxiVisual = createVehicleVisual('taxi', world.taxi.id, '', { length: t.length, width: t.width, height: t.height }, cfg, tier);
    scene.add(this.taxiVisual.root);

    // Coffee boost: two glowing streaks trailing from the rear wheels.
    this.trailMaterial = new MeshBasicMaterial({ color: COFFEE.trail, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: DoubleSide });
    const trailGeo = new PlaneGeometry(0.35, TRAIL_LENGTH).rotateX(-Math.PI / 2).translate(0, 0.12, -t.length / 2 - TRAIL_LENGTH / 2);
    for (const side of [-1, 1]) {
      const streak = new Mesh(trailGeo, this.trailMaterial);
      streak.position.x = side * (t.width / 2 - 0.3);
      streak.visible = false;
      streak.renderOrder = 6;
      this.taxiVisual.root.add(streak);
      this.trail.push(streak);
    }

    for (const spot of level.coffeeSpots) {
      const visual = createCoffeeVisual(cfg);
      // On the sidewalk / plaza height so the ring is never hidden under a raised surface.
      visual.root.position.set(spot.x, cfg.visuals.sidewalkHeight + MARKER_LIFT, spot.z);
      visual.root.visible = false;
      scene.add(visual.root);
      this.coffee.set(spot.id, visual);
    }

    for (const car of world.aiCars) {
      const kind = car.kind === 'police' ? 'police' : 'civilian';
      const visual = createVehicleVisual(kind, car.id, car.color, cfg.vehicles[kind], cfg, tier);
      this.aiVisuals.set(car.id, visual);
      scene.add(visual.root);
    }

    this.pickupMarker = createPickupMarker(cfg);
    this.destinationMarker = createDestinationMarker(cfg);
    scene.add(this.pickupMarker.root, this.destinationMarker.root);

    this.riders = new RiderView(this.taxiVisual.root, scene, cfg);
    this.passengers = new PassengerView(scene, world, cfg, this.riders);
    this.animator = new VehicleAnimator(cfg);
    const blobCapacity = 1 + world.aiCars.length + world.parkedCars.length + cfg.visuals.passengerPoolSize;
    this.blobs = tier.blobShadows ? new BlobShadows(scene, blobCapacity) : null;
  }

  /**
   * GPU pre-warm: temporarily shows every hidden visual (markers, pooled passengers, coffee cups,
   * trail, effects), puts every building and bridge in its faded state, and disables frustum
   * culling, so one `compile` + one real render builds every program, uploads every buffer and
   * initialises every material before play. Returns a function that restores the scene.
   */
  prepareWarmUp(): () => void {
    const hidden: Object3D[] = [];
    const culled: Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
      if (o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
    });
    for (const b of this.buildings) b.visual.setOpacity(0.5);
    this.trailMaterial.opacity = 0.5;
    return () => {
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
      for (const b of this.buildings) b.visual.setOpacity(1);
      this.trailMaterial.opacity = 0;
    };
  }

  /** Taxi collision (for the riders' reactions). */
  crash(impactSpeed: number): void {
    this.riders.crash(impactSpeed);
  }

  update(alpha: number, time: number): void {
    const dt = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    const w = this.world;
    this.blobs?.begin();

    this.syncVehicle(w.taxi, this.taxiVisual, alpha, dt, time);
    this.riders.update(w, dt, time);
    const cooldown = w.session.cooldown;
    this.taxiVisual.setFlash(cooldown > 0 && Math.floor(cooldown * this.cfg.feedback.flashHz * 2) % 2 === 0);
    for (const car of w.aiCars) this.syncVehicle(car, this.aiVisuals.get(car.id)!, alpha, dt, time);
    if (this.blobs) {
      for (const car of w.parkedCars) this.blobs.add(car.x, BLOB_LIFT, car.z, car.heading, car.halfWidth * 2, car.halfLength * 2);
    }

    for (const light of w.lights) {
      for (const axis of LIGHT_AXES) this.lights.setState(light.id, axis, lightColor(light, axis, this.cfg));
    }

    this.updateRide(time);
    this.updateCoffee(time);
    this.updateTrail();
    this.passengers.update(time);
    if (this.blobs) {
      const p = this.cfg.passenger;
      for (const pass of this.passengers.visible) this.blobs.add(pass.x, this.cfg.visuals.sidewalkHeight + BLOB_LIFT, pass.z, 0, p.width, p.depth);
      this.blobs.end();
    }
  }

  private syncVehicle(v: Vehicle, visual: VehicleVisual, alpha: number, dt: number, time: number): void {
    const pose = interpolatedPose(v, alpha, this.pose);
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

  private updateCoffee(time: number): void {
    const show = this.world.session.phase !== 'menu';
    for (const v of this.coffee.values()) v.root.visible = false;
    let i = 0;
    for (const cup of this.world.coffee.cups) {
      const v = this.coffee.get(cup.spotId);
      if (!v || !cup.active || !show) continue;
      v.root.visible = true;
      v.update(time, i++ * 1.7);
    }
    const ring = coffeeRingMaterial();
    if (ring) ring.opacity = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(time * this.cfg.visuals.markerPulseHz * Math.PI * 2));
  }

  /** Boost streaks: visible while boosted, fading out over the last second. */
  private updateTrail(): void {
    const left = this.world.taxi.taxi!.boostTime;
    const on = left > 0 && this.world.session.phase !== 'menu';
    for (const s of this.trail) s.visible = on;
    if (on) this.trailMaterial.opacity = TRAIL_OPACITY * Math.min(1, left) * Math.min(1, Math.abs(this.world.taxi.speed) / 6);
  }
}
