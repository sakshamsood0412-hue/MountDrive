// Four-wheel vehicle dynamics model. This module deliberately has no Three.js
// dependency so the force model can be exercised by deterministic Node tests.

export const VEHICLE_SPEC = Object.freeze({
  massKg: 2080,
  wheelbaseM: 2.88,
  trackM: 1.68,
  cgHeightM: 0.62,
  frontWeightFraction: 0.53,
  yawInertiaKgM2: 3480,
  pitchInertiaKgM2: 2680,
  rollInertiaKgM2: 1420,
  wheelRadiusM: 0.365,
  wheelInertiaKgM2: 1.25,
  enginePeakTorqueNm: 485,
  engineIdleRpm: 820,
  engineRedlineRpm: 5650,
  finalDrive: 4.10,
  drivetrainEfficiency: 0.88,
  frontDriveFraction: 0.43,
  gearRatios: Object.freeze([3.58, 2.18, 1.52, 1.17, 0.94, 0.78]),
  reverseRatio: 3.18,
  frontSuspensionSpringNpm: 37000,
  rearSuspensionSpringNpm: 35000,
  suspensionDamperNsPm: 4300,
  suspensionMaxCompressionM: 0.30,
  suspensionMinCompressionM: 0.012,
  tyreDryGrip: 0.98,
  tyreWetGrip: 0.66,
  rainIntensity: 0.92,
  surfaceWetness: 0.94,
  rollingResistance: 0.014,
  dragAreaM2: 0.78,
  airDensityKgPm3: 1.225,
  brakeTorqueNm: 2850,
  maxSteeringAngleRad: 0.48,
  highSpeedSteeringAngleRad: 0.17,
});

const G = 9.81;
const FRONT_WHEELS = [0, 1];
const REAR_WHEELS = [2, 3];
const DEFAULT_WHEEL_POSITIONS = Object.freeze([
  Object.freeze({ x: -0.84, z: -1.30 }),
  Object.freeze({ x: 0.84, z: -1.30 }),
  Object.freeze({ x: -0.84, z: 1.46 }),
  Object.freeze({ x: 0.84, z: 1.46 }),
]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const signOr = (value, fallback = 1) => Math.sign(value) || fallback;

export function engineTorqueAtRpm(rpm) {
  const normalized = clamp(rpm, 700, VEHICLE_SPEC.engineRedlineRpm);
  const peak = VEHICLE_SPEC.enginePeakTorqueNm;
  const bell = Math.exp(-Math.pow((normalized - 3050) / 1780, 2));
  return clamp(peak * (0.655 + 0.345 * bell), peak * 0.62, peak);
}

export function calculateWetGrip(speedMps, rainIntensity = VEHICLE_SPEC.rainIntensity, surfaceWetness = VEHICLE_SPEC.surfaceWetness) {
  const weather = clamp(rainIntensity, 0, 1) * clamp(surfaceWetness, 0, 1);
  const base = VEHICLE_SPEC.tyreDryGrip
    - (VEHICLE_SPEC.tyreDryGrip - VEHICLE_SPEC.tyreWetGrip) * weather;
  // Water-film lift becomes material at speed and can substantially reduce
  // available tyre load on standing water. This is not a binary grip switch.
  const hydroplaning = smoothstep(18, 43, Math.abs(speedMps)) * 0.34 * weather;
  return clamp(base - hydroplaning, 0.28, VEHICLE_SPEC.tyreDryGrip);
}

export function calculateTyreForces({ slipRatio, slipAngle, normalLoad, friction }) {
  const load = Math.max(0, normalLoad);
  const limit = Math.max(0, friction) * load;
  if (limit <= 0) return { longitudinal: 0, lateral: 0, utilisation: 0 };

  // Smooth brush-tyre approximation: force builds progressively, peaks, and
  // saturates instead of allowing unlimited lateral or longitudinal force.
  let longitudinal = limit * Math.tanh(slipRatio / 0.125);
  let lateral = limit * Math.tanh(slipAngle / 0.105);
  const magnitude = Math.hypot(longitudinal, lateral);
  if (magnitude > limit) {
    const scale = limit / magnitude;
    longitudinal *= scale;
    lateral *= scale;
  }
  return {
    longitudinal,
    lateral,
    utilisation: clamp(Math.hypot(longitudinal, lateral) / limit, 0, 1),
  };
}

export function createVehiclePhysicsState(wheelPhysics = null) {
  const positions = wheelPhysics?.positions?.length === 4
    ? wheelPhysics.positions.map(({ x, z }) => ({ x, z }))
    : DEFAULT_WHEEL_POSITIONS.map(({ x, z }) => ({ x, z }));
  const frontZ = (positions[0].z + positions[1].z) * 0.5;
  const rearZ = (positions[2].z + positions[3].z) * 0.5;
  const wheelbase = clamp(Math.abs(rearZ - frontZ), 2.45, 3.45);
  const track = clamp((Math.abs(positions[0].x - positions[1].x) + Math.abs(positions[2].x - positions[3].x)) * 0.5, 1.35, 1.95);
  const payloadMassKg = clamp(wheelPhysics?.payloadMassKg ?? 0, 0, 700);
  const mass = VEHICLE_SPEC.massKg + payloadMassKg;
  const frontStaticLoad = mass * G * VEHICLE_SPEC.frontWeightFraction / 2;
  const rearStaticLoad = mass * G * (1 - VEHICLE_SPEC.frontWeightFraction) / 2;
  const springRates = positions.map((_, index) => index < 2
    ? VEHICLE_SPEC.frontSuspensionSpringNpm
    : VEHICLE_SPEC.rearSuspensionSpringNpm);
  const staticLoads = positions.map((_, index) => index < 2 ? frontStaticLoad : rearStaticLoad);
  const restCompression = staticLoads.map((load, index) => load / springRates[index]);

  return {
    wheelPositions: positions,
    wheelbase,
    track,
    wheelRadius: clamp(wheelPhysics?.radiusM ?? VEHICLE_SPEC.wheelRadiusM, 0.28, 0.48),
    wheelOmega: [0, 0, 0, 0],
    wheelRotation: [0, 0, 0, 0],
    wheelLoads: [...staticLoads],
    wheelSlipRatios: [0, 0, 0, 0],
    wheelSlipAngles: [0, 0, 0, 0],
    wheelLongitudinalForces: [0, 0, 0, 0],
    wheelLateralForces: [0, 0, 0, 0],
    wheelSteerAngles: [0, 0, 0, 0],
    suspensionCompression: [...restCompression],
    suspensionTravel: [0, 0, 0, 0],
    suspensionRestCompression: [...restCompression],
    suspensionStaticLoads: [...staticLoads],
    suspensionSpringRates: [...springRates],
    lastRoadDeltas: null,
    gear: 1,
    engineRpm: VEHICLE_SPEC.engineIdleRpm,
    brake: 0,
    shiftTimer: 0,
    bodyHeave: 0,
    bodyHeaveVelocity: 0,
    bodyPitch: 0,
    bodyPitchRate: 0,
    bodyRoll: 0,
    bodyRollRate: 0,
    frictionCoefficient: VEHICLE_SPEC.tyreWetGrip,
    hydroplaning: 0,
    tractionControlActivity: 0,
    absActivity: 0,
    longitudinalAcceleration: 0,
    lateralAcceleration: 0,
    steeringAngle: 0,
    vehicleMass: mass,
    payloadMassKg,
  };
}

function updateTransmission(state, throttle, reverse, dt) {
  const spec = VEHICLE_SPEC;
  state.shiftTimer = Math.max(0, state.shiftTimer - dt);
  const averageWheelRpm = state.wheelOmega.reduce((sum, omega) => sum + Math.abs(omega), 0) / 4 * 60 / (2 * Math.PI);

  if (reverse) {
    state.gear = -1;
    state.engineRpm = clamp(Math.max(spec.engineIdleRpm + throttle * 520, averageWheelRpm * spec.reverseRatio * spec.finalDrive), spec.engineIdleRpm, spec.engineRedlineRpm);
    return -spec.reverseRatio;
  }

  const ratios = spec.gearRatios;
  let ratio = ratios[clamp(state.gear - 1, 0, ratios.length - 1)];
  const coupledRpm = averageWheelRpm * ratio * spec.finalDrive;
  state.engineRpm = clamp(Math.max(spec.engineIdleRpm + throttle * 420, coupledRpm), spec.engineIdleRpm, spec.engineRedlineRpm + 250);

  if (state.shiftTimer <= 0 && throttle > 0.12) {
    if (state.engineRpm > 5250 && state.gear < ratios.length) {
      state.gear += 1;
      state.shiftTimer = 0.38;
    } else if (state.engineRpm < 1580 && state.gear > 1) {
      state.gear -= 1;
      state.shiftTimer = 0.30;
    }
  }
  ratio = ratios[clamp(state.gear - 1, 0, ratios.length - 1)];
  const shiftedCoupledRpm = averageWheelRpm * ratio * spec.finalDrive;
  state.engineRpm = clamp(Math.max(spec.engineIdleRpm + throttle * 420, shiftedCoupledRpm), spec.engineIdleRpm, spec.engineRedlineRpm);
  return ratio;
}

function calculateAckermannSteer(baseAngle, wheelX, wheelbase) {
  const curvature = Math.tan(baseAngle) / wheelbase;
  return Math.atan2(wheelbase * curvature, 1 - wheelX * curvature);
}


export function resolveRoadBoundary(state, roadWidth, vehicleWidth = 2.02) {
  const safeLimit = roadWidth * 0.5 - vehicleWidth * 0.5 - 0.20;
  const absoluteOffset = Math.abs(state.lateralOffset);
  state.barrierImpact = Math.max(0, absoluteOffset - safeLimit);
  if (state.barrierImpact <= 0) return state.barrierImpact;

  const side = Math.sign(state.lateralOffset) || 1;
  const outwardSpeed = state.lateralVelocity * side;
  if (outwardSpeed > 0) {
    state.lateralVelocity -= side * (outwardSpeed * 1.18 + Math.min(2.2, state.barrierImpact * 3.2));
    state.speed *= Math.exp(-Math.min(0.30, state.barrierImpact * 0.055 + outwardSpeed * 0.009));
  }
  state.lateralOffset = side * Math.min(absoluteOffset, safeLimit + 0.22);
  if (state.barrierImpact > 0.45) state.lateralOffset = side * safeLimit;
  state.barrierImpact = Math.min(1.5, state.barrierImpact);
  return state.barrierImpact;
}

export function stepVehiclePhysics(state, input, environment, dt) {
  const spec = VEHICLE_SPEC;
  const payloadMassKg = clamp(state.payloadMassKg ?? 0, 0, 700);
  const mass = spec.massKg + payloadMassKg;
  state.vehicleMass = mass;
  const inertiaScale = mass / spec.massKg;
  const wheelbase = state.wheelbase || spec.wheelbaseM;
  const track = state.track || spec.trackM;
  const radius = state.wheelRadius || spec.wheelRadiusM;
  const speedBefore = state.speed;
  const forwardVelocity = state.speed;
  const sideVelocity = state.lateralVelocity;
  const speedMagnitude = Math.hypot(forwardVelocity, sideVelocity);
  const rain = environment.rainIntensity ?? spec.rainIntensity;
  const wetness = environment.surfaceWetness ?? spec.surfaceWetness;
  const friction = calculateWetGrip(speedMagnitude, rain, wetness);
  state.frictionCoefficient = friction;
  state.hydroplaning = clamp((spec.tyreWetGrip - friction) / Math.max(0.01, spec.tyreWetGrip), 0, 1);

  const steeringInput = clamp(input.steer ?? 0, -1, 1);
  const highSpeedMix = smoothstep(7, 48, speedMagnitude);
  const maxSteer = spec.maxSteeringAngleRad + (spec.highSpeedSteeringAngleRad - spec.maxSteeringAngleRad) * highSpeedMix;
  const targetSteer = steeringInput * maxSteer;
  const steeringRate = Math.abs(targetSteer) > Math.abs(state.steeringAngle) ? 3.8 : 5.2;
  state.steeringAngle += clamp(targetSteer - state.steeringAngle, -steeringRate * dt, steeringRate * dt);

  const throttle = clamp(input.throttle ?? 0, 0, 1);
  const brakeDemand = clamp(input.brake ?? 0, 0, 1);
  const ratio = updateTransmission(state, throttle, Boolean(input.reverse), dt);
  const torque = engineTorqueAtRpm(state.engineRpm) * throttle;
  const driveTorqueTotal = torque * ratio * spec.finalDrive * spec.drivetrainEfficiency;

  // The centre coupling supplies a rear-biased AWD split. A mild left/right
  // limited-slip bias transfers torque away from a wheel that spins faster.
  const axlePairs = [
    { indices: [0, 1], total: driveTorqueTotal * spec.frontDriveFraction },
    { indices: [2, 3], total: driveTorqueTotal * (1 - spec.frontDriveFraction) },
  ];
  const driveTorques = [0, 0, 0, 0];
  for (const axle of axlePairs) {
    const [a, b] = axle.indices;
    const positionA = state.wheelPositions[a];
    const positionB = state.wheelPositions[b];
    const longA = forwardVelocity - state.yawRate * positionA.x;
    const longB = forwardVelocity - state.yawRate * positionB.x;
    const slipA = (state.wheelOmega[a] * radius - longA) / Math.max(Math.abs(longA), 2.8);
    const slipB = (state.wheelOmega[b] * radius - longB) / Math.max(Math.abs(longB), 2.8);
    const bias = clamp((Math.abs(slipB) - Math.abs(slipA)) * 0.24, -0.22, 0.22);
    driveTorques[a] = axle.total * (0.5 + bias);
    driveTorques[b] = axle.total * (0.5 - bias);
  }

  const frontNormalGravity = G * Math.cos(environment.pitch ?? 0);
  let totalSuspensionForce = 0;
  let suspensionPitchMoment = 0;
  let suspensionRollMoment = 0;
  const roadDeltas = environment.wheelRoadDeltas || [0, 0, 0, 0];
  const roadDeltaVelocities = environment.wheelRoadDeltaVelocities || [0, 0, 0, 0];

  for (let i = 0; i < 4; i++) {
    const point = state.wheelPositions[i];
    const frontAxle = i < 2;
    const staticLoad = mass * G * (frontAxle ? spec.frontWeightFraction : 1 - spec.frontWeightFraction) / 2;
    const springRate = state.suspensionSpringRates[i];
    const rest = staticLoad / springRate;
    state.suspensionStaticLoads[i] = staticLoad;
    state.suspensionRestCompression[i] = rest;
    const pitchDisplacement = -point.z * state.bodyPitch;
    const rollDisplacement = point.x * state.bodyRoll;
    const pitchVelocity = -point.z * state.bodyPitchRate;
    const rollVelocity = point.x * state.bodyRollRate;
    const compression = clamp(
      rest + roadDeltas[i] - state.bodyHeave - pitchDisplacement - rollDisplacement,
      spec.suspensionMinCompressionM,
      spec.suspensionMaxCompressionM,
    );
    const compressionRate = (roadDeltaVelocities[i] || 0)
      - state.bodyHeaveVelocity - pitchVelocity - rollVelocity;
    const rawSpringForce = springRate * compression + spec.suspensionDamperNsPm * compressionRate;
    const springForce = clamp(rawSpringForce, 0, staticLoad * 2.45);
    state.suspensionCompression[i] = compression;
    state.suspensionTravel[i] = compression - rest;
    state.wheelLoads[i] = springForce;
    totalSuspensionForce += springForce;
    suspensionPitchMoment += -point.z * (springForce - staticLoad);
    suspensionRollMoment += point.x * (springForce - staticLoad);
  }

  let totalLongitudinalForce = 0;
  let totalLateralForce = 0;
  let yawMomentRight = 0;
  let tractionActivity = 0;
  let absActivity = 0;

  for (let i = 0; i < 4; i++) {
    const point = state.wheelPositions[i];
    const isFront = i < 2;
    const forwardAtWheel = forwardVelocity - state.yawRate * point.x;
    const lateralAtWheel = sideVelocity - state.yawRate * point.z;
    const steerAngle = isFront ? calculateAckermannSteer(state.steeringAngle, point.x, wheelbase) : 0;
    state.wheelSteerAngles[i] = steerAngle;
    const slipRatio = (state.wheelOmega[i] * radius - forwardAtWheel) / Math.max(Math.abs(forwardAtWheel), 2.8);
    const rollingSpeed = Math.max(Math.abs(forwardAtWheel), Math.abs(state.wheelOmega[i] * radius));
    const steeringBlend = clamp(rollingSpeed / 3.2, 0, 1);
    const slipAngle = steerAngle * steeringBlend
      - Math.atan2(lateralAtWheel, Math.max(0.5, Math.abs(forwardAtWheel))) * signOr(forwardAtWheel);
    state.wheelSlipRatios[i] = slipRatio;
    state.wheelSlipAngles[i] = slipAngle;

    let driveTorque = driveTorques[i];
    const excessWheelSpin = Math.max(0, Math.abs(slipRatio) - 0.14);
    if (throttle > 0.05 && excessWheelSpin > 0) {
      const tractionControl = clamp(1 - excessWheelSpin * 2.15, 0.22, 1);
      tractionActivity += 1 - tractionControl;
      driveTorque *= tractionControl;
    }

    let brakeTorque = brakeDemand * spec.brakeTorqueNm * (isFront ? 1.10 : 0.90);
    const locking = slipRatio * signOr(forwardAtWheel) < -0.20;
    if (brakeDemand > 0 && locking) {
      brakeTorque *= 0.42;
      absActivity += 0.58;
    }

    const normalLoad = Math.max(0, state.wheelLoads[i]);
    const tyre = calculateTyreForces({ slipRatio, slipAngle, normalLoad, friction });
    let longitudinal = tyre.longitudinal;
    let lateral = tyre.lateral;

    // Rotate steered front-tyre forces back into the chassis frame.
    const chassisLongitudinal = longitudinal * Math.cos(steerAngle) - lateral * Math.sin(steerAngle);
    const chassisLateral = longitudinal * Math.sin(steerAngle) + lateral * Math.cos(steerAngle);
    totalLongitudinalForce += chassisLongitudinal;
    totalLateralForce += chassisLateral;
    // In the root frame, right-positive yaw is a rotation about -Y.
    yawMomentRight += -point.z * chassisLateral - point.x * chassisLongitudinal;

    const wheelDirection = signOr(state.wheelOmega[i], signOr(forwardAtWheel));
    const brakeForceTorque = brakeTorque * wheelDirection;
    const angularAcceleration = (driveTorque - brakeForceTorque - longitudinal * radius) / spec.wheelInertiaKgM2;
    state.wheelOmega[i] = clamp(state.wheelOmega[i] + angularAcceleration * dt, -220, 220);
    state.wheelRotation[i] += state.wheelOmega[i] * dt;
    state.wheelLongitudinalForces[i] = chassisLongitudinal;
    state.wheelLateralForces[i] = chassisLateral;
  }

  state.tractionControlActivity = clamp(tractionActivity / 4, 0, 1);
  state.absActivity = clamp(absActivity / 4, 0, 1);

  const rollingForce = spec.rollingResistance * mass * G * Math.cos(environment.pitch ?? 0) * signOr(forwardVelocity, 0);
  const aerodynamicForce = 0.5 * spec.airDensityKgPm3 * spec.dragAreaM2 * forwardVelocity * Math.abs(forwardVelocity);
  const engineBrakeForce = throttle < 0.025 && Math.abs(forwardVelocity) > 2
    ? signOr(forwardVelocity) * 26 * Math.abs(ratio) * spec.finalDrive * spec.drivetrainEfficiency / radius
    : 0;
  const gravityAlongRoad = -G * Math.sin(environment.pitch ?? 0);
  const longitudinalAcceleration = (totalLongitudinalForce - rollingForce - aerodynamicForce - engineBrakeForce) / mass + gravityAlongRoad;
  const bankAcceleration = G * Math.sin(environment.bank ?? 0);
  const lateralAcceleration = totalLateralForce / mass + bankAcceleration;

  state.longitudinalAcceleration = longitudinalAcceleration;
  state.lateralAcceleration = lateralAcceleration;
  state.speed += (longitudinalAcceleration + state.yawRate * sideVelocity) * dt;
  state.lateralVelocity += (lateralAcceleration - state.yawRate * forwardVelocity) * dt;

  const yawAcceleration = (yawMomentRight - state.yawRate * 1450) / (spec.yawInertiaKgM2 * inertiaScale);
  state.yawRate = clamp(state.yawRate + yawAcceleration * dt, -2.6, 2.6);

  const heaveAcceleration = (totalSuspensionForce - mass * frontNormalGravity) / mass;
  state.bodyHeaveVelocity = clamp(state.bodyHeaveVelocity + heaveAcceleration * dt, -2.4, 2.4);
  state.bodyHeave = clamp(state.bodyHeave + state.bodyHeaveVelocity * dt, -0.16, 0.16);

  const pitchMoment = mass * longitudinalAcceleration * spec.cgHeightM + suspensionPitchMoment
    - state.bodyPitchRate * 5200 - state.bodyPitch * 21000;
  const rollMoment = mass * lateralAcceleration * spec.cgHeightM + suspensionRollMoment
    - state.bodyRollRate * 3500 - state.bodyRoll * 18500;
  state.bodyPitchRate = clamp(state.bodyPitchRate + pitchMoment / (spec.pitchInertiaKgM2 * inertiaScale) * dt, -1.5, 1.5);
  state.bodyRollRate = clamp(state.bodyRollRate + rollMoment / (spec.rollInertiaKgM2 * inertiaScale) * dt, -1.8, 1.8);
  state.bodyPitch = clamp(state.bodyPitch + state.bodyPitchRate * dt, -0.16, 0.16);
  state.bodyRoll = clamp(state.bodyRoll + state.bodyRollRate * dt, -0.20, 0.20);

  state.throttle = throttle;
  state.brake = brakeDemand;
  state.accelerationDemand = clamp(Math.abs(state.speed - speedBefore) / (8.5 * dt), 0, 1);
  state.corneringLoad = Math.abs(lateralAcceleration) / G;
  state.slipAngle = Math.atan2(state.lateralVelocity, Math.max(0.5, Math.abs(state.speed)));
  state.suspensionLoadTotal = totalSuspensionForce;
  state.netTyreForce = { longitudinal: totalLongitudinalForce, lateral: totalLateralForce };
  return state;
}
