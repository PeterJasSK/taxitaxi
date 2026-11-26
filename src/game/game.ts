import { Vector3 } from 'three';
import musicUrl from '../assets/audio/music-loop.mp3?url';
import { GameAudio } from '../audio/gameAudio';
import { gameConfig } from '../config/gameConfig';
import { InputManager } from '../input/inputManager';
import type { Pose } from '../level/types';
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
import { loadSettings, saveSettings, type Settings } from '../storage/settings';
import { Compass } from '../ui/compass';
import { DebugPanel } from '../ui/debugPanel';
import { formatTime, Hud } from '../ui/hud';
import { HitOverlay } from '../ui/hitOverlay';
import { Menus } from '../ui/menus';
import { Popups, type PopupStyle } from '../ui/popups';
import { RotateOverlay } from '../ui/rotateOverlay';
import { GameLoop } from './gameLoop';

const DEBUG_PANEL_INTERVAL = 0.25;
/** Window of the debug worst-frame readout. */
const WORST_FRAME_WINDOW_MS = 3000;
const FRAME_HISTORY = 512;

/** Wires simulation, input, rendering, audio and UI together and owns phase changes. */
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
  private readonly audio: GameAudio;
  private readonly settings: Settings;
  private readonly loop: GameLoop;
  private readonly startFade = document.getElementById('start-fade')!;
  private pendingEvents: SimEvent[] = [];
  private shownPhase: GamePhase | null = null;
  private elapsed = 0;
  private debugPanelTimer = 0;
  /** Seconds left of the Start / Restart fade; the simulation (and timer) waits for it. */
  private startHold = 0;
  // Per-frame scratch (no allocation in render()).
  private readonly taxiPose: Pose = { x: 0, z: 0, heading: 0 };
  private readonly fadeTargets = [new Vector3(), new Vector3()] as const;
  private readonly projected = new Vector3();
  private readonly frameTimes = new Float64Array(FRAME_HISTORY);
  private readonly frameStamps = new Float64Array(FRAME_HISTORY);
  private frameIndex = 0;

  constructor() {
    const cfg = this.cfg;
    this.settings = loadSettings(cfg.storage.settingsKey);
    this.world = new World(cityLevel, cfg, loadBestScore(cfg.storage.bestScoreKey));
    this.renderer = new Renderer(document.getElementById('canvas-host')!, cfg);
    this.view = new SceneView(this.renderer.scene, this.world, cfg, this.renderer.tier, cityDecor);
    this.rig = new CameraRig(this.renderer.camera, cfg, this.renderer.tierName === 'mobile');
    this.fade = new BuildingFade(this.view.buildings, cfg);
    this.effects = new Effects(this.renderer.scene, cfg);
    this.debugDraw = new DebugDraw(this.renderer.scene, this.world, cfg);
    this.audio = new GameAudio(cfg, this.settings.sound, this.settings.music);

    this.hud = new Hud(() => this.pause());
    this.menus = new Menus(
      {
        onStart: () => this.startSession(),
        onResume: () => this.resume(),
        onRestart: () => this.startSession(),
        onSetting: (key, on) => this.setSetting(key, on),
        onClick: () => this.audio.click(),
      },
      this.settings,
    );
    this.popups = new Popups(cfg.feedback.popupDuration);
    this.hitOverlay = new HitOverlay(cfg.feedback.hitOverlayDuration, cfg.feedback.policeOverlayDuration);
    this.rotate = new RotateOverlay((portrait) => {
      if (portrait) this.pause();
      this.audio.setHidden(portrait || document.hidden);
    });
    this.input = new InputManager(document.getElementById('touch-zone')!, {
      onConfirm: () => this.confirm(),
      onPauseToggle: () => (this.world.session.phase === 'paused' ? this.resume() : this.pause()),
      onDebugToggle: () => this.setDebug(!this.debugDraw.visible),
    });

    this.setDebug(new URLSearchParams(window.location.search).has('debug'));

    // Build every program, upload every buffer / texture and render one frame behind the
    // loading screen, so nothing is first used (and hitches) during play.
    this.rig.update('menu', this.world.taxi, 0);
    const restore = this.view.prepareWarmUp();
    this.renderer.warmUp();
    restore();
    this.menus.hideLoading();
    this.audio.loadMusic(musicUrl);

    this.loop = new GameLoop(cfg.sim.stepHz, cfg.sim.maxFrameTime, {
      simulating: () => this.world.session.phase !== 'paused' && this.startHold <= 0,
      step: (dt) => {
        this.world.storePrevious();
        for (const e of this.world.step(dt, this.input.read())) this.pendingEvents.push(e);
      },
      render: (alpha, frameDt) => this.render(alpha, frameDt),
      onHidden: () => this.pause(),
      onVisibility: (hidden) => this.audio.setHidden(hidden || this.rotate.isPortrait),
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
    // Fade in from black: hides the menu -> chase cut and the fullscreen resize; the timer waits.
    this.startHold = this.cfg.camera.startFadeTime;
    this.startFade.classList.remove('run');
    void this.startFade.offsetWidth;
    this.startFade.style.setProperty('--duration', `${this.cfg.camera.startFadeTime}s`);
    this.startFade.classList.add('run');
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

  private setSetting(key: keyof Settings, on: boolean): void {
    this.settings[key] = on;
    saveSettings(this.cfg.storage.settingsKey, this.settings);
    if (key === 'sound') this.audio.setSound(on);
    else this.audio.setMusic(on);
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
    this.audio.onEvents(this.pendingEvents);
    for (const e of this.pendingEvents) {
      switch (e.type) {
        case 'contact': {
          const police = e.otherKind === 'police';
          if (e.otherKind !== 'static' || e.impactSpeed >= f.sparkMinImpactSpeed) this.effects.spawnSparks(e.x, e.z, police, e.impactSpeed >= f.bigImpactSpeed);
          if (e.otherKind !== 'static' || e.impactSpeed >= f.sparkMinImpactSpeed) this.view.crash(e.impactSpeed);
          if (police) this.rig.shake(f.policeShakeAmplitude, f.policeShakeDuration);
          else if (e.impactSpeed >= f.bigImpactSpeed) this.rig.shake(f.shakeAmplitude, f.shakeDuration);
          break;
        }
        case 'penaltyHit': {
          const police = e.otherKind === 'police';
          this.hitOverlay.flash(police);
          this.popupAtTaxi(`−${e.amount}`, police ? 'police' : 'penalty');
          break;
        }
        case 'gameOver':
          if (e.newBest) saveBestScore(this.cfg.storage.bestScoreKey, e.bestScore);
          break;
        case 'pickedUp':
        case 'delivered':
          this.bonusPopup(e.added);
          break;
        case 'coffeeCollected':
          this.effects.spawnCoffeeBurst(e.x, e.z);
          this.bonusPopup(e.timeBonus);
          break;
      }
    }
    this.pendingEvents.length = 0;
  }

  /** Green "+N.N" for time actually gained (nothing when the timer was already at the cap). */
  private bonusPopup(added: number): void {
    if (added < 0.05) return;
    this.popupAtTaxi(`+${added.toFixed(1)}`, 'bonus');
  }

  private popupAtTaxi(text: string, style: PopupStyle): void {
    const v = this.projected.set(this.world.taxi.x, 1.5, this.world.taxi.z).project(this.renderer.camera);
    const canvas = this.renderer.webgl.domElement;
    this.popups.show(text, ((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight, style);
  }

  private render(alpha: number, frameDt: number): void {
    const s = this.world.session;
    const paused = s.phase === 'paused';
    const dt = paused ? 0 : frameDt;
    this.elapsed += dt;
    if (this.startHold > 0) {
      this.startHold -= frameDt;
      if (this.startHold <= 0) this.loop.resetAccumulator();
    }
    this.recordFrame();

    this.handleEvents();

    const taxi = interpolatedPose(this.world.taxi, alpha, this.taxiPose);
    const chase = s.phase !== 'menu';
    this.rig.update(chase ? 'chase' : 'menu', taxi, dt);
    this.renderer.setShadowFocus(this.rig.focus.x, this.rig.focus.z);
    this.view.update(alpha, this.elapsed);
    const [low, high] = this.fadeTargets;
    low.set(taxi.x, 0.8, taxi.z);
    high.set(taxi.x, this.cfg.taxi.height, taxi.z);
    this.fade.update(this.renderer.camera.position, this.fadeTargets, frameDt, chase);
    this.effects.update(dt);
    this.debugDraw.update();

    if (this.shownPhase !== s.phase) {
      this.shownPhase = s.phase;
      this.menus.show(s.phase, s);
      this.hud.visible = s.phase === 'playing' || s.phase === 'paused';
      this.audio.onPhase(s.phase);
    }
    this.audio.update(this.world, this.input.read());
    this.hud.update(s, this.world.ride, this.world.taxi.taxi!.boostTime / this.cfg.coffee.boostTime);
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

  private recordFrame(): void {
    const i = this.frameIndex;
    this.frameTimes[i] = this.loop.lastFrameMs;
    this.frameStamps[i] = performance.now();
    this.frameIndex = (i + 1) % FRAME_HISTORY;
  }

  private worstFrameMs(): number {
    const since = performance.now() - WORST_FRAME_WINDOW_MS;
    let worst = 0;
    for (let i = 0; i < FRAME_HISTORY; i++) if (this.frameStamps[i]! >= since) worst = Math.max(worst, this.frameTimes[i]!);
    return worst;
  }

  private updateDebugPanel(): void {
    const w = this.world;
    const s = w.session;
    const r = w.ride;
    const info = this.renderer.webgl.info;
    this.debugPanel.update([
      `FPS       ${this.loop.fps.toFixed(0)}   worst ${this.worstFrameMs().toFixed(1)} ms (3 s)`,
      `tier      ${this.renderer.tierName} (${this.renderer.tier.detail} detail)`,
      `draws     ${info.render.calls}   tris ${(info.render.triangles / 1000).toFixed(0)}k`,
      `gpu       programs ${info.programs?.length ?? 0}  geo ${info.memory.geometries}  tex ${info.memory.textures}`,
      `input     ${this.input.mode}`,
      `phase     ${s.phase}`,
      `time      ${formatTime(s.timeLeft)} (${s.timeLeft.toFixed(3)})`,
      `score     ${s.score}   best ${s.bestScore}`,
      `ride      #${r.number} ${r.state}  bonus ${r.bonus.toFixed(2)}`,
      `pickup    ${r.pickupSpotId}  dropoff ${r.dropoffSpotId}`,
      `cooldown  ${s.cooldown.toFixed(1)}`,
      `speed     ${w.taxi.speed.toFixed(1)} m/s  cap ${w.taxi.taxi!.speedCap.toFixed(1)}  boost ${w.taxi.taxi!.boostTime.toFixed(1)}`,
      `coffee    ${w.coffee.cups.map((c) => (c.active ? c.spotId : `(${c.respawnIn.toFixed(0)})`)).join(' ')}`,
      `ai        ${w.aiCars.filter((c) => c.ai!.state === 'stoppedAtRed').length} stopped at red  ${w.aiCars.filter((c) => c.ai!.state === 'stunned').length} stunned`,
    ]);
  }
}
