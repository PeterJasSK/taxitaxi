import {
  type BufferGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { GameConfig, QualityTier, VehicleDimensions } from '../config/gameConfig';
import type { Building, BuildingDecor, CityDecor, LevelDefinition, LightAxis } from '../level/types';
import type { LightColor } from '../sim/trafficLights';
import { buildBackdrop } from './models/backdrop';
import { buildBuilding } from './models/buildingModel';
import { buildCoffeeCup } from './models/coffeeModel';
import { MeshBuilder, rgb, splitByQuadrant } from './models/geometryKit';
import { buildGround } from './models/groundModel';
import { buildDestinationMarker, buildPickupMarker } from './models/markerModels';
import { fadeClone, materials, paint, unlitMaterial } from './models/materials';
import { LENS_COLORS, MARKER, VEHICLE } from './models/palette';
import { buildPassenger } from './models/passengerModel';
import { buildStreetFurniture } from './models/streetFurniture';
import { bodyTypeFor, buildVehicle, VAN_HEIGHT, type BodyType, type VehicleModelKind, type VehicleParts } from './models/vehicleModels';

// RenderBinding: the single place that turns an entity into a visual. F2 builds procedural
// models (src/render/models/) at the entity's exact hitbox / footprint size and hands back
// typed handles, so the rest of the render layer never touches materials directly.

export interface FadeTarget {
  setOpacity(opacity: number): void;
}

export interface BuildingVisual extends FadeTarget {
  root: Object3D;
}

export interface VehicleVisual {
  root: Group;
  /** Steering pivots (front-left, front-right). */
  frontPivots: Object3D[];
  /** Wheel meshes that spin about local x (all four). */
  wheels: Object3D[];
  setFlash(on: boolean): void;
  setLights(brake: boolean, reverse: boolean): void;
  /** Police only: which half of the light bar is lit. */
  setPoliceBar(lit: 'red' | 'blue'): void;
}

export interface PassengerVisual {
  root: Group;
  legs: Object3D[];
  arms: Object3D[];
  setOpacity(opacity: number): void;
  dispose(): void;
}

export interface TrafficLightVisual {
  root: Object3D;
  setState(lightId: string, axis: LightAxis, color: LightColor): void;
}

export interface MarkerVisual {
  root: Object3D;
  update(time: number): void;
}

export interface CoffeeVisual {
  root: Object3D;
  /** Spins / bobs the cup; `phase` staggers cups so they do not move in lockstep. */
  update(time: number, phase: number): void;
}

function mesh(geometry: BufferGeometry, material: Material, shadows = true): Mesh {
  const m = new Mesh(geometry, material);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  return m;
}

// --- Static city ------------------------------------------------------------------------

/** Ground, street furniture, parked cars and backdrop as a few merged meshes + switchable lenses. */
export function createCityStatic(level: LevelDefinition, decor: CityDecor, cfg: GameConfig, tier: QualityTier): { root: Group; lights: TrafficLightVisual } {
  const m = materials();
  const root = new Group();

  const ground = mesh(buildGround(level, decor, cfg, tier).build(), m.ground);
  ground.castShadow = false;
  root.add(ground);

  const body = new MeshBuilder();
  const glass = new MeshBuilder();
  const paintBatch = new MeshBuilder();
  const lenses = new Map<string, MeshBuilder>();
  buildStreetFurniture(level, decor, tier, { body, glass, lenses });

  const pc = cfg.vehicles.parked;
  const vanDims = { ...pc, height: VAN_HEIGHT };
  for (const car of level.parkedCars) {
    const van = car.body === 'van';
    const parts = vehicleParts('civilian', van ? 'van' : bodyTypeFor(car.id), van ? vanDims : pc, cfg, tier);
    for (const b of [body, glass, paintBatch]) b.pushAt(car.x, 0, car.z, car.heading);
    paintBatch.append(parts.paint, rgb(car.color));
    body.append(parts.detail);
    body.append(parts.tail, rgb(VEHICLE.tailOff));
    glass.append(parts.glass);
    for (const w of parts.wheelPositions) {
      body.pushAt(w.x, w.y, w.z);
      body.append(parts.wheel);
      body.pop();
    }
    for (const b of [body, glass, paintBatch]) b.pop();
  }

  // The city-wide batches are split into quadrants so off-screen parts are culled (camera + shadow map).
  for (const [builder, material] of [[body, m.body], [glass, m.glass], [paintBatch, m.paintBase]] as const) {
    for (const piece of splitByQuadrant(builder.build())) root.add(mesh(piece, material));
  }
  const backdrop = mesh(buildBackdrop(level.bounds).build(), m.body, false);
  root.add(backdrop);

  // Lit lenses per light -> axis -> colour, looked up without building strings every frame.
  type LensSet = Partial<Record<LightColor, Mesh>> & { shown?: LightColor };
  const lensSets = new Map<string, Record<LightAxis, LensSet>>();
  for (const [key, builder] of lenses) {
    const [lightId, axis, color] = key.split(':') as [string, LightAxis, LightColor];
    const lens = new Mesh(builder.build(), unlitMaterial(LENS_COLORS[color]));
    lens.visible = false;
    let sets = lensSets.get(lightId);
    if (!sets) {
      sets = { ns: {}, ew: {} };
      lensSets.set(lightId, sets);
    }
    sets[axis][color] = lens;
    root.add(lens);
  }

  return {
    root,
    lights: {
      root,
      setState(lightId, axis, color) {
        const set = lensSets.get(lightId)?.[axis];
        if (!set || set.shown === color) return;
        if (set.shown) set[set.shown]!.visible = false;
        const lens = set[color];
        if (lens) lens.visible = true;
        set.shown = color;
      },
    },
  };
}

// --- Buildings -----------------------------------------------------------------------------

/** `yMin` > 0 builds a tunnel bridge: `def.height` is its top, its underside sits at `yMin`. */
export function createBuildingVisual(def: Building, decor: BuildingDecor, cfg: GameConfig, tier: QualityTier, yMin = 0): BuildingVisual {
  const m = materials();
  const elevated = yMin > 0;
  const g = buildBuilding(elevated ? { ...def, height: def.height - yMin } : def, decor, cfg, tier, elevated);
  const body = mesh(g.body.build(), m.body);
  const glass = mesh(g.glass.build(), m.glass);
  const root = new Group();
  root.add(body, glass);
  root.position.set(def.x, yMin, def.z);
  root.rotation.y = def.heading;
  // Per-building transparent variants, swapped in only while the building fades.
  const fadeBody = fadeClone(m.body);
  const fadeGlass = fadeClone(m.glass);
  return {
    root,
    setOpacity(opacity) {
      const faded = opacity < 0.999;
      body.material = faded ? fadeBody : m.body;
      glass.material = faded ? fadeGlass : m.glass;
      fadeBody.opacity = fadeGlass.opacity = opacity;
    },
  };
}

// --- Vehicles ------------------------------------------------------------------------------

const partsCache = new Map<string, VehicleParts>();
const geometryCache = new Map<string, Record<'paint' | 'detail' | 'glass' | 'tail' | 'reverse' | 'wheel' | 'barRed' | 'barBlue', BufferGeometry | null>>();

function vehicleKey(kind: VehicleModelKind, type: BodyType, d: VehicleDimensions, tier: QualityTier): string {
  return `${kind}:${type}:${d.length}:${d.width}:${d.height}:${tier.detail}`;
}

function vehicleParts(kind: VehicleModelKind, type: BodyType, dims: VehicleDimensions, cfg: GameConfig, tier: QualityTier): VehicleParts {
  const key = vehicleKey(kind, type, dims, tier);
  let parts = partsCache.get(key);
  if (!parts) {
    parts = buildVehicle(kind, type, dims, cfg, tier);
    partsCache.set(key, parts);
  }
  return parts;
}

export function createVehicleVisual(kind: VehicleModelKind, id: string, color: string, dims: VehicleDimensions, cfg: GameConfig, tier: QualityTier): VehicleVisual {
  const type: BodyType = kind === 'civilian' ? bodyTypeFor(id) : 'sedan';
  const parts = vehicleParts(kind, type, dims, cfg, tier);
  const key = vehicleKey(kind, type, dims, tier);
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = {
      paint: parts.paint.build(),
      detail: parts.detail.build(),
      glass: parts.glass.build(),
      tail: parts.tail.build(),
      reverse: parts.reverse.build(),
      wheel: parts.wheel.build(),
      barRed: parts.barRed?.build() ?? null,
      barBlue: parts.barBlue?.build() ?? null,
    };
    geometryCache.set(key, geo);
  }

  const m = materials();
  // The taxi owns its materials so the cooldown flash never touches other cars.
  const own = kind === 'taxi';
  const paintColor = kind === 'taxi' ? VEHICLE.taxi : kind === 'police' ? VEHICLE.policeBody : color;
  const paintMat = own ? paint(paintColor).clone() : paint(paintColor);
  const detailMat = own ? m.body.clone() : m.body;
  const glassMat = own ? m.glass.clone() : m.glass;
  const tailMat = new MeshBasicMaterial({ color: VEHICLE.tailOff, toneMapped: false });

  const root = new Group();
  const reverse = new Mesh(geo.reverse!, unlitMaterial(VEHICLE.reverse));
  reverse.visible = false;
  root.add(mesh(geo.paint!, paintMat), mesh(geo.detail!, detailMat), mesh(geo.glass!, glassMat), new Mesh(geo.tail!, tailMat), reverse);

  const frontPivots: Object3D[] = [];
  const wheels: Object3D[] = [];
  parts.wheelPositions.forEach((p, i) => {
    const wheel = mesh(geo.wheel!, detailMat);
    wheels.push(wheel);
    if (i < 2) {
      const pivot = new Group();
      pivot.position.set(p.x, p.y, p.z);
      pivot.add(wheel);
      frontPivots.push(pivot);
      root.add(pivot);
    } else {
      wheel.position.set(p.x, p.y, p.z);
      root.add(wheel);
    }
  });

  let barRedMat: MeshBasicMaterial | null = null;
  let barBlueMat: MeshBasicMaterial | null = null;
  if (geo.barRed && geo.barBlue) {
    barRedMat = new MeshBasicMaterial({ color: VEHICLE.barRedOff, toneMapped: false });
    barBlueMat = new MeshBasicMaterial({ color: VEHICLE.barBlueOff, toneMapped: false });
    root.add(new Mesh(geo.barRed, barRedMat), new Mesh(geo.barBlue, barBlueMat));
  }

  const flashMats: MeshStandardMaterial[] = own ? [paintMat, detailMat, glassMat] : [];
  let flashing = false;
  let brakeOn = false;

  return {
    root,
    frontPivots,
    wheels,
    setFlash(on) {
      if (on === flashing) return;
      flashing = on;
      for (const mat of flashMats) {
        mat.emissive.set(on ? '#ffffff' : '#000000');
        mat.emissiveIntensity = on ? 0.9 : 1;
      }
    },
    setLights(brake, rev) {
      if (brake !== brakeOn) {
        brakeOn = brake;
        tailMat.color.set(brake ? VEHICLE.tailOn : VEHICLE.tailOff);
      }
      reverse.visible = rev;
    },
    setPoliceBar(lit) {
      barRedMat?.color.set(lit === 'red' ? VEHICLE.barRedOn : VEHICLE.barRedOff);
      barBlueMat?.color.set(lit === 'blue' ? VEHICLE.barBlueOn : VEHICLE.barBlueOff);
    },
  };
}

// --- Passengers ------------------------------------------------------------------------------

export function createPassengerVisual(id: string, driver = false): PassengerVisual {
  const parts = buildPassenger(id, driver);
  const material = materials().body.clone();
  material.transparent = true;
  const bodyGeo = parts.body.build();
  const legGeo = parts.leg.build();
  const armGeo = parts.arm.build();

  const root = new Group();
  root.add(mesh(bodyGeo, material));
  const limb = (geometry: BufferGeometry, x: number, y: number): Object3D => {
    const pivot = new Group();
    pivot.position.set(x, y, 0);
    pivot.add(mesh(geometry, material));
    root.add(pivot);
    return pivot;
  };
  const legs = [limb(legGeo, parts.hipX, parts.hipY), limb(legGeo, -parts.hipX, parts.hipY)];
  const arms = [limb(armGeo, parts.shoulderX, parts.shoulderY), limb(armGeo, -parts.shoulderX, parts.shoulderY)];

  return {
    root,
    legs,
    arms,
    setOpacity(opacity) {
      material.opacity = opacity;
    },
    dispose() {
      bodyGeo.dispose();
      legGeo.dispose();
      armGeo.dispose();
      material.dispose();
    },
  };
}

// --- Markers -------------------------------------------------------------------------------------

export function createPickupMarker(cfg: GameConfig): MarkerVisual {
  return buildPickupMarker(cfg.rides.triggerRadius, MARKER.pickup, cfg.visuals.markerPulseHz);
}

export function createDestinationMarker(cfg: GameConfig): MarkerVisual {
  return buildDestinationMarker(cfg.rides.triggerRadius, MARKER.dropoff, cfg.visuals.beaconHeight, cfg.visuals.markerPulseHz);
}

// --- Coffee ----------------------------------------------------------------------------------------

const COFFEE_BOB = 0.12;

export function createCoffeeVisual(cfg: GameConfig): CoffeeVisual {
  const { root, cup } = buildCoffeeCup();
  const baseY = cup.position.y;
  const spin = cfg.visuals.coffeeSpinHz * Math.PI * 2;
  return {
    root,
    update(time, phase) {
      cup.rotation.y = time * spin + phase;
      cup.position.y = baseY + COFFEE_BOB * Math.sin(time * 2.4 + phase);
    },
  };
}
