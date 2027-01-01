import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_ASSETS, deriveAudioMix, rpmToPlaybackRate } from '../src/systems/audioAssets.js';
import { createVehiclePhysicsState, stepVehiclePhysics, VEHICLE_SPEC } from '../src/systems/vehiclePhysics.js';
import {
  createAdaptiveQualityController,
  createGpuTimer,
  createPerformanceProfiler,
  percentile,
} from '../src/systems/performanceProfiler.js';

test('recorded audio catalogue uses local-first files and traceable source URLs', () => {
  assert.equal(Object.keys(AUDIO_ASSETS).length, 7);
  for (const [key, asset] of Object.entries(AUDIO_ASSETS)) {
    assert.ok(asset.file && asset.local.startsWith('/audio/'), `${key} should expose a local asset path`);
    assert.ok(asset.remote.startsWith('https://raw.githubusercontent.com/'), `${key} should use a secure source URL`);
  }
});

test('engine recording playback rate follows RPM monotonically and stays bounded', () => {
  const idle = rpmToPlaybackRate(820);
  const mid = rpmToPlaybackRate(3200);
  const redline = rpmToPlaybackRate(5650);
  assert.equal(idle, 0.78);
  assert.ok(mid > idle && mid < redline);
  assert.equal(redline, 1.8);
  assert.equal(rpmToPlaybackRate(9000), 1.8);
});

test('audio mix reacts to throttle, wheel slip, rain, speed and off-road movement', () => {
  const quiet = deriveAudioMix({ speed: 0, throttle: 0, engineRpm: 820 }, { rainIntensity: 0, surfaceWetness: 0 });
  const driving = deriveAudioMix({ speed: 24, throttle: 0.8, engineRpm: 3200 }, { rainIntensity: 0.9, surfaceWetness: 0.95 });
  const sliding = deriveAudioMix({
    speed: 24, throttle: 0.8, engineRpm: 3200,
    wheelSlipRatios: [0.52, 0.12, 0.08, 0.1],
    wheelSlipAngles: [0.21, 0.04, 0.03, 0.02],
  }, { rainIntensity: 0.9, surfaceWetness: 0.95 });
  const braking = deriveAudioMix({ speed: 20, brake: 1 }, { rainIntensity: 0.8, surfaceWetness: 0.9 });
  const offRoad = deriveAudioMix({ speed: 18, lateralOffset: 5.1 }, { rainIntensity: 0.8, surfaceWetness: 0.9 });
  assert.ok(driving.engineGain > quiet.engineGain);
  assert.ok(driving.rainGain > quiet.rainGain);
  assert.ok(driving.windGain > quiet.windGain);
  assert.ok(sliding.tyreGain > driving.tyreGain);
  assert.ok(sliding.slip > 0);
  assert.ok(braking.tyreGain > quiet.tyreGain);
  assert.ok(offRoad.gravelGain > 0);
});

test('vehicle physics publishes brake demand for the audio mixer', () => {
  const state = createVehiclePhysicsState();
  stepVehiclePhysics(state, { throttle: 0, brake: 0.75, reverse: false, steer: 0 }, {
    pitch: 0, bank: 0, rainIntensity: VEHICLE_SPEC.rainIntensity, surfaceWetness: VEHICLE_SPEC.surfaceWetness,
    wheelRoadDeltas: [0, 0, 0, 0], wheelRoadDeltaVelocities: [0, 0, 0, 0],
  }, 1 / 120);
  assert.equal(state.brake, 0.75);
});

test('percentile is deterministic and handles empty arrays', () => {
  assert.equal(percentile([], 0.99), null);
  assert.equal(percentile([10, 20, 30, 40], 0.5), 20);
  assert.equal(percentile([10, 20, 30, 40], 0.99), 40);
});

test('profiler reports frame, 1% low, CPU, renderer and export notes', () => {
  const profiler = createPerformanceProfiler({ capacity: 60 });
  for (const frameMs of [16.7, 16.8, 17.0, 33.4, 16.6]) {
    profiler.recordFrame({
      frameMs,
      cpuMs: 4.5,
      rendererInfo: { render: { calls: 88, triangles: 125000, points: 0 }, memory: { geometries: 21, textures: 14 } },
    });
  }
  const snapshot = profiler.getSnapshot();
  assert.equal(snapshot.sampleCount, 5);
  assert.ok(snapshot.averageFps > 0);
  assert.equal(snapshot.p99FrameMs, 33.4);
  assert.ok(snapshot.onePercentLowFps < snapshot.averageFps);
  assert.equal(snapshot.p95CpuMs, 4.5);
  assert.equal(snapshot.renderer.calls, 88);
  assert.equal(snapshot.renderer.triangles, 125000);
  const report = profiler.exportReport(null, { tier: 2 });
  assert.equal(report.quality.tier, 2);
  assert.match(report.measurementNotes.cpu, /not whole-device CPU utilisation/i);
  profiler.dispose();
});

test('adaptive quality reduces tier under sustained slow frames and recovers cautiously', () => {
  const quality = createAdaptiveQualityController({ initialTier: 3, downAfterMs: 1000, upAfterMs: 2000 });
  assert.equal(quality.update(24, 500), 3);
  assert.equal(quality.update(24, 500), 2);
  assert.equal(quality.update(14, 1000), 2);
  assert.equal(quality.update(14, 1000), 3);
  assert.equal(quality.update(14, 1000), 3);
  assert.equal(quality.update(Number.NaN, 1000), 3);
});

test('GPU profiler fails safely on browsers without WebGL timer query support', () => {
  const timer = createGpuTimer(null);
  assert.equal(timer.supported, false);
  assert.equal(timer.begin(), null);
  assert.deepEqual(timer.poll(), []);
  timer.dispose();
});
