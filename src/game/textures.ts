import * as THREE from 'three';

export interface ProceduralTextureSet {
  ceramicBump: THREE.CanvasTexture;
  ceramicRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const size = 256;
  const rand = seededRandom(42071);

  // Subtle tileable fine matte-ceramic / satin-stone micro-grain bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  // Paired roughness map centered around ~0.38–0.50 (96–128) for soft tactile sheen
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const idx = (y * size + x) * 4;
      const wave =
        Math.sin(nx * 2 + ny) * 0.25 +
        Math.cos(nx - ny * 3) * 0.15 +
        Math.sin((nx + ny) * 5) * 0.08;
      const grain = (rand() - 0.5) * 0.35;

      const bVal = Math.max(0, Math.min(255, Math.round(128 + (wave * 18 + grain * 42))));
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = Math.max(82, Math.min(168, Math.round(118 + (wave * 14 + grain * 26))));
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const ceramicBump = new THREE.CanvasTexture(bumpCanvas);
  ceramicBump.wrapS = THREE.RepeatWrapping;
  ceramicBump.wrapT = THREE.RepeatWrapping;
  ceramicBump.repeat.set(1.5, 1.5);
  ceramicBump.colorSpace = THREE.NoColorSpace;
  ceramicBump.anisotropy = Math.min(4, maxAnisotropy);
  ceramicBump.needsUpdate = true;

  const ceramicRoughness = new THREE.CanvasTexture(roughCanvas);
  ceramicRoughness.wrapS = THREE.RepeatWrapping;
  ceramicRoughness.wrapT = THREE.RepeatWrapping;
  ceramicRoughness.repeat.set(1.5, 1.5);
  ceramicRoughness.colorSpace = THREE.NoColorSpace;
  ceramicRoughness.anisotropy = Math.min(4, maxAnisotropy);
  ceramicRoughness.needsUpdate = true;

  // Soft radial/square-ish contact shadow texture for grounding blocks on the pedestal
  const shSize = 128;
  const shCanvas = document.createElement('canvas');
  shCanvas.width = shSize;
  shCanvas.height = shSize;
  const sCtx = shCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(
    shSize / 2,
    shSize / 2,
    shSize * 0.14,
    shSize / 2,
    shSize / 2,
    shSize * 0.5,
  );
  grad.addColorStop(0, 'rgba(10, 14, 26, 0.55)');
  grad.addColorStop(0.55, 'rgba(10, 14, 26, 0.24)');
  grad.addColorStop(1, 'rgba(10, 14, 26, 0.0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, shSize, shSize);

  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  return {
    ceramicBump,
    ceramicRoughness,
    contactShadow,
    dispose: () => {
      ceramicBump.dispose();
      ceramicRoughness.dispose();
      contactShadow.dispose();
    },
  };
}
