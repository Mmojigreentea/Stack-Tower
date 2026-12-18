import * as THREE from 'three';
import { GAME_CONFIG } from './stackLogic';
import type { ProceduralTextureSet } from './textures';

function makeRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const half = size * 0.5;
  const r = Math.min(radius, half * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);
  return shape;
}

function makeBeveledPlinthSlab(
  size: number,
  height: number,
  cornerRadius: number,
  bevelSize: number,
): THREE.ExtrudeGeometry {
  const innerSize = Math.max(0.2, size - bevelSize * 2);
  const innerDepth = Math.max(0.04, height - bevelSize * 2);
  const shape = makeRoundedSquareShape(innerSize, cornerRadius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -innerDepth * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

export class ArchitecturalPedestal {
  public readonly group = new THREE.Group();
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly darkStoneMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly gasketMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly shaftMat: THREE.MeshStandardMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(textures: ProceduralTextureSet) {
    const base = GAME_CONFIG.baseSize;

    this.stoneMat = new THREE.MeshStandardMaterial({
      color: 0x3f4a63,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.25,
      bumpMap: textures.ceramicBump,
      bumpScale: 0.024,
      roughnessMap: textures.ceramicRoughness,
    });

    this.darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x2c3448,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });

    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3f2,
      roughness: 0.26,
      metalness: 0.48,
      envMapIntensity: 0.72,
    });

    this.gasketMat = new THREE.MeshStandardMaterial({
      color: 0x1a2030,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.15,
    });

    // Dedicated flat-shaded square monolith shaft with seamless vertical alpha fade into the sky gradient
    this.shaftMat = new THREE.MeshStandardMaterial({
      color: 0x3f4a63,
      roughness: 0.78,
      metalness: 0.03,
      envMapIntensity: 0.2,
      flatShading: true,
      transparent: true,
      depthWrite: true,
    });
    this.shaftMat.customProgramCacheKey = () => 'pedestal-shaft-fade-v1';
    this.shaftMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vShaftWorldY;\nvarying vec3 vShaftNorm;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvShaftWorldY = (modelMatrix * vec4(transformed, 1.0)).y;\nvShaftNorm = normalize(mat3(modelMatrix) * objectNormal);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vShaftWorldY;\nvarying vec3 vShaftNorm;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float sTone = vShaftNorm.x > 0.4 ? 1.0 : (vShaftNorm.z > 0.4 ? 0.68 : 0.78);
          diffuseColor.rgb *= sTone;
          diffuseColor.a = 1.0 - smoothstep(-2.0, -18.0, vShaftWorldY);`,
        );
    };

    // 1. Recessed shadow gasket directly below y = 0 (creates crisp separation under base slab)
    const gasketGeo = new THREE.BoxGeometry(base - 0.14, 0.22, base - 0.14);
    this.geometries.push(gasketGeo);
    const gasket = new THREE.Mesh(gasketGeo, this.gasketMat);
    gasket.position.y = -0.11;
    gasket.receiveShadow = true;
    this.group.add(gasket);

    // 2. Brushed satin-metal chamfered inlay collar
    const collarGeo = makeBeveledPlinthSlab(base + 0.48, 0.3, 0.14, 0.06);
    this.geometries.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, this.trimMat);
    collar.position.y = -0.37;
    collar.castShadow = true;
    collar.receiveShadow = true;
    this.group.add(collar);

    // 3. Upper stepped architectural cornice cap
    const capGeo = makeBeveledPlinthSlab(base + 0.96, 0.78, 0.18, 0.1);
    this.geometries.push(capGeo);
    const cap = new THREE.Mesh(capGeo, this.stoneMat);
    cap.position.y = -0.91;
    cap.castShadow = true;
    cap.receiveShadow = true;
    this.group.add(cap);

    // 4. Recessed dark frieze band
    const friezeGeo = new THREE.BoxGeometry(base + 0.22, 0.42, base + 0.22);
    this.geometries.push(friezeGeo);
    const frieze = new THREE.Mesh(friezeGeo, this.darkStoneMat);
    frieze.position.y = -1.51;
    frieze.castShadow = true;
    frieze.receiveShadow = true;
    this.group.add(frieze);

    // 5. Lower plinth trim ledge
    const ledgeGeo = makeBeveledPlinthSlab(base + 0.62, 0.38, 0.14, 0.07);
    this.geometries.push(ledgeGeo);
    const ledge = new THREE.Mesh(ledgeGeo, this.stoneMat);
    ledge.position.y = -1.91;
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    this.group.add(ledge);

    // 6. Sharp-edged square monolith column dissolving into horizon mist
    const shaftHeight = 42;
    const rawShaft = new THREE.CylinderGeometry(
      (base + 0.12) * Math.SQRT1_2,
      (base + 0.85) * Math.SQRT1_2,
      shaftHeight,
      4,
      1,
    );
    rawShaft.rotateY(Math.PI / 4);
    const shaftGeo = rawShaft.toNonIndexed();
    rawShaft.dispose();
    shaftGeo.computeVertexNormals();
    this.geometries.push(shaftGeo);
    const shaft = new THREE.Mesh(shaftGeo, this.shaftMat);
    shaft.position.y = -2.1 - shaftHeight * 0.5;
    shaft.receiveShadow = true;
    this.group.add(shaft);

    // 7. Four subtle recessed metallic corner pilasters integrated into the cornice cap
    const pylonGeo = makeBeveledPlinthSlab(0.42, 0.72, 0.06, 0.04);
    this.geometries.push(pylonGeo);
    const cornerOffset = (base + 0.62) * 0.5;
    const corners: [number, number][] = [
      [-cornerOffset, -cornerOffset],
      [cornerOffset, -cornerOffset],
      [-cornerOffset, cornerOffset],
      [cornerOffset, cornerOffset],
    ];
    for (const [cx, cz] of corners) {
      const pylon = new THREE.Mesh(pylonGeo, this.trimMat);
      pylon.position.set(cx, -0.9, cz);
      pylon.castShadow = true;
      this.group.add(pylon);
    }

    // 8. Soft contact shadow plane on top of collar beneath Layer 0
    const shGeo = new THREE.PlaneGeometry(base + 0.5, base + 0.5);
    shGeo.rotateX(-Math.PI / 2);
    this.geometries.push(shGeo);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shadowDisc = new THREE.Mesh(shGeo, this.shadowMat);
    shadowDisc.position.y = -0.19;
    this.group.add(shadowDisc);
  }

  public applyColors(stone: THREE.Color, trim: THREE.Color, darkness: number): void {
    this.stoneMat.color.copy(stone);
    this.shaftMat.color.copy(stone);
    this.darkStoneMat.color.copy(stone).multiplyScalar(0.72);
    this.gasketMat.color.copy(stone).multiplyScalar(0.42);
    this.trimMat.color.copy(trim);
    this.shadowMat.opacity = 0.36 + darkness * 0.2;
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.stoneMat.dispose();
    this.shaftMat.dispose();
    this.darkStoneMat.dispose();
    this.trimMat.dispose();
    this.gasketMat.dispose();
    this.shadowMat.dispose();
  }
}
