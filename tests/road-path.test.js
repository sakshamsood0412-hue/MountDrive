import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getRouteLength, roadPoseAtDistance, roadPoint, roadFrameQuaternion } from '../src/world/roadPath.js';
import { ROAD_FEATURES } from '../src/world/infrastructure.js';
import { SETTINGS } from '../src/settings.js';

test('route is a continuous 10 km arc-length spline with changing elevation', () => {
  const length = getRouteLength();
  assert.ok(Math.abs(length - SETTINGS.mission.distanceMetres) < 0.5, `route length was ${length}`);
  const start = roadPoseAtDistance(0);
  const finish = roadPoseAtDistance(length);
  assert.ok(finish.position.y - start.position.y > 80, 'the mountain pass should gain meaningful elevation');
  for (let distance = 0; distance <= length; distance += 37) {
    const pose = roadPoseAtDistance(distance);
    assert.ok(Number.isFinite(pose.x) && Number.isFinite(pose.y) && Number.isFinite(pose.z));
    assert.ok(Math.abs(pose.forward.length() - 1) < 0.001);
    assert.ok(Math.abs(pose.right.length() - 1) < 0.001);
    assert.ok(Math.abs(pose.up.length() - 1) < 0.001);
    assert.ok(Math.abs(pose.forward.dot(pose.right)) < 0.002);
    assert.ok(Math.abs(pose.right.dot(pose.up)) < 0.002);
  }
});

test('route includes genuine direction reversals, tight hairpins and banked corners', () => {
  let zDirectionChanges = 0;
  let maxCurvature = 0;
  let maxBank = 0;
  let priorSign = 0;
  for (let distance = 0; distance <= getRouteLength(); distance += 5) {
    const pose = roadPoseAtDistance(distance);
    const sign = Math.sign(pose.forward.z);
    if (priorSign && sign && sign !== priorSign) zDirectionChanges++;
    if (sign) priorSign = sign;
    maxCurvature = Math.max(maxCurvature, Math.abs(pose.curvature));
    maxBank = Math.max(maxBank, Math.abs(pose.bank));
  }
  assert.ok(zDirectionChanges >= 10, `expected repeated hairpin direction reversals, got ${zDirectionChanges}`);
  assert.ok(maxCurvature > 0.008, `expected tight hairpin curvature, got ${maxCurvature}`);
  assert.ok(maxBank > 0.07, `expected banked corners, got ${maxBank}`);
});

test('lateral road points and vehicle orientation use the same orthogonal frame', () => {
  const distance = 2400;
  const centre = roadPoseAtDistance(distance);
  const edge = roadPoint(distance, SETTINGS.scene.roadWidth / 2);
  const expected = centre.position.clone().addScaledVector(centre.right, SETTINGS.scene.roadWidth / 2);
  assert.ok(edge.position.distanceTo(expected) < 0.001);
  const quaternion = roadFrameQuaternion(centre);
  const localForward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
  assert.ok(localForward.distanceTo(centre.forward) < 0.002);
});

test('bridges and tunnels are distributed along the same 10 km route', () => {
  assert.ok(ROAD_FEATURES.some((feature) => feature.type === 'bridge'));
  assert.ok(ROAD_FEATURES.some((feature) => feature.type === 'tunnel'));
  for (const feature of ROAD_FEATURES) {
    assert.ok(feature.start >= 0 && feature.end <= getRouteLength());
    assert.ok(feature.end > feature.start);
    const start = roadPoseAtDistance(feature.start);
    const end = roadPoseAtDistance(feature.end);
    assert.ok(start.position.distanceTo(end.position) > 5, `${feature.id} should span real route geometry`);
  }
});
