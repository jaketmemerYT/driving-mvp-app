const assert = require('assert');
const {
  modeledBeaconRssiDbm,
  referenceLossAt1mDb,
  beaconScoreFromRssi,
  linkScoreFromNetwork,
  compositeScore,
  nearestBeacon,
  buildRfSample,
  summarizeRfSamples,
  RF_SUMMARY_SCHEMA,
} = require('./rfTelemetry');

// Free-space loss at 1 m for 433.92 MHz is ~25.2 dB.
assert.ok(Math.abs(referenceLossAt1mDb(433.92) - 25.2) < 0.1, 'reference loss at 1 m');

// Path loss: 10x distance costs 10*n dB with n=2.2 => 22 dB.
const r10 = modeledBeaconRssiDbm(10);
const r100 = modeledBeaconRssiDbm(100);
assert.ok(Math.abs(r10 - r100 - 22) < 0.01, 'log-distance slope');
assert.ok(modeledBeaconRssiDbm(0) === modeledBeaconRssiDbm(1), 'distance floors at 1 m');
assert.ok(modeledBeaconRssiDbm(50, { txPowerDbm: 10 }) > modeledBeaconRssiDbm(50, { txPowerDbm: 0 }), 'tx power raises rssi');

assert.strictEqual(beaconScoreFromRssi(-100), 0);
assert.strictEqual(beaconScoreFromRssi(-60), 1);
assert.strictEqual(beaconScoreFromRssi(-130), 0);
assert.strictEqual(beaconScoreFromRssi(null), null);

// Link scoring
assert.strictEqual(linkScoreFromNetwork(null), null, 'no data yet => unknown');
assert.strictEqual(linkScoreFromNetwork({ isConnected: false }), 0);
assert.strictEqual(linkScoreFromNetwork({ isConnected: true, probeOk: false }), 0);
const fast5g = linkScoreFromNetwork({ isConnected: true, type: 'CELLULAR', generation: 4, latencyMs: 40 });
const slow3g = linkScoreFromNetwork({ isConnected: true, type: 'CELLULAR', generation: 2, latencyMs: 600 });
assert.ok(fast5g > 0.95 && slow3g < 0.5 && slow3g > 0.2, `5g/3g ordering (${fast5g}, ${slow3g})`);

assert.strictEqual(compositeScore(0.8, null), 0.8, 'composite falls back to gps score');
assert.ok(Math.abs(compositeScore(1, 0) - 0.55) < 1e-9, 'composite weights gps 55%');

// Nearest beacon + sample build
const beacons = [
  { id: 'wp_0', latitude: 45.0, longitude: -122.0 },
  { id: 'wp_1', latitude: 45.001, longitude: -122.0, beacon: { kind: 'planned-physical', txPowerDbm: 10 } },
];
const near = nearestBeacon({ latitude: 45.0009, longitude: -122.0 }, beacons);
assert.strictEqual(near.beacon.id, 'wp_1');
assert.ok(near.distanceM > 5 && near.distanceM < 15);

const sample = buildRfSample(
  { latitude: 45.0009, longitude: -122.0, accuracy: 9, heading: 12.4 },
  { link: { isConnected: true, type: 'CELLULAR', generation: 3, latencyMs: 70 }, beacons }
);
assert.strictEqual(sample.beaconId, 'wp_1');
assert.strictEqual(sample.beaconKind, 'planned-physical');
assert.strictEqual(sample.beaconRssiSource, 'modeled');
assert.strictEqual(sample.cellularGeneration, '4g');
assert.ok(!('altitudeAccuracyM' in sample), 'null fields are stripped');

const measured = buildRfSample(
  { latitude: 45.0009, longitude: -122.0, accuracy: 9 },
  { beacons, measuredRssiDbm: { wp_1: -71.5 } }
);
assert.strictEqual(measured.beaconRssiSource, 'measured');
assert.strictEqual(measured.beaconRssiDbm, -71.5);

// Rollup with a dead zone and two beacons
const obs = [];
for (let i = 0; i < 12; i++) {
  const dead = i >= 4 && i <= 7;
  obs.push({
    index: i,
    latitude: 45 + i * 0.0001,
    longitude: -122,
    gpsAccuracyM: 6 + i,
    isConnected: !dead,
    linkScore: dead ? 0 : 0.9,
    linkLatencyMs: dead ? undefined : 60 + i * 5,
    cellularGeneration: dead ? undefined : '4g',
    networkType: 'cellular',
    beaconId: i < 6 ? 'wp_0' : 'wp_1',
    beaconDistanceM: 100 - i * 8,
    beaconRssiDbm: -80 + i,
    beaconRssiSource: 'modeled',
  });
}
const summary = summarizeRfSamples(obs, { carrier: 'TestCell' });
assert.strictEqual(summary.schema, RF_SUMMARY_SCHEMA);
assert.strictEqual(summary.sampleCount, 12);
assert.strictEqual(summary.link.deadZones.length, 1);
assert.strictEqual(summary.link.deadZones[0].samples, 4);
assert.ok(summary.link.availability > 0.6 && summary.link.availability < 0.7, 'availability reflects dead zone');
assert.strictEqual(summary.beacon.beaconCount, 2);
assert.strictEqual(summary.beacon.source, 'modeled');
assert.strictEqual(summary.beacon.minRssiDbm, -80);
assert.ok(summary.beacon.perBeacon.every((b) => typeof b.placementOk === 'boolean'));
assert.ok(summary.health.score >= 0 && summary.health.score <= 100);
assert.strictEqual(summarizeRfSamples([]).sampleCount, 0);

console.log('rfTelemetry tests passed');
