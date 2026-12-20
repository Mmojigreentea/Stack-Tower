import { sampleAtmosphere } from './palettes';
import type {
  ActiveBlockSpec,
  AsiaDirectorState,
  AsiaModifierId,
  AsiaMotionState,
  Axis,
  BlockSpec,
  CameraShiftSlot,
  OverhangBody,
  OverhangSpec,
  PlacementResult,
  ResetSlabPose,
  StreakState,
} from './types';

// Randomly mixed obstacle pool (1..10). Mod 11 triggers standalone at 30; Mod 12 activates at 49..100.
export const ASIA_MODIFIER_IDS: readonly AsiaModifierId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const TROLL_SCORE_LADDER: readonly number[] = [
  49,
  49.1,
  49.2,
  49.4,
  49.64,
  49.79,
  49.8009,
  49.9,
  49.99,
  49.999,
  49.9999,
  50,
];

export const GAME_CONFIG = {
  baseSize: 10,
  layerHeight: 1.8,
  baseSpeed: 17.5,
  maxSpeed: 31.0,
  speedRampTau: 32,
  perfectThreshold: 0.38,
  minSliver: 0.14,
  streakForRestore: 3,
  asiaDefaultShrink: 0.32,
  asiaMinBlockSize: 1.6,
  asiaHyperSpeedMultiplier: 2.75,
  asiaMaxActiveModifiers: 2,
  asiaMaxConsecutiveModifier: 3,
  asiaHyperSpeedWeight: 0.42,
  asiaStartBlockIndex: 6,
  asiaSlipPairChance: 0.48,
  asiaSpinSpeed: 10.5,
  asiaStrobeInterval: 0.06,
  asiaMathTriggerScore: 30,
  asiaTrollTriggerScore: 49,
  asiaFakeGoalScore: 50,
  asiaTrueGoalScore: 100,
  maxDt: 0.05,
  gravity: 46,
  overhangDespawnBelow: 34,
  overhangMaxAge: 2.6,
  maxTowerInstances: 512,
  previewTierCount: 4,
} as const;

export function findTrollLadderIndex(score: number): number {
  for (let i = 0; i < TROLL_SCORE_LADDER.length; i++) {
    if (Math.abs(score - TROLL_SCORE_LADDER[i]) < 1e-6) {
      return i;
    }
  }
  return -1;
}

/**
 * Formats score using Vietnamese decimal comma for troll decimals (e.g. 49,8009).
 */
export function formatScoreDisplay(score: number): string {
  const idx = findTrollLadderIndex(score);
  if (idx >= 0) {
    return String(TROLL_SCORE_LADDER[idx]).replace('.', ',');
  }
  if (Number.isInteger(score)) {
    return String(score);
  }
  return String(Number(score.toFixed(4))).replace('.', ',');
}

/**
 * Advances score after a valid block placement.
 * In Asia Mode while targeting 50, entering 49 walks the exact troll decimal ladder before hitting 50.
 */
export function advanceAsiaScore(score: number, asiaMode: boolean, goal: 50 | 100): number {
  if (!asiaMode || goal !== 50) {
    return score + 1;
  }
  const idx = findTrollLadderIndex(score);
  if (idx >= 0 && idx < TROLL_SCORE_LADDER.length - 1) {
    return TROLL_SCORE_LADDER[idx + 1];
  }
  return score + 1;
}

/**
 * Decreases score after a cursed block (Modifier 4) hit.
 * Strictly inside the (49, 50) troll decimal ladder, steps back to the previous decimal entry
 * (e.g. 49,9 -> 49,8009). At 49 or below, subtracts 1 as usual (49 -> 48 -> 47...).
 */
export function penalizeAsiaScore(score: number, asiaMode: boolean, goal: 50 | 100): number {
  if (asiaMode && goal === 50) {
    const idx = findTrollLadderIndex(score);
    if (idx > 0 && idx < TROLL_SCORE_LADDER.length - 1) {
      return TROLL_SCORE_LADDER[idx - 1];
    }
  }
  return score - 1;
}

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

export function createAsiaDirector(): AsiaDirectorState {
  return {
    consecutiveCounts: {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
      6: 0,
      7: 0,
      8: 0,
      9: 0,
      10: 0,
      11: 0,
      12: 0,
    },
    turnIndex: 0,
  };
}

/**
 * Picks 1 or 2 distinct Asia Mode obstacle modifiers for the upcoming block.
 * - Blocks 0..5 play without obstacle modifiers (warm-up period).
 * - Guarantees no single modifier appears more than 3 consecutive turns.
 * - Modifier 5 (Hyper Speed) spawns at a reduced weight.
 * - Modifier 6 (Slippery surface) ONLY spawns paired together with Modifier 5.
 * - Avoids dealing penalty/disruptive blocks (4, 6, 7) on a 3-streak full restore block.
 */
export function drawNextAsiaModifiers(
  director: AsiaDirectorState,
  options?: { isFullRestore?: boolean; blockIndex?: number; rng?: () => number },
): AsiaModifierId[] {
  const rng = options?.rng ?? Math.random;
  const isFullRestore = Boolean(options?.isFullRestore);
  const blockIndex = options?.blockIndex;

  // Warm-up: blocks 0 through 5 have no random obstacle modifiers
  if (blockIndex !== undefined && blockIndex < GAME_CONFIG.asiaStartBlockIndex) {
    for (const id of ASIA_MODIFIER_IDS) {
      director.consecutiveCounts[id] = 0;
    }
    director.turnIndex += 1;
    return [];
  }

  // Standalone selectable pool excludes 6 because 6 only pairs with 5
  const eligible = ASIA_MODIFIER_IDS.filter((id) => {
    if (id === 6) return false;
    if (director.consecutiveCounts[id] >= GAME_CONFIG.asiaMaxConsecutiveModifier) return false;
    if (id === 4 && (isFullRestore || director.turnIndex === 0)) return false;
    if (id === 7 && isFullRestore) return false;
    return true;
  });

  const weightFor = (id: AsiaModifierId): number =>
    id === 5 ? GAME_CONFIG.asiaHyperSpeedWeight : 1.0;

  const pickWeighted = (pool: AsiaModifierId[]): AsiaModifierId => {
    let totalWeight = 0;
    for (let j = 0; j < pool.length; j++) {
      totalWeight += weightFor(pool[j]);
    }
    let roll = rng() * totalWeight;
    let pickIdx = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      roll -= weightFor(pool[j]);
      if (roll <= 0) {
        pickIdx = j;
        break;
      }
    }
    return pool.splice(pickIdx, 1)[0];
  };

  const pool = eligible.slice();
  const picked: AsiaModifierId[] = [];
  if (pool.length > 0) {
    const first = pickWeighted(pool);
    picked.push(first);

    // If Mod 5 was drawn, allow pairing with Mod 6 (slippery surface) by chance
    const canPairMod6 =
      first === 5 &&
      !isFullRestore &&
      director.consecutiveCounts[6] < GAME_CONFIG.asiaMaxConsecutiveModifier;

    if (canPairMod6 && rng() < GAME_CONFIG.asiaSlipPairChance) {
      picked.push(6);
    } else if (pool.length > 0 && rng() < 0.45) {
      const second = pickWeighted(pool);
      picked.push(second);
      // Also allow Mod 6 to replace nothing if Mod 5 came second & user rolled solo?
      // Max 2 modifiers strictly enforced: [first, second] is already 2.
    }
  }

  for (const id of ASIA_MODIFIER_IDS) {
    if (picked.includes(id)) {
      director.consecutiveCounts[id] += 1;
    } else {
      director.consecutiveCounts[id] = 0;
    }
  }
  director.turnIndex += 1;

  return picked;
}

export function createAsiaMotionState(
  modifiers: readonly AsiaModifierId[],
  rng: () => number = Math.random,
): AsiaMotionState {
  const active = modifiers.includes(1);
  if (!active) {
    return {
      hesitateEnabled: false,
      hesitateTriggered: false,
      hesitateTimer: 0,
      hesitateDuration: 0,
      wrapEnabled: false,
      wrapsRemaining: 0,
      wrapCooldown: 0,
      wrapAxisFlipChance: 0,
    };
  }
  const modeRoll = rng();
  const hesitateEnabled = modeRoll < 0.72;
  const wrapEnabled = modeRoll > 0.28;
  return {
    hesitateEnabled,
    hesitateTriggered: false,
    hesitateTimer: 0,
    hesitateDuration: 0.2 + rng() * 0.14,
    wrapEnabled,
    wrapsRemaining: wrapEnabled ? 1 + (rng() < 0.45 ? 1 : 0) : 0,
    wrapCooldown: 0.45 + rng() * 0.5,
    wrapAxisFlipChance: 0.55,
  };
}

/**
 * Steps active block motion with optional Asia Mode Modifier 1 (edge hesitation & Snake wrap
 * with random perpendicular axis flips). Returns `wrapped: true` when a teleport occurs.
 */
export function stepAsiaBlockMotion(
  block: ActiveBlockSpec,
  targetWorldCx: number,
  targetWorldCz: number,
  targetWidth: number,
  targetDepth: number,
  motion: AsiaMotionState,
  dt: number,
  rng: () => number = Math.random,
): { wrapped: boolean; axisFlipped: boolean; hesitating: boolean } {
  if (dt <= 0) return { wrapped: false, axisFlipped: false, hesitating: false };

  // Handle brief hesitation pause near the leading edge of the target block
  if (motion.hesitateTimer > 0) {
    motion.hesitateTimer = Math.max(0, motion.hesitateTimer - dt);
    return { wrapped: false, axisFlipped: false, hesitating: true };
  }

  const curPos = block.axis === 'x' ? block.cx : block.cz;
  const targetCenter = block.axis === 'x' ? targetWorldCx : targetWorldCz;
  const targetSpan = block.axis === 'x' ? targetWidth : targetDepth;
  const activeSpan = block.axis === 'x' ? block.width : block.depth;

  if (motion.hesitateEnabled && !motion.hesitateTriggered) {
    const leadingEdgeDist = (targetSpan + activeSpan) * 0.5;
    const distFromTarget = Math.abs(curPos - targetCenter);
    const movingToward = (targetCenter - curPos) * block.direction > 0;
    if (movingToward && distFromTarget <= leadingEdgeDist + 0.9 && distFromTarget >= leadingEdgeDist - 1.1) {
      motion.hesitateTriggered = true;
      motion.hesitateTimer = motion.hesitateDuration;
      return { wrapped: false, axisFlipped: false, hesitating: true };
    }
  }

  if (motion.wrapCooldown > 0) {
    motion.wrapCooldown = Math.max(0, motion.wrapCooldown - dt);
  }

  // Snake-wrap surprise: occasionally warp cleanly to the opposite edge (and optionally flip axis)
  if (motion.wrapEnabled && motion.wrapsRemaining > 0 && motion.wrapCooldown <= 0) {
    const nearFarEdge =
      Math.abs(curPos - block.swingCenter) >= block.swingRadius * 0.68 &&
      (curPos - block.swingCenter) * block.direction > 0;
    const midRoll = Math.abs(curPos - block.swingCenter) <= block.swingRadius * 0.35 && rng() < dt * 0.9;
    if ((nearFarEdge && rng() < 0.45) || midRoll) {
      motion.wrapsRemaining -= 1;
      motion.wrapCooldown = 0.85;
      motion.hesitateTriggered = false;

      const flipAxis = rng() < motion.wrapAxisFlipChance;
      if (flipAxis) {
        const nextAxis: Axis = block.axis === 'x' ? 'z' : 'x';
        const nextSpan = nextAxis === 'x' ? targetWidth : targetDepth;
        const nextCenter = nextAxis === 'x' ? targetWorldCx : targetWorldCz;
        const nextSide: 1 | -1 = rng() < 0.5 ? -1 : 1;
        block.axis = nextAxis;
        block.swingCenter = nextCenter;
        block.swingRadius = computeSwingRadius(nextSpan);
        block.direction = nextSide === -1 ? 1 : -1;
        if (nextAxis === 'x') {
          block.cx = nextCenter + nextSide * block.swingRadius;
          block.cz = targetWorldCz;
        } else {
          block.cz = nextCenter + nextSide * block.swingRadius;
          block.cx = targetWorldCx;
        }
        return { wrapped: true, axisFlipped: true, hesitating: false };
      }

      // Wrap straight to the opposite edge on the same axis
      const oppositeSide: 1 | -1 = block.direction === 1 ? -1 : 1;
      const wrappedPos = block.swingCenter + oppositeSide * block.swingRadius;
      if (block.axis === 'x') block.cx = wrappedPos;
      else block.cz = wrappedPos;
      return { wrapped: true, axisFlipped: false, hesitating: false };
    }
  }

  const next = stepOscillation(curPos, block.direction, block.swingCenter, block.swingRadius, block.speed, dt);
  block.direction = next.dir;
  if (block.axis === 'x') block.cx = next.pos;
  else block.cz = next.pos;
  return { wrapped: false, axisFlipped: false, hesitating: false };
}

/**
 * Computes the horizontal moving-column offset for Asia Mode Modifier 2.
 * Moves strictly along the active block's axis within [-swingRadius, +swingRadius],
 * using an intentionally out-of-phase cadence so the column NEVER stays locked under the block.
 */
export function computeTowerOffset(
  activeAxis: Axis,
  swingRadius: number,
  towerPhase: number,
): { x: number; z: number } {
  const amp = swingRadius;
  const offset = Math.sin(towerPhase) * amp;
  return activeAxis === 'x' ? { x: offset, z: 0 } : { x: 0, z: offset };
}

export function pickCameraShiftSlot(
  prev: CameraShiftSlot,
  rng: () => number = Math.random,
): CameraShiftSlot {
  const choices: CameraShiftSlot[] = ['left', 'top', 'right'];
  const filtered = choices.filter((c) => c !== prev);
  const pool = filtered.length > 0 ? filtered : choices;
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * Returns the camera roll angle (in radians) around the look axis so the entire tower
 * emerges from the chosen viewport edge:
 * - 'center': 0 (pedestal at bottom, builds up)
 * - 'left':   -PI/2 (pedestal on left edge, builds right)
 * - 'right':  +PI/2 (pedestal on right edge, builds left)
 * - 'top':    PI (pedestal on top edge, builds down)
 */
export function getCameraRollAngle(slot: CameraShiftSlot): number {
  switch (slot) {
    case 'left':
      return -Math.PI * 0.5;
    case 'right':
      return Math.PI * 0.5;
    case 'top':
      return Math.PI;
    default:
      return 0;
  }
}

export function createBaseBlock(levelOffset = 0, bossMode = false): BlockSpec {
  const atmo = sampleAtmosphere(levelOffset, undefined, bossMode);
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
  options?: {
    asiaMode?: boolean;
    asiaModifiers?: AsiaModifierId[];
    bossAtmosphere?: boolean;
    baseSpeed?: number;
  },
): ActiveBlockSpec {
  const asiaMode = Boolean(options?.asiaMode);
  const modifiers = options?.asiaModifiers ?? [];
  const index = target.index + 1;
  const axis: Axis = index % 2 === 1 ? 'x' : 'z';

  let width: number;
  let depth: number;
  if (isFullRestore) {
    width = GAME_CONFIG.baseSize;
    depth = GAME_CONFIG.baseSize;
  } else if (asiaMode) {
    width = Math.max(GAME_CONFIG.asiaMinBlockSize, target.width - GAME_CONFIG.asiaDefaultShrink);
    depth = Math.max(GAME_CONFIG.asiaMinBlockSize, target.depth - GAME_CONFIG.asiaDefaultShrink);
  } else {
    width = target.width;
    depth = target.depth;
  }

  const targetSpan = axis === 'x' ? target.width : target.depth;
  const swingCenter = axis === 'x' ? target.cx : target.cz;
  const swingRadius = computeSwingRadius(targetSpan);
  const side: 1 | -1 = startSide ?? (Math.random() < 0.5 ? -1 : 1);
  const direction: 1 | -1 = side === -1 ? 1 : -1;
  const atmo = sampleAtmosphere(index, undefined, Boolean(options?.bossAtmosphere || asiaMode));

  const baseSpeed = options?.baseSpeed ?? computeSpeedForLevel(index - 1);
  const isHyper = asiaMode && modifiers.includes(5);
  const speed = isHyper ? baseSpeed * GAME_CONFIG.asiaHyperSpeedMultiplier : baseSpeed;
  const isCursed = asiaMode && !isFullRestore && modifiers.includes(4);
  const isSlippery = asiaMode && !isFullRestore && modifiers.includes(6) && modifiers.includes(5);
  const isVanishing = asiaMode && !isFullRestore && modifiers.includes(7);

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
    speed,
    isFullRestore,
    isCursed,
    isSlippery,
    isVanishing,
    asiaModifiers: modifiers,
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
  const activeSpan = axis === 'x' ? active.width : active.depth;
  const crossSpan = axis === 'x' ? target.depth : target.width;
  const activeCrossSpan = axis === 'x' ? active.depth : active.width;
  const delta = activeCenter - targetCenter;
  const absDelta = Math.abs(delta);
  const sign: 1 | -1 = delta >= 0 ? 1 : -1;

  // Exact interval overlap handles both equal-width Normal blocks and slightly shrunk Asia blocks
  const tMin = targetCenter - targetSpan * 0.5;
  const tMax = targetCenter + targetSpan * 0.5;
  const aMin = activeCenter - activeSpan * 0.5;
  const aMax = activeCenter + activeSpan * 0.5;
  const overlapMin = Math.max(tMin, aMin);
  const overlapMax = Math.min(tMax, aMax);
  const overlap = overlapMax - overlapMin;

  // Asia Mode Modifier 7: vanishing ghost block — lands and disappears harmlessly; missing also does nothing
  if (active.isVanishing) {
    return {
      outcome: 'vanished',
      placed: null,
      overhang:
        overlap < GAME_CONFIG.minSliver
          ? {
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
            }
          : null,
      seam: null,
      overlapRatio: overlap < GAME_CONFIG.minSliver ? 0 : clamp(overlap / Math.max(0.01, targetSpan), 0, 1),
      cutAreaRatio: 0,
      nextStreak: { ...streak },
    };
  }

  // Asia Mode Modifier 6 (paired with 5): slippery surface — placed block slides off with Mod 5 momentum, no score/streak
  if (active.isSlippery) {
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
        nextStreak: { ...streak },
      };
    }
    return {
      outcome: 'slipped',
      placed: null,
      overhang: {
        cx: active.cx,
        cy: active.cy,
        cz: active.cz,
        width: active.width,
        height: active.height,
        depth: active.depth,
        axis,
        sign: active.direction,
        hue: active.hue,
        sat: active.sat,
        light: active.light,
      },
      seam: null,
      overlapRatio: clamp(overlap / Math.max(0.01, targetSpan), 0, 1),
      cutAreaRatio: 0,
      nextStreak: { ...streak },
    };
  }

  // Asia Mode Modifier 4: cursed block — looks identical, drops score, shatters supporting block, ignores streak
  if (active.isCursed) {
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
        nextStreak: { ...streak },
      };
    }

    return {
      outcome: 'cursed',
      placed: null,
      overhang: {
        cx: target.cx,
        cy: target.cy,
        cz: target.cz,
        width: target.width,
        height: target.height,
        depth: target.depth,
        axis,
        sign,
        hue: target.hue,
        sat: target.sat,
        light: target.light,
      },
      seam: null,
      overlapRatio: clamp(overlap / Math.max(0.01, targetSpan), 0, 1),
      cutAreaRatio: clamp((target.width * target.depth) / baseArea, 0, 1),
      // Does NOT count toward streak
      nextStreak: { ...streak },
    };
  }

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
        width: Math.min(target.width, active.width),
        height: active.height,
        depth: Math.min(target.depth, active.depth),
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

  const newCenterAxis = (overlapMin + overlapMax) * 0.5;
  const overhangOnPos = aMax > tMax;
  const overhangSpan = overhangOnPos ? Math.max(0, aMax - tMax) : Math.max(0, tMin - aMin);
  const overhangSign: 1 | -1 = overhangOnPos ? 1 : -1;
  const overhangCenterAxis = overhangOnPos ? tMax + overhangSpan * 0.5 : tMin - overhangSpan * 0.5;
  const seamCoord = overhangOnPos ? tMax : tMin;
  const keptCross = Math.min(crossSpan, activeCrossSpan);

  const placed: BlockSpec = {
    index: active.index,
    cx: axis === 'x' ? newCenterAxis : target.cx,
    cy: active.cy,
    cz: axis === 'z' ? newCenterAxis : target.cz,
    width: axis === 'x' ? overlap : keptCross,
    height: active.height,
    depth: axis === 'z' ? overlap : keptCross,
    hue: active.hue,
    sat: active.sat,
    light: active.light,
  };

  const overhang: OverhangSpec | null =
    overhangSpan > 0.02
      ? {
          cx: axis === 'x' ? overhangCenterAxis : target.cx,
          cy: active.cy,
          cz: axis === 'z' ? overhangCenterAxis : target.cz,
          width: axis === 'x' ? overhangSpan : keptCross,
          height: active.height,
          depth: axis === 'z' ? overhangSpan : keptCross,
          axis,
          sign: overhangSign,
          hue: active.hue,
          sat: active.sat,
          light: active.light,
        }
      : null;

  const crossCenter = axis === 'x' ? target.cz : target.cx;
  const overlapRatio = clamp(overlap / targetSpan, 0, 1);
  const cutAreaRatio = clamp((overhangSpan * keptCross) / baseArea, 0, 1);

  return {
    outcome: 'sliced',
    placed,
    overhang,
    seam: overhang
      ? {
          axis,
          coord: seamCoord,
          minCross: crossCenter - keptCross * 0.5,
          maxCross: crossCenter + keptCross * 0.5,
          y: active.cy,
          sign: overhangSign,
        }
      : null,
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
  body.slideTime = 0;
}

/**
 * Initializes a Modifier 6 slipping block that glides rapidly across the slippery top
 * surface by momentum before tipping cleanly over the edge and falling away.
 */
export function initSlippingBody(
  body: OverhangBody,
  spec: OverhangSpec,
  carrySpeed: number,
  targetSpanAlongAxis: number,
  targetCenterAlongAxis: number,
): void {
  const slideSpeed = Math.max(24, Math.abs(carrySpeed) * 0.92);
  const specCenter = spec.axis === 'x' ? spec.cx : spec.cz;
  const edgePos = targetCenterAlongAxis + spec.sign * targetSpanAlongAxis * 0.5;
  const distToEdge = Math.max(1.2, (edgePos - specCenter) * spec.sign + 1.8);
  const slideTime = clamp(distToEdge / slideSpeed, 0.08, 0.34);

  body.active = true;
  body.x = spec.cx;
  body.y = spec.cy;
  body.z = spec.cz;
  body.width = spec.width;
  body.height = spec.height;
  body.depth = spec.depth;
  body.vx = spec.axis === 'x' ? spec.sign * slideSpeed : 0;
  body.vy = 0;
  body.vz = spec.axis === 'z' ? spec.sign * slideSpeed : 0;
  body.rx = 0;
  body.ry = 0;
  body.rz = 0;
  body.wx = 0;
  body.wy = 0;
  body.wz = 0;
  body.age = 0;
  body.maxAge = GAME_CONFIG.overhangMaxAge;
  body.hue = spec.hue;
  body.sat = spec.sat;
  body.light = spec.light;
  body.slideTime = slideTime;
  body.slideAxis = spec.axis;
  body.slideSign = spec.sign;
}

export function stepOverhangBody(body: OverhangBody, dt: number, minY: number): boolean {
  if (!body.active) return false;
  body.age += dt;

  // Phase 1 for Modifier 6 slipping slabs: skid horizontally across the icy top face by momentum
  if (body.slideTime && body.slideTime > 0) {
    body.slideTime -= dt;
    body.x += body.vx * dt;
    body.z += body.vz * dt;
    if (body.slideTime <= 0) {
      const sAxis = body.slideAxis ?? 'x';
      const sSign = body.slideSign ?? 1;
      body.slideTime = 0;
      body.vy = -2.0;
      body.wx = sAxis === 'z' ? sSign * 4.4 : 0;
      body.wz = sAxis === 'x' ? -sSign * 4.4 : 0;
    }
    return true;
  }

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
