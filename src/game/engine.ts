import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildUiThemeVars,
  createSampledAtmosphere,
  hueToUnit,
  sampleAtmosphere,
} from './palettes';
import { ParticleSystem } from './particles';
import { ArchitecturalPedestal } from './pedestal';
import { ShockwaveRingPool } from './rings';
import { DissolveVeil, SkyBackdrop } from './skyAndVeil';
import { createSlabMaterial, type SlabMaterialUniforms } from './slabMaterial';
import {
  isMathAnswerCorrect,
  parseNumericMathAnswer,
  pickRandomMathQuestion,
  type MathQuestion,
} from './mathQuestions';
import {
  GAME_CONFIG,
  advanceAsiaScore,
  clamp,
  computeGameOverCamera,
  computeOrthoFrustum,
  computeParticleCountForCut,
  computeResetDuration,
  computeResetSlabPose,
  computeTowerOffset,
  computeAsiaNormalSpeedMultiplier,
  createAsiaDirector,
  createAsiaMotionState,
  createBaseBlock,
  createInitialStreak,
  createNextActiveBlock,
  drawNextAsiaModifiers,
  easeInOutCubic,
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
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  ActiveBlockSpec,
  AsiaDirectorState,
  AsiaModifierId,
  AsiaMotionState,
  BlockSpec,
  CalloutEvent,
  CameraShiftSlot,
  CelebrationState,
  GamePhase,
  HudSnapshot,
  OverhangBody,
  SampledAtmosphere,
  StreakState,
} from './types';

const OVERHANG_POOL_SIZE = 28;
const CAMERA_ISO_DIST = 46;
const CAMERA_ISO_ELEV = 42;
const TITLE_ATMO_LEVEL = 0.4;
const BASE_ORBIT_ANGLE = Math.PI * 0.25;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _colorAlt = new THREE.Color();
const _lookTarget = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _hslOut = { h: 0, s: 0, l: 0 };

/**
 * Interpolates two HSL tuples in sRGB space so cool cyan/blue (188-228°)
 * glides through velvet twilight mauve/rose into Boss crimson/ember (348-16°)
 * instead of passing through muddy olive green on the short circular hue arc.
 */
function blendHsl(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
  out: [number, number, number],
): void {
  _cA.setHSL(hueToUnit(a[0]), a[1], a[2], THREE.SRGBColorSpace);
  _cB.setHSL(hueToUnit(b[0]), b[1], b[2], THREE.SRGBColorSpace);
  _cA.lerp(_cB, t);
  _cA.getHSL(_hslOut, THREE.SRGBColorSpace);
  out[0] = _hslOut.h * 360;
  out[1] = _hslOut.s;
  out[2] = _hslOut.l;
}

function blendAtmosphere(
  a: SampledAtmosphere,
  b: SampledAtmosphere,
  t: number,
  out: SampledAtmosphere,
): SampledAtmosphere {
  _cA.setHSL(hueToUnit(a.blockHue), a.blockSat, a.blockLight, THREE.SRGBColorSpace);
  _cB.setHSL(hueToUnit(b.blockHue), b.blockSat, b.blockLight, THREE.SRGBColorSpace);
  _cA.lerp(_cB, t);
  _cA.getHSL(_hslOut, THREE.SRGBColorSpace);
  out.blockHue = _hslOut.h * 360;
  out.blockSat = _hslOut.s;
  out.blockLight = _hslOut.l;

  blendHsl(a.skyTop, b.skyTop, t, out.skyTop);
  blendHsl(a.skyMid, b.skyMid, t, out.skyMid);
  blendHsl(a.skyLow, b.skyLow, t, out.skyLow);
  blendHsl(a.sunColor, b.sunColor, t, out.sunColor);
  out.sunStrength = a.sunStrength + (b.sunStrength - a.sunStrength) * t;
  blendHsl(a.fogColor, b.fogColor, t, out.fogColor);
  blendHsl(a.keyColor, b.keyColor, t, out.keyColor);
  out.keyIntensity = a.keyIntensity + (b.keyIntensity - a.keyIntensity) * t;
  blendHsl(a.hemiSky, b.hemiSky, t, out.hemiSky);
  blendHsl(a.hemiGround, b.hemiGround, t, out.hemiGround);
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
  blendHsl(a.rimColor, b.rimColor, t, out.rimColor);
  out.rimIntensity = a.rimIntensity + (b.rimIntensity - a.rimIntensity) * t;
  blendHsl(a.pedestalStone, b.pedestalStone, t, out.pedestalStone);
  blendHsl(a.pedestalTrim, b.pedestalTrim, t, out.pedestalTrim);
  blendHsl(a.sparkleTint, b.sparkleTint, t, out.sparkleTint);
  out.darkness = a.darkness + (b.darkness - a.darkness) * t;
  blendHsl(a.uiAccent, b.uiAccent, t, out.uiAccent);
  return out;
}

interface PlacedAnim {
  scaleY: number;
  velY: number;
  scaleXZ: number;
  velXZ: number;
  flash: number;
  dirty: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class StackTowerEngine {
  private readonly mountEl: HTMLElement;
  private readonly onHudChange: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private readonly reducedMotion: boolean;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private fog!: THREE.Fog;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;

  private textures!: ProceduralTextureSet;
  private sky!: SkyBackdrop;
  private veil!: DissolveVeil;
  private towerGroup!: THREE.Group;
  private pedestal!: ArchitecturalPedestal;
  private particles!: ParticleSystem;
  private rings!: ShockwaveRingPool;

  private unitBoxGeo!: THREE.BoxGeometry;
  private placedMesh!: THREE.InstancedMesh;
  private placedFlashAttr!: THREE.InstancedBufferAttribute;
  private placedFlashArray!: Float32Array;
  private placedMat!: THREE.MeshStandardMaterial;

  private activeMesh!: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  private activeMat!: THREE.MeshStandardMaterial;
  private activeUniforms!: SlabMaterialUniforms;
  private activeFade = 1;

  private guideMesh!: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  private guideGeo!: THREE.EdgesGeometry;
  private guideMat!: THREE.LineBasicMaterial;

  private overhangMesh!: THREE.InstancedMesh;
  private overhangMat!: THREE.MeshStandardMaterial;
  private readonly overhangBodies: OverhangBody[] = [];
  private overhangCursor = 0;

  private readonly sampledAtmo: SampledAtmosphere = createSampledAtmosphere();
  private readonly sampledBossAtmo: SampledAtmosphere = createSampledAtmosphere();
  private readonly blendedAtmo: SampledAtmosphere = createSampledAtmosphere();
  private readonly lastUiVars = new Map<string, string>();
  private lastBgHex = '';
  private visualLevel = TITLE_ATMO_LEVEL;
  private targetLevel = TITLE_ATMO_LEVEL;
  private asiaMode = false;
  private bossBlend = 0;

  private phase: GamePhase = 'title';
  private blocks: BlockSpec[] = [];
  private blockAnims: PlacedAnim[] = [];
  private activeBlock: ActiveBlockSpec | null = null;
  private activeBlockElapsed = 0;
  private streak: StreakState = createInitialStreak();
  private score = 0;
  private endScore = 0;
  private callout: CalloutEvent | null = null;
  private calloutSeq = 0;
  private webglError = false;

  private asiaDirector: AsiaDirectorState = createAsiaDirector();
  private activeModifiers: AsiaModifierId[] = [];
  private asiaMotion: AsiaMotionState = createAsiaMotionState([]);
  private towerOffsetX = 0;
  private towerOffsetZ = 0;
  private towerPhase = 0;
  private towerSpeedRatio = 0.8;
  private cameraShiftSlot: CameraShiftSlot = 'center';
  private camRoll = 0;
  private targetCamRoll = 0;
  private activeSpinAngle = 0;
  private strobeTimer = 0;
  private strobeWasActive = false;
  private lastStrobeHue = 0;

  private asiaGoal: 50 | 100 = 50;
  private stacksSinceMath = 0;
  private lastMathQuestionId: number | undefined = undefined;
  private activeMathQuiz: MathQuestion | null = null;
  private celebration: CelebrationState | null = null;
  private victoryTimer = 0;

  private resetActive = false;
  private resetElapsed = 0;
  private resetDuration = 0;
  private resetStackedCount = 0;
  private resetStartCamY = 0;
  private resetStartCamZoom = 1;
  private resetStartCamOffsetX = 0;
  private resetStartCamOffsetZ = 0;
  private resetStartOrbitAngle = BASE_ORBIT_ANGLE;
  private resetStartLevel = 0;
  private resetStartCys: number[] = [];

  private pendingGameOverTimer = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private elapsed = 0;

  private camY = 5.5;
  private camTargetY = 5.5;
  private camZoom = 0.94;
  private camTargetZoom = 0.94;
  private camOffsetX = 0;
  private camOffsetZ = 0;
  private lastOrbitAngle = BASE_ORBIT_ANGLE;
  private pointerNdcX = 0;
  private pointerNdcY = 0;
  private viewWidth = 1440;
  private viewHeight = 900;

  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(mountEl: HTMLElement, onHudChange: (snapshot: HudSnapshot) => void, autostart = false) {
    this.mountEl = mountEl;
    this.onHudChange = onHudChange;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const ok = this.initScene();
    if (!ok) {
      this.webglError = true;
      this.emitHud();
      return;
    }

    this.bindEvents();

    if (autostart) {
      this.startGame(true);
    } else {
      this.buildTitleShowcase();
      this.applyAtmosphere(this.visualLevel, true);
      this.syncBodyState();
      this.emitHud();
    }

    if (!this.isSoftwareGl && this.renderer) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTickMs = performance.now();
    this.scheduleNextFrame(true);
  }

  private initScene(): boolean {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return false;
    }

    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    this.mountEl.innerHTML = '';
    this.mountEl.appendChild(renderer.domElement);

    this.scene = new THREE.Scene();

    // Procedural studio environment reflections (kept on software WebGL for visual parity)
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    const rect = this.mountEl.getBoundingClientRect();
    this.viewWidth = Math.max(1, rect.width || window.innerWidth);
    this.viewHeight = Math.max(1, rect.height || window.innerHeight);

    const frustum = computeOrthoFrustum(this.viewWidth, this.viewHeight, this.camZoom);
    this.camera = new THREE.OrthographicCamera(
      frustum.left,
      frustum.right,
      frustum.top,
      frustum.bottom,
      -120,
      400,
    );
    this.camera.position.set(CAMERA_ISO_DIST, CAMERA_ISO_ELEV + this.camY, CAMERA_ISO_DIST);
    this.camera.lookAt(0, this.camY, 0);
    renderer.setSize(this.viewWidth, this.viewHeight, false);

    this.fog = new THREE.Fog(0xdce6f5, 68, 128);
    this.scene.fog = this.fog;

    // Warm/cool 3-point lighting rig (1 shadow caster tracking the tower summit)
    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    this.keyLight.position.set(32, 34, 4);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 95;
    const sd = 18;
    this.keyLight.shadow.camera.left = -sd;
    this.keyLight.shadow.camera.right = sd;
    this.keyLight.shadow.camera.top = sd;
    this.keyLight.shadow.camera.bottom = -sd;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xd9e8fc, 0x3f4761, 0.58);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0xc4d9fc, 0.42);
    this.rimLight.position.set(-28, 22, -24);
    this.scene.add(this.rimLight);

    this.textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    this.sky = new SkyBackdrop();
    this.scene.add(this.sky.mesh);

    this.towerGroup = new THREE.Group();
    this.scene.add(this.towerGroup);

    this.pedestal = new ArchitecturalPedestal(this.textures);
    this.towerGroup.add(this.pedestal.group);

    // Single shared unit BoxGeometry for all instanced slabs, active slab, and overhangs
    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

    const maxInst = GAME_CONFIG.maxTowerInstances;
    this.placedFlashArray = new Float32Array(maxInst);
    this.placedFlashAttr = new THREE.InstancedBufferAttribute(this.placedFlashArray, 1);
    const placedGeo = this.unitBoxGeo.clone();
    placedGeo.setAttribute('aFlash', this.placedFlashAttr);

    const placedRes = createSlabMaterial(this.textures, {
      instanced: true,
      cacheKey: 'slab-instanced-v1',
    });
    this.placedMat = placedRes.material;
    this.placedMesh = new THREE.InstancedMesh(placedGeo, this.placedMat, maxInst);
    this.placedMesh.count = 0;
    this.placedMesh.frustumCulled = false;
    this.placedMesh.castShadow = !this.isSoftwareGl;
    this.placedMesh.receiveShadow = !this.isSoftwareGl;
    this.towerGroup.add(this.placedMesh);

    const activeRes = createSlabMaterial(this.textures, {
      instanced: false,
      cacheKey: 'slab-active-v1',
    });
    this.activeMat = activeRes.material;
    this.activeUniforms = activeRes.uniforms;
    this.activeMesh = new THREE.Mesh(this.unitBoxGeo, this.activeMat);
    this.activeMesh.visible = false;
    this.activeMesh.castShadow = !this.isSoftwareGl;
    this.activeMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.activeMesh);

    // Subtle top-face target alignment hairline frame
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    this.guideGeo = new THREE.EdgesGeometry(planeGeo);
    planeGeo.dispose();
    this.guideMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.guideMesh = new THREE.LineSegments(this.guideGeo, this.guideMat);
    this.guideMesh.visible = false;
    this.guideMesh.renderOrder = 10;
    this.towerGroup.add(this.guideMesh);

    // Pooled instanced mesh for falling overhangs (1 draw call)
    const overhangGeo = this.unitBoxGeo.clone();
    overhangGeo.setAttribute(
      'aFlash',
      new THREE.InstancedBufferAttribute(new Float32Array(OVERHANG_POOL_SIZE), 1),
    );
    const overRes = createSlabMaterial(this.textures, {
      instanced: true,
      cacheKey: 'slab-instanced-v1',
    });
    this.overhangMat = overRes.material;
    this.overhangMesh = new THREE.InstancedMesh(overhangGeo, this.overhangMat, OVERHANG_POOL_SIZE);
    this.overhangMesh.count = OVERHANG_POOL_SIZE;
    this.overhangMesh.frustumCulled = false;
    this.overhangMesh.castShadow = !this.isSoftwareGl;
    this.overhangMesh.receiveShadow = false;
    for (let i = 0; i < OVERHANG_POOL_SIZE; i++) {
      this.overhangBodies.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        width: 0,
        height: 0,
        depth: 0,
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
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.overhangMesh.setMatrixAt(i, _dummy.matrix);
      this.overhangMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.overhangMesh.instanceMatrix.needsUpdate = true;
    if (this.overhangMesh.instanceColor) this.overhangMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.overhangMesh);

    this.particles = new ParticleSystem(this.reducedMotion);
    this.scene.add(this.particles.group);

    this.rings = new ShockwaveRingPool();
    this.towerGroup.add(this.rings.group);

    this.veil = new DissolveVeil();
    this.scene.add(this.veil.mesh);

    this.updateParticleScale();
    return true;
  }

  private readonly handleResize = (): void => {
    if (!this.renderer || this.disposed) return;
    const rect = this.mountEl.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    if (w === this.viewWidth && h === this.viewHeight) return;
    this.viewWidth = w;
    this.viewHeight = h;
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.applyCameraFrustum();
    if (this.phase === 'gameover') {
      const go = computeGameOverCamera(this.blocks.length, this.viewWidth, this.viewHeight);
      this.camTargetY = go.targetY;
      this.camTargetZoom = go.zoom;
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'title' || this.reducedMotion) return;
    this.pointerNdcX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.pointerNdcY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };

  private readonly handleVisibility = (): void => {
    if (!document.hidden) {
      this.lastTickMs = performance.now();
    }
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = true;
    this.emitHud();
  };

  private readonly handleContextRestored = (): void => {
    this.webglError = false;
    this.lastTickMs = performance.now();
    this.emitHud();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibility);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.mountEl);
    }
    if (this.renderer) {
      this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    }
  }

  private setSlabColor(hue: number, sat: number, light: number, target: THREE.Color): THREE.Color {
    return target.setHSL(hueToUnit(hue), sat, light, THREE.SRGBColorSpace);
  }

  private setHslSrgb(hsl: [number, number, number], target: THREE.Color): THREE.Color {
    return target.setHSL(hueToUnit(hsl[0]), hsl[1], hsl[2], THREE.SRGBColorSpace);
  }

  private applyAtmosphere(level: number, forceUi = false): void {
    const t = clamp(this.bossBlend, 0, 1);
    let a: SampledAtmosphere;
    if (t <= 0.001) {
      a = sampleAtmosphere(level, this.sampledAtmo, false);
    } else if (t >= 0.999) {
      a = sampleAtmosphere(level, this.sampledBossAtmo, true);
    } else {
      sampleAtmosphere(level, this.sampledAtmo, false);
      sampleAtmosphere(level, this.sampledBossAtmo, true);
      a = blendAtmosphere(this.sampledAtmo, this.sampledBossAtmo, t, this.blendedAtmo);
    }

    this.setHslSrgb(a.skyTop, this.sky.topColor);
    this.setHslSrgb(a.skyMid, this.sky.midColor);
    this.setHslSrgb(a.skyLow, this.sky.lowColor);
    this.setHslSrgb(a.sunColor, this.sky.sunColor);
    this.sky.setSunStrength(a.sunStrength);

    this.setHslSrgb(a.fogColor, this.fog.color);

    this.setHslSrgb(a.keyColor, this.keyLight.color);
    this.keyLight.intensity = a.keyIntensity;
    this.setHslSrgb(a.hemiSky, this.hemiLight.color);
    this.setHslSrgb(a.hemiGround, this.hemiLight.groundColor);
    this.hemiLight.intensity = a.hemiIntensity;
    this.setHslSrgb(a.rimColor, this.rimLight.color);
    this.rimLight.intensity = a.rimIntensity;

    this.setHslSrgb(a.pedestalStone, _color);
    this.setHslSrgb(a.pedestalTrim, _colorAlt);
    this.pedestal.applyColors(_color, _colorAlt, a.darkness);

    this.setHslSrgb(a.sparkleTint, _color);
    this.particles.setTintColor(_color);

    this.setHslSrgb(a.skyMid, this.veil.color);
    this.setHslSrgb(a.skyTop, this.veil.shadowColor);

    if (typeof document !== 'undefined') {
      const bgHex = `#${this.sky.midColor.getHexString()}`;
      if (forceUi || bgHex !== this.lastBgHex) {
        this.lastBgHex = bgHex;
        document.body.style.backgroundColor = bgHex;
      }

      const vars = buildUiThemeVars(a);
      const rootStyle = document.documentElement.style;
      for (const key of Object.keys(vars) as Array<keyof typeof vars>) {
        const val = vars[key];
        if (forceUi || this.lastUiVars.get(key) !== val) {
          this.lastUiVars.set(key, val);
          rootStyle.setProperty(key, val);
        }
      }
    }
  }

  private recolorTitleBlocks(): void {
    const t = clamp(this.bossBlend, 0, 1);
    const maxInst = GAME_CONFIG.maxTowerInstances;
    for (let i = 0; i < this.blocks.length; i++) {
      const normal = sampleAtmosphere(i, this.sampledAtmo, false);
      const boss = sampleAtmosphere(i, this.sampledBossAtmo, true);
      _cA.setHSL(hueToUnit(normal.blockHue), normal.blockSat, normal.blockLight, THREE.SRGBColorSpace);
      _cB.setHSL(hueToUnit(boss.blockHue), boss.blockSat, boss.blockLight, THREE.SRGBColorSpace);
      _cA.lerp(_cB, t);
      _cA.getHSL(_hslOut, THREE.SRGBColorSpace);
      const b = this.blocks[i];
      b.hue = _hslOut.h * 360;
      b.sat = _hslOut.s;
      b.light = _hslOut.l;
      const slot = this.instanceSlotForBlock(i);
      if (slot >= 0 && slot < maxInst) {
        this.placedMesh.setColorAt(slot, _color.copy(_cA));
      }
    }
    if (this.placedMesh.instanceColor) {
      this.placedMesh.instanceColor.needsUpdate = true;
    }
  }

  private restorePlacedColors(): void {
    const maxInst = GAME_CONFIG.maxTowerInstances;
    const startIdx = Math.max(0, this.blocks.length - maxInst);
    for (let i = startIdx; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      const slot = i % maxInst;
      this.placedMesh.setColorAt(slot, this.setSlabColor(b.hue, b.sat, b.light, _color));
    }
    if (this.placedMesh.instanceColor) {
      this.placedMesh.instanceColor.needsUpdate = true;
    }
    if (this.activeBlock) {
      this.setSlabColor(
        this.activeBlock.hue,
        this.activeBlock.sat,
        this.activeBlock.light,
        this.activeMat.color,
      );
    }
  }

  private triggerStrobeFlash(): void {
    // Jump at least 0.22 around the hue wheel from the previous flash so every tick hits hard
    const bgHue = (this.lastStrobeHue + 0.22 + Math.random() * 0.56) % 1;
    this.lastStrobeHue = bgHue;
    const isDarkFlash = Math.random() < 0.28;
    const isWhiteFlash = !isDarkFlash && Math.random() < 0.16;

    if (isWhiteFlash) {
      this.sky.topColor.setHSL(bgHue, 0.25, 0.9, THREE.SRGBColorSpace);
      this.sky.midColor.setHSL(bgHue, 0.18, 0.96, THREE.SRGBColorSpace);
      this.sky.lowColor.setHSL(bgHue, 0.25, 0.88, THREE.SRGBColorSpace);
    } else if (isDarkFlash) {
      this.sky.topColor.setHSL(bgHue, 0.88, 0.06, THREE.SRGBColorSpace);
      this.sky.midColor.setHSL(bgHue, 0.84, 0.1, THREE.SRGBColorSpace);
      this.sky.lowColor.setHSL(bgHue, 0.88, 0.07, THREE.SRGBColorSpace);
    } else {
      const sat = 0.88 + Math.random() * 0.12;
      const midL = 0.44 + Math.random() * 0.18;
      this.sky.topColor.setHSL((bgHue + 0.05) % 1, sat, midL * 0.88, THREE.SRGBColorSpace);
      this.sky.midColor.setHSL(bgHue, sat, midL, THREE.SRGBColorSpace);
      this.sky.lowColor.setHSL((bgHue + 0.95) % 1, sat, Math.min(0.68, midL * 1.08), THREE.SRGBColorSpace);
    }
    this.sky.sunColor.copy(this.sky.midColor);
    this.sky.setSunStrength(0.06);
    this.fog.color.copy(this.sky.midColor);

    if (typeof document !== 'undefined') {
      const bgHex = `#${this.sky.midColor.getHexString()}`;
      this.lastBgHex = bgHex;
      document.body.style.backgroundColor = bgHex;
    }

    const maxInst = GAME_CONFIG.maxTowerInstances;
    const startIdx = Math.max(0, this.blocks.length - maxInst);
    for (let i = startIdx; i < this.blocks.length; i++) {
      const slot = i % maxInst;
      this.placedMesh.setColorAt(
        slot,
        _color.setHSL(Math.random(), 0.92 + Math.random() * 0.08, 0.4 + Math.random() * 0.34, THREE.SRGBColorSpace),
      );
    }
    if (this.placedMesh.instanceColor) {
      this.placedMesh.instanceColor.needsUpdate = true;
    }
    if (this.activeBlock) {
      this.activeMat.color.setHSL(Math.random(), 0.96, 0.5 + Math.random() * 0.24, THREE.SRGBColorSpace);
    }
  }

  public setAsiaMode(enabled: boolean): void {
    if (this.asiaMode === enabled) return;
    this.asiaMode = enabled;
    if (this.phase === 'title') {
      this.trauma = Math.min(1, this.trauma + (enabled ? 0.18 : 0.08));
    }
    this.syncBodyState();
    this.emitHud();
  }

  public toggleAsiaMode(): void {
    this.setAsiaMode(!this.asiaMode);
  }

  private instanceSlotForBlock(blockIdx: number): number {
    const maxInst = GAME_CONFIG.maxTowerInstances;
    const start = Math.max(0, this.blocks.length - maxInst);
    if (blockIdx < start) return -1;
    return blockIdx % maxInst;
  }

  private writePlacedInstance(blockIdx: number): void {
    const slot = this.instanceSlotForBlock(blockIdx);
    if (slot < 0) return;
    const b = this.blocks[blockIdx];
    const anim = this.blockAnims[blockIdx];
    const sy = anim ? anim.scaleY : 1;
    const sxz = anim ? anim.scaleXZ : 1;

    // Anchor squash-and-stretch to the bottom face so the slab never detaches from the block below
    const bottomY = b.cy - b.height * 0.5;
    _dummy.position.set(b.cx, bottomY + b.height * sy * 0.5, b.cz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(b.width * sxz, b.height * sy, b.depth * sxz);
    _dummy.updateMatrix();
    this.placedMesh.setMatrixAt(slot, _dummy.matrix);
    this.placedFlashArray[slot] = anim ? anim.flash : 0;
  }

  private pushPlacedBlock(spec: BlockSpec, animateImpact: boolean, isPerfect: boolean): void {
    const idx = this.blocks.length;
    this.blocks.push(spec);
    this.blockAnims.push(
      animateImpact
        ? {
            scaleY: isPerfect ? 0.86 : 0.91,
            velY: isPerfect ? 2.4 : 1.5,
            scaleXZ: isPerfect ? 1.04 : 1.015,
            velXZ: 0,
            flash: isPerfect ? 1.0 : 0.25,
            dirty: true,
          }
        : { scaleY: 1, velY: 0, scaleXZ: 1, velXZ: 0, flash: 0, dirty: false },
    );

    const maxInst = GAME_CONFIG.maxTowerInstances;
    this.placedMesh.count = Math.min(this.blocks.length, maxInst);
    const slot = idx % maxInst;
    this.writePlacedInstance(idx);
    this.placedMesh.setColorAt(slot, this.setSlabColor(spec.hue, spec.sat, spec.light, _color));
    this.placedMesh.instanceMatrix.needsUpdate = true;
    this.placedFlashAttr.needsUpdate = true;
    if (this.placedMesh.instanceColor) {
      this.placedMesh.instanceColor.needsUpdate = true;
    }
  }

  private clearOverhangs(): void {
    for (let i = 0; i < OVERHANG_POOL_SIZE; i++) {
      this.overhangBodies[i].active = false;
      _dummy.position.set(0, -999, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.overhangMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.overhangMesh.instanceMatrix.needsUpdate = true;
  }

  private buildTitleShowcase(): void {
    this.blocks = [];
    this.blockAnims = [];
    this.placedMesh.count = 0;
    this.activeBlock = null;
    this.activeBlockElapsed = 0;
    this.activeMesh.visible = false;
    this.guideMesh.visible = false;
    this.clearOverhangs();
    this.rings.reset();
    this.particles.reset();

    this.towerOffsetX = 0;
    this.towerOffsetZ = 0;
    this.towerGroup.position.set(0, 0, 0);
    this.cameraShiftSlot = 'center';
    this.camRoll = 0;
    this.targetCamRoll = 0;
    this.activeSpinAngle = 0;
    this.strobeTimer = 0;
    this.strobeWasActive = false;
    this.activeMathQuiz = null;
    this.stacksSinceMath = 0;
    this.lastMathQuestionId = undefined;
    this.asiaGoal = 50;
    this.celebration = null;
    this.victoryTimer = 0;
    this.camera.up.set(0, 1, 0);
    this.activeMesh.rotation.set(0, 0, 0);
    this.activeModifiers = [];
    this.asiaMotion = createAsiaMotionState([]);

    // Sculptural 4-tier preview stack resting on the pedestal so first paint is unmistakably iconic
    const tiers = [
      { w: 10, d: 10, cx: 0, cz: 0 },
      { w: 8.8, d: 10, cx: 0.4, cz: 0 },
      { w: 8.8, d: 8.6, cx: 0.4, cz: -0.35 },
      { w: 7.8, d: 8.6, cx: 0.1, cz: -0.35 },
    ];
    const tBlend = clamp(this.bossBlend, 0, 1);
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const normal = sampleAtmosphere(i, this.sampledAtmo, false);
      const boss = sampleAtmosphere(i, this.sampledBossAtmo, true);
      _cA.setHSL(hueToUnit(normal.blockHue), normal.blockSat, normal.blockLight, THREE.SRGBColorSpace);
      _cB.setHSL(hueToUnit(boss.blockHue), boss.blockSat, boss.blockLight, THREE.SRGBColorSpace);
      _cA.lerp(_cB, tBlend);
      _cA.getHSL(_hslOut, THREE.SRGBColorSpace);
      this.pushPlacedBlock(
        {
          index: i,
          cx: t.cx,
          cy: GAME_CONFIG.layerHeight * (i + 0.5),
          cz: t.cz,
          width: t.w,
          height: GAME_CONFIG.layerHeight,
          depth: t.d,
          hue: _hslOut.h * 360,
          sat: _hslOut.s,
          light: _hslOut.l,
        },
        false,
        false,
      );
    }

    this.visualLevel = TITLE_ATMO_LEVEL;
    this.targetLevel = TITLE_ATMO_LEVEL;
    this.particles.setAmbientVisible(true);
    this.particles.seedAmbient(44, -2, 16, 0, 0, true);

    this.camTargetY = 1.6;
    this.camY = 1.6;
    this.camTargetZoom = 0.96;
    this.camZoom = 0.96;
    this.camOffsetX = 0;
    this.camOffsetZ = 0;
    this.lastOrbitAngle = BASE_ORBIT_ANGLE;
    this.applyCameraFrustum();
  }

  private finalizeFreshBoard(snapCamera: boolean): void {
    this.resetActive = false;
    this.resetElapsed = 0;
    this.resetDuration = 0;
    this.resetStackedCount = 0;
    this.resetStartCys = [];

    this.blocks = [];
    this.blockAnims = [];
    this.placedMesh.count = 0;
    this.clearOverhangs();
    this.rings.reset();
    this.particles.reset();

    this.asiaDirector = createAsiaDirector();
    this.activeModifiers = [];
    this.asiaMotion = createAsiaMotionState([]);
    this.towerOffsetX = 0;
    this.towerOffsetZ = 0;
    this.towerGroup.position.set(0, 0, 0);
    this.cameraShiftSlot = 'center';
    this.camRoll = 0;
    this.targetCamRoll = 0;
    this.activeSpinAngle = 0;
    this.strobeTimer = 0;
    this.strobeWasActive = false;
    this.activeMathQuiz = null;
    this.stacksSinceMath = 0;
    this.lastMathQuestionId = undefined;
    this.asiaGoal = 50;
    this.celebration = null;
    this.victoryTimer = 0;
    this.camera.up.set(0, 1, 0);
    this.activeBlockElapsed = 0;
    this.activeMesh.rotation.set(0, 0, 0);

    const base = createBaseBlock(0, this.asiaMode);
    this.pushPlacedBlock(base, false, false);

    this.particles.setAmbientVisible(true);
    this.particles.seedAmbient(28, -1, 14, 0, 0, true);

    this.visualLevel = 0;
    this.targetLevel = 0;
    this.bossBlend = this.asiaMode ? 1 : 0;
    this.applyAtmosphere(0, true);

    this.camTargetY = GAME_CONFIG.layerHeight * 2.2;
    this.camTargetZoom = 1.0;
    if (snapCamera) {
      this.camY = this.camTargetY;
      this.camZoom = 1.0;
      this.camOffsetX = 0;
      this.camOffsetZ = 0;
      this.lastOrbitAngle = BASE_ORBIT_ANGLE;
      this.applyCameraFrustum();
    }

    this.spawnNextActive(-1);
    this.syncBodyState();
    this.emitHud();
  }

  public startGame(instant = false): void {
    if (this.webglError || this.resetActive) return;

    const comingFromPlayableZero = this.blocks.length <= 1 && this.phase !== 'title';
    this.phase = 'playing';
    this.pendingGameOverTimer = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.score = 0;
    this.endScore = 0;
    this.streak = createInitialStreak();
    this.callout = null;
    this.pointerNdcX = 0;
    this.pointerNdcY = 0;
    this.targetCamRoll = 0;
    this.cameraShiftSlot = 'center';
    this.activeModifiers = [];
    this.asiaMotion = createAsiaMotionState([]);
    this.veil.setTarget(0, 3.6, true);
    this.lastTickMs = performance.now();

    if (!instant && this.blocks.length > 1) {
      // Gracefully slide every stacked slab down into the starting pedestal
      this.activeBlock = null;
      this.activeBlockElapsed = 0;
      this.activeMesh.visible = false;
      this.guideMesh.visible = false;
      this.clearOverhangs();
      this.rings.reset();

      const stackedCount = this.blocks.length - 1;
      const baseDur = computeResetDuration(stackedCount);
      this.resetActive = true;
      this.resetElapsed = 0;
      this.resetDuration = this.reducedMotion ? Math.min(0.28, baseDur) : baseDur;
      this.resetStackedCount = stackedCount;
      this.resetStartCamY = this.camY;
      this.resetStartCamZoom = this.camZoom;
      this.resetStartCamOffsetX = this.camOffsetX;
      this.resetStartCamOffsetZ = this.camOffsetZ;
      this.resetStartOrbitAngle = this.lastOrbitAngle;
      this.resetStartLevel = this.visualLevel;
      this.targetLevel = 0;
      this.resetStartCys = this.blocks.map((b) => b.cy);

      // Settle any in-flight landing bounce flags so reset controls instance matrices cleanly
      for (let i = 0; i < this.blockAnims.length; i++) {
        this.blockAnims[i].dirty = false;
        this.blockAnims[i].flash = 0;
      }

      this.syncBodyState();
      this.emitHud();
      return;
    }

    this.finalizeFreshBoard(instant || !comingFromPlayableZero);
  }

  public returnToTitle(): void {
    this.resetActive = false;
    this.resetStartCys = [];
    this.phase = 'title';
    this.pendingGameOverTimer = 0;
    this.hitstopTimer = 0;
    this.score = 0;
    this.endScore = 0;
    this.callout = null;
    this.activeMathQuiz = null;
    this.stacksSinceMath = 0;
    this.lastMathQuestionId = undefined;
    this.asiaGoal = 50;
    this.celebration = null;
    this.victoryTimer = 0;
    this.buildTitleShowcase();
    this.applyAtmosphere(this.visualLevel, true);
    this.syncBodyState();
    this.emitHud();
  }

  public pauseGame(): void {
    if (
      this.phase !== 'playing' ||
      this.pendingGameOverTimer > 0 ||
      this.resetActive ||
      this.activeMathQuiz ||
      this.celebration
    ) {
      return;
    }
    this.phase = 'paused';
    this.syncBodyState();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastTickMs = performance.now();
    this.syncBodyState();
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.pauseGame();
    else if (this.phase === 'paused') this.resumeGame();
  }

  private spawnShatterShards(spec: BlockSpec, worldX: number, worldZ: number): void {
    const pieces = 7;
    const cols = 3;
    const rows = 2;
    for (let i = 0; i < pieces; i++) {
      const idx = this.overhangCursor;
      this.overhangCursor = (this.overhangCursor + 1) % OVERHANG_POOL_SIZE;
      const body = this.overhangBodies[idx];

      const angle = (i / pieces) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const radial = 0.22 + (i % cols) * 0.14;
      const sx = Math.max(0.9, spec.width / (cols + 0.35)) * (0.72 + Math.random() * 0.45);
      const sz = Math.max(0.9, spec.depth / (rows + 0.55)) * (0.72 + Math.random() * 0.45);
      const sy = spec.height * (0.42 + Math.random() * 0.36);

      const outSpeed = 7.5 + Math.random() * 6.5;
      body.active = true;
      body.x = worldX + Math.cos(angle) * spec.width * radial;
      body.y = spec.cy + (Math.random() - 0.35) * spec.height * 0.5;
      body.z = worldZ + Math.sin(angle) * spec.depth * radial;
      body.width = sx;
      body.height = sy;
      body.depth = sz;
      body.vx = Math.cos(angle) * outSpeed;
      body.vy = 4.2 + Math.random() * 5.8;
      body.vz = Math.sin(angle) * outSpeed;
      body.rx = (Math.random() - 0.5) * 0.8;
      body.ry = (Math.random() - 0.5) * 0.8;
      body.rz = (Math.random() - 0.5) * 0.8;
      body.wx = (Math.random() - 0.5) * 14;
      body.wy = (Math.random() - 0.5) * 10;
      body.wz = (Math.random() - 0.5) * 14;
      body.age = 0;
      body.maxAge = 1.9 + Math.random() * 0.55;
      body.hue = spec.hue;
      body.sat = spec.sat;
      body.light = spec.light;

      this.overhangMesh.setColorAt(
        idx,
        this.setSlabColor(spec.hue, spec.sat, spec.light, _color),
      );
    }
    if (this.overhangMesh.instanceColor) {
      this.overhangMesh.instanceColor.needsUpdate = true;
    }
  }

  private clearStrobeIfActive(): void {
    if (this.strobeWasActive) {
      this.strobeWasActive = false;
      this.strobeTimer = 0;
      this.applyAtmosphere(this.visualLevel, true);
      this.restorePlacedColors();
    }
  }

  private triggerTroll50Celebration(): void {
    this.clearStrobeIfActive();
    this.activeModifiers = [12];
    this.activeBlock = null;
    this.activeBlockElapsed = 0;
    this.activeMesh.visible = false;
    this.guideMesh.visible = false;
    this.towerOffsetX = 0;
    this.towerOffsetZ = 0;
    this.towerGroup.position.set(0, 0, 0);
    this.cameraShiftSlot = 'center';
    this.targetCamRoll = 0;
    this.asiaGoal = 100;
    this.celebration = { kind: 'troll50', step: 1 };
    this.victoryTimer = 0;
    this.syncBodyState();
    this.emitHud();
  }

  private triggerVictory100Celebration(): void {
    this.clearStrobeIfActive();
    this.activeModifiers = [12];
    this.activeBlock = null;
    this.activeBlockElapsed = 0;
    this.activeMesh.visible = false;
    this.guideMesh.visible = false;
    this.towerOffsetX = 0;
    this.towerOffsetZ = 0;
    this.towerGroup.position.set(0, 0, 0);
    this.cameraShiftSlot = 'center';
    this.targetCamRoll = 0;
    this.phase = 'victory';
    this.celebration = { kind: 'victory100', step: 1 };
    this.victoryTimer = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.syncBodyState();
    this.emitHud();
  }

  public continueFromTroll50(): void {
    if (!this.celebration || this.celebration.kind !== 'troll50') return;
    this.celebration = null;
    this.asiaGoal = 100;
    this.spawnNextActive();
    this.syncBodyState();
    this.emitHud();
  }

  public finishVictoryNow(): void {
    if (this.phase !== 'victory' && !this.celebration) return;
    this.returnToTitle();
  }

  public submitMathAnswer(raw: string): 'correct' | 'wrong' | 'invalid' {
    if (!this.activeMathQuiz || !this.activeBlock) return 'invalid';
    if (parseNumericMathAnswer(raw) === null) return 'invalid';

    const quiz = this.activeMathQuiz;
    const isCorrect = isMathAnswerCorrect(quiz, raw);
    const active = this.activeBlock;
    const target = this.blocks[this.blocks.length - 1];

    this.activeMathQuiz = null;
    this.lastMathQuestionId = quiz.id;
    this.stacksSinceMath = 0;
    this.activeBlock = null;
    this.activeBlockElapsed = 0;
    this.activeMesh.visible = false;
    this.guideMesh.visible = false;

    if (isCorrect && target) {
      const placed: BlockSpec = {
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
      };
      this.pushPlacedBlock(placed, true, true);
      this.score = advanceAsiaScore(this.score, this.asiaMode, this.asiaGoal);
      this.targetLevel = Math.max(0, this.score);
      const topFaceY = placed.cy + placed.height * 0.5;
      this.rings.spawn(placed.cx, topFaceY + 0.04, placed.cz, placed.width, placed.depth, {
        expandBy: 6.4,
        duration: 0.72,
        colorHex: 0xffe9a8,
      });
      this.particles.emitPerfectBurst(placed.cx, topFaceY, placed.cz, placed.width, placed.depth, 3, true);
      this.trauma = Math.min(1, this.trauma + 0.25);
      this.callout = { id: ++this.calloutSeq, kind: 'perfect', combo: Math.max(1, this.streak.combo) };
      this.spawnNextActive();
      this.syncBodyState();
      this.emitHud();
      return 'correct';
    }

    // Wrong answer: drop the active block off and end the run immediately
    const idx = this.overhangCursor;
    this.overhangCursor = (this.overhangCursor + 1) % OVERHANG_POOL_SIZE;
    const body = this.overhangBodies[idx];
    initOverhangBody(
      body,
      {
        cx: active.cx,
        cy: active.cy,
        cz: active.cz,
        width: active.width,
        height: active.height,
        depth: active.depth,
        axis: active.axis,
        sign: 1,
        hue: active.hue,
        sat: active.sat,
        light: active.light,
      },
      18,
      0.8,
    );
    this.overhangMesh.setColorAt(
      idx,
      this.setSlabColor(active.hue, active.sat, active.light, _color),
    );
    if (this.overhangMesh.instanceColor) this.overhangMesh.instanceColor.needsUpdate = true;

    this.trauma = Math.min(1, this.trauma + 0.55);
    this.targetCamRoll = 0;
    const go = computeGameOverCamera(this.blocks.length, this.viewWidth, this.viewHeight);
    this.camTargetY = go.targetY;
    this.camTargetZoom = go.zoom;
    this.pendingGameOverTimer = 0.46;
    this.syncBodyState();
    this.emitHud();
    return 'wrong';
  }

  private spawnNextActive(
    forcedSide?: 1 | -1,
    overrideSize?: { width: number; depth: number },
  ): void {
    const target = this.blocks[this.blocks.length - 1];
    if (!target) return;

    this.activeBlockElapsed = 0;

    // Modifier 11 (standalone!): triggers on the final stack 29,99999 -> 30 (and every 30 stacks past 50)
    const triggerMath =
      this.asiaMode &&
      (isMathQuizTriggerScore(this.score, this.asiaMode, this.asiaGoal) ||
        (this.asiaGoal === 100 && this.stacksSinceMath >= GAME_CONFIG.asiaMathTriggerScore));

    const isRestore = triggerMath ? false : this.streak.fullRestoreArmed;
    let modifiers: AsiaModifierId[] = [];
    if (triggerMath) {
      modifiers = [11];
      this.activeMathQuiz = pickRandomMathQuestion(Math.random, this.lastMathQuestionId);
    } else if (this.asiaMode) {
      modifiers = drawNextAsiaModifiers(this.asiaDirector, {
        isFullRestore: isRestore,
        blockIndex: target.index + 1,
        combo: this.streak.combo,
        score: this.score,
      });
    }
    this.activeModifiers = modifiers;
    this.asiaMotion = createAsiaMotionState(modifiers);

    const active = createNextActiveBlock(target, isRestore, forcedSide, {
      asiaMode: triggerMath ? false : this.asiaMode,
      asiaModifiers: triggerMath ? [] : modifiers,
      bossAtmosphere: this.asiaMode,
      overrideSize: triggerMath ? undefined : overrideSize,
    });
    if (triggerMath) {
      active.cx = target.cx;
      active.cz = target.cz;
      active.width = target.width;
      active.depth = target.depth;
      active.speed = 0;
      active.asiaModifiers = [11];
    }
    this.activeBlock = active;

    // Modifier 2: initialize out-of-phase tower motion along the active axis so it never locks underneath
    if (this.asiaMode && modifiers.includes(2)) {
      const blockStartPhase = active.direction === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
      this.towerPhase = blockStartPhase + Math.PI * (0.68 + Math.random() * 0.64);
      const speedMag = Math.random() < 0.5 ? 0.78 : 1.28;
      this.towerSpeedRatio = Math.random() < 0.5 ? speedMag : -speedMag;
    }

    // Modifier 3: roll the entire camera view so the pedestal emerges from the left, top, or right edge
    if (this.asiaMode && modifiers.includes(3)) {
      this.cameraShiftSlot = pickCameraShiftSlot(this.cameraShiftSlot);
    } else {
      this.cameraShiftSlot = 'center';
    }
    this.targetCamRoll = getCameraRollAngle(this.cameraShiftSlot);
    const hasQuake = this.asiaMode && modifiers.includes(9);
    const isSideways = this.cameraShiftSlot === 'left' || this.cameraShiftSlot === 'right';
    this.camTargetZoom = isSideways ? (hasQuake ? 0.78 : 0.84) : hasQuake ? 0.9 : 1.0;

    if (triggerMath) {
      this.towerOffsetX = 0;
      this.towerOffsetZ = 0;
      this.towerGroup.position.set(0, 0, 0);
      this.clearStrobeIfActive();
    }

    const worldX = triggerMath
      ? target.cx
      : active.axis === 'x'
        ? active.cx
        : target.cx + this.towerOffsetX;
    const worldZ = triggerMath
      ? target.cz
      : active.axis === 'z'
        ? active.cz
        : target.cz + this.towerOffsetZ;
    this.activeSpinAngle = 0;
    this.activeMesh.rotation.set(0, 0, 0);
    this.activeMesh.scale.set(active.width, active.height, active.depth);
    this.activeMesh.position.set(worldX, active.cy, worldZ);
    this.setSlabColor(active.hue, active.sat, active.light, this.activeMat.color);
    this.activeUniforms.uFlash.value = 0;
    // Modifier 4 (cursed) MUST look identical to a normal block before placement
    this.activeUniforms.uRestoreGlow.value = isRestore || triggerMath ? 1.0 : 0.0;
    this.activeFade = triggerMath ? 1 : 0;
    this.activeMat.transparent = !triggerMath;
    this.activeMat.opacity = triggerMath ? 1 : 0;
    this.activeMesh.visible = true;

    // Fire Modifier 8 full-background strobe immediately on spawn (zero delay)
    if (this.asiaMode && modifiers.includes(8)) {
      this.strobeWasActive = true;
      this.strobeTimer = this.reducedMotion ? 0.28 : GAME_CONFIG.asiaStrobeInterval;
      this.triggerStrobeFlash();
    } else if (this.strobeWasActive) {
      this.clearStrobeIfActive();
    }

    // Position subtle target alignment hairline in tower-local space (inside towerGroup)
    this.guideMesh.scale.set(target.width, 1, target.depth);
    this.guideMesh.position.set(target.cx, target.cy + target.height * 0.5 + 0.03, target.cz);
    this.guideMesh.visible = true;

    // Gently frame the active top tier in the comfortable lower-middle third
    this.camTargetY = target.cy + GAME_CONFIG.layerHeight * 2.1;
  }

  public dropBlock(): void {
    if (
      this.phase !== 'playing' ||
      !this.activeBlock ||
      this.pendingGameOverTimer > 0 ||
      this.resetActive ||
      this.activeMathQuiz ||
      this.celebration ||
      this.activeBlockElapsed < 0.22 ||
      this.activeFade < 0.55
    ) {
      return;
    }

    const target = this.blocks[this.blocks.length - 1];
    if (!target) return;

    const active = this.activeBlock;
    const ox = this.towerOffsetX;
    const oz = this.towerOffsetZ;
    // Transform active slab into tower-local space so slicing math stays exact even when Mod 2 moves the tower
    const activeLocal: ActiveBlockSpec = {
      ...active,
      cx: active.cx - ox,
      cz: active.cz - oz,
    };
    const res = resolvePlacement(activeLocal, target, this.streak);
    this.streak = res.nextStreak;

    this.activeMesh.visible = false;
    this.activeMesh.rotation.set(0, 0, 0);
    this.activeSpinAngle = 0;
    this.guideMesh.visible = false;
    this.activeBlock = null;

    if (res.outcome === 'vanished') {
      if (res.overhang) {
        const idx = this.overhangCursor;
        this.overhangCursor = (this.overhangCursor + 1) % OVERHANG_POOL_SIZE;
        const body = this.overhangBodies[idx];
        const worldOverhang = {
          ...res.overhang,
          cx: res.overhang.cx + ox,
          cz: res.overhang.cz + oz,
        };
        initOverhangBody(body, worldOverhang, active.speed, (Math.random() - 0.5) * 1.4);
        this.overhangMesh.setColorAt(
          idx,
          this.setSlabColor(res.overhang.hue, res.overhang.sat, res.overhang.light, _color),
        );
        if (this.overhangMesh.instanceColor) this.overhangMesh.instanceColor.needsUpdate = true;
      } else {
        this.particles.emitPerfectBurst(
          active.cx,
          active.cy,
          active.cz,
          active.width * 0.65,
          active.depth * 0.65,
          0,
          false,
        );
      }
      this.callout = null;
      this.spawnNextActive();
      this.syncBodyState();
      this.emitHud();
      return;
    }

    if (res.outcome === 'slipped') {
      // Modifier 6 (paired with any other modifier): slides off by momentum; no score or streak change
      if (res.overhang) {
        const idx = this.overhangCursor;
        this.overhangCursor = (this.overhangCursor + 1) % OVERHANG_POOL_SIZE;
        const body = this.overhangBodies[idx];
        const worldOverhang = {
          ...res.overhang,
          cx: res.overhang.cx + ox,
          cz: res.overhang.cz + oz,
        };
        const targetSpan = active.axis === 'x' ? target.width : target.depth;
        const targetCenterWorld = active.axis === 'x' ? target.cx + ox : target.cz + oz;
        initSlippingBody(body, worldOverhang, active.speed, targetSpan, targetCenterWorld);
        this.overhangMesh.setColorAt(
          idx,
          this.setSlabColor(res.overhang.hue, res.overhang.sat, res.overhang.light, _color),
        );
        if (this.overhangMesh.instanceColor) this.overhangMesh.instanceColor.needsUpdate = true;
      }
      this.particles.emitPerfectBurst(
        active.cx,
        target.cy + target.height * 0.5 + 0.08,
        active.cz,
        active.width * 0.55,
        active.depth * 0.55,
        1,
        false,
      );
      this.trauma = Math.min(1, this.trauma + 0.24);
      this.callout = {
        id: ++this.calloutSeq,
        kind: 'slip',
        combo: 0,
      };
      this.spawnNextActive();
      this.syncBodyState();
      this.emitHud();
      return;
    }

    if (res.outcome === 'cursed') {
      // Modifier 4: cursed block reduces score (steps back troll decimals inside 29..30 or 49..50, else -1);
      // dropping from 0 to -1 shatters the base pedestal and triggers an unfair game over.
      this.score = penalizeAsiaScore(this.score, this.asiaMode, this.asiaGoal);
      this.targetLevel = Math.max(0, this.score);
      this.callout = {
        id: ++this.calloutSeq,
        kind: 'cursed',
        combo: 0,
      };
      this.trauma = Math.min(1, this.trauma + 0.54);
      this.hitstopTimer = this.reducedMotion ? 0 : 0.04;

      this.spawnShatterShards(target, target.cx + ox, target.cz + oz);
      this.particles.emitPerfectBurst(
        target.cx + ox,
        target.cy + target.height * 0.5,
        target.cz + oz,
        target.width,
        target.depth,
        2,
        false,
      );

      if (this.blocks.length > 1) {
        const poppedIdx = this.blocks.length - 1;
        const poppedSlot = this.instanceSlotForBlock(poppedIdx);
        this.blocks.pop();
        this.blockAnims.pop();
        const maxInst = GAME_CONFIG.maxTowerInstances;
        this.placedMesh.count = Math.min(this.blocks.length, maxInst);
        if (poppedSlot >= 0) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.placedMesh.setMatrixAt(poppedSlot, _dummy.matrix);
          this.placedFlashArray[poppedSlot] = 0;
          this.placedMesh.instanceMatrix.needsUpdate = true;
          this.placedFlashAttr.needsUpdate = true;
        }
      } else {
        this.placedMesh.count = 0;
      }

      if (this.score < 0) {
        this.targetCamRoll = 0;
        const go = computeGameOverCamera(
          Math.max(1, this.blocks.length),
          this.viewWidth,
          this.viewHeight,
        );
        this.camTargetY = go.targetY;
        this.camTargetZoom = go.zoom;
        this.pendingGameOverTimer = 0.44;
        this.syncBodyState();
        this.emitHud();
        return;
      }

      this.spawnNextActive(undefined, { width: active.width, depth: active.depth });
      this.syncBodyState();
      this.emitHud();
      return;
    }

    if (res.overhang) {
      const idx = this.overhangCursor;
      this.overhangCursor = (this.overhangCursor + 1) % OVERHANG_POOL_SIZE;
      const body = this.overhangBodies[idx];
      const worldOverhang = {
        ...res.overhang,
        cx: res.overhang.cx + ox,
        cz: res.overhang.cz + oz,
      };
      initOverhangBody(body, worldOverhang, active.speed, (Math.random() - 0.5) * 1.4);
      this.overhangMesh.setColorAt(
        idx,
        this.setSlabColor(res.overhang.hue, res.overhang.sat, res.overhang.light, _color),
      );
      if (this.overhangMesh.instanceColor) this.overhangMesh.instanceColor.needsUpdate = true;
    }

    if (res.outcome === 'missed') {
      this.trauma = Math.min(1, this.trauma + 0.45);
      this.targetCamRoll = 0;
      const go = computeGameOverCamera(this.blocks.length, this.viewWidth, this.viewHeight);
      this.camTargetY = go.targetY;
      this.camTargetZoom = go.zoom;
      this.pendingGameOverTimer = 0.46;
      return;
    }

    const placed = res.placed!;
    const isPerfect = res.outcome === 'perfect' || res.outcome === 'restore';
    const isRestore = res.outcome === 'restore';

    this.pushPlacedBlock(placed, true, isPerfect);
    this.score = advanceAsiaScore(this.score, this.asiaMode, this.asiaGoal);
    if (this.asiaMode && this.asiaGoal === 100) {
      this.stacksSinceMath += 1;
    }
    this.targetLevel = Math.max(0, this.score);

    const topFaceY = placed.cy + placed.height * 0.5;
    if (isPerfect) {
      this.rings.spawn(placed.cx, topFaceY + 0.04, placed.cz, placed.width, placed.depth, {
        expandBy: isRestore ? 6.8 : 4.8,
        duration: isRestore ? 0.72 : 0.56,
        colorHex: isRestore ? 0xffe9a8 : 0xffffff,
      });
      if (isRestore || this.streak.combo >= 3) {
        this.rings.spawn(placed.cx, topFaceY + 0.05, placed.cz, placed.width, placed.depth, {
          expandBy: isRestore ? 10.2 : 7.6,
          duration: isRestore ? 0.92 : 0.74,
          colorHex: isRestore ? 0xffffff : 0xfff5d6,
        });
      }
      this.particles.emitPerfectBurst(
        placed.cx + ox,
        topFaceY,
        placed.cz + oz,
        placed.width,
        placed.depth,
        this.streak.combo,
        isRestore,
      );
      this.hitstopTimer = this.reducedMotion ? 0 : isRestore ? 0.045 : 0.025;
      this.trauma = Math.min(1, this.trauma + (isRestore ? 0.34 : 0.16));
      this.callout = {
        id: ++this.calloutSeq,
        kind: isRestore ? 'restore' : 'perfect',
        combo: this.streak.combo,
      };
    } else if (res.seam) {
      const burstCount = computeParticleCountForCut(res.cutAreaRatio);
      const worldSeam = {
        ...res.seam,
        coord: res.seam.coord + (res.seam.axis === 'x' ? ox : oz),
        minCross: res.seam.minCross + (res.seam.axis === 'x' ? oz : ox),
        maxCross: res.seam.maxCross + (res.seam.axis === 'x' ? oz : ox),
      };
      this.particles.emitSeamBurst(
        worldSeam,
        burstCount,
        this.setSlabColor(placed.hue, placed.sat, placed.light, _color),
      );
      this.trauma = Math.min(1, this.trauma + 0.1 + res.cutAreaRatio * 0.22);
      this.callout = null;
    }

    const ambientAdd = isPerfect ? 7 : Math.round(3 + res.cutAreaRatio * 10);
    this.particles.seedAmbient(ambientAdd, topFaceY - 2, topFaceY + 12, placed.cx + ox, placed.cz + oz);

    if (this.asiaMode && this.asiaGoal === 50 && this.score >= GAME_CONFIG.asiaFakeGoalScore) {
      this.triggerTroll50Celebration();
      return;
    }
    if (this.asiaMode && this.asiaGoal === 100 && this.score >= GAME_CONFIG.asiaTrueGoalScore) {
      this.triggerVictory100Celebration();
      return;
    }

    this.spawnNextActive();
    this.syncBodyState();
    this.emitHud();
  }

  private finalizeGameOver(): void {
    if (this.strobeWasActive) {
      this.strobeWasActive = false;
      this.strobeTimer = 0;
      this.applyAtmosphere(this.visualLevel, true);
      this.restorePlacedColors();
    }
    this.endScore = this.score;
    this.phase = 'gameover';
    this.particles.setAmbientVisible(true);
    this.syncBodyState();
    this.emitHud();
  }

  private applyCameraFrustum(): void {
    const f = computeOrthoFrustum(this.viewWidth, this.viewHeight, this.camZoom);
    this.camera.left = f.left;
    this.camera.right = f.right;
    this.camera.top = f.top;
    this.camera.bottom = f.bottom;
    this.camera.updateProjectionMatrix();
    this.updateParticleScale();
  }

  private updateParticleScale(): void {
    if (!this.renderer || !this.particles || !this.camera) return;
    const worldH = Math.max(1, this.camera.top - this.camera.bottom);
    const pxPerWorldUnit = (this.viewHeight / worldH) * this.renderer.getPixelRatio();
    this.particles.setScalePerUnit(pxPerWorldUnit);
  }

  private stepResetDescent(dt: number): void {
    this.resetElapsed += dt;
    const p = this.resetDuration > 0 ? clamp(this.resetElapsed / this.resetDuration, 0, 1) : 1;
    const eased = easeInOutCubic(p);

    const maxInst = GAME_CONFIG.maxTowerInstances;
    const startIdx = Math.max(1, this.blocks.length - maxInst);
    for (let i = startIdx; i < this.blocks.length; i++) {
      const slot = i % maxInst;
      const b = this.blocks[i];
      const pose = computeResetSlabPose(
        i,
        this.resetStartCys[i],
        GAME_CONFIG.layerHeight,
        this.resetStackedCount,
        p,
      );
      if (!pose.visible) {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0, 0, 0);
      } else {
        _dummy.position.set(b.cx, pose.cy, b.cz);
        _dummy.scale.set(b.width * pose.scaleXZ, b.height * pose.scaleY, b.depth * pose.scaleXZ);
      }
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.placedMesh.setMatrixAt(slot, _dummy.matrix);
      this.placedFlashArray[slot] = pose.flash;
    }
    this.placedMesh.instanceMatrix.needsUpdate = true;
    this.placedFlashAttr.needsUpdate = true;

    const endCamY = GAME_CONFIG.layerHeight * 2.2;
    this.camY = this.resetStartCamY + (endCamY - this.resetStartCamY) * eased;
    this.camTargetY = this.camY;
    this.camZoom = this.resetStartCamZoom + (1.0 - this.resetStartCamZoom) * eased;
    this.camTargetZoom = this.camZoom;
    this.camOffsetX = this.resetStartCamOffsetX * (1 - eased);
    this.camOffsetZ = this.resetStartCamOffsetZ * (1 - eased);
    this.lastOrbitAngle =
      this.resetStartOrbitAngle + (BASE_ORBIT_ANGLE - this.resetStartOrbitAngle) * eased;
    this.applyCameraFrustum();

    this.towerOffsetX *= 1 - eased;
    this.towerOffsetZ *= 1 - eased;
    this.towerGroup.position.set(this.towerOffsetX, 0, this.towerOffsetZ);
    this.camRoll *= 1 - eased;
    this.targetCamRoll = 0;

    const targetBoss = this.asiaMode ? 1 : 0;
    const bossDiff = targetBoss - this.bossBlend;
    if (Math.abs(bossDiff) > 0.001) {
      this.bossBlend += bossDiff * (1 - Math.exp(-5.6 * dt));
      if (Math.abs(targetBoss - this.bossBlend) <= 0.001) {
        this.bossBlend = targetBoss;
      }
    }

    this.visualLevel = this.resetStartLevel * (1 - eased);
    this.applyAtmosphere(this.visualLevel, false);

    const horizDist = CAMERA_ISO_DIST * Math.SQRT2;
    this.camera.position.set(
      this.camOffsetX + Math.cos(this.lastOrbitAngle) * horizDist,
      this.camY + CAMERA_ISO_ELEV,
      this.camOffsetZ + Math.sin(this.lastOrbitAngle) * horizDist,
    );
    _camFwd
      .set(this.camOffsetX - this.camera.position.x, this.camY - this.camera.position.y, this.camOffsetZ - this.camera.position.z)
      .normalize();
    _camRight.crossVectors(_camFwd, THREE.Object3D.DEFAULT_UP).normalize();
    _camUp.crossVectors(_camRight, _camFwd).normalize();
    const rc = Math.cos(this.camRoll);
    const rs = Math.sin(this.camRoll);
    this.camera.up
      .set(
        _camUp.x * rc + _camRight.x * rs,
        _camUp.y * rc + _camRight.y * rs,
        _camUp.z * rc + _camRight.z * rs,
      )
      .normalize();
    _lookTarget.set(this.camOffsetX, this.camY, this.camOffsetZ);
    this.camera.lookAt(_lookTarget);
    this.keyLight.position.set(this.camOffsetX + 32, this.camY + 34, this.camOffsetZ + 4);
    this.keyLight.target.position.set(this.camOffsetX, this.camY - 2, this.camOffsetZ);

    this.particles.update(dt);
    this.rings.update(dt);
    this.veil.update(dt);

    if (p >= 1) {
      this.finalizeFreshBoard(true);
    }
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;
    this.activeUniforms.uTime.value = this.elapsed;

    if (this.resetActive) {
      this.stepResetDescent(dt);
      return;
    }

    // Smoothly glide Boss Mode blend and continuous atmosphere toward current stack level
    const targetBoss = this.asiaMode ? 1 : 0;
    let atmoDirty = false;
    const bossDiff = targetBoss - this.bossBlend;
    if (Math.abs(bossDiff) > 0.001) {
      this.bossBlend += bossDiff * (1 - Math.exp(-5.6 * dt));
      if (Math.abs(targetBoss - this.bossBlend) <= 0.001) {
        this.bossBlend = targetBoss;
      }
      atmoDirty = true;
      if (this.phase === 'title') {
        this.recolorTitleBlocks();
      }
    }

    const levelDiff = this.targetLevel - this.visualLevel;
    if (Math.abs(levelDiff) > 0.001) {
      this.visualLevel += levelDiff * (1 - Math.exp(-2.8 * dt));
      if (Math.abs(this.targetLevel - this.visualLevel) <= 0.001) {
        this.visualLevel = this.targetLevel;
      }
      atmoDirty = true;
    }
    const isStrobeNow =
      this.phase === 'playing' &&
      !this.resetActive &&
      this.pendingGameOverTimer <= 0 &&
      this.asiaMode &&
      this.activeModifiers.includes(8);
    if (atmoDirty && !isStrobeNow) {
      this.applyAtmosphere(this.visualLevel, false);
    }

    // Visual effects continue ticking during hitstop for crisp tactile feel
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }
    const simDt = this.hitstopTimer > 0 ? 0 : dt;

    // Victory 100 exact wall-clock timeline:
    // 0..6s: startled mom zooms in, shakes, shrinks away
    // 6..8s: 2s blank dramatic pause
    // 8..21.2s: message + smirk slowly grows (3.2s) then rests still for 10s -> return to title
    if (this.phase === 'victory' && this.celebration && this.celebration.kind === 'victory100') {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedSec = (nowMs - this.victoryTimer) / 1000;
      if (elapsedSec >= 6.0 && elapsedSec < 8.0 && this.celebration.step === 1) {
        this.celebration = { kind: 'victory100', step: 2 };
        this.syncBodyState();
        this.emitHud();
      } else if (elapsedSec >= 8.0 && this.celebration.step !== 3) {
        this.celebration = { kind: 'victory100', step: 3 };
        this.syncBodyState();
        this.emitHud();
      } else if (elapsedSec >= 21.2) {
        this.returnToTitle();
        return;
      }
    }

    // Pending defeat beat timer
    if (this.phase === 'playing' && this.pendingGameOverTimer > 0) {
      this.pendingGameOverTimer -= dt;
      if (this.pendingGameOverTimer <= 0) {
        this.pendingGameOverTimer = 0;
        this.finalizeGameOver();
      }
    }

    // Oscillate moving tower (Modifier 2) & active sliding slab (with optional Modifier 1)
    if (
      this.phase === 'playing' &&
      this.activeBlock &&
      simDt > 0 &&
      !this.activeMathQuiz &&
      !this.celebration
    ) {
      const a = this.activeBlock;
      const target = this.blocks[this.blocks.length - 1];
      const mod2Active = this.asiaMode && this.activeModifiers.includes(2);
      this.activeBlockElapsed += simDt;

      // Gradually accelerate normal-speed Asia blocks (excluding Mod 1 & Mod 5) so players can't stall timing
      const normalSpeedMult = this.asiaMode
        ? computeAsiaNormalSpeedMultiplier(this.activeBlockElapsed, a.index, this.activeModifiers)
        : 1;
      const effectiveSpeed = a.speed * normalSpeedMult;

      if (mod2Active) {
        const angularRate = effectiveSpeed / Math.max(2, a.swingRadius);
        this.towerPhase += angularRate * this.towerSpeedRatio * simDt;
        const nextOff = computeTowerOffset(a.axis, a.swingRadius, this.towerPhase);
        if (a.axis === 'x') {
          this.towerOffsetX = nextOff.x;
          this.towerOffsetZ = THREE.MathUtils.damp(this.towerOffsetZ, 0, 7.5, simDt);
        } else {
          this.towerOffsetZ = nextOff.z;
          this.towerOffsetX = THREE.MathUtils.damp(this.towerOffsetX, 0, 7.5, simDt);
        }
      } else {
        this.towerOffsetX = THREE.MathUtils.damp(this.towerOffsetX, 0, 5.5, simDt);
        this.towerOffsetZ = THREE.MathUtils.damp(this.towerOffsetZ, 0, 5.5, simDt);
        if (Math.abs(this.towerOffsetX) < 0.002) this.towerOffsetX = 0;
        if (Math.abs(this.towerOffsetZ) < 0.002) this.towerOffsetZ = 0;
      }
      this.towerGroup.position.set(this.towerOffsetX, 0, this.towerOffsetZ);

      const targetWorldCx = (target ? target.cx : 0) + this.towerOffsetX;
      const targetWorldCz = (target ? target.cz : 0) + this.towerOffsetZ;
      const targetW = target ? target.width : GAME_CONFIG.baseSize;
      const targetD = target ? target.depth : GAME_CONFIG.baseSize;

      let hesitating = false;
      if (this.asiaMode && this.activeModifiers.includes(1)) {
        const oldX = a.cx;
        const oldZ = a.cz;
        const prevAxis = a.axis;
        const result = stepAsiaBlockMotion(
          a,
          targetWorldCx,
          targetWorldCz,
          targetW,
          targetD,
          this.asiaMotion,
          simDt,
        );
        hesitating = result.hesitating;

        if (result.axisFlipped && target) {
          a.swingCenter = a.axis === 'x' ? target.cx : target.cz;
          if (mod2Active) {
            const blockStartPhase = a.direction === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
            this.towerPhase = blockStartPhase + Math.PI * (0.68 + Math.random() * 0.64);
          }
        }
        if (result.wrapped && target) {
          this.particles.emitPerfectBurst(
            prevAxis === 'x' ? oldX : targetWorldCx,
            a.cy,
            prevAxis === 'z' ? oldZ : targetWorldCz,
            a.width * 0.35,
            a.depth * 0.35,
            0,
            false,
          );
          this.particles.emitPerfectBurst(
            a.axis === 'x' ? a.cx : targetWorldCx,
            a.cy,
            a.axis === 'z' ? a.cz : targetWorldCz,
            a.width * 0.35,
            a.depth * 0.35,
            0,
            false,
          );
        }
      } else {
        const curPos = a.axis === 'x' ? a.cx : a.cz;
        const next = stepOscillation(curPos, a.direction, a.swingCenter, a.swingRadius, effectiveSpeed, simDt);
        a.direction = next.dir;
        if (a.axis === 'x') a.cx = next.pos;
        else a.cz = next.pos;
      }

      if (target) {
        if (a.axis === 'x') a.cz = targetWorldCz;
        else a.cx = targetWorldCx;
      }

      const jitter = hesitating && !this.reducedMotion ? Math.sin(this.elapsed * 58) * 0.14 : 0;
      const drawX = a.axis === 'x' ? a.cx + jitter : a.cx;
      const drawZ = a.axis === 'z' ? a.cz + jitter : a.cz;
      this.activeMesh.position.set(drawX, a.cy, drawZ);

      // Modifier 10: rapidly spin the moving block continuously around its vertical axis
      if (this.asiaMode && this.activeModifiers.includes(10)) {
        const spinRate = this.reducedMotion ? 4.2 : GAME_CONFIG.asiaSpinSpeed;
        this.activeSpinAngle += spinRate * simDt;
        this.activeMesh.rotation.set(0, this.activeSpinAngle, 0);
      } else if (this.activeSpinAngle !== 0) {
        this.activeSpinAngle = 0;
        this.activeMesh.rotation.set(0, 0, 0);
      }

      if (this.activeFade < 1) {
        this.activeFade = Math.min(1, this.activeFade + dt * 4.8);
        this.activeMat.opacity = 1 - Math.pow(1 - this.activeFade, 3);
        if (this.activeFade >= 1) {
          this.activeMat.transparent = false;
          this.activeMat.opacity = 1;
        }
      }

      const activeAxisPos = a.axis === 'x' ? a.cx : a.cz;
      const targetAxisCenter = a.axis === 'x' ? targetWorldCx : targetWorldCz;
      const distToCenter = Math.abs(activeAxisPos - targetAxisCenter);
      const near = 1 - clamp(distToCenter / (GAME_CONFIG.perfectThreshold * 4.5), 0, 1);
      this.guideMat.opacity = 0.16 + near * near * 0.44;
    } else if (this.phase === 'gameover') {
      this.towerOffsetX = THREE.MathUtils.damp(this.towerOffsetX, 0, 3.2, dt);
      this.towerOffsetZ = THREE.MathUtils.damp(this.towerOffsetZ, 0, 3.2, dt);
      this.towerGroup.position.set(this.towerOffsetX, 0, this.towerOffsetZ);
    }

    // Modifier 8: rapid random color strobe on sky backdrop and every slab (cleanly restored when inactive)
    const strobeActive =
      this.phase === 'playing' &&
      !this.resetActive &&
      this.pendingGameOverTimer <= 0 &&
      !this.activeMathQuiz &&
      !this.celebration &&
      this.asiaMode &&
      this.activeModifiers.includes(8);
    if (strobeActive) {
      this.strobeWasActive = true;
      this.strobeTimer -= dt;
      if (this.strobeTimer <= 0) {
        this.strobeTimer = this.reducedMotion ? 0.28 : GAME_CONFIG.asiaStrobeInterval;
        this.triggerStrobeFlash();
      }
    } else if (this.strobeWasActive) {
      this.strobeWasActive = false;
      this.strobeTimer = 0;
      this.applyAtmosphere(this.visualLevel, true);
      this.restorePlacedColors();
    }

    // Spring-damper landing bounce & emissive flash decay for recently placed blocks
    let instMatrixDirty = false;
    let instFlashDirty = false;
    const scanStart = Math.max(0, this.blockAnims.length - 12);
    for (let i = scanStart; i < this.blockAnims.length; i++) {
      const anim = this.blockAnims[i];
      if (!anim.dirty) continue;

      const stiffness = 210;
      const damping = 16;
      const ay = (1 - anim.scaleY) * stiffness - anim.velY * damping;
      anim.velY += ay * dt;
      anim.scaleY += anim.velY * dt;

      const axz = (1 - anim.scaleXZ) * stiffness - anim.velXZ * damping;
      anim.velXZ += axz * dt;
      anim.scaleXZ += anim.velXZ * dt;

      anim.flash = Math.max(0, anim.flash - dt * 2.4);

      if (
        Math.abs(1 - anim.scaleY) < 0.001 &&
        Math.abs(anim.velY) < 0.005 &&
        Math.abs(1 - anim.scaleXZ) < 0.001 &&
        anim.flash <= 0.001
      ) {
        anim.scaleY = 1;
        anim.velY = 0;
        anim.scaleXZ = 1;
        anim.velXZ = 0;
        anim.flash = 0;
        anim.dirty = false;
      }

      this.writePlacedInstance(i);
      instMatrixDirty = true;
      instFlashDirty = true;
    }
    if (instMatrixDirty) this.placedMesh.instanceMatrix.needsUpdate = true;
    if (instFlashDirty) this.placedFlashAttr.needsUpdate = true;

    // Step tumbling overhang pool
    let overhangDirty = false;
    const minOverhangY = this.camY - GAME_CONFIG.overhangDespawnBelow;
    for (let i = 0; i < OVERHANG_POOL_SIZE; i++) {
      const b = this.overhangBodies[i];
      if (!b.active) continue;
      const alive = stepOverhangBody(b, simDt, minOverhangY);
      if (alive) {
        const fade = b.age > b.maxAge - 0.35 ? clamp((b.maxAge - b.age) / 0.35, 0, 1) : 1;
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.set(b.rx, b.ry, b.rz);
        _dummy.scale.set(b.width * fade, b.height * fade, b.depth * fade);
      } else {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0, 0, 0);
      }
      _dummy.updateMatrix();
      this.overhangMesh.setMatrixAt(i, _dummy.matrix);
      overhangDirty = true;
    }
    if (overhangDirty) this.overhangMesh.instanceMatrix.needsUpdate = true;

    // Camera exponential damping, title breathing parallax & decaying trauma shake
    const camLambda = this.phase === 'gameover' ? 2.8 : 5.2;
    this.camY = THREE.MathUtils.damp(this.camY, this.camTargetY, camLambda, dt);
    const prevZoom = this.camZoom;
    this.camZoom = THREE.MathUtils.damp(this.camZoom, this.camTargetZoom, 3.0, dt);
    if (Math.abs(this.camZoom - prevZoom) > 0.0002) {
      this.applyCameraFrustum();
    }

    let orbitAngle = Math.PI * 0.25;
    let targetOx = 0;
    let targetOz = 0;
    if (this.phase === 'title' && !this.reducedMotion) {
      orbitAngle += Math.sin(this.elapsed * 0.42) * 0.09 + this.pointerNdcX * 0.12;
      targetOx = this.pointerNdcX * 0.6;
      targetOz = this.pointerNdcY * 0.4;
    } else if (this.phase === 'gameover' && !this.reducedMotion) {
      orbitAngle += Math.sin(this.elapsed * 0.28) * 0.06;
    } else if (this.blocks.length > 0) {
      const top = this.blocks[this.blocks.length - 1];
      targetOx = top.cx * 0.45;
      targetOz = top.cz * 0.45;
    }

    this.camOffsetX = THREE.MathUtils.damp(this.camOffsetX, targetOx, 3.5, dt);
    this.camOffsetZ = THREE.MathUtils.damp(this.camOffsetZ, targetOz, 3.5, dt);

    let shakeRight = 0;
    let shakeUp = 0;
    let shakeRoll = 0;
    if (this.trauma > 0) {
      const sq = this.trauma * this.trauma * (this.reducedMotion ? 0.15 : 0.42);
      shakeRight = Math.sin(this.elapsed * 67) * sq;
      shakeUp = Math.cos(this.elapsed * 83) * sq;
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
    }

    // Modifier 9: violent earthquake shake across screen X/Y + micro camera roll tremors
    const continuousShakeActive =
      this.phase === 'playing' &&
      !this.resetActive &&
      this.pendingGameOverTimer <= 0 &&
      !this.activeMathQuiz &&
      !this.celebration &&
      this.asiaMode &&
      this.activeModifiers.includes(9);
    if (continuousShakeActive) {
      const t = this.elapsed;
      const amp = this.reducedMotion ? 0.65 : 4.2;
      const aftershock = this.reducedMotion ? 0 : Math.pow(Math.abs(Math.sin(t * 7.2)), 5) * 2.4;
      const mag = amp + aftershock;
      shakeRight +=
        Math.sin(t * 47) * mag * 0.64 +
        Math.cos(t * 79) * mag * 0.38 +
        Math.sin(t * 113) * mag * 0.22;
      shakeUp +=
        Math.cos(t * 53) * mag * 0.62 +
        Math.sin(t * 89) * mag * 0.36 +
        Math.cos(t * 127) * mag * 0.22;
      if (!this.reducedMotion) {
        shakeRoll = Math.sin(t * 31) * 0.068 + Math.cos(t * 59) * 0.042;
      }
    }

    const goalRoll = this.phase === 'playing' ? this.targetCamRoll : 0;
    let rollDelta = goalRoll - this.camRoll;
    while (rollDelta > Math.PI) rollDelta -= Math.PI * 2;
    while (rollDelta < -Math.PI) rollDelta += Math.PI * 2;
    if (Math.abs(rollDelta) > 0.0005) {
      this.camRoll += rollDelta * (1 - Math.exp(-5.4 * dt));
    } else {
      this.camRoll = goalRoll;
    }

    const renderRoll = this.camRoll + shakeRoll;
    this.lastOrbitAngle = orbitAngle;
    const horizDist = CAMERA_ISO_DIST * Math.SQRT2;
    const baseCamX = this.camOffsetX + Math.cos(orbitAngle) * horizDist;
    const baseCamY = this.camY + CAMERA_ISO_ELEV;
    const baseCamZ = this.camOffsetZ + Math.sin(orbitAngle) * horizDist;

    _camFwd
      .set(this.camOffsetX - baseCamX, this.camY - baseCamY, this.camOffsetZ - baseCamZ)
      .normalize();
    _camRight.crossVectors(_camFwd, THREE.Object3D.DEFAULT_UP).normalize();
    _camUp.crossVectors(_camRight, _camFwd).normalize();

    if (Math.abs(renderRoll) > 0.0005) {
      const cRoll = Math.cos(renderRoll);
      const sRoll = Math.sin(renderRoll);
      this.camera.up
        .set(
          _camUp.x * cRoll + _camRight.x * sRoll,
          _camUp.y * cRoll + _camRight.y * sRoll,
          _camUp.z * cRoll + _camRight.z * sRoll,
        )
        .normalize();
    } else {
      this.camera.up.set(0, 1, 0);
    }

    // Apply earthquake shake strictly in screen space (left/right & up/down) to BOTH position and look target
    const offX = _camRight.x * shakeRight + _camUp.x * shakeUp;
    const offY = _camRight.y * shakeRight + _camUp.y * shakeUp;
    const offZ = _camRight.z * shakeRight + _camUp.z * shakeUp;

    this.camera.position.set(baseCamX + offX, baseCamY + offY, baseCamZ + offZ);
    _lookTarget.set(this.camOffsetX + offX, this.camY + offY, this.camOffsetZ + offZ);
    this.camera.lookAt(_lookTarget);

    // Track key light & tight shadow frustum with the active tower summit (including Mod 2 horizontal sway)
    this.keyLight.position.set(
      this.camOffsetX + this.towerOffsetX + 32,
      this.camY + 34,
      this.camOffsetZ + this.towerOffsetZ + 4,
    );
    this.keyLight.target.position.set(
      this.camOffsetX + this.towerOffsetX,
      this.camY - 2,
      this.camOffsetZ + this.towerOffsetZ,
    );

    this.particles.update(dt);
    this.rings.update(dt);
    this.veil.update(dt);
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer || this.disposed) return;
    const gl = this.renderer.getContext();
    if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
      const gl2 = gl as WebGL2RenderingContext;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl2.deleteSync(sync);
          return;
        }
        const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
        if (status === gl2.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl2.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(immediate = false): void {
    if (this.disposed) return;
    if (immediate) {
      this.frameId = requestAnimationFrame(this.tick);
    } else if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (): void => {
    if (this.disposed || !this.renderer) return;
    const now = performance.now();
    const rawDt = Math.max(0, (now - this.lastTickMs) / 1000);
    this.lastTickMs = now;
    const dt = Math.min(rawDt, GAME_CONFIG.maxDt);

    if (this.phase !== 'paused' && !this.webglError) {
      this.stepSimulation(dt);
    }

    if (!this.webglError) {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextFrame(false);
  };

  private syncBodyState(): void {
    if (typeof document === 'undefined') return;
    document.body.dataset.state = this.phase;
    document.body.dataset.score = String(this.score);
    document.body.dataset.resetting = this.resetActive ? 'true' : 'false';
    document.body.dataset.asiaMode = this.asiaMode ? 'true' : 'false';
    document.body.dataset.asiaGoal = String(this.asiaGoal);
    document.body.dataset.asiaModifiers = this.activeModifiers.join(',');
    document.body.dataset.cameraShift = this.cameraShiftSlot;
    document.body.dataset.stacksSinceMath = String(this.stacksSinceMath);
    document.body.dataset.combo = String(this.streak.combo);
    document.body.dataset.mathQuiz = this.activeMathQuiz ? String(this.activeMathQuiz.id) : '';
    document.body.dataset.celebration = this.celebration
      ? `${this.celebration.kind}:${this.celebration.step}`
      : '';
  }

  private emitHud(): void {
    this.onHudChange({
      phase: this.phase,
      score: this.score,
      endScore: this.endScore,
      streakPips: this.streak.streakPips,
      combo: this.streak.combo,
      nextIsRestore: Boolean(this.activeBlock?.isFullRestore),
      callout: this.callout,
      webglError: this.webglError,
      asiaMode: this.asiaMode,
      asiaGoal: this.asiaGoal,
      mathQuiz: this.activeMathQuiz
        ? {
            id: this.activeMathQuiz.id,
            title: this.activeMathQuiz.title,
            prompt: this.activeMathQuiz.prompt,
            answerUnit: this.activeMathQuiz.answerUnit,
          }
        : null,
      celebration: this.celebration,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.resizeObserver?.disconnect();

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }

    this.textures?.dispose();
    this.sky?.dispose();
    this.veil?.dispose();
    this.pedestal?.dispose();
    this.particles?.dispose();
    this.rings?.dispose();
    this.unitBoxGeo?.dispose();
    this.placedMesh?.geometry.dispose();
    this.placedMat?.dispose();
    this.activeMat?.dispose();
    this.guideGeo?.dispose();
    this.guideMat?.dispose();
    this.overhangMesh?.geometry.dispose();
    this.overhangMat?.dispose();
    this.envRenderTarget?.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.mountEl) {
        this.mountEl.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
  }
}
