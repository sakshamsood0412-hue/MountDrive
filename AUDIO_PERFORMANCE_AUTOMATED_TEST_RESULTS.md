# Automated Test Results — Audio & Performance Upgrade

Date of run: 2027-01-01 (build container)

## Summary

- JavaScript parse checks: PASS — all `.js` and `.mjs` files in `src/`, `scripts/` and `tests/` passed `node --check`.
- Audio/performance unit tests: PASS — 8/8.
- Full project test command: 28 passed; 2 test files failed to load because the `three` package is absent, not because an assertion failed.
- Production build: BLOCKED — `vite: not found`.
- Browser/runtime performance capture: NOT RUN.

## New audio/performance tests (8/8)

1. Seven-entry recorded-audio catalogue exposes local files and HTTPS source URLs.
2. Engine playback rate follows RPM monotonically and remains bounded.
3. Audio mix reacts to throttle, wheel slip, wet weather, speed and off-road position; braking raises the tyre-friction layer.
4. Vehicle physics publishes actual brake demand for the audio mixer.
5. Percentile helper is deterministic and handles empty input.
6. Profiler reports average FPS, 1% low estimate, frame-time percentiles, main-thread timing, renderer counts and export notes.
7. Adaptive quality reduces tier under sustained slow frames and recovers cautiously under sustained headroom.
8. GPU timer wrapper degrades safely when WebGL timer-query support is unavailable.

## Full suite

`npm test` result: **28 passed, 2 failed-to-load**.

The blocked test files are:

- `tests/mission.test.js` — import chain requires `three` from `src/world/roadPath.js`.
- `tests/road-path.test.js` — imports `three` directly.

All other discovered tests passed, including the project smoke checks, vehicle physics checks and eight new tests listed above.

## Production build

`npm run build` could not start because Vite is not installed (`sh: 1: vite: not found`). The workspace could not access the npm registry to install dependencies.

## Not measured

No real runtime average FPS, 1% low, CPU utilisation, GPU load/time, process memory, GPU memory, load duration, desktop/mobile device profile or sustained 60 FPS result was collected. The F3 panel and JSON export are instrumentation included for target-device runs; they are not benchmark results themselves.

Audio file binaries were also not downloaded. The recorded-audio runtime, local-first fetch path and source manifest are present, but browser playback was not verified.
