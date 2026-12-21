export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';

export type Axis = 'x' | 'z';

/**
 * 1: edge hesitate, reverse retreat & rapid snake-wrap, 2: moving tower, 3: rotated camera orientation,
 * 4: cursed shatter, 5: hyper speed, 6: slippery surface (paired w/ 5),
 * 7: vanishing ghost block, 8: random color strobe, 9: continuous screen shake,
 * 10: fast spinning block, 11: standalone Grade-12 math exam on final stack 29,99999 -> 30,
 * 12: troll score ladders (29 -> 30 & 49 -> 50 fake victory -> 100 true victory)
 */
export type AsiaModifierId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type CameraShiftSlot = 'center' | 'left' | 'top' | 'right';

export interface AsiaMotionState {
  triggerMode: 'immediate' | 'afterPass';
  hasPassedOnce: boolean;
  crossedCenter: boolean;
  hesitateEnabled: boolean;
  hesitateTriggered: boolean;
  hesitatesRemaining: number;
  hesitateTimer: number;
  hesitateDuration: number;
  retreatTimer: number;
  retreatDuration: number;
  postHesitateWraps: number;
  wrapEnabled: boolean;
  wrapsRemaining: number;
  wrapCooldown: number;
  wrapAxisFlipChance: number;
}

export interface AsiaDirectorState {
  consecutiveCounts: Record<AsiaModifierId, number>;
  turnIndex: number;
}

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export interface AtmosphereStage {
  blockHue: number;
  blockSat: number;
  blockLight: number;
  skyTop: [number, number, number]; // HSL: [deg, 0..1, 0..1]
  skyMid: [number, number, number];
  skyLow: [number, number, number];
  sunColor: [number, number, number];
  sunStrength: number;
  fogColor: [number, number, number];
  keyColor: [number, number, number];
  keyIntensity: number;
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  rimColor: [number, number, number];
  rimIntensity: number;
  pedestalStone: [number, number, number];
  pedestalTrim: [number, number, number];
  sparkleTint: [number, number, number];
  /** 0 = bright airy daytime UI, 1 = deep velvet dusk UI */
  darkness: number;
  uiAccent: [number, number, number];
}

export interface SampledAtmosphere {
  blockHue: number;
  blockSat: number;
  blockLight: number;
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  skyLow: [number, number, number];
  sunColor: [number, number, number];
  sunStrength: number;
  fogColor: [number, number, number];
  keyColor: [number, number, number];
  keyIntensity: number;
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  rimColor: [number, number, number];
  rimIntensity: number;
  pedestalStone: [number, number, number];
  pedestalTrim: [number, number, number];
  sparkleTint: [number, number, number];
  darkness: number;
  uiAccent: [number, number, number];
}

export interface UiThemeVars {
  '--ui-card-bg': string;
  '--ui-card-ink': string;
  '--ui-card-muted': string;
  '--ui-card-border': string;
  '--ui-btn-bg': string;
  '--ui-btn-ink': string;
  '--ui-btn-sec-bg': string;
  '--ui-btn-sec-ink': string;
  '--ui-cta-bg': string;
  '--ui-cta-ink': string;
  '--ui-utility-bg': string;
  '--ui-scrim': string;
  '--ui-gameover-veil': string;
}

export interface BlockSpec {
  index: number;
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
  depth: number;
  hue: number;
  sat: number;
  light: number;
}

export interface ActiveBlockSpec extends BlockSpec {
  axis: Axis;
  direction: 1 | -1;
  swingCenter: number;
  swingRadius: number;
  speed: number;
  isFullRestore: boolean;
  isCursed?: boolean;
  isSlippery?: boolean;
  isVanishing?: boolean;
  asiaModifiers?: AsiaModifierId[];
}

export interface OverhangSpec {
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
  depth: number;
  axis: Axis;
  sign: 1 | -1;
  hue: number;
  sat: number;
  light: number;
}

export interface OverhangBody {
  active: boolean;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  wx: number;
  wy: number;
  wz: number;
  age: number;
  maxAge: number;
  hue: number;
  sat: number;
  light: number;
  /** Remaining horizontal slide duration (seconds) before gravity & tumble engage (Mod 6). */
  slideTime?: number;
  slideAxis?: Axis;
  slideSign?: 1 | -1;
}

export interface SeamLine {
  axis: Axis;
  coord: number;
  minCross: number;
  maxCross: number;
  y: number;
  sign: 1 | -1;
}

export interface StreakState {
  streakPips: number;
  combo: number;
  fullRestoreArmed: boolean;
}

export type PlacementOutcome = 'perfect' | 'restore' | 'sliced' | 'missed' | 'cursed' | 'slipped' | 'vanished';

export interface PlacementResult {
  outcome: PlacementOutcome;
  placed: BlockSpec | null;
  overhang: OverhangSpec | null;
  seam: SeamLine | null;
  overlapRatio: number;
  cutAreaRatio: number;
  nextStreak: StreakState;
}

export type CalloutKind = 'perfect' | 'restore' | 'cursed' | 'slip';

export interface CalloutEvent {
  id: number;
  kind: CalloutKind;
  combo: number;
}

export interface ResetSlabPose {
  visible: boolean;
  cy: number;
  scaleY: number;
  scaleXZ: number;
  flash: number;
}

export interface CelebrationState {
  kind: 'troll50' | 'victory100';
  step: 1 | 2 | 3;
}

export interface MathQuizSummary {
  id: number;
  title: string;
  prompt: string;
  answerUnit?: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  endScore: number;
  streakPips: number;
  combo: number;
  nextIsRestore: boolean;
  callout: CalloutEvent | null;
  webglError: boolean;
  asiaMode: boolean;
  asiaGoal: 50 | 100;
  mathQuiz: MathQuizSummary | null;
  celebration: CelebrationState | null;
}
