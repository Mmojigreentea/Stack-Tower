import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uLow;
  uniform vec3 uSunColor;
  uniform float uSunStrength;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    float y = clamp(vUv.y, 0.0, 1.0);
    vec3 col = y < 0.48
      ? mix(uLow, uMid, smoothstep(0.0, 0.48, y))
      : mix(uMid, uTop, smoothstep(0.48, 1.0, y));

    // Soft atmospheric sunlit glow in upper-left quadrant matching key light direction
    vec2 sunPos = vec2(0.28, 0.78);
    float d = length((vUv - sunPos) * vec2(1.25, 1.0));
    float halo = exp(-d * d * 4.2) * uSunStrength;
    col = mix(col, uSunColor, clamp(halo, 0.0, 0.45));

    // Subtle edge vignette for quiet depth framing
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * 0.22;
    col *= vig;

    // 1/255 dithering prevents smooth gradient banding
    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const VEIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Two-tone 2D simplex-noise dissolve veil inspired by michalzalobny's StackTowerPage distortionPlane
const VEIL_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform vec3 uColorShadow;
  uniform float uProgress;
  uniform float uSeed;
  varying vec2 vUv;

  vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                        -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod(i, 289.0);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    float n1 = snoise(vUv * 2.8 + vec2(uSeed, uSeed * 0.7)) * 0.5 + 0.5;
    float n2 = snoise(vUv * 3.15 + vec2(uSeed * 1.3 + 4.1, -uSeed)) * 0.5 + 0.5;
    // Bias slightly upward so the veil lifts cleanly from center/bottom
    float radial = length(vUv - vec2(0.5, 0.52)) * 0.35;
    float field1 = clamp(n1 * 0.72 + radial, 0.0, 1.0);
    float field2 = clamp(n2 * 0.72 + radial - 0.05, 0.0, 1.0);

    float thresh = mix(-0.08, 1.08, uProgress);
    float topA = 1.0 - smoothstep(thresh - 0.035, thresh + 0.035, field1);
    float botA = 1.0 - smoothstep(thresh - 0.035, thresh + 0.035, field2);

    vec3 col = mix(uColorShadow, uColor, topA);
    float alpha = max(topA, botA);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export class SkyBackdrop {
  public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  public readonly topColor = new THREE.Color();
  public readonly midColor = new THREE.Color();
  public readonly lowColor = new THREE.Color();
  public readonly sunColor = new THREE.Color();

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uTop: { value: this.topColor },
        uMid: { value: this.midColor },
        uLow: { value: this.lowColor },
        uSunColor: { value: this.sunColor },
        uSunStrength: { value: 0.45 },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
  }

  public setSunStrength(strength: number): void {
    this.mesh.material.uniforms.uSunStrength.value = strength;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export class DissolveVeil {
  public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  public readonly color = new THREE.Color();
  public readonly shadowColor = new THREE.Color();
  private progress = 0; // 0 = completely open (hidden), 1 = fully opaque covering screen
  private target = 0;
  private speed = 3.2;

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VEIL_VERT,
      fragmentShader: VEIL_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uColor: { value: this.color },
        uColorShadow: { value: this.shadowColor },
        uProgress: { value: 0 },
        uSeed: { value: Math.random() * 10 },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 500;
    this.mesh.visible = false;
  }

  public setTarget(target: number, speed = 3.4, snap = false): void {
    this.target = target;
    this.speed = speed;
    if (target > this.progress) {
      this.mesh.material.uniforms.uSeed.value = (this.mesh.material.uniforms.uSeed.value as number) + 2.37;
    }
    if (snap) {
      this.progress = target;
      this.mesh.material.uniforms.uProgress.value = target;
      this.mesh.visible = target > 0.002;
    }
  }

  public update(dt: number): void {
    if (Math.abs(this.target - this.progress) < 0.001) {
      this.progress = this.target;
    } else {
      const step = this.speed * dt;
      if (this.progress < this.target) {
        this.progress = Math.min(this.target, this.progress + step);
      } else {
        this.progress = Math.max(this.target, this.progress - step);
      }
    }
    this.mesh.material.uniforms.uProgress.value = this.progress;
    this.mesh.visible = this.progress > 0.002;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
