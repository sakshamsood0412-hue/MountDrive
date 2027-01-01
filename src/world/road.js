import { roadPoseAtDistance } from './roadPath.js';
import * as THREE from 'three';
import { SETTINGS } from '../settings.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Deterministic smooth noise for the road's procedural wetness maps.
function hash2(x, y) {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return v - Math.floor(v);
}
function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uy);
}
function fbm(x, y) {
  return valueNoise(x, y) * 0.56 + valueNoise(x * 2.03 + 13, y * 2.03 - 7) * 0.29 + valueNoise(x * 4.07 - 4, y * 4.07 + 19) * 0.15;
}

function createRoadWetnessMaps(width, length) {
  const w = 512, h = 2048;
  const color = new Uint8Array(w * h * 4);
  const roughness = new Uint8Array(w * h * 4);
  const normal = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const longitudinal = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const across = (u - 0.5) * width;
      const n = fbm(u * 18 + 2, longitudinal * 38 + 5);
      const detail = fbm(u * 95 + 21, longitudinal * 170 - 9);

      // Wheel-track lanes plus irregular edge pooling. Noise breaks up the shapes;
      // smoothstep-style transitions keep puddle boundaries naturally feathered.
      const tracks = Math.max(
        Math.exp(-Math.pow((across - 2.65) / 0.82, 2)),
        Math.exp(-Math.pow((across + 2.65) / 0.82, 2)),
      );
      const edges = Math.max(
        Math.exp(-Math.pow((Math.abs(across) - (width * 0.43)) / 0.72, 2)),
        Math.exp(-Math.pow((Math.abs(across) - (width * 0.49)) / 0.48, 2)),
      );
      const wetField = Math.max(tracks * 0.9, edges * 0.82);
      const puddleField = wetField * (0.58 * n + 0.42 * detail);
      const puddle = THREE.MathUtils.smoothstep(puddleField, 0.43, 0.69);
      const damp = THREE.MathUtils.smoothstep(wetField * (0.58 + n * 0.42), 0.12, 0.31);
      const r = THREE.MathUtils.lerp(0.95, 0.5, damp);
      const finalRoughness = THREE.MathUtils.lerp(r, 0.06, puddle);
      const aggregate = (detail - 0.5) * 10;
      const dampDarkening = damp * 13 + puddle * 7;
      const base = 48 + aggregate - dampDarkening;
      const i = (y * w + x) * 4;

      color[i] = Math.max(0, base * 0.94);
      color[i + 1] = Math.max(0, base * 1.02);
      color[i + 2] = Math.max(0, base * 1.08);
      color[i + 3] = 255;

      const rv = Math.round(finalRoughness * 255);
      roughness[i] = roughness[i + 1] = roughness[i + 2] = rv;
      roughness[i + 3] = 255;

      // Asphalt has very subtle aggregate normals; pooled water trends to a flat normal.
      const nx = (detail - 0.5) * 13 * (1 - puddle);
      const ny = (n - 0.5) * 13 * (1 - puddle);
      normal[i] = Math.round(128 + nx);
      normal[i + 1] = Math.round(128 + ny);
      normal[i + 2] = 255;
      normal[i + 3] = 255;
    }
  }

  const makeTexture = (data, colorSpace = THREE.NoColorSpace) => {
    const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.colorSpace = colorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    colorMap: makeTexture(color, THREE.SRGBColorSpace),
    roughnessMap: makeTexture(roughness),
    normalMap: makeTexture(normal),
  };
}

export function buildRoad(scene) {
  const group = new THREE.Group();
  const length = SETTINGS.mission.distanceMetres;
  const width = SETTINGS.scene.roadWidth;
  const wetMaps = createRoadWetnessMaps(width, length);
  const samples = Math.ceil(length / 3);
  const positions = [], uvs = [], indices = [];

  for (let i = 0; i <= samples; i++) {
    const distance = length * i / samples;
    const pose = roadPoseAtDistance(distance);
    for (const side of [-1, 1]) {
      const point = pose.position.clone()
        .addScaledVector(pose.right, side * width / 2)
        .addScaledVector(pose.up, 0.025);
      positions.push(point.x, point.y, point.z);
      uvs.push((side + 1) / 2, distance / length);
    }
    if (i < samples) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const asphalt = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: wetMaps.colorMap,
    roughness: 0.49,
    roughnessMap: wetMaps.roughnessMap,
    normalMap: wetMaps.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    metalness: 0.04,
    side: THREE.DoubleSide,
  }));
  asphalt.receiveShadow = true;
  group.add(asphalt);

  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf0c54f, roughness: 0.62, emissive: 0x201300, emissiveIntensity: 0.08 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe9e6d9, roughness: 0.72 });
  const dashGeo = new THREE.BoxGeometry(0.14, 0.025, 4.2);
  const edgeGeo = new THREE.BoxGeometry(0.12, 0.025, 2.1);
  const dashes = new THREE.InstancedMesh(dashGeo, lineMat, Math.ceil(length / 10));
  const edges = new THREE.InstancedMesh(edgeGeo, edgeMat, Math.ceil(length / 2.5) * 2);
  const dummy = new THREE.Object3D();
  let dashIndex = 0, edgeIndex = 0;

  for (let distance = 0; distance < length; distance += 10) {
    const pose = roadPoseAtDistance(distance + 2.1);
    const basis = new THREE.Matrix4().makeBasis(pose.right, pose.up, pose.forward.clone().negate());
    dummy.position.copy(pose.position).addScaledVector(pose.up, 0.052);
    dummy.quaternion.setFromRotationMatrix(basis);
    dummy.updateMatrix();
    dashes.setMatrixAt(dashIndex++, dummy.matrix);
  }
  for (let distance = 0; distance < length; distance += 2.5) {
    const pose = roadPoseAtDistance(distance + 1.0);
    const basis = new THREE.Matrix4().makeBasis(pose.right, pose.up, pose.forward.clone().negate());
    dummy.quaternion.setFromRotationMatrix(basis);
    for (const side of [-1, 1]) {
      dummy.position.copy(pose.position)
        .addScaledVector(pose.right, side * (width / 2 - 0.42))
        .addScaledVector(pose.up, 0.048);
      dummy.updateMatrix();
      edges.setMatrixAt(edgeIndex++, dummy.matrix);
    }
  }
  dashes.count = dashIndex;
  edges.count = edgeIndex;
  dashes.instanceMatrix.needsUpdate = true;
  edges.instanceMatrix.needsUpdate = true;
  group.add(dashes, edges);

  // Textured shoulder ribbons use exactly the same banked road frame.
  const shoulderPositions = [], shoulderIndices = [];
  for (let i = 0; i <= samples; i++) {
    const distance = length * i / samples;
    const pose = roadPoseAtDistance(distance);
    for (const side of [-1, 1]) {
      const point = pose.position.clone()
        .addScaledVector(pose.right, side * (width / 2 + 0.62))
        .addScaledVector(pose.up, -0.045);
      shoulderPositions.push(point.x, point.y, point.z);
    }
    if (i < samples) {
      const a = i * 2;
      shoulderIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const shoulderGeometry = new THREE.BufferGeometry();
  shoulderGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPositions, 3));
  shoulderGeometry.setIndex(shoulderIndices);
  shoulderGeometry.computeVertexNormals();
  const shoulder = new THREE.Mesh(shoulderGeometry, new THREE.MeshStandardMaterial({ color: 0x777b76, roughness: 0.94, side: THREE.DoubleSide }));
  shoulder.receiveShadow = true;
  group.add(shoulder);

  // One short planar mirror patch follows the car. It keeps wet-road reflections
  // local to the current road frame rather than pretending a 10 km curved ribbon
  // is one physically planar mirror.
  const reflector = new Reflector(new THREE.PlaneGeometry(width, 16), {
    clipBias: 0.002,
    textureWidth: Math.max(256, Math.floor(window.innerWidth * 0.38)),
    textureHeight: Math.max(256, Math.floor(window.innerHeight * 0.38)),
    color: 0xffffff,
  });
  reflector.material.transparent = true;
  reflector.material.opacity = 0.24;
  reflector.material.depthWrite = false;
  reflector.renderOrder = 2;
  reflector.material.uniforms.uTime = { value: 0 };
  group.add(reflector);

  function updateForPosition(routeDistance, time = 0) {
    const pose = roadPoseAtDistance(routeDistance);
    const basis = new THREE.Matrix4().makeBasis(pose.right, pose.forward, pose.up);
    reflector.position.copy(pose.position).addScaledVector(pose.up, 0.045);
    reflector.quaternion.setFromRotationMatrix(basis);
    reflector.material.uniforms.uTime.value = time;
  }
  updateForPosition(0);
  scene.add(group);
  return { group, reflector, updateForPosition };
}
