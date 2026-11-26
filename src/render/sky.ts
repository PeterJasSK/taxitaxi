import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, type Camera, type Scene } from 'three';
import { SKY } from './models/palette';

// Gradient sky dome that follows the camera (cheap: one sphere, no textures). The fog colour
// matches its horizon so distant geometry melts into it.

const RADIUS = 450;

export class Sky {
  readonly horizon = new Color(SKY.horizon);
  private readonly mesh: Mesh;

  constructor(scene: Scene) {
    const material = new ShaderMaterial({
      uniforms: {
        top: { value: new Color(SKY.top) },
        horizon: { value: this.horizon },
        bottom: { value: new Color(SKY.bottom) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top;
        uniform vec3 horizon;
        uniform vec3 bottom;
        varying vec3 vDir;
        void main() {
          float h = normalize(vDir).y;
          vec3 color = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, bottom, min(1.0, -h * 6.0));
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new Mesh(new SphereGeometry(RADIUS, 24, 12), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  follow(camera: Camera): void {
    this.mesh.position.copy(camera.position);
  }
}
