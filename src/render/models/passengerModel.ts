import { seededRandom, seedFor } from '../../level/cityDecor';
import { MeshBuilder, rgb } from './geometryKit';
import { PEOPLE, VEHICLE } from './palette';

// Low-poly person (no skinning) fitting the 0.5 × 0.5 × 1.8 m passenger box. Limbs are separate
// parts hanging from their pivots so the render layer can swing / wave them.

export interface PassengerParts {
  /** Torso, head, hair (and a backpack on some). Origin on the ground. */
  body: MeshBuilder;
  /** Leg hanging down from the hip pivot (origin = hip). */
  leg: MeshBuilder;
  /** Arm hanging down from the shoulder pivot (origin = shoulder). */
  arm: MeshBuilder;
  hipY: number;
  hipX: number;
  shoulderY: number;
  shoulderX: number;
}

const HIP_Y = 0.88;
const SHOULDER_Y = 1.4;
const SHOULDER_X = 0.23;

/** Pivot heights / offsets of the person model, for posing riders in the taxi. */
export const PERSON_RIG = { hipY: HIP_Y, shoulderY: SHOULDER_Y, shoulderX: SHOULDER_X, armLength: 0.62 };

function pick<T>(list: readonly T[], rnd: () => number): T {
  return list[Math.floor(rnd() * list.length)]!;
}

/**
 * Appearance (skin, hair, clothes, bag) is seeded by the passenger id. `driver` = the taxi
 * driver: white shirt, dark trousers, yellow flat cap, no bag.
 */
export function buildPassenger(id: string, driver = false): PassengerParts {
  const rnd = seededRandom(seedFor(`passenger-${id}`));
  const skin = rgb(pick(PEOPLE.skin, rnd));
  const hair = rgb(pick(PEOPLE.hair, rnd));
  const shirt = rgb(driver ? PEOPLE.driverShirt : pick(PEOPLE.shirt, rnd));
  const trousers = rgb(driver ? PEOPLE.driverTrousers : pick(PEOPLE.trousers, rnd));
  const shoes = rgb(pick(PEOPLE.shoes, rnd));

  const body = new MeshBuilder();
  body.box(0, HIP_Y - 0.04, 0, 0.36, 0.6, 0.22, shirt);
  body.box(0, HIP_Y - 0.08, 0, 0.34, 0.1, 0.21, trousers);
  body.box(0, SHOULDER_Y + 0.04, 0, 0.1, 0.1, 0.1, skin);
  body.blob(0, 1.6, 0.01, 0.13, 0.15, 0.13, skin, 3, 6);
  const longHair = rnd() < 0.4;
  body.blob(0, longHair ? 1.62 : 1.66, -0.015, 0.145, longHair ? 0.15 : 0.11, 0.145, hair, 3, 6);
  if (driver) {
    body.box(0, 1.73, 0.0, 0.3, 0.07, 0.3, rgb(VEHICLE.cap));
    body.box(0, 1.73, 0.17, 0.26, 0.03, 0.14, rgb(VEHICLE.cap));
  } else if (rnd() < 0.4) {
    body.box(0, HIP_Y + 0.12, -0.17, 0.28, 0.36, 0.14, rgb(pick(PEOPLE.bag, rnd)));
  }

  const leg = new MeshBuilder();
  leg.box(0, -HIP_Y + 0.08, 0, 0.15, HIP_Y - 0.08, 0.17, trousers);
  leg.box(0, -HIP_Y, 0.04, 0.16, 0.09, 0.26, shoes);

  const arm = new MeshBuilder();
  arm.box(0, -0.56, 0, 0.1, 0.56, 0.12, shirt);
  arm.blob(0, -0.6, 0, 0.06, 0.07, 0.06, skin, 2, 5);

  return { body, leg, arm, hipY: HIP_Y, hipX: 0.09, shoulderY: SHOULDER_Y, shoulderX: SHOULDER_X };
}
