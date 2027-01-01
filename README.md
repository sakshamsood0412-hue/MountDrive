# Ridgeline — Mountain Drive

Ridgeline is a browser-based Three.js mountain-driving game. This source version uses a shared 10,000 metre, spline-based alpine route for the road surface, lane markings, guardrails, barriers, bridge decks, tunnel structures, terrain, vegetation, lighting, vehicle orientation and mission progress.

## Requirements

- Node.js 20.19+ and npm
- A modern browser with WebGL 2 and Web Audio support

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). To make a production build:

```bash
npm run build
npm run preview
```

Run the automated checks with:

```bash
npm test
```

## Controls

| Action | Keyboard | Touch / on-screen |
|---|---|---|
| Accelerate | W / Arrow Up | GO |
| Brake / reverse | S / Arrow Down | BRAKE |
| Steer | A / D or Arrow Keys | Left / right arrows |
| Change camera | C | C button beside camera mode |
| Pause / resume | P / Escape | PAUSE / RESUME |
| Restart mission | R | DRIVE AGAIN after the result |
| Audio | Select ENABLE AUDIO; use SOUND ON/OFF after initialisation | ENABLE AUDIO / SOUND ON/OFF |

Audio starts after a user gesture to comply with browser autoplay restrictions. Recorded audio is loaded from `public/audio/` first, then from the documented CC0 source URLs when online. Because the build workspace could not fetch external binaries, this source ZIP contains the loader, provenance manifest and fetch script but not the sound files. Run `npm run audio:fetch` once in a network-enabled environment to download the seven recordings into `public/audio/`.

## Performance telemetry

Press **F3** while the game is running to open live telemetry. The panel displays rolling average FPS, a frame-time-derived 1% low, p95 frame time, p95 main-thread time, GPU timer-query time when supported, JavaScript heap when exposed by the browser, draw calls, triangle count and active quality tier. Select **EXPORT JSON** for a device and resource-loading report. CPU timing is the game main-thread update and render-command submission, not whole-device CPU utilisation; GPU time requires `EXT_disjoint_timer_query_webgl2`; total process/GPU memory is not available through standard browser APIs. The adaptive controller lowers render resolution, post-processing, shadow and particle budgets when sustained frame times exceed its thresholds and cautiously raises them when headroom persists. It is a controller, not a 60 FPS guarantee.

## Route and mission

The road is a 10,000 metre Catmull–Rom spline sampled by arc length. Its switchback layout includes 13 climbing traverses and repeated 180-degree turns. A precomputed route frame supplies tangent, lateral direction, elevation, bank angle and curvature. The same frame is used by the road mesh and roadside systems, while the car, camera and 10 km HUD advance by route distance rather than world-Z position. This is important because world Z reverses direction through a hairpin.

The route contains five traversable bridge spans and four tunnel sections. Bridge decks, girders, piers, expansion joints, tunnel linings, arch ribs, portal rings, drainage channels and tunnel lighting are placed from route distance. Continuous metal guardrails, supports and reflective markers follow both road edges. Terrain and vegetation are positioned using the same local road frame and a shared terrain-height profile. The petrol station is placed and oriented from the route endpoint.

The fuel mission preserves the 10 km destination and can be completed or restarted. Reverse movement consumes fuel and reduces route progress instead of falsely increasing distance travelled.

## Project structure

```text
src/
  main.js                    Scene setup, frame loop, loading and quality profile
  settings.js                Central quality and gameplay settings
  car.js                     Supplied GLB loading, calibrated wheel pivots and suspension animation
  style.css                  Responsive HUD and interaction styling
  systems/
    audio.js                 Recorded-audio Web Audio mixer and spatial playback
    audioAssets.js           CC0 asset URLs, RPM pitch and physics-driven mix
    performanceProfiler.js   FPS/frame-time/GPU/heap telemetry and adaptive quality
    camera.js                Route-oriented chase, front and wheel cameras
    controls.js              Keyboard, touch, pause and restart controls
    driving.js               Route-coupled vehicle motion, wheel contact sampling and barrier response
    vehiclePhysics.js        Four-wheel tyre forces, AWD transmission, suspension and load transfer
    mission.js               Fuel, arc-length progress, finish and restart
    rain.js                  Instanced rain streaks
    wheelSpray.js            GPU-evaluated tyre spray particles
    postprocessing.js        SSAO, fog, depth of field, bloom and output grade
    volumetricFog.js         Headlight beam scattering and depth-aware fog
    depthOfField.js          Focus-aware camera blur
    cinematicGrade.js        Display-space grade, vignette and film grain
    environment.js           HDR sun estimate and paint flake texture
  ui/
    hud.js                   Speed, gear, fuel, route, pause and result UI
  world/
    roadPath.js              Shared 10 km spline and banked route frames
    road.js                  Curved wet asphalt, markings, shoulder and local reflection
    infrastructure.js        Continuous barriers, bridges and tunnels
    terrainProfile.js        Shared terrain-height profile for cliffs and trees
    cliffs.js                Route-conforming alpine slopes and talus
    vegetation.js            Instanced route-aligned trees and grass
    sky.js                   Distant alpine skyline and cloud banks
    lights.js                Route-aligned road lighting and moving shadow focus
    petrolPump.js            Finish station and forecourt
public/
  car.glb                    Supplied vehicle asset
  lythwood_terrace_4k.exr    HDR environment panorama
  audio/                     CC0 recordings (populate with npm run audio:fetch)
tests/
  audio-performance.test.js Audio mix, telemetry, percentile and adaptive-tier tests
  mission.test.js            Mission state, fuel and restart tests
  road-path.test.js          Spline, hairpin, frame and infrastructure tests
  project-smoke.test.js      Assets, imports, HUD, route and physics integration checks
  vehicle-physics.test.js    Torque, wet grip, braking, cornering, suspension and recovery tests
```


## Vehicle dynamics

The car is no longer moved by prescribed arcade speed and lateral-velocity targets. `vehiclePhysics.js` integrates a four-wheel force model at up to 120 Hz while `driving.js` samples the shared route frame under each wheel contact point. The car asset is mounted below a separate physics root; the four wheel pivots are measured after the complete asset transform so the simulated wheelbase, track, wheel radius and suspension points match the rendered vehicle.

The baseline vehicle is parameterised as a 2,080 kg, rear-biased all-wheel-drive vehicle with a six-speed automatic transmission, a torque-curve engine, low-speed launch-coupling approximation, a 43:57 front/rear drive split, and a limited-slip torque bias across each axle. A runtime `state.payloadMassKg` value (0–700 kg) increases sprung mass, inertia, static wheel loads and suspension compression. Each tyre computes longitudinal slip and lateral slip angle, then shares a combined friction-circle limit. Engine braking, rolling resistance, aerodynamic drag, ABS intervention and traction control are included.

Each corner has its own spring, damper, normal load, wheel angular speed, tyre slip, steering angle and suspension travel. Longitudinal and lateral acceleration create pitch and roll load transfer. Road grade contributes gravity along the route; banking contributes lateral gravity; the heavy-rain surface model reduces wet grip progressively and applies a speed-dependent hydroplaning penalty. The resulting body yaw and sideslip are integrated relative to the spline tangent rather than being set by animation. Wheel-spray particles use the vehicle right/up/backward basis and tyre contact height, so spray follows banked and elevated corners.

The keyboard and touch controls are unchanged: W / Up accelerates, S / Down brakes and becomes reverse at low speed, and A / D steer. Steering is rate-limited and the front wheels use Ackermann angles. The HUD now reads the simulated transmission gear. The existing red vehicle asset, wet mountain environment, camera modes, route and 10 km fuel mission remain in the project. Audio is now recording-based and uses the local-first CC0 asset loader described above.

The values are a first physics calibration, not a claim of vehicle-specific homologation. Use the numerical tests as regression checks, then tune the model in a running browser against the intended car asset and target devices.

## Performance design

The scene uses instanced roadside posts, reflectors, streetlights, vegetation and rain; the road is a continuous sampled mesh; tunnel and bridge geometry is generated only for defined route intervals; and only nearby tunnel/street lights are active. Compact devices retain reduced pixel-ratio and particle budgets, while the local wet-road reflection patch follows the car rather than treating the entire curved road as one planar reflector.

## Important verification limits

See `AUDIO_PERFORMANCE_UPGRADE_REPORT.md` and `AUDIO_PERFORMANCE_AUTOMATED_TEST_RESULTS.md` for the current, explicit validation status. No real device FPS score is claimed by this source handoff.
