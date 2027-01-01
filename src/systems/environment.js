import * as THREE from 'three';

// Finds the brightest sky texel in the supplied linear EXR environment. For a
// dusk panorama this provides a practical directional/colour match for the sun.
export function estimateSunFromEquirectangular(texture) {
  const { data, width, height } = texture.image;
  if (!data || !width || !height) return null;
  let bestIndex = -1;
  let bestLuminance = 0;
  const channels = data.length / (width * height);
  const maxSkyRow = Math.floor(height * 0.78);
  for (let y = 0; y < maxSkyRow; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (Number.isFinite(luminance) && luminance > bestLuminance) {
        bestLuminance = luminance;
        bestIndex = i;
      }
    }
  }
  if (bestIndex < 0) return null;
  const pixel = bestIndex / channels;
  const x = pixel % width;
  const rawY = Math.floor(pixel / width);
  const y = texture.flipY ? height - 1 - rawY : rawY;
  const u = (x + 0.5) / width;
  const v = (y + 0.5) / height;
  const longitude = (u - 0.5) * Math.PI * 2;
  const latitude = (v - 0.5) * Math.PI;
  const horizontal = Math.cos(latitude);
  const direction = new THREE.Vector3(
    Math.cos(longitude) * horizontal,
    Math.sin(latitude),
    Math.sin(longitude) * horizontal,
  ).normalize();
  const r = data[bestIndex], g = data[bestIndex + 1], b = data[bestIndex + 2];
  const peak = Math.max(r, g, b, 0.0001);
  const color = new THREE.Color().setRGB(r / peak, g / peak, b / peak, THREE.LinearSRGBColorSpace);
  return { direction, color, luminance: bestLuminance };
}

// A subtle high-frequency roughness variation approximates fine metallic flake
// beneath the clearcoat without adding visible glitter or changing the paint hue.
export function createFlakeRoughnessMap() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 19471;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < size * size; i++) {
    const v = random() > 0.965 ? 112 + Math.floor(random() * 30) : 178 + Math.floor(random() * 34);
    const k = i * 4;
    data[k] = data[k + 1] = data[k + 2] = v;
    data[k + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
