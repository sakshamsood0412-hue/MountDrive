import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destination = resolve(root, 'public/audio');
const assets = [
  ['car_engine.mp3', 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/car_engine.mp3'],
  ['dirt_driving.ogg', 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/dirt_driving.ogg'],
  ['tire_screech.wav', 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/tire_screech.wav'],
  ['rain-loop.ogg', 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/rain-loop.ogg'],
  ['thunder-distant.ogg', 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/thunder-distant.ogg'],
  ['fishing-splash.ogg', 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/fishing-splash.ogg'],
  ['wind.ogg', 'https://raw.githubusercontent.com/Muges/ambientsounds/master/wind.ogg'],
];

await mkdir(destination, { recursive: true });
const failures = [];
for (const [filename, url] of assets) {
  try {
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 2048) throw new Error(`Unexpectedly small response (${bytes.byteLength} bytes)`);
    const path = resolve(destination, filename);
    await writeFile(path, bytes);
    console.log(`Downloaded ${filename}: ${bytes.byteLength.toLocaleString()} bytes`);
  } catch (error) {
    failures.push({ filename, url, error: String(error.message ?? error) });
    console.error(`FAILED ${filename}: ${error.message ?? error}`);
  }
}
if (failures.length) {
  console.error(`\n${failures.length} audio asset(s) could not be fetched. Check network access and the asset source URLs.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${assets.length} audio assets are present in public/audio/.`);
}
