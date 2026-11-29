const FT_TO_M = 0.3048;

function toRad(d) {
  return (d * Math.PI) / 180;
}

export function haversineMeters(a, b) {
  const R = 6371000;
  const dLat = toRad((b?.latitude || 0) - (a?.latitude || 0));
  const dLon = toRad((b?.longitude || 0) - (a?.longitude || 0));
  const lat1 = toRad(a?.latitude || 0);
  const lat2 = toRad(b?.latitude || 0);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + s2 * s2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function signalScoreFromAccuracy(accuracyM) {
  const a = Number(accuracyM);
  if (!Number.isFinite(a)) return 0;
  const score = 1 - a / 45;
  if (score < 0) return 0;
  if (score > 1) return 1;
  return score;
}

export function statusFromSignalScore(score) {
  if (score >= 0.72) return 'good';
  if (score >= 0.45) return 'degraded';
  return 'weak';
}

export function buildWaypointsFromRoute(routePoints, spacingFt = 500) {
  const pts = Array.isArray(routePoints) ? routePoints : [];
  if (pts.length < 2) return [];
  const spacingM = Number(spacingFt) * FT_TO_M;
  if (!Number.isFinite(spacingM) || spacingM <= 0) return [];

  const waypoints = [];
  let last = pts[0];
  waypoints.push({
    id: `wp_0`,
    latitude: last.latitude,
    longitude: last.longitude,
    index: 0,
    distanceFromStartM: 0,
  });

  let total = 0;
  let nextTarget = spacingM;
  for (let i = 1; i < pts.length; i++) {
    const curr = pts[i];
    const seg = haversineMeters(last, curr);
    total += seg;
    while (total >= nextTarget) {
      const over = total - nextTarget;
      const ratio = seg > 0 ? Math.max(0, Math.min(1, 1 - over / seg)) : 1;
      waypoints.push({
        id: `wp_${waypoints.length}`,
        latitude: last.latitude + (curr.latitude - last.latitude) * ratio,
        longitude: last.longitude + (curr.longitude - last.longitude) * ratio,
        index: i,
        distanceFromStartM: nextTarget,
      });
      nextTarget += spacingM;
    }
    last = curr;
  }
  return waypoints;
}

export function summarizeWaypoints(waypoints, states = []) {
  const total = Array.isArray(waypoints) ? waypoints.length : 0;
  if (!total) {
    return { totalWaypoints: 0, reachedWaypoints: 0, missedWaypoints: 0, coverageRate: null };
  }
  const reached = states.filter((s) => s?.state === 'reached').length;
  const missed = states.filter((s) => s?.state === 'missed').length;
  return {
    totalWaypoints: total,
    reachedWaypoints: reached,
    missedWaypoints: missed,
    coverageRate: reached / total,
  };
}
