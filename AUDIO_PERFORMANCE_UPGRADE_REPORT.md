# Mountain Drive — Audio & Performance Upgrade Handoff

## Implementation included in this source archive

### Recorded-audio system

- Replaced the old oscillator/noise generator with a Web Audio controller that plays decoded audio recordings only. There is no synthesized fallback when an asset is missing.
- Added local-first loading from `public/audio/`, with a documented remote raw-GitHub fallback for online runs.
- Added a source manifest and `npm run audio:fetch` script for seven CC0-selected recordings: engine, gravel, tyre squeal, rain loop, distant thunder, water splash and wind.
- Engine playback rate follows simulated engine RPM, throttle influences engine level, and a gear change briefly cuts engine gain.
- Tyre-friction audio responds to per-wheel slip ratios/angles and brake input; gravel audio responds to off-pavement lateral position.
- Rain and wind levels respond to weather, speed and wetness. Thunder and water-splash recordings are spatial one-shots with cooldowns; splashes currently use a wet-weather/speed trigger, not a puddle-contact detector.
- Added an HRTF spatial panner for the engine, listener orientation/position updates, inverse-distance attenuation for one-shots, gain smoothing and a dynamics compressor.
- Audio is enabled only after a user gesture to respect browser autoplay rules. Use the HUD's ENABLE AUDIO button or the first driving input.

**Asset packaging limit:** The seven audio binaries are **not embedded** in this ZIP. The build workspace could not reach public repositories, so only the local-first loader, remote fallback, fetch script and provenance/licence manifest are included. In a network-enabled checkout, run `npm run audio:fetch` to place the recordings into `public/audio/`. The runtime fetch route is not verified in an actual browser in this environment. If both local and remote fetches fail, audio reports missing files and remains silent rather than substituting fake procedural audio.

The chosen engine/gravel/tyre assets and their CC0 status are listed in the upstream Freesound source manifest. Rain, thunder and splash CC0 provenance is listed in the OpenMMO asset manifest. Wind provenance is listed in the AmbientSounds repository. See `AUDIO_ASSET_LICENSES.md` for exact file IDs, creators and source links. Re-check availability and licences before commercial distribution.

### Performance instrumentation and adaptive quality

- F3 opens a live runtime telemetry panel; EXPORT JSON downloads the current measurements and device/resource details.
- Rolling frame-time capture provides average FPS, 1% low estimate (1000 / p99 requestAnimationFrame interval), p50/p95/p99 frame time, p95 main-thread update/render-submission time, renderer draw calls and triangle count.
- Optional GPU elapsed time uses `EXT_disjoint_timer_query_webgl2` when the browser supports it and returns valid, non-disjoint results.
- JavaScript heap is included only when `performance.memory` is exposed; renderer geometry/texture counts are included. Standard web APIs do not expose reliable total process memory or GPU-memory consumption.
- Export includes app-initialization time, audio-asset loading duration (after audio is requested) and Resource Timing entries for GLB, HDR and audio resources where the browser exposes them.
- Adaptive quality has four tiers. It changes render pixel ratio, post-processing quality, shadow-map enablement, rain/spray particle budgets and wet-road reflection target resolution based on sustained p95 frame time. It is a quality controller, not a verified 60 FPS guarantee.
- `renderer.info.autoReset` is disabled and counters are reset once per frame so multi-pass rendering is counted together.

## Automated verification in this workspace

| Check | Result |
|---|---|
| JavaScript syntax checks across `src/`, `scripts/`, `tests/` | PASS — 0 syntax errors |
| New audio/performance unit tests | PASS — 8/8 |
| Full `npm test` suite | 28 passed; 2 test files could not load because `three` is not installed |
| `npm run build` | BLOCKED — `vite` executable not installed |
| Audio binary fetch | NOT RUN / BLOCKED — outbound network unavailable; binaries absent from ZIP |
| Browser audio playback | NOT VERIFIED |
| Browser/WebGL gameplay | NOT VERIFIED |
| Desktop/mobile FPS and 1% lows | NOT MEASURED |
| Device CPU/GPU and total memory | NOT MEASURED |

The 2 blocked test files are `tests/mission.test.js` and `tests/road-path.test.js`; both import project modules that require Three.js. The 28 passing tests include project smoke checks, vehicle-physics tests and the new audio/performance tests. See `AUDIO_PERFORMANCE_AUTOMATED_TEST_RESULTS.md` for the command output summary.

## Environment available for this build handoff

This is the **build container**, not a user desktop or phone benchmark:

- OS/kernel: Linux x86_64, kernel `6.18.64`
- Node.js: `v22.16.0`
- npm: `10.9.2`
- Chromium binary present: `144.0.7559.96`
- CPU reported to container: 3 online vCPUs; host model string `AMD EPYC 9V74 80-Core Processor`
- Memory visible to container: approximately 5.8 GiB
- GPU device: no `/dev/dri` device exposed; `nvidia-smi` unavailable
- Project dependency state: no installed `node_modules`; no offline cache for `three` or `vite`

Because there is no exposed hardware GPU and the application dependencies could not be installed, this environment cannot produce a meaningful supported-device frame-rate benchmark. **No 60 FPS claim is made.** No synthetic frame-rate numbers are substituted for device measurements.

## Required validation on target devices

1. From the project root, run `npm install`.
2. Run `npm run audio:fetch` in a network-enabled terminal. Confirm the seven files exist in `public/audio/` and review `AUDIO_ASSET_LICENSES.md`.
3. Run `npm test` and `npm run build`.
4. Run `npm run dev`, open the app, select ENABLE AUDIO and verify each recording in the browser console/network panel.
5. Drive through acceleration, gear changes, hard braking, tyre slip, gravel shoulder, heavy rain and tunnel/bridge sections. Confirm audio levels and spatial positioning.
6. Press F3 and export JSON on every target desktop/mobile device after a representative full-route session. Compare average FPS, 1% lows, p95 frame time, GPU samples where available, JavaScript heap, draw calls, triangle count and startup/resource timings.
7. Only describe the target as stable 60 FPS after sustained capture shows frame pacing appropriate for 60 Hz on that specific device and graphics preset. Keep the JSON reports with the release.
