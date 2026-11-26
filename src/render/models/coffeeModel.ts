import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { MeshBuilder, rgb } from './geometryKit';
import { materials } from './materials';
import { COFFEE } from './palette';

// Takeaway coffee cup (cup, sleeve, lid, steam wisps) floating over a soft glowing ground ring.
// Built once per coffee spot at startup; the render layer spins, bobs and hides it.

const CUP_HEIGHT = 0.8;
const CUP_LIFT = 0.45;
/** The cup is drawn oversized so it reads from the high chase camera. */
const CUP_SCALE = 1.8;
const RING_RADIUS = 1.6;

let cupGeometry: ReturnType<MeshBuilder['build']> | null = null;
let steamGeometry: ReturnType<MeshBuilder['build']> | null = null;
let ringGeometry: RingGeometry | null = null;
let discGeometry: CircleGeometry | null = null;
let ringMaterial: MeshBasicMaterial | null = null;
let discMaterial: MeshBasicMaterial | null = null;
let steamMaterial: MeshBasicMaterial | null = null;

function sharedParts(): void {
  if (cupGeometry) return;
  const cup = new MeshBuilder();
  const h = CUP_HEIGHT;
  cup.cylinder(0, 0, 0, 0.22, 0.3, h * 0.82, 12, rgb(COFFEE.cup), rgb(COFFEE.lid));
  cup.cylinder(0, h * 0.25, 0, 0.255, 0.28, h * 0.32, 12, rgb(COFFEE.sleeve));
  cup.cylinder(0, h * 0.82, 0, 0.32, 0.3, 0.08, 12, rgb(COFFEE.lid));
  cup.cylinder(0, h * 0.82 + 0.08, 0, 0.27, 0.2, 0.07, 12, rgb(COFFEE.lid));
  cupGeometry = cup.build();

  const steam = new MeshBuilder();
  const white = rgb(COFFEE.steam);
  steam.blob(0.05, h + 0.22, 0, 0.09, 0.13, 0.09, white, 3, 6);
  steam.blob(-0.06, h + 0.42, 0.03, 0.08, 0.12, 0.08, white, 3, 6);
  steam.blob(0.04, h + 0.6, -0.02, 0.06, 0.1, 0.06, white, 3, 6);
  steamGeometry = steam.build();

  ringGeometry = new RingGeometry(RING_RADIUS - 0.25, RING_RADIUS, 32).rotateX(-Math.PI / 2);
  discGeometry = new CircleGeometry(RING_RADIUS - 0.25, 32).rotateX(-Math.PI / 2);
  const glow = { transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide } as const;
  ringMaterial = new MeshBasicMaterial({ color: COFFEE.ring, opacity: 0.8, ...glow });
  discMaterial = new MeshBasicMaterial({ color: COFFEE.ring, opacity: 0.15, ...glow });
  steamMaterial = new MeshBasicMaterial({ color: COFFEE.steam, transparent: true, opacity: 0.55, depthWrite: false });
}

export interface CoffeeParts {
  root: Group;
  /** Spinning / bobbing part (cup + steam). */
  cup: Group;
}

export function buildCoffeeCup(): CoffeeParts {
  sharedParts();
  const root = new Group();
  const cup = new Group();
  const cupMesh = new Mesh(cupGeometry!, materials().body);
  cupMesh.castShadow = true;
  cup.add(cupMesh, new Mesh(steamGeometry!, steamMaterial!));
  cup.position.y = CUP_LIFT;
  cup.scale.setScalar(CUP_SCALE);
  const ring = new Mesh(ringGeometry!, ringMaterial!);
  const disc = new Mesh(discGeometry!, discMaterial!);
  ring.renderOrder = disc.renderOrder = 5;
  root.add(disc, ring, cup);
  return { root, cup };
}

/** Shared ring material (pulsed once per frame for all cups). */
export function coffeeRingMaterial(): MeshBasicMaterial | null {
  return ringMaterial;
}

export { CUP_LIFT };
