import * as THREE from 'three';
import { updateCarVisuals } from '../car.js';
import { roadPoseAtDistance, roadFrameQuaternion } from '../world/roadPath.js';
import { SETTINGS } from '../settings.js';
import { createVehiclePhysicsState, resolveRoadBoundary, stepVehiclePhysics, VEHICLE_SPEC } from './vehiclePhysics.js';

const YAW_AXIS = new THREE.Vector3(0, 1, 0);
const PITCH_AXIS = new THREE.Vector3(1, 0, 0);
const ROLL_AXIS = new THREE.Vector3(0, 0, 1);
const MAX_SUBSTEP = 1 / 120;

export function createDrivingState(car = null) {
  const physics = createVehiclePhysicsState(car?.wheelPhysics);
  return {
    speed: 0,
    steering: 0,
    lateralOffset: 0,
    throttle: 0,
    accelerationDemand: 0,
    lateralVelocity: 0,
    yawRate: 0,
    headingError: 0,
    slipAngle: 0,
    routeDistance: 0,
    corneringLoad: 0,
    barrierImpact: 0,
    ...physics,
  };
}

function roadSampleForWheel(state, pose, wheelPosition) {
  const heading = state.headingError;
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const x = wheelPosition.x;
  const z = wheelPosition.z;
  const pathForwardOffset = -s * x - c * z;
  const pathLateralOffset = c * x - s * z;
  const sampleDistance = THREE.MathUtils.clamp(
    state.routeDistance + pathForwardOffset,
    0,
    SETTINGS.mission.distanceMetres,
  );
  const wheelPose = roadPoseAtDistance(sampleDistance);
  const lateral = state.lateralOffset + pathLateralOffset;
  const wheelSurface = wheelPose.position.clone().addScaledVector(wheelPose.right, lateral);
  const centreSurface = pose.position.clone().addScaledVector(pose.right, state.lateralOffset);
  return wheelSurface.sub(centreSurface).dot(pose.up);
}

export function updateDriving(car, state, input, delta) {
  const frameDt = Math.min(Math.max(delta, 0), 0.04);
  if (frameDt <= 0) return;

  const desiredSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  state.steering = desiredSteer;

  let throttle = 0;
  let brake = 0;
  let reverse = false;
  if (input.forward && input.brake) {
    if (Math.abs(state.speed) > 0.65) brake = 1;
  } else if (input.forward) {
    if (state.speed < -0.65) brake = 1;
    else throttle = 1;
  } else if (input.brake) {
    if (Math.abs(state.speed) > 0.65) brake = 1;
    else {
      reverse = true;
      throttle = 0.68;
    }
  }

  const steps = Math.max(1, Math.ceil(frameDt / MAX_SUBSTEP));
  const dt = frameDt / steps;
  for (let step = 0; step < steps; step++) {
    const pose = roadPoseAtDistance(state.routeDistance);
    const roadDeltas = state.wheelPositions.map(position => roadSampleForWheel(state, pose, position));
    if (!state.lastRoadDeltas) state.lastRoadDeltas = [...roadDeltas];
    const roadDeltaVelocities = roadDeltas.map((value, index) => (value - state.lastRoadDeltas[index]) / dt);
    state.lastRoadDeltas = [...roadDeltas];

    stepVehiclePhysics(state, {
      throttle,
      brake,
      reverse,
      steer: desiredSteer,
    }, {
      curvature: pose.curvature,
      bank: pose.bank,
      pitch: pose.pitch,
      wheelRoadDeltas: roadDeltas,
      wheelRoadDeltaVelocities,
      rainIntensity: VEHICLE_SPEC.rainIntensity,
      surfaceWetness: VEHICLE_SPEC.surfaceWetness,
    }, dt);

    const pathSpeed = state.speed * Math.cos(state.headingError)
      - state.lateralVelocity * Math.sin(state.headingError);
    const pathSideSpeed = state.speed * Math.sin(state.headingError)
      + state.lateralVelocity * Math.cos(state.headingError);
    state.routeDistance += pathSpeed * dt;
    state.lateralOffset += pathSideSpeed * dt;
    state.headingError += (state.yawRate - pose.curvature * pathSpeed) * dt;
    state.headingError = THREE.MathUtils.euclideanModulo(state.headingError + Math.PI, Math.PI * 2) - Math.PI;

    if (state.routeDistance <= 0 && pathSpeed < 0) {
      state.routeDistance = 0;
      state.speed = Math.max(0, state.speed);
    } else if (state.routeDistance >= SETTINGS.mission.distanceMetres && pathSpeed > 0) {
      state.routeDistance = SETTINGS.mission.distanceMetres;
      state.speed = Math.min(0, state.speed);
    }
    resolveRoadBoundary(state, SETTINGS.scene.roadWidth, state.vehicleWidthM || 2.02);
  }

  car.routeDistance = state.routeDistance;
  const pose = roadPoseAtDistance(state.routeDistance);
  car.group.position.copy(pose.position)
    .addScaledVector(pose.right, state.lateralOffset)
    .addScaledVector(pose.up, 0.03 + state.bodyHeave);

  const yaw = new THREE.Quaternion().setFromAxisAngle(YAW_AXIS, -state.headingError);
  const pitch = new THREE.Quaternion().setFromAxisAngle(PITCH_AXIS, state.bodyPitch);
  const roll = new THREE.Quaternion().setFromAxisAngle(ROLL_AXIS, state.bodyRoll);
  car.group.quaternion.copy(roadFrameQuaternion(pose)).multiply(yaw).multiply(pitch).multiply(roll);

  updateCarVisuals(car, state.speed, state.steering, frameDt, {
    wheelSteerAngles: state.wheelSteerAngles,
    wheelRotation: state.wheelRotation,
    suspensionTravel: state.suspensionTravel,
  });
}
