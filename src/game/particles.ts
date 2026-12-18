import * as THREE from 'three';
import type { SeamLine } from './types';

const AMBIENT_COUNT = 300;
const BURST_COUNT = 480;

const AMBIENT_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uScalePerUnit;
  uniform float uMotionScale;
  uniform float uGlobalAlpha;

  attribute vec3 aDrift;
  attribute vec4 aSpeedPhase; // speedX, speedY, speedZ, phase
  attribute vec4 aParams;     // baseSize, maxAlpha, twinkleSpeed, glyphType (0=star, 1=firefly)
  attribute vec2 aLife;       // spawnTime, fadeInDur (<=0 means inactive)

  varying float vAlpha;
  varying float vGlyph;
  varying float vRot;

  void main() {
    if (aLife.y <= 0.0) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAlpha = 0.0;
      vGlyph = 0.0;
      vRot = 0.0;
      return;
    }

    float age = max(0.0, uTime - aLife.x);
    float fadeIn = clamp(age / aLife.y, 0.0, 1.0);
    fadeIn = 1.0 - pow(1.0 - fadeIn, 3.0);

    float t = uTime * uMotionScale;
    float ph = aSpeedPhase.w;
    vec3 pos = position;
    pos.x += sin(t * aSpeedPhase.x + ph) * aDrift.x;
    pos.y += sin(t * aSpeedPhase.y + ph * 1.37) * aDrift.y;
    pos.z += cos(t * aSpeedPhase.z + ph * 0.83) * aDrift.z;

    float pulse = 0.5 + 0.5 * sin(t * aParams.z + ph * 2.1);
    vAlpha = fadeIn * aParams.y * (0.36 + 0.64 * pulse) * uGlobalAlpha;
    vGlyph = aParams.w;
    vRot = t * (0.28 + aSpeedPhase.x * 0.5) + ph;

    float sizePx = aParams.x * (0.72 + 0.42 * pulse) * uScalePerUnit;
    gl_PointSize = clamp(sizePx, 0.0, 56.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AMBIENT_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uTint;
  varying float vAlpha;
  varying float vGlyph;
  varying float vRot;

  // Concave 4-point sparkle star silhouette (matches user's SVG sparkle analytically at any DPR)
  float starMask(vec2 p) {
    vec2 a = abs(p);
    float d = pow(pow(a.x, 0.62) + pow(a.y, 0.62), 1.0 / 0.62);
    float core = 1.0 - smoothstep(0.18, 0.46, d);
    float glow = exp(-dot(p, p) * 14.0) * 0.55;
    return clamp(core + glow, 0.0, 1.0);
  }

  // Soft luminous firefly orb inspired by michalzalobny's fireFlies shader
  float fireflyMask(vec2 p) {
    float d = length(p);
    return clamp(0.055 / (d + 0.03) - 0.11, 0.0, 1.0);
  }

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 rp = mat2(c, -s, s, c) * p;

    float m = mix(starMask(rp), fireflyMask(p), vGlyph);
    float alpha = m * vAlpha;
    if (alpha <= 0.005) discard;
    gl_FragColor = vec4(uTint, alpha);
  }
`;

const BURST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uScalePerUnit;

  attribute vec3 aVel;
  attribute vec4 aTiming; // spawnTime, life, size, glyphType (0=star, 1=spark)
  attribute vec3 aColor;
  attribute float aGravity;

  varying float vAlpha;
  varying float vGlyph;
  varying float vRot;
  varying vec3 vColor;

  void main() {
    float life = aTiming.y;
    float age = uTime - aTiming.x;
    if (life <= 0.0 || age < 0.0 || age >= life) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAlpha = 0.0;
      vGlyph = 0.0;
      vRot = 0.0;
      vColor = vec3(1.0);
      return;
    }

    float u = age / life;
    // Slight exponential drag feel on initial burst velocity
    float dragT = (1.0 - exp(-age * 2.2)) / 2.2;
    vec3 pos = position + aVel * dragT;
    pos.y += 0.5 * aGravity * age * age;

    float scale = (1.0 - u * u) * smoothstep(0.0, 0.08, u);
    vAlpha = (1.0 - pow(u, 1.7)) * smoothstep(0.0, 0.06, u);
    vGlyph = aTiming.w;
    vRot = age * 4.5 + aTiming.x * 7.0;
    vColor = aColor;

    gl_PointSize = clamp(aTiming.z * scale * uScalePerUnit, 0.0, 64.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const BURST_FRAG = /* glsl */ `
  precision mediump float;
  varying float vAlpha;
  varying float vGlyph;
  varying float vRot;
  varying vec3 vColor;

  float starMask(vec2 p) {
    vec2 a = abs(p);
    float d = pow(pow(a.x, 0.62) + pow(a.y, 0.62), 1.0 / 0.62);
    return clamp(1.0 - smoothstep(0.2, 0.48, d), 0.0, 1.0);
  }

  float sparkMask(vec2 p) {
    float d = length(p);
    return clamp(1.0 - smoothstep(0.14, 0.48, d), 0.0, 1.0);
  }

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 rp = mat2(c, -s, s, c) * p;

    float m = mix(starMask(rp), sparkMask(p), vGlyph);
    float alpha = m * vAlpha;
    if (alpha <= 0.005) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

/**
 * Unified, zero-GC GPU particle system (2 draw calls total):
 *  - 300 ambient 4-point star sparkles & firefly motes orbiting the tower
 *  - 480 burst seam chips & celebratory perfect sparks evaluated strictly on the GPU
 */
export class ParticleSystem {
  public readonly group = new THREE.Group();

  private readonly ambientGeo: THREE.BufferGeometry;
  private readonly ambientMat: THREE.ShaderMaterial;
  private readonly ambPos = new Float32Array(AMBIENT_COUNT * 3);
  private readonly ambDrift = new Float32Array(AMBIENT_COUNT * 3);
  private readonly ambSpeedPhase = new Float32Array(AMBIENT_COUNT * 4);
  private readonly ambParams = new Float32Array(AMBIENT_COUNT * 4);
  private readonly ambLife = new Float32Array(AMBIENT_COUNT * 2);
  private ambCursor = 0;
  private ambDirty = false;

  private readonly burstGeo: THREE.BufferGeometry;
  private readonly burstMat: THREE.ShaderMaterial;
  private readonly bPos = new Float32Array(BURST_COUNT * 3);
  private readonly bVel = new Float32Array(BURST_COUNT * 3);
  private readonly bTiming = new Float32Array(BURST_COUNT * 4);
  private readonly bColor = new Float32Array(BURST_COUNT * 3);
  private readonly bGravity = new Float32Array(BURST_COUNT);
  private burstCursor = 0;
  private burstDirty = false;

  private time = 0;
  private globalAlpha = 0.85;
  private targetGlobalAlpha = 0.85;
  private readonly reducedMotion: boolean;

  constructor(reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;

    this.ambientGeo = new THREE.BufferGeometry();
    this.ambientGeo.setAttribute('position', new THREE.BufferAttribute(this.ambPos, 3));
    this.ambientGeo.setAttribute('aDrift', new THREE.BufferAttribute(this.ambDrift, 3));
    this.ambientGeo.setAttribute('aSpeedPhase', new THREE.BufferAttribute(this.ambSpeedPhase, 4));
    this.ambientGeo.setAttribute('aParams', new THREE.BufferAttribute(this.ambParams, 4));
    this.ambientGeo.setAttribute('aLife', new THREE.BufferAttribute(this.ambLife, 2));

    this.ambientMat = new THREE.ShaderMaterial({
      vertexShader: AMBIENT_VERT,
      fragmentShader: AMBIENT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uScalePerUnit: { value: 24 },
        uMotionScale: { value: reducedMotion ? 0.18 : 1.0 },
        uGlobalAlpha: { value: this.globalAlpha },
        uTint: { value: new THREE.Color(0xffffff) },
      },
    });

    const ambientPoints = new THREE.Points(this.ambientGeo, this.ambientMat);
    ambientPoints.frustumCulled = false;
    ambientPoints.renderOrder = 30;
    this.group.add(ambientPoints);

    this.burstGeo = new THREE.BufferGeometry();
    this.burstGeo.setAttribute('position', new THREE.BufferAttribute(this.bPos, 3));
    this.burstGeo.setAttribute('aVel', new THREE.BufferAttribute(this.bVel, 3));
    this.burstGeo.setAttribute('aTiming', new THREE.BufferAttribute(this.bTiming, 4));
    this.burstGeo.setAttribute('aColor', new THREE.BufferAttribute(this.bColor, 3));
    this.burstGeo.setAttribute('aGravity', new THREE.BufferAttribute(this.bGravity, 1));

    this.burstMat = new THREE.ShaderMaterial({
      vertexShader: BURST_VERT,
      fragmentShader: BURST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uScalePerUnit: { value: 24 },
      },
    });

    const burstPoints = new THREE.Points(this.burstGeo, this.burstMat);
    burstPoints.frustumCulled = false;
    burstPoints.renderOrder = 35;
    this.group.add(burstPoints);
  }

  public setTint(hex: number): void {
    (this.ambientMat.uniforms.uTint.value as THREE.Color).setHex(hex);
  }

  public setTintColor(color: THREE.Color): void {
    (this.ambientMat.uniforms.uTint.value as THREE.Color).copy(color);
  }

  public setScalePerUnit(pxPerWorldUnit: number): void {
    this.ambientMat.uniforms.uScalePerUnit.value = pxPerWorldUnit;
    this.burstMat.uniforms.uScalePerUnit.value = pxPerWorldUnit;
  }

  public setAmbientVisible(visible: boolean): void {
    this.targetGlobalAlpha = visible ? 0.92 : 0.28;
  }

  public reset(): void {
    this.ambLife.fill(0);
    this.bTiming.fill(0);
    this.ambCursor = 0;
    this.burstCursor = 0;
    this.ambDirty = true;
    this.burstDirty = true;
  }

  public seedAmbient(
    count: number,
    minY: number,
    maxY: number,
    centerX = 0,
    centerZ = 0,
    prewarm = false,
  ): void {
    const actual = this.reducedMotion ? Math.ceil(count * 0.4) : count;
    const spanY = Math.max(2, maxY - minY);
    for (let k = 0; k < actual; k++) {
      const i = this.ambCursor;
      this.ambCursor = (this.ambCursor + 1) % AMBIENT_COUNT;

      // Distribute on a ring around the tower so motes frame rather than occlude the block face
      const angle = Math.random() * Math.PI * 2;
      const radius = 7.4 + Math.random() * 8.6;
      const x = centerX + Math.cos(angle) * radius;
      const z = centerZ + Math.sin(angle) * radius;
      const y = minY + Math.random() * spanY;

      const i3 = i * 3;
      this.ambPos[i3] = x;
      this.ambPos[i3 + 1] = y;
      this.ambPos[i3 + 2] = z;

      this.ambDrift[i3] = 0.35 + Math.random() * 1.1;
      this.ambDrift[i3 + 1] = 0.3 + Math.random() * 0.9;
      this.ambDrift[i3 + 2] = 0.35 + Math.random() * 1.1;

      const i4 = i * 4;
      this.ambSpeedPhase[i4] = 0.22 + Math.random() * 0.42;
      this.ambSpeedPhase[i4 + 1] = 0.18 + Math.random() * 0.36;
      this.ambSpeedPhase[i4 + 2] = 0.22 + Math.random() * 0.42;
      this.ambSpeedPhase[i4 + 3] = Math.random() * Math.PI * 2;

      const isFirefly = Math.random() < 0.42 ? 1.0 : 0.0;
      this.ambParams[i4] = isFirefly ? 0.55 + Math.random() * 0.65 : 0.48 + Math.random() * 0.62;
      this.ambParams[i4 + 1] = 0.45 + Math.random() * 0.42;
      this.ambParams[i4 + 2] = 1.4 + Math.random() * 2.6;
      this.ambParams[i4 + 3] = isFirefly;

      const i2 = i * 2;
      this.ambLife[i2] = prewarm ? this.time - 1.2 : this.time;
      this.ambLife[i2 + 1] = 0.45 + Math.random() * 0.55;
    }
    this.ambDirty = true;
  }

  private pushBurst(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    glyph: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
  ): void {
    const i = this.burstCursor;
    this.burstCursor = (this.burstCursor + 1) % BURST_COUNT;

    const i3 = i * 3;
    this.bPos[i3] = x;
    this.bPos[i3 + 1] = y;
    this.bPos[i3 + 2] = z;

    this.bVel[i3] = vx;
    this.bVel[i3 + 1] = vy;
    this.bVel[i3 + 2] = vz;

    const i4 = i * 4;
    this.bTiming[i4] = this.time;
    this.bTiming[i4 + 1] = life;
    this.bTiming[i4 + 2] = size;
    this.bTiming[i4 + 3] = glyph;

    this.bColor[i3] = r;
    this.bColor[i3 + 1] = g;
    this.bColor[i3 + 2] = b;

    this.bGravity[i] = gravity;
    this.burstDirty = true;
  }

  public emitSeamBurst(seam: SeamLine, count: number, color: THREE.Color): void {
    const actual = this.reducedMotion ? Math.min(10, Math.ceil(count * 0.35)) : count;
    const crossSpan = seam.maxCross - seam.minCross;
    for (let k = 0; k < actual; k++) {
      const t = Math.random();
      const cross = seam.minCross + t * crossSpan;
      const jitter = (Math.random() - 0.5) * 0.25;
      const x = seam.axis === 'x' ? seam.coord + jitter : cross;
      const z = seam.axis === 'z' ? seam.coord + jitter : cross;
      const y = seam.y + (Math.random() - 0.5) * 1.4;

      const out = (2.5 + Math.random() * 8.5) * seam.sign;
      const spread = (Math.random() - 0.5) * 4.5;
      const vx = seam.axis === 'x' ? out : spread;
      const vz = seam.axis === 'z' ? out : spread;
      const vy = 2.0 + Math.random() * 8.0;

      const isBright = Math.random() < 0.45;
      const mix = isBright ? 0.85 : 0.45;
      const r = THREE.MathUtils.lerp(color.r, 1.0, mix);
      const g = THREE.MathUtils.lerp(color.g, 1.0, mix);
      const b = THREE.MathUtils.lerp(color.b, 1.0, mix);

      this.pushBurst(
        x,
        y,
        z,
        vx,
        vy,
        vz,
        0.55 + Math.random() * 0.5,
        0.38 + Math.random() * 0.52,
        Math.random() < 0.3 ? 0.0 : 1.0,
        r,
        g,
        b,
        -16.0,
      );
    }
  }

  public emitPerfectBurst(
    cx: number,
    y: number,
    cz: number,
    width: number,
    depth: number,
    combo: number,
    isRestore: boolean,
  ): void {
    const baseCount = isRestore ? 60 : Math.min(44, 22 + combo * 4);
    const actual = this.reducedMotion ? 10 : baseCount;
    const hw = width * 0.5;
    const hd = depth * 0.5;

    for (let k = 0; k < actual; k++) {
      // Sample uniformly around the 4 perimeter edges of the snapped slab
      const edge = k % 4;
      const u = (Math.random() - 0.5) * 2;
      let ox = 0;
      let oz = 0;
      let nx = 0;
      let nz = 0;
      if (edge === 0) {
        ox = u * hw;
        oz = -hd;
        nz = -1;
      } else if (edge === 1) {
        ox = u * hw;
        oz = hd;
        nz = 1;
      } else if (edge === 2) {
        ox = -hw;
        oz = u * hd;
        nx = -1;
      } else {
        ox = hw;
        oz = u * hd;
        nx = 1;
      }

      const speed = (isRestore ? 6.5 : 4.2) + Math.random() * 7.2;
      const vx = nx * speed + (Math.random() - 0.5) * 2.4;
      const vz = nz * speed + (Math.random() - 0.5) * 2.4;
      const vy = (isRestore ? 6.5 : 3.6) + Math.random() * 7.5;

      const warmGold = isRestore || (combo >= 4 && Math.random() < 0.5);
      const r = 1.0;
      const g = warmGold ? 0.94 : 0.98;
      const b = warmGold ? 0.72 : 1.0;

      this.pushBurst(
        cx + ox,
        y + 0.15,
        cz + oz,
        vx,
        vy,
        vz,
        (isRestore ? 0.95 : 0.7) + Math.random() * 0.45,
        (isRestore ? 0.68 : 0.52) + Math.random() * 0.55,
        0.0,
        r,
        g,
        b,
        isRestore ? -4.5 : -3.0,
      );
    }
  }

  public update(dt: number): void {
    this.time += dt;
    this.globalAlpha = THREE.MathUtils.damp(this.globalAlpha, this.targetGlobalAlpha, 5.5, dt);

    this.ambientMat.uniforms.uTime.value = this.time;
    this.ambientMat.uniforms.uGlobalAlpha.value = this.globalAlpha;
    this.burstMat.uniforms.uTime.value = this.time;

    if (this.ambDirty) {
      this.ambientGeo.attributes.position.needsUpdate = true;
      this.ambientGeo.attributes.aDrift.needsUpdate = true;
      this.ambientGeo.attributes.aSpeedPhase.needsUpdate = true;
      this.ambientGeo.attributes.aParams.needsUpdate = true;
      this.ambientGeo.attributes.aLife.needsUpdate = true;
      this.ambDirty = false;
    }

    if (this.burstDirty) {
      this.burstGeo.attributes.position.needsUpdate = true;
      this.burstGeo.attributes.aVel.needsUpdate = true;
      this.burstGeo.attributes.aTiming.needsUpdate = true;
      this.burstGeo.attributes.aColor.needsUpdate = true;
      this.burstGeo.attributes.aGravity.needsUpdate = true;
      this.burstDirty = false;
    }
  }

  public dispose(): void {
    this.ambientGeo.dispose();
    this.ambientMat.dispose();
    this.burstGeo.dispose();
    this.burstMat.dispose();
  }
}
