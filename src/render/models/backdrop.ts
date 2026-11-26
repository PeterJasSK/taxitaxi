import { seededRandom, seedFor } from '../../level/cityDecor';
import type { Bounds } from '../../level/types';
import { MeshBuilder, rgb } from './geometryKit';
import { BACKDROP, BACKDROP_ROOF } from './palette';

// Low-poly skyline outside the perimeter (unreachable): keeps the menu orbit and the chase view
// edges from showing an empty plane. Plain boxes; fog does the rest.

const GAP = 10;
const BAND = 85;
const CELL = 14;

export function buildBackdrop(bounds: Bounds): MeshBuilder {
  const b = new MeshBuilder();
  const rnd = seededRandom(seedFor('backdrop'));
  const inner = bounds.maxX + GAP;
  const outer = inner + BAND;
  const roof = rgb(BACKDROP_ROOF);
  for (let x = -outer; x < outer; x += CELL) {
    for (let z = -outer; z < outer; z += CELL) {
      const cx = x + CELL / 2;
      const cz = z + CELL / 2;
      const ring = Math.max(Math.abs(cx), Math.abs(cz));
      if (ring < inner + CELL / 2 || rnd() < 0.2) continue;
      const depthIn = (ring - inner) / BAND;
      const h = 10 + rnd() * 18 + depthIn * 25;
      const w = CELL - 2 - rnd() * 3;
      const d = CELL - 2 - rnd() * 3;
      b.box(cx, 0, cz, w, h, d, rgb(BACKDROP[Math.floor(rnd() * BACKDROP.length)]!), { topColor: roof });
      if (rnd() < 0.3) b.box(cx + (rnd() - 0.5) * 3, h, cz + (rnd() - 0.5) * 3, w * 0.4, 2 + rnd() * 3, d * 0.4, roof);
    }
  }
  return b;
}
