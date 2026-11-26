import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';

// RenderBinding: the single place that turns an entity kind into a visual. F1 draws boxes sized
// exactly like each hitbox / footprint; F2 swaps this implementation for models.

export type VisualKind =
  | 'taxi'
  | 'civilian'
  | 'police'
  | 'parked'
  | 'passenger'
  | 'building'
  | 'obstacle:lamp'
  | 'obstacle:signalPole'
  | 'obstacle:planter'
  | 'spotMarker'
  | 'destinationMarker'
  | 'trafficLightHead';

/** width = local x, depth = local z (forward), height = y. */
export interface VisualOptions {
  width: number;
  depth: number;
  height: number;
  color?: string;
}

export interface InstanceItem extends VisualOptions {
  x: number;
  z: number;
  heading: number;
}

// Unit cube with its base on y = 0, scaled per mesh.
const unitBox = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const sharedMaterials = new Map<string, MeshStandardMaterial>();

function shared(color: string): MeshStandardMaterial {
  let m = sharedMaterials.get(color);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: 0.85 });
    sharedMaterials.set(color, m);
  }
  return m;
}

function box(w: number, h: number, d: number, material: MeshStandardMaterial, y = 0, z = 0): Mesh {
  const mesh = new Mesh(unitBox, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(0, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Car = lower body over the full footprint + a darker cabin set back from the front. */
function car(o: VisualOptions, body: MeshStandardMaterial, cabin: MeshStandardMaterial): Group {
  const g = new Group();
  const bodyH = o.height * 0.55;
  g.add(box(o.width, bodyH, o.depth, body));
  g.add(box(o.width * 0.88, o.height - bodyH, o.depth * 0.5, cabin, bodyH, -o.depth * 0.06));
  return g;
}

const DEFAULT_COLORS: Partial<Record<VisualKind, string>> = {
  passenger: '#ff3fa4',
  'obstacle:lamp': '#3b3f45',
  'obstacle:signalPole': '#2c2f33',
  'obstacle:planter': '#4f8a3c',
  spotMarker: '#36d66b',
  destinationMarker: '#ff8a1f',
};

export function createVisual(kind: VisualKind, o: VisualOptions): Object3D {
  const color = o.color ?? DEFAULT_COLORS[kind] ?? '#cccccc';
  switch (kind) {
    case 'taxi': {
      // Own materials so the cooldown flash only affects the taxi.
      const g = car(o, new MeshStandardMaterial({ color: '#f2c200', roughness: 0.6 }), new MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.4 }));
      g.add(box(0.7, 0.3, 0.35, new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe680', emissiveIntensity: 0.4 }), o.height, -o.depth * 0.06));
      return g;
    }
    case 'civilian':
      return car(o, shared(color), shared('#30343a'));
    case 'police': {
      const g = car(o, shared('#f4f6f8'), shared('#1b2a4a'));
      for (const [lightColor, side] of [['#ff2020', -1], ['#2060ff', 1]] as const) {
        const bar = box(o.width * 0.4, 0.22, 0.35, new MeshStandardMaterial({ color: lightColor, emissive: lightColor, emissiveIntensity: 1 }), o.height, -o.depth * 0.06);
        bar.position.x = side * o.width * 0.2;
        g.add(bar);
      }
      return g;
    }
    case 'passenger':
      return box(o.width, o.height, o.depth, new MeshStandardMaterial({ color, roughness: 0.7, transparent: true }));
    case 'building':
      // Own material so the building can fade on its own.
      return box(o.width, o.height, o.depth, new MeshStandardMaterial({ color, roughness: 0.9 }));
    case 'spotMarker': {
      const m = box(o.width, o.height, o.depth, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, transparent: true, opacity: 0.35, depthWrite: false }));
      m.castShadow = false;
      return m;
    }
    case 'destinationMarker': {
      const mat = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.4, depthWrite: false });
      const g = new Group();
      const zone = box(o.width, 0.05, o.depth, mat);
      const column = box(0.8, o.height, 0.8, mat);
      zone.castShadow = column.castShadow = false;
      g.add(zone, column);
      return g;
    }
    case 'trafficLightHead':
      return box(o.width, o.height, o.depth, new MeshStandardMaterial({ color: '#222222', emissive: '#000000', roughness: 0.5 }));
    default:
      return box(o.width, o.height, o.depth, shared(color));
  }
}

/** One draw call for many identical-kind static boxes (lamps, poles, planters, parked cars). */
export function createInstancedVisual(kind: VisualKind, items: InstanceItem[]): InstancedMesh {
  const defaultColor = DEFAULT_COLORS[kind] ?? '#cccccc';
  const mesh = new InstancedMesh(unitBox, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }), items.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const c = new Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.heading);
    m.compose(new Vector3(it.x, 0, it.z), q, new Vector3(it.width, it.height, it.depth));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(it.color ?? defaultColor));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Cooldown flash: turns every material of a visual bright white, or restores its own emissive. */
export function setFlash(visual: Object3D, on: boolean): void {
  visual.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return;
    const mat = o.material;
    if (!mat.userData.baseEmissive) {
      mat.userData.baseEmissive = mat.emissive.clone();
      mat.userData.baseIntensity = mat.emissiveIntensity;
    }
    if (on) {
      mat.emissive.set('#ffffff');
      mat.emissiveIntensity = 0.9;
    } else {
      mat.emissive.copy(mat.userData.baseEmissive as Color);
      mat.emissiveIntensity = mat.userData.baseIntensity as number;
    }
  });
}
