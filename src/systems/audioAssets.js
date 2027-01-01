// Audio references are CC0/public-domain assets with their provenance recorded
// in AUDIO_ASSET_LICENSES.md. Local copies are preferred; runtime URLs are a
// fallback for development environments that have no pre-fetched public/audio.
export const AUDIO_ASSETS = Object.freeze({
  engine: {
    file: 'car_engine.mp3',
    local: '/audio/car_engine.mp3',
    remote: 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/car_engine.mp3',
    format: 'audio/mpeg',
  },
  gravel: {
    file: 'dirt_driving.ogg',
    local: '/audio/dirt_driving.ogg',
    remote: 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/dirt_driving.ogg',
    format: 'audio/ogg',
  },
  tyre: {
    file: 'tire_screech.wav',
    local: '/audio/tire_screech.wav',
    remote: 'https://raw.githubusercontent.com/egore/openstreetmap-racer/main/sounds/tire_screech.wav',
    format: 'audio/wav',
  },
  rain: {
    file: 'rain-loop.ogg',
    local: '/audio/rain-loop.ogg',
    remote: 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/rain-loop.ogg',
    format: 'audio/ogg',
  },
  thunder: {
    file: 'thunder-distant.ogg',
    local: '/audio/thunder-distant.ogg',
    remote: 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/thunder-distant.ogg',
    format: 'audio/ogg',
  },
  splash: {
    file: 'fishing-splash.ogg',
    local: '/audio/fishing-splash.ogg',
    remote: 'https://raw.githubusercontent.com/Julian-adv/OpenMMO/master/client/public/sounds/fishing-splash.ogg',
    format: 'audio/ogg',
  },
  wind: {
    file: 'wind.ogg',
    local: '/audio/wind.ogg',
    remote: 'https://raw.githubusercontent.com/Muges/ambientsounds/master/wind.ogg',
    format: 'audio/ogg',
  },
});

export function rpmToPlaybackRate(rpm, idleRpm = 820, redlineRpm = 5650) {
  const normalized = Math.max(0, Math.min(1, (rpm - idleRpm) / Math.max(1, redlineRpm - idleRpm)));
  return 0.78 + normalized * 1.02;
}

export function deriveAudioMix(state = {}, weather = {}) {
  const speed = Math.min(70, Math.abs(state.speed ?? 0));
  const throttle = Math.max(0, Math.min(1, state.throttle ?? 0));
  const brake = Math.max(0, Math.min(1, state.brake ?? 0));
  const rain = Math.max(0, Math.min(1, weather.rainIntensity ?? 0.92));
  const wetness = Math.max(0, Math.min(1, weather.surfaceWetness ?? 0.94));
  const slipRatios = state.wheelSlipRatios ?? [];
  const slipAngles = state.wheelSlipAngles ?? [];
  let slip = 0;
  for (let i = 0; i < Math.max(slipRatios.length, slipAngles.length); i++) {
    const ratio = Math.abs(slipRatios[i] ?? 0);
    const angle = Math.abs(slipAngles[i] ?? 0);
    slip = Math.max(slip, Math.max(
      (angle - 0.055) / 0.22,
      (ratio - 0.10) / 0.62,
    ));
  }
  slip = Math.max(0, Math.min(1, slip));
  const offRoad = Math.max(0, Math.min(1, (Math.abs(state.lateralOffset ?? 0) - 4.25) / 1.0));
  return {
    engineRate: rpmToPlaybackRate(state.engineRpm ?? 820),
    engineGain: 0.22 + throttle * 0.52 + Math.min(0.18, speed / 70 * 0.18),
    rainGain: rain * wetness * 0.30,
    windGain: Math.min(0.20, speed / 70 * 0.16 + rain * 0.035),
    tyreGain: Math.min(0.72, slip * Math.min(1, 0.28 + speed / 35) * 0.55
      + brake * Math.min(1, speed / 12) * 0.12),
    gravelGain: offRoad * Math.min(1, speed / 18) * 0.32,
    splashGain: Math.max(0, Math.min(1, rain * wetness * speed / 18)),
    slip,
  };
}
