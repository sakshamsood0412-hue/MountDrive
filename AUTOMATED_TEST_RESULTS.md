# Automated Test Results — 1 January 2027

## Passed

- JavaScript syntax check across all source and test `.js` files.
- Dependency-free project, integration and vehicle-physics tests: **20 passed, 0 failed** using:
  ```bash
  node --test tests/project-smoke.test.js tests/vehicle-physics.test.js
  ```
- Engine torque curve and six-speed shift behaviour.
- Wet grip reduction and speed-dependent hydroplaning.
- Combined tyre friction-circle limit.
- Wet 0–100 km/h and wet 100–0 km/h regression simulations.
- Steering-generated yaw, lateral acceleration, mild-slide recovery, road-grade response and barrier-impact dissipation.
- Four independent wheel suspension samples, front/rear acceleration / braking load transfer, and dynamic payload-load response.
- Bundled car / HDR assets, local relative imports, HUD controls, route wiring and physics integration checks.

## Blocked / not run

- Full `npm test`: the 20 dependency-free tests pass; `tests/mission.test.js` and `tests/road-path.test.js` fail to load because `three` is not installed (`ERR_MODULE_NOT_FOUND`). The full-run summary is 20 passed and 2 test-file load failures; those assertions did not execute.
- `npm run build`: blocked because `vite` is not installed (`vite: not found`).
- Live browser/WebGL playtest, full 10 km mission verification, actual screenshots and desktop/mobile FPS / memory benchmark: not performed.

No blocked or unmeasured result is presented as a pass. See `TESTING_REPORT.md` for simulated vehicle calibration metrics and remaining release checks.

## Latest audio/performance update — 1 January 2027

- Added tests for recorded-audio asset metadata, RPM-driven playback-rate mapping, brake/slip/weather audio mix, profiler percentiles, performance report fields, adaptive quality and no-GPU-timer fallback: **8 passed, 0 failed**.
- Latest full `npm test` run: **28 passed, 2 failed-to-load**. The same `mission.test.js` and `road-path.test.js` files are blocked by missing `three`.
- JavaScript syntax: 0 errors.
- `npm run build`: blocked because `vite` is not installed.
- Audio binaries: not embedded; run `npm run audio:fetch` from a network-enabled checkout.
- Browser audio playback and real desktop/mobile performance measurements: not run.

See `AUDIO_PERFORMANCE_UPGRADE_REPORT.md` and `AUDIO_PERFORMANCE_AUTOMATED_TEST_RESULTS.md` for details.
