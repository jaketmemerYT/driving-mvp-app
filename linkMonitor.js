// linkMonitor.js
// Samples the phone's data-link state while a run is being recorded. All native modules are optional:
// if expo-network / expo-cellular are unavailable (web, Expo Go quirks, denied permissions) the monitor
// degrades to the latency probe alone and never throws into the Tracker.
import * as Network from 'expo-network';
import * as Cellular from 'expo-cellular';

const PROBE_TIMEOUT_MS = 4000;

async function safe(fn, fallback = null) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export function createLinkMonitor({ apiBase, probeIntervalMs = 4000 } = {}) {
  let timer = null;
  let stopped = true;
  let busy = false;
  let permissionAsked = false;
  const snapshot = {
    type: null,
    isConnected: null,
    isInternetReachable: null,
    generation: null,
    carrier: null,
    latencyMs: null,
    probeOk: null,
    probedAt: null,
  };

  async function probeLatency() {
    if (!apiBase) return;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const abortTimer = controller ? setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS) : null;
    const started = Date.now();
    try {
      const res = await fetch(`${apiBase}/api/health`, {
        method: 'GET',
        headers: { 'ngrok-skip-browser-warning': '1', 'Cache-Control': 'no-cache' },
        signal: controller ? controller.signal : undefined,
      });
      snapshot.probeOk = !!res.ok;
      snapshot.latencyMs = res.ok ? Date.now() - started : null;
    } catch {
      snapshot.probeOk = false;
      snapshot.latencyMs = null;
    } finally {
      if (abortTimer) clearTimeout(abortTimer);
      snapshot.probedAt = Date.now();
    }
  }

  async function refreshState() {
    const state = await safe(() => Network.getNetworkStateAsync(), null);
    if (state) {
      snapshot.type = state.type || null;
      snapshot.isConnected = state.isConnected ?? null;
      snapshot.isInternetReachable = state.isInternetReachable ?? null;
    }
    if (String(snapshot.type || '').toUpperCase() === 'CELLULAR') {
      snapshot.generation = await safe(() => Cellular.getCellularGenerationAsync(), null);
      if (!snapshot.carrier) snapshot.carrier = await safe(() => Cellular.getCarrierNameAsync(), null);
    } else {
      snapshot.generation = null;
    }
  }

  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      await refreshState();
      await probeLatency();
    } finally {
      busy = false;
    }
  }

  return {
    async start() {
      stopped = false;
      if (!permissionAsked) {
        permissionAsked = true;
        // Android gates cellular generation behind READ_PHONE_STATE; denial simply leaves generation unknown.
        await safe(() => Cellular.requestPermissionsAsync(), null);
      }
      await tick();
      timer = setInterval(tick, probeIntervalMs);
    },
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
    snapshot() {
      return { ...snapshot };
    },
  };
}
