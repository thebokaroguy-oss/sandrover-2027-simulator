import type {
  BotConfig,
  ComplianceReport,
  HurdleId,
  HurdleSpec,
  PhysicsAnalysis,
} from './types';

export const GRAVITY = 9.81;
export const SAND_LOAD_G = 500;
export const ARENA_WIDTH_M = 0.6;
export const MAX_TIME_S = 300;
export const MAX_TIME_NOTE_S = 360;
export const MAX_HAND_TOUCHES = 5;

/** Exact aggregate box dimensions from Kshitij 2027 PDF (10 × 10 × 5 cm) */
export const AGG_BOX_L_CM = 10;
export const AGG_BOX_W_CM = 10;
export const AGG_BOX_H_CM = 5;

/** Track roller physical geometry */
export const ROLLER_RADIUS_M = 0.024;
export const ROLLER_PITCH_M = 0.09; // ~9 cm center-to-center spacing
export const ROLLER_COUNT = 28;

/**
 * Exact Round 1 arena sequence from Kshitij 2027 Sandrover PDF.
 * Total obstacle length = 250 + 250 + 250 + 250 + 100 = 1100 cm (11.0 m)
 * Plus brief flat start/connector/finish pads for smooth wheel entry/exit.
 */
export const TRACK_SEGMENTS: HurdleSpec[] = [
  {
    id: 'start',
    index: null,
    label: 'Start Pad',
    shortLabel: 'Start',
    sStart: 0.0,
    sEnd: 0.7,
    lengthCm: 70,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Level plywood launch zone. Timer starts on departure.',
    designTip: 'Keep CG low and centered beneath the 10×10×5 cm aggregate box.',
  },
  {
    id: 'deep_sand',
    index: 1,
    label: '1. Deep Sand',
    shortLabel: 'Deep Sand',
    sStart: 0.7,
    sEnd: 3.2,
    lengthCm: 250,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 6,
    surface: 'sand',
    description:
      '250 cm sunken trough filled with loose coarse sand. High rolling resistance and wheel sinkage.',
    designTip:
      'Wide tires (≥4 cm) and 6WD cut ground pressure and prevent bogging down.',
  },
  {
    id: 'conn_1',
    index: null,
    label: 'Transition 1',
    shortLabel: 'Pad 1',
    sStart: 3.2,
    sEnd: 3.55,
    lengthCm: 35,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Short plywood transition onto the roller bed.',
    designTip: 'Ease throttle slightly to settle sand before hitting rollers.',
  },
  {
    id: 'rollers',
    index: 2,
    label: '2. Rollers',
    shortLabel: 'Rollers',
    sStart: 3.55,
    sEnd: 6.05,
    lengthCm: 250,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 6,
    surface: 'rollers',
    description:
      '250 cm bed of free-spinning galvanized steel rollers with slight uneven heights.',
    designTip:
      'Wheels ≥9 cm diameter bridge between rollers without dropping in and jolting sand.',
  },
  {
    id: 'conn_2',
    index: null,
    label: 'Transition 2',
    shortLabel: 'Pad 2',
    sStart: 6.05,
    sEnd: 6.4,
    lengthCm: 35,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Approach apron to the seesaw entry edge.',
    designTip: 'Line up straight before ascending the 15° seesaw ramp.',
  },
  {
    id: 'seesaw',
    index: 3,
    label: '3. Sea-Saw',
    shortLabel: 'Sea-Saw',
    sStart: 6.4,
    sEnd: 8.9,
    lengthCm: 250,
    widthCm: 60,
    slopeDeg: 15,
    bonusPts: 4,
    surface: 'seesaw',
    description:
      '250 cm dynamic hinged plank balanced at mid-span with ±15° tilt travel.',
    designTip:
      'Slow down crossing the center fulcrum so the plank tips gently instead of slamming.',
  },
  {
    id: 'conn_3',
    index: null,
    label: 'Transition 3',
    shortLabel: 'Pad 3',
    sStart: 8.9,
    sEnd: 9.25,
    lengthCm: 35,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Level exit pad (houses optional on-spot rib bump in Round 2).',
    designTip: 'Round 2 can include extra on-spot obstacles along transitions.',
  },
  {
    id: 'inclined_circle',
    index: 4,
    label: '4. Inclined Circular Path',
    shortLabel: 'Inclined Curve',
    sStart: 9.25,
    sEnd: 11.75,
    lengthCm: 250,
    widthCm: 60,
    slopeDeg: 15,
    bonusPts: 6,
    surface: 'banked',
    description:
      '250 cm curved track banked laterally at ~15° while climbing and cresting.',
    designTip:
      'Wider wheel track (24–29 cm) and firm side grip prevent sideways slide and sand spill.',
  },
  {
    id: 'conn_4',
    index: null,
    label: 'Transition 4',
    shortLabel: 'Pad 4',
    sStart: 11.75,
    sEnd: 12.1,
    lengthCm: 35,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Level run-in to the steep hanging bridge ramp.',
    designTip: 'Keep momentum steady—high-torque gear ratio matters most here.',
  },
  {
    id: 'hanging_bridge',
    index: 5,
    label: '5. Hanging Bridge',
    shortLabel: 'Hanging Bridge',
    sStart: 12.1,
    sEnd: 13.1,
    lengthCm: 100,
    widthCm: 60,
    slopeDeg: 25,
    bonusPts: 4,
    surface: 'bridge',
    description:
      '100 cm cable-suspended slatted deck sloping upward at ~25° with dynamic sag and sway.',
    designTip:
      'Peak torque demand: sin(25°) = 0.423g plus sag. Avoid sudden throttle spikes.',
  },
  {
    id: 'finish',
    index: null,
    label: 'Finish Platform',
    shortLabel: 'Finish',
    sStart: 13.1,
    sEnd: 13.9,
    lengthCm: 80,
    widthCm: 60,
    slopeDeg: 0,
    bonusPts: 0,
    surface: 'flat',
    description: 'Elevated finish deck. Remaining aggregate mass is weighed here.',
    designTip: 'Stop cleanly inside the zone to avoid shaking extra grains loose.',
  },
];

export const OFFICIAL_HURDLES = TRACK_SEGMENTS.filter((s) => s.index !== null);
export const TOTAL_TRACK_S = TRACK_SEGMENTS[TRACK_SEGMENTS.length - 1].sEnd;

/** Named obstacles total 6+6+4+6+4 = 26 pts (PDF notes "Total – 50 points" for obstacle bonuses) */
export const OBSTACLE_BONUS_SUM = OFFICIAL_HURDLES.reduce(
  (acc, h) => acc + h.bonusPts,
  0,
);

export function getSegmentAtS(s: number): HurdleSpec {
  const clamped = Math.max(0, Math.min(TOTAL_TRACK_S - 0.0001, s));
  for (const seg of TRACK_SEGMENTS) {
    if (clamped >= seg.sStart && clamped < seg.sEnd) return seg;
  }
  return TRACK_SEGMENTS[TRACK_SEGMENTS.length - 1];
}

export function getHurdleById(id: HurdleId): HurdleSpec {
  return TRACK_SEGMENTS.find((s) => s.id === id) ?? TRACK_SEGMENTS[0];
}

export const BOT_PRESETS: BotConfig[] = [
  {
    id: 'balanced_4wd',
    name: 'Balanced 4WD',
    driveLayout: '4wd',
    chassisMaterial: 'plywood',
    tireCompound: 'knobby',
    lengthCm: 34,
    widthCm: 26,
    heightCm: 21,
    wheelDiameterCm: 10,
    wheelWidthCm: 4.2,
    groundClearanceCm: 5.5,
    motorTorqueKgCm: 6.5,
    motorRpm: 220,
    batteryVoltage: 12,
    suspensionStiffness: 0.6,
    extraMassG: 320,
    boxWallMm: 4,
  },
  {
    id: 'torque_6wd',
    name: 'High-Torque 6WD',
    driveLayout: '6wd',
    chassisMaterial: 'pvc',
    tireCompound: 'knobby',
    lengthCm: 39,
    widthCm: 28,
    heightCm: 22,
    wheelDiameterCm: 11,
    wheelWidthCm: 4.6,
    groundClearanceCm: 6.5,
    motorTorqueKgCm: 8.5,
    motorRpm: 160,
    batteryVoltage: 24,
    suspensionStiffness: 0.5,
    extraMassG: 260,
    boxWallMm: 3.5,
  },
  {
    id: 'lightweight_pvc',
    name: 'Lightweight PVC',
    driveLayout: '4wd',
    chassisMaterial: 'pvc',
    tireCompound: 'rubber',
    lengthCm: 30,
    widthCm: 24,
    heightCm: 18,
    wheelDiameterCm: 8.5,
    wheelWidthCm: 3.4,
    groundClearanceCm: 4.8,
    motorTorqueKgCm: 4.5,
    motorRpm: 300,
    batteryVoltage: 12,
    suspensionStiffness: 0.72,
    extraMassG: 210,
    boxWallMm: 3,
  },
  {
    id: 'speed_undersized',
    name: 'Under-Torqued Test',
    driveLayout: '4wd',
    chassisMaterial: 'composite',
    tireCompound: 'rubber',
    lengthCm: 32,
    widthCm: 22,
    heightCm: 24,
    wheelDiameterCm: 7,
    wheelWidthCm: 2.5,
    groundClearanceCm: 3.5,
    motorTorqueKgCm: 2.2,
    motorRpm: 480,
    batteryVoltage: 12,
    suspensionStiffness: 0.85,
    extraMassG: 480,
    boxWallMm: 3,
  },
];

export const MATERIAL_PROPS = {
  plywood: { label: 'Marine Plywood', densityGPerCm2: 0.42, color: 0xc29763, stiffness: 0.9 },
  pvc: { label: 'PVC Conduit/Sheet', densityGPerCm2: 0.28, color: 0xe3e7ec, stiffness: 0.75 },
  composite: { label: 'Ply + Alu Brace', densityGPerCm2: 0.50, color: 0x7b8591, stiffness: 1.0 },
};

export const TIRE_PROPS = {
  rubber: { label: 'Standard Rubber', muDry: 0.78, muSand: 0.46, muMetal: 0.58, color: 0x262a2e },
  knobby: { label: 'Knobby Off-Road', muDry: 0.86, muSand: 0.64, muMetal: 0.62, color: 0x1d2024 },
  silicone: { label: 'Soft Silicone', muDry: 1.02, muSand: 0.52, muMetal: 0.82, color: 0x3b4958 },
};

/** Compute component-level mass estimate in kg (without the 500 g sand load) */
export function estimateBotMassKg(cfg: BotConfig): number {
  const mat = MATERIAL_PROPS[cfg.chassisMaterial];
  const wheelCount = cfg.driveLayout === '6wd' ? 6 : 4;
  // Chassis base area mass
  const chassisMassG = cfg.lengthCm * cfg.widthCm * mat.densityGPerCm2;
  // Wheels & hubs
  const wheelVolFactor = (cfg.wheelDiameterCm / 10) ** 2 * (cfg.wheelWidthCm / 4);
  const wheelsMassG = wheelCount * (58 * wheelVolFactor + 20);
  // Motors (torque scales slightly with gearbox mass)
  const motorUnitG = 68 + cfg.motorTorqueKgCm * 12;
  const motorsMassG = wheelCount * motorUnitG;
  // 10x10x5 cm wood box (4 walls + floor)
  const boxAreaCm2 = 10 * 10 + 4 * 10 * 5;
  const boxMassG = boxAreaCm2 * (cfg.boxWallMm / 10) * 0.65;
  // Battery scales gently with voltage
  const batteryG = 140 + (cfg.batteryVoltage - 12) * 18;
  // Suspension linkage
  const suspG = wheelCount * 18;
  const totalG = chassisMassG + wheelsMassG + motorsMassG + boxMassG + batteryG + suspG + cfg.extraMassG;
  return Number((totalG / 1000).toFixed(3));
}

export function evaluateCompliance(cfg: BotConfig): ComplianceReport {
  const totalBotMassKg = estimateBotMassKg(cfg);
  const totalLoadedMassKg = Number((totalBotMassKg + SAND_LOAD_G / 1000).toFixed(3));
  const checks = [
    {
      label: 'Bot Mass (excl. sand)',
      measured: `${totalBotMassKg.toFixed(2)} kg`,
      limit: '≤ 2.00 kg',
      pass: totalBotMassKg <= 2.0,
    },
    {
      label: 'Length (L)',
      measured: `${cfg.lengthCm.toFixed(1)} cm`,
      limit: '≤ 40.0 cm',
      pass: cfg.lengthCm <= 40,
    },
    {
      label: 'Breadth (B)',
      measured: `${cfg.widthCm.toFixed(1)} cm`,
      limit: '≤ 30.0 cm',
      pass: cfg.widthCm <= 30,
    },
    {
      label: 'Height (H)',
      measured: `${cfg.heightCm.toFixed(1)} cm`,
      limit: '≤ 30.0 cm',
      pass: cfg.heightCm <= 30,
    },
    {
      label: 'Battery Voltage',
      measured: `${cfg.batteryVoltage} V`,
      limit: '≤ 24 V',
      pass: cfg.batteryVoltage <= 24,
    },
    {
      label: 'Sand Box (10×10×5 cm)',
      measured: `${cfg.boxWallMm.toFixed(1)} mm wood`,
      limit: '≥ 3.0 mm wood',
      pass: cfg.boxWallMm >= 3.0,
    },
  ];
  return {
    allPass: checks.every((c) => c.pass),
    totalBotMassKg,
    totalLoadedMassKg,
    checks,
  };
}

export function analyzeBotPhysics(cfg: BotConfig): PhysicsAnalysis {
  const wheelCount = cfg.driveLayout === '6wd' ? 6 : 4;
  const totalBotMassKg = estimateBotMassKg(cfg);
  const totalLoadedMassKg = totalBotMassKg + SAND_LOAD_G / 1000;
  const weightN = totalLoadedMassKg * GRAVITY;
  const wheelRadiusM = cfg.wheelDiameterCm / 200;
  const tire = TIRE_PROPS[cfg.tireCompound];

  // Center of gravity height: chassis sits at clearance + ~4 cm, sand box sits on top
  const chassisHeightCm = Math.max(4, cfg.heightCm - cfg.groundClearanceCm - AGG_BOX_H_CM);
  const chassisCgCm = cfg.groundClearanceCm + chassisHeightCm * 0.45;
  const boxCgCm = cfg.groundClearanceCm + chassisHeightCm + AGG_BOX_H_CM * 0.5;
  const cgHeightCm =
    (totalBotMassKg * chassisCgCm + (SAND_LOAD_G / 1000) * boxCgCm) / totalLoadedMassKg;

  // Static tip angles from wheelbase and track width
  const wheelbaseCm = cfg.lengthCm - cfg.wheelDiameterCm * 0.7;
  const trackCm = cfg.widthCm - cfg.wheelWidthCm * 0.6;
  const staticTipPitchDeg =
    (Math.atan((wheelbaseCm * 0.5) / Math.max(1, cgHeightCm)) * 180) / Math.PI;
  const staticTipRollDeg =
    (Math.atan((trackCm * 0.5) / Math.max(1, cgHeightCm)) * 180) / Math.PI;

  // Convert per-motor stall torque (kg·cm -> N·m) and derate to practical continuous drive (~65%)
  const usableTorquePerWheelNm = cfg.motorTorqueKgCm * 0.0980665 * 0.68;
  const tractionForcePerWheelN = usableTorquePerWheelNm / wheelRadiusM;
  const rawTractionN = tractionForcePerWheelN * wheelCount;
  const gripLimitFlatN = weightN * tire.muDry;
  const totalTractionN = Math.min(rawTractionN, gripLimitFlatN * 1.15);

  // Free speed m/s from RPM & wheel circumference (82% loaded efficiency)
  const maxFreeSpeedMs = (cfg.motorRpm / 60) * (2 * Math.PI * wheelRadiusM) * 0.85;

  // Required continuous torque per wheel on 15° & 25° slopes (including light rolling resistance)
  const crrHard = 0.045;
  const f15 = weightN * (Math.sin((15 * Math.PI) / 180) + crrHard * Math.cos((15 * Math.PI) / 180));
  const f25 = weightN * (Math.sin((25 * Math.PI) / 180) + crrHard * Math.cos((25 * Math.PI) / 180));
  // Divide by 0.68 continuous derating so user compares directly against motor stall torque rating
  const reqTorque15DegKgCm = (f15 / wheelCount) * wheelRadiusM / (0.0980665 * 0.68);
  const reqTorque25DegKgCm = (f25 / wheelCount) * wheelRadiusM / (0.0980665 * 0.68);

  // Max climbable angle where traction balances gravity + rolling resistance
  const netRatio = Math.min(0.95, totalTractionN / weightN - crrHard);
  const maxClimbGradeDeg =
    netRatio <= 0 ? 0 : (Math.asin(Math.min(0.95, netRatio)) * 180) / Math.PI;

  // Bekker-inspired wheel sinkage estimate in loose dry coarse sand
  const perWheelLoadN = weightN / wheelCount;
  const wheelWidthM = cfg.wheelWidthCm / 100;
  const wheelDiamM = cfg.wheelDiameterCm / 100;
  // Loose sand stiffness moduli (empirical scale matching ~1.5–4.5 cm sinkage)
  const kModulus = 24000;
  const sinkM = Math.pow(
    perWheelLoadN / (kModulus * Math.max(0.015, wheelWidthM) * Math.sqrt(wheelDiamM)),
    0.72,
  );
  const sandSinkageCm = Math.max(0.4, Math.min(6.0, sinkM * 100));
  const sandRollingResistRatio = 0.08 + sandSinkageCm * 0.068;

  // Roller geometry bridging check
  const rollerGapCm = (ROLLER_PITCH_M - ROLLER_RADIUS_M * 2) * 100; // ~4.2 cm gap
  const effectiveCenterRatio = Math.min(
    0.98,
    (ROLLER_PITCH_M * 0.5) / (wheelRadiusM + ROLLER_RADIUS_M),
  );
  const rollerBridgeAngleDeg = (Math.asin(effectiveCenterRatio) * 180) / Math.PI;
  const rollerClearPass = cfg.wheelDiameterCm >= 8.5;

  // Slosh risk index (higher CG + stiffer suspension + higher speed = more spilling)
  const sloshRiskFactor =
    (cgHeightCm / 12) * (0.65 + cfg.suspensionStiffness * 0.55) * (0.7 + maxFreeSpeedMs * 0.35);

  // Electrical power draw climbing 25° hanging bridge
  const mechPower25W = f25 * Math.min(maxFreeSpeedMs * 0.55, 0.55);
  const powerDraw25DegW = mechPower25W / 0.58 + wheelCount * 1.6;
  // Assume typical 2.2 Ah pack
  const packWh = cfg.batteryVoltage * 2.2;
  const estRunTimeMin = (packWh * 0.85) / Math.max(8, powerDraw25DegW * 0.55) * 60;

  return {
    wheelCount,
    totalBotMassKg,
    totalLoadedMassKg,
    cgHeightCm,
    staticTipPitchDeg,
    staticTipRollDeg,
    maxFreeSpeedMs,
    tractionForcePerWheelN,
    totalTractionN,
    gripLimitFlatN,
    reqTorque15DegKgCm,
    reqTorque25DegKgCm,
    maxClimbGradeDeg,
    sandSinkageCm,
    sandRollingResistRatio,
    rollerGapCm,
    rollerBridgeAngleDeg,
    rollerClearPass,
    sloshRiskFactor,
    powerDraw25DegW,
    estRunTimeMin,
  };
}

export function computeScores(
  hurdlesCleared: HurdleId[],
  hurdlesTouched: HurdleId[],
  elapsedS: number,
  sandRemainingG: number,
  finished: boolean,
): { scoreA: number; scoreB: number; scoreC: number; scoreTotal: number } {
  let scoreA = 0;
  for (const h of OFFICIAL_HURDLES) {
    if (hurdlesCleared.includes(h.id) && !hurdlesTouched.includes(h.id)) {
      scoreA += h.bonusPts;
    }
  }
  const timeValid = finished && elapsedS <= MAX_TIME_NOTE_S;
  const scoreB = timeValid
    ? Math.max(0, ((MAX_TIME_S - elapsedS) / MAX_TIME_S) * 25)
    : 0;
  const scoreC = Math.max(0, (sandRemainingG / SAND_LOAD_G) * 25);
  return {
    scoreA,
    scoreB,
    scoreC,
    scoreTotal: scoreA + scoreB + scoreC,
  };
}
