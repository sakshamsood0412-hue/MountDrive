import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTyreForces,
  calculateWetGrip,
  createVehiclePhysicsState,
  engineTorqueAtRpm,
  resolveRoadBoundary,
  stepVehiclePhysics,
  VEHICLE_SPEC,
} from '../src/systems/vehiclePhysics.js';

const wetRoad = {
  pitch: 0,
  bank: 0,
  rainIntensity: VEHICLE_SPEC.rainIntensity,
  surfaceWetness: VEHICLE_SPEC.surfaceWetness,
  wheelRoadDeltas: [0, 0, 0, 0],
  wheelRoadDeltaVelocities: [0, 0, 0, 0],
};

function runFor(state, input, seconds, environment = wetRoad) {
  const dt = 1 / 120;
  const count = Math.ceil(seconds / dt);
  for (let i = 0; i < count; i++) stepVehiclePhysics(state, input, environment, dt);
}

test('engine delivers a plausible torque curve and respects the rev ceiling', () => {
  const low = engineTorqueAtRpm(1000);
  const peak = engineTorqueAtRpm(3050);
  const high = engineTorqueAtRpm(5600);
  assert.ok(low > 250 && low < peak);
  assert.ok(peak > 450 && peak <= VEHICLE_SPEC.enginePeakTorqueNm);
  assert.ok(high < peak);
});

test('wet-road grip reduces progressively with water and speed', () => {
  const drySlow = calculateWetGrip(8, 0, 0);
  const wetSlow = calculateWetGrip(8, 1, 1);
  const wetFast = calculateWetGrip(48, 1, 1);
  assert.ok(drySlow > wetSlow);
  assert.ok(wetSlow > wetFast);
  assert.ok(wetFast > 0.28);
});

test('tyre forces obey the combined longitudinal/lateral friction circle', () => {
  const load = 5200;
  const friction = 0.62;
  const limit = load * friction;
  const tyre = calculateTyreForces({ slipRatio: 0.6, slipAngle: 0.5, normalLoad: load, friction });
  assert.ok(Math.hypot(tyre.longitudinal, tyre.lateral) <= limit + 1e-6);
  assert.ok(tyre.utilisation <= 1);
});

test('wet 0–100 km/h acceleration uses gears and remains in a plausible range', () => {
  const state = { ...createVehiclePhysicsState(), speed: 0, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  let elapsed = 0;
  const dt = 1 / 120;
  while (state.speed < 27.78 && elapsed < 15) {
    stepVehiclePhysics(state, { throttle: 1, brake: 0, reverse: false, steer: 0 }, wetRoad, dt);
    elapsed += dt;
  }
  assert.ok(state.speed >= 27.78, 'vehicle should reach 100 km/h');
  assert.ok(elapsed >= 5.5 && elapsed <= 10.5, `unexpected 0–100 time: ${elapsed.toFixed(2)} s`);
  assert.ok(state.gear >= 2 && state.gear <= 6);
});

test('wet braking from 100 km/h produces a finite, repeatable stopping distance', () => {
  const state = { ...createVehiclePhysicsState(), speed: 27.78, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  state.wheelOmega = state.wheelOmega.map(() => state.speed / state.wheelRadius);
  let elapsed = 0;
  let distance = 0;
  const dt = 1 / 120;
  while (state.speed > 0.1 && elapsed < 15) {
    const previousSpeed = state.speed;
    stepVehiclePhysics(state, { throttle: 0, brake: 1, reverse: false, steer: 0 }, wetRoad, dt);
    distance += Math.max(0, (previousSpeed + state.speed) * 0.5) * dt;
    elapsed += dt;
  }
  assert.ok(state.speed <= 0.1);
  assert.ok(distance > 35 && distance < 95, `unexpected wet stopping distance: ${distance.toFixed(1)} m`);
  assert.ok(state.absActivity > 0, 'ABS should intervene during a high-demand stop');
});

test('steering generates yaw and lateral load transfer without a hand-authored slide', () => {
  const state = { ...createVehiclePhysicsState(), speed: 20, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  runFor(state, { throttle: 0, brake: 0, reverse: false, steer: 0.14 }, 1.5);
  assert.ok(state.yawRate > 0.12, 'right steering should build positive right-yaw rate');
  assert.ok(state.lateralAcceleration > 2.5);
  assert.ok(state.bodyRoll > 0.015, 'body should roll outward under cornering load');
});

test('four independent suspension samples produce separate wheel travel', () => {
  const state = { ...createVehiclePhysicsState(), speed: 0, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  const unevenRoad = { ...wetRoad, wheelRoadDeltas: [0.075, 0, 0, 0] };
  stepVehiclePhysics(state, { throttle: 0, brake: 0, reverse: false, steer: 0 }, unevenRoad, 1 / 120);
  assert.ok(state.suspensionTravel[0] > state.suspensionTravel[1]);
  assert.equal(state.wheelLoads.length, 4);
  assert.equal(state.wheelOmega.length, 4);
});

test('braking transfers sprung load forward and acceleration transfers it rearward', () => {
  const braking = { ...createVehiclePhysicsState(), speed: 22, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  braking.wheelOmega = braking.wheelOmega.map(() => braking.speed / braking.wheelRadius);
  runFor(braking, { throttle: 0, brake: 0.85, reverse: false, steer: 0 }, 0.35);
  const brakingFront = braking.wheelLoads[0] + braking.wheelLoads[1];
  const brakingRear = braking.wheelLoads[2] + braking.wheelLoads[3];
  assert.ok(brakingFront > brakingRear);

  const accelerating = { ...createVehiclePhysicsState(), speed: 10, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  accelerating.wheelOmega = accelerating.wheelOmega.map(() => accelerating.speed / accelerating.wheelRadius);
  runFor(accelerating, { throttle: 1, brake: 0, reverse: false, steer: 0 }, 0.35);
  const accelerationFront = accelerating.wheelLoads[0] + accelerating.wheelLoads[1];
  const accelerationRear = accelerating.wheelLoads[2] + accelerating.wheelLoads[3];
  assert.ok(accelerationRear > accelerationFront);
});

test('released steering lets a mild wet-road slide settle instead of persisting', () => {
  const state = { ...createVehiclePhysicsState(), speed: 20, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  runFor(state, { throttle: 0, brake: 0, reverse: false, steer: 0.08 }, 1.5);
  const loadedSlip = Math.abs(state.slipAngle);
  runFor(state, { throttle: 0.05, brake: 0, reverse: false, steer: 0 }, 1.5);
  assert.ok(loadedSlip > 0.02);
  assert.ok(Math.abs(state.slipAngle) < 0.02, 'slip should settle after steering is released');
  assert.ok(Math.abs(state.yawRate) < 0.04, 'yaw rate should return toward zero');
});

test('road grade changes coasting speed in the physically expected direction', () => {
  const uphill = { ...createVehiclePhysicsState(), speed: 15, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  const downhill = { ...createVehiclePhysicsState(), speed: 15, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  runFor(uphill, { throttle: 0, brake: 0, reverse: false, steer: 0 }, 1, { ...wetRoad, pitch: 0.10 });
  runFor(downhill, { throttle: 0, brake: 0, reverse: false, steer: 0 }, 1, { ...wetRoad, pitch: -0.10 });
  assert.ok(downhill.speed > uphill.speed + 1.0);
});

test('reverse ratio produces controlled negative wheel speed and reverse gear state', () => {
  const state = { ...createVehiclePhysicsState(), speed: 0, lateralVelocity: 0, yawRate: 0, steeringAngle: 0 };
  runFor(state, { throttle: 0.68, brake: 0, reverse: true, steer: 0 }, 2);
  assert.equal(state.gear, -1);
  assert.ok(state.speed < -2.0 && state.speed > -8.0);
  assert.ok(state.wheelOmega.every(omega => omega < 0));
});


test('barrier contact dissipates outward motion without teleporting to the road centre', () => {
  const state = { speed: 16, lateralOffset: 5.0, lateralVelocity: 3.0, barrierImpact: 0 };
  const impact = resolveRoadBoundary(state, 11.2, 2.0);
  assert.ok(impact > 0);
  assert.ok(state.speed < 16);
  assert.ok(state.lateralVelocity < 0, 'outward velocity should rebound inward');
  assert.ok(state.lateralOffset <= 4.4 && state.lateralOffset > 3.8);
});

test('added vehicle load raises corner loads and suspension static compression', () => {
  const base = createVehiclePhysicsState();
  const loaded = createVehiclePhysicsState({ payloadMassKg: 450 });
  assert.ok(loaded.vehicleMass > base.vehicleMass);
  assert.ok(loaded.suspensionStaticLoads[0] > base.suspensionStaticLoads[0]);
  assert.ok(loaded.suspensionRestCompression[0] > base.suspensionRestCompression[0]);
});
