import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS } from '../src/settings.js';
import { createMission, updateMission, resetMission } from '../src/systems/mission.js';

function makeCar(routeDistance = 0) {
  return {
    routeDistance,
    group: {
      position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      quaternion: { copy() {} },
    },
  };
}

function makeDrivingState(overrides = {}) {
  return {
    speed: 0,
    throttle: 0,
    accelerationDemand: 0,
    ...overrides,
  };
}

test('mission begins with the full 10 km and 100% fuel', () => {
  const mission = createMission();
  assert.equal(mission.status, 'running');
  assert.equal(mission.fuel, 100);
  assert.equal(mission.distanceRemaining, 10000);
  assert.equal(mission.distanceTravelled, 0);
});

test('idling does not consume fuel or change route progress', () => {
  const mission = createMission();
  const car = makeCar();
  updateMission(mission, car, makeDrivingState(), 5);
  assert.equal(mission.fuel, 100);
  assert.equal(mission.distanceRemaining, 10000);
  assert.equal(mission.status, 'running');
});

test('forward travel advances the route and consumes fuel', () => {
  const mission = createMission();
  const car = makeCar(100);
  updateMission(mission, car, makeDrivingState({ throttle: 1 }), 2);
  assert.equal(mission.distanceTravelled, 100);
  assert.equal(mission.distanceRemaining, 9900);
  assert.ok(mission.fuel < 100);
});

test('reverse travel consumes fuel but cannot create progress', () => {
  const mission = createMission();
  mission.previousDistance = 100;
  const car = makeCar(90);
  updateMission(mission, car, makeDrivingState({ throttle: 0, speed: -5 }), 1);
  assert.equal(mission.distanceTravelled, 90);
  assert.equal(mission.distanceRemaining, 9910);
  assert.ok(mission.fuel < 100);
});

test('reaching the petrol station completes the mission', () => {
  const mission = createMission();
  const car = makeCar(SETTINGS.mission.distanceMetres - 1);
  updateMission(mission, car, makeDrivingState({ throttle: 1, speed: 10 }), 1);
  assert.equal(mission.status, 'won');
  assert.equal(mission.distanceRemaining, 0);
  assert.ok(mission.fuel > 0, 'the balanced run should still have fuel at the finish');
});

test('steady moderate-speed driving can reach the station with fuel remaining', () => {
  const mission = createMission();
  const car = makeCar();
  const driving = makeDrivingState({ speed: 40, throttle: 1 });
  while (mission.status === 'running' && car.routeDistance < SETTINGS.mission.distanceMetres) {
    const step = Math.min(2, SETTINGS.mission.distanceMetres - car.routeDistance);
    car.routeDistance += step;
    updateMission(mission, car, driving, step / 40);
  }
  assert.equal(mission.status, 'won');
  assert.ok(mission.fuel > 0, 'economical cruising should make the journey achievable');
});

test('high-speed full-throttle driving can exhaust the tank before the finish', () => {
  const mission = createMission();
  const car = makeCar();
  const driving = makeDrivingState({ speed: 64, throttle: 1 });
  while (mission.status === 'running' && car.routeDistance < SETTINGS.mission.distanceMetres) {
    const step = Math.min(2.56, SETTINGS.mission.distanceMetres - car.routeDistance);
    car.routeDistance += step;
    updateMission(mission, car, driving, step / 64);
  }
  assert.equal(mission.status, 'out-of-fuel');
  assert.ok(mission.distanceRemaining > 0, 'the failure should happen before the station');
});

test('fuel depletion before the finish fails the mission', () => {
  const mission = createMission();
  mission.fuel = 0.001;
  const car = makeCar(1);
  updateMission(mission, car, makeDrivingState({ throttle: 1 }), 1);
  assert.equal(mission.status, 'out-of-fuel');
  assert.equal(mission.fuel, 0);
});

test('restart restores position, vehicle state and mission resources', () => {
  const mission = createMission();
  const car = makeCar(500);
  const driving = makeDrivingState({ speed: 20, throttle: 1, accelerationDemand: 0.6 });
  const restarted = resetMission(car, driving);
  assert.equal(car.routeDistance, 0);
  assert.equal(driving.routeDistance, 0);
  assert.equal(driving.speed, 0);
  assert.equal(driving.throttle, 0);
  assert.equal(driving.accelerationDemand, 0);
  assert.equal(restarted.fuel, 100);
  assert.equal(restarted.status, 'running');
});
