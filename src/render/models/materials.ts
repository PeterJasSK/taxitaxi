import { MeshBasicMaterial, MeshStandardMaterial, type Material, type Texture, type WebGLRenderer } from 'three';
import { createSignTexture } from './signAtlas';

// The small fixed material set every model shares. Clones exist only where an entity needs its
// own state: taxi flash, fading buildings, per-car brake lights / police bars, passengers.

export interface SharedMaterials {
  signTexture: Texture;
  /** Vertex-coloured, sign atlas as map (white everywhere except sign labels). */
  body: MeshStandardMaterial;
  /** Vertex-coloured car paint; `paint(color)` tints it per car. */
  paintBase: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  ground: MeshStandardMaterial;
}

let shared: SharedMaterials | null = null;
const paints = new Map<string, MeshStandardMaterial>();
const unlit = new Map<string, MeshBasicMaterial>();

export function materials(): SharedMaterials {
  if (!shared) {
    const signTexture = createSignTexture();
    shared = {
      signTexture,
      body: new MeshStandardMaterial({ vertexColors: true, map: signTexture, roughness: 0.85, metalness: 0 }),
      paintBase: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }),
      glass: new MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4 }),
      ground: new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    };
  }
  return shared;
}

/** Sharper signs at grazing angles. */
export function configureTextures(renderer: WebGLRenderer): void {
  const t = materials().signTexture;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
}

/** Shared car paint of one colour (multiplies the white paint vertex colours). */
export function paint(color: string): MeshStandardMaterial {
  let m = paints.get(color);
  if (!m) {
    m = materials().paintBase.clone();
    m.color.set(color);
    paints.set(color, m);
  }
  return m;
}

/** Shared unlit material (lit lenses, glows): not affected by tone mapping so it stays bright. */
export function unlitMaterial(color: string): MeshBasicMaterial {
  let m = unlit.get(color);
  if (!m) {
    m = new MeshBasicMaterial({ color, toneMapped: false });
    unlit.set(color, m);
  }
  return m;
}

/** Transparent variant used while a building / passenger fades. */
export function fadeClone<T extends Material>(m: T): T {
  const c = m.clone() as T;
  c.transparent = true;
  c.depthWrite = false;
  return c;
}
