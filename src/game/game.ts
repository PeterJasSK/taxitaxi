import { Vector3 } from 'three';
import { gameConfig } from '../config/gameConfig';
import { InputManager } from '../input/inputManager';
import { cityDecor } from '../level/cityDecor';
import { cityLevel } from '../level/cityLevel';
import { BuildingFade } from '../render/buildingFade';
import { CameraRig } from '../render/cameraRig';
import { DebugDraw } from '../render/debugDraw';
import { Effects } from '../render/effects';
import { Renderer } from '../render/renderer';
import { interpolatedPose, SceneView } from '../render/sceneView';
import type { SimEvent } from '../sim/events';
import { currentTargetId } from '../sim/rides';
import type { GamePhase } from '../sim/session';
import { World } from '../sim/world';
import { loadBestScore, saveBestScore } from '../storage/bestScore';
import { Compass } from '../ui/compass';
import { DebugPanel } from '../ui/debugPanel';
import { formatTime, Hud } from '../ui/hud';
import { HitOverlay } from '../ui/hitOverlay';
import { Menus } from '../ui/menus';
import { Popups } from '../ui/popups';
import { RotateOverlay } from '../ui/rotateOverlay';
import { GameLoop } from './gameLoop';

const DEBUG_PANEL_INTERVAL = 0.25;

/** Wires simulation, input, rendering and UI together and owns phase changes. */
export class Game {
  private readonly cfg = gameConfig;
  private readonly world: World;
  private readonly renderer: Renderer;
  private readonly view: SceneView;
  private readonly rig: CameraRig;
  private readonly fade: BuildingFade;
  private readonly effects: Effects;
  private readonly debugDraw: DebugDraw;
  private readonly hud: Hud;
  private readonly compass = new Compass();
  private readonly menus: Menus;
  private readonly popups: Popups;
  private readonly hitOverlay: HitOverlay;
  private readonly rotate: RotateOverlay;
  private readonly debugPanel = new DebugPanel();
  private readonly input: InputManager;
  private readonly loop: GameLoop;
  private pendingEvents: SimEvent[] = [];
  private shownPhase: GamePhase | null = null;
  private elapsed = 0;
  private debugPanelTimer = 0;

  constructor() {
    const cfg = this.cfg;
    this.world = new World(cityLevel, cfg, loadBestScore(cfg.storage.bestScoreKey));
    this.renderer = new Renderer(document.getElementById('canvas-host')!, cfg);
    this.view = new SceneView(this.renderer.scene, this.world, cfg, this.renderer.tier, cityDecor);
    this.rig = new CameraRig(this.renderer.camera, cfg);
    this.fade = new BuildingFade(this.view.buildings, cfg);
    this.effects = new Effects(this.renderer.scene, cfg);
    this.debugDraw = new DebugDraw(this.renderer.scene, this.world, cfg);

    this.hud = new Hud(() => this.pause());
    this.menus = new Menus({ onStart: () => this.startSession(), onResume: () => this.resume(), onRestart: () => this.startSession() });
    this.popups = new Popups(cfg.feedback.popupDuration);
    this.hitOverlay = new HitOverlay(cfg.feedback.hitOverlayDuration, cfg.feedback.policeOverlayDuration);
    this.rotate = new RotateOverlay((portrait) => {
      if (portrait) this.pause();
    });
    this.input = new InputManager(document.getElementById('touch-zone')!, {
      onConfirm: () => this.confirm(),
      onPauseToggle: () => (this.world.session.phase === 'paused' ? this.resume() : this.pause()),
      onDebugToggle: () => this.setDebug(!this.debugDraw.visible),
    });

    this.setDebug(new URLSearchParams(window.location.search).has('debug'));

    // Build every shader program now (incl. hidden / lazily used variants), then reveal the game.
    const restore = this.view.prepareWarmUp();
    this.renderer.compile();
    restore();
    this.menus.hideLoading();

    this.loop = new GameLoop(cfg.sim.stepHz, cfg.sim.maxFrameTime, {
      simulating: () => this.world.session.phase !== 'paused',
      step: (dt) => {
        this.world.storePrevious();
        this.pendingEvents.push(...this.world.step(dt, this.input.read()));
      },
      render: (alpha, frameDt) => this.render(alpha, frameDt),
      onHidden: () => this.pause(),
    });
  }

  start(): void {
    this.loop.start();
  }

  private startSession(): void {
    if (this.rotate.isPortrait) return;
    this.world.startPlaying();
    this.rig.snap(this.world.taxi);
    this.hitOverlay.clear();
    this.loop.resetAccumulator();
    this.requestFullscreen();
  }

  private pause(): void {
    this.world.pause();
  }

  private resume(): void {
    if (this.rotate.isPortrait) return;
    this.world.resume();
    this.loop.resetAccumulator();
  }

  private confirm(): void {
    const phase = this.world.session.phase;
    if (phase === 'menu' || phase === 'gameOver') this.startSession();
    else if (phase === 'paused') this.resume();
  }

  private setDebug(on: boolean): void {
    this.debugDraw.visible = on;
    this.debugPanel.visible = on;
  }

  /** Best-effort fullscreen + landscape lock on phones; ignored where unsupported (iOS). */
  private requestFullscreen(): void {
    if (this.renderer.tierName !== 'mobile' || document.fullscreenElement) return;
    const root = document.documentElement;
    if (!root.requestFullscreen) return;
    root
      .requestFullscreen()
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined);
  }

  private handleEvents(): void {
    const f = this.cfg.feedback;
    for (const e of this.pendingEvents) {
      switch (e.type) {
        case 'contact': {
          const police = e.otherKind === 'police';
          if (e.otherKind !== 'static' || e.impactSpeed >= f.sparkMinImpactSpeed) this.effects.spawnSparks(e.x, e.z, police, e.impactSpeed >= f.bigImpactSpeed);
          if (police) this.rig.shake(f.policeShakeAmplitude, f.policeShakeDuration);
          else if (e.impactSpeed >= f.bigImpactSpeed) this.rig.shake(f.shakeAmplitude, f.shakeDuration);
          break;
        }
        case 'penaltyHit': {
          const police = e.otherKind === 'police';
          this.hitOverlay.flash(police);
          const p = this.screenPosition(this.world.taxi.x, this.world.taxi.z);
          this.popups.show(`−${e.amount}`, p.x, p.y, police);
          break;
        }
        case 'gameOver':
          if (e.newBest) saveBestScore(this.cfg.storage.bestScoreKey, e.bestScore);
          break;
        case 'pickedUp':
        case 'delivered':
          break;
      }
    }
    this.pendingEvents = [];
  }

  private screenPosition(x: number, z: number): { x: number; y: number } {
    const v = new Vector3(x, 1.5, z).project(this.renderer.camera);
    const canvas = this.renderer.webgl.domElement;
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
  }

  private render(alpha: number, frameDt: number): void {
    const s = this.world.session;
    const paused = s.phase === 'paused';
    const dt = paused ? 0 : frameDt;
    this.elapsed += dt;

    this.handleEvents();

    const taxi = interpolatedPose(this.world.taxi, alpha);
    const chase = s.phase !== 'menu';
    this.rig.update(chase ? 'chase' : 'menu', taxi, dt);
    this.renderer.setShadowFocus(this.rig.focus.x, this.rig.focus.z);
    this.view.update(alpha, this.elapsed);
    this.fade.update(
      this.renderer.camera.position,
      [new Vector3(taxi.x, 0.8, taxi.z), new Vector3(taxi.x, this.cfg.taxi.height, taxi.z)],
      frameDt,
      chase,
    );
    this.effects.update(dt);
    this.debugDraw.update();

    if (this.shownPhase !== s.phase) {
      this.shownPhase = s.phase;
      this.menus.show(s.phase, s);
      this.hud.visible = s.phase === 'playing' || s.phase === 'paused';
    }
    this.hud.update(s, this.world.ride);
    const targetSpot = this.world.spots.get(currentTargetId(this.world.ride))!;
    this.compass.update(taxi, targetSpot, this.rig.yaw, this.world.ride.state === 'onBoard' ? 'dropoff' : 'pickup');

    if (this.debugDraw.visible) {
      this.debugPanelTimer -= frameDt;
      if (this.debugPanelTimer <= 0) {
        this.debugPanelTimer = DEBUG_PANEL_INTERVAL;
        this.updateDebugPanel();
      }
    }

    this.renderer.render();
  }

  private updateDebugPanel(): void {
    const w = this.world;
    const s = w.session;
    const r = w.ride;
    this.debugPanel.update([
      `FPS       ${this.loop.fps.toFixed(0)}`,
      `tier      ${this.renderer.tierName} (${this.renderer.tier.detail} detail)`,
      `draws     ${this.renderer.webgl.info.render.calls}   tris ${(this.renderer.webgl.info.render.triangles / 1000).toFixed(0)}k`,
      `input     ${this.input.mode}`,
      `phase     ${s.phase}`,
      `time      ${formatTime(s.timeLeft)} (${s.timeLeft.toFixed(3)})`,
      `score     ${s.score}   best ${s.bestScore}`,
      `ride      #${r.number} ${r.state}  bonus ${r.bonus.toFixed(2)}`,
      `pickup    ${r.pickupSpotId}  dropoff ${r.dropoffSpotId}`,
      `cooldown  ${s.cooldown.toFixed(1)}`,
      `speed     ${w.taxi.speed.toFixed(1)} m/s`,
      `ai        ${w.aiCars.filter((c) => c.ai!.state === 'stoppedAtRed').length} stopped at red`,
    ]);
  }
}
