import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  type Scene,
  type Texture,
} from 'three';
import type { GameConfig } from '../config/gameConfig';

const GRAVITY = 12;
const SPARK_HEIGHT = 0.8;
const SPARK_POOL = 360;
const POLICE_POOL = 360;
/** Streak length = velocity × this (seconds of travel the tail lags behind). */
const STREAK_TIME = 0.045;
const GLOW_POOL = 4;
const GLOW_DURATION = 0.18;
const GLOW_SIZE = 2.6;
const SMOKE_POOL = 12;
const SMOKE_DURATION = 0.9;
const SMOKE_PUFFS = 3;

const COFFEE_SPARKS = 24;

function setRgb(out: Float32Array, o: number, r: number, g: number, b: number): void {
  out[o] = r;
  out[o + 1] = g;
  out[o + 2] = b;
}
const sparkColor = (_n: number, out: Float32Array, o: number): void => setRgb(out, o, 1, 0.72 + Math.random() * 0.22, 0.22 + Math.random() * 0.3);
const policeColor = (n: number, out: Float32Array, o: number): void => {
  const pick = n % 3;
  if (pick === 0) setRgb(out, o, 1, 0.15, 0.15);
  else if (pick === 1) setRgb(out, o, 0.2, 0.4, 1);
  else setRgb(out, o, 1, 1, 1);
};
const coffeeColor = (n: number, out: Float32Array, o: number): void => {
  if (n % 2 === 0) setRgb(out, o, 1, 0.78, 0.35);
  else setRgb(out, o, 1, 0.95, 0.85);
};

function radialTexture(stops: Array<[number, string]>): Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

/**
 * Ring buffer of sparks: bright screen-sized heads (Points) plus velocity-stretched streak
 * tails (LineSegments). Allocated once; a spark is dead when its alpha is 0.
 */
class SparkPool {
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly linePos: Float32Array;
  private readonly lineCol: Float32Array;
  private readonly vel: Float32Array;
  private readonly rgb: Float32Array;
  private readonly age: Float32Array;
  private readonly points: Points;
  private readonly lines: LineSegments;
  private next = 0;
  /** True while any spark was alive last update (buffers need one more upload to clear). */
  private dirty = false;

  constructor(scene: Scene, private readonly size: number, pointSize: number, texture: Texture) {
    this.pos = new Float32Array(size * 3);
    this.col = new Float32Array(size * 4);
    this.linePos = new Float32Array(size * 6);
    this.lineCol = new Float32Array(size * 8);
    this.vel = new Float32Array(size * 3);
    this.rgb = new Float32Array(size * 3);
    this.age = new Float32Array(size).fill(Infinity);

    // BufferAttribute wraps the arrays (no copy), so writes below reach the GPU buffers.
    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(this.pos, 3));
    pg.setAttribute('color', new BufferAttribute(this.col, 4));
    this.points = new Points(pg, new PointsMaterial({
      size: pointSize,
      sizeAttenuation: false,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
    const lg = new BufferGeometry();
    lg.setAttribute('position', new BufferAttribute(this.linePos, 3));
    lg.setAttribute('color', new BufferAttribute(this.lineCol, 4));
    this.lines = new LineSegments(lg, new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
    for (const o of [this.points, this.lines]) {
      o.renderOrder = 999;
      o.frustumCulled = false;
      scene.add(o);
    }
  }

  /** `color(n, out, offset)` writes spark n's rgb into out[offset..offset + 2]. */
  spawn(x: number, z: number, count: number, speedScale: number, color: (n: number, out: Float32Array, offset: number) => void): void {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.size;
      const ang = Math.random() * Math.PI * 2;
      const horizontal = (3 + Math.random() * 6) * speedScale;
      const p = i * 3;
      this.pos[p] = x;
      this.pos[p + 1] = SPARK_HEIGHT;
      this.pos[p + 2] = z;
      this.vel[p] = Math.cos(ang) * horizontal;
      this.vel[p + 1] = (2 + Math.random() * 5) * speedScale;
      this.vel[p + 2] = Math.sin(ang) * horizontal;
      color(n, this.rgb, p);
      this.age[i] = 0;
    }
  }

  update(dt: number, duration: number): void {
    const { pos, vel, col, linePos, lineCol, rgb, age } = this;
    let alive = false;
    for (let i = 0; i < this.size; i++) {
      const p = i * 3;
      const c = i * 4;
      if (age[i]! >= duration) {
        col[c + 3] = 0;
        lineCol[i * 8 + 3] = lineCol[i * 8 + 7] = 0;
        continue;
      }
      alive = true;
      age[i] = age[i]! + dt;
      vel[p + 1] = vel[p + 1]! - GRAVITY * dt;
      pos[p] = pos[p]! + vel[p]! * dt;
      pos[p + 1] = Math.max(0.05, pos[p + 1]! + vel[p + 1]! * dt);
      pos[p + 2] = pos[p + 2]! + vel[p + 2]! * dt;
      // Full brightness for the first half, then fade out.
      const alpha = Math.max(0, Math.min(1, 2 * (1 - age[i]! / duration)));
      col[c] = rgb[p]!;
      col[c + 1] = rgb[p + 1]!;
      col[c + 2] = rgb[p + 2]!;
      col[c + 3] = alpha;
      const l = i * 6;
      linePos[l] = pos[p]!;
      linePos[l + 1] = pos[p + 1]!;
      linePos[l + 2] = pos[p + 2]!;
      linePos[l + 3] = pos[p]! - vel[p]! * STREAK_TIME;
      linePos[l + 4] = pos[p + 1]! - vel[p + 1]! * STREAK_TIME;
      linePos[l + 5] = pos[p + 2]! - vel[p + 2]! * STREAK_TIME;
      const lc = i * 8;
      lineCol[lc] = rgb[p]!;
      lineCol[lc + 1] = rgb[p + 1]!;
      lineCol[lc + 2] = rgb[p + 2]!;
      lineCol[lc + 3] = alpha;
      lineCol[lc + 4] = rgb[p]!;
      lineCol[lc + 5] = rgb[p + 1]! * 0.6;
      lineCol[lc + 6] = rgb[p + 2]! * 0.3;
      lineCol[lc + 7] = 0;
    }
    // Upload only while sparks live (plus one frame to clear the last ones).
    if (!alive && !this.dirty) return;
    this.dirty = alive;
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('color').needsUpdate = true;
    this.lines.geometry.getAttribute('position').needsUpdate = true;
    this.lines.geometry.getAttribute('color').needsUpdate = true;
  }
}

interface SpriteSlot {
  sprite: Sprite;
  age: number;
  vy: number;
}

/**
 * Hit effects, all pooled (nothing is allocated per hit): spark heads + streaks and a short
 * glow flash drawn on top of everything (depthTest off) so they read more strongly than the
 * models, plus a grey smoke puff on big impacts. Police hits get a bigger red/blue burst.
 */
export class Effects {
  private readonly sparks: SparkPool;
  private readonly policeSparks: SparkPool;
  private readonly glows: SpriteSlot[] = [];
  private readonly smoke: SpriteSlot[] = [];
  private nextGlow = 0;
  private nextSmoke = 0;

  constructor(scene: Scene, private readonly cfg: GameConfig) {
    const f = cfg.feedback;
    const spark = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
    this.sparks = new SparkPool(scene, SPARK_POOL, f.sparkSize, spark);
    this.policeSparks = new SparkPool(scene, POLICE_POOL, f.sparkSize * 1.4, spark);

    for (let i = 0; i < GLOW_POOL; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: spark, color: '#fff1a8', transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, opacity: 0 }));
      sprite.renderOrder = 998;
      this.glows.push({ sprite, age: Infinity, vy: 0 });
      scene.add(sprite);
    }
    const puff = radialTexture([[0, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
    for (let i = 0; i < SMOKE_POOL; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: puff, color: '#8f8f8f', transparent: true, depthWrite: false, opacity: 0 }));
      this.smoke.push({ sprite, age: Infinity, vy: 0 });
      scene.add(sprite);
    }
  }

  spawnSparks(x: number, z: number, police: boolean, bigImpact: boolean): void {
    const f = this.cfg.feedback;
    if (police) this.policeSparks.spawn(x, z, f.policeSparkCount, 1.3, policeColor);
    else this.sparks.spawn(x, z, f.sparkCount, 1, sparkColor);

    const glow = this.glows[this.nextGlow]!;
    this.nextGlow = (this.nextGlow + 1) % this.glows.length;
    glow.age = 0;
    glow.sprite.position.set(x, SPARK_HEIGHT, z);
    (glow.sprite.material as SpriteMaterial).color.set(police ? '#9fb6ff' : '#fff1a8');

    if (bigImpact || police) {
      for (let i = 0; i < SMOKE_PUFFS; i++) {
        const s = this.smoke[this.nextSmoke]!;
        this.nextSmoke = (this.nextSmoke + 1) % this.smoke.length;
        s.age = -i * 0.08;
        s.vy = 0.8 + Math.random() * 0.8;
        s.sprite.position.set(x + (Math.random() - 0.5) * 1.2, 0.6, z + (Math.random() - 0.5) * 1.2);
      }
    }
  }

  /** Small warm burst when a coffee cup is collected (reuses the spark pool). */
  spawnCoffeeBurst(x: number, z: number): void {
    this.sparks.spawn(x, z, COFFEE_SPARKS, 0.6, coffeeColor);
  }

  update(dt: number): void {
    const duration = this.cfg.feedback.sparkDuration;
    this.sparks.update(dt, duration);
    this.policeSparks.update(dt, duration);

    for (const g of this.glows) {
      const mat = g.sprite.material as SpriteMaterial;
      g.age += dt;
      const t = g.age / GLOW_DURATION;
      g.sprite.visible = t < 1;
      if (t >= 1) continue;
      g.sprite.scale.setScalar(GLOW_SIZE * (0.4 + 0.6 * t));
      mat.opacity = 1 - t;
    }
    for (const s of this.smoke) {
      const mat = s.sprite.material as SpriteMaterial;
      s.age += dt;
      const t = s.age / SMOKE_DURATION;
      s.sprite.visible = t >= 0 && t < 1;
      if (!s.sprite.visible) continue;
      s.sprite.position.y += s.vy * dt;
      s.sprite.scale.setScalar(1.2 + 3 * t);
      mat.opacity = 0.55 * (1 - t);
    }
  }
}
