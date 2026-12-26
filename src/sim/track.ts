import * as THREE from 'three';
import {
  ARENA_WIDTH_M,
  getSegmentAtS,
  ROLLER_COUNT,
  ROLLER_PITCH_M,
  ROLLER_RADIUS_M,
  TOTAL_TRACK_S,
} from './specs';
import type { HurdleId } from './types';

export const SEESAW_S_START = 6.4;
export const SEESAW_S_END = 8.9;
export const SEESAW_HALF_LEN = 1.25;
export const SEESAW_MAX_ANGLE_RAD = (15 * Math.PI) / 180;
export const SEESAW_PIVOT_S = (SEESAW_S_START + SEESAW_S_END) * 0.5;
export const SEESAW_PIVOT_Y = SEESAW_HALF_LEN * Math.sin(SEESAW_MAX_ANGLE_RAD);

export const CIRCLE_S_START = 9.25;
export const CIRCLE_S_END = 11.75;
export const CIRCLE_LEN = CIRCLE_S_END - CIRCLE_S_START; // 2.5 m
export const CIRCLE_TOTAL_YAW = Math.PI / 3; // 60° sweeping circular arc
export const CIRCLE_RADIUS = CIRCLE_LEN / CIRCLE_TOTAL_YAW; // ~2.387 m
export const CIRCLE_BANK_MAX_RAD = (15 * Math.PI) / 180; // ~15° bank slope

export const BRIDGE_S_START = 12.1;
export const BRIDGE_S_END = 13.1;
export const BRIDGE_LEN = BRIDGE_S_END - BRIDGE_S_START; // 1.0 m
export const BRIDGE_SLOPE_RAD = (25 * Math.PI) / 180; // ~25° incline
export const BRIDGE_RISE_Y = BRIDGE_LEN * Math.sin(BRIDGE_SLOPE_RAD); // 0.4226 m
export const BRIDGE_HORIZ_LEN = BRIDGE_LEN * Math.cos(BRIDGE_SLOPE_RAD); // 0.9063 m

export const CONN_4_START = 11.75;
export const CONN_4_LEN = 0.35;

export const FINISH_S_START = 13.1;
export const FINISH_LEN = 0.8;

/** Pre-computed deterministic uneven roller heights (in meters, ±7mm variation) */
export const ROLLER_OFFSETS_Y: number[] = Array.from({ length: ROLLER_COUNT }, (_, i) => {
  const wave = Math.sin(i * 1.45) * 0.006 + Math.cos(i * 2.7) * 0.0035;
  return wave;
});

/** Pre-computed circular path end position & heading (horizontal XZ plane) */
const _circleEndX = CIRCLE_S_START + CIRCLE_RADIUS * Math.sin(CIRCLE_TOTAL_YAW);
const _circleEndZ = -CIRCLE_RADIUS * (1 - Math.cos(CIRCLE_TOTAL_YAW));
const _exitDirX = Math.cos(CIRCLE_TOTAL_YAW);
const _exitDirZ = -Math.sin(CIRCLE_TOTAL_YAW);

export const TRACK_EXIT_DIR = new THREE.Vector3(_exitDirX, 0, _exitDirZ).normalize();
export const TRACK_EXIT_RIGHT = new THREE.Vector3(-_exitDirZ, 0, _exitDirX).normalize();

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  hurdleId: HurdleId;
  pitchRad: number;
  rollRad: number;
  yawRad: number;
  surfaceType: 'flat' | 'sand' | 'rollers' | 'seesaw' | 'banked' | 'bridge';
}

// Reusable scratch vectors for zero-GC sampling
const _sPos = new THREE.Vector3();
const _sTan = new THREE.Vector3();
const _sRight = new THREE.Vector3();
const _sNorm = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

/**
 * Sample horizontal centerline (X, Z) and heading angle (yaw around +Y where 0 = +X).
 * Heading turns counterclockwise around +Y (towards -Z).
 */
export function sampleCenterXZ(s: number, outPos: THREE.Vector3, outYaw: { v: number }): void {
  const clamped = Math.max(0, Math.min(TOTAL_TRACK_S, s));
  if (clamped <= CIRCLE_S_START) {
    // Seesaw spans slightly foreshortened X when tilted, keep centerline linear for consistent track indexing
    outPos.set(clamped, 0, 0);
    outYaw.v = 0;
    return;
  }
  if (clamped <= CIRCLE_S_END) {
    const u = clamped - CIRCLE_S_START;
    const theta = u / CIRCLE_RADIUS;
    outPos.set(
      CIRCLE_S_START + CIRCLE_RADIUS * Math.sin(theta),
      0,
      -CIRCLE_RADIUS * (1 - Math.cos(theta)),
    );
    outYaw.v = theta;
    return;
  }
  if (clamped <= BRIDGE_S_START) {
    const u = clamped - CIRCLE_S_END;
    outPos.set(_circleEndX + _exitDirX * u, 0, _circleEndZ + _exitDirZ * u);
    outYaw.v = CIRCLE_TOTAL_YAW;
    return;
  }
  if (clamped <= BRIDGE_S_END) {
    const u = (clamped - BRIDGE_S_START) * Math.cos(BRIDGE_SLOPE_RAD);
    const startX = _circleEndX + _exitDirX * CONN_4_LEN;
    const startZ = _circleEndZ + _exitDirZ * CONN_4_LEN;
    outPos.set(startX + _exitDirX * u, 0, startZ + _exitDirZ * u);
    outYaw.v = CIRCLE_TOTAL_YAW;
    return;
  }
  // Finish platform
  const u = clamped - BRIDGE_S_END;
  const bEndX = _circleEndX + _exitDirX * (CONN_4_LEN + BRIDGE_HORIZ_LEN);
  const bEndZ = _circleEndZ + _exitDirZ * (CONN_4_LEN + BRIDGE_HORIZ_LEN);
  outPos.set(bEndX + _exitDirX * u, 0, bEndZ + _exitDirZ * u);
  outYaw.v = CIRCLE_TOTAL_YAW;
}

const _yawHolder = { v: 0 };

/**
 * Full 3D surface sample at track station `s` and lateral offset `d` (+d = right of travel direction).
 * Shares exact geometry math with both the 3D arena meshes and rover wheel ray/height queries.
 */
export function sampleTrack(
  s: number,
  d: number,
  seesawAngleRad: number,
  bridgeSagM: number,
  bridgeSwayRad: number,
  round2Bump: boolean,
  out: TrackSample,
): TrackSample {
  const clampedS = Math.max(0, Math.min(TOTAL_TRACK_S, s));
  const seg = getSegmentAtS(clampedS);

  sampleCenterXZ(clampedS, _sPos, _yawHolder);
  const yaw = _yawHolder.v;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // Horizontal forward and right unit vectors
  const fx = cosY;
  const fz = -sinY;
  const rx = sinY;
  const rz = cosY;

  let centerY = 0;
  let pitchRad = 0;
  let rollRad = 0;

  if (seg.id === 'deep_sand') {
    // Gentle loose sand dunes (±1.1 cm)
    const u = clampedS - seg.sStart;
    centerY =
      Math.sin(u * 5.2) * 0.008 +
      Math.cos(u * 9.8 + d * 7.5) * 0.004 -
      0.004;
    const dyDs =
      Math.cos(u * 5.2) * 0.008 * 5.2 -
      Math.sin(u * 9.8 + d * 7.5) * 0.004 * 9.8;
    pitchRad = Math.atan(dyDs);
  } else if (seg.id === 'rollers') {
    // Free-spinning uneven rollers centered along track
    const localU = clampedS - seg.sStart - 0.035;
    const rollerIdxFloat = localU / ROLLER_PITCH_M;
    const rIdx = Math.max(0, Math.min(ROLLER_COUNT - 1, Math.round(rollerIdxFloat)));
    const centerS = rIdx * ROLLER_PITCH_M;
    const dx = localU - centerS;
    if (Math.abs(dx) < ROLLER_RADIUS_M) {
      const topOffset = Math.sqrt(Math.max(0, ROLLER_RADIUS_M * ROLLER_RADIUS_M - dx * dx)) - ROLLER_RADIUS_M;
      centerY = ROLLER_OFFSETS_Y[rIdx] + topOffset * 0.65;
      pitchRad = Math.atan((-dx / Math.max(0.015, ROLLER_RADIUS_M)) * 0.25);
    } else {
      centerY = ROLLER_OFFSETS_Y[rIdx] - 0.012;
      pitchRad = 0;
    }
  } else if (seg.id === 'seesaw') {
    const u = clampedS - SEESAW_PIVOT_S;
    // Note: seesawAngleRad > 0 lifts exit (+u) and lowers entry (-u) to ground
    centerY = Math.max(0, SEESAW_PIVOT_Y + u * Math.sin(seesawAngleRad));
    pitchRad = seesawAngleRad;
  } else if (seg.id === 'conn_3' && round2Bump) {
    // Optional Round 2 on-spot transverse bump ribs
    const u = clampedS - seg.sStart;
    const bump1 = Math.exp(-Math.pow((u - 0.11) / 0.035, 2)) * 0.026;
    const bump2 = Math.exp(-Math.pow((u - 0.25) / 0.035, 2)) * 0.024;
    centerY = bump1 + bump2;
    const d1 = bump1 * (-2 * (u - 0.11) / (0.035 * 0.035));
    const d2 = bump2 * (-2 * (u - 0.25) / (0.035 * 0.035));
    pitchRad = Math.atan(d1 + d2);
  } else if (seg.id === 'inclined_circle') {
    const t = (clampedS - CIRCLE_S_START) / CIRCLE_LEN;
    const smoothEnv = Math.sin(t * Math.PI);
    // Lateral bank toward center of curve (-Z side lowered, +d outer edge raised!)
    rollRad = CIRCLE_BANK_MAX_RAD * smoothEnv;
    // Gentle longitudinal crown (+12 cm crest peaking at mid-arc)
    const crestAmp = 0.14;
    centerY = crestAmp * Math.sin(t * Math.PI);
    const dyDs = crestAmp * (Math.PI / CIRCLE_LEN) * Math.cos(t * Math.PI);
    pitchRad = Math.atan(dyDs);
  } else if (seg.id === 'hanging_bridge') {
    const t = (clampedS - BRIDGE_S_START) / BRIDGE_LEN;
    const sagEnv = Math.sin(t * Math.PI);
    const sagHere = bridgeSagM * sagEnv;
    centerY = t * BRIDGE_RISE_Y - sagHere;
    const dyDs = BRIDGE_RISE_Y / BRIDGE_LEN - (bridgeSagM * Math.PI / BRIDGE_LEN) * Math.cos(t * Math.PI);
    pitchRad = Math.atan(dyDs);
    rollRad = bridgeSwayRad * sagEnv;
  } else if (seg.id === 'finish') {
    centerY = BRIDGE_RISE_Y;
    pitchRad = 0;
  }

  // Apply lateral offset d along right vector, tilted by rollRad
  const lateralY = Math.sin(rollRad) * d;
  const lateralHoriz = Math.cos(rollRad) * d;

  _sPos.y = centerY + lateralY;
  _sPos.x += rx * lateralHoriz;
  _sPos.z += rz * lateralHoriz;

  // Build orthonormal basis: tangent, right, normal
  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);
  _sTan.set(fx * cp, sp, fz * cp).normalize();

  const cr = Math.cos(rollRad);
  const sr = Math.sin(rollRad);
  _sRight.set(rx * cr, sr, rz * cr).normalize();

  _sNorm.crossVectors(_sRight, _sTan).normalize();
  if (_sNorm.dot(_worldUp) < 0) _sNorm.negate();

  out.position.copy(_sPos);
  out.tangent.copy(_sTan);
  out.right.copy(_sRight);
  out.normal.copy(_sNorm);
  out.hurdleId = seg.id;
  out.pitchRad = pitchRad;
  out.rollRad = rollRad;
  out.yawRad = yaw;
  out.surfaceType = seg.surface;
  return out;
}

/** Convenience: compute world position of track centerline and half-width borders */
export function getArenaHalfWidth(): number {
  return ARENA_WIDTH_M * 0.5;
}
