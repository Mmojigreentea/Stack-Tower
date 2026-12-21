import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATMOSPHERE_STAGES,
  BLOCKS_PER_STAGE,
  buildUiThemeVars,
  lerpHue,
  sampleAtmosphere,
} from './palettes';
import {
  MATH_QUESTIONS,
  isMathAnswerCorrect,
  parseNumericMathAnswer,
  pickRandomMathQuestion,
} from './mathQuestions';
import {
  ASIA_MODIFIER_IDS,
  GAME_CONFIG,
  TROLL_29_SCORE_LADDER,
  TROLL_SCORE_LADDER,
  advanceAsiaScore,
  computeAsiaMaxModifiersForCombo,
  computeAsiaNormalSpeedMultiplier,
  computeAsiaShrinkAmount,
  computeGameOverCamera,
  computeOrthoFrustum,
  computeParticleCountForCut,
  computeResetDuration,
  computeResetSlabPose,
  computeSpeedForLevel,
  computeSwingRadius,
  computeTestBoostScore,
  computeTowerOffset,
  createAsiaDirector,
  createAsiaMotionState,
  createBaseBlock,
  createInitialStreak,
  createNextActiveBlock,
  drawNextAsiaModifiers,
  formatScoreDisplay,
  getCameraRollAngle,
  initOverhangBody,
  initSlippingBody,
  isMathQuizTriggerScore,
  penalizeAsiaScore,
  pickCameraShiftSlot,
  resolvePlacement,
  stepAsiaBlockMotion,
  stepOscillation,
  stepOverhangBody,
} from './stackLogic';
import type { OverhangBody } from './types';

function makeEmptyOverhang(): OverhangBody {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    width: 1,
    height: 1,
    depth: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    age: 0,
    maxAge: 2,
    hue: 0,
    sat: 0.7,
    light: 0.56,
  };
}

test('stepOscillation is frame-rate independent and reflects accurately', () => {
  const center = 3.5;
  const radius = 10;
  const speed = 20;
  const totalDt = 0.85; // 17 units traveled across a 20-unit rail

  const single = stepOscillation(center - radius, 1, center, radius, speed, totalDt);

  let pos = center - radius;
  let dir: 1 | -1 = 1;
  const steps = 17;
  for (let i = 0; i < steps; i++) {
    const r = stepOscillation(pos, dir, center, radius, speed, totalDt / steps);
    pos = r.pos;
    dir = r.dir;
  }

  assert.ok(Math.abs(single.pos - pos) < 1e-9, `expected ${single.pos} === ${pos}`);
  assert.equal(single.dir, dir);
});

test('stepOscillation never escapes rail bounds on huge dt', () => {
  const center = -4;
  const radius = 11.3;
  const r = stepOscillation(center + 2, 1, center, radius, 25, 10);
  assert.ok(r.pos >= center - radius - 1e-9);
  assert.ok(r.pos <= center + radius + 1e-9);
});

test('resolvePlacement snaps perfect drops within threshold and arms full restore on 3rd streak', () => {
  const base = createBaseBlock(0);
  let streak = createInitialStreak();
  let target = base;

  for (let i = 1; i <= 2; i++) {
    const active = createNextActiveBlock(target, false, -1);
    active.cx = target.cx + (active.axis === 'x' ? 0.2 : 0);
    active.cz = target.cz + (active.axis === 'z' ? -0.25 : 0);

    const res = resolvePlacement(active, target, streak);
    assert.equal(res.outcome, 'perfect');
    assert.equal(res.overhang, null);
    assert.equal(res.placed!.width, target.width);
    assert.equal(res.placed!.depth, target.depth);
    assert.equal(res.nextStreak.streakPips, i);
    assert.equal(res.nextStreak.fullRestoreArmed, false);
    streak = res.nextStreak;
    target = res.placed!;
  }

  const third = createNextActiveBlock(target, false, 1);
  third.cx = target.cx;
  third.cz = target.cz;
  const res3 = resolvePlacement(third, target, streak);
  assert.equal(res3.outcome, 'perfect');
  assert.equal(res3.nextStreak.streakPips, 3);
  assert.equal(res3.nextStreak.fullRestoreArmed, true);
  assert.equal(res3.nextStreak.combo, 3);
});

test('resolvePlacement conserves span on positive and negative X/Z slices', () => {
  const target = createBaseBlock(0);
  const streak = createInitialStreak();

  // Positive X offset of 2.5
  const activePos = createNextActiveBlock(target, false, -1);
  assert.equal(activePos.axis, 'x');
  activePos.cx = 2.5;
  const resPos = resolvePlacement(activePos, target, streak);
  assert.equal(resPos.outcome, 'sliced');
  assert.ok(Math.abs(resPos.placed!.width + resPos.overhang!.width - target.width) < 1e-9);
  assert.ok(Math.abs(resPos.placed!.width - 7.5) < 1e-9);
  assert.ok(Math.abs(resPos.placed!.cx - 1.25) < 1e-9);
  assert.ok(Math.abs(resPos.overhang!.width - 2.5) < 1e-9);
  assert.ok(Math.abs(resPos.overhang!.cx - 6.25) < 1e-9);
  assert.ok(Math.abs(resPos.seam!.coord - 5.0) < 1e-9);

  // Negative Z offset of -3.0 on next layer
  const activeNeg = createNextActiveBlock(resPos.placed!, false, 1);
  assert.equal(activeNeg.axis, 'z');
  activeNeg.cz = -3.0;
  const resNeg = resolvePlacement(activeNeg, resPos.placed!, resPos.nextStreak);
  assert.equal(resNeg.outcome, 'sliced');
  assert.ok(Math.abs(resNeg.placed!.depth - 7.0) < 1e-9);
  assert.ok(Math.abs(resNeg.placed!.cz - -1.5) < 1e-9);
  assert.ok(Math.abs(resNeg.overhang!.depth - 3.0) < 1e-9);
  assert.ok(Math.abs(resNeg.overhang!.cz - -6.5) < 1e-9);
  assert.ok(Math.abs(resNeg.seam!.coord - -5.0) < 1e-9);
});

test('resolvePlacement treats complete miss and micro-sliver as missed', () => {
  const target = createBaseBlock(0);
  const streak = createInitialStreak();

  const miss = createNextActiveBlock(target, false, 1);
  miss.cx = 12;
  const resMiss = resolvePlacement(miss, target, streak);
  assert.equal(resMiss.outcome, 'missed');
  assert.equal(resMiss.placed, null);
  assert.ok(resMiss.overhang !== null);

  const sliver = createNextActiveBlock(target, false, -1);
  sliver.cx = -(target.width - GAME_CONFIG.minSliver * 0.5);
  const resSliver = resolvePlacement(sliver, target, streak);
  assert.equal(resSliver.outcome, 'missed');
});

test('full restore block always strictly covers the narrow off-center target block', () => {
  const target = {
    index: 8,
    cx: 3.2,
    cy: 8 * GAME_CONFIG.layerHeight,
    cz: -2.6,
    width: 3.0,
    height: GAME_CONFIG.layerHeight,
    depth: 4.0,
    hue: 220,
    sat: 0.7,
    light: 0.56,
  };
  const streak = {
    streakPips: 3,
    combo: 3,
    fullRestoreArmed: true,
  };

  const restore = createNextActiveBlock(target, true, -1);
  restore.cx = -15; // even if tapped far away, it anchors safely over target
  const res = resolvePlacement(restore, target, streak);
  assert.equal(res.outcome, 'restore');
  const p = res.placed!;
  assert.equal(p.width, GAME_CONFIG.baseSize);
  assert.equal(p.depth, GAME_CONFIG.baseSize);
  assert.ok(p.cx - p.width / 2 <= target.cx - target.width / 2 + 1e-9);
  assert.ok(p.cx + p.width / 2 >= target.cx + target.width / 2 - 1e-9);
  assert.ok(p.cz - p.depth / 2 <= target.cz - target.depth / 2 + 1e-9);
  assert.ok(p.cz + p.depth / 2 >= target.cz + target.depth / 2 - 1e-9);
  assert.equal(res.nextStreak.streakPips, 0);
  assert.equal(res.nextStreak.fullRestoreArmed, false);
  assert.equal(res.nextStreak.combo, 4);
});

test('moving block speed stays constant regardless of stack height', () => {
  assert.equal(computeSpeedForLevel(-5), GAME_CONFIG.baseSpeed);
  for (let i = 0; i <= 150; i++) {
    assert.equal(computeSpeedForLevel(i), GAME_CONFIG.baseSpeed);
  }
});

test('orthographic frustum encloses full isometric swing on both desktop and mobile', () => {
  const swing = computeSwingRadius(GAME_CONFIG.baseSize);
  // Maximum projected X span of a 10x10 block shifted by swing along X or Z in 45° isometric view
  const projectedFullWidth = 2 * (swing + GAME_CONFIG.baseSize) * Math.SQRT1_2;

  const desktop = computeOrthoFrustum(1440, 900, 1);
  const mobile = computeOrthoFrustum(390, 844, 1);

  assert.ok(desktop.right - desktop.left >= projectedFullWidth);
  assert.ok(mobile.right - mobile.left >= projectedFullWidth);

  const go = computeGameOverCamera(40, 1440, 900);
  assert.ok(go.zoom < 0.9 && go.zoom >= 0.34);
  assert.ok(go.targetY > 20);
});

test('overhang body falls under gravity, tumbles outward, and despawns below minY', () => {
  const body = makeEmptyOverhang();
  initOverhangBody(
    body,
    {
      cx: 6,
      cy: 5,
      cz: 0,
      width: 2,
      height: 1.8,
      depth: 10,
      axis: 'x',
      sign: 1,
      hue: 100,
      sat: 0.7,
      light: 0.56,
    },
    18,
    0,
  );
  assert.ok(body.vx > 0);
  assert.ok(body.wz < 0); // tips clockwise off +X edge

  let alive = true;
  for (let i = 0; i < 60; i++) {
    alive = stepOverhangBody(body, 0.05, -20);
    if (!alive) break;
  }
  assert.equal(alive, false);
});

test('cut particle count stays bounded', () => {
  assert.ok(computeParticleCountForCut(0) >= 14);
  assert.ok(computeParticleCountForCut(1) <= 72);
});

test('computeResetDuration scales smoothly and stays bounded', () => {
  assert.equal(computeResetDuration(0), 0);
  const d1 = computeResetDuration(1);
  const d8 = computeResetDuration(8);
  const d200 = computeResetDuration(200);
  assert.ok(d1 >= 0.52 && d1 < d8);
  assert.ok(d8 <= 1.35);
  assert.equal(d200, 1.35);
});

test('computeResetSlabPose cascades top-to-bottom shrink-and-vanish anchored to each slab bottom', () => {
  const lh = GAME_CONFIG.layerHeight;
  const count = 6;
  const startCys = Array.from({ length: count }, (_, idx) => lh * (idx + 1 + 0.5));

  // At progress 0, every slab stands at its exact starting elevation with full scale
  for (let i = 0; i < count; i++) {
    const p0 = computeResetSlabPose(i + 1, startCys[i], lh, count, 0);
    assert.equal(p0.visible, true);
    assert.ok(Math.abs(p0.cy - startCys[i]) < 1e-9);
    assert.equal(p0.scaleY, 1);
    assert.equal(p0.scaleXZ, 1);
    assert.equal(p0.flash, 0);
  }

  // Top slab starts shrinking and vanishes before the bottom stacked slab
  const topEarly = computeResetSlabPose(count, startCys[count - 1], lh, count, 0.25);
  const botEarly = computeResetSlabPose(1, startCys[0], lh, count, 0.25);
  assert.ok(topEarly.scaleXZ < botEarly.scaleXZ || topEarly.flash > 0);
  assert.equal(botEarly.scaleXZ, 1);

  const topMid = computeResetSlabPose(count, startCys[count - 1], lh, count, 0.6);
  const botMid = computeResetSlabPose(1, startCys[0], lh, count, 0.6);
  assert.equal(topMid.visible, false);
  assert.equal(botMid.visible, true);

  // Every visible slab remains anchored to its own resting bottom face and keeps bounded scales
  let sawFlash = false;
  for (let step = 1; step < 40; step++) {
    const progress = step / 40;
    for (let i = 0; i < count; i++) {
      const pose = computeResetSlabPose(i + 1, startCys[i], lh, count, progress);
      if (pose.visible) {
        const expectedBottom = startCys[i] - lh * 0.5;
        const actualBottom = pose.cy - lh * pose.scaleY * 0.5;
        assert.ok(Math.abs(actualBottom - expectedBottom) < 1e-9, `slab ${i + 1} detached`);
        assert.ok(pose.scaleXZ > 0 && pose.scaleXZ <= 1.05);
        assert.ok(pose.scaleY > 0 && pose.scaleY <= 1.04);
        if (pose.flash > 0.1) sawFlash = true;
      }
    }
  }
  assert.equal(sawFlash, true, 'expected luminous shimmer flash during shrink');

  // At progress 1, all stacked slabs have completely vanished
  for (let i = 0; i < count; i++) {
    const p1 = computeResetSlabPose(i + 1, startCys[i], lh, count, 1);
    assert.equal(p1.visible, false);
    assert.equal(p1.scaleY, 0);
    assert.equal(p1.scaleXZ, 0);
  }
});

test('lerpHue wraps along the shortest circular arc across 0/360 degrees', () => {
  assert.ok(Math.abs(lerpHue(350, 10, 0.5) - 0) < 1e-9 || Math.abs(lerpHue(350, 10, 0.5) - 360) < 1e-9);
  assert.ok(Math.abs(lerpHue(10, 350, 0.5) - 0) < 1e-9);
  assert.ok(Math.abs(lerpHue(200, 260, 0.25) - 215) < 1e-9);
});

test('sampleAtmosphere wraps cyclically and buildUiThemeVars transitions from bright day to dark dusk', () => {
  const cycle = ATMOSPHERE_STAGES.length * BLOCKS_PER_STAGE;
  const start = sampleAtmosphere(0);
  const mid = sampleAtmosphere(BLOCKS_PER_STAGE * 0.5);
  const wrapped = sampleAtmosphere(cycle);

  assert.ok(Math.abs(start.blockHue - wrapped.blockHue) < 1e-9);
  assert.ok(Math.abs(start.darkness - wrapped.darkness) < 1e-9);
  assert.notEqual(Math.round(start.blockHue), Math.round(mid.blockHue));

  const dayVars = buildUiThemeVars(start);
  const duskVars = buildUiThemeVars(sampleAtmosphere(6 * BLOCKS_PER_STAGE));

  // Extract HSL lightness percentage from --ui-card-bg (format: hsl(H S% L% / A))
  const parseLightness = (hsl: string): number => {
    const m = hsl.match(/hsl\(\d+\s+\d+%\s+(\d+)%/);
    assert.ok(m, `unexpected hsl format: ${hsl}`);
    return Number(m[1]);
  };
  assert.ok(parseLightness(dayVars['--ui-card-bg']) >= 90, 'day card should be bright ivory');
  assert.ok(parseLightness(duskVars['--ui-card-bg']) <= 25, 'dusk card should be velvet dark');
  assert.ok(parseLightness(dayVars['--ui-gameover-veil']) >= 85, 'day gameover veil should be luminous');
  assert.ok(parseLightness(duskVars['--ui-gameover-veil']) <= 20, 'dusk gameover veil should be dark');
});

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('drawNextAsiaModifiers mixes 1-2 distinct modifiers and never exceeds 3 consecutive turns across 1..10', () => {
  const rng = mulberry32(42);
  const director = createAsiaDirector();
  const streakCounts: Record<number, number> = {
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
  };

  // Warm-up: blocks 1..5 have zero modifiers
  for (let blockIdx = 1; blockIdx < GAME_CONFIG.asiaStartBlockIndex; blockIdx++) {
    assert.deepEqual(drawNextAsiaModifiers(director, { blockIndex: blockIdx, rng }), []);
  }

  let sawMod6WithNon5 = false;
  for (let turn = 0; turn < 1200; turn++) {
    const isRestore = turn % 13 === 7;
    const blockIndex = 6 + turn;
    const mods = drawNextAsiaModifiers(director, {
      isFullRestore: isRestore,
      blockIndex,
      score: 10,
      rng,
    });
    assert.ok(mods.length >= 1 && mods.length <= GAME_CONFIG.asiaMaxActiveModifiers);
    assert.equal(new Set(mods).size, mods.length, 'modifiers must be distinct');
    if (mods.includes(6)) {
      assert.ok(mods.length >= 2, 'Modifier 6 should pair with at least one other modifier');
      if (!mods.includes(5)) sawMod6WithNon5 = true;
    }
    if (isRestore) {
      assert.equal(mods.includes(4), false, 'cursed block must not spawn on full restore');
      assert.equal(mods.includes(6), false, 'slippery block must not spawn on full restore');
      assert.equal(mods.includes(7), false, 'vanish block must not spawn on full restore');
    }

    for (const id of ASIA_MODIFIER_IDS) {
      streakCounts[id] = mods.includes(id) ? streakCounts[id] + 1 : 0;
      assert.ok(
        streakCounts[id] <= GAME_CONFIG.asiaMaxConsecutiveModifier,
        `modifier ${id} exceeded 3 consecutive turns on turn ${turn}`,
      );
    }
  }
  assert.equal(sawMod6WithNon5, true, 'expected Modifier 6 to pair with modifiers other than 5');
});

test('Asia Mode shrinks blocks slightly by default, restores on 3-streak, and boosts hyper speed', () => {
  const base = createBaseBlock(0, true);
  const active = createNextActiveBlock(base, false, -1, {
    asiaMode: true,
    asiaModifiers: [5],
    bossAtmosphere: true,
  });

  assert.ok(Math.abs(active.width - (base.width - GAME_CONFIG.asiaDefaultShrink)) < 1e-9);
  assert.ok(Math.abs(active.depth - (base.depth - GAME_CONFIG.asiaDefaultShrink)) < 1e-9);
  assert.ok(active.speed > GAME_CONFIG.baseSpeed * 2.5, 'hyper speed should be dramatically faster');

  // Perfect drop in Asia Mode still uses the slightly smaller block size and counts toward 3-streak
  let target = base;
  let streak = createInitialStreak();
  for (let i = 1; i <= 3; i++) {
    const blk = createNextActiveBlock(target, false, -1, { asiaMode: true, asiaModifiers: [] });
    blk.cx = target.cx;
    blk.cz = target.cz;
    const res = resolvePlacement(blk, target, streak);
    assert.equal(res.outcome, 'perfect');
    assert.ok(res.placed!.width <= target.width - GAME_CONFIG.asiaDefaultShrink + 1e-9);
    streak = res.nextStreak;
    target = res.placed!;
  }
  assert.equal(streak.fullRestoreArmed, true);

  // Restore block resets size back to baseSize
  const restore = createNextActiveBlock(target, true, 1, { asiaMode: true, asiaModifiers: [3] });
  assert.equal(restore.width, GAME_CONFIG.baseSize);
  assert.equal(restore.depth, GAME_CONFIG.baseSize);
});

test('Modifier 4 cursed placement returns cursed outcome, preserves streak, and targets block below', () => {
  const target = createBaseBlock(0, true);
  const streak = { streakPips: 2, combo: 2, fullRestoreArmed: false };
  const cursed = createNextActiveBlock(target, false, -1, { asiaMode: true, asiaModifiers: [4] });
  assert.equal(cursed.isCursed, true);
  cursed.cx = target.cx;

  const res = resolvePlacement(cursed, target, streak);
  assert.equal(res.outcome, 'cursed');
  assert.equal(res.placed, null);
  assert.ok(res.overhang !== null);
  assert.equal(res.overhang!.cy, target.cy);
  assert.equal(res.nextStreak.streakPips, 2);
  assert.equal(res.nextStreak.combo, 2);

  // Next active block spawned after shattering a wider block keeps the smaller placed cursed block size
  const wideSurviving = { ...createBaseBlock(5, true), width: 9.2, depth: 8.8 };
  const smallPlaced = { width: 2.6, depth: 3.1 };
  const afterCursed = createNextActiveBlock(wideSurviving, false, -1, {
    asiaMode: true,
    asiaModifiers: [2],
    overrideSize: smallPlaced,
  });
  assert.equal(afterCursed.width, smallPlaced.width);
  assert.equal(afterCursed.depth, smallPlaced.depth);
});

test('Modifier 1 hesitates longer, flies backward, then fires multiple snake-wrap teleports', () => {
  const base = createBaseBlock(0, true);
  const block = createNextActiveBlock(base, false, -1, { asiaMode: true, asiaModifiers: [1] });
  // Place right at leading edge moving inward to trigger hesitation
  block.cx = -(base.width + block.width) * 0.5;
  block.direction = 1;
  const motion = createAsiaMotionState([1], () => 0.3);
  assert.ok(motion.hesitateDuration >= 0.42, 'hesitation pause should be noticeably longer');
  assert.ok(motion.wrapsRemaining >= 2, 'regular wrap count should be higher');
  motion.hesitateEnabled = true;
  motion.hesitatesRemaining = 2;
  motion.hesitateDuration = 0.45;
  motion.retreatDuration = 0.3;

  // Trigger hesitation
  const hes = stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.016, () => 0.5);
  assert.equal(hes.hesitating, true);
  assert.equal(hes.wrapped, false);
  assert.equal(hes.retreating, false);

  // Finish hesitation -> transitions directly into reverse retreat + queued wrap burst
  stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.5, () => 0.5);
  assert.ok(motion.retreatTimer > 0);
  assert.ok(motion.postHesitateWraps >= 2);

  // Retreat moves backward (negative X when direction is +1)
  const beforeRetreatX = block.cx;
  const ret = stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.05, () => 0.5);
  assert.equal(ret.retreating, true);
  assert.ok(block.cx < beforeRetreatX, 'block should fly backward after pausing');

  // Complete retreat and verify multiple rapid teleports fire
  stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.35, () => 0.5);
  let wrapsSeen = 0;
  for (let i = 0; i < 40; i++) {
    const step = stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.05, () => 0.1);
    if (step.wrapped) wrapsSeen += 1;
  }
  assert.ok(wrapsSeen >= 2, `expected at least 2 post-hesitate teleports, got ${wrapsSeen}`);
});

test('Modifier 2 moving tower stays strictly on active axis within [-swingRadius, +swingRadius]', () => {
  const radius = 12.6;
  for (let i = 0; i < 12; i++) {
    const phase = (i / 12) * Math.PI * 2;
    const ox = computeTowerOffset('x', radius, phase);
    assert.equal(ox.z, 0);
    assert.ok(Math.abs(ox.x) <= radius + 1e-9);

    const oz = computeTowerOffset('z', radius, phase);
    assert.equal(oz.x, 0);
    assert.ok(Math.abs(oz.z) <= radius + 1e-9);
  }
});

test('Modifier 3 camera roll cycles between left (-90°), top (180°), and right (+90°) tower orientations', () => {
  const rng = mulberry32(7);
  let prev = pickCameraShiftSlot('center', rng);
  for (let i = 0; i < 20; i++) {
    const next = pickCameraShiftSlot(prev, rng);
    assert.notEqual(next, prev);
    assert.notEqual(next, 'center');
    prev = next;
  }
  assert.equal(getCameraRollAngle('center'), 0);
  assert.equal(getCameraRollAngle('left'), -Math.PI * 0.5);
  assert.equal(getCameraRollAngle('right'), Math.PI * 0.5);
  assert.equal(getCameraRollAngle('top'), Math.PI);
});

test('Modifier 5 hyper speed spawns less frequently than other modifiers', () => {
  const rng = mulberry32(123);
  const director = createAsiaDirector();
  const counts: Record<number, number> = {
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
  };
  for (let i = 0; i < 2000; i++) {
    const mods = drawNextAsiaModifiers(director, { blockIndex: 6 + i, rng });
    for (const m of mods) counts[m] += 1;
  }
  const avgStandard = (counts[1] + counts[2] + counts[3]) / 3;
  assert.ok(counts[5] > 0, 'Modifier 5 should still appear');
  assert.ok(
    counts[5] < avgStandard * 0.65,
    `expected Mod 5 (${counts[5]}) to be noticeably rarer than avg standard (${avgStandard.toFixed(1)})`,
  );
});

test('Modifier 6 slippery block preserves streak, slides horizontally by momentum, then falls', () => {
  const target = createBaseBlock(0, true);
  const streak = { streakPips: 2, combo: 2, fullRestoreArmed: false };
  const slip = createNextActiveBlock(target, false, -1, {
    asiaMode: true,
    asiaModifiers: [5, 6],
  });
  assert.equal(slip.isSlippery, true);
  slip.cx = target.cx;

  const res = resolvePlacement(slip, target, streak);
  assert.equal(res.outcome, 'slipped');
  assert.equal(res.placed, null);
  assert.ok(res.overhang !== null);
  assert.deepEqual(res.nextStreak, streak);

  const body = makeEmptyOverhang();
  initSlippingBody(body, res.overhang!, slip.speed, target.width, target.cx);
  assert.ok((body.slideTime ?? 0) > 0);
  const startY = body.y;
  const startX = body.x;
  stepOverhangBody(body, 0.04, -30);
  assert.equal(body.y, startY, 'should glide horizontally before dropping');
  assert.ok(body.x > startX, 'should glide in direction of velocity');

  let fell = false;
  for (let i = 0; i < 40; i++) {
    stepOverhangBody(body, 0.05, -30);
    if (body.y < startY - 2) {
      fell = true;
      break;
    }
  }
  assert.equal(fell, true, 'expected block to tip off edge and fall');
});

test('Modifier 7 vanishing block disappears harmlessly on hit and causes no penalty on miss', () => {
  const target = createBaseBlock(0, true);
  const streak = { streakPips: 2, combo: 2, fullRestoreArmed: false };
  const ghost = createNextActiveBlock(target, false, -1, {
    asiaMode: true,
    asiaModifiers: [7],
  });
  assert.equal(ghost.isVanishing, true);

  ghost.cx = target.cx;
  const hitRes = resolvePlacement(ghost, target, streak);
  assert.equal(hitRes.outcome, 'vanished');
  assert.equal(hitRes.placed, null);
  assert.equal(hitRes.overhang, null);
  assert.deepEqual(hitRes.nextStreak, streak);

  ghost.cx = 99;
  const missRes = resolvePlacement(ghost, target, streak);
  assert.equal(missRes.outcome, 'vanished');
  assert.equal(missRes.placed, null);
  assert.ok(missRes.overhang !== null);
  assert.deepEqual(missRes.nextStreak, streak);
});

test('Modifier 11 math bank contains all 11 exact problems and validates VN/EN answers', () => {
  assert.equal(MATH_QUESTIONS.length, 11);
  const expectedAnswers = [
    { id: 1, inputs: ['779', '779 triệu đồng'] },
    { id: 2, inputs: ['-2,8', '-2.8', '−2,8'] },
    { id: 3, inputs: ['6'] },
    { id: 4, inputs: ['6', '6 phút'] },
    { id: 5, inputs: ['160', '160 nghìn đồng/tháng'] },
    { id: 6, inputs: ['2'] },
    { id: 7, inputs: ['62,5', '62.5', '62,5 phần ăn/ngày'] },
    { id: 8, inputs: ['4'] },
    { id: 9, inputs: ['12'] },
    { id: 10, inputs: ['1250', '1 250', '1250 nghìn đồng'] },
    { id: 11, inputs: ['19'] },
  ];

  for (const row of expectedAnswers) {
    const q = MATH_QUESTIONS.find((item) => item.id === row.id);
    assert.ok(q, `missing question ${row.id}`);
    for (const raw of row.inputs) {
      assert.equal(isMathAnswerCorrect(q, raw), true, `Q${row.id} should accept "${raw}"`);
    }
    assert.equal(isMathAnswerCorrect(q, String(q.expectedValue + 1)), false);
  }

  assert.equal(parseNumericMathAnswer(''), null);
  assert.equal(parseNumericMathAnswer('abc'), null);
  assert.equal(pickRandomMathQuestion(() => 0).id, 1);
  assert.equal(pickRandomMathQuestion(() => 0.9999).id, 11);
});

test('Modifier 12 troll score ladder advances 49 -> 49,1..49,9999 -> 50 and formats with VN comma', () => {
  const expected = [49, 49.1, 49.2, 49.4, 49.64, 49.79, 49.8009, 49.9, 49.99, 49.999, 49.9999, 50];
  assert.deepEqual([...TROLL_SCORE_LADDER], expected);

  let s = 48;
  const sequence: number[] = [];
  for (let i = 0; i < 12; i++) {
    s = advanceAsiaScore(s, true, 50);
    sequence.push(s);
  }
  assert.deepEqual(sequence, expected);
  assert.equal(formatScoreDisplay(49.8009), '49,8009');
  assert.equal(formatScoreDisplay(49.9999), '49,9999');
  assert.equal(formatScoreDisplay(50), '50');

  // After goal expands to 100, advance continues +1 normally
  assert.equal(advanceAsiaScore(50, true, 100), 51);
  // Normal mode ignores troll ladder completely
  assert.equal(advanceAsiaScore(49, false, 50), 50);
});

test('Modifier 4 cursed penalty steps back troll decimals inside (49,50) and subtracts 1 at or below 49', () => {
  assert.equal(penalizeAsiaScore(49.9999, true, 50), 49.999);
  assert.equal(penalizeAsiaScore(49.9, true, 50), 49.8009);
  assert.equal(penalizeAsiaScore(49.8009, true, 50), 49.79);
  assert.equal(penalizeAsiaScore(49.1, true, 50), 49);
  assert.equal(penalizeAsiaScore(49, true, 50), 48);
  assert.equal(penalizeAsiaScore(48, true, 50), 47);
  assert.equal(penalizeAsiaScore(60, true, 100), 59);
});

test('Modifier 11 and 12 never enter random Asia modifier draw pool', () => {
  const director = createAsiaDirector();
  for (let i = 6; i < 200; i++) {
    const drawn = drawNextAsiaModifiers(director, { blockIndex: i });
    assert.ok(!drawn.includes(11), 'Mod 11 must never be randomly mixed');
    assert.ok(!drawn.includes(12), 'Mod 12 must never be randomly mixed');
  }
});

test('29-point troll score ladder advances, penalizes, formats, and triggers math quiz at 29,99999', () => {
  const expected = [29, 29.01, 29.02, 29.05, 29.67, 29.76, 29.92, 29.99, 29.999, 29.9999, 29.99999, 30];
  assert.deepEqual([...TROLL_29_SCORE_LADDER], expected);

  let s = 28;
  const sequence: number[] = [];
  for (let i = 0; i < 12; i++) {
    s = advanceAsiaScore(s, true, 50);
    sequence.push(s);
  }
  assert.deepEqual(sequence, expected);
  assert.equal(formatScoreDisplay(29.01), '29,01');
  assert.equal(formatScoreDisplay(29.99999), '29,99999');
  assert.equal(formatScoreDisplay(30), '30');

  assert.equal(isMathQuizTriggerScore(29.99999, true, 50), true);
  assert.equal(isMathQuizTriggerScore(29.9999, true, 50), false);
  assert.equal(isMathQuizTriggerScore(29.99999, false, 50), false);

  assert.equal(penalizeAsiaScore(29.99999, true, 50), 29.9999);
  assert.equal(penalizeAsiaScore(29.76, true, 50), 29.67);
  assert.equal(penalizeAsiaScore(29.01, true, 50), 29);
  assert.equal(penalizeAsiaScore(29, true, 50), 28);
});

test('Asia shrink scales up with height and normal speed ramps over wait time except Mod 1 and 5', () => {
  const lowShrink = computeAsiaShrinkAmount(0);
  const midShrink = computeAsiaShrinkAmount(15);
  const highShrink = computeAsiaShrinkAmount(60);
  assert.equal(lowShrink, GAME_CONFIG.asiaDefaultShrink);
  assert.ok(midShrink > lowShrink);
  assert.ok(highShrink >= midShrink);
  assert.ok(highShrink <= GAME_CONFIG.asiaMaxShrink);

  // Within grace period at ground level = 1x
  assert.equal(computeAsiaNormalSpeedMultiplier(0.5, 0, [2]), 1);
  // Waiting longer ramps up speed for normal-speed modifiers
  const waited = computeAsiaNormalSpeedMultiplier(4.0, 0, [2, 8]);
  assert.ok(waited > 1.5);
  assert.ok(waited <= GAME_CONFIG.asiaNormalWaitMaxMult * GAME_CONFIG.asiaNormalHeightMaxMult);
  // Higher tower also increases normal speed multiplier
  const higher = computeAsiaNormalSpeedMultiplier(0.5, 30, [9]);
  assert.ok(higher > 1);
  // Mod 1 and Mod 5 skip the extra wait-time ramp
  assert.equal(computeAsiaNormalSpeedMultiplier(10, 30, [1]), 1);
  assert.equal(computeAsiaNormalSpeedMultiplier(10, 30, [5]), 1);
  assert.equal(computeAsiaNormalSpeedMultiplier(10, 30, [5, 6]), 1);
});

test('Asia Mode scales simultaneous modifiers to 3 at 5 perfects or score >= 50, and 4 at 8 perfects', () => {
  assert.equal(computeAsiaMaxModifiersForCombo(0, 0), 2);
  assert.equal(computeAsiaMaxModifiersForCombo(4, 49), 2);
  assert.equal(computeAsiaMaxModifiersForCombo(0, 50), 3);
  assert.equal(computeAsiaMaxModifiersForCombo(2, 75), 3);
  assert.equal(computeAsiaMaxModifiersForCombo(5, 10), 3);
  assert.equal(computeAsiaMaxModifiersForCombo(7, 10), 3);
  assert.equal(computeAsiaMaxModifiersForCombo(8, 10), 4);
  assert.equal(computeAsiaMaxModifiersForCombo(8, 60), 4);

  const rng = mulberry32(99);
  const director = createAsiaDirector();
  for (let i = 0; i < 40; i++) {
    const mods3 = drawNextAsiaModifiers(director, { blockIndex: 10 + i, combo: 5, score: 15, rng });
    assert.equal(mods3.length, 3, `expected 3 mods at combo=5, got [${mods3.join(',')}]`);
    assert.equal(new Set(mods3).size, 3);
  }
  const director50 = createAsiaDirector();
  for (let i = 0; i < 40; i++) {
    const mods50 = drawNextAsiaModifiers(director50, { blockIndex: 55 + i, combo: 0, score: 50, rng });
    assert.equal(mods50.length, 3, `expected 3 mods at score=50, got [${mods50.join(',')}]`);
    assert.equal(new Set(mods50).size, 3);
  }
  const director4 = createAsiaDirector();
  for (let i = 0; i < 40; i++) {
    const mods4 = drawNextAsiaModifiers(director4, { blockIndex: 10 + i, combo: 8, score: 60, rng });
    assert.equal(mods4.length, 4, `expected 4 mods at combo=8, got [${mods4.join(',')}]`);
    assert.equal(new Set(mods4).size, 4);
  }

  // Modifier 4 is allowed to spawn at score 0 again (unfair base-shatter loss)
  const directorZero = createAsiaDirector();
  let sawMod4AtZero = false;
  for (let i = 0; i < 100; i++) {
    const modsZero = drawNextAsiaModifiers(directorZero, { blockIndex: 10 + i, score: 0, rng });
    if (modsZero.includes(4)) sawMod4AtZero = true;
  }
  assert.equal(sawMod4AtZero, true, 'Modifier 4 should be able to spawn at score 0');
  assert.equal(penalizeAsiaScore(0, true, 50), -1);

  // Modifier 6 alone (or with non-5 modifiers) now produces a slippery block
  const base = createBaseBlock(10, true);
  const slipWithSpin = createNextActiveBlock(base, false, -1, {
    asiaMode: true,
    asiaModifiers: [6, 10],
  });
  assert.equal(slipWithSpin.isSlippery, true);
});

test('Modifier 1 afterPass mode glides past pillar once and turns back before triggering hesitation', () => {
  const base = createBaseBlock(0, true);
  const block = createNextActiveBlock(base, false, -1, { asiaMode: true, asiaModifiers: [1] });
  block.cx = -(base.width + block.width) * 0.5;
  block.direction = 1;

  const motion = createAsiaMotionState([1], () => 0.9); // >= 0.5 selects afterPass
  assert.equal(motion.triggerMode, 'afterPass');
  assert.equal(motion.hasPassedOnce, false);
  motion.hesitateEnabled = true;
  motion.hesitatesRemaining = 1;
  motion.hesitateDuration = 0.45;

  // Step through the leading edge on pass 1: must NOT hesitate or wrap yet
  let sawHesitateBeforeReturn = false;
  let passedOnce = false;
  for (let i = 0; i < 120; i++) {
    const res = stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.025, () => 0.1);
    if (!passedOnce && res.hesitating) {
      sawHesitateBeforeReturn = true;
    }
    if (motion.hasPassedOnce) {
      passedOnce = true;
      break;
    }
  }
  assert.equal(sawHesitateBeforeReturn, false, 'must glide cleanly past pillar on first pass');
  assert.equal(passedOnce, true, 'must unlock tricks after crossing and turning back');

  // Now on the return pass, hesitation triggers normally
  let hesitatedOnReturn = false;
  for (let i = 0; i < 100; i++) {
    const res = stepAsiaBlockMotion(block, 0, 0, base.width, base.depth, motion, 0.025, () => 0.5);
    if (res.hesitating) {
      hesitatedOnReturn = true;
      break;
    }
  }
  assert.equal(hesitatedOnReturn, true, 'expected hesitation to fire on the return pass');
});

test('computeTestBoostScore stops cleanly at Asia test milestones', () => {
  assert.equal(computeTestBoostScore(0, true, 50).nextScore, 10);
  assert.equal(computeTestBoostScore(10, true, 50).nextScore, 20);
  assert.equal(computeTestBoostScore(20, true, 50).nextScore, 29);
  assert.equal(computeTestBoostScore(29, true, 50).nextScore, 29.99999);
  assert.equal(computeTestBoostScore(29.99999, true, 50).nextScore, 30);
  assert.equal(computeTestBoostScore(30, true, 50).nextScore, 40);
  assert.equal(computeTestBoostScore(40, true, 50).nextScore, 49);
  assert.equal(computeTestBoostScore(49, true, 50).nextScore, 50);
  assert.equal(computeTestBoostScore(50, true, 100).nextScore, 60);
  assert.equal(computeTestBoostScore(95, true, 100).nextScore, 100);
});
