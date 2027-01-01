# Ridgeline — Mountain Drive: Vehicle Dynamics Upgrade Report

**Report date:** 1 January 2027  
**Source package:** `mountain-drive-starter`  
**Implementation status:** Existing source modified; force-model regression tests pass; full browser/gameplay verification remains blocked by missing npm dependencies.

## Implemented in the existing project

- Replaced the prior prescribed-speed / damped-lateral-velocity arcade controller with a route-coupled four-wheel vehicle dynamics model. The model advances in substeps no larger than 1/120 second.
- Added a 2,080 kg baseline vehicle mass (with a 0–700 kg runtime payload parameter), centre-of-gravity height, pitch / roll / yaw inertias, four wheel inertias, measured wheel pivot locations, wheelbase, track and wheel-radius estimation from the supplied GLB hierarchy.
- Separated the physics root from the scaled / centered visual mount. The previous mount offset was on the same group whose position was replaced by the route update; the revised hierarchy preserves the model's centering and ground placement while the physics root follows the route.
- Added a torque-curve engine, automatic six-speed transmission, reverse ratio, final drive, drivetrain loss, low-speed coupling, engine braking, rolling resistance and aerodynamic drag.
- Added rear-biased AWD torque distribution and per-axle limited-slip torque bias, plus wheel-spin traction-control reduction.
- Added four independent tyre calculations using each wheel's normal load, longitudinal slip ratio, lateral slip angle, steer angle and a combined friction-circle limit. Front tyres use Ackermann steering geometry.
- Added wet-road grip reduction, a progressive speed-dependent hydroplaning penalty, ABS modulation and tyre-force saturation.
- Added independent corner spring / damper forces, suspension travel, wheel angular velocity, brake force, sprung-mass heave, pitch and roll. Longitudinal and lateral acceleration transfer load between axles and sides.
- Coupled the body to the spline road frame with heading error, body yaw rate and lateral velocity. Road grade contributes gravity along the road; bank contributes lateral gravity; each wheel samples the road surface along the shared route frame.
- Replaced hard lateral snapping with a compliant barrier-impact response. Wheel-spray origin, direction and elevation now follow the car basis and each tyre contact point through bends. Keyboard and touch mappings are unchanged. The HUD now uses the simulated gearbox gear rather than a speed-derived display value.
- Updated mission restart to reset wheel rotation, suspension state, gearbox and all dynamic variables. The red vehicle, camera, wet environment, audio and 10 km fuel mission remain in the source.

## Numerical calibration checks

These are outputs of the deterministic force model in Node, using the configured heavy-rain surface and a flat road. They are **simulation results**, not measurements from a running browser or a real vehicle.

| Scenario | Model result | Interpretation |
|---|---:|---|
| 0–100 km/h, full throttle | **7.342 s** | Six-speed transmission reached third gear during the run. |
| 100–0 km/h, full braking | **55.03 m / 4.450 s** | ABS activity was recorded; flat wet-road model. |
| Wet grip at 10 m/s | **0.703 μ** | Lower-speed standing-water condition. |
| Wet grip at 45 m/s | **0.409 μ** | Speed-dependent hydroplaning penalty applied. |
| Mild cornering and steering release | **Slip settled below 0.02 rad** | Model's sideslip and yaw rate returned close to zero after steering release. |
| Grade response | **Downhill speed exceeded uphill speed** | Gravity component follows road pitch sign. |

## Automated checks completed

| Check | Result | Evidence / limitation |
|---|---|---|
| JavaScript syntax | PASS | `node --check` completed for every `.js` file in `src/` and `tests/`. |
| Dependency-free project / integration / physics tests | PASS | `node --test tests/project-smoke.test.js tests/vehicle-physics.test.js`: **20 passed, 0 failed**. |
| Engine torque curve | PASS | Peak torque occurs near the configured midrange and is bounded by the spec. |
| Wet grip / hydroplaning | PASS | Grip falls with water and speed. |
| Combined tyre friction circle | PASS | Resultant longitudinal / lateral force remains within μFz. |
| Acceleration and braking | PASS | Wet 0–100 and wet 100–0 numerical regression checks passed. |
| Cornering and recovery | PASS | Steering builds yaw / lateral acceleration; released steering settles a mild slide. |
| Suspension, load transfer and payload | PASS | Four contact samples produce separate wheel travel; braking loads the front axle, acceleration loads the rear, and added payload raises static corner loads / compression. |
| Asset / relative import / HUD checks | PASS | Existing model and HDR are present; local source imports resolve. |
| Full `npm test` | BLOCKED | Full-run summary: 20 tests passed and 2 test-file load failures. The existing `mission.test.js` and `road-path.test.js` files could not load because `three` is not installed; their assertions did not execute. |
| Vite production build | BLOCKED | `npm run build` reports `vite: not found`. |
| Live browser / WebGL gameplay | NOT RUN | No browser build could be produced without the project dependencies. |
| Real route handling, collision and target-device FPS | NOT VERIFIED | Requires running the game with the installed dependencies on desktop / Android. |

## Verification blocker

The uploaded project contains dependency declarations but no `node_modules`. This environment has no installed `three` or `vite` packages and npm installation is not available here. The physics core is deliberately dependency-free and was tested directly, but the Three.js vehicle asset transform, browser integration, camera behaviour, complete 10 km mission and performance cannot be certified from static / pure-model tests alone.

## Required release verification

On a machine with npm registry access:

```bash
npm install
npm test
npm run build
npm run dev
```

Then drive the complete 10 km route in the actual browser build. Verify low-speed turn-in, high-speed understeer, wet traction loss, reverse steering, ABS stopping, uphill / downhill behaviour, each hairpin, bridge and tunnel transitions, barrier contacts, mission completion and restart. Record desktop and Android average FPS, 1% lows, CPU time and memory before tuning the final vehicle constants.

## Honest performance statement

The model runs at up to 120 Hz with four wheel force evaluations per substep. No FPS, CPU or memory benchmark is claimed: the Vite build and live WebGL run were blocked. The numerical acceleration / braking values above are simulated calibration outputs, not measured gameplay or real-world validation.

## Latest audio / performance handoff update — 1 January 2027

The same project now also contains a recorded-audio controller, CC0 asset provenance and fetch tooling, F3 runtime profiling, JSON export, GPU timer-query support where available, and adaptive graphics tiers. The eight new audio/performance unit tests pass. The latest full-suite run reports **28 passed, 2 failed-to-load** because the same `three` dependency remains unavailable. The audio binary files are not embedded because outbound networking was unavailable. Actual browser playback, target-device FPS, CPU/GPU utilisation and total memory are not measured. See `AUDIO_PERFORMANCE_UPGRADE_REPORT.md` for the exact scope and limitations.
