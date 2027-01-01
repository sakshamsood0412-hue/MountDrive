import * as THREE from 'three';
import { SETTINGS } from '../settings.js';
import { roadPoseAtDistance, roadFrameQuaternion } from './roadPath.js';

export function buildLighting(scene, sunFromHdri = null) {
  const ambient = new THREE.HemisphereLight(0x46566b, 0x111820, 0.11);
  scene.add(ambient);

  const sunColor = sunFromHdri?.color?.clone() ?? new THREE.Color(0xffa16d);
  sunColor.multiplyScalar(0.72);
  const sun = new THREE.DirectionalLight(
    sunColor,
    sunFromHdri ? THREE.MathUtils.clamp(Math.log2(1 + sunFromHdri.luminance) * 0.48, 0.35, 1.35) : 0.65,
  );
  const sunDirection = (sunFromHdri?.direction?.clone() ?? new THREE.Vector3(-0.55, 0.18, 0.42)).normalize();
  sunDirection.y = 0.12;
  sunDirection.normalize();
  sun.position.copy(sunDirection).multiplyScalar(100);
  sun.castShadow = SETTINGS.shadows.enabled;
  sun.shadow.mapSize.set(SETTINGS.shadows.mapSize, SETTINGS.shadows.mapSize);
  sun.shadow.camera.left = -180;
  sun.shadow.camera.right = 180;
  sun.shadow.camera.top = 180;
  sun.shadow.camera.bottom = -180;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 320;
  sun.shadow.bias = SETTINGS.shadows.sunBias;
  sun.shadow.normalBias = SETTINGS.shadows.sunNormalBias;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x52657d, 0.055);
  fill.position.set(42, 28, -110);
  scene.add(fill);

  const lamps = new THREE.Group();
  lamps.name = 'Spline-aligned mountain roadway lighting';
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x45515a, metalness: 0.82, roughness: 0.36 });
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0xffe6b3, emissive: 0xffb85b, emissiveIntensity: 2.4, roughness: 0.3 });
  if (SETTINGS.scene.showStreetLights) {
    const lampDistances = [];
    for (let distance = 45; distance < SETTINGS.mission.distanceMetres; distance += 118) lampDistances.push(distance);
    const poleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.11, 7.2, 8), poleMaterial, lampDistances.length);
    const armMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.35, 0.09, 0.1), poleMaterial, lampDistances.length);
    const headMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.15, 0.42), lampMaterial, lampDistances.length);
    const dummy = new THREE.Object3D();
    let index = 0;
    for (const distance of lampDistances) {
      const pose = roadPoseAtDistance(distance);
      const frame = roadFrameQuaternion(pose);
      dummy.quaternion.copy(frame);
      dummy.position.copy(pose.position).addScaledVector(pose.right, 8.4).addScaledVector(pose.up, 3.6);
      dummy.updateMatrix(); poleMesh.setMatrixAt(index, dummy.matrix);
      dummy.position.copy(pose.position).addScaledVector(pose.right, 7.75).addScaledVector(pose.up, 7.02);
      dummy.updateMatrix(); armMesh.setMatrixAt(index, dummy.matrix);
      dummy.position.copy(pose.position).addScaledVector(pose.right, 7.1).addScaledVector(pose.up, 6.98);
      dummy.updateMatrix(); headMesh.setMatrixAt(index, dummy.matrix);
      index++;
    }
    for (const mesh of [poleMesh, armMesh, headMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = mesh === poleMesh;
      lamps.add(mesh);
    }
  }

  const activePointLights = [];
  for (let i = 0; i < 4; i++) {
    const point = new THREE.PointLight(0xffd7a0, 9, 18, 2);
    activePointLights.push(point);
    lamps.add(point);
  }
  scene.add(lamps);

  let lastSegment = Number.NaN;
  function updateForPosition(routeDistance) {
    const segment = Math.floor(routeDistance / 30);
    if (segment === lastSegment) return;
    lastSegment = segment;
    const shadowPose = roadPoseAtDistance(routeDistance);
    sun.target.position.copy(shadowPose.position);
    sun.position.copy(shadowPose.position).addScaledVector(sunDirection, 100);
    for (let i = 0; i < activePointLights.length; i++) {
      const distance = THREE.MathUtils.clamp(routeDistance + (i - 1) * 56, 0, SETTINGS.mission.distanceMetres);
      const pose = roadPoseAtDistance(distance);
      activePointLights[i].position.copy(pose.position)
        .addScaledVector(pose.right, 7.1)
        .addScaledVector(pose.up, 6.5);
    }
  }

  return { sun, ambient, fill, lamps, updateForPosition };
}
