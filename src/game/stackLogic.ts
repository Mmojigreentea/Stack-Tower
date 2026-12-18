import { sampleAtmosphere } from './palettes';
import type {
  ActiveBlockSpec,
  Axis,
  BlockSpec,
  OverhangBody,
  OverhangSpec,
  PlacementResult,
  ResetSlabPose,
  StreakState,
} from './types';

export const GAME_CONFIG = {
  baseSize: 10,
  layerHeight: 1.8,
  baseSpeed: 17.5,
  maxSpeed: 31.0,
  speedRampTau: 32,
  perfectThreshold: 0.38,
  minSliver: 0.14,
  streakForRestore: 3,
  maxDt: 0.05,
  gravity: 46,
  overhangDespawnBelow: 34,
  overhangMaxAge: 2.6,
  maxTowerInstances: 512,
  previewTierCount: 4,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function createInitialStreak(): StreakState {
  return {
    streakPips: 0,
    combo: 0,
    fullRestoreArmed: false,
  };
}

export function computeSpeedForLevel(_level: number): number {
  return GAME_CONFIG.baseSpeed;
}

export function computeSwingRadius(targetSpan: number): number {
  return Math.max(9.5, targetSpan * 0.62 + 6.4);
}

/**
 * Exact, frame-rate-independent oscillation reflection between [center - radius, center + radius].
 * Never stalls or drifts outside the rail bounds even on large delta steps.
 */
export function stepOscillation(
  pos: number,
  dir: 1 | -1,
  center: number,
  radius: number,
  speed: number,
  dt: number,
): { pos: number; dir: 1 | -1 } {
  if (radius <= 0 || dt <= 0 || speed <= 0) {
    return { pos: clamp(pos, center - Math.max(0, radius), center + Math.max(0, radius)), dir };
  }

  const span = radius * 2;
  const period = span * 2;
  const clampedPos = clamp(pos, center - radius, center + radius);
  const offsetFromMin = clampedPos - (center - radius);

  const phase = dir === 1 ? offsetFromMin : period - offsetFromMin;
  const nextPhase = (((phase + speed * dt) % period) + period) % period;

  if (nextPhase <= span) {
    return {
      pos: center - radius + nextPhase,
      dir: nextPhase === span ? -1 : 1,
    };
  }
  return {
    pos: center + radius - (nextPhase - span),
    dir: nextPhase === period ? 1 : -1,
  };
}

export function createBaseBlock(levelOffset = 0): BlockSpec {
  const atmo = sampleAtmosphere(levelOffset);
  return {
    index: 0,
    cx: 0,
    cy: GAME_CONFIG.layerHeight * 0.5,
    cz: 0,
    width: GAME_CONFIG.baseSize,
    height: GAME_CONFIG.layerHeight,
    depth: GAME_CONFIG.baseSize,
    hue: atmo.blockHue,
    sat: atmo.blockSat,
    light: atmo.blockLight,
  };
}

export function createNextActiveBlock(
  target: BlockSpec,
  isFullRestore: boolean,
  startSide?: 1 | -1,
): ActiveBlockSpec {
  const index = target.index + 1;
  const axis: Axis = index % 2 === 1 ? 'x' : 'z';
  const width = isFullRestore ? GAME_CONFIG.baseSize : target.width;
  const depth = isFullRestore ? GAME_CONFIG.baseSize : target.depth;
  const targetSpan = axis === 'x' ? target.width : target.depth;
  const swingCenter = axis === 'x' ? target.cx : target.cz;
  const swingRadius = computeSwingRadius(targetSpan);
  const side: 1 | -1 = startSide ?? (Math.random() < 0.5 ? -1 : 1);
  const direction: 1 | -1 = side === -1 ? 1 : -1;
  const atmo = sampleAtmosphere(index);

  return {
    index,
    cx: axis === 'x' ? swingCenter + side * swingRadius : target.cx,
    cy: target.cy + GAME_CONFIG.layerHeight,
    cz: axis === 'z' ? swingCenter + side * swingRadius : target.cz,
    width,
    height: GAME_CONFIG.layerHeight,
    depth,
    hue: atmo.blockHue,
    sat: atmo.blockSat,
    light: atmo.blockLight,
    axis,
    direction,
    swingCenter,
    swingRadius,
    speed: computeSpeedForLevel(index - 1),
    isFullRestore,
  };
}

/**
 * Pure centered-origin block slicing, snapping, and 5-streak full-block recovery.
 * Guarantees conservation of span (placed + overhang === targetSpan) on cuts,
 * and guarantees full-restore blocks strictly cover the supporting target block.
 */
export function resolvePlacement(
  active: ActiveBlockSpec,
  target: BlockSpec,
  streak: StreakState,
): PlacementResult {
  const baseArea = GAME_CONFIG.baseSize * GAME_CONFIG.baseSize;

  if (active.isFullRestore) {
    const newWidth = GAME_CONFIG.baseSize;
    const newDepth = GAME_CONFIG.baseSize;
    const maxShiftX = (newWidth - target.width) * 0.5;
    const maxShiftZ = (newDepth - target.depth) * 0.5;
    const newCx = clamp(target.cx * 0.35, target.cx - maxShiftX, target.cx + maxShiftX);
    const newCz = clamp(target.cz * 0.35, target.cz - maxShiftZ, target.cz + maxShiftZ);

    return {
      outcome: 'restore',
      placed: {
        index: active.index,
        cx: newCx,
        cy: active.cy,
        cz: newCz,
        width: newWidth,
        height: active.height,
        depth: newDepth,
        hue: active.hue,
        sat: active.sat,
        light: active.light,
      },
      overhang: null,
      seam: null,
      overlapRatio: 1,
      cutAreaRatio: 0,
      nextStreak: {
        streakPips: 0,
        combo: streak.combo + 1,
        fullRestoreArmed: false,
      },
    };
  }

  const axis = active.axis;
  const targetCenter = axis === 'x' ? target.cx : target.cz;
  const activeCenter = axis === 'x' ? active.cx : active.cz;
  const targetSpan = axis === 'x' ? target.width : target.depth;
  const crossSpan = axis === 'x' ? target.depth : target.width;
  const delta = activeCenter - targetCenter;
  const absDelta = Math.abs(delta);
  const sign: 1 | -1 = delta >= 0 ? 1 : -1;

  if (absDelta <= GAME_CONFIG.perfectThreshold) {
    const nextCombo = streak.combo + 1;
    const nextPips = Math.min(GAME_CONFIG.streakForRestore, streak.streakPips + 1);
    const armed = streak.fullRestoreArmed || nextPips >= GAME_CONFIG.streakForRestore;
    return {
      outcome: 'perfect',
      placed: {
        index: active.index,
        cx: target.cx,
        cy: active.cy,
        cz: target.cz,
        width: target.width,
        height: active.height,
        depth: target.depth,
        hue: active.hue,
        sat: active.sat,
        light: active.light,
      },
      overhang: null,
      seam: null,
      overlapRatio: 1,
      cutAreaRatio: 0,
      nextStreak: {
        streakPips: nextPips,
        combo: nextCombo,
        fullRestoreArmed: armed,
      },
    };
  }

  const overlap = targetSpan - absDelta;
  if (overlap < GAME_CONFIG.minSliver) {
    return {
      outcome: 'missed',
      placed: null,
      overhang: {
        cx: active.cx,
        cy: active.cy,
        cz: active.cz,
        width: active.width,
        height: active.height,
        depth: active.depth,
        axis,
        sign,
        hue: active.hue,
        sat: active.sat,
        light: active.light,
      },
      seam: null,
      overlapRatio: 0,
      cutAreaRatio: (active.width * active.depth) / baseArea,
      nextStreak: {
        streakPips: 0,
        combo: 0,
        fullRestoreArmed: false,
      },
    };
  }

  const newCenterAxis = targetCenter + sign * (absDelta * 0.5);
  const overhangSpan = absDelta;
  const overhangCenterAxis = newCenterAxis + sign * (overlap * 0.5 + overhangSpan * 0.5);
  const seamCoord = newCenterAxis + sign * (overlap * 0.5);

  const placed: BlockSpec = {
    index: active.index,
    cx: axis === 'x' ? newCenterAxis : target.cx,
    cy: active.cy,
    cz: axis === 'z' ? newCenterAxis : target.cz,
    width: axis === 'x' ? overlap : target.width,
    height: active.height,
    depth: axis === 'z' ? overlap : target.depth,
    hue: active.hue,
    sat: active.sat,
    light: active.light,
  };

  const overhang: OverhangSpec = {
    cx: axis === 'x' ? overhangCenterAxis : target.cx,
    cy: active.cy,
    cz: axis === 'z' ? overhangCenterAxis : target.cz,
    width: axis === 'x' ? overhangSpan : target.width,
    height: active.height,
    depth: axis === 'z' ? overhangSpan : target.depth,
    axis,
    sign,
    hue: active.hue,
    sat: active.sat,
    light: active.light,
  };

  const crossCenter = axis === 'x' ? target.cz : target.cx;
  const overlapRatio = clamp(overlap / targetSpan, 0, 1);
  const cutAreaRatio = clamp((overhangSpan * crossSpan) / baseArea, 0, 1);

  return {
    outcome: 'sliced',
    placed,
    overhang,
    seam: {
      axis,
      coord: seamCoord,
      minCross: crossCenter - crossSpan * 0.5,
      maxCross: crossCenter + crossSpan * 0.5,
      y: active.cy,
      sign,
    },
    overlapRatio,
    cutAreaRatio,
    nextStreak: {
      streakPips: 0,
      combo: 0,
      fullRestoreArmed: false,
    },
  };
}

export function initOverhangBody(
  body: OverhangBody,
  spec: OverhangSpec,
  carrySpeed = 0,
  yawJitter = 0,
): void {
  const cutSpan = spec.axis === 'x' ? spec.width : spec.depth;
  const spinMag = clamp(5.8 / Math.sqrt(Math.max(0.45, cutSpan)), 1.9, 7.6);
  const pushSpeed = 3.2 + Math.min(4.2, Math.abs(carrySpeed) * 0.16);

  body.active = true;
  body.x = spec.cx;
  body.y = spec.cy;
  body.z = spec.cz;
  body.width = spec.width;
  body.height = spec.height;
  body.depth = spec.depth;
  body.vx = spec.axis === 'x' ? spec.sign * pushSpeed : 0;
  body.vy = -1.2;
  body.vz = spec.axis === 'z' ? spec.sign * pushSpeed : 0;
  body.rx = 0;
  body.ry = 0;
  body.rz = 0;
  body.wx = spec.axis === 'z' ? spec.sign * spinMag : yawJitter * 0.25;
  body.wy = yawJitter;
  body.wz = spec.axis === 'x' ? -spec.sign * spinMag : yawJitter * 0.25;
  body.age = 0;
  body.maxAge = GAME_CONFIG.overhangMaxAge;
  body.hue = spec.hue;
  body.sat = spec.sat;
  body.light = spec.light;
}

export function stepOverhangBody(body: OverhangBody, dt: number, minY: number): boolean {
  if (!body.active) return false;
  body.age += dt;
  body.vy -= GAME_CONFIG.gravity * dt;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  body.rx += body.wx * dt;
  body.ry += body.wy * dt;
  body.rz += body.wz * dt;

  if (body.y < minY || body.age >= body.maxAge) {
    body.active = false;
    return false;
  }
  return true;
}

/**
 * Computes a graceful total duration (in seconds) for cascading `stackedCount` levels
 * above the base to smoothly shrink and vanish from top to bottom.
 */
export function computeResetDuration(stackedCount: number): number {
  if (stackedCount <= 0) return 0;
  return clamp(0.42 + Math.sqrt(stackedCount) * 0.16, 0.52, 1.35);
}

/**
 * Computes a smooth, staggered top-to-bottom shrink-and-vanish pose for a stacked slab
 * (`slabIndex` in `1..stackedCount`). Each slab gives a delicate C1-continuous breath-in
 * swell, then contracts cleanly toward its own resting bottom face with a soft luminous
 * shimmer until it disappears.
 */
export function computeResetSlabPose(
  slabIndex: number,
  startCy: number,
  layerHeight: number,
  stackedCount: number,
  progress: number,
): ResetSlabPose {
  const bottomY = startCy - layerHeight * 0.5;
  const clampedCount = Math.max(1, stackedCount);
  const orderFromTop = clamp(clampedCount - slabIndex, 0, clampedCount - 1);
  const slabFrac =
    clampedCount <= 1 ? 1 : clamp(0.52 / Math.pow(clampedCount, 0.22), 0.26, 0.56);
  const delay = clampedCount <= 1 ? 0 : (orderFromTop / (clampedCount - 1)) * (1 - slabFrac);
  const u = clamp((clamp(progress, 0, 1) - delay) / slabFrac, 0, 1);

  if (u <= 0) {
    return { visible: true, cy: startCy, scaleY: 1, scaleXZ: 1, flash: 0 };
  }
  if (u >= 1) {
    return { visible: false, cy: bottomY, scaleY: 0, scaleXZ: 0, flash: 0 };
  }

  const popEnd = 0.16;
  let scaleXZ: number;
  let scaleY: number;
  if (u < popEnd) {
    const s = u / popEnd;
    const easePop = s * s * (3 - 2 * s);
    scaleXZ = 1 + 0.045 * easePop;
    scaleY = 1 + 0.03 * easePop;
  } else {
    const t = (u - popEnd) / (1 - popEnd);
    const easeShrink = 1 - t * t * t;
    scaleXZ = 1.045 * easeShrink;
    scaleY = 1.03 * easeShrink * (1 - 0.14 * t);
  }

  if (scaleXZ <= 0.002 || scaleY <= 0.002) {
    return { visible: false, cy: bottomY, scaleY: 0, scaleXZ: 0, flash: 0 };
  }

  const flash = Math.sin(u * Math.PI) * 0.42;
  return {
    visible: true,
    cy: bottomY + layerHeight * scaleY * 0.5,
    scaleY,
    scaleXZ,
    flash,
  };
}

export function computeOrthoFrustum(
  viewportWidth: number,
  viewportHeight: number,
  zoom = 1,
): { left: number; right: number; top: number; bottom: number; halfH: number; halfW: number } {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const safeZoom = Math.max(0.18, zoom);
  const aspect = safeW / safeH;

  const minWorldWidth = 36;
  const minWorldHeight = 32;
  const worldHeight = Math.max(minWorldHeight, minWorldWidth / aspect);
  const halfH = (worldHeight * 0.5) / safeZoom;
  const halfW = halfH * aspect;

  return {
    left: -halfW,
    right: halfW,
    top: halfH,
    bottom: -halfH,
    halfH,
    halfW,
  };
}

export function computeGameOverCamera(
  stackCount: number,
  viewportWidth: number,
  viewportHeight: number,
): { targetY: number; zoom: number } {
  const towerHeight = Math.max(GAME_CONFIG.layerHeight * 2, stackCount * GAME_CONFIG.layerHeight);
  const baseFrustum = computeOrthoFrustum(viewportWidth, viewportHeight, 1);
  const desiredSpan = towerHeight + 18;
  const fitZoom = clamp((baseFrustum.halfH * 2) / desiredSpan, 0.34, 0.92);
  const targetY = Math.max(2, towerHeight * 0.44);
  return { targetY, zoom: fitZoom };
}

export function computeParticleCountForCut(cutAreaRatio: number): number {
  return Math.round(clamp(14 + cutAreaRatio * 64, 14, 72));
}
