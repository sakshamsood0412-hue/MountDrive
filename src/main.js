import * as THREE from 'three';
import { SETTINGS } from './settings.js';
import { createCar } from './car.js';
import { buildRoad } from './world/road.js';
import { buildRoadInfrastructure } from './world/infrastructure.js';
import { roadPoseAtDistance, roadFrameQuaternion } from './world/roadPath.js';
import { buildCliffs } from './world/cliffs.js';
import { buildVegetation } from './world/vegetation.js';
import { buildSky } from './world/sky.js';
import { buildLighting } from './world/lights.js';
import { buildPetrolPump } from './world/petrolPump.js';
import { createPostProcessing } from './systems/postprocessing.js';
import { createControls } from './systems/controls.js';
import { createDrivingState, updateDriving } from './systems/driving.js';
import { createGameCamera } from './systems/camera.js';
import { createHud } from './ui/hud.js';
import { createMission, updateMission, resetMission } from './systems/mission.js';
import { estimateSunFromEquirectangular } from './systems/environment.js';
import { createRain } from './systems/rain.js';
import { createWheelSpray } from './systems/wheelSpray.js';
import { createAudioController } from './systems/audio.js';
import { createAdaptiveQualityController, createGpuTimer, createPerformanceProfiler } from './systems/performanceProfiler.js';
import { VEHICLE_SPEC } from './systems/vehiclePhysics.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import './style.css';

const appBootStartedAt = performance.now();
const root = document.getElementById('game-root');
const loading = document.getElementById('loading');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4dc);

// Keep the full visual path on desktop while reserving fill-rate and particle
// budget on phones and entry-level laptops.
const compactScreen = window.matchMedia('(max-width: 760px)').matches;
const lowPowerDevice = compactScreen
  || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
  || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
const qualityScale = lowPowerDevice ? 0.58 : 1;
const maxPixelRatio = Math.min(SETTINGS.renderer.maxPixelRatio, lowPowerDevice ? 1.3 : 1.75);

function currentPixelRatio() {
  return Math.min(window.devicePixelRatio || 1, maxPixelRatio);
}

function downsampleHdrTexture(texture, maxWidth = 1024, maxHeight = 512) {
  const image = texture.image;
  const source = image?.data;
  const width = image?.width;
  const height = image?.height;
  if (!source || !width || !height) return texture;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  if (scale >= 1) return texture;

  const nextWidth = Math.max(1, Math.floor(width * scale));
  const nextHeight = Math.max(1, Math.floor(height * scale));
  const channels = source.length / (width * height);
  const reduced = new Float32Array(nextWidth * nextHeight * channels);
  for (let y = 0; y < nextHeight; y++) {
    const y0 = Math.floor(y * height / nextHeight);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * height / nextHeight));
    for (let x = 0; x < nextWidth; x++) {
      const x0 = Math.floor(x * width / nextWidth);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / nextWidth));
      const output = (y * nextWidth + x) * channels;
      let samples = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const input = (sy * width + sx) * channels;
          for (let channel = 0; channel < channels; channel++) reduced[output + channel] += source[input + channel];
          samples++;
        }
      }
      for (let channel = 0; channel < channels; channel++) reduced[output + channel] /= samples;
    }
  }

  const compact = new THREE.DataTexture(reduced, nextWidth, nextHeight, texture.format, THREE.FloatType);
  compact.mapping = texture.mapping;
  compact.colorSpace = texture.colorSpace;
  compact.flipY = texture.flipY;
  compact.wrapS = texture.wrapS;
  compact.wrapT = texture.wrapT;
  compact.magFilter = texture.magFilter;
  compact.minFilter = texture.minFilter;
  compact.generateMipmaps = texture.generateMipmaps;
  compact.needsUpdate = true;
  texture.dispose();
  return compact;
}

const gameCamera = createGameCamera();
const renderer = new THREE.WebGLRenderer({
  antialias: SETTINGS.renderer.antialias,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(currentPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = SETTINGS.renderer.toneMapping === 'ACES' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
renderer.toneMappingExposure = SETTINGS.renderer.exposure;
renderer.shadowMap.enabled = SETTINGS.shadows.enabled;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
renderer.domElement.id = 'game-canvas';
renderer.domElement.setAttribute('aria-label', 'Ridgeline 3D mountain driving game');
root.appendChild(renderer.domElement);

buildSky(scene);

// The included panorama is OpenEXR, so EXRLoader is required. A missing or
// unsupported panorama falls back to the procedural sky rather than blocking play.
let exrTexture = null;
let environmentTarget = null;
let sunFromHdri = null;
try {
  const exrLoader = new EXRLoader();
  exrLoader.setDataType(THREE.FloatType);
  exrTexture = await exrLoader.loadAsync('/lythwood_terrace_4k.exr');
  exrTexture.mapping = THREE.EquirectangularReflectionMapping;
  exrTexture.colorSpace = THREE.LinearSRGBColorSpace;
  exrTexture.generateMipmaps = false;
  if (lowPowerDevice) exrTexture = downsampleHdrTexture(exrTexture);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  environmentTarget = pmremGenerator.fromEquirectangular(exrTexture);
  scene.background = exrTexture;
  scene.backgroundBlurriness = 0.12;
  scene.backgroundIntensity = 0.48;
  scene.environment = environmentTarget.texture;
  scene.environmentIntensity = 0.78;
  pmremGenerator.dispose();
  sunFromHdri = estimateSunFromEquirectangular(exrTexture);
} catch (error) {
  console.warn('HDR environment unavailable; using the procedural mountain sky.', error);
  scene.background = new THREE.Color(0x273b4b);
  scene.environment = null;
}

const road = buildRoad(scene);
const infrastructure = buildRoadInfrastructure(scene);
buildCliffs(scene);
buildVegetation(scene);
const petrolPump = buildPetrolPump(scene);
const lighting = buildLighting(scene, sunFromHdri);

let car;
try {
  car = await createCar();
} catch (error) {
  loading.innerHTML = '<div class="loading-mark">R</div><div class="loading-title">VEHICLE LOAD FAILED</div><small>CHECK THAT PUBLIC/CAR.GLB IS PRESENT AND RELOAD</small>';
  console.error('The supplied vehicle asset could not be loaded.', error);
  throw error;
}
const startPose = roadPoseAtDistance(0);
car.routeDistance = 0;
car.group.position.copy(startPose.position);
car.group.quaternion.copy(roadFrameQuaternion(startPose));
scene.add(car.group);

const rain = createRain(scene, Math.max(1400, Math.round(SETTINGS.weather.rainCount * qualityScale)));
const wheelSpray = createWheelSpray(scene, car, Math.max(420, Math.round(SETTINGS.weather.wheelSprayCount * qualityScale)));
const post = createPostProcessing(renderer, scene, gameCamera.camera, { lowPower: lowPowerDevice });
const profiler = createPerformanceProfiler({ capacity: 900 });
const gpuTimer = createGpuTimer(renderer.getContext());
const qualityController = createAdaptiveQualityController({ initialTier: lowPowerDevice ? 2 : 3 });
let activeQualityTier = qualityController.getTier();
let lastQualityChangeAt = 0;
let lastPerformanceUiAt = 0;
const qualityPixelScales = [0.66, 0.76, 0.88, 1.0];
const qualityParticleScales = [0.54, 0.68, 0.84, 1.0];
const drivingState = createDrivingState(car);
drivingState.vehicleWidthM = car.wheelPhysics.widthM || 2.02;
let mission = createMission();
let paused = false;
const hud = createHud(gameCamera);
const audio = createAudioController();
const performancePanel = document.getElementById('perf-panel');
const performanceFields = {
  avg: document.getElementById('perf-average'),
  low: document.getElementById('perf-low'),
  frame: document.getElementById('perf-frame'),
  cpu: document.getElementById('perf-cpu'),
  gpu: document.getElementById('perf-gpu'),
  memory: document.getElementById('perf-memory'),
  calls: document.getElementById('perf-calls'),
  triangles: document.getElementById('perf-triangles'),
  quality: document.getElementById('perf-quality'),
  device: document.getElementById('perf-device'),
};
const performanceExportButton = document.getElementById('perf-export');

function setPaused(nextValue) {
  paused = Boolean(nextValue);
  if (paused) controls?.clearHeld();
  hud.setPaused(paused);
}

function restartMission() {
  paused = false;
  hud.setPaused(false);
  mission = resetMission(car, drivingState);
}

const controls = createControls(
  () => gameCamera.cycle(),
  restartMission,
  () => setPaused(!paused),
  startAudioFromGesture,
);

const audioButton = document.getElementById('audio-toggle');
function refreshAudioStatus() {
  const status = audio.getDiagnostics();
  if (status.status === 'loading') audioButton.textContent = 'AUDIO LOAD';
  else if (status.loaded.length === 0 && status.status !== 'not-started') audioButton.textContent = 'AUDIO OFFLINE';
  else hud.setAudioMuted(audio.isMuted());
  audioButton.disabled = status.status === 'unsupported';
}

function startAudioFromGesture() {
  if (!audio.start()) {
    audioButton.textContent = 'AUDIO N/A';
    audioButton.disabled = true;
    return false;
  }
  refreshAudioStatus();
  audio.whenReady().then(refreshAudioStatus);
  return true;
}

function onAudioToggle() {
  if (!audio.isStarted()) startAudioFromGesture();
  else {
    audio.toggleMuted();
    refreshAudioStatus();
  }
}
if (audio.isSupported()) {
  audioButton.addEventListener('click', onAudioToggle);
} else {
  audioButton.textContent = 'AUDIO N/A';
  audioButton.disabled = true;
  audioButton.setAttribute('aria-label', 'Audio is not supported in this browser');
}

function onVisibilityChange() {
  if (document.hidden && !paused) setPaused(true);
}
document.addEventListener('visibilitychange', onVisibilityChange);

let previousTime = performance.now();
let currentFps = 0;
let elapsedTime = 0;

function applyQualityTier(tier) {
  activeQualityTier = Math.max(0, Math.min(3, Math.round(tier)));
  const width = window.innerWidth;
  const height = window.innerHeight;
  const pixelRatio = Math.max(0.65, currentPixelRatio() * qualityPixelScales[activeQualityTier]);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  post.setSize(width, height);
  post.setQualityTier(activeQualityTier);
  renderer.shadowMap.enabled = SETTINGS.shadows.enabled && activeQualityTier >= 2;
  rain.setQualityScale(qualityParticleScales[activeQualityTier]);
  wheelSpray.setQualityScale(qualityParticleScales[activeQualityTier]);
  const baseReflectionScale = lowPowerDevice ? 0.38 : 0.60;
  const reflectionScale = baseReflectionScale * (0.66 + activeQualityTier * 0.113);
  road.reflector.getRenderTarget().setSize(
    Math.max(192, Math.floor(width * reflectionScale * pixelRatio)),
    Math.max(192, Math.floor(height * reflectionScale * pixelRatio)),
  );
  lastQualityChangeAt = performance.now();
}

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  gameCamera.camera.aspect = width / height;
  gameCamera.camera.updateProjectionMatrix();
  applyQualityTier(activeQualityTier);
}
window.addEventListener('resize', onResize);
onResize();

function renderPerformancePanel(snapshot) {
  if (!performancePanel || performancePanel.hidden) return;
  const show = (value, suffix = '') => Number.isFinite(value) ? `${value.toFixed(1)}${suffix}` : 'N/A';
  performanceFields.avg.textContent = show(snapshot.averageFps);
  performanceFields.low.textContent = show(snapshot.onePercentLowFps);
  performanceFields.frame.textContent = show(snapshot.p95FrameMs, ' ms');
  performanceFields.cpu.textContent = show(snapshot.p95CpuMs, ' ms');
  performanceFields.gpu.textContent = snapshot.averageGpuMs === null ? 'N/A' : show(snapshot.averageGpuMs, ' ms');
  performanceFields.memory.textContent = snapshot.jsHeapUsedMb === null ? 'N/A' : show(snapshot.jsHeapUsedMb, ' MB');
  performanceFields.calls.textContent = snapshot.renderer.calls ?? 'N/A';
  performanceFields.triangles.textContent = snapshot.renderer.triangles?.toLocaleString?.() ?? 'N/A';
  performanceFields.quality.textContent = ['ULTRA-LOW', 'PERFORMANCE', 'BALANCED', 'HIGH'][activeQualityTier];
  performanceFields.device.textContent = `${navigator.hardwareConcurrency ?? '?'} CPU threads · ${navigator.deviceMemory ?? '?'} GB RAM hint · ${renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL'}`;
}

function downloadPerformanceReport() {
  const report = profiler.exportReport(renderer, {
    tier: activeQualityTier,
    preset: ['ULTRA-LOW', 'PERFORMANCE', 'BALANCED', 'HIGH'][activeQualityTier],
    pixelRatio: renderer.getPixelRatio(),
    adaptiveQuality: true,
  });
  report.loading = {
    appInitializationMs: appInitializationMs,
    audioAssetLoadingMs: audio.getDiagnostics().loadDurationMs,
    resources: performance.getEntriesByType('resource')
      .filter(entry => /\.(glb|exr|mp3|ogg|wav)(\?|$)/i.test(entry.name))
      .map(entry => ({
        resource: entry.name, durationMs: entry.duration,
        transferSizeBytes: entry.transferSize || null, decodedBodySizeBytes: entry.decodedBodySize || null,
      })),
    note: 'Resource timing visibility depends on browser timing permissions and cache state.',
  };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mountain-drive-performance-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function onPerformanceKey(event) {
  if (event.code !== 'F3' || event.repeat) return;
  event.preventDefault();
  performancePanel.hidden = !performancePanel.hidden;
  if (!performancePanel.hidden) renderPerformancePanel(profiler.getSnapshot());
}
window.addEventListener('keydown', onPerformanceKey);
performanceExportButton?.addEventListener('click', downloadPerformanceReport);

function animate(now) {
  requestAnimationFrame(animate);
  const frameMs = Math.max(0.1, now - previousTime);
  const delta = Math.min(frameMs / 1000, 0.04);
  previousTime = now;
  elapsedTime += delta;
  const cpuStart = performance.now();
  renderer.info.reset();

  if (!paused && mission.status === 'running') {
    const input = controls.getInput();
    updateDriving(car, drivingState, input, delta);
    updateMission(mission, car, drivingState, delta);
  } else if (!paused) {
    drivingState.speed *= Math.exp(-5.0 * delta);
    if (Math.abs(drivingState.speed) < 0.03) drivingState.speed = 0;
  }

  gameCamera.update(car, paused ? 0 : drivingState.speed, delta);
  lighting.updateForPosition(car.routeDistance);
  petrolPump.updateForPosition(car.routeDistance);
  infrastructure.updateForPosition(car.routeDistance, car);
  rain.update(gameCamera.camera, delta, elapsedTime);
  wheelSpray.update(elapsedTime, paused ? 0 : drivingState.speed);
  road.updateForPosition(car.routeDistance, elapsedTime);
  post.setHeadlights(car.headlights, elapsedTime);
  post.setFocus(car.group, gameCamera.camera, gameCamera.modeIndex, paused ? 0 : drivingState.speed);
  const gpuQuery = gpuTimer.begin();
  post.render(elapsedTime);
  gpuTimer.end(gpuQuery);
  audio.update(drivingState, gameCamera.camera, car, {
    rainIntensity: VEHICLE_SPEC.rainIntensity,
    surfaceWetness: VEHICLE_SPEC.surfaceWetness,
  });

  const cpuMs = performance.now() - cpuStart;
  profiler.recordFrame({ frameMs, cpuMs, rendererInfo: renderer.info });
  for (const gpuMs of gpuTimer.poll()) profiler.recordFrame({ gpuMs });
  const snapshot = profiler.getSnapshot();
  currentFps = snapshot.averageFps ?? 0;
  if (now - lastQualityChangeAt > 5200 && snapshot.sampleCount >= 60) {
    const nextTier = qualityController.update(snapshot.p95FrameMs, frameMs);
    if (nextTier !== activeQualityTier) applyQualityTier(nextTier);
  }
  if (now - lastPerformanceUiAt >= 500) {
    renderPerformancePanel(snapshot);
    lastPerformanceUiAt = now;
  }
  hud.update(drivingState.speed, car.group.position, currentFps, mission, drivingState);
}

requestAnimationFrame(animate);
const appInitializationMs = performance.now() - appBootStartedAt;
// Fade away after the first scene is assembled; the first animation frame then
// takes over without a hard cut from the loading screen.
window.setTimeout(() => loading?.classList.add('is-hidden'), 650);

window.addEventListener('beforeunload', () => {
  controls.dispose();
  audioButton.removeEventListener('click', onAudioToggle);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('resize', onResize);
  window.removeEventListener('keydown', onPerformanceKey);
  performanceExportButton?.removeEventListener('click', downloadPerformanceReport);
  profiler.dispose();
  gpuTimer.dispose();
  post.dispose();
  rain.dispose();
  wheelSpray.dispose();
  road.reflector.dispose();
  environmentTarget?.dispose();
  exrTexture?.dispose();
  audio.dispose();
});
