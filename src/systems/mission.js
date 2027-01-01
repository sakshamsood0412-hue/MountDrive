import { SETTINGS } from '../settings.js';
import { roadPoseAtDistance, roadFrameQuaternion } from '../world/roadPath.js';
import { createVehiclePhysicsState } from './vehiclePhysics.js';

export function createMission() {
  return {
    status: 'running',
    fuel: 100,
    distanceTravelled: 0,
    distanceRemaining: SETTINGS.mission.distanceMetres,
    elapsed: 0,
    topSpeed: 0,
    previousDistance: 0,
  };
}

export function updateMission(mission, car, drivingState, delta) {
  if (mission.status !== 'running') return mission;

  mission.elapsed += delta;
  const speedKmh = Math.abs(drivingState.speed) * 3.6;
  mission.topSpeed = Math.max(mission.topSpeed, speedKmh);

  const currentDistance = Math.max(0, Math.min(SETTINGS.mission.distanceMetres, car.routeDistance ?? 0));
  const travelledDistance = Math.abs(mission.previousDistance - currentDistance);
  mission.previousDistance = currentDistance;

  // Fuel is spent while moving in either direction. Throttle and hard
  // acceleration add a modest penalty; idling does not drain the tank.
  const speedFraction = Math.min(1, Math.abs(drivingState.speed) / 64);
  const speedLoad = Math.pow(speedFraction, 1.8) * 0.22;
  const fuelDemandMultiplier = 1
    + drivingState.throttle * 0.30
    + drivingState.accelerationDemand * 0.40
    + speedLoad;
  mission.fuel = Math.max(0, mission.fuel
    - travelledDistance * SETTINGS.mission.baseFuelPerMetre * fuelDemandMultiplier);

  // Route progress is measured in spline arc-length metres, not world-Z delta.
  // Reversing can reduce progress but never inflate the HUD above 10.00 km.
  mission.distanceRemaining = Math.min(
    SETTINGS.mission.distanceMetres,
    Math.max(0, SETTINGS.mission.distanceMetres - currentDistance),
  );
  mission.distanceTravelled = SETTINGS.mission.distanceMetres - mission.distanceRemaining;

  if (currentDistance >= SETTINGS.mission.distanceMetres - 0.5 || mission.distanceRemaining <= 0.5) {
    mission.status = 'won';
  } else if (mission.fuel <= 0) {
    mission.status = 'out-of-fuel';
  }
  return mission;
}

export function resetMission(car, drivingState) {
  const pose = roadPoseAtDistance(0);
  car.routeDistance = 0;
  car.group.position.copy(pose.position).addScaledVector(pose.up, 0.03);
  if (car.group.quaternion) car.group.quaternion.copy(roadFrameQuaternion(pose));
  else if (car.group.rotation?.set) car.group.rotation.set(0, 0, 0);

  const freshPhysics = createVehiclePhysicsState(car?.wheelPhysics);
  Object.assign(drivingState, {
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
    vehicleWidthM: car?.wheelPhysics?.widthM || 2.02,
    ...freshPhysics,
  });
  car.wheels?.forEach(wheel => {
    wheel.pivot.rotation.set(0, 0, 0);
    if (wheel.basePosition) wheel.pivot.position.copy(wheel.basePosition);
  });
  return createMission();
}
