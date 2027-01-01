import * as THREE from 'three';
import { SETTINGS } from '../settings.js';

export function buildSky(scene) {
  scene.background = new THREE.Color(0x101923);
  if (SETTINGS.environment.fog) scene.fog = new THREE.FogExp2(0x202a35, SETTINGS.environment.fogDensity);

  const group = new THREE.Group();
  group.name = 'Distant alpine skyline';
  if (SETTINGS.environment.showSnowPeaks) {
    const ranges = [
      { x: -260, z: -990, r: 72, h: 162 },
      { x: -188, z: -1045, r: 58, h: 188 },
      { x: -115, z: -1080, r: 64, h: 154 },
      { x: -24, z: -1110, r: 76, h: 202 },
      { x: 72, z: -1085, r: 68, h: 176 },
      { x: 164, z: -1040, r: 82, h: 194 },
      { x: 254, z: -1010, r: 72, h: 148 },
      { x: -330, z: -940, r: 61, h: 138 },
      { x: 330, z: -950, r: 64, h: 142 },
    ];
    const rock = new THREE.MeshStandardMaterial({ color: 0x667d89, roughness: 1, flatShading: true });
    const snow = new THREE.MeshStandardMaterial({ color: 0xe8f0ef, roughness: 0.92, flatShading: true });
    for (const peak of ranges) {
      const baseY = 26 + peak.h * 0.44;
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(peak.r, peak.h, 7, 1), rock);
      mountain.position.set(peak.x, baseY, peak.z);
      mountain.rotation.y = 0.18;
      mountain.receiveShadow = true;
      group.add(mountain);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(peak.r * 0.48, peak.h * 0.43, 7, 1), snow);
      cap.position.set(peak.x, baseY + peak.h * 0.34, peak.z - 0.15);
      cap.rotation.y = 0.18;
      group.add(cap);
    }
  }

  const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0x3b4653, transparent: true, opacity: 0.72, depthWrite: false });
  for (let i = 0; i < 22; i++) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), cloudMaterial);
    cloud.scale.set(22 + (i % 4) * 7, 3.4 + (i % 3) * 0.9, 7.5);
    cloud.position.set(-220 + i * 21, 48 + (i % 4) * 7, -700 - (i % 3) * 105);
    group.add(cloud);
  }
  scene.add(group);
  return group;
}
