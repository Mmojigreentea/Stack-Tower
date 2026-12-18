import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface SlabMaterialUniforms {
  uFlash: { value: number };
  uRestoreGlow: { value: number };
  uTime: { value: number };
}

/**
 * Physically-based satin-ceramic slab material extended via onBeforeCompile.
 * Adds stretch-free world-space chamfer highlights, subtle vertical face shading,
 * crisp bottom-seam contact AO between stacked tiers, and per-instance/uniform flash glow.
 */
export function createSlabMaterial(
  textures: ProceduralTextureSet,
  options: { instanced: boolean; cacheKey: string },
): { material: THREE.MeshStandardMaterial; uniforms: SlabMaterialUniforms } {
  const uniforms: SlabMaterialUniforms = {
    uFlash: { value: 0 },
    uRestoreGlow: { value: 0 },
    uTime: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.02,
    bumpMap: textures.ceramicBump,
    bumpScale: 0.015,
    roughnessMap: textures.ceramicRoughness,
    envMapIntensity: 0.24,
  });

  material.customProgramCacheKey = () => options.cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = uniforms.uFlash;
    shader.uniforms.uRestoreGlow = uniforms.uRestoreGlow;
    shader.uniforms.uTime = uniforms.uTime;

    const vertHeader = options.instanced
      ? /* glsl */ `
        #include <common>
        attribute float aFlash;
        varying vec3 vSlabLocal;
        varying vec3 vSlabScale;
        varying vec3 vSlabNormal;
        varying float vSlabFlash;
      `
      : /* glsl */ `
        #include <common>
        varying vec3 vSlabLocal;
        varying vec3 vSlabScale;
        varying vec3 vSlabNormal;
        varying float vSlabFlash;
      `;

    const vertBody = options.instanced
      ? /* glsl */ `
        #include <begin_vertex>
        vSlabLocal = position;
        vSlabNormal = normal;
        vSlabScale = vec3(
          length(instanceMatrix[0].xyz),
          length(instanceMatrix[1].xyz),
          length(instanceMatrix[2].xyz)
        );
        vSlabFlash = aFlash;
      `
      : /* glsl */ `
        #include <begin_vertex>
        vSlabLocal = position;
        vSlabNormal = normal;
        vSlabScale = vec3(
          length(modelMatrix[0].xyz),
          length(modelMatrix[1].xyz),
          length(modelMatrix[2].xyz)
        );
        vSlabFlash = 0.0;
      `;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', vertHeader)
      .replace('#include <begin_vertex>', vertBody);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uFlash;
        uniform float uRestoreGlow;
        uniform float uTime;
        varying vec3 vSlabLocal;
        varying vec3 vSlabScale;
        varying vec3 vSlabNormal;
        varying float vSlabFlash;
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec3 sDist = (0.5 - abs(vSlabLocal)) * vSlabScale;
        vec3 aNorm = abs(vSlabNormal);
        float edgeDist = aNorm.y > 0.5
          ? min(sDist.x, sDist.z)
          : (aNorm.x > 0.5 ? min(sDist.y, sDist.z) : min(sDist.x, sDist.y));

        // Crisp world-space chamfer rim highlight (never stretches on narrow slices)
        float bevel = 1.0 - smoothstep(0.0, 0.14, edgeDist);
        float isTop = step(0.5, vSlabNormal.y);
        float isSide = 1.0 - aNorm.y;

        // Distinct 3-face architectural tonal separation (sunlit top, medium +X, deeper +Z)
        float faceTone = 1.0;
        if (vSlabNormal.y > 0.5) {
          faceTone = 1.08;
        } else if (vSlabNormal.x > 0.5) {
          faceTone = 0.88;
        } else if (vSlabNormal.z > 0.5) {
          faceTone = 0.72;
        } else {
          faceTone = 0.76;
        }

        // Bottom contact seam AO & delicate vertical face shading
        float fromBottom = (vSlabLocal.y + 0.5) * vSlabScale.y;
        float seamAo = mix(1.0, mix(0.76, 1.0, smoothstep(0.0, 0.42, fromBottom)), isSide);
        float sideGrad = mix(1.0, mix(0.92, 1.04, vSlabLocal.y + 0.5), isSide);

        diffuseColor.rgb *= faceTone * seamAo * sideGrad;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), bevel * mix(0.08, 0.18, isTop));
      `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float flashAmt = max(vSlabFlash, uFlash);
        if (flashAmt > 0.001) {
          totalEmissiveRadiance += vec3(1.0, 0.99, 0.96) * flashAmt * 0.42;
        }
        if (uRestoreGlow > 0.001) {
          float pulse = 0.55 + 0.45 * sin(uTime * 5.2);
          float shimmer = smoothstep(0.75, 1.0, sin((vSlabLocal.x + vSlabLocal.z) * 6.0 - uTime * 4.5));
          totalEmissiveRadiance += vec3(1.0, 0.93, 0.68) * uRestoreGlow * (0.14 * pulse + 0.2 * shimmer);
        }
      `,
      );
  };

  return { material, uniforms };
}
