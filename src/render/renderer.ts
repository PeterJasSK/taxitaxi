import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GameConfig, QualityTier } from '../config/gameConfig';
import { configureTextures } from './models/materials';
import { Sky } from './sky';

export type TierName = 'desktop' | 'mobile';

const SHADOW_HALF_SIZE = 60;

/** WebGL renderer, scene, camera, sky, lights, environment and the quality tier. */
export class Renderer {
  readonly webgl: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly tierName: TierName;
  readonly tier: QualityTier;
  private readonly sun: DirectionalLight;
  private readonly sky: Sky;

  constructor(private readonly host: HTMLElement, cfg: GameConfig) {
    this.tierName = window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop';
    this.tier = cfg.render[this.tierName];
    const v = cfg.visuals;

    this.webgl = new WebGLRenderer({ antialias: this.tier.antialias, powerPreference: 'high-performance' });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, this.tier.dprMax));
    this.webgl.outputColorSpace = SRGBColorSpace;
    this.webgl.toneMapping = ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = v.exposure;
    this.webgl.shadowMap.enabled = this.tier.shadows;
    this.webgl.shadowMap.type = PCFShadowMap;
    host.appendChild(this.webgl.domElement);
    configureTextures(this.webgl);

    this.sky = new Sky(this.scene);
    this.scene.fog = new Fog(this.sky.horizon.clone(), v.fogNear, v.fogFar);
    this.camera = new PerspectiveCamera(cfg.camera.fov, 1, 0.5, 600);

    // Image-based fill so glass and paint pick up reflections; generated once at startup.
    const pmrem = new PMREMGenerator(this.webgl);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = v.envIntensity;
    pmrem.dispose();

    this.scene.add(new HemisphereLight('#dceeff', '#8a8070', v.hemiIntensity));
    this.sun = new DirectionalLight('#ffe9c9', v.sunIntensity);
    this.sun.castShadow = this.tier.shadows;
    if (this.tier.shadows) {
      const cam = this.sun.shadow.camera;
      cam.left = cam.bottom = -SHADOW_HALF_SIZE;
      cam.right = cam.top = SHADOW_HALF_SIZE;
      cam.near = 1;
      cam.far = 200;
      this.sun.shadow.mapSize.set(this.tier.shadowMapSize, this.tier.shadowMapSize);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.02;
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

  /** Builds every shader program the scene needs now, so first use never hitches. */
  compile(): void {
    this.webgl.compile(this.scene, this.camera);
  }

  render(): void {
    this.sky.follow(this.camera);
    this.webgl.render(this.scene, this.camera);
  }
}
