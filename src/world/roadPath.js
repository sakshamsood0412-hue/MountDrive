import * as THREE from 'three';
import { SETTINGS } from '../settings.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const TARGET_LENGTH = SETTINGS.mission.distanceMetres;
const FRAME_SPACING = 2;

function makeSwitchbackWaypoints() {
  const points = [];
  const runCount = 13;
  const runSpan = 640;
  const turnRadius = 46;
  const startZ = SETTINGS.mission.startZ;
  const leftX = 0;
  const rightX = turnRadius * 2;
  let x = leftX;
  let z = startZ;

  points.push(new THREE.Vector3(x, 0, z));
  for (let run = 0; run < runCount; run++) {
    const descending = run % 2 === 0;
    const targetZ = descending ? startZ - runSpan : startZ;
    const distance = Math.abs(targetZ - z);
    const steps = Math.max(2, Math.ceil(distance / 80));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      points.push(new THREE.Vector3(x, 0, THREE.MathUtils.lerp(z, targetZ, u)));
    }
    z = targetZ;

    if (run < runCount - 1) {
      const centreX = descending ? x + turnRadius : x - turnRadius;
      const startAngle = descending ? Math.PI : 0;
      for (let i = 1; i <= 16; i++) {
        const angle = startAngle + Math.PI * (i / 16);
        points.push(new THREE.Vector3(
          centreX + Math.cos(angle) * turnRadius,
          0,
          z + Math.sin(angle) * turnRadius,
        ));
      }
      x = descending ? rightX : leftX;
    }
  }

  // Convert the planar switchback route into a smooth alpine climb. Height is
  // assigned by cumulative route distance, not world Z, so it remains smooth
  // through the 180-degree hairpins.
  let travelled = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) travelled += points[i].distanceTo(points[i - 1]);
    points[i].y = travelled * 0.014
      + 3.8 * Math.sin(travelled * 0.00165)
      + 1.35 * Math.sin(travelled * 0.0062 + 0.4);
  }
  points[0].y = 0;
  return points;
}

const initialPoints = makeSwitchbackWaypoints();
let baseCurve = new THREE.CatmullRomCurve3(initialPoints, false, 'centripetal', 0.35);
baseCurve.arcLengthDivisions = 24000;
const baseLength = baseCurve.getLength();
const scale = TARGET_LENGTH / baseLength;
const scaledPoints = initialPoints.map((point) => point.clone().multiplyScalar(scale));
const routeCurve = new THREE.CatmullRomCurve3(scaledPoints, false, 'centripetal', 0.35);
routeCurve.arcLengthDivisions = 24000;
const ROUTE_LENGTH = routeCurve.getLength();

function makeFrames() {
  const count = Math.ceil(ROUTE_LENGTH / FRAME_SPACING);
  const spacing = ROUTE_LENGTH / count;
  const frames = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const position = routeCurve.getPointAt(u);
    const forward = routeCurve.getTangentAt(u).normalize();
    let right = forward.clone().cross(WORLD_UP);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    frames.push({ distance: i * spacing, position, forward, right, up: right.clone().cross(forward).normalize(), curvature: 0, bank: 0 });
  }

  for (let i = 0; i < frames.length; i++) {
    const prev = frames[Math.max(0, i - 1)];
    const next = frames[Math.min(frames.length - 1, i + 1)];
    const span = Math.max(spacing, next.distance - prev.distance);
    const tangentDelta = next.forward.clone().sub(prev.forward);
    const curvature = tangentDelta.dot(frames[i].right) / span;
    const bank = THREE.MathUtils.clamp(
      Math.atan((10.5 * 10.5 * curvature) / 9.81) * 0.55,
      -0.132,
      0.132,
    );
    const right = frames[i].right.clone().applyAxisAngle(frames[i].forward, bank).normalize();
    frames[i].right = right;
    frames[i].up = right.clone().cross(frames[i].forward).normalize();
    frames[i].curvature = curvature;
    frames[i].bank = bank;
    frames[i].yaw = Math.atan2(frames[i].forward.x, -frames[i].forward.z);
    frames[i].pitch = Math.atan2(frames[i].forward.y, Math.hypot(frames[i].forward.x, frames[i].forward.z));
  }
  return { frames, spacing };
}

const { frames: routeFrames, spacing: frameSpacing } = makeFrames();

export function getRouteLength() {
  return ROUTE_LENGTH;
}

export function roadPoseAtDistance(distance) {
  const s = THREE.MathUtils.clamp(distance, 0, ROUTE_LENGTH);
  const framePosition = s / frameSpacing;
  const index = Math.min(routeFrames.length - 2, Math.floor(framePosition));
  const alpha = framePosition - index;
  const a = routeFrames[index];
  const b = routeFrames[index + 1];
  const position = a.position.clone().lerp(b.position, alpha);
  const forward = a.forward.clone().lerp(b.forward, alpha).normalize();
  let right = a.right.clone().lerp(b.right, alpha).normalize();
  right.addScaledVector(forward, -right.dot(forward)).normalize();
  const up = right.clone().cross(forward).normalize();
  const curvature = THREE.MathUtils.lerp(a.curvature, b.curvature, alpha);
  const bank = THREE.MathUtils.lerp(a.bank, b.bank, alpha);
  return {
    distance: s,
    t: s / ROUTE_LENGTH,
    position,
    forward,
    right,
    up,
    x: position.x,
    y: position.y,
    z: position.z,
    yaw: Math.atan2(forward.x, -forward.z),
    pitch: Math.atan2(forward.y, Math.hypot(forward.x, forward.z)),
    curvature,
    bank,
  };
}

export function roadPoint(distance, lateral = 0, vertical = 0) {
  const pose = roadPoseAtDistance(distance);
  const point = pose.position.clone()
    .addScaledVector(pose.right, lateral)
    .addScaledVector(pose.up, vertical);
  return { ...pose, x: point.x, y: point.y, z: point.z, position: point };
}

export function roadFrameQuaternion(pose, target = new THREE.Quaternion()) {
  const backward = pose.forward.clone().negate();
  const matrix = new THREE.Matrix4().makeBasis(pose.right, pose.up, backward);
  return target.setFromRotationMatrix(matrix);
}
