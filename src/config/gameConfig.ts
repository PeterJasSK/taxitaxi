// Single tuning config: every gameplay number lives here (metres, seconds, radians).
// Values are starting points, tuned during the F1 playtest and in F3.

export interface Dimensions {
  width: number;
  depth: number;
  height: number;
}

export interface VehicleDimensions {
  length: number;
  width: number;
  height: number;
}

export interface QualityTier {
  dprMax: number;
  antialias: boolean;
  shadows: boolean;
  /** Model detail: 'low' drops inset window geometry and half the rooftop props. */
  detail: 'high' | 'low';
  shadowMapSize: number;
  /** Soft blob shadows under vehicles + darkened building bases (tiers without a shadow map). */
  blobShadows: boolean;
}

/** Render-only tuning (presentation; never read by the simulation). */
export interface VisualsConfig {
  seed: number;
  exposure: number;
  envIntensity: number;
  sunIntensity: number;
  hemiIntensity: number;
  fogNear: number;
  fogFar: number;
  sidewalkHeight: number;
  wheelRadius: number;
  brakeLightDecel: number;
  brakeLightHold: number;
  policeLightHz: number;
  passengerWaveHz: number;
  passengerWalkHz: number;
  markerPulseHz: number;
  beaconHeight: number;
  groundFloorHeight: number;
  storeyHeight: number;
  roofPropDensity: number;
  /** Prebuilt passenger looks, reused round-robin (no model is built during play). */
  passengerPoolSize: number;
  coffeeSpinHz: number;
  /** Free height under a tunnel bridge, and the bridge length along the passage. */
  tunnelClearance: number;
  tunnelLength: number;
  /** Riders in the open taxi: body lean (rad) per m/s² of sideways / forward acceleration. */
  riderLeanGain: number;
  riderPitchGain: number;
  /** The passenger over-reacts by this factor (comedy). */
  riderComedy: number;
  /** Lean spring: natural frequency (Hz) and damping ratio (low = wobbly). */
  riderSpringHz: number;
  riderDamping: number;
  riderMaxLean: number;
  /** Impact speed (m/s) that flings the passenger out to hang on the roll bar, and for how long. */
  riderCrashImpact: number;
  riderHangTime: number;
}

/** Sound tuning (presentation; never read by the simulation). Volumes are linear gains 0..1. */
export interface AudioConfig {
  master: number;
  sfx: number;
  music: number;
  engineIdleHz: number;
  engineMaxHz: number;
  engineBoostHz: number;
  engineVolume: number;
  /** Static hits slower than this make no sound. */
  minImpactSpeed: number;
  maxVoices: number;
  /** Seconds left below which a warning tick plays every second. */
  lowTimeWarning: number;
  /** Music gain multiplier while paused. */
  musicPauseDuck: number;
}

export interface GameConfig {
  sim: { stepHz: number; maxFrameTime: number };
  rules: {
    startTime: number;
    maxTime: number;
    bonusStart: number;
    bonusDecay: number;
    bonusMin: number;
    penaltyCivilian: number;
    penaltyParked: number;
    penaltyPolice: number;
    hitCooldown: number;
  };
  rides: {
    triggerRadius: number;
    triggerMaxSpeed: number;
    minPickupDistance: number;
    minRideDistance: number;
    boardingDuration: number;
    alightingDuration: number;
  };
  taxi: VehicleDimensions & {
    wheelbase: number;
    maxSpeed: number;
    maxReverseSpeed: number;
    accel: number;
    brakeDecel: number;
    coastDecel: number;
    maxSteerAngle: number;
    steerSpeed: number;
    highSpeedSteerFactor: number;
    stopThreshold: number;
    collisionBounce: number;
    contactMargin: number;
  };
  vehicles: {
    civilian: VehicleDimensions & { cruiseSpeed: number };
    police: VehicleDimensions & { cruiseSpeed: number };
    parked: VehicleDimensions;
    aiAccel: number;
    aiBrakeDecel: number;
    aiComfortDecel: number;
    followDistance: number;
    sensorRange: number;
    sensorHalfWidth: number;
    blockedGhostTimeout: number;
    ghostDuration: number;
    /** AI car mass as a fraction of the taxi's (0.5 = the taxi is twice as heavy and shoves them). */
    aiMassRatio: number;
    /** Seconds an AI car stays stopped (and pushable) after the taxi hits it. */
    hitStunTime: number;
    /** Deceleration of a knocked AI car sliding to a stop, m/s². */
    knockFriction: number;
    /** Seconds a knocked car takes to merge back onto its route lane. */
    recoverTime: number;
  };
  obstacles: { lamp: Dimensions; signalPole: Dimensions; planter: Dimensions };
  passenger: Dimensions;
  trafficLights: { green: number; amber: number; allRed: number };
  camera: {
    height: number;
    distance: number;
    lookAhead: number;
    fov: number;
    yawSmoothing: number;
    positionSmoothing: number;
    menuShot: { centerX: number; centerZ: number; radius: number; height: number; orbitSpeed: number };
    /** Fade from black on Start / Restart; the timer is held until it ends. */
    startFadeTime: number;
    /** Closer chase camera on phones (small landscape screens): replaces height / distance / lookAhead. */
    mobileChase: { height: number; distance: number; lookAhead: number };
  };
  coffee: {
    activeCount: number;
    triggerRadius: number;
    minSpacing: number;
    respawnTime: number;
    respawnMinDistance: number;
    timeBonus: number;
    boostTime: number;
    boostSpeedMul: number;
    boostAccelMul: number;
    /** Seconds over which the boosted speed cap eases back to normal. */
    boostFadeTime: number;
  };
  fade: { opacity: number; speed: number };
  feedback: {
    flashHz: number;
    popupDuration: number;
    sparkCount: number;
    policeSparkCount: number;
    sparkSize: number;
    sparkDuration: number;
    sparkMinImpactSpeed: number;
    hitOverlayDuration: number;
    policeOverlayDuration: number;
    bigImpactSpeed: number;
    shakeAmplitude: number;
    shakeDuration: number;
    policeShakeAmplitude: number;
    policeShakeDuration: number;
  };
  render: { desktop: QualityTier; mobile: QualityTier };
  visuals: VisualsConfig;
  audio: AudioConfig;
  storage: { bestScoreKey: string; settingsKey: string };
}

export const gameConfig: GameConfig = {
  sim: { stepHz: 60, maxFrameTime: 0.25 },
  rules: {
    startTime: 40,
    maxTime: 30,
    bonusStart: 16,
    bonusDecay: 0.9,
    bonusMin: 8,
    penaltyCivilian: 5,
    penaltyParked: 5,
    penaltyPolice: 10,
    hitCooldown: 10,
  },
  rides: {
    triggerRadius: 5,
    triggerMaxSpeed: 5,
    minPickupDistance: 60,
    minRideDistance: 80,
    boardingDuration: 0.6,
    alightingDuration: 0.8,
  },
  taxi: {
    length: 4.5,
    width: 1.9,
    height: 1.5,
    wheelbase: 2.7,
    maxSpeed: 16,
    maxReverseSpeed: 5,
    accel: 6,
    brakeDecel: 28,
    coastDecel: 2.5,
    maxSteerAngle: 0.6,
    steerSpeed: 3,
    highSpeedSteerFactor: 0.5,
    stopThreshold: 0.3,
    collisionBounce: 0.3,
    contactMargin: 0.1,
  },
  vehicles: {
    civilian: { length: 4.4, width: 1.8, height: 1.5, cruiseSpeed: 9 },
    police: { length: 4.8, width: 1.9, height: 1.6, cruiseSpeed: 11 },
    parked: { length: 4.4, width: 1.8, height: 1.5 },
    aiAccel: 3,
    aiBrakeDecel: 8,
    aiComfortDecel: 4,
    followDistance: 3,
    sensorRange: 30,
    sensorHalfWidth: 1.6,
    blockedGhostTimeout: 4,
    ghostDuration: 2,
    aiMassRatio: 0.5,
    hitStunTime: 10,
    knockFriction: 8,
    recoverTime: 1.5,
  },
  obstacles: {
    lamp: { width: 0.3, depth: 0.3, height: 5 },
    signalPole: { width: 0.3, depth: 0.3, height: 4.5 },
    planter: { width: 4, depth: 4, height: 0.8 },
  },
  passenger: { width: 0.5, depth: 0.5, height: 1.8 },
  trafficLights: { green: 8, amber: 2, allRed: 1 },
  camera: {
    height: 22,
    distance: 10,
    lookAhead: 4,
    fov: 50,
    yawSmoothing: 4,
    positionSmoothing: 8,
    menuShot: { centerX: 0, centerZ: 0, radius: 110, height: 70, orbitSpeed: 0.05 },
    startFadeTime: 0.35,
    mobileChase: { height: 14, distance: 7, lookAhead: 5 },
  },
  coffee: {
    activeCount: 8,
    triggerRadius: 2.2,
    minSpacing: 25,
    respawnTime: 8,
    respawnMinDistance: 40,
    timeBonus: 3,
    boostTime: 4,
    boostSpeedMul: 1.3,
    boostAccelMul: 1.5,
    boostFadeTime: 1,
  },
  fade: { opacity: 0.3, speed: 6 },
  feedback: {
    flashHz: 8,
    popupDuration: 1.0,
    sparkCount: 40,
    policeSparkCount: 90,
    sparkSize: 18,
    sparkDuration: 0.6,
    sparkMinImpactSpeed: 3,
    hitOverlayDuration: 0.3,
    policeOverlayDuration: 0.9,
    bigImpactSpeed: 7,
    shakeAmplitude: 0.35,
    shakeDuration: 0.3,
    policeShakeAmplitude: 0.9,
    policeShakeDuration: 0.6,
  },
  render: {
    desktop: { dprMax: 2, antialias: true, shadows: true, detail: 'high', shadowMapSize: 2048, blobShadows: false },
    mobile: { dprMax: 1.5, antialias: false, shadows: false, detail: 'low', shadowMapSize: 0, blobShadows: true },
  },
  visuals: {
    seed: 7,
    exposure: 1.0,
    envIntensity: 0.6,
    sunIntensity: 2.4,
    hemiIntensity: 1.0,
    fogNear: 180,
    fogFar: 420,
    sidewalkHeight: 0.06,
    wheelRadius: 0.33,
    brakeLightDecel: 3,
    brakeLightHold: 0.3,
    policeLightHz: 3,
    passengerWaveHz: 2,
    passengerWalkHz: 3,
    markerPulseHz: 1.2,
    beaconHeight: 30,
    groundFloorHeight: 4.2,
    storeyHeight: 3.2,
    roofPropDensity: 1.0,
    passengerPoolSize: 9,
    coffeeSpinHz: 0.4,
    tunnelClearance: 4.5,
    tunnelLength: 14,
    riderLeanGain: 0.016,
    riderPitchGain: 0.02,
    riderComedy: 2.8,
    riderSpringHz: 2.0,
    riderDamping: 0.12,
    riderMaxLean: 1.15,
    riderCrashImpact: 4,
    riderHangTime: 2.6,
  },
  audio: {
    master: 0.8,
    sfx: 0.9,
    music: 0.35,
    engineIdleHz: 55,
    engineMaxHz: 180,
    engineBoostHz: 220,
    engineVolume: 0.25,
    minImpactSpeed: 1.5,
    maxVoices: 12,
    lowTimeWarning: 5,
    musicPauseDuck: 0.3,
  },
  storage: { bestScoreKey: 'taxitaxi.bestScore', settingsKey: 'taxitaxi.settings' },
};
