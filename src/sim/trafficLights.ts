import type { GameConfig } from '../config/gameConfig';
import type { LightAxis, TrafficLight } from '../level/types';

export type LightColor = 'green' | 'amber' | 'red';

export interface LightRuntime {
  id: string;
  phaseOffset: number;
  cycleTime: number;
}

export function createLights(defs: TrafficLight[]): LightRuntime[] {
  return defs.map((d) => ({ id: d.id, phaseOffset: d.phaseOffset, cycleTime: 0 }));
}

export function resetLights(lights: LightRuntime[]): void {
  for (const l of lights) l.cycleTime = 0;
}

export function stepLights(lights: LightRuntime[], dt: number): void {
  for (const l of lights) l.cycleTime += dt;
}

/** NS and EW phases are opposed: Green -> Amber -> Red (with an all-red gap between them). */
export function lightColor(light: LightRuntime, axis: LightAxis, cfg: GameConfig): LightColor {
  const { green, amber, allRed } = cfg.trafficLights;
  const half = green + amber + allRed;
  const t = (light.cycleTime + light.phaseOffset) % (2 * half);
  const local = axis === 'ns' ? t : t - half;
  if (local < 0) return 'red';
  if (local < green) return 'green';
  if (local < green + amber) return 'amber';
  return 'red';
}
