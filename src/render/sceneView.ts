import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Scene,
} from 'three';
import type { GameConfig } from '../config/gameConfig';
import type { Building, LevelDefinition, LightAxis, Pose } from '../level/types';
import { lerpAngle } from '../sim/math2d';
import { lightColor, type LightRuntime } from '../sim/trafficLights';
import type { Vehicle } from '../sim/vehicle';
import type { World } from '../sim/world';
import { createInstancedVisual, createVisual, setFlash, type VisualKind } from './visualFactory';

const LIGHT_COLORS = { green: '#22ff55', amber: '#ffb000', red: '#ff2222' } as const;
const HEAD_SIZE = { width: 0.45, depth: 0.45, height: 1.1 };
const DESTINATION_COLUMN_HEIGHT = 30;

/** Collects flat ground-plane triangles (normals up) into one geometry. */
class FlatBuilder {
  private readonly pos: number[] = [];

  constructor(private readonly y: number) {}

  tri(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void {
    // Wind counter-clockwise seen from above so the normal faces +y.
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0;
    if (up) this.pos.push(ax, this.y, az, bx, this.y, bz, cx, this.y, cz);
    else this.pos.push(ax, this.y, az, cx, this.y, cz, bx, this.y, bz);
  }

  rect(x: number, z: number, width: number, depth: number, heading = 0): void {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const lx = (sx! * width) / 2;
      const lz = (sz! * depth) / 2;
      return [x + lx * c + lz * s, z - lx * s + lz * c] as const;
    });
    const [p0, p1, p2, p3] = pts as [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
    this.tri(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]);
    this.tri(p0[0], p0[1], p2[0], p2[1], p3[0], p3[1]);
  }

  arc(cx: number, cz: number, r0: number, r1: number, start: number, sweep: number, segments = 24): void {
    for (let i = 0; i < segments; i++) {
      const a = start + (sweep * i) / segments;
      const b = start + (sweep * (i + 1)) / segments;
      const p = (r: number, ang: number): [number, number] => [cx + Math.cos(ang) * r, cz + Math.sin(ang) * r];
      const [ax0, az0] = p(r0, a);
      const [ax1, az1] = p(r1, a);
      const [bx0, bz0] = p(r0, b);
      const [bx1, bz1] = p(r1, b);
      this.tri(ax0, az0, ax1, az1, bx1, bz1);
      this.tri(ax0, az0, bx1, bz1, bx0, bz0);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    const normals = new Float32Array(this.pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    return g;
  }
}

export interface BuildingEntry {
  def: Building;
  mesh: Mesh;
}

interface LightHead {
  mesh: Mesh;
  light: LightRuntime;
  axis: LightAxis;
}

/** Interpolated pose of a vehicle between the last two simulation steps. */
export function interpolatedPose(v: Vehicle, alpha: number): Pose {
  return {
    x: v.prevX + (v.x - v.prevX) * alpha,
    z: v.prevZ + (v.z - v.prevZ) * alpha,
    heading: lerpAngle(v.prevHeading, v.heading, alpha),
  };
}

/** Builds the static city from level data and keeps dynamic visuals in sync with the world. */
export class SceneView {
  readonly buildings: BuildingEntry[] = [];
  readonly taxiVisual: Object3D;
  private readonly aiVisuals = new Map<string, Object3D>();
  private readonly passengerVisuals = new Map<string, Mesh>();
  private readonly lightHeads: LightHead[] = [];
  private readonly pickupMarker: Object3D;
  private readonly destinationMarker: Object3D;

  constructor(private readonly scene: Scene, private readonly world: World, private readonly cfg: GameConfig) {
    const level = world.level;
    this.buildStatic(level);

    const t = cfg.taxi;
    this.taxiVisual = createVisual('taxi', { width: t.width, depth: t.length, height: t.height });
    scene.add(this.taxiVisual);

    for (const car of world.aiCars) {
      const dims = cfg.vehicles[car.kind === 'police' ? 'police' : 'civilian'];
      const visual = createVisual(car.kind as VisualKind, { width: dims.width, depth: dims.length, height: dims.height, color: car.color });
      this.aiVisuals.set(car.id, visual);
      scene.add(visual);
    }

    const zone = cfg.rides.triggerRadius * 2;
    this.pickupMarker = createVisual('spotMarker', { width: zone, depth: zone, height: 0.06 });
    this.destinationMarker = createVisual('destinationMarker', { width: zone, depth: zone, height: DESTINATION_COLUMN_HEIGHT });
    scene.add(this.pickupMarker, this.destinationMarker);

    const lightById = new Map(world.lights.map((l) => [l.id, l]));
    const poleHeight = cfg.obstacles.signalPole.height;
    for (const def of level.trafficLights) {
      for (const h of def.heads) {
        const mesh = createVisual('trafficLightHead', HEAD_SIZE) as Mesh;
        mesh.position.set(h.x, poleHeight - HEAD_SIZE.height, h.z);
        scene.add(mesh);
        this.lightHeads.push({ mesh, light: lightById.get(def.id)!, axis: h.axis });
      }
    }
  }

  private buildStatic(level: LevelDefinition): void {
    const b = level.bounds;
    const ground = new FlatBuilder(0);
    ground.rect((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.maxX - b.minX + 80, b.maxZ - b.minZ + 80);
    this.addFlat(ground, '#b4b2ad');

    const plaza = new FlatBuilder(0.02);
    const p = level.surface.plaza;
    plaza.rect(p.x, p.z, p.width, p.depth);
    this.addFlat(plaza, '#d6cdb8');

    const road = new FlatBuilder(0.03);
    for (const s of level.surface.straights) road.rect(s.x, s.z, s.width, s.depth);
    for (const a of level.surface.arcs) road.arc(a.centerX, a.centerZ, a.innerRadius, a.outerRadius, a.startAngle, Math.PI / 2);
    this.addFlat(road, '#3d4148');

    const marks = new FlatBuilder(0.05);
    for (const m of level.surface.markings) marks.rect(m.x, m.z, m.width, m.depth, m.heading);
    this.addFlat(marks, '#f2f2f2', false);

    for (const def of level.buildings) {
      const mesh = createVisual('building', { width: def.width, depth: def.depth, height: def.height, color: def.color }) as Mesh;
      mesh.position.set(def.x, 0, def.z);
      mesh.rotation.y = def.heading;
      this.scene.add(mesh);
      this.buildings.push({ def, mesh });
    }

    for (const kind of ['lamp', 'signalPole', 'planter'] as const) {
      const items = level.obstacles.filter((o) => o.kind === kind);
      if (items.length > 0) this.scene.add(createInstancedVisual(`obstacle:${kind}`, items));
    }

    const pc = this.cfg.vehicles.parked;
    this.scene.add(createInstancedVisual('parked', level.parkedCars.map((c) => ({ ...c, width: pc.width, depth: pc.length, height: pc.height }))));
  }

  private addFlat(builder: FlatBuilder, color: string, receiveShadow = true): void {
    const mesh = new Mesh(builder.build(), new MeshStandardMaterial({ color, roughness: 0.95, side: DoubleSide }));
    mesh.receiveShadow = receiveShadow;
    this.scene.add(mesh);
  }

  update(alpha: number, time: number): void {
    const w = this.world;
    const taxiPose = interpolatedPose(w.taxi, alpha);
    this.taxiVisual.position.set(taxiPose.x, 0, taxiPose.z);
    this.taxiVisual.rotation.y = taxiPose.heading;
    const cooldown = w.session.cooldown;
    setFlash(this.taxiVisual, cooldown > 0 && Math.floor(cooldown * this.cfg.feedback.flashHz * 2) % 2 === 0);

    for (const car of w.aiCars) {
      const pose = interpolatedPose(car, alpha);
      const visual = this.aiVisuals.get(car.id)!;
      visual.position.set(pose.x, 0, pose.z);
      visual.rotation.y = pose.heading;
    }

    for (const h of this.lightHeads) {
      const mat = h.mesh.material as MeshStandardMaterial;
      const color = LIGHT_COLORS[lightColor(h.light, h.axis, this.cfg)];
      mat.color.set(color);
      mat.emissive.set(color);
      mat.emissiveIntensity = 0.9;
    }

    this.updateRide();
    this.updatePassengers(time);
  }

  private updateRide(): void {
    const ride = this.world.ride;
    const pickup = this.world.spots.get(ride.pickupSpotId)!;
    const dropoff = this.world.spots.get(ride.dropoffSpotId)!;
    const waiting = ride.state === 'waitingForPickup';
    this.pickupMarker.visible = waiting && this.world.session.phase !== 'menu';
    this.pickupMarker.position.set(pickup.x, 0.04, pickup.z);
    this.destinationMarker.visible = ride.state === 'onBoard';
    this.destinationMarker.position.set(dropoff.x, 0.04, dropoff.z);
  }

  private updatePassengers(time: number): void {
    const alive = new Set<string>();
    const pc = this.cfg.passenger;
    for (const p of this.world.passengers) {
      alive.add(p.id);
      let mesh = this.passengerVisuals.get(p.id);
      if (!mesh) {
        mesh = createVisual('passenger', pc) as Mesh;
        this.passengerVisuals.set(p.id, mesh);
        this.scene.add(mesh);
      }
      const mat = mesh.material as MeshStandardMaterial;
      mesh.visible = p.state !== 'inTaxi';
      let y = 0;
      let opacity = 1;
      if (p.state === 'waiting') y = Math.abs(Math.sin(time * 6)) * 0.35; // "waving"
      if (p.state === 'alighting') {
        const t = p.stateTime / this.cfg.rides.alightingDuration;
        opacity = Math.min(1, (1 - t) / 0.4);
      }
      mat.opacity = opacity;
      mesh.position.set(p.x, y, p.z);
    }
    for (const [id, mesh] of this.passengerVisuals) {
      if (alive.has(id)) continue;
      this.scene.remove(mesh);
      (mesh.material as MeshStandardMaterial).dispose();
      this.passengerVisuals.delete(id);
    }
  }
}
