import type { BuildingStyle } from '../../level/types';

// Every colour the procedural models use. Sunny-afternoon, saturated low-poly palette.

export const GROUND = {
  asphalt: '#3b3f46',
  sidewalk: '#c4beb2',
  kerb: '#e2ddd2',
  marking: '#f4f2ea',
  plaza: '#dccfb4',
  plazaLine: '#b9a98a',
  outer: '#b9b3a6',
};

export interface StylePalette {
  walls: string[];
  trim: string;
  roof: string[];
  glass: string[];
  frame: string;
}

export const STYLES: Record<BuildingStyle, StylePalette> = {
  shopRow: {
    walls: ['#e9c99c', '#dea08a', '#c3d8bf', '#eadcc0', '#cdb5d8', '#a7c9dc', '#f0b97a'],
    trim: '#f6f1e6',
    roof: ['#77716b', '#6a6f74', '#8a7a6a'],
    glass: ['#6f9cbf', '#7fa9c4'],
    frame: '#f6f1e6',
  },
  brickCorner: {
    walls: ['#a8563f', '#93493a', '#b8664a', '#9e5c47', '#8a4f3e'],
    trim: '#efe5d3',
    roof: ['#5d5a58', '#6b625b'],
    glass: ['#5f88a8', '#6e93ae'],
    frame: '#efe5d3',
  },
  apartment: {
    walls: ['#ddd6c6', '#c4ced5', '#e6d6b2', '#c2cbb0', '#e3c7b5'],
    trim: '#f4f1ea',
    roof: ['#6c6f72', '#7a7470'],
    glass: ['#6c98b8', '#77a0bb'],
    frame: '#8d8f91',
  },
  office: {
    walls: ['#8e9aa7', '#6f7d8b', '#a7b0b9', '#7b8794'],
    trim: '#d9dee3',
    roof: ['#5f6469', '#6a6e72'],
    glass: ['#3f78a6', '#2f6a92', '#4f8db6', '#3c7f9a'],
    frame: '#2f3a44',
  },
  hotel: {
    walls: ['#ece3cf', '#d9c4a2', '#e8d2c2', '#d6d9de'],
    trim: '#b59a6b',
    roof: ['#5e5b57', '#6d665e'],
    glass: ['#5d8fb3', '#6a98b5'],
    frame: '#b59a6b',
  },
};

export const AWNINGS = ['#d9412f', '#2f7d4f', '#2f5fa8', '#e0a521', '#8c3a7a', '#1f8a8a', '#e06a2c'];
export const AWNING_STRIPE = '#f6f1e6';
export const SHOP_DOOR = '#4a3426';
export const SIGN_BOARD = '#2b2f36';

export const ROOF = {
  hvac: '#c9ccce',
  hvacDark: '#3b3f44',
  vent: '#9ea4a9',
  tankWood: '#8a5a36',
  tankMetal: '#a9b0b5',
  hut: '#b7b1a7',
  antenna: '#6d7278',
  solar: '#253a63',
  solarFrame: '#c9ccce',
  garden: '#5f9a3e',
  gardenDark: '#4a8232',
  gravel: '#8d877e',
};

export const FURNITURE = {
  pole: '#3b3f45',
  poleBase: '#2c2f33',
  lampHead: '#2c2f33',
  lampGlow: '#fff4cf',
  signalHousing: '#23272b',
  signalBack: '#e0b31b',
  lensOff: '#3a3a3a',
  planterStone: '#b3aa9b',
  planterTop: '#c9c1b3',
  soil: '#5a4534',
  trunk: '#6b4a2f',
  foliage: ['#4f9a3a', '#3f8a35', '#64a843', '#2f7a3a'],
  shrub: ['#4c8f3b', '#5ea045', '#3d7d34'],
  flowers: ['#e2384d', '#f2c230', '#e86fb0', '#9b59d0', '#ffffff', '#ff8a2a'],
  stone: '#bdb5a6',
  water: '#4aa6dc',
  waterJet: '#dff3ff',
};

export const LENS_COLORS = { red: '#ff3b2f', amber: '#ffb21a', green: '#3dff7a' } as const;

export const VEHICLE = {
  /** Open taxi cockpit. */
  interior: '#2f2623',
  seat: '#8c2f22',
  seatDark: '#6e241b',
  rollBar: '#2a2c30',
  steering: '#1d1e20',
  cap: '#f5c400',
  tyre: '#1c1d1f',
  hub: '#b9bec3',
  trim: '#2a2c30',
  bumper: '#3a3d42',
  headlight: '#fff7dc',
  tailOff: '#5a1010',
  tailOn: '#ff2a1f',
  reverse: '#ffffff',
  plate: '#f2f2ea',
  glass: '#22323f',
  taxi: '#f5c400',
  checkerDark: '#1b1b1b',
  checkerLight: '#f7f7f7',
  roofSign: '#fdfbf2',
  policeBody: '#f4f6f8',
  policeBlue: '#1d2f5c',
  barBase: '#2a2c30',
  barRedOff: '#5a0f0f',
  barRedOn: '#ff2020',
  barBlueOff: '#0f1f5a',
  barBlueOn: '#2a6bff',
};

export const PEOPLE = {
  skin: ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#5c3b28'],
  hair: ['#2b1d14', '#5a3a22', '#a56b3a', '#d9b26a', '#1a1a1a', '#8a8a8a'],
  shirt: ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#ecf0f1', '#1abc9c', '#ff6fa8'],
  trousers: ['#2c3e50', '#34495e', '#5d4037', '#1f2a44', '#7f8c8d', '#3b3b3b'],
  shoes: ['#1b1b1b', '#5a3a22', '#f0f0f0'],
  bag: ['#7a4a2a', '#2b2b2b', '#a83232', '#3a5f8a'],
  driverShirt: '#f4f4ef',
  driverTrousers: '#2b2b2b',
};

export const BACKDROP = ['#9aa7b4', '#a7b2bd', '#8e9cab', '#b2bac3', '#95a3ae'];
export const BACKDROP_ROOF = '#7c8792';

export const SKY = { top: '#4f8fd6', horizon: '#cfe3f2', bottom: '#d9e4ea' };

export const MARKER = { pickup: '#36d66b', dropoff: '#ff8a1f' };

export const COFFEE = { cup: '#f7f3ea', sleeve: '#9a5b2e', lid: '#4a2c1c', ring: '#ffb347', steam: '#ffffff', trail: '#ff9a2e' };

/** Bridge underside and the lit strip along a tunnel ceiling; floor paving inside passages. */
export const TUNNEL = { soffit: '#3b3d42', light: '#fff1c2', floor: '#a59c8e', floorLine: '#8c8477' };
