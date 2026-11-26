import type { ColliderKind } from './collision';

export type SimEvent =
  /** New contact between the taxi and anything (fires once per contact start). */
  | { type: 'contact'; otherKind: ColliderKind; impactSpeed: number; x: number; z: number }
  | { type: 'penaltyHit'; otherKind: ColliderKind; amount: number; x: number; z: number }
  | { type: 'pickedUp'; rideNumber: number; bonus: number }
  | { type: 'delivered'; rideNumber: number; bonus: number; score: number }
  | { type: 'gameOver'; score: number; bestScore: number; newBest: boolean };
