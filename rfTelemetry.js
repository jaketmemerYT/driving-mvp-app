// rfTelemetry.js
// Pure (React-free) RF measurement helpers shared by the Tracker, RunDetail and tests.
//
// Three independent channels are captured per GPS fix:
//   1. Positioning  - GPS accuracy (what the phone reports; Expo does not expose satellite counts / C/N0).
//   2. Data link    - network type, cellular generation and a measured API round-trip latency probe.
//                     Raw cellular RSRP/RSRQ is not available to Expo JS, so latency is the portable link-quality proxy.
//   3. Beacons      - distance/bearing to the nearest trail beacon (every waypoint is a virtual beacon; waypoints
//                     flagged `beacon.kind = planned-physical|physical` are candidate/real device sites) with a
//                     RSSI that is MODELED by log-distance path loss until a real receiver supplies measurements.
//
// The sample shape is the contract consumed by driving-signal (route points -> `rf` block).

const RF_SUMMARY_SCHEMA = 'trailsignal.rf-summary.v1';

const DEFAULT_BEACON = Object.freeze({
  txPowerDbm: 0,
  frequencyMhz: 433.92, // matches the driving-signal scenario center frequency
  pathLossExponent: 2.2, // matches the driving-signal scenario path-loss exponent
});
const RECEIVER_SENSITIVITY_DBM = -100;
const MIN_USABLE_LINK_SCORE = 0.35;

const GENERATION_LABELS = { 1: '2g', 2: '3g', 3: '4g', 4: '5g' };

function finite(n) {
  if (n === null || n === undefined || n === '') return null;
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

function round(n, digits = 1) {
  const v = finite(n);
  if (v === null) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function toRad(d) {
  return (d * Math.PI) / 180;
}

function haversineMeters(a, b) {
  const R = 6371000;
  const dLat = toRad((b.latitude || 0) - (a.latitude || 0));
  const dLon = toRad((b.longitude || 0) - (a.longitude || 0));
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + s2 * s2 * Math.cos(toRad(a.latitude || 0)) * Math.cos(toRad(b.latitude || 0));
  return 2 * R * Math.asin(Math.sqrt(h));
}

function bearingDegrees(a, b) {
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

function stripEmpty(obj) {
  const out = {};
  Object.keys(obj).forEach((k) => {
    const v = obj[k];
    if (v !== null && v !== undefined) out[k] = v;
  });
  return out;
}

function percentile(values, p) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const rank = (sorted.length - 1) * p;
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

function mean(values) {
  const v = values.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

// Free-space loss at 1 m for the carrier frequency; d in meters, f in MHz => FSPL = 20log10(d)+20log10(f)-27.55.
function referenceLossAt1mDb(frequencyMhz) {
  return 20 * Math.log10(frequencyMhz) - 27.55;
}

function modeledBeaconRssiDbm(distanceM, beacon = {}) {
  const tx = finite(beacon.txPowerDbm) ?? DEFAULT_BEACON.txPowerDbm;
  const freq = finite(beacon.frequencyMhz) ?? DEFAULT_BEACON.frequencyMhz;
  const n = finite(beacon.pathLossExponent) ?? DEFAULT_BEACON.pathLossExponent;
  const d = Math.max(finite(distanceM) ?? 1, 1);
  return tx - referenceLossAt1mDb(freq) - 10 * n * Math.log10(d);
}

// -100 dBm (sensitivity floor) -> 0, -60 dBm or stronger -> 1.
function beaconScoreFromRssi(rssiDbm) {
  const v = finite(rssiDbm);
  if (v === null) return null;
  return clamp01((v - RECEIVER_SENSITIVITY_DBM) / 40);
}

function gpsScoreFromAccuracy(accuracyM) {
  const a = finite(accuracyM);
  if (a === null) return 0;
  return clamp01(1 - a / 45);
}

function normalizeGeneration(generation) {
  if (typeof generation === 'string') return generation.toLowerCase();
  return GENERATION_LABELS[generation] || null;
}

// 0..1 link quality from network state + latency probe. Returns null when nothing is known yet.
function linkScoreFromNetwork(link) {
  if (!link) return null;
  const hasState = link.isConnected !== undefined && link.isConnected !== null;
  const latency = finite(link.latencyMs);
  const probeFailed = link.probeOk === false;
  if (!hasState && latency === null && !probeFailed) return null;
  if (link.isConnected === false || link.isInternetReachable === false || probeFailed) return 0;

  const gen = normalizeGeneration(link.generation);
  const type = String(link.type || '').toUpperCase();
  let base;
  if (type === 'WIFI' || type === 'ETHERNET') base = 0.9;
  else if (gen === '5g') base = 1;
  else if (gen === '4g') base = 0.9;
  else if (gen === '3g') base = 0.55;
  else if (gen === '2g') base = 0.25;
  else base = 0.6;

  if (latency === null) return clamp01(base);
  const latencyFactor = clamp01(1 - (latency - 80) / 720); // <=80 ms is full marks, >=800 ms is ~0
  return clamp01(base * 0.5 + latencyFactor * 0.5);
}

function compositeScore(gpsScore, linkScore) {
  if (linkScore === null || linkScore === undefined) return gpsScore;
  return clamp01(0.55 * gpsScore + 0.45 * linkScore);
}

function nearestBeacon(point, beacons) {
  if (!Array.isArray(beacons) || !beacons.length) return null;
  let best = null;
  beacons.forEach((b) => {
    if (b?.latitude == null || b?.longitude == null) return;
    const d = haversineMeters(point, b);
    if (!best || d < best.distanceM) best = { beacon: b, distanceM: d };
  });
  if (!best) return null;
  return { ...best, bearingDeg: bearingDegrees(point, best.beacon) };
}

function beaconModelFor(beacon) {
  const plan = beacon?.beacon || {};
  return {
    txPowerDbm: finite(plan.txPowerDbm) ?? DEFAULT_BEACON.txPowerDbm,
    frequencyMhz: finite(plan.frequencyMhz) ?? DEFAULT_BEACON.frequencyMhz,
    pathLossExponent: DEFAULT_BEACON.pathLossExponent,
  };
}

// Builds the compact per-fix RF block stored with each route point (and echoed in signal observations).
// `ctx`: { link: monitor snapshot, beacons: waypoint-shaped beacons, measuredRssiDbm?: { [beaconId]: dBm } }
function buildRfSample(pt, ctx = {}) {
  const gpsScore = gpsScoreFromAccuracy(pt?.accuracy);
  const link = ctx.link || null;
  const linkScore = linkScoreFromNetwork(link);

  const sample = {
    gpsAccuracyM: round(pt?.accuracy, 1),
    altitudeAccuracyM: round(pt?.altitudeAccuracy, 1),
    headingDeg: round(pt?.heading, 0),
    mockedLocation: pt?.mocked === true ? true : null,
    networkType: link?.type ? String(link.type).toLowerCase() : null,
    cellularGeneration: normalizeGeneration(link?.generation),
    isConnected: link?.isConnected ?? null,
    linkLatencyMs: round(link?.latencyMs, 0),
    gpsScore: round(gpsScore, 3),
    linkScore: round(linkScore, 3),
    compositeScore: round(compositeScore(gpsScore, linkScore), 3),
  };

  const nearest = nearestBeacon(pt, ctx.beacons);
  if (nearest) {
    const model = beaconModelFor(nearest.beacon);
    const measured = finite(ctx.measuredRssiDbm?.[nearest.beacon.id]);
    const rssi = measured ?? modeledBeaconRssiDbm(nearest.distanceM, model);
    sample.beaconId = nearest.beacon.id || null;
    sample.beaconKind = nearest.beacon.beacon?.kind || 'virtual';
    sample.beaconDistanceM = round(nearest.distanceM, 1);
    sample.beaconBearingDeg = round(nearest.bearingDeg, 0);
    sample.beaconRssiDbm = round(rssi, 1);
    sample.beaconRssiSource = measured === null ? 'modeled' : 'measured';
    sample.beaconMarginDb = round(rssi - RECEIVER_SENSITIVITY_DBM, 1);
  }
  return stripEmpty(sample);
}

// Run-level rollup uploaded next to the waypoint summary and consumed by RunDetail / driving-signal parity checks.
function summarizeRfSamples(samples, options = {}) {
  const list = (Array.isArray(samples) ? samples : []).filter(Boolean);
  const minLinkScore = options.minLinkScore ?? MIN_USABLE_LINK_SCORE;
  const out = {
    schema: RF_SUMMARY_SCHEMA,
    sampleCount: list.length,
    receiverSensitivityDbm: RECEIVER_SENSITIVITY_DBM,
    carrier: options.carrier || null,
    gps: null,
    link: null,
    beacon: null,
    health: null,
  };
  if (!list.length) return out;

  const acc = list.map((s) => s.gpsAccuracyM).filter((v) => Number.isFinite(v));
  out.gps = {
    meanAccuracyM: round(mean(acc), 1),
    p95AccuracyM: round(percentile(acc, 0.95), 1),
    worstAccuracyM: round(acc.length ? Math.max(...acc) : null, 1),
    mockedSamples: list.filter((s) => s.mockedLocation).length,
  };

  const linkSamples = list.filter((s) => s.linkScore !== undefined);
  if (linkSamples.length) {
    const lat = linkSamples.map((s) => s.linkLatencyMs).filter((v) => Number.isFinite(v));
    const connected = linkSamples.filter((s) => s.isConnected !== false && s.linkScore > 0).length;
    const mix = {};
    linkSamples.forEach((s) => {
      const key = s.cellularGeneration || s.networkType || 'unknown';
      mix[key] = (mix[key] || 0) + 1;
    });
    let handoffs = 0;
    for (let i = 1; i < linkSamples.length; i++) {
      const a = linkSamples[i - 1];
      const b = linkSamples[i];
      if ((a.cellularGeneration || a.networkType) !== (b.cellularGeneration || b.networkType)) handoffs += 1;
    }
    const deadZones = [];
    let run = null;
    list.forEach((s, idx) => {
      const weak = s.linkScore !== undefined && s.linkScore < minLinkScore;
      if (weak && !run) run = { startIndex: idx, endIndex: idx };
      else if (weak && run) run.endIndex = idx;
      if ((!weak || idx === list.length - 1) && run) {
        if (run.endIndex - run.startIndex + 1 >= 3) {
          deadZones.push({
            startIndex: run.startIndex,
            endIndex: run.endIndex,
            samples: run.endIndex - run.startIndex + 1,
            latitude: list[run.startIndex].latitude ?? null,
            longitude: list[run.startIndex].longitude ?? null,
          });
        }
        run = null;
      }
    });
    out.link = {
      sampleCount: linkSamples.length,
      availability: round(connected / linkSamples.length, 3),
      meanLinkScore: round(mean(linkSamples.map((s) => s.linkScore)), 3),
      latencyMeanMs: round(mean(lat), 0),
      latencyP95Ms: round(percentile(lat, 0.95), 0),
      latencyMaxMs: round(lat.length ? Math.max(...lat) : null, 0),
      technologyMix: mix,
      handoffs,
      deadZones,
    };
  }

  const beaconSamples = list.filter((s) => s.beaconId);
  if (beaconSamples.length) {
    const perBeacon = {};
    beaconSamples.forEach((s) => {
      const cur = perBeacon[s.beaconId] || {
        id: s.beaconId,
        kind: s.beaconKind || 'virtual',
        closestApproachM: Infinity,
        peakRssiDbm: -Infinity,
        samples: 0,
      };
      cur.samples += 1;
      if (s.beaconDistanceM < cur.closestApproachM) cur.closestApproachM = s.beaconDistanceM;
      if (s.beaconRssiDbm > cur.peakRssiDbm) cur.peakRssiDbm = s.beaconRssiDbm;
      perBeacon[s.beaconId] = cur;
    });
    const beacons = Object.keys(perBeacon).map((id) => {
      const b = perBeacon[id];
      const marginDb = b.peakRssiDbm - RECEIVER_SENSITIVITY_DBM;
      return {
        ...b,
        peakRssiDbm: round(b.peakRssiDbm, 1),
        closestApproachM: round(b.closestApproachM, 1),
        peakMarginDb: round(marginDb, 1),
        // A site is considered "placeable" when the run passed close enough to see a >=10 dB link margin.
        placementOk: marginDb >= 10,
      };
    });
    const rssi = beaconSamples.map((s) => s.beaconRssiDbm);
    const sources = new Set(beaconSamples.map((s) => s.beaconRssiSource));
    const weakest = beacons.reduce((w, b) => (!w || b.peakRssiDbm < w.peakRssiDbm ? b : w), null);
    out.beacon = {
      beaconCount: beacons.length,
      meanRssiDbm: round(mean(rssi), 1),
      minRssiDbm: round(Math.min(...rssi), 1),
      maxRssiDbm: round(Math.max(...rssi), 1),
      minMarginDb: round(Math.min(...rssi) - RECEIVER_SENSITIVITY_DBM, 1),
      source: sources.size > 1 ? 'mixed' : [...sources][0] || 'modeled',
      weakestBeaconId: weakest ? weakest.id : null,
      unplaceableBeaconIds: beacons.filter((b) => !b.placementOk).map((b) => b.id),
      perBeacon: beacons,
    };
  }

  out.health = rfHealth(out);
  return out;
}

// 0..100 gamified "RF Health" derived from the rollup: link availability, latency and GPS quality.
function rfHealth(summary) {
  if (!summary || !summary.sampleCount) return null;
  const parts = [];
  if (summary.link) {
    parts.push({ w: 0.4, v: summary.link.availability ?? 0 });
    if (summary.link.latencyP95Ms != null) {
      parts.push({ w: 0.25, v: clamp01(1 - (summary.link.latencyP95Ms - 80) / 720) });
    }
  }
  if (summary.gps?.p95AccuracyM != null) parts.push({ w: 0.35, v: clamp01(1 - summary.gps.p95AccuracyM / 45) });
  if (!parts.length) return null;
  const totalW = parts.reduce((s, p) => s + p.w, 0);
  const score = Math.round((parts.reduce((s, p) => s + p.w * p.v, 0) / totalW) * 100);
  const label = score >= 85 ? 'Rock solid' : score >= 70 ? 'Strong' : score >= 50 ? 'Patchy' : 'Dead zones';
  return { score, label };
}

module.exports = {
  RF_SUMMARY_SCHEMA,
  DEFAULT_BEACON,
  RECEIVER_SENSITIVITY_DBM,
  MIN_USABLE_LINK_SCORE,
  modeledBeaconRssiDbm,
  referenceLossAt1mDb,
  beaconScoreFromRssi,
  gpsScoreFromAccuracy,
  linkScoreFromNetwork,
  compositeScore,
  nearestBeacon,
  buildRfSample,
  summarizeRfSamples,
  rfHealth,
  normalizeGeneration,
  percentile,
};
