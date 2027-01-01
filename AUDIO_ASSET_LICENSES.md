# Mountain Drive — recorded audio asset provenance

The project no longer contains generated oscillator/noise audio. Audio is loaded from local files in `public/audio/` when present; if they are absent, the runtime tries the documented public source URLs. Run `npm run audio:fetch` in an environment with network access to pre-fetch local copies.

| In-game file | Source / recording | Licence | Runtime use |
|---|---|---|---|
| `car_engine.mp3` | `car_engine.mp3`, Freesound ID 512558 by modman34; original 20.09 s, 44.1 kHz stereo MP3 | CC0 1.0 | Engine loop, pitch follows simulation RPM and shift events |
| `dirt_driving.ogg` | `dirt_driving.ogg`, Freesound ID 268175 by gis_sweden; gravel recording transcoded to OGG | CC0 1.0 | Shoulder/gravel tyre layer when wheel path leaves the paved surface |
| `tire_screech.wav` | `tire_screech.wav`, Freesound ID 71737 by audible-edge; real tyre squeal excerpt, 44.1 kHz mono | CC0 1.0 | Loop gain follows four-wheel slip values |
| `rain-loop.ogg` | `rain-loop.ogg`, AMB Rain Loop 2 by Kresiek The Furry; outdoor GoPro rain recording, 37 s seamless loop | CC0 | Rain ambience loop |
| `thunder-distant.ogg` | `sfx100v2_thunder_01` by rubberduck, from 100 CC0 SFX #2 | CC0 | Distant storm one-shots under heavy rain |
| `fishing-splash.ogg` | `splash_03` by rubberduck, from 40 CC0 water splash & slime SFX | CC0 | Water-splash one-shots, rate/gain adjusted by wet-speed conditions |
| `wind.ogg` | Wind recording by felix.blume, AmbientSounds repository | CC0 | Speed-dependent mountain wind bed |

## Sources

- Engine, gravel and tyre squeal provenance: <https://github.com/egore/openstreetmap-racer/blob/main/sounds/SOURCES.md>
- Rain, thunder and splash provenance: <https://github.com/Julian-adv/OpenMMO/blob/master/doc/assets/sfx.md>
- Wind provenance: <https://github.com/Muges/ambientsounds>

Only the CC0 source files listed above are selected. `impact.wav` from the OpenStreetMap Racer source project is explicitly CC BY-NC 4.0 and is deliberately excluded.

## Important packaging status

The current build workspace has no network access, so the audio binaries could not be downloaded into this ZIP. The runtime local-first loader and the fetch script are included, but **the actual audio files are not embedded in this archive**. The game will load the public raw URLs at runtime when online, or use `public/audio/` copies after `npm run audio:fetch`. If neither route succeeds, audio stays silent and reports missing files; it does not fall back to procedural fake audio.

The source repositories and file names may change. Re-check the licences and URLs before distributing a commercial product. CC0 is selected to avoid share-alike/non-commercial restrictions, but keep this provenance file with the project.
