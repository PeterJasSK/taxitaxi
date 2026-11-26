import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import type { UvRect } from './geometryKit';

// One shared canvas texture holds every sign label (generic English words, no brands).
// Cell 0 is solid white: every non-sign vertex samples it, so the body material can carry the
// atlas as its map without tinting anything else.

const COLS = 4;
const ROWS = 8;
const CELL_W = 256;
const CELL_H = 64;

/** [text, background, text colour] */
const LABELS: Array<[string, string, string]> = [
  ['TAXI', '#1b1b1b', '#ffd21a'],
  ['POLICE', '#1d2f5c', '#ffffff'],
  ['HOTEL', '#7a1f2b', '#f6e7c1'],
  ['CAFE', '#3b2a20', '#f3d9b1'],
  ['PIZZA', '#c0392b', '#ffffff'],
  ['BAKERY', '#f3e2c0', '#8a4b20'],
  ['BOOKS', '#1f3b5c', '#f1e6cf'],
  ['FLOWERS', '#2f7d4f', '#ffffff'],
  ['BANK', '#20303f', '#e8d38a'],
  ['BAR', '#121212', '#ff5aa5'],
  ['DELI', '#f6f1e6', '#b03a2e'],
  ['SHOES', '#5c3b7a', '#ffffff'],
  ['GROCER', '#3e8e41', '#fff7d6'],
  ['PHARMACY', '#ffffff', '#1e8a3c'],
  ['SUSHI', '#1a1a1a', '#ff6b4a'],
  ['BURGERS', '#e0a521', '#4a2412'],
  ['FASHION', '#111111', '#ffffff'],
  ['GYM', '#ff6a13', '#1b1b1b'],
  ['CINEMA', '#5a0f1f', '#ffd21a'],
  ['TOYS', '#2f5fa8', '#ffe14a'],
  ['MUSIC', '#2b2b2b', '#4ad3ff'],
  ['BARBER', '#f6f1e6', '#c0392b'],
  ['ICE CREAM', '#ffb6d5', '#5a2a3a'],
  ['MARKET', '#8a5a36', '#fff3d6'],
  ['NOODLES', '#b3261e', '#ffe9a8'],
  ['OPTICIAN', '#e8eef2', '#1f3b5c'],
  ['DINER', '#1f8a8a', '#ffffff'],
  ['TEA', '#506b3a', '#f6f1e6'],
  ['NEWS', '#f6f1e6', '#202020'],
  ['LAUNDRY', '#a7c9dc', '#1f3b5c'],
  ['TICKETS', '#e06a2c', '#ffffff'],
];

/** Labels used for shop signs (everything except the vehicle / hotel words). */
export const SHOP_LABELS = LABELS.map(([t]) => t).filter((t) => t !== 'TAXI' && t !== 'POLICE' && t !== 'HOTEL');

const labelIndex = new Map(LABELS.map(([t], i) => [t, i + 1]));

/** uv rectangle of a label (texture uses flipY: v = 1 is the top row of the canvas). */
export function signUv(label: string): UvRect {
  const cell = labelIndex.get(label) ?? 0;
  const col = cell % COLS;
  const row = Math.floor(cell / COLS);
  const inset = 2 / (COLS * CELL_W);
  return {
    u0: col / COLS + inset,
    u1: (col + 1) / COLS - inset,
    v0: 1 - (row + 1) / ROWS + inset,
    v1: 1 - row / ROWS - inset,
  };
}

export function createSignTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL_W;
  canvas.height = ROWS * CELL_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  LABELS.forEach(([text, bg, fg], i) => {
    const cell = i + 1;
    const x = (cell % COLS) * CELL_W;
    const y = Math.floor(cell / COLS) * CELL_H;
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, CELL_W, CELL_H);
    ctx.fillStyle = fg;
    let size = 44;
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    while (ctx.measureText(text).width > CELL_W - 24 && size > 20) {
      size -= 2;
      ctx.font = `800 ${size}px system-ui, sans-serif`;
    }
    ctx.fillText(text, x + CELL_W / 2, y + CELL_H / 2 + 2);
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
