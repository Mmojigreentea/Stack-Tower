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
  GAME_CONFIG,
  computeGameOverCamera,
  computeOrthoFrustum,
  computeParticleCountForCut,
  computeResetDuration,
  computeResetSlabPose,
  computeSpeedForLevel,
  computeSwingRadius,
  createBaseBlock,
  createInitialStreak,
  createNextActiveBlock,
  initOverhangBody,
  resolvePlacement,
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
