import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  type Scene,
  type Texture,
} from 'three';
import type { GameConfig } from '../config/gameConfig';

const GRAVITY = 12;
const SPARK_HEIGHT = 0.8;

interface Burst {
  points: Points;
  velocities: Float32Array;
  age: number;
}

function sparkTexture(): Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

/**
 * Hit sparks: additive, screen-sized points drawn on top of everything (depthTest off) so they
 * read more strongly than the models. Police hits get a bigger red/blue/white burst.
 */
export class Effects {
  private readonly bursts: Burst[] = [];
  private readonly texture = sparkTexture();

  constructor(private readonly scene: Scene, private readonly cfg: GameConfig) {}

  spawnSparks(x: number, z: number, police: boolean): void {
    const f = this.cfg.feedback;
    const count = police ? f.policeSparkCount : f.sparkCount;
    const speedScale = police ? 1.3 : 1;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([x, SPARK_HEIGHT, z], i * 3);
      const ang = Math.random() * Math.PI * 2;
      const horizontal = (3 + Math.random() * 6) * speedScale;
      velocities.set([Math.cos(ang) * horizontal, (2 + Math.random() * 5) * speedScale, Math.sin(ang) * horizontal], i * 3);
      let rgb: [number, number, number] = [1, 0.85 + Math.random() * 0.15, 0.4 + Math.random() * 0.4];
      if (police) {
        const pick = i % 3;
        rgb = pick === 0 ? [1, 0.15, 0.15] : pick === 1 ? [0.2, 0.4, 1] : [1, 1, 1];
      }
      colors.set(rgb, i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const material = new PointsMaterial({
      size: police ? f.sparkSize * 1.4 : f.sparkSize,
      sizeAttenuation: false,
      map: this.texture,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const points = new Points(geometry, material);
    points.renderOrder = 999;
    points.frustumCulled = false;
    this.scene.add(points);
    this.bursts.push({ points, velocities, age: 0 });
  }

  update(dt: number): void {
    const duration = this.cfg.feedback.sparkDuration;
    for (let b = this.bursts.length - 1; b >= 0; b--) {
      const burst = this.bursts[b]!;
      burst.age += dt;
      const material = burst.points.material as PointsMaterial;
      if (burst.age >= duration) {
        this.scene.remove(burst.points);
        burst.points.geometry.dispose();
        material.dispose();
        this.bursts.splice(b, 1);
        continue;
      }
      const attr = burst.points.geometry.getAttribute('position') as Float32BufferAttribute;
      const pos = attr.array as Float32Array;
      const vel = burst.velocities;
      for (let i = 0; i < pos.length; i += 3) {
        vel[i + 1] = vel[i + 1]! - GRAVITY * dt;
        pos[i] = pos[i]! + vel[i]! * dt;
        pos[i + 1] = Math.max(0.05, pos[i + 1]! + vel[i + 1]! * dt);
        pos[i + 2] = pos[i + 2]! + vel[i + 2]! * dt;
      }
      attr.needsUpdate = true;
      // Full brightness for the first half, then fade out.
      material.opacity = Math.min(1, 2 * (1 - burst.age / duration));
    }
  }
}
