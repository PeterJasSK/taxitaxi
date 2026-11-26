import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type Scene,
  BoxGeometry,
} from 'three';
import type { GameConfig } from '../config/gameConfig';
import { obbCorners, type Obb } from '../sim/math2d';
import { lightColor } from '../sim/trafficLights';
import { vehicleObb } from '../sim/vehicle';
import type { World } from '../sim/world';

const STATIC_Y = 0.3;
const DYNAMIC_Y = 1.0;
const LIGHT_DEBUG_COLORS = { green: '#00ff44', amber: '#ffaa00', red: '#ff0000' } as const;

function pushObb(out: number[], obb: Obb, y: number): void {
  const c = obbCorners(obb);
  for (let i = 0; i < 4; i++) {
    const a = c[i]!;
    const b = c[(i + 1) % 4]!;
    out.push(a.x, y, a.z, b.x, y, b.z);
  }
}

/** Debug overlay geometry: hitboxes, routes, stop lines (coloured by light), spots, current target. */
export class DebugDraw {
  readonly group = new Group();
  private readonly dynamicLines: LineSegments;
  private readonly stopMarkers: { mesh: Mesh; lightId: string; axis: 'ns' | 'ew' }[] = [];
  private readonly pickupHighlight: Mesh;
  private readonly dropoffHighlight: Mesh;

  constructor(scene: Scene, private readonly world: World, private readonly cfg: GameConfig) {
    const level = world.level;
    const statics: number[] = [];
    for (const c of world.staticColliders) pushObb(statics, c.obb, STATIC_Y);
    this.group.add(this.lines(statics, '#00e5ff'));

    for (const route of level.routes) {
      const pts = route.points.flatMap((p) => [p.x, 0.25, p.z]);
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pts, 3));
      this.group.add(new LineLoop(g, new LineBasicMaterial({ color: '#ffe600', depthTest: false })));
      for (const sl of route.stopLines) {
        const mesh = new Mesh(new BoxGeometry(3.2, 0.1, 0.5), new MeshBasicMaterial({ color: '#ffffff', depthTest: false }));
        mesh.position.set(sl.x, 0.3, sl.z);
        mesh.rotation.y = sl.heading;
        this.group.add(mesh);
        this.stopMarkers.push({ mesh, lightId: sl.lightId, axis: sl.axis });
      }
    }

    const spotLines: number[] = [];
    const r = cfg.rides.triggerRadius;
    for (const s of level.spots) {
      pushObb(spotLines, { x: s.x, z: s.z, heading: s.heading, halfLength: 1.5, halfWidth: 1.0 }, 0.3);
      pushObb(spotLines, { x: s.passengerX, z: s.passengerZ, heading: 0, halfLength: 0.4, halfWidth: 0.4 }, 0.3);
    }
    this.group.add(this.lines(spotLines, '#ffffff'));

    // Coffee spots (trigger radius as a square) and passage outlines.
    const coffeeLines: number[] = [];
    const cr = cfg.coffee.triggerRadius;
    for (const c of level.coffeeSpots) pushObb(coffeeLines, { x: c.x, z: c.z, heading: 0, halfLength: cr, halfWidth: cr }, 0.35);
    this.group.add(this.lines(coffeeLines, '#c47a3a'));
    const passageLines: number[] = [];
    for (const p of level.passages) {
      const halfLength = p.axis === 'z' ? p.length / 2 : p.width / 2;
      const halfWidth = p.axis === 'z' ? p.width / 2 : p.length / 2;
      pushObb(passageLines, { x: p.x, z: p.z, heading: 0, halfLength, halfWidth }, 0.4);
    }
    this.group.add(this.lines(passageLines, '#ff5fd2'));

    const highlight = (color: string): Mesh => {
      const m = new Mesh(new BoxGeometry(r * 2, 0.1, r * 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthTest: false }));
      this.group.add(m);
      return m;
    };
    this.pickupHighlight = highlight('#00ff66');
    this.dropoffHighlight = highlight('#ff8800');

    const dyn = new BufferGeometry();
    const count = (world.aiCars.length + 1) * 8;
    const attr = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    attr.setUsage(DynamicDrawUsage);
    dyn.setAttribute('position', attr);
    this.dynamicLines = new LineSegments(dyn, new LineBasicMaterial({ color: '#ff00ff', depthTest: false }));
    this.dynamicLines.frustumCulled = false;
    this.group.add(this.dynamicLines);

    this.group.traverse((o) => (o.renderOrder = 998));
    this.group.visible = false;
    scene.add(this.group);
  }

  private lines(positions: number[], color: string): LineSegments {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    return new LineSegments(g, new LineBasicMaterial({ color, depthTest: false }));
  }

  get visible(): boolean {
    return this.group.visible;
  }

  set visible(v: boolean) {
    this.group.visible = v;
  }

  update(): void {
    if (!this.group.visible) return;
    const w = this.world;
    const out: number[] = [];
    for (const v of [w.taxi, ...w.aiCars]) pushObb(out, vehicleObb(v), DYNAMIC_Y);
    const attr = this.dynamicLines.geometry.getAttribute('position') as Float32BufferAttribute;
    (attr.array as Float32Array).set(out);
    attr.needsUpdate = true;

    const lightById = new Map(w.lights.map((l) => [l.id, l]));
    for (const m of this.stopMarkers) {
      (m.mesh.material as MeshBasicMaterial).color.set(LIGHT_DEBUG_COLORS[lightColor(lightById.get(m.lightId)!, m.axis, this.cfg)]);
    }

    const pickup = w.spots.get(w.ride.pickupSpotId)!;
    const dropoff = w.spots.get(w.ride.dropoffSpotId)!;
    this.pickupHighlight.position.set(pickup.x, 0.35, pickup.z);
    this.dropoffHighlight.position.set(dropoff.x, 0.35, dropoff.z);
  }
}
