import type { AtmosphereStage, SampledAtmosphere, UiThemeVars } from './types';

/** Number of stacked levels to glide smoothly from one atmospheric mood to the next. */
export const BLOCKS_PER_STAGE = 7;

/**
 * Eight cyclic architectural atmospheres blending seamlessly as the tower grows:
 * Dawn → Blossom → Amber Sunset → Sage → Celadon Jade → Cobalt Twilight → Velvet Dusk → Aurora → Dawn.
 */
export const ATMOSPHERE_STAGES: AtmosphereStage[] = [
  // 0: Bình minh — cerulean sky-blue to crisp mist
  {
    blockHue: 198,
    blockSat: 0.72,
    blockLight: 0.56,
    skyTop: [228, 0.48, 0.45],
    skyMid: [210, 0.5, 0.65],
    skyLow: [188, 0.44, 0.84],
    sunColor: [204, 0.42, 0.96],
    sunStrength: 0.48,
    fogColor: [190, 0.42, 0.82],
    keyColor: [34, 0.95, 0.95],
    keyIntensity: 1.55,
    hemiSky: [214, 0.86, 0.92],
    hemiGround: [224, 0.28, 0.34],
    hemiIntensity: 0.58,
    rimColor: [216, 0.9, 0.88],
    rimIntensity: 0.42,
    pedestalStone: [222, 0.22, 0.32],
    pedestalTrim: [218, 0.38, 0.9],
    sparkleTint: [210, 0.3, 0.99],
    darkness: 0.0,
    uiAccent: [226, 0.44, 0.22],
  },
  // 1: Hoa anh đào — lavender to soft rose-blush
  {
    blockHue: 286,
    blockSat: 0.66,
    blockLight: 0.58,
    skyTop: [268, 0.42, 0.44],
    skyMid: [298, 0.42, 0.64],
    skyLow: [332, 0.48, 0.82],
    sunColor: [345, 0.6, 0.96],
    sunStrength: 0.46,
    fogColor: [330, 0.44, 0.8],
    keyColor: [28, 0.95, 0.94],
    keyIntensity: 1.56,
    hemiSky: [305, 0.72, 0.92],
    hemiGround: [272, 0.24, 0.32],
    hemiIntensity: 0.56,
    rimColor: [330, 0.86, 0.88],
    rimIntensity: 0.46,
    pedestalStone: [276, 0.2, 0.31],
    pedestalTrim: [324, 0.42, 0.9],
    sparkleTint: [330, 0.35, 0.98],
    darkness: 0.06,
    uiAccent: [288, 0.4, 0.22],
  },
  // 2: Hổ phách — coral-apricot sunset to warm honey
  {
    blockHue: 18,
    blockSat: 0.76,
    blockLight: 0.56,
    skyTop: [4, 0.44, 0.42],
    skyMid: [24, 0.52, 0.64],
    skyLow: [42, 0.56, 0.84],
    sunColor: [44, 0.88, 0.96],
    sunStrength: 0.54,
    fogColor: [40, 0.52, 0.82],
    keyColor: [38, 0.98, 0.94],
    keyIntensity: 1.62,
    hemiSky: [34, 0.88, 0.92],
    hemiGround: [18, 0.26, 0.3],
    hemiIntensity: 0.56,
    rimColor: [38, 0.92, 0.86],
    rimIntensity: 0.44,
    pedestalStone: [18, 0.18, 0.28],
    pedestalTrim: [38, 0.52, 0.88],
    sparkleTint: [42, 0.8, 0.96],
    darkness: 0.08,
    uiAccent: [16, 0.5, 0.2],
  },
  // 3: Thảo mộc — warm sunlit gold into crisp sage-moss
  {
    blockHue: 96,
    blockSat: 0.52,
    blockLight: 0.52,
    skyTop: [128, 0.3, 0.42],
    skyMid: [104, 0.32, 0.64],
    skyLow: [68, 0.34, 0.83],
    sunColor: [56, 0.65, 0.96],
    sunStrength: 0.48,
    fogColor: [76, 0.3, 0.81],
    keyColor: [42, 0.9, 0.95],
    keyIntensity: 1.54,
    hemiSky: [92, 0.62, 0.92],
    hemiGround: [128, 0.22, 0.28],
    hemiIntensity: 0.58,
    rimColor: [96, 0.72, 0.86],
    rimIntensity: 0.4,
    pedestalStone: [132, 0.16, 0.28],
    pedestalTrim: [84, 0.3, 0.88],
    sparkleTint: [64, 0.55, 0.97],
    darkness: 0.04,
    uiAccent: [132, 0.36, 0.2],
  },
  // 4: Ngọc bích — sea-glass mint to serene celadon teal
  {
    blockHue: 164,
    blockSat: 0.62,
    blockLight: 0.5,
    skyTop: [186, 0.38, 0.41],
    skyMid: [168, 0.4, 0.62],
    skyLow: [152, 0.36, 0.82],
    sunColor: [158, 0.45, 0.96],
    sunStrength: 0.48,
    fogColor: [156, 0.34, 0.8],
    keyColor: [36, 0.86, 0.96],
    keyIntensity: 1.55,
    hemiSky: [168, 0.74, 0.92],
    hemiGround: [182, 0.24, 0.26],
    hemiIntensity: 0.58,
    rimColor: [170, 0.8, 0.86],
    rimIntensity: 0.42,
    pedestalStone: [182, 0.18, 0.26],
    pedestalTrim: [168, 0.34, 0.88],
    sparkleTint: [166, 0.45, 0.98],
    darkness: 0.08,
    uiAccent: [178, 0.46, 0.18],
  },
  // 5: Hoàng hôn biển — deep cobalt dusk descending
  {
    blockHue: 222,
    blockSat: 0.7,
    blockLight: 0.54,
    skyTop: [236, 0.46, 0.22],
    skyMid: [224, 0.48, 0.36],
    skyLow: [204, 0.44, 0.54],
    sunColor: [208, 0.72, 0.82],
    sunStrength: 0.36,
    fogColor: [208, 0.42, 0.52],
    keyColor: [34, 0.88, 0.92],
    keyIntensity: 1.62,
    hemiSky: [218, 0.82, 0.8],
    hemiGround: [236, 0.32, 0.2],
    hemiIntensity: 0.54,
    rimColor: [202, 0.9, 0.8],
    rimIntensity: 0.54,
    pedestalStone: [230, 0.26, 0.21],
    pedestalTrim: [212, 0.5, 0.84],
    sparkleTint: [204, 0.75, 0.94],
    darkness: 0.72,
    uiAccent: [208, 0.78, 0.78],
  },
  // 6: Chạng vạng — velvet indigo-plum with warm rose-gold horizon
  {
    blockHue: 306,
    blockSat: 0.66,
    blockLight: 0.56,
    skyTop: [256, 0.42, 0.15],
    skyMid: [284, 0.38, 0.26],
    skyLow: [322, 0.42, 0.42],
    sunColor: [28, 0.72, 0.76],
    sunStrength: 0.34,
    fogColor: [318, 0.4, 0.4],
    keyColor: [30, 0.96, 0.91],
    keyIntensity: 1.66,
    hemiSky: [236, 0.66, 0.8],
    hemiGround: [262, 0.3, 0.18],
    hemiIntensity: 0.5,
    rimColor: [326, 0.82, 0.82],
    rimIntensity: 0.62,
    pedestalStone: [256, 0.28, 0.19],
    pedestalTrim: [332, 0.46, 0.85],
    sparkleTint: [38, 0.92, 0.92],
    darkness: 1.0,
    uiAccent: [34, 0.88, 0.82],
  },
  // 7: Cực quang — soft sapphire twilight lifting smoothly back toward dawn
  {
    blockHue: 252,
    blockSat: 0.68,
    blockLight: 0.56,
    skyTop: [238, 0.44, 0.3],
    skyMid: [228, 0.46, 0.48],
    skyLow: [202, 0.46, 0.68],
    sunColor: [188, 0.68, 0.88],
    sunStrength: 0.4,
    fogColor: [204, 0.44, 0.66],
    keyColor: [36, 0.9, 0.94],
    keyIntensity: 1.58,
    hemiSky: [220, 0.8, 0.88],
    hemiGround: [238, 0.28, 0.26],
    hemiIntensity: 0.56,
    rimColor: [186, 0.84, 0.84],
    rimIntensity: 0.5,
    pedestalStone: [232, 0.24, 0.26],
    pedestalTrim: [198, 0.48, 0.88],
    sparkleTint: [192, 0.65, 0.96],
    darkness: 0.38,
    uiAccent: [226, 0.48, 0.28],
  },
];

/**
 * Dramatic final-boss atmosphere progression for Asia Mode:
 * Blood Moon → Molten Ember → Obsidian Plum → Imperial Crimson → Blood Moon.
 */
export const BOSS_ATMOSPHERE_STAGES: AtmosphereStage[] = [
  // 0: Huyết nguyệt — obsidian zenith bleeding into deep crimson-amber horizon
  {
    blockHue: 356,
    blockSat: 0.72,
    blockLight: 0.5,
    skyTop: [348, 0.46, 0.13],
    skyMid: [354, 0.54, 0.26],
    skyLow: [16, 0.62, 0.42],
    sunColor: [36, 0.94, 0.72],
    sunStrength: 0.52,
    fogColor: [10, 0.52, 0.38],
    keyColor: [34, 0.96, 0.9],
    keyIntensity: 1.72,
    hemiSky: [12, 0.72, 0.72],
    hemiGround: [342, 0.42, 0.15],
    hemiIntensity: 0.52,
    rimColor: [40, 0.95, 0.76],
    rimIntensity: 0.72,
    pedestalStone: [346, 0.24, 0.16],
    pedestalTrim: [38, 0.78, 0.7],
    sparkleTint: [42, 0.96, 0.82],
    darkness: 0.94,
    uiAccent: [356, 0.78, 0.56],
  },
  // 1: Lò rèn hoàng kim — dark bronze sky to molten gold fire
  {
    blockHue: 28,
    blockSat: 0.84,
    blockLight: 0.52,
    skyTop: [12, 0.42, 0.14],
    skyMid: [22, 0.58, 0.29],
    skyLow: [40, 0.68, 0.48],
    sunColor: [48, 0.98, 0.78],
    sunStrength: 0.58,
    fogColor: [34, 0.58, 0.42],
    keyColor: [42, 0.98, 0.92],
    keyIntensity: 1.76,
    hemiSky: [38, 0.82, 0.78],
    hemiGround: [12, 0.38, 0.14],
    hemiIntensity: 0.5,
    rimColor: [14, 0.92, 0.72],
    rimIntensity: 0.68,
    pedestalStone: [18, 0.22, 0.17],
    pedestalTrim: [44, 0.84, 0.74],
    sparkleTint: [46, 0.98, 0.86],
    darkness: 0.88,
    uiAccent: [24, 0.86, 0.54],
  },
  // 2: Hắc tử — void indigo-violet crashing into magenta neon-ember
  {
    blockHue: 320,
    blockSat: 0.74,
    blockLight: 0.52,
    skyTop: [272, 0.48, 0.12],
    skyMid: [298, 0.46, 0.24],
    skyLow: [336, 0.56, 0.4],
    sunColor: [350, 0.9, 0.72],
    sunStrength: 0.48,
    fogColor: [330, 0.48, 0.36],
    keyColor: [32, 0.94, 0.9],
    keyIntensity: 1.7,
    hemiSky: [306, 0.72, 0.76],
    hemiGround: [270, 0.42, 0.14],
    hemiIntensity: 0.52,
    rimColor: [350, 0.94, 0.78],
    rimIntensity: 0.7,
    pedestalStone: [278, 0.26, 0.15],
    pedestalTrim: [340, 0.74, 0.76],
    sparkleTint: [22, 0.95, 0.86],
    darkness: 0.96,
    uiAccent: [338, 0.82, 0.6],
  },
  // 3: Chu sa đêm — deep slate-crimson returning cleanly into blood moon
  {
    blockHue: 340,
    blockSat: 0.78,
    blockLight: 0.5,
    skyTop: [355, 0.4, 0.13],
    skyMid: [4, 0.52, 0.27],
    skyLow: [22, 0.6, 0.44],
    sunColor: [40, 0.92, 0.76],
    sunStrength: 0.5,
    fogColor: [18, 0.5, 0.39],
    keyColor: [38, 0.94, 0.92],
    keyIntensity: 1.72,
    hemiSky: [18, 0.74, 0.74],
    hemiGround: [350, 0.38, 0.15],
    hemiIntensity: 0.52,
    rimColor: [44, 0.92, 0.78],
    rimIntensity: 0.68,
    pedestalStone: [352, 0.22, 0.16],
    pedestalTrim: [40, 0.8, 0.72],
    sparkleTint: [44, 0.96, 0.84],
    darkness: 0.92,
    uiAccent: [4, 0.82, 0.56],
  },
];

export function normalizeHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

export function hueToUnit(hue: number): number {
  return normalizeHue(hue) / 360;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Interpolates along the shortest circular arc between two hue angles in degrees. */
export function lerpHue(a: number, b: number, t: number): number {
  const diff = ((b - a + 540) % 360) - 180;
  return normalizeHue(a + diff * t);
}

function lerpHsl(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
  out: [number, number, number],
): [number, number, number] {
  out[0] = lerpHue(a[0], b[0], t);
  out[1] = lerp(a[1], b[1], t);
  out[2] = lerp(a[2], b[2], t);
  return out;
}

export function createSampledAtmosphere(): SampledAtmosphere {
  return {
    blockHue: 198,
    blockSat: 0.72,
    blockLight: 0.56,
    skyTop: [0, 0, 0],
    skyMid: [0, 0, 0],
    skyLow: [0, 0, 0],
    sunColor: [0, 0, 0],
    sunStrength: 0.48,
    fogColor: [0, 0, 0],
    keyColor: [0, 0, 0],
    keyIntensity: 1.55,
    hemiSky: [0, 0, 0],
    hemiGround: [0, 0, 0],
    hemiIntensity: 0.58,
    rimColor: [0, 0, 0],
    rimIntensity: 0.42,
    pedestalStone: [0, 0, 0],
    pedestalTrim: [0, 0, 0],
    sparkleTint: [0, 0, 0],
    darkness: 0,
    uiAccent: [0, 0, 0],
  };
}

/**
 * Samples the continuous, seamlessly blended atmosphere for any floating-point stack level.
 * Uses linear hue progression between stages for slabs so every tier steps smoothly,
 * and smoothstep ease for sky/lighting/UI mood transitions.
 */
export function sampleAtmosphere(
  level: number,
  out: SampledAtmosphere = createSampledAtmosphere(),
  bossMode = false,
): SampledAtmosphere {
  const stages = bossMode ? BOSS_ATMOSPHERE_STAGES : ATMOSPHERE_STAGES;
  const count = stages.length;
  const safeLevel = Math.max(0, level);
  const pos = safeLevel / BLOCKS_PER_STAGE;
  const idxA = Math.floor(pos) % count;
  const idxB = (idxA + 1) % count;
  const frac = pos - Math.floor(pos);
  const ease = smoothstep01(frac);

  const a = stages[idxA];
  const b = stages[idxB];

  // Keep slab hue stepping steady (linear) between stages so adjacent blocks are evenly differentiated
  out.blockHue = lerpHue(a.blockHue, b.blockHue, frac);
  out.blockSat = lerp(a.blockSat, b.blockSat, ease);
  out.blockLight = lerp(a.blockLight, b.blockLight, ease);

  lerpHsl(a.skyTop, b.skyTop, ease, out.skyTop);
  lerpHsl(a.skyMid, b.skyMid, ease, out.skyMid);
  lerpHsl(a.skyLow, b.skyLow, ease, out.skyLow);
  lerpHsl(a.sunColor, b.sunColor, ease, out.sunColor);
  out.sunStrength = lerp(a.sunStrength, b.sunStrength, ease);
  lerpHsl(a.fogColor, b.fogColor, ease, out.fogColor);
  lerpHsl(a.keyColor, b.keyColor, ease, out.keyColor);
  out.keyIntensity = lerp(a.keyIntensity, b.keyIntensity, ease);
  lerpHsl(a.hemiSky, b.hemiSky, ease, out.hemiSky);
  lerpHsl(a.hemiGround, b.hemiGround, ease, out.hemiGround);
  out.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, ease);
  lerpHsl(a.rimColor, b.rimColor, ease, out.rimColor);
  out.rimIntensity = lerp(a.rimIntensity, b.rimIntensity, ease);
  lerpHsl(a.pedestalStone, b.pedestalStone, ease, out.pedestalStone);
  lerpHsl(a.pedestalTrim, b.pedestalTrim, ease, out.pedestalTrim);
  lerpHsl(a.sparkleTint, b.sparkleTint, ease, out.sparkleTint);
  out.darkness = lerp(a.darkness, b.darkness, ease);
  lerpHsl(a.uiAccent, b.uiAccent, ease, out.uiAccent);

  return out;
}

function fmtHsl(h: number, s: number, l: number, a = 1): string {
  const hd = Math.round(normalizeHue(h));
  const sp = Math.round(s * 100);
  const lp = Math.round(l * 100);
  return a < 0.999 ? `hsl(${hd} ${sp}% ${lp}% / ${a.toFixed(2)})` : `hsl(${hd} ${sp}% ${lp}%)`;
}

/**
 * Computes harmonized CSS variables so the modal, CTA, and button surfaces
 * morph continuously from luminous tinted ivory (day) to deep velvet twilight (dusk).
 */
export function buildUiThemeVars(atmo: SampledAtmosphere): UiThemeVars {
  const d = atmo.darkness;
  const h = atmo.uiAccent[0];
  const skyH = atmo.skyTop[0];

  // Snap foreground ink/fill contrast cleanly through the midpoint so text always stays WCAG AA (>= 4.5:1)
  const useDarkCard = d >= 0.52;
  const cardBg = useDarkCard
    ? fmtHsl(skyH, lerp(0.28, 0.34, d), lerp(0.19, 0.14, d), 0.96)
    : fmtHsl(atmo.skyLow[0], lerp(0.24, 0.18, d), lerp(0.985, 0.965, d), 0.97);
  const cardInk = useDarkCard ? fmtHsl(atmo.sparkleTint[0], 0.25, 0.96) : fmtHsl(h, 0.34, 0.15);
  const cardMuted = useDarkCard ? fmtHsl(skyH, 0.22, 0.74) : fmtHsl(h, 0.16, 0.42);
  const cardBorder = useDarkCard
    ? fmtHsl(skyH, 0.28, 0.3, 0.75)
    : fmtHsl(h, 0.2, 0.86, 0.9);

  const btnBg = useDarkCard ? fmtHsl(atmo.sparkleTint[0], 0.72, 0.86) : fmtHsl(h, 0.42, 0.2);
  const btnInk = useDarkCard ? fmtHsl(skyH, 0.4, 0.13) : fmtHsl(0, 0, 0.99);
  const btnSecBg = useDarkCard
    ? fmtHsl(skyH, 0.26, 0.26)
    : fmtHsl(atmo.skyLow[0], 0.26, 0.91);
  const btnSecInk = useDarkCard ? fmtHsl(skyH, 0.2, 0.92) : fmtHsl(h, 0.28, 0.2);

  const ctaBg = fmtHsl(atmo.sparkleTint[0], lerp(0.08, 0.35, d), lerp(0.995, 0.96, d));
  const ctaInk = fmtHsl(h, 0.52, 0.22);
  const utilityBg = fmtHsl(skyH, 0.34, useDarkCard ? 0.08 : 0.14, useDarkCard ? 0.42 : 0.28);
  const scrim = fmtHsl(skyH, 0.38, useDarkCard ? 0.06 : 0.12, useDarkCard ? 0.46 : 0.3);
  const gameoverVeil = useDarkCard
    ? fmtHsl(skyH, 0.36, 0.1, lerp(0.22, 0.32, d))
    : fmtHsl(atmo.skyLow[0], 0.32, 0.96, 0.16);

  return {
    '--ui-card-bg': cardBg,
    '--ui-card-ink': cardInk,
    '--ui-card-muted': cardMuted,
    '--ui-card-border': cardBorder,
    '--ui-btn-bg': btnBg,
    '--ui-btn-ink': btnInk,
    '--ui-btn-sec-bg': btnSecBg,
    '--ui-btn-sec-ink': btnSecInk,
    '--ui-cta-bg': ctaBg,
    '--ui-cta-ink': ctaInk,
    '--ui-utility-bg': utilityBg,
    '--ui-scrim': scrim,
    '--ui-gameover-veil': gameoverVeil,
  };
}
