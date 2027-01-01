import * as THREE from 'three';
import { SETTINGS } from '../settings.js';
import { roadPoseAtDistance, roadFrameQuaternion } from './roadPath.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ROAD_WIDTH = SETTINGS.scene.roadWidth;
const HALF_WIDTH = ROAD_WIDTH / 2;

export const ROAD_FEATURES = [
  { id: 'bridge-west-span', type: 'bridge', start: 315, end: 475 },
  { id: 'granite-tunnel', type: 'tunnel', start: 930, end: 1100 },
  { id: 'high-viaduct', type: 'bridge', start: 1710, end: 1890 },
  { id: 'eagle-rock-tunnel', type: 'tunnel', start: 2510, end: 2690 },
  { id: 'cloudbreak-bridge', type: 'bridge', start: 3320, end: 3500 },
  { id: 'north-face-viaduct', type: 'bridge', start: 4930, end: 5110 },
  { id: 'alpine-tunnel', type: 'tunnel', start: 5750, end: 5930 },
  { id: 'glacier-span', type: 'bridge', start: 7360, end: 7540 },
  { id: 'summit-tunnel', type: 'tunnel', start: 8310, end: 8490 },
];

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function addSweptBox(group, start, end, lateral, height, width, thickness, material, step = 2.5) {
  const positions = [];
  const indices = [];
  const count = Math.max(2, Math.ceil((end - start) / step));
  const corners = [
    [-width / 2, -thickness / 2], [width / 2, -thickness / 2],
    [width / 2, thickness / 2], [-width / 2, thickness / 2],
  ];
  for (let i = 0; i <= count; i++) {
    const pose = roadPoseAtDistance(THREE.MathUtils.lerp(start, end, i / count));
    for (const [side, vertical] of corners) {
      const point = pose.position.clone()
        .addScaledVector(pose.right, lateral + side)
        .addScaledVector(pose.up, height + vertical);
      positions.push(point.x, point.y, point.z);
    }
    if (i < count) {
      const a = i * 4, b = a + 4;
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        indices.push(a + edge, a + next, b + edge, a + next, b + next, b + edge);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addGuardrails(group) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa7ad, roughness: 0.22, metalness: 0.86 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x414c52, roughness: 0.34, metalness: 0.78 });
  const reflectorWhite = new THREE.MeshStandardMaterial({ color: 0xf7f1df, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.35 });
  const reflectorRed = new THREE.MeshStandardMaterial({ color: 0xc72b32, emissive: 0xff1622, emissiveIntensity: 0.45, roughness: 0.35 });

  for (const side of [-1, 1]) {
    const railOffset = side * (HALF_WIDTH + 0.26);
    addSweptBox(group, 0, SETTINGS.mission.distanceMetres, railOffset, 0.94, 0.18, 0.29, steel, 2.4);
    addSweptBox(group, 0, SETTINGS.mission.distanceMetres, railOffset, 0.48, 0.13, 0.12, darkSteel, 3.0);

    const postStep = 5.0;
    const postCount = Math.floor(SETTINGS.mission.distanceMetres / postStep) + 1;
    const postGeometry = new THREE.BoxGeometry(0.14, 1.05, 0.16);
    const posts = new THREE.InstancedMesh(postGeometry, darkSteel, postCount);
    const dummy = new THREE.Object3D();
    let index = 0;
    for (let distance = 0; distance <= SETTINGS.mission.distanceMetres; distance += postStep) {
      const pose = roadPoseAtDistance(distance);
      dummy.position.copy(pose.position)
        .addScaledVector(pose.right, railOffset)
        .addScaledVector(pose.up, 0.52);
      dummy.quaternion.copy(roadFrameQuaternion(pose));
      dummy.updateMatrix();
      posts.setMatrixAt(index++, dummy.matrix);
    }
    posts.count = index;
    posts.instanceMatrix.needsUpdate = true;
    posts.castShadow = true;
    group.add(posts);

    const count = Math.floor(SETTINGS.mission.distanceMetres / 12) + 1;
    const white = new THREE.InstancedMesh(new THREE.BoxGeometry(0.19, 0.24, 0.075), reflectorWhite, count);
    const red = new THREE.InstancedMesh(new THREE.BoxGeometry(0.19, 0.24, 0.075), reflectorRed, count);
    let whiteIndex = 0, redIndex = 0;
    for (let distance = 0; distance <= SETTINGS.mission.distanceMetres; distance += 12) {
      const pose = roadPoseAtDistance(distance);
      dummy.position.copy(pose.position)
        .addScaledVector(pose.right, railOffset + side * 0.11)
        .addScaledVector(pose.up, 0.98);
      dummy.quaternion.copy(roadFrameQuaternion(pose));
      dummy.updateMatrix();
      if (Math.floor(distance / 12) % 4 === 0) red.setMatrixAt(redIndex++, dummy.matrix);
      else white.setMatrixAt(whiteIndex++, dummy.matrix);
    }
    red.count = redIndex;
    white.count = whiteIndex;
    red.instanceMatrix.needsUpdate = true;
    white.instanceMatrix.needsUpdate = true;
    group.add(red, white);
  }
}

function makeRibbonGeometry(start, end, lateralHalfWidth, verticalOffset, step = 3) {
  const count = Math.ceil((end - start) / step);
  const positions = [];
  const indices = [];
  for (let i = 0; i <= count; i++) {
    const pose = roadPoseAtDistance(THREE.MathUtils.lerp(start, end, i / count));
    for (const side of [-1, 1]) {
      const point = pose.position.clone()
        .addScaledVector(pose.right, side * lateralHalfWidth)
        .addScaledVector(pose.up, verticalOffset);
      positions.push(point.x, point.y, point.z);
    }
    if (i < count) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addBridge(group, feature) {
  const deckMaterial = new THREE.MeshStandardMaterial({ color: 0x59646a, roughness: 0.62, metalness: 0.2, side: THREE.DoubleSide });
  const girderMaterial = new THREE.MeshStandardMaterial({ color: 0x34434b, roughness: 0.43, metalness: 0.76 });
  const concreteMaterial = new THREE.MeshStandardMaterial({ color: 0x747d80, roughness: 0.82 });
  const jointMaterial = new THREE.MeshStandardMaterial({ color: 0x242d32, roughness: 0.4, metalness: 0.55 });
  const deck = new THREE.Mesh(makeRibbonGeometry(feature.start, feature.end, HALF_WIDTH + 1.15, -0.18, 2.5), deckMaterial);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  for (const side of [-1, 1]) {
    addSweptBox(group, feature.start, feature.end, side * (HALF_WIDTH + 0.85), -0.83, 0.58, 0.72, girderMaterial, 2.5);
  }

  const dummy = new THREE.Object3D();
  const crossBeam = new THREE.InstancedMesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.1, 0.48, 0.42), girderMaterial, Math.ceil((feature.end - feature.start) / 10) + 1);
  let crossIndex = 0;
  for (let distance = feature.start + 5; distance < feature.end; distance += 10) {
    const pose = roadPoseAtDistance(distance);
    dummy.position.copy(pose.position).addScaledVector(pose.up, -0.87);
    dummy.quaternion.copy(roadFrameQuaternion(pose));
    dummy.updateMatrix();
    crossBeam.setMatrixAt(crossIndex++, dummy.matrix);
  }
  crossBeam.count = crossIndex;
  crossBeam.instanceMatrix.needsUpdate = true;
  group.add(crossBeam);

  // Deep piers and pile caps make the spans read as structures rather than
  // floating road slabs. The support grid uses the same route frame as the deck.
  for (let distance = feature.start + 18; distance < feature.end - 10; distance += 34) {
    const pose = roadPoseAtDistance(distance);
    for (const side of [-1, 1]) {
      const offset = side * 3.1;
      const pierHeight = Math.max(22, pose.position.y + 34 + 4 * (0.5 + 0.5 * Math.sin(distance * 0.021 + side)));
      const centre = pose.position.clone()
        .addScaledVector(pose.right, offset)
        .add(new THREE.Vector3(0, -pierHeight / 2 - 0.52, 0));
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, pierHeight, 1.6), concreteMaterial);
      pier.position.copy(centre);
      pier.castShadow = true;
      pier.receiveShadow = true;
      group.add(pier);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 2.6), concreteMaterial);
      cap.position.set(centre.x, centre.y - pierHeight / 2 + 0.2, centre.z);
      cap.castShadow = true;
      group.add(cap);
    }
  }

  const joints = new THREE.InstancedMesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.035, 0.34), jointMaterial, Math.ceil((feature.end - feature.start) / 28));
  let jointIndex = 0;
  for (let distance = feature.start + 14; distance < feature.end; distance += 28) {
    const pose = roadPoseAtDistance(distance);
    dummy.position.copy(pose.position).addScaledVector(pose.up, 0.066);
    dummy.quaternion.copy(roadFrameQuaternion(pose));
    dummy.updateMatrix();
    joints.setMatrixAt(jointIndex++, dummy.matrix);
  }
  joints.count = jointIndex;
  joints.instanceMatrix.needsUpdate = true;
  group.add(joints);
}

function makeTunnelArchPoints(pose, radius = 6.05, wallHeight = 3.55, crown = 2.75) {
  const points = [];
  points.push(pose.position.clone().addScaledVector(pose.right, -radius).addScaledVector(pose.up, 0.05));
  points.push(pose.position.clone().addScaledVector(pose.right, -radius).addScaledVector(pose.up, wallHeight));
  for (let i = 0; i <= 20; i++) {
    const angle = Math.PI - (Math.PI * i / 20);
    const lateral = radius * Math.cos(angle);
    const height = wallHeight + crown * Math.sin(angle);
    points.push(pose.position.clone().addScaledVector(pose.right, lateral).addScaledVector(pose.up, height));
  }
  points.push(pose.position.clone().addScaledVector(pose.right, radius).addScaledVector(pose.up, 0.05));
  return points;
}

function addTunnel(group, feature) {
  const liningMaterial = new THREE.MeshStandardMaterial({ color: 0x3c4549, roughness: 0.94, metalness: 0.04, side: THREE.DoubleSide });
  const ribMaterial = new THREE.MeshStandardMaterial({ color: 0x747d80, roughness: 0.78, metalness: 0.18 });
  const portalMaterial = new THREE.MeshStandardMaterial({ color: 0x8b9290, roughness: 0.82, metalness: 0.06 });
  const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xffe5b0, emissive: 0xffbd65, emissiveIntensity: 3.1, roughness: 0.3 });
  const drainMaterial = new THREE.MeshStandardMaterial({ color: 0x20282c, roughness: 0.55, metalness: 0.52 });
  const step = 4;
  const sectionCount = Math.ceil((feature.end - feature.start) / step);
  const profileCount = 23;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= sectionCount; i++) {
    const distance = THREE.MathUtils.lerp(feature.start, feature.end, i / sectionCount);
    const pose = roadPoseAtDistance(distance);
    const profile = makeTunnelArchPoints(pose);
    for (const point of profile) positions.push(point.x, point.y, point.z);
    if (i < sectionCount) {
      const row = profileCount + 1;
      const a = i * row;
      const b = a + row;
      for (let j = 0; j < profileCount; j++) {
        indices.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
      }
    }
  }
  const liningGeometry = new THREE.BufferGeometry();
  liningGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  liningGeometry.setIndex(indices);
  liningGeometry.computeVertexNormals();
  const lining = new THREE.Mesh(liningGeometry, liningMaterial);
  lining.receiveShadow = true;
  lining.castShadow = true;
  group.add(lining);

  // A shallow rock overburden sits above the arched lining. It makes the tunnel
  // read as a cut through the mountain instead of a detached decorative tube.
  const coverProfile = [
    [-13.5, 0.3], [-10.2, 3.1], [-7.0, 6.2], [-3.5, 8.7],
    [0, 10.0], [3.5, 8.7], [7.0, 6.2], [10.2, 3.1], [13.5, 0.3],
  ];
  const coverPositions = [];
  const coverIndices = [];
  for (let i = 0; i <= sectionCount; i++) {
    const distance = THREE.MathUtils.lerp(feature.start, feature.end, i / sectionCount);
    const pose = roadPoseAtDistance(distance);
    for (const [lateral, height] of coverProfile) {
      const point = pose.position.clone()
        .addScaledVector(pose.right, lateral)
        .addScaledVector(pose.up, height + 0.12 * Math.sin(distance * 0.09 + lateral));
      coverPositions.push(point.x, point.y, point.z);
    }
    if (i < sectionCount) {
      const row = coverProfile.length;
      const a = i * row;
      const b = a + row;
      for (let j = 0; j < row - 1; j++) {
        coverIndices.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j);
      }
    }
  }
  const coverGeometry = new THREE.BufferGeometry();
  coverGeometry.setAttribute('position', new THREE.Float32BufferAttribute(coverPositions, 3));
  coverGeometry.setIndex(coverIndices);
  coverGeometry.computeVertexNormals();
  const cover = new THREE.Mesh(coverGeometry, new THREE.MeshStandardMaterial({
    color: 0x59635f, roughness: 0.98, metalness: 0.015, side: THREE.DoubleSide,
  }));
  cover.receiveShadow = true;
  cover.castShadow = true;
  group.add(cover);

  // Reinforced arch ribs at regular structural intervals.
  for (let distance = feature.start; distance <= feature.end; distance += 16) {
    const pose = roadPoseAtDistance(distance);
    const arch = makeTunnelArchPoints(pose);
    const curve = new THREE.CatmullRomCurve3(arch, false, 'centripetal');
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.13, 7, false), ribMaterial));
  }

  // Concrete portal rings and wing walls at both tunnel mouths.
  for (const distance of [feature.start, feature.end]) {
    const pose = roadPoseAtDistance(distance);
    const arch = makeTunnelArchPoints(pose, 6.65, 3.8, 3.0);
    const curve = new THREE.CatmullRomCurve3(arch, false, 'centripetal');
    const portal = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.48, 10, false), portalMaterial);
    portal.castShadow = true;
    portal.receiveShadow = true;
    group.add(portal);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 3.9, 1.4), portalMaterial);
      pillar.position.copy(pose.position)
        .addScaledVector(pose.right, side * 6.5)
        .addScaledVector(pose.up, 1.95);
      pillar.quaternion.copy(roadFrameQuaternion(pose));
      pillar.castShadow = true;
      group.add(pillar);
    }
  }

  // Drainage channels and grate covers continue through the full tunnel length.
  for (const side of [-1, 1]) {
    addSweptBox(group, feature.start, feature.end, side * 5.82, 0.12, 0.32, 0.2, drainMaterial, 3);
  }

  const lamps = [];
  for (let distance = feature.start + 18; distance < feature.end - 8; distance += 24) {
    const pose = roadPoseAtDistance(distance);
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.13, 0.42), lightMaterial);
    fixture.position.copy(pose.position).addScaledVector(pose.up, 6.0);
    fixture.quaternion.copy(roadFrameQuaternion(pose));
    group.add(fixture);
    const point = new THREE.PointLight(0xffd9a1, 25, 28, 2);
    point.position.copy(fixture.position).addScaledVector(pose.up, -0.4);
    point.visible = false;
    group.add(point);
    lamps.push({ distance, point });
  }
  return lamps;
}

export function getRoadFeatureAtDistance(distance) {
  return ROAD_FEATURES.find((feature) => distance >= feature.start && distance <= feature.end) ?? null;
}

export function roadTerrainIsBridge(distance) {
  return ROAD_FEATURES.some((feature) => feature.type === 'bridge' && distance >= feature.start - 8 && distance <= feature.end + 8);
}

export function roadTerrainIsTunnel(distance) {
  return ROAD_FEATURES.some((feature) => feature.type === 'tunnel' && distance >= feature.start - 12 && distance <= feature.end + 12);
}

export function buildRoadInfrastructure(scene) {
  const group = new THREE.Group();
  group.name = 'Spline-conforming road infrastructure';
  addGuardrails(group);
  const tunnelLamps = [];
  for (const feature of ROAD_FEATURES) {
    if (feature.type === 'bridge') addBridge(group, feature);
    else tunnelLamps.push(...addTunnel(group, feature));
  }
  scene.add(group);

  let lastBlend = -1;
  const exteriorFogColor = new THREE.Color(0x202a35);
  const interiorFogColor = new THREE.Color(0x0b1117);
  function updateForPosition(routeDistance, car = null) {
    for (const lamp of tunnelLamps) lamp.point.visible = Math.abs(lamp.distance - routeDistance) < 58;

    let blend = 0;
    for (const feature of ROAD_FEATURES) {
      if (feature.type !== 'tunnel') continue;
      const ingress = smoothstep(feature.start - 48, feature.start + 18, routeDistance);
      const egress = 1 - smoothstep(feature.end - 18, feature.end + 52, routeDistance);
      blend = Math.max(blend, ingress * egress);
    }
    if (scene.fog && Math.abs(blend - lastBlend) > 0.002) {
      scene.fog.density = THREE.MathUtils.lerp(SETTINGS.environment.fogDensity, 0.0105, blend);
      scene.fog.color.copy(exteriorFogColor).lerp(interiorFogColor, blend);
      lastBlend = blend;
    }
    if (car?.headlights) {
      car.headlights.traverse((object) => {
        if (object.isSpotLight) object.intensity = THREE.MathUtils.lerp(115, 158, blend);
      });
    }
    return blend;
  }

  return { group, features: ROAD_FEATURES, updateForPosition };
}
