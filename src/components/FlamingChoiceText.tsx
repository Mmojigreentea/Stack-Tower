import { useEffect, useRef, useState } from 'react';

interface FlamingChoiceTextProps {
  text: string;
}

interface SparkParticle {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'spark' | 'ember' | 'smoke';
  phase: number;
  curl: number;
}

const MASK_W = 1024;
const MASK_H = 512;

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Real-time turbulent fire, curling smoke, heat distortion, sparks strictly OUTSIDE the letters.
// Letter faces themselves are smooth, clean, luminous & crack-free.
const FRAG_SRC = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uMask;
uniform sampler2D uFlame;
uniform vec2 uResolution;
uniform float uTime;
uniform float uLetterTopUv;
uniform float uLetterBotUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm6(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * vnoise(p);
    p = ROT * p * 2.07 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = ROT * p * 2.09 + vec2(5.7, 9.3);
    a *= 0.5;
  }
  return v;
}

// Rich cinematic fire ramp — deep crimson, molten orange, golden yellow, warm white peak
vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.06, 0.006, 0.002);
  vec3 c1 = vec3(0.52, 0.038, 0.004);
  vec3 c2 = vec3(0.94, 0.175, 0.008);
  vec3 c3 = vec3(1.00, 0.44, 0.02);
  vec3 c4 = vec3(1.00, 0.76, 0.10);
  vec3 c5 = vec3(1.00, 0.96, 0.66);

  vec3 col = mix(c0, c1, smoothstep(0.00, 0.22, t));
  col = mix(col, c2, smoothstep(0.18, 0.44, t));
  col = mix(col, c3, smoothstep(0.40, 0.64, t));
  col = mix(col, c4, smoothstep(0.60, 0.84, t));
  col = mix(col, c5, smoothstep(0.84, 0.99, t));
  return col;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);

  // Soft elliptical canvas edge fade so flames/smoke never hit a box boundary
  float fadeX = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x);
  float fadeY = smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.82, uv.y);
  float edgeFade = fadeX * fadeY;

  // Crisp un-distorted letter core mask (stationary & razor-sharp)
  vec4 maskRaw = texture2D(uMask, uv);
  float core = maskRaw.r;
  float tightHalo = maskRaw.b;
  float wideHalo = maskRaw.a;

  // Normalized height starting at letter bottom rising toward top of canvas
  float heightAbove = clamp((uv.y - uLetterBotUv) / max(0.001, 0.92 - uLetterBotUv), 0.0, 1.0);

  // Multi-scale domain-warped turbulent velocity & heat distortion
  float t = uTime;
  vec2 q = vec2(
    fbm4(p * vec2(4.4, 2.7) + vec2(0.0, -t * 1.45)),
    fbm4(p * vec2(4.4, 2.7) + vec2(5.2, -t * 1.75))
  );
  vec2 shimmer = vec2(
    fbm4(p * vec2(12.5, 6.8) + vec2(q.x * 1.6, -t * 3.1)) - 0.5,
    fbm4(p * vec2(10.5, 7.6) + vec2(q.y * 1.4 + 3.1, -t * 3.7)) - 0.5
  );

  float nMain = fbm6(p * vec2(6.2, 3.0) + (q - 0.5) * 2.0 + vec2(0.0, -t * 2.25));
  float nFine = fbm4(p * vec2(14.0, 6.8) + (q - 0.5) * 1.45 + vec2(2.7, -t * 3.8));
  float turb = nMain * 0.68 + nFine * 0.32;

  vec2 flameWarp = uv;
  flameWarp.x += (q.x - 0.5) * (0.055 + 0.105 * heightAbove) + shimmer.x * 0.022;
  flameWarp.y -= (q.y * 0.06 + 0.02 * nFine) * (0.35 + 0.78 * heightAbove);
  vec4 fw = texture2D(uFlame, clamp(flameWarp, 0.0, 1.0));
  float cP = fw.r;
  float tP = fw.g;

  // --- Layer 1: Wisps of curling translucent smoke rising beyond flames ---
  vec2 smokeUv = uv;
  smokeUv.x += (q.x - 0.5) * 0.20 + shimmer.x * 0.028;
  smokeUv.y -= 0.055 + q.y * 0.075;
  float sRaw = texture2D(uFlame, clamp(smokeUv, 0.0, 1.0)).b;
  float sNoise = fbm4(p * vec2(4.6, 3.0) + (q - 0.5) * 1.9 + vec2(7.4, -t * 0.95));
  float smokeAlpha = smoothstep(0.30, 0.82, sRaw * (0.28 + sNoise * 1.3)) * smoothstep(uLetterTopUv - 0.02, uLetterTopUv + 0.28, uv.y) * 0.24 * edgeFade;
  vec3 smokeCol = mix(vec3(0.06, 0.03, 0.025), vec3(0.32, 0.10, 0.025), smoothstep(0.20, 0.76, cP * nMain));

  // --- Layer 2: Roaring turbulent flames purely OUTSIDE the letter body ---
  float carve = (1.0 - turb) * (0.48 + 1.04 * heightAbove);
  float bodyField = cP * 1.14 + tP * 0.58 - carve;
  float wispField = tP * (0.72 + nFine * 0.92) - (0.58 + 0.52 * heightAbove);
  float flameDensity = max(bodyField, wispField * 0.82);

  // Tight fiery rim flames flaring around the outside edges of each character
  float rimFire = tightHalo * (0.62 + 0.82 * nFine) - 0.18;
  flameDensity = max(flameDensity, rimFire * 0.94);

  float flameMask = smoothstep(0.06, 0.42, flameDensity) * edgeFade;
  float heat = clamp(
    smoothstep(0.04, 0.84, flameDensity) * (0.98 - heightAbove * 0.34) +
    tightHalo * 0.22 * (0.45 + 0.55 * nFine),
    0.0,
    1.0
  );
  heat *= 0.92 + 0.16 * fbm4(vec2(t * 4.5, p.x * 2.6));
  vec3 flameCol = blackbody(heat);

  // --- Layer 3: Heat-shimmer warm orange corona radiating outward ---
  vec2 coronaUv = clamp(uv + shimmer * 0.018 * (0.4 + wideHalo), 0.0, 1.0);
  float corona = texture2D(uMask, coronaUv).a;
  float coronaAlpha = smoothstep(0.02, 0.90, corona) * 0.58 * edgeFade;
  vec3 coronaCol = mix(vec3(0.50, 0.06, 0.006), vec3(1.0, 0.42, 0.04), pow(corona, 0.88));

  // Composite exterior atmosphere: smoke -> warm corona -> roaring crimson/orange/gold flames
  vec3 col = smokeCol * smokeAlpha;
  float a = smokeAlpha;

  col = col + coronaCol * coronaAlpha * 0.95;
  a = clamp(a + coronaAlpha * 0.68, 0.0, 1.0);

  col = mix(col, flameCol * 1.15, flameMask);
  a = clamp(max(a, flameMask * 0.95), 0.0, 1.0);

  // --- Layer 4: Clean, Smooth, Luminous Letter Face (ZERO internal sparks/cracks/flames!) ---
  vec2 pxR = 3.2 / uResolution;
  float avgIn = (
    texture2D(uMask, uv + vec2(pxR.x, 0.0)).r +
    texture2D(uMask, uv - vec2(pxR.x, 0.0)).r +
    texture2D(uMask, uv + vec2(0.0, pxR.y)).r +
    texture2D(uMask, uv - vec2(0.0, pxR.y)).r
  ) * 0.25;
  float innerRim = clamp((1.0 - avgIn) * 1.35, 0.0, 1.0);

  // Subtle luminous breathing shimmer across the whole clean letter surface
  float pulse = 0.94 + 0.08 * sin(t * 3.8);
  float letterY = clamp((uv.y - uLetterBotUv) / max(0.001, uLetterTopUv - uLetterBotUv), 0.0, 1.0);

  // Clean radiant molten-gold gradient (warm luminous orange bottom -> golden yellow mid -> bright warm-white top)
  vec3 cBot = vec3(1.00, 0.34, 0.05);
  vec3 cMid = vec3(1.00, 0.72, 0.16);
  vec3 cTop = vec3(1.00, 0.95, 0.74);
  vec3 faceCol = mix(cBot, cMid, smoothstep(0.0, 0.58, letterY));
  faceCol = mix(faceCol, cTop, smoothstep(0.52, 1.0, letterY));
  // Soft warm inner light bloom near the edges
  faceCol = mix(faceCol, vec3(1.0, 0.98, 0.84), smoothstep(0.35, 0.95, innerRim) * 0.65);
  faceCol *= pulse;

  // Composite clean luminous letters cleanly on TOP so ZERO interior noise/flames obscure them
  col = mix(col, faceCol, core);
  a = clamp(max(a, core), 0.0, 1.0);

  col = col / (vec3(1.0) + max(vec3(0.0), col - 0.65) * 0.38);
  col = clamp(col, 0.0, 1.0);

  gl_FragColor = vec4(col * a, a);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function buildMaskTextures(
  text: string,
  fontPx: number,
  textCenterYRatio: number,
  letterSpacingPx: number,
  horizScale: number,
): {
  maskCanvas: HTMLCanvasElement;
  flameCanvas: HTMLCanvasElement;
  spawnPoints: Array<[number, number]>;
  letterTopUv: number;
  letterBotUv: number;
} {
  const upper = text.toUpperCase();
  const glyphCanvas = document.createElement('canvas');
  glyphCanvas.width = MASK_W;
  glyphCanvas.height = MASK_H;
  const gctx = glyphCanvas.getContext('2d')!;
  gctx.clearRect(0, 0, MASK_W, MASK_H);
  gctx.save();
  gctx.translate(MASK_W * 0.5, MASK_H * textCenterYRatio);
  gctx.scale(horizScale, 1);
  gctx.font = `700 ${Math.round(fontPx)}px "Chakra Petch", "Barlow Condensed", "Oswald", system-ui, sans-serif`;
  gctx.textAlign = 'center';
  gctx.textBaseline = 'middle';
  gctx.fillStyle = '#ffffff';
  gctx.strokeStyle = '#ffffff';
  gctx.lineJoin = 'miter';
  gctx.miterLimit = 2;
  gctx.lineWidth = Math.max(1.5, fontPx * 0.025);
  if ('letterSpacing' in gctx) {
    (gctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacingPx}px`;
  }

  gctx.strokeText(upper, 0, 0);
  gctx.fillText(upper, 0, 0);
  gctx.restore();

  const makeBlur = (blurPx: number, offsetY = 0) => {
    const c = document.createElement('canvas');
    c.width = MASK_W;
    c.height = MASK_H;
    const ctx = c.getContext('2d')!;
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(glyphCanvas, 0, offsetY);
    ctx.filter = 'none';
    return c;
  };

  const innerBlur = makeBlur(4, -3);
  const tightCanvas = makeBlur(11, 0);
  const wideCanvas = makeBlur(34, -8);

  const gData = gctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const iData = innerBlur.getContext('2d')!.getImageData(0, 0, MASK_W, MASK_H).data;
  const tgData = tightCanvas.getContext('2d')!.getImageData(0, 0, MASK_W, MASK_H).data;
  const wData = wideCanvas.getContext('2d')!.getImageData(0, 0, MASK_W, MASK_H).data;

  // Measure actual vertical glyph bounds (in 2D canvas y where 0 = top)
  let minY = MASK_H;
  let maxY = 0;
  for (let y = 0; y < MASK_H; y++) {
    const row = y * MASK_W * 4;
    for (let x = 0; x < MASK_W; x++) {
      if (gData[row + x * 4 + 3] > 128) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (minY > maxY) {
    minY = MASK_H * 0.55;
    maxY = MASK_H * 0.85;
  }
  // Convert to WebGL UV (where flipY = true -> uv.y = 1 - y / MASK_H)
  const letterTopUv = 1 - minY / MASK_H;
  const letterBotUv = 1 - maxY / MASK_H;

  // Non-saturating per-character upward thermal plume propagation
  const plumeSrc = makeBlur(5, 0).getContext('2d')!.getImageData(0, 0, MASK_W, MASK_H).data;
  const baseField = new Float32Array(MASK_W * MASK_H);
  for (let i = 0; i < MASK_W * MASK_H; i++) {
    baseField[i] = plumeSrc[i * 4 + 3] / 255;
  }

  const charPlume = new Float32Array(MASK_W * MASK_H);
  const tipPlume = new Float32Array(MASK_W * MASK_H);
  const smokeField = new Float32Array(MASK_W * MASK_H);

  for (let y = MASK_H - 2; y >= 0; y--) {
    const row = y * MASK_W;
    const below = (y + 1) * MASK_W;
    for (let x = 1; x < MASK_W - 1; x++) {
      const idx = row + x;
      const seed = baseField[idx];
      const prevC =
        Math.max(charPlume[below + x], (charPlume[below + x - 1] + charPlume[below + x + 1]) * 0.495) * 0.99;
      charPlume[idx] = Math.max(seed * 0.92, prevC);

      const prevT =
        (tipPlume[below + x] * 0.68 + tipPlume[below + x - 1] * 0.16 + tipPlume[below + x + 1] * 0.16) * 0.993;
      tipPlume[idx] = Math.max(seed * 0.78, prevT);

      const prevS =
        (smokeField[below + x] * 0.54 + smokeField[below + x - 1] * 0.23 + smokeField[below + x + 1] * 0.23) * 0.995;
      smokeField[idx] = Math.max(seed * 0.78, prevS);
    }
  }

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = MASK_W;
  maskCanvas.height = MASK_H;
  const outMCtx = maskCanvas.getContext('2d')!;
  const outM = outMCtx.createImageData(MASK_W, MASK_H);

  const flameCanvas = document.createElement('canvas');
  flameCanvas.width = MASK_W;
  flameCanvas.height = MASK_H;
  const outFCtx = flameCanvas.getContext('2d')!;
  const outF = outFCtx.createImageData(MASK_W, MASK_H);

  // Spawn sparks ONLY along the outer rim & top edges so nothing ever bursts over the middle of the letters
  const spawnPoints: Array<[number, number]> = [];
  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const pIdx = y * MASK_W + x;
      const idx = pIdx * 4;
      const coreA = gData[idx + 3];

      outM.data[idx] = coreA;
      outM.data[idx + 1] = iData[idx + 3];
      outM.data[idx + 2] = tgData[idx + 3];
      outM.data[idx + 3] = wData[idx + 3];

      outF.data[idx] = Math.min(255, Math.round(charPlume[pIdx] * 255));
      outF.data[idx + 1] = Math.min(255, Math.round(tipPlume[pIdx] * 255));
      outF.data[idx + 2] = Math.min(255, Math.round(smokeField[pIdx] * 255));
      outF.data[idx + 3] = 255;

      if (coreA > 180 && x % 4 === 0 && y % 4 === 0) {
        const up = y > 3 ? gData[((y - 4) * MASK_W + x) * 4 + 3] : 0;
        if (up < 80) {
          spawnPoints.push([x / MASK_W, y / MASK_H]);
        }
      }
    }
  }
  outMCtx.putImageData(outM, 0, 0);
  outFCtx.putImageData(outF, 0, 0);

  return { maskCanvas, flameCanvas, spawnPoints, letterTopUv, letterBotUv };
}

/**
 * Renders stationary inline-sized luminous "LỰA CHỌN" aligned directly on the
 * baseline next to "không phải", with hyper-realistic flames, smoke wisps, embers,
 * and flying sparks strictly OUTSIDE the clean glowing letters.
 */
export function FlamingChoiceText({ text }: FlamingChoiceTextProps) {
  const sizerRef = useRef<HTMLSpanElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sparkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const sizer = sizerRef.current;
    const glCanvas = glCanvasRef.current;
    const sparkCanvas = sparkCanvasRef.current;
    if (!sizer || !glCanvas || !sparkCanvas) return;

    const gl = glCanvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: false,
      stencil: false,
    });
    const sctx = sparkCanvas.getContext('2d');
    if (!gl || !sctx) {
      setFallback(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setFallback(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uMaskLoc = gl.getUniformLocation(prog, 'uMask');
    const uFlameLoc = gl.getUniformLocation(prog, 'uFlame');
    const uResLoc = gl.getUniformLocation(prog, 'uResolution');
    const uTimeLoc = gl.getUniformLocation(prog, 'uTime');
    const uTopLoc = gl.getUniformLocation(prog, 'uLetterTopUv');
    const uBotLoc = gl.getUniformLocation(prog, 'uLetterBotUv');

    const createTex = (unit: number) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    };

    const maskTex = createTex(0);
    const flameTex = createTex(1);
    gl.uniform1i(uMaskLoc, 0);
    gl.uniform1i(uFlameLoc, 1);

    let spawnPoints: Array<[number, number]> = [[0.5, 0.72]];
    let disposed = false;

    const uploadMasksAndResize = () => {
      if (disposed) return;
      const cRect = glCanvas.getBoundingClientRect();
      const sRect = sizer.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, Math.floor(cRect.width * dpr));
      const h = Math.max(120, Math.floor(cRect.height * dpr));
      if (glCanvas.width !== w || glCanvas.height !== h) {
        glCanvas.width = w;
        glCanvas.height = h;
      }
      if (sparkCanvas.width !== w || sparkCanvas.height !== h) {
        sparkCanvas.width = w;
        sparkCanvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uResLoc, w, h);

      // Compute exact font size & vertical center inside mask texture so WebGL matches inline sizer 1:1
      const cs = getComputedStyle(sizer);
      const domFontPx = parseFloat(cs.fontSize) || 48;
      const domSpacing = parseFloat(cs.letterSpacing) || 0;
      const scaleY = cRect.height > 1 ? MASK_H / cRect.height : 1;
      const scaleX = cRect.width > 1 ? MASK_W / cRect.width : 1;
      const horizScale = scaleY > 0.001 ? scaleX / scaleY : 1;
      const maskFontPx = domFontPx * scaleY;
      const maskSpacing = domSpacing * scaleY;
      const centerYRatio =
        cRect.height > 1 ? (sRect.top - cRect.top + sRect.height * 0.5) / cRect.height : 0.72;

      const built = buildMaskTextures(text, maskFontPx, centerYRatio, maskSpacing, horizScale);
      spawnPoints = built.spawnPoints.length > 0 ? built.spawnPoints : [[0.5, centerYRatio]];

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.maskCanvas);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, flameTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.flameCanvas);
      gl.uniform1f(uTopLoc, built.letterTopUv);
      gl.uniform1f(uBotLoc, built.letterBotUv);
    };

    uploadMasksAndResize();
    if (document.fonts && typeof document.fonts.load === 'function') {
      document.fonts
        .load('700 64px "Chakra Petch"', text.toUpperCase())
        .then(() => {
          uploadMasksAndResize();
        })
        .catch(() => {
          /* fallback font already uploaded */
        });
    }

    const particles: SparkParticle[] = [];
    const spawnSpark = (w: number, h: number, initial = false) => {
      const pt = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
      const r = Math.random();
      const kind: SparkParticle['kind'] = r < 0.55 ? 'spark' : r < 0.90 ? 'ember' : 'smoke';
      const sx = pt[0] * w + (Math.random() - 0.5) * 10;
      // Start strictly above top rim of letters so sparks never clutter inside the glyphs
      const sy = pt[1] * h - (kind === 'smoke' ? h * (0.14 + Math.random() * 0.14) : 4 + Math.random() * 6);
      const maxLife =
        kind === 'spark'
          ? 0.45 + Math.random() * 0.65
          : kind === 'ember'
            ? 1.0 + Math.random() * 1.15
            : 1.5 + Math.random() * 1.1;
      const vx = (Math.random() - 0.5) * (kind === 'spark' ? 145 : kind === 'ember' ? 80 : 38);
      const vy = -(kind === 'spark' ? 125 + Math.random() * 165 : kind === 'ember' ? 68 + Math.random() * 92 : 34 + Math.random() * 44);
      const p: SparkParticle = {
        x: sx,
        y: sy,
        px: sx,
        py: sy,
        vx,
        vy,
        life: initial ? Math.random() * maxLife : 0,
        maxLife,
        size:
          kind === 'spark'
            ? 0.9 + Math.random() * 1.2
            : kind === 'ember'
              ? 1.5 + Math.random() * 2.2
              : 14 + Math.random() * 18,
        kind,
        phase: Math.random() * Math.PI * 2,
        curl: kind === 'smoke' ? 18 + Math.random() * 22 : 24 + Math.random() * 58,
      };
      if (initial) {
        p.x += vx * p.life * 0.55;
        p.y += vy * p.life * 0.55;
        p.px = p.x;
        p.py = p.y;
      }
      particles.push(p);
    };

    window.addEventListener('resize', uploadMasksAndResize);
    for (let i = 0; i < 64; i++) {
      spawnSpark(sparkCanvas.width, sparkCanvas.height, true);
    }

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const startMs = performance.now();
    let lastMs = startMs;

    const render = (nowMs: number) => {
      if (disposed) return;
      const elapsed = prefersReduced ? 1.5 : (nowMs - startMs) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTimeLoc, elapsed + 10.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const sw = sparkCanvas.width;
      const sh = sparkCanvas.height;
      sctx.clearRect(0, 0, sw, sh);

      if (!prefersReduced) {
        while (particles.length < 72) {
          spawnSpark(sw, sh, false);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (!prefersReduced) {
          p.life += dt;
          if (p.life >= p.maxLife || p.y < -20 || p.x < -20 || p.x > sw + 20) {
            particles.splice(i, 1);
            continue;
          }
          p.px = p.x;
          p.py = p.y;
          const swirl = Math.sin(elapsed * 5.6 + p.phase + p.y * 0.022) * p.curl;
          p.x += (p.vx + swirl) * dt;
          p.y += p.vy * dt;
          p.vx *= Math.pow(0.52, dt);
        }

        const t = p.life / p.maxLife;
        const fadeIn = Math.min(1, t / 0.14);
        const fadeOut = Math.pow(Math.max(0, 1 - t), 1.3);
        const alpha = fadeIn * fadeOut;

        if (p.kind === 'smoke') {
          const r = p.size * (0.85 + t * 1.15);
          const grad = sctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          grad.addColorStop(0, `rgba(26, 16, 14, ${alpha * 0.16})`);
          grad.addColorStop(1, 'rgba(26, 16, 14, 0)');
          sctx.fillStyle = grad;
          sctx.beginPath();
          sctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          sctx.fill();
        } else if (p.kind === 'ember') {
          sctx.save();
          sctx.globalCompositeOperation = 'lighter';
          const grad = sctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.8);
          grad.addColorStop(0, `rgba(255, 246, 185, ${alpha})`);
          grad.addColorStop(0.32, `rgba(255, 128, 18, ${alpha * 0.85})`);
          grad.addColorStop(1, 'rgba(200, 30, 0, 0)');
          sctx.fillStyle = grad;
          sctx.beginPath();
          sctx.arc(p.x, p.y, p.size * 2.8, 0, Math.PI * 2);
          sctx.fill();
          sctx.restore();
        } else {
          const dx = p.x - p.px;
          const dy = p.y - p.py;
          const tailScale = 1.75;
          sctx.save();
          sctx.globalCompositeOperation = 'lighter';
          sctx.lineCap = 'round';
          sctx.lineWidth = p.size * 1.4;
          sctx.strokeStyle = `rgba(255, 108, 10, ${alpha * 0.78})`;
          sctx.beginPath();
          sctx.moveTo(p.x, p.y);
          sctx.lineTo(p.x - dx * tailScale, p.y - dy * tailScale);
          sctx.stroke();

          sctx.lineWidth = p.size * 0.7;
          sctx.strokeStyle = `rgba(255, 248, 200, ${alpha})`;
          sctx.beginPath();
          sctx.moveTo(p.x, p.y);
          sctx.lineTo(p.x - dx * (tailScale * 0.65), p.y - dy * (tailScale * 0.65));
          sctx.stroke();
          sctx.restore();
        }
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', uploadMasksAndResize);
      gl.deleteTexture(maskTex);
      gl.deleteTexture(flameTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [text]);

  if (fallback) {
    return (
      <span className="hardcore-choice font-aggressive font-bold uppercase tracking-[0.02em]">
        {text}
      </span>
    );
  }

  return (
    <span
      className="relative inline-block align-baseline select-none pointer-events-none"
      data-flame-text="true"
    >
      {/* Invisible exact-size inline sizer matches "không phải" font size & baseline 1:1 */}
      <span
        ref={sizerRef}
        className="hardcore-choice invisible inline-block whitespace-nowrap font-aggressive font-bold uppercase leading-none tracking-[0.02em]"
      >
        {text}
      </span>
      {/* Exterior flames, smoke wisps & sparks canvas centered generously around the letters */}
      <canvas
        ref={glCanvasRef}
        className="pointer-events-none absolute -top-[145%] -bottom-[48%] -left-[22%] -right-[22%] h-[293%] w-[144%]"
        aria-hidden="true"
      />
      <canvas
        ref={sparkCanvasRef}
        className="pointer-events-none absolute -top-[145%] -bottom-[48%] -left-[22%] -right-[22%] h-[293%] w-[144%]"
        aria-hidden="true"
      />
    </span>
  );
}
