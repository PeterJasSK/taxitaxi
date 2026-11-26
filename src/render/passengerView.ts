import type { Scene } from 'three';
import type { GameConfig } from '../config/gameConfig';
import { seededRandom, seedFor } from '../level/cityDecor';
import type { Vec2 } from '../level/types';
import type { Passenger } from '../sim/passenger';
import type { World } from '../sim/world';
import { TAXI_COCKPIT } from './models/vehicleModels';
import type { RiderView } from './riderView';
import { createPassengerVisual, type PassengerVisual } from './visualFactory';

// Passenger lifecycle and poses. Each sim passenger is shown as a party of 1–3 people (seeded by
// the passenger id): they wait together at the kerb facing the street and waving, walk to the
// taxi door and fade in (boarding), ride on randomly chosen seats (handed to RiderView), and the
// same people step out at the destination. Reads sim state only.
// Visuals come from a pool of prebuilt looks (built and warmed at startup), handed out
// round-robin, so a new ride never builds geometry or materials mid-game.

const WAVE_ARM_ANGLE = -2.6;
const WAVE_AMPLITUDE = 0.35;
const WALK_SWING = 0.6;
const FADE_TAIL = 0.3;
const MAX_PARTY = 3;
/** Spacing of party members along the kerb while waiting / once out of the taxi. */
const PARTY_SPACING = 0.75;

interface Look {
  visual: PassengerVisual;
  inUse: boolean;
}

/** The people shown for one sim passenger. */
interface Party {
  looks: Look[];
  members: PassengerVisual[];
  /** Taxi seat index (TAXI_COCKPIT.seats) per member. */
  seats: number[];
  facing: number;
  /** Frame counter when last matched to a sim passenger. */
  seen: number;
}

export class PassengerView {
  private readonly pool: Look[] = [];
  private readonly assigned = new Map<string, Party>();
  /** Party currently riding in the taxi (it steps out as the alighting passenger). */
  private seated: Party | null = null;
  private readonly shadowPoints: Vec2[] = [];
  private readonly shown: Vec2[] = [];
  private nextLook = 0;
  private frame = 0;

  /** `rider` takes over the party's visuals while they sit in the taxi. */
  constructor(scene: Scene, private readonly world: World, private readonly cfg: GameConfig, private readonly rider: RiderView) {
    for (let i = 0; i < cfg.visuals.passengerPoolSize; i++) {
      const visual = createPassengerVisual(`look-${i}`);
      visual.root.visible = false;
      scene.add(visual.root);
      this.pool.push({ visual, inUse: false });
      this.shadowPoints.push({ x: 0, z: 0 });
    }
  }

  /** Ground positions of visible people (for blob shadows); the array is reused every frame. */
  get visible(): Vec2[] {
    return this.shown;
  }

  update(time: number): void {
    const frame = ++this.frame;
    this.shown.length = 0;
    for (const p of this.world.passengers) {
      let party = this.assigned.get(p.id);
      if (!party) {
        party = p.state === 'alighting' && this.seated ? this.takeSeated() : this.makeParty(p.id);
        this.assigned.set(p.id, party);
      }
      party.seen = frame;
      this.pose(p, party, time);
    }
    for (const [id, party] of this.assigned) {
      if (party.seen === frame) continue;
      if (party === this.seated) {
        this.rider.release();
        this.seated = null;
      }
      for (const look of party.looks) {
        look.visual.root.visible = false;
        look.inUse = false;
      }
      this.assigned.delete(id);
    }
  }

  /** The riding party gets out: detach it from its old (in-taxi) passenger id. */
  private takeSeated(): Party {
    const party = this.seated!;
    for (const [id, p] of this.assigned) if (p === party) this.assigned.delete(id);
    this.rider.release();
    this.seated = null;
    return party;
  }

  /** New party: 1–3 people on distinct random seats, seeded by the passenger id. */
  private makeParty(id: string): Party {
    const rnd = seededRandom(seedFor(`party-${id}`));
    const count = Math.min(MAX_PARTY, 1 + Math.floor(rnd() * MAX_PARTY));
    const seats = TAXI_COCKPIT.seats.map((_, i) => i);
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [seats[i], seats[j]] = [seats[j]!, seats[i]!];
    }
    const looks: Look[] = [];
    for (let i = 0; i < count; i++) looks.push(this.takeLook());
    return { looks, members: looks.map((l) => l.visual), seats: seats.slice(0, count), facing: 0, seen: 0 };
  }

  /** Next free look, round-robin, so consecutive people differ. */
  private takeLook(): Look {
    const n = this.pool.length;
    for (let k = 0; k < n; k++) {
      const look = this.pool[(this.nextLook + k) % n]!;
      if (look.inUse) continue;
      this.nextLook = (this.nextLook + k + 1) % n;
      look.inUse = true;
      return look;
    }
    throw new Error('passenger pool exhausted');
  }

  private pose(p: Passenger, party: Party, time: number): void {
    if (p.state === 'inTaxi') {
      if (this.seated !== party) {
        this.rider.seat(party.members, party.seats);
        this.seated = party;
      }
      return;
    }
    const v = this.cfg.visuals;
    const sh = v.sidewalkHeight;

    let y = sh;
    let opacity = 1;
    let scale = 1;
    /** How far the party is spread along the kerb: together at the door, apart on the sidewalk. */
    let spread = 1;
    const walking = p.state === 'boarding' || p.state === 'alighting';
    if (p.state === 'waiting') {
      const spot = this.world.spots.get(this.world.ride.pickupSpotId);
      if (spot) party.facing = Math.atan2(spot.x - p.x, spot.z - p.z);
    } else if (walking) {
      const dx = p.state === 'boarding' ? p.x - p.fromX : p.toX - p.fromX;
      const dz = p.state === 'boarding' ? p.z - p.fromZ : p.toZ - p.fromZ;
      if (Math.hypot(dx, dz) > 0.05) party.facing = Math.atan2(dx, dz);
      if (p.state === 'boarding') {
        // Step off the kerb into the taxi door, shrinking and fading at the end.
        const t = Math.min(1, p.stateTime / this.cfg.rides.boardingDuration);
        y = sh * (1 - t);
        const tail = Math.max(0, (t - (1 - FADE_TAIL)) / FADE_TAIL);
        opacity = 1 - tail;
        scale = 1 - 0.3 * tail;
        spread = 1 - t;
      } else {
        const t = Math.min(1, p.stateTime / this.cfg.rides.alightingDuration);
        y = sh * t;
        opacity = Math.min(1, t / 0.15, (1 - t) / 0.4);
        spread = t;
      }
    }

    // Members stand side by side across the walking / facing direction.
    const latX = Math.cos(party.facing);
    const latZ = -Math.sin(party.facing);
    const n = party.members.length;
    for (let i = 0; i < n; i++) {
      const visual = party.members[i]!;
      const offset = (i - (n - 1) / 2) * PARTY_SPACING * spread;
      const x = p.x + latX * offset;
      const z = p.z + latZ * offset;
      const phase = i * 2.1;
      if (p.state === 'waiting') {
        const wave = Math.sin(time * v.passengerWaveHz * Math.PI * 2 + phase);
        visual.arms[1]!.rotation.set(0, 0, WAVE_ARM_ANGLE + WAVE_AMPLITUDE * wave);
        visual.arms[0]!.rotation.set(0, 0, 0.08 + 0.04 * wave);
        for (const leg of visual.legs) leg.rotation.set(0, 0, 0);
      } else if (walking) {
        const swing = Math.sin(time * v.passengerWalkHz * Math.PI * 2 + phase) * WALK_SWING;
        visual.legs[0]!.rotation.set(swing, 0, 0);
        visual.legs[1]!.rotation.set(-swing, 0, 0);
        visual.arms[0]!.rotation.set(-swing * 0.8, 0, 0);
        visual.arms[1]!.rotation.set(swing * 0.8, 0, 0);
      }
      visual.root.visible = true;
      visual.root.position.set(x, y, z);
      visual.root.rotation.set(0, party.facing, 0);
      visual.root.scale.setScalar(scale);
      visual.setOpacity(Math.max(0, opacity));
      const shadow = this.shadowPoints[this.shown.length];
      if (shadow) {
        shadow.x = x;
        shadow.z = z;
        this.shown.push(shadow);
      }
    }
  }
}
