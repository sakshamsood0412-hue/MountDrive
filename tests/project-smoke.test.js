import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readProjectFile(relativePath) {
  return readFileSync(resolve(projectRoot, relativePath), 'utf8');
}

test('required 3D assets are included and non-empty', () => {
  for (const asset of ['public/car.glb', 'public/lythwood_terrace_4k.exr']) {
    const absolutePath = resolve(projectRoot, asset);
    assert.ok(existsSync(absolutePath), `${asset} should be included`);
    assert.ok(statSync(absolutePath).size > 1024 * 1024, `${asset} should not be an empty placeholder`);
  }
});

test('all relative imports resolve inside the project', () => {
  const sourceRoot = resolve(projectRoot, 'src');
  const sourceFiles = [];
  function collect(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = resolve(directory, entry.name);
      if (entry.isDirectory()) collect(fullPath);
      else if (/\.(js|css)$/.test(entry.name)) sourceFiles.push(fullPath);
    }
  }
  collect(sourceRoot);

  let checkedImports = 0;
  for (const sourceFile of sourceFiles) {
    const source = readFileSync(sourceFile, 'utf8');
    const patterns = [
      /from\s+['\"](\.[^'\"]+)['\"]/g,
      /import\s+['\"](\.[^'\"]+)['\"]/g,
    ];
    for (const pattern of patterns) {
      for (const match of source.matchAll(pattern)) {
        const importedPath = resolve(dirname(sourceFile), match[1]);
        assert.ok(existsSync(importedPath), `Imported file should exist: ${importedPath}`);
        checkedImports++;
      }
    }
  }
  assert.ok(checkedImports >= 20, 'The modular source graph should be checked');
});

test('HUD controls required by the main loop are present in the document', () => {
  const html = readProjectFile('index.html');
  for (const id of ['game-root', 'fps', 'speed', 'distance', 'mission-progress-fill', 'fuel-fill', 'finish-screen', 'pause-screen', 'audio-toggle', 'pause-button']) {
    assert.match(html, new RegExp(`id=["']${id}["']`), `Expected #${id} in index.html`);
  }
  for (const action of ['pause', 'resume', 'restart', 'camera']) {
    assert.match(html, new RegExp(`data-action=["']${action}["']`), `Expected ${action} action button`);
  }
});

test('package scripts expose build, development and test commands', () => {
  const packageJson = JSON.parse(readProjectFile('package.json'));
  assert.equal(packageJson.scripts.dev, 'vite');
  assert.equal(packageJson.scripts.build, 'vite build');
  assert.equal(packageJson.scripts.test, 'node --test');
});


test('the road infrastructure is wired to the shared arc-length route', () => {
  const path = readProjectFile('src/world/roadPath.js');
  const road = readProjectFile('src/world/road.js');
  const infrastructure = readProjectFile('src/world/infrastructure.js');
  const driving = readProjectFile('src/systems/driving.js');
  const mission = readProjectFile('src/systems/mission.js');
  const main = readProjectFile('src/main.js');
  assert.match(path, /export function roadPoseAtDistance/);
  assert.match(road, /roadPoseAtDistance/);
  assert.match(infrastructure, /export const ROAD_FEATURES/);
  assert.match(infrastructure, /function addBridge/);
  assert.match(infrastructure, /function addTunnel/);
  assert.match(driving, /state\.routeDistance/);
  assert.match(mission, /car\.routeDistance/);
  assert.match(main, /buildRoadInfrastructure/);
  assert.doesNotMatch(driving, /roadPoseAtZ/);
});

test('vegetation samples route distance before deriving its terrain position', () => {
  const vegetation = readProjectFile('src/world/vegetation.js');
  assert.match(vegetation, /const distance = 25 \+ random\(\)/);
  assert.match(vegetation, /roadPoint\(distance, lateral, terrainHeightAtOffset\(distance, lateral\)\)/);
  assert.doesNotMatch(vegetation, /roadPoseAtZ\(z\)/);
});


test('arcade velocity steering has been replaced by integrated tyre and suspension forces', () => {
  const driving = readProjectFile('src/systems/driving.js');
  const physics = readProjectFile('src/systems/vehiclePhysics.js');
  const car = readProjectFile('src/car.js');
  const main = readProjectFile('src/main.js');
  const spray = readProjectFile('src/systems/wheelSpray.js');
  assert.match(driving, /stepVehiclePhysics/);
  assert.match(driving, /roadSampleForWheel/);
  assert.match(driving, /resolveRoadBoundary/);
  assert.match(driving, /state\.headingError/);
  assert.match(physics, /calculateTyreForces/);
  assert.match(physics, /suspensionCompression/);
  assert.match(physics, /frontDriveFraction/);
  assert.match(physics, /hydroplaning/);
  assert.match(physics, /resolveRoadBoundary/);
  assert.match(car, /wheelPhysics:/);
  assert.match(car, /suspensionTravel/);
  assert.match(main, /createDrivingState\(car\)/);
  assert.match(spray, /uCarBackward/);
  assert.match(spray, /getWorldQuaternion/);
  assert.doesNotMatch(driving, /THREE\.MathUtils\.damp\(state\.lateralVelocity/);
});
