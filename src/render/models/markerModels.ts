import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Shape,
  ShapeGeometry,
  type Texture,
} from 'three';

// Pick-up zone (pulsing ring) and destination (ring + rotating chevrons + tall beacon column).
// Unlit, translucent, no depth writes; colour coding matches the compass.

const RING_WIDTH = 0.35;
const BEACON_RADIUS = 1.0;

function translucent(color: string, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: DoubleSide });
}

function flat<T extends RingGeometry | CircleGeometry | ShapeGeometry>(g: T): T {
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Vertical gradient: opaque at the bottom, transparent at the top (texture flipY: v = 1 is the top). */
function beaconTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0.9)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new CanvasTexture(canvas);
}

export interface MarkerParts {
  root: Group;
  update(time: number): void;
}

export function buildPickupMarker(radius: number, color: string, pulseHz: number): MarkerParts {
  const root = new Group();
  const ringMat = translucent(color, 0.85);
  const discMat = translucent(color, 0.18);
  const ring = new Mesh(flat(new RingGeometry(radius - RING_WIDTH, radius, 48)), ringMat);
  const disc = new Mesh(flat(new CircleGeometry(radius - RING_WIDTH, 48)), discMat);
  ring.renderOrder = disc.renderOrder = 5;
  root.add(disc, ring);
  return {
    root,
    update(time: number) {
      const pulse = 0.5 + 0.5 * Math.sin(time * pulseHz * Math.PI * 2);
      ring.scale.setScalar(1 + 0.05 * pulse);
      ringMat.opacity = 0.55 + 0.4 * pulse;
      discMat.opacity = 0.1 + 0.12 * pulse;
    },
  };
}

export function buildDestinationMarker(radius: number, color: string, beaconHeight: number, pulseHz: number): MarkerParts {
  const pickup = buildPickupMarker(radius, color, pulseHz);
  const root = pickup.root;

  const chevrons = new Group();
  const chevronMat = translucent(color, 0.95);
  const shape = new Shape();
  shape.moveTo(-0.9, 0.5);
  shape.lineTo(0, -0.4);
  shape.lineTo(0.9, 0.5);
  shape.lineTo(0.9, 0.05);
  shape.lineTo(0, -0.85);
  shape.lineTo(-0.9, 0.05);
  shape.closePath();
  const chevronGeo = flat(new ShapeGeometry(shape));
  for (let i = 0; i < 4; i++) {
    const c = new Mesh(chevronGeo, chevronMat);
    const a = (i * Math.PI) / 2;
    // Point toward the centre: the shape tip is local +z after flattening.
    c.position.set(Math.sin(a) * (radius + 1.1), 0.01, Math.cos(a) * (radius + 1.1));
    c.rotation.y = a + Math.PI;
    c.renderOrder = 5;
    chevrons.add(c);
  }
  root.add(chevrons);

  const beaconMat = new MeshBasicMaterial({
    color,
    map: beaconTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const beacon = new Mesh(new CylinderGeometry(BEACON_RADIUS, BEACON_RADIUS * 1.15, beaconHeight, 20, 1, true).translate(0, beaconHeight / 2, 0), beaconMat);
  beacon.renderOrder = 6;
  root.add(beacon);

  return {
    root,
    update(time: number) {
      pickup.update(time);
      chevrons.rotation.y = time * 0.8;
      const bob = 0.5 + 0.5 * Math.sin(time * pulseHz * Math.PI * 2);
      chevrons.scale.setScalar(0.95 + 0.1 * bob);
      beaconMat.opacity = 0.75 + 0.25 * bob;
    },
  };
}
