import * as THREE from 'three';
import { SETTINGS } from '../settings.js';
import { roadPoseAtDistance, roadPoint } from './roadPath.js';
import { roadTerrainIsBridge } from './infrastructure.js';
import { terrainHeightAtOffset } from './terrainProfile.js';

function seededRandom(seed = 31) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeRockNormalMap() {
  const size = 256;
  const height = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const vein = Math.abs(Math.sin(x * 0.115 + Math.sin(y * 0.037) * 1.8));
      const fracture = Math.abs(Math.sin(y * 0.079 + Math.sin(x * 0.052) * 1.2));
      height[y * size + x] = Math.min(vein, fracture) < 0.07 ? 0.16 : 0.5 + Math.sin(x * 0.07 + y * 0.12) * 0.025;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size];
      const dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
      const normal = new THREE.Vector3(-dx * 5, -dy * 5, 1).normalize();
      data[i * 4] = Math.round((normal.x * 0.5 + 0.5) * 255);
      data[i * 4 + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
      data[i * 4 + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
      data[i * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 18);
  texture.needsUpdate = true;
  return texture;
}

function makeTerrainSide(side, material) {
  const positions = [];
  const indices = [];
  const distanceStep = 8;
  const distanceCount = Math.ceil(SETTINGS.mission.distanceMetres / distanceStep);
  const lateralStart = side * 7.4;
  const lateralEnd = side * (side < 0 ? 65 : 78);
  const lateralSteps = 16;
  const point = new THREE.Vector3();
  const indexFor = (row, col) => row * (lateralSteps + 1) + col;

  for (let row = 0; row <= distanceCount; row++) {
    const distance = SETTINGS.mission.distanceMetres * row / distanceCount;
    const pose = roadPoseAtDistance(distance);
    for (let col = 0; col <= lateralSteps; col++) {
      const u = col / lateralSteps;
      const lateral = THREE.MathUtils.lerp(lateralStart, lateralEnd, u);
      const height = terrainHeightAtOffset(distance, lateral);
      point.copy(pose.position)
        .addScaledVector(pose.right, lateral)
        .addScaledVector(pose.up, height);
      positions.push(point.x, point.y, point.z);
    }
    if (row < distanceCount && !roadTerrainIsBridge(distance)) {
      for (let col = 0; col < lateralSteps; col++) {
        const a = indexFor(row, col);
        const b = indexFor(row, col + 1);
        const c = indexFor(row + 1, col);
        const d = indexFor(row + 1, col + 1);
        if (side < 0) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function buildCliffs(scene) {
  const group = new THREE.Group();
  group.name = 'Spline-conforming alpine terrain';
  const rockNormal = makeRockNormalMap();
  const rock = new THREE.MeshStandardMaterial({
    color: 0x59636a,
    roughness: 0.88,
    metalness: 0.04,
    normalMap: rockNormal,
    normalScale: new THREE.Vector2(0.78, 0.78),
    side: THREE.DoubleSide,
  });
  const valley = new THREE.MeshStandardMaterial({ color: 0x35443f, roughness: 0.94, side: THREE.DoubleSide, flatShading: true });
  group.add(makeTerrainSide(-1, rock));
  group.add(makeTerrainSide(1, valley));

  // Talus boulders sit on the same terrain profile and follow the local road frame.
  const random = seededRandom(41);
  const geometry = new THREE.DodecahedronGeometry(1, 0);
  const stones = new THREE.InstancedMesh(geometry, rock, 190);
  const dummy = new THREE.Object3D();
  let stoneIndex = 0;
  for (let i = 0; i < 190; i++) {
    const distance = 35 + random() * (SETTINGS.mission.distanceMetres - 70);
    if (roadTerrainIsBridge(distance)) continue;
    const side = random() > 0.26 ? -1 : 1;
    const lateral = side * (11 + random() * (side < 0 ? 43 : 54));
    const point = roadPoint(distance, lateral, terrainHeightAtOffset(distance, lateral));
    dummy.position.set(point.x, point.y, point.z);
    dummy.rotation.set(random() * 0.8, random() * Math.PI, random() * 0.8);
    dummy.scale.set(0.8 + random() * 2.3, 0.7 + random() * 1.8, 1.0 + random() * 2.7);
    dummy.updateMatrix();
    stones.setMatrixAt(stoneIndex++, dummy.matrix);
  }
  stones.count = stoneIndex;
  stones.instanceMatrix.needsUpdate = true;
  stones.castShadow = true;
  stones.receiveShadow = true;
  group.add(stones);

  // Distant valley floor provides depth beneath the switchback tiers.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(820, 900),
    new THREE.MeshStandardMaterial({ color: 0x263b38, roughness: 0.96 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(45, -34, -280);
  floor.receiveShadow = true;
  group.add(floor);

  scene.add(group);
  return group;
}
