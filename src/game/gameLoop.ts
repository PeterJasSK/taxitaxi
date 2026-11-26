export interface LoopHooks {
  /** False while paused: no simulation steps, nothing is caught up afterwards. */
  simulating(): boolean;
  step(dt: number): void;
  render(alpha: number, frameDt: number): void;
  onHidden(): void;
  /** Tab visibility changed (audio suspends while hidden). */
  onVisibility(hidden: boolean): void;
}

/** requestAnimationFrame loop with a fixed-timestep accumulator and interpolation alpha. */
export class GameLoop {
  fps = 0;
  /** Unclamped duration of the last frame in ms (for the debug worst-frame readout). */
  lastFrameMs = 0;
  private readonly stepDt: number;
  private accumulator = 0;
  private last = 0;
  private frames = 0;
  private fpsTime = 0;

  constructor(stepHz: number, private readonly maxFrameTime: number, private readonly hooks: LoopHooks) {
    this.stepDt = 1 / stepHz;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hooks.onHidden();
      hooks.onVisibility(document.hidden);
      this.resetAccumulator();
    });
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  resetAccumulator(): void {
    this.accumulator = 0;
    this.last = performance.now();
  }

  private frame(now: number): void {
    this.lastFrameMs = Math.max(0, now - this.last);
    const frameDt = Math.min(this.lastFrameMs / 1000, this.maxFrameTime);
    this.last = now;

    this.frames += 1;
    this.fpsTime += frameDt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.frames / this.fpsTime;
      this.frames = 0;
      this.fpsTime = 0;
    }

    if (this.hooks.simulating()) {
      this.accumulator += frameDt;
      while (this.accumulator >= this.stepDt) {
        this.hooks.step(this.stepDt);
        this.accumulator -= this.stepDt;
      }
    } else {
      this.accumulator = 0;
    }
    this.hooks.render(this.accumulator / this.stepDt, frameDt);
    requestAnimationFrame((t) => this.frame(t));
  }
}
