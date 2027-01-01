const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = clamp(Math.ceil(clamp(p, 0, 1) * sorted.length) - 1, 0, sorted.length - 1);
  return sorted[index];
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function createPerformanceProfiler({ capacity = 900 } = {}) {
  const frameTimes = [];
  const cpuTimes = [];
  const gpuTimes = [];
  const capacityLimit = Math.max(60, capacity);
  const startTime = typeof performance !== 'undefined' ? performance.now() : 0;
  let longTaskCount = 0;
  let lastLongTaskDurationMs = 0;
  let longTaskObserver = null;
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      longTaskObserver = new PerformanceObserver(entries => {
        for (const entry of entries.getEntries()) {
          longTaskCount++;
          lastLongTaskDurationMs = entry.duration;
        }
      });
      longTaskObserver.observe({ type: 'longtask', buffered: true });
    } catch { longTaskObserver = null; }
  }

  function push(list, value) {
    if (!Number.isFinite(value) || value <= 0) return;
    list.push(value);
    if (list.length > capacityLimit) list.shift();
  }

  function recordFrame({ frameMs, cpuMs, gpuMs = null, rendererInfo = null } = {}) {
    push(frameTimes, frameMs);
    push(cpuTimes, cpuMs);
    if (gpuMs !== null) push(gpuTimes, gpuMs);
    if (rendererInfo) {
      latestRenderer = {
        calls: rendererInfo.render?.calls ?? null,
        triangles: rendererInfo.render?.triangles ?? null,
        points: rendererInfo.render?.points ?? null,
        geometries: rendererInfo.memory?.geometries ?? null,
        textures: rendererInfo.memory?.textures ?? null,
      };
    }
  }

  let latestRenderer = { calls: null, triangles: null, points: null, geometries: null, textures: null };

  function getSnapshot() {
    const avgFrameMs = mean(frameTimes);
    const p50FrameMs = percentile(frameTimes, 0.50);
    const p95FrameMs = percentile(frameTimes, 0.95);
    const p99FrameMs = percentile(frameTimes, 0.99);
    const usedHeap = typeof performance !== 'undefined' ? performance.memory?.usedJSHeapSize : undefined;
    return {
      sampleCount: frameTimes.length,
      averageFps: avgFrameMs ? 1000 / avgFrameMs : null,
      onePercentLowFps: p99FrameMs ? 1000 / p99FrameMs : null,
      averageFrameMs: avgFrameMs,
      p50FrameMs,
      p95FrameMs,
      p99FrameMs,
      averageCpuMs: mean(cpuTimes),
      p95CpuMs: percentile(cpuTimes, 0.95),
      averageGpuMs: mean(gpuTimes),
      gpuSamples: gpuTimes.length,
      jsHeapUsedMb: Number.isFinite(usedHeap) ? usedHeap / (1024 * 1024) : null,
      longTaskCount,
      lastLongTaskDurationMs,
      renderer: { ...latestRenderer },
      elapsedSeconds: Math.max(0, ((typeof performance !== 'undefined' ? performance.now() : startTime) - startTime) / 1000),
      gpuTimerSupported: gpuTimes.length > 0,
    };
  }

  function getDeviceInfo(renderer = null) {
    let gpuRenderer = null;
    let gpuVendor = null;
    try {
      const gl = renderer?.getContext?.();
      const extension = gl?.getExtension('WEBGL_debug_renderer_info');
      if (extension) {
        gpuRenderer = gl.getParameter(extension.UNMASKED_RENDERER_WEBGL);
        gpuVendor = gl.getParameter(extension.UNMASKED_VENDOR_WEBGL);
      }
    } catch { /* browser privacy settings may hide the GPU identifier */ }
    return {
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unavailable',
      platform: typeof navigator !== 'undefined' ? navigator.platform : 'unavailable',
      hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? null : null,
      deviceMemoryGb: typeof navigator !== 'undefined' ? navigator.deviceMemory ?? null : null,
      viewport: typeof window !== 'undefined' ? { width: window.innerWidth, height: window.innerHeight } : null,
      screen: typeof screen !== 'undefined' ? { width: screen.width, height: screen.height } : null,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : null,
      gpuRenderer,
      gpuVendor,
      userAgentData: typeof navigator !== 'undefined' && navigator.userAgentData
        ? { mobile: navigator.userAgentData.mobile, platform: navigator.userAgentData.platform }
        : null,
    };
  }

  function exportReport(renderer = null, quality = null) {
    return {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      device: getDeviceInfo(renderer),
      quality,
      measurements: getSnapshot(),
      measurementNotes: {
        onePercentLow: '1000 divided by the 99th-percentile requestAnimationFrame frame interval.',
        cpu: 'Main-thread JavaScript update and render-command submission time, not whole-device CPU utilisation.',
        gpu: 'GPU elapsed time only when EXT_disjoint_timer_query_webgl2 is supported and returns valid samples.',
        memory: 'JavaScript heap only when the browser exposes performance.memory; not total process or GPU memory.',
      },
    };
  }

  function dispose() { longTaskObserver?.disconnect(); }

  return { recordFrame, getSnapshot, getDeviceInfo, exportReport, dispose };
}

export function createGpuTimer(gl) {
  let extension = null;
  try { extension = gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null; } catch { extension = null; }
  if (!gl || !extension || typeof gl.createQuery !== 'function') {
    return { supported: false, begin: () => null, end: () => {}, poll: () => [] , dispose: () => {} };
  }
  const pending = [];
  let active = null;
  function begin() {
    if (active || pending.length > 4) return null;
    try {
      active = gl.createQuery();
      gl.beginQuery(extension.TIME_ELAPSED_EXT, active);
      return active;
    } catch {
      active = null;
      return null;
    }
  }
  function end(query) {
    if (!query || query !== active) return;
    try {
      gl.endQuery(extension.TIME_ELAPSED_EXT);
      pending.push(query);
    } catch {
      try { gl.deleteQuery(query); } catch { /* no-op */ }
    }
    active = null;
  }
  function poll() {
    const completed = [];
    for (let i = pending.length - 1; i >= 0; i--) {
      const query = pending[i];
      try {
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
        const disjoint = gl.getParameter(extension.GPU_DISJOINT_EXT);
        if (!disjoint) completed.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(query);
        pending.splice(i, 1);
      } catch {
        try { gl.deleteQuery(query); } catch { /* no-op */ }
        pending.splice(i, 1);
      }
    }
    return completed;
  }
  function dispose() {
    if (active) { try { gl.deleteQuery(active); } catch { /* no-op */ } }
    for (const query of pending) { try { gl.deleteQuery(query); } catch { /* no-op */ } }
    pending.length = 0;
    active = null;
  }
  return { supported: true, begin, end, poll, dispose };
}

export function createAdaptiveQualityController({ initialTier = 3, downAfterMs = 2400, upAfterMs = 10000 } = {}) {
  let tier = clamp(Math.round(initialTier), 0, 3);
  let slowMs = 0;
  let fastMs = 0;
  return {
    getTier: () => tier,
    update(frameP95Ms, deltaMs) {
      if (!Number.isFinite(frameP95Ms) || !Number.isFinite(deltaMs)) return tier;
      if (frameP95Ms > 19.5) {
        slowMs += deltaMs;
        fastMs = 0;
      } else if (frameP95Ms < 15.2) {
        fastMs += deltaMs;
        slowMs = 0;
      } else {
        slowMs = Math.max(0, slowMs - deltaMs * 0.5);
        fastMs = Math.max(0, fastMs - deltaMs * 0.5);
      }
      if (slowMs >= downAfterMs && tier > 0) {
        tier--;
        slowMs = 0;
        fastMs = 0;
      } else if (fastMs >= upAfterMs && tier < 3) {
        tier++;
        slowMs = 0;
        fastMs = 0;
      }
      return tier;
    },
  };
}
