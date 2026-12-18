import * as THREE from 'three';

const RING_POOL_SIZE = 10;

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RING_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uOpacity;
  uniform vec2 uSize;      // current world width, depth for uniform border thickness
  uniform float uThickness;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 halfSize = uSize * 0.5;
    vec2 p = (vUv - 0.5) * uSize;
    vec2 distEdge = halfSize - abs(p);
    float edgeDist = min(distEdge.x, distEdge.y);

    // Crisp luminous outer shockwave frame with soft feathering
    float outerBand = 1.0 - smoothstep(0.0, uThickness, edgeDist);
    float innerHalo = exp(-max(0.0, edgeDist) * (2.4 / max(0.08, uThickness))) * 0.35;

    // Bright corner diamond accents (matches user's corner sparkles without extra meshes)
    float cornerDist = length(distEdge);
    float cornerFlare = exp(-cornerDist * (3.2 / max(0.08, uThickness))) * 0.75;

    float mask = clamp(outerBand + innerHalo + cornerFlare, 0.0, 1.0);
    float alpha = mask * uOpacity;
    if (alpha <= 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

interface RingSlot {
  active: boolean;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  duration: number;
  baseW: number;
  baseD: number;
  expandBy: number;
}

/**
 * Pooled, center-pivoted shockwave rings for Perfect & Full-Restore placements.
 * Fixes the corner-scaling bug from the original flashPerfect() and eliminates per-hit allocations.
 */
export class ShockwaveRingPool {
  public readonly group = new THREE.Group();
  private readonly sharedGeo: THREE.PlaneGeometry;
  private readonly slots: RingSlot[] = [];
  private cursor = 0;

  constructor() {
    this.sharedGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
        uniforms: {
          uOpacity: { value: 0 },
          uSize: { value: new THREE.Vector2(10, 10) },
          uThickness: { value: 0.45 },
          uColor: { value: new THREE.Color(0xffffff) },
        },
      });
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 22;
      this.group.add(mesh);
      this.slots.push({
        active: false,
        mesh,
        age: 0,
        duration: 0.55,
        baseW: 10,
        baseD: 10,
        expandBy: 4.5,
      });
    }
  }

  public spawn(
    cx: number,
    y: number,
    cz: number,
    width: number,
    depth: number,
    options?: { expandBy?: number; duration?: number; colorHex?: number },
  ): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % RING_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.duration = options?.duration ?? 0.58;
    slot.baseW = width + 0.12;
    slot.baseD = depth + 0.12;
    slot.expandBy = options?.expandBy ?? 4.8;

    slot.mesh.position.set(cx, y, cz);
    slot.mesh.scale.set(slot.baseW, 1, slot.baseD);
    (slot.mesh.material.uniforms.uColor.value as THREE.Color).setHex(options?.colorHex ?? 0xffffff);
    (slot.mesh.material.uniforms.uSize.value as THREE.Vector2).set(slot.baseW, slot.baseD);
    slot.mesh.material.uniforms.uOpacity.value = 0.96;
    slot.mesh.visible = true;
  }

  public reset(): void {
    for (const slot of this.slots) {
      slot.active = false;
      slot.mesh.visible = false;
    }
  }

  public update(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += dt;
      const t = slot.age / slot.duration;
      if (t >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const easeOut = 1 - Math.pow(1 - t, 3);
      const w = slot.baseW + slot.expandBy * easeOut;
      const d = slot.baseD + slot.expandBy * easeOut;
      slot.mesh.scale.set(w, 1, d);
      (slot.mesh.material.uniforms.uSize.value as THREE.Vector2).set(w, d);
      slot.mesh.material.uniforms.uThickness.value = 0.22 + (1 - easeOut) * 0.42;
      slot.mesh.material.uniforms.uOpacity.value = (1 - easeOut) * 0.95;
    }
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    for (const slot of this.slots) {
      slot.mesh.material.dispose();
    }
  }
}
