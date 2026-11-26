import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type { GameConfig, QualityTier } from '../config/gameConfig';

export type TierName = 'desktop' | 'mobile';

const SHADOW_HALF_SIZE = 60;

/** WebGL renderer, scene, camera, lights and the quality tier. */
export class Renderer {
  readonly webgl: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly tierName: TierName;
  readonly tier: QualityTier;
  private readonly sun: DirectionalLight;

  constructor(private readonly host: HTMLElement, cfg: GameConfig) {
    this.tierName = window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop';
    this.tier = cfg.render[this.tierName];

    this.webgl = new WebGLRenderer({ antialias: this.tier.antialias, powerPreference: 'high-performance' });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, this.tier.dprMax));
    this.webgl.shadowMap.enabled = this.tier.shadows;
    this.webgl.shadowMap.type = PCFShadowMap;
    host.appendChild(this.webgl.domElement);

    this.scene.background = new Color('#a9c6dc');
    this.scene.fog = new Fog('#a9c6dc', 180, 420);
    this.camera = new PerspectiveCamera(cfg.camera.fov, 1, 0.5, 600);

    this.scene.add(new HemisphereLight('#ffffff', '#5b6470', 1.6));
    this.sun = new DirectionalLight('#fff6e8', 2.2);
    this.sun.castShadow = this.tier.shadows;
    if (this.tier.shadows) {
      const cam = this.sun.shadow.camera;
      cam.left = cam.bottom = -SHADOW_HALF_SIZE;
      cam.right = cam.top = SHADOW_HALF_SIZE;
      cam.near = 1;
      cam.far = 200;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0005;
    }
    this.scene.add(this.sun, this.sun.target);
    this.setShadowFocus(0, 0);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Keeps the shadow frustum centred on what the camera looks at. */
  setShadowFocus(x: number, z: number): void {
    this.sun.position.set(x + 40, 80, z + 25);
    this.sun.target.position.set(x, 0, z);
  }

  resize(): void {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.webgl.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.webgl.render(this.scene, this.camera);
  }
}
