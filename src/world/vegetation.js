import * as THREE from 'three';
import { SETTINGS } from '../settings.js';
import { roadPoint } from './roadPath.js';
import { terrainHeightAtOffset } from './terrainProfile.js';
import { getRoadFeatureAtDistance } from './infrastructure.js';

function seededRandom(seed = 91) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1103515245 + 12345) >>> 0;
    return value / 4294967296;
  };
}

export function buildVegetation(scene) {
  const group = new THREE.Group();
  group.name = 'Spline-following alpine vegetation';
  const random = seededRandom();
  const dummy = new THREE.Object3D();

  if (SETTINGS.vegetation.trees) {
    const count = SETTINGS.vegetation.treeCount;
    const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.2, 1.25, 6);
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x5c4434, roughness: 1 });
    const trunkMesh = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, count);
    const coneGeo1 = new THREE.ConeGeometry(1.0, 1.65, 7);
    const coneGeo2 = new THREE.ConeGeometry(0.78, 1.45, 7);
    const coneGeo3 = new THREE.ConeGeometry(0.57, 1.2, 7);
    const pineMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x193b35, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x21473b, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x2a5443, roughness: 1, flatShading: true }),
    ];
    const pineMeshes = [
      new THREE.InstancedMesh(coneGeo1, pineMaterials[0], count),
      new THREE.InstancedMesh(coneGeo2, pineMaterials[1], count),
      new THREE.InstancedMesh(coneGeo3, pineMaterials[2], count),
    ];

    let placed = 0, attempts = 0;
    while (placed < count && attempts < count * 5) {
      attempts++;
      const distance = 45 + random() * (SETTINGS.mission.distanceMetres - 90);
      const feature = getRoadFeatureAtDistance(distance);
      if (feature && (feature.type === 'bridge' || feature.type === 'tunnel')) continue;
      const side = random() > 0.22 ? 1 : -1;
      const lateral = side * (13 + random() * (side > 0 ? 47 : 39));
      const base = roadPoint(distance, lateral, terrainHeightAtOffset(distance, lateral));
      const heightScale = 0.78 + random() * 0.8;
      const widthScale = 0.76 + random() * 0.55;
      dummy.position.set(base.x, base.y + 0.62 * heightScale, base.z);
      dummy.rotation.y = random() * Math.PI;
      dummy.scale.set(1, heightScale, 1);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(placed, dummy.matrix);

      const layerDefs = [
        { mesh: pineMeshes[0], y: 1.3, s: 1.0 },
        { mesh: pineMeshes[1], y: 2.1, s: 0.8 },
        { mesh: pineMeshes[2], y: 2.82, s: 0.62 },
      ];
      for (const layer of layerDefs) {
        dummy.position.set(base.x, base.y + layer.y * heightScale, base.z);
        dummy.rotation.y = random() * Math.PI;
        dummy.scale.set(widthScale * layer.s, heightScale, widthScale * layer.s);
        dummy.updateMatrix();
        layer.mesh.setMatrixAt(placed, dummy.matrix);
      }
      placed++;
    }
    trunkMesh.count = placed;
    trunkMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh, ...pineMeshes);
    for (const mesh of pineMeshes) {
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  }

  if (SETTINGS.vegetation.grass && SETTINGS.vegetation.grassCount > 0) {
    const count = SETTINGS.vegetation.grassCount;
    const grassGeometry = new THREE.ConeGeometry(0.075, 0.32, 3);
    const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x69794f, roughness: 1, flatShading: true });
    const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, count);
    let placed = 0, attempts = 0;
    while (placed < count && attempts < count * 4) {
      attempts++;
      const distance = 25 + random() * (SETTINGS.mission.distanceMetres - 50);
      if (getRoadFeatureAtDistance(distance)?.type === 'bridge') continue;
      const side = random() > 0.18 ? 1 : -1;
      const lateral = side * (9 + random() * (side > 0 ? 68 : 48));
      const base = roadPoint(distance, lateral, terrainHeightAtOffset(distance, lateral));
      dummy.position.set(base.x, base.y + 0.12, base.z);
      dummy.rotation.set((random() - 0.5) * 0.3, random() * Math.PI, (random() - 0.5) * 0.3);
      const scale = 0.6 + random() * 1.2;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      grass.setMatrixAt(placed++, dummy.matrix);
    }
    grass.count = placed;
    grass.instanceMatrix.needsUpdate = true;
    grass.receiveShadow = true;
    group.add(grass);
  }

  scene.add(group);
  return group;
}
