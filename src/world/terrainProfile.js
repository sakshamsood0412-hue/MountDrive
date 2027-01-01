import * as THREE from 'three';

export function terrainHeightAtOffset(distance, lateral) {
  const sideDistance = Math.max(0, Math.abs(lateral) - 7.1);
  const range = lateral < 0 ? 58 : 70;
  const t = THREE.MathUtils.clamp(sideDistance / range, 0, 1);
  const broad = Math.sin(distance * 0.0043 + lateral * 0.031) * 1.15;
  const medium = Math.sin(distance * 0.013 + lateral * 0.071) * 0.42;
  const fracture = Math.sin(distance * 0.036 + lateral * 0.19) * 0.14;
  if (lateral < 0) return -0.72 + 27 * t + broad + medium + fracture;
  return -0.7 - 24 * t + broad * 0.8 + medium + fracture;
}
