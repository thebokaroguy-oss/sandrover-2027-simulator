export type RoundMode = 'round1' | 'round2';
export type DriveLayout = '4wd' | '6wd';
export type ChassisMaterial = 'plywood' | 'pvc' | 'composite';
export type TireCompound = 'rubber' | 'knobby' | 'silicone';
export type CameraPreset =
  | 'chase'
  | 'follow'
  | 'overview'
  | 'side'
  | 'hurdle'
  | 'front'
  | 'topdown';

export type HurdleId =
  | 'start'
  | 'deep_sand'
  | 'conn_1'
  | 'rollers'
  | 'conn_2'
  | 'seesaw'
  | 'conn_3'
  | 'inclined_circle'
  | 'conn_4'
  | 'hanging_bridge'
  | 'finish';

export interface BotConfig {
  id: string;
  name: string;
  driveLayout: DriveLayout;
  chassisMaterial: ChassisMaterial;
  tireCompound: TireCompound;
  /** Length in cm (PDF max 40 cm) */
  lengthCm: number;
  /** Width in cm (PDF max 30 cm) */
  widthCm: number;
  /** Total height including box in cm (PDF max 30 cm) */
  heightCm: number;
  /** Wheel outer diameter in cm */
  wheelDiameterCm: number;
  /** Wheel tread width in cm */
  wheelWidthCm: number;
  /** Ground clearance under chassis belly in cm */
  groundClearanceCm: number;
  /** Per-motor rated stall torque in kg·cm */
  motorTorqueKgCm: number;
  /** Per-motor no-load speed in RPM */
  motorRpm: number;
  /** Battery pack voltage in V (PDF max 24 V) */
  batteryVoltage: number;
  /** Suspension spring stiffness (0.3 soft .. 1.0 stiff) */
  suspensionStiffness: number;
  /** Extra chassis mass adjustment in grams (e.g. electronics/battery/fasteners) */
  extraMassG: number;
  /** Wood thickness of 10x10x5 cm aggregate box in mm (PDF min 3 mm) */
  boxWallMm: number;
}

export interface OverlayFlags {
  showDimensions: boolean;
  showVectors: boolean;
  showSlopeArcs: boolean;
}

export interface HurdleSpec {
  id: HurdleId;
  index: number | null;
  label: string;
  shortLabel: string;
  sStart: number;
  sEnd: number;
  lengthCm: number;
  widthCm: number;
  slopeDeg: number;
  bonusPts: number;
  surface: 'flat' | 'sand' | 'rollers' | 'seesaw' | 'banked' | 'bridge';
  description: string;
  designTip: string;
}

export interface ComplianceCheck {
  label: string;
  measured: string;
  limit: string;
  pass: boolean;
}

export interface ComplianceReport {
  allPass: boolean;
  totalBotMassKg: number;
  totalLoadedMassKg: number;
  checks: ComplianceCheck[];
}

export interface PhysicsAnalysis {
  wheelCount: number;
  totalBotMassKg: number;
  totalLoadedMassKg: number;
  cgHeightCm: number;
  staticTipPitchDeg: number;
  staticTipRollDeg: number;
  maxFreeSpeedMs: number;
  tractionForcePerWheelN: number;
  totalTractionN: number;
  gripLimitFlatN: number;
  reqTorque15DegKgCm: number;
  reqTorque25DegKgCm: number;
  maxClimbGradeDeg: number;
  sandSinkageCm: number;
  sandRollingResistRatio: number;
  rollerGapCm: number;
  rollerBridgeAngleDeg: number;
  rollerClearPass: boolean;
  sloshRiskFactor: number;
  powerDraw25DegW: number;
  estRunTimeMin: number;
}

export interface LiveTelemetry {
  running: boolean;
  finished: boolean;
  stalled: boolean;
  autopilot: boolean;
  elapsedS: number;
  progressS: number;
  totalLengthS: number;
  currentHurdleId: HurdleId;
  currentHurdleLabel: string;
  speedMs: number;
  pitchDeg: number;
  rollDeg: number;
  sandRemainingG: number;
  sandSpilledG: number;
  handTouches: number;
  maxHandTouches: number;
  wheelSlipPct: number;
  motorTorqueUtilPct: number;
  currentDrawA: number;
  powerW: number;
  peakAccelG: number;
  seesawAngleDeg: number;
  bridgeSagCm: number;
  hurdlesCleared: HurdleId[];
  hurdlesTouched: HurdleId[];
  scoreA: number;
  scoreB: number;
  scoreC: number;
  scoreTotal: number;
}

export interface SimCallbacks {
  onTelemetry: (t: LiveTelemetry) => void;
  onWebglError?: (msg: string) => void;
}
