import { Group, type Object3D, type Scene } from 'three';
import type { GameConfig } from '../config/gameConfig';
import { wrapAngle } from '../sim/math2d';
import type { World } from '../sim/world';
import { PERSON_RIG } from './models/passengerModel';
import { TAXI_COCKPIT } from './models/vehicleModels';
import { createPassengerVisual, type PassengerVisual } from './visualFactory';

// Riders in the open taxi: the driver behind the wheel and, during a ride, the party of 1–3
// passengers on their seats. Everyone leans with the G-forces through underdamped springs (the
// passengers comically too much, each a little differently); a hard crash flings the passengers
// out to hang from the roll bar by one hand, legs flapping behind the car, until they climb back
// in. Presentation only: reads sim state.

const MAX_DT = 1 / 30;
const ACCEL_SMOOTHING = 12;
const MAX_RIDERS = 3;
/** Driver leans at most this fraction of the passengers' limit. */
const DRIVER_LEAN_SHARE = 0.4;
const SEATED_LEGS = -1.45;
const SLIDE_PER_LEAN = 0.75;
/** The front passenger seat is a bucket: hardly any sliding. */
const FRONT_SLIDE = 0.12;
/** Per-rider over-reaction multipliers, so a party never moves in lockstep. */
const RIDER_COMEDY = [1, 1.18, 0.86];
/** Hand holds along the roll bar (x), one per rider. */
const GRIP_X = [-0.5, 0.5, 0];
/** Hanging: swing-back angle at standstill and the extra at full speed (rad). */
const HANG_REST = 0.2;
const HANG_SPEED = 1.25;
const HANG_MAX = 1.5;
const FLAP_HZ = 2.3;

interface Spring {
  angle: number;
  vel: number;
}

const spring = (): Spring => ({ angle: 0, vel: 0 });

/** Semi-implicit damped spring toward `target`, clamped to ±max. */
function stepSpring(s: Spring, target: number, dt: number, omega: number, zeta: number, max: number): void {
  s.vel += (omega * omega * (target - s.angle) - 2 * zeta * omega * s.vel) * dt;
  s.angle += s.vel * dt;
  if (Math.abs(s.angle) > max) {
    s.angle = Math.sign(s.angle) * max;
    s.vel *= -0.3;
  }
}

function sitDown(v: PassengerVisual): void {
  v.root.position.set(0, -PERSON_RIG.hipY, 0);
  v.root.rotation.set(0, 0, 0);
  v.root.scale.setScalar(1);
  for (const leg of v.legs) leg.rotation.set(SEATED_LEGS, 0, 0);
}

interface Rider {
  visual: PassengerVisual | null;
  /** Seat pivot (hips) the rider sits on; leans and slides. */
  seat: Group;
  seatIndex: number;
  /** Roll-bar hand hold used while hanging. */
  grip: Group;
  roll: Spring;
  pitch: Spring;
  swing: Spring;
  sway: Spring;
}

export class RiderView {
  private readonly driverSeat = new Group();
  private readonly driver: PassengerVisual;
  private readonly riders: Rider[] = [];
  private count = 0;
  private hangLeft = 0;
  private readonly driverRoll = spring();
  private readonly driverPitch = spring();
  private aLat = 0;
  private aLong = 0;
  private aLongRaw = 0;
  private lastSpeed = 0;
  private sinceSpeedChange = 0;

  constructor(taxiRoot: Object3D, private readonly scene: Scene, private readonly cfg: GameConfig) {
    const c = TAXI_COCKPIT;
    this.driverSeat.position.set(c.driverHip.x, c.driverHip.y, c.driverHip.z);
    taxiRoot.add(this.driverSeat);
    const barZ = -(cfg.taxi.length / 2) * c.rollBarZ;
    for (let i = 0; i < MAX_RIDERS; i++) {
      const seat = new Group();
      const grip = new Group();
      grip.position.set(GRIP_X[i]!, c.rollBarTop, barZ);
      taxiRoot.add(seat, grip);
      this.riders.push({ visual: null, seat, seatIndex: 0, grip, roll: spring(), pitch: spring(), swing: spring(), sway: spring() });
    }

    this.driver = createPassengerVisual('driver', true);
    sitDown(this.driver);
    this.driverSeat.add(this.driver.root);
  }

  /** A party boards: each member on its seat (indices into TAXI_COCKPIT.seats). */
  seat(members: PassengerVisual[], seats: number[]): void {
    this.release();
    this.count = Math.min(MAX_RIDERS, members.length);
    for (let i = 0; i < this.count; i++) {
      const r = this.riders[i]!;
      const visual = members[i]!;
      const s = TAXI_COCKPIT.seats[seats[i]!]!;
      r.visual = visual;
      r.seatIndex = seats[i]!;
      r.seat.position.set(s.x, s.y, s.z);
      r.seat.rotation.set(0, 0, 0);
      r.roll.angle = r.roll.vel = 0;
      r.pitch.angle = 0;
      r.pitch.vel = -3 - i; // plop into the seat
      sitDown(visual);
      visual.root.visible = true;
      visual.setOpacity(1);
      r.seat.add(visual.root);
    }
  }

  /** The party gets out: hand their visuals back to the street. */
  release(): void {
    for (let i = 0; i < this.count; i++) {
      const r = this.riders[i]!;
      const visual = r.visual!;
      r.grip.rotation.set(0, 0, 0);
      visual.root.rotation.set(0, 0, 0);
      this.scene.add(visual.root);
      r.visual = null;
    }
    this.count = 0;
    this.hangLeft = 0;
  }

  /** Taxi hit something: whiplash for everyone; a hard hit flings the passengers out. */
  crash(impactSpeed: number): void {
    const k = Math.min(1, impactSpeed / 12);
    this.driverPitch.vel += 5 * k;
    this.driverRoll.vel += (Math.random() - 0.5) * 6 * k;
    for (let i = 0; i < this.count; i++) this.riders[i]!.pitch.vel += (8 + i * 2) * k;
    if (this.count === 0 || impactSpeed < this.cfg.visuals.riderCrashImpact || this.hangLeft > 0) return;
    this.hangLeft = this.cfg.visuals.riderHangTime;
    for (let i = 0; i < this.count; i++) {
      const r = this.riders[i]!;
      const v = r.visual!;
      v.root.rotation.set(0, 0, 0);
      // Hand of the -x arm (index 1) on the grip point, body hanging below it.
      v.root.position.set(PERSON_RIG.shoulderX, -(PERSON_RIG.shoulderY + PERSON_RIG.armLength), 0);
      v.arms[1]!.rotation.set(0, 0, Math.PI);
      r.swing.angle = 0;
      r.swing.vel = 6 + i * 1.5;
      r.sway.angle = r.sway.vel = 0;
      r.grip.add(v.root);
    }
  }

  update(world: World, dt: number, time: number): void {
    if (dt <= 0) return;
    dt = Math.min(dt, MAX_DT);
    const taxi = world.taxi;
    const v = this.cfg.visuals;
    const stepDt = 1 / this.cfg.sim.stepHz;

    // Local accelerations: sideways (+x = driver side) from the yaw rate, forward from the speed change.
    const yawRate = wrapAngle(taxi.heading - taxi.prevHeading) / stepDt;
    this.sinceSpeedChange += dt;
    if (taxi.speed !== this.lastSpeed) {
      this.aLongRaw = (taxi.speed - this.lastSpeed) / Math.max(this.sinceSpeedChange, stepDt);
      this.lastSpeed = taxi.speed;
      this.sinceSpeedChange = 0;
    } else if (this.sinceSpeedChange > 0.1) {
      this.aLongRaw = 0;
    }
    const k = Math.min(1, dt * ACCEL_SMOOTHING);
    this.aLat += (taxi.speed * yawRate - this.aLat) * k;
    this.aLong += (this.aLongRaw - this.aLong) * k;

    const omega = 2 * Math.PI * v.riderSpringHz;
    const roll = v.riderLeanGain * this.aLat;
    const pitch = -v.riderPitchGain * this.aLong;

    // Driver: firm, hands on the wheel.
    const driverMax = v.riderMaxLean * DRIVER_LEAN_SHARE;
    stepSpring(this.driverRoll, roll, dt, omega * 1.4, v.riderDamping * 3, driverMax);
    stepSpring(this.driverPitch, pitch, dt, omega * 1.4, v.riderDamping * 3, driverMax);
    this.driverSeat.rotation.set(this.driverPitch.angle, 0, this.driverRoll.angle);
    const steer = taxi.taxi!.steerAngle;
    this.driver.arms[0]!.rotation.set(-1.15 - steer * 0.35, 0, -0.12);
    this.driver.arms[1]!.rotation.set(-1.15 + steer * 0.35, 0, 0.12);

    if (this.count === 0) return;
    const speedRatio = Math.min(1.3, Math.abs(taxi.speed) / this.cfg.taxi.maxSpeed);

    if (this.hangLeft > 0) {
      this.hangLeft -= dt;
      const climbBack = this.hangLeft <= 0;
      for (let i = 0; i < this.count; i++) this.hang(this.riders[i]!, i, dt, time, omega, roll, speedRatio, climbBack);
      return;
    }

    for (let i = 0; i < this.count; i++) this.lean(this.riders[i]!, i, dt, time, omega, roll, pitch);
  }

  /** Seated passenger: the same forces, far too much of them; slides on the bench, arms flying. */
  private lean(r: Rider, i: number, dt: number, time: number, omega: number, roll: number, pitch: number): void {
    const v = this.cfg.visuals;
    const p = r.visual!;
    const comedy = v.riderComedy * RIDER_COMEDY[i]!;
    const max = v.riderMaxLean;
    stepSpring(r.roll, roll * comedy, dt, omega * (0.7 + 0.1 * i), v.riderDamping * 0.7, max);
    stepSpring(r.pitch, pitch * comedy, dt, omega * (0.75 - 0.05 * i), v.riderDamping * 0.7, max);
    const a = r.roll.angle;
    const base = TAXI_COCKPIT.seats[r.seatIndex]!;
    const bench = r.seatIndex > 0;
    const lo = bench ? -TAXI_COCKPIT.benchHalf - base.x : -FRONT_SLIDE;
    const hi = bench ? TAXI_COCKPIT.benchHalf - base.x : FRONT_SLIDE;
    r.seat.position.x = base.x + Math.max(lo, Math.min(hi, -a * SLIDE_PER_LEAN));
    r.seat.rotation.set(r.pitch.angle, 0, a);
    const fling = Math.min(2.6, Math.abs(a) * 1.6 + Math.abs(r.roll.vel) * 0.25 + Math.abs(r.pitch.vel) * 0.2);
    const wobble = Math.sin(time * 9 + i * 1.7) * 0.15 * Math.min(1, fling);
    p.arms[0]!.rotation.set(-0.2 - r.pitch.angle * 0.8, 0, 0.2 + fling + wobble);
    p.arms[1]!.rotation.set(-0.2 - r.pitch.angle * 0.8, 0, -0.2 - fling + wobble);
  }

  /** Flung out: trailing behind the car from one hand like a flag, legs flapping. */
  private hang(r: Rider, i: number, dt: number, time: number, omega: number, roll: number, speedRatio: number, climbBack: boolean): void {
    const v = this.cfg.visuals;
    const p = r.visual!;
    if (climbBack) {
      r.grip.rotation.set(0, 0, 0);
      sitDown(p);
      r.pitch.angle = 0;
      r.pitch.vel = -4;
      r.seat.add(p.root);
      return;
    }
    const swingTarget = Math.min(HANG_MAX, HANG_REST + HANG_SPEED * speedRatio - this.aLong * 0.03);
    stepSpring(r.swing, swingTarget, dt, omega * (0.8 + 0.08 * i), v.riderDamping, HANG_MAX + 0.2);
    stepSpring(r.sway, roll * v.riderComedy * 0.5, dt, omega * 0.8, v.riderDamping, 0.9);
    r.grip.rotation.set(r.swing.angle, 0, r.sway.angle);
    const phase = time * FLAP_HZ * Math.PI * 2 + i * 1.3;
    const flap = Math.sin(phase) * (0.35 + 0.5 * speedRatio);
    p.legs[0]!.rotation.set(flap, 0, 0.15);
    p.legs[1]!.rotation.set(-flap, 0, -0.15);
    p.arms[0]!.rotation.set(Math.sin(time * 11 + i) * 0.8, 0, 1.2 + Math.sin(time * 7 + i) * 0.9);
  }
}
