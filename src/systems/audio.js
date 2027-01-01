import { AUDIO_ASSETS, deriveAudioMix } from './audioAssets.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Recorded-audio controller. Every loop/one-shot uses a decoded, licensed file;
// no oscillator or generated-noise fallback is used when an asset is missing.
export function createAudioController() {
  const AudioContextClass = typeof window !== 'undefined'
    ? (window.AudioContext || window.webkitAudioContext)
    : null;
  let context = null;
  let master = null;
  let compressor = null;
  let engineSource = null;
  let engineGain = null;
  let enginePanner = null;
  let rainGain = null;
  let windGain = null;
  let tyreGain = null;
  let gravelGain = null;
  let buffers = {};
  let loops = {};
  let muted = false;
  let unsupported = !AudioContextClass;
  let loadingPromise = null;
  let started = false;
  let lastGear = null;
  let gearChangeAt = -Infinity;
  let thunderAt = 0;
  let splashAt = 0;
  const diagnostics = {
    status: unsupported ? 'unsupported' : 'not-started',
    loaded: [],
    missing: [],
    source: {},
    loadDurationMs: null,
  };

  function smoothParam(param, value, timeConstant = 0.12) {
    if (!context || !param) return;
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, timeConstant);
  }

  function createPanner({ refDistance = 4, maxDistance = 90, rolloffFactor = 1.1 } = {}) {
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloffFactor;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    return panner;
  }

  async function fetchAndDecode(key) {
    const asset = AUDIO_ASSETS[key];
    const candidates = [
      { url: asset.local, source: 'bundled-local' },
      { url: asset.remote, source: 'public-CC0-source' },
    ];
    let lastError = null;
    for (const candidate of candidates) {
      try {
        const response = await fetch(candidate.url, { mode: 'cors', cache: 'force-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength < 2048) throw new Error('Audio response is unexpectedly small');
        const decoded = await context.decodeAudioData(bytes.slice(0));
        diagnostics.source[key] = candidate.source;
        return decoded;
      } catch (error) {
        lastError = error;
      }
    }
    diagnostics.missing.push({ asset: key, error: String(lastError?.message ?? lastError ?? 'unavailable') });
    return null;
  }

  function makeLoop(key, destination, gainValue, options = {}) {
    const buffer = buffers[key];
    if (!buffer) return null;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (options.loopStart !== undefined) source.loopStart = options.loopStart;
    if (options.loopEnd !== undefined) source.loopEnd = Math.min(options.loopEnd, buffer.duration);
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    let node = source;
    if (options.filter) {
      const filter = context.createBiquadFilter();
      filter.type = options.filter.type;
      filter.frequency.value = options.filter.frequency;
      filter.Q.value = options.filter.q ?? 0.7;
      node.connect(filter);
      node = filter;
    }
    if (options.panner) {
      const panner = createPanner(options.panner);
      node.connect(panner);
      node = panner;
      loops[`${key}Panner`] = panner;
    }
    node.connect(gain);
    gain.connect(destination);
    source.start();
    loops[key] = { source, gain };
    return loops[key];
  }

  function buildGraph() {
    compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.78;
    compressor.connect(master);
    master.connect(context.destination);

    const engine = makeLoop('engine', compressor, 0, {
      loopStart: 0.22,
      loopEnd: Math.max(0.5, (buffers.engine?.duration ?? 2) - 0.25),
      filter: { type: 'lowpass', frequency: 7600 },
      panner: { refDistance: 3.5, maxDistance: 90, rolloffFactor: 1.25 },
    });
    if (engine) {
      engineSource = engine.source;
      engineGain = engine.gain;
      engineSource.playbackRate.value = 0.78;
    }

    rainGain = makeLoop('rain', compressor, 0, { filter: { type: 'lowpass', frequency: 9200 } })?.gain ?? null;
    windGain = makeLoop('wind', compressor, 0, { filter: { type: 'lowpass', frequency: 2400 } })?.gain ?? null;
    tyreGain = makeLoop('tyre', compressor, 0, { filter: { type: 'bandpass', frequency: 1050, q: 0.9 } })?.gain ?? null;
    gravelGain = makeLoop('gravel', compressor, 0, { filter: { type: 'lowpass', frequency: 5200 } })?.gain ?? null;
  }

  async function loadAssets() {
    const loadStartedAt = performance.now();
    diagnostics.status = 'loading';
    const keys = Object.keys(AUDIO_ASSETS);
    const results = await Promise.all(keys.map(async key => [key, await fetchAndDecode(key)]));
    for (const [key, buffer] of results) {
      if (buffer) {
        buffers[key] = buffer;
        diagnostics.loaded.push(key);
      }
    }
    diagnostics.loadDurationMs = performance.now() - loadStartedAt;
    if (diagnostics.loaded.length) {
      buildGraph();
      diagnostics.status = diagnostics.missing.length ? 'partial' : 'ready';
    } else {
      diagnostics.status = 'missing-assets';
    }
    return diagnostics;
  }

  function start() {
    if (unsupported) return false;
    if (!context) {
      try {
        context = new AudioContextClass({ latencyHint: 'interactive' });
      } catch (error) {
        unsupported = true;
        diagnostics.status = 'unsupported';
        console.warn('Web Audio could not be initialised.', error);
        return false;
      }
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (!loadingPromise) {
      loadingPromise = loadAssets().catch(error => {
        diagnostics.status = 'load-error';
        console.warn('Recorded audio assets could not be loaded.', error);
        return diagnostics;
      });
    }
    started = true;
    return true;
  }

  function playOneShot(key, gainValue, playbackRate = 1, { x = 0, y = 0, z = -8 } = {}) {
    const buffer = buffers[key];
    if (!buffer || !context || context.state !== 'running' || muted) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clamp(playbackRate, 0.78, 1.2);
    const gain = context.createGain();
    gain.gain.value = Math.max(0, gainValue);
    const panner = createPanner({ refDistance: 8, maxDistance: 140, rolloffFactor: 0.8 });
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
    source.connect(gain);
    gain.connect(panner);
    panner.connect(compressor);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
    };
    source.start();
  }

  function update(state = {}, camera = null, car = null, weather = {}) {
    if (!context || context.state !== 'running' || diagnostics.loaded.length === 0) return;
    const now = context.currentTime;
    const mix = deriveAudioMix(state, weather);

    if (engineSource && engineGain) {
      if (lastGear !== null && state.gear !== lastGear) gearChangeAt = now;
      lastGear = state.gear;
      const shiftCut = now - gearChangeAt < 0.13 ? 0.60 : 1;
      smoothParam(engineSource.playbackRate, mix.engineRate, 0.18);
      smoothParam(engineGain.gain, mix.engineGain * shiftCut, 0.16);
    }
    smoothParam(rainGain?.gain, mix.rainGain, 0.55);
    smoothParam(windGain?.gain, mix.windGain, 0.65);
    smoothParam(tyreGain?.gain, mix.tyreGain, 0.08);
    smoothParam(gravelGain?.gain, mix.gravelGain, 0.18);

    const carPosition = car?.group?.position;
    const enginePanner = loops.enginePanner;
    if (carPosition && enginePanner) {
      enginePanner.positionX.setTargetAtTime(carPosition.x, now, 0.08);
      enginePanner.positionY.setTargetAtTime(carPosition.y + 0.55, now, 0.08);
      enginePanner.positionZ.setTargetAtTime(carPosition.z, now, 0.08);
    }
    const listener = context.listener;
    if (camera?.position) {
      listener.positionX?.setTargetAtTime(camera.position.x, now, 0.12);
      listener.positionY?.setTargetAtTime(camera.position.y, now, 0.12);
      listener.positionZ?.setTargetAtTime(camera.position.z, now, 0.12);
      const forward = camera.getWorldDirection?.();
      if (forward) {
        listener.forwardX?.setTargetAtTime(forward.x, now, 0.12);
        listener.forwardY?.setTargetAtTime(forward.y, now, 0.12);
        listener.forwardZ?.setTargetAtTime(forward.z, now, 0.12);
      }
    }

    const rainIntensity = clamp(weather.rainIntensity ?? 0.92, 0, 1);
    const speed = Math.abs(state.speed ?? 0);
    if (rainIntensity > 0.62 && speed > 7 && mix.splashGain > 0.28 && now >= splashAt && buffers.splash) {
      playOneShot('splash', 0.16 + mix.splashGain * 0.15, 0.92 + Math.random() * 0.18, {
        x: carPosition?.x ?? 0, y: carPosition?.y ?? 0, z: (carPosition?.z ?? 0) + 3.8,
      });
      splashAt = now + 13 + Math.random() * 15;
    }
    if (rainIntensity > 0.60 && now >= thunderAt && buffers.thunder) {
      playOneShot('thunder', 0.08 + rainIntensity * 0.08, 0.90 + Math.random() * 0.18, {
        x: (carPosition?.x ?? 0) + (Math.random() - 0.5) * 120,
        y: (carPosition?.y ?? 0) + 25,
        z: (carPosition?.z ?? 0) - 95,
      });
      thunderAt = now + 28 + Math.random() * 34;
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (context && master) smoothParam(master.gain, muted ? 0 : 0.78, 0.035);
    return muted;
  }

  function toggleMuted() { return setMuted(!muted); }

  function dispose() {
    if (context) {
      for (const loop of Object.values(loops)) {
        if (loop?.source) {
          try { loop.source.stop(); } catch { /* already stopped */ }
        }
        loop?.source?.disconnect?.();
        loop?.gain?.disconnect?.();
      }
      context.close().catch(() => {});
    }
    context = null;
    started = false;
    loops = {};
    buffers = {};
  }

  return {
    start,
    update,
    setMuted,
    toggleMuted,
    isMuted: () => muted,
    isStarted: () => started,
    isSupported: () => !unsupported,
    getDiagnostics: () => ({ ...diagnostics, loaded: [...diagnostics.loaded], missing: [...diagnostics.missing] }),
    whenReady: () => loadingPromise ?? Promise.resolve(diagnostics),
    dispose,
  };
}
