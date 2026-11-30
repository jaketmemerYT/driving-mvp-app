// Tracker.js
import React, { useState, useRef, useEffect, useLayoutEffect, useContext } from 'react';
import {
  View,
  Text,
  Alert,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  Button,
  Platform,
} from 'react-native';
import { Polyline, Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import axios from 'axios';

import MapBase from './MapBase';
import { API_BASE } from './config';
import { UserContext } from './UserContext';
import { useRouteColors } from './useRouteColors';
import {
  adaptiveWaypointSpacingFt,
  buildWaypointsFromRoute,
  haversineMeters,
  mergeWaypoints,
  signalScoreFromAccuracy,
  statusFromSignalScore,
  summarizeWaypoints,
} from './waypointUtils';
import { buildRfSample, summarizeRfSamples } from './rfTelemetry';
import { createLinkMonitor } from './linkMonitor';

// --- helpers ---
const FT_TO_M = 0.3048;
const WAYPOINT_SPACING_FT = 500;
const WAYPOINT_HIT_RADIUS_M = 60;
const WAYPOINT_MIN_SIGNAL_SCORE = 0.45;
const DRIFT_FAIL_THRESHOLD_MULTIPLIER = 1.25;
const DRIFT_FAIL_CONSECUTIVE_POINTS = 8;

// nearest distance to any point in an official polyline (fast MVP)
function minDistanceToPolylineMeters(pt, polyline) {
  if (!Array.isArray(polyline) || polyline.length === 0) return Infinity;
  let min = Infinity;
  for (let i = 0; i < polyline.length; i++) {
    const d = haversineMeters(pt, polyline[i]);
    if (d < min) min = d;
  }
  return min;
}

// one-line link readout for the live HUD
function formatRfLink(rf) {
  const tech = rf.cellularGeneration ? rf.cellularGeneration.toUpperCase() : rf.networkType ? rf.networkType.toUpperCase() : 'LINK';
  if (rf.isConnected === false) return `${tech} • offline`;
  const latency = rf.linkLatencyMs != null ? `${Math.round(rf.linkLatencyMs)} ms` : 'probing…';
  const score = rf.linkScore != null ? ` • ${Math.round(rf.linkScore * 100)}%` : '';
  return `${tech} • ${latency}${score}`;
}

export default function Tracker({ route, navigation }) {
  const { user, authToken } = useContext(UserContext);
  const {
    liveColor,
    officialColor,
    warn1Color,
    warn2Color,
    warningThreshold1,
    warningThreshold2,
  } = useRouteColors();

  const {
    trailId,
    trailName,
    runName: selectedRunName, // optional
    startCoords: startFromDetail, // optional
    endCoords: endFromDetail,     // optional
    vehicleId: preselectedVehicleId, // optional
    groupId: preselectedGroupId, // optional
  } = route.params;

  const [trail, setTrail] = useState(null); // fetch ensures we have official route
  const [vehicles, setVehicles] = useState(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);

  const [tracking, setTracking] = useState(false);
  const [region, setRegion] = useState(
    startFromDetail
      ? { ...startFromDetail, latitudeDelta: 0.01, longitudeDelta: 0.01 }
      : null
  );

  const coordsRef = useRef([]);
  const [coords, setCoords] = useState([]);

  const startTime = useRef(null);
  const watchRef = useRef(null);

  // live stroke color that can change with deviation
  const [strokeColor, setStrokeColor] = useState(liveColor);
  const [signalStatus, setSignalStatus] = useState('weak');
  const [signalScore, setSignalScore] = useState(0);
  const [waypoints, setWaypoints] = useState([]);
  const [waypointStates, setWaypointStates] = useState([]);
  const [waypointAlert, setWaypointAlert] = useState(null);
  const [driftFailed, setDriftFailed] = useState(false);
  const [maxDeviationM, setMaxDeviationM] = useState(0);

  // track current deviation zone to avoid spamming haptics
  // zone: 0=ok, 1=warn1, 2=warn2
  const zoneRef = useRef(0);
  const waypointsRef = useRef([]);
  const waypointStatesRef = useRef([]);
  const waypointAlertedRef = useRef(new Set());
  const signalObservationsRef = useRef([]);
  const criticalDriftConsecutiveRef = useRef(0);
  const maxDeviationRef = useRef(0);
  const driftFailedRef = useRef(false);
  const waypointSpacingRef = useRef(WAYPOINT_SPACING_FT);
  const linkMonitorRef = useRef(null);
  const [rfHud, setRfHud] = useState(null);

  useEffect(
    () => () => {
      linkMonitorRef.current?.stop();
    },
    []
  );
  // --- load trail & vehicles on focus ---
  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const t = await axios.get(`${API_BASE}/api/trailheads/${trailId}`);
        if (!active) return;
        setTrail(t.data);

        if (user?.id) {
          const v = await axios.get(`${API_BASE}/api/vehicles?userId=${user.id}`);
          if (!active) return;
          setVehicles(v.data);
          if (preselectedVehicleId) {
            setSelectedVehicleId(preselectedVehicleId);
          } else if (v.data.length === 1) {
            setSelectedVehicleId(v.data[0].id);
          }
        } else {
          setVehicles([]);
        }

        const start = startFromDetail || t.data.coords;
        if (!region && start && start.latitude != null) {
          setRegion({ ...start, latitudeDelta: 0.01, longitudeDelta: 0.01 });
        }

        const routeForWaypoints = Array.isArray(t.data.route) ? t.data.route : [];
        const manualWaypoints = Array.isArray(t.data.waypoints) ? t.data.waypoints : [];
        const adaptiveSpacingFt = adaptiveWaypointSpacingFt(routeForWaypoints);
        const resolvedSpacingFt = adaptiveSpacingFt || WAYPOINT_SPACING_FT;
        waypointSpacingRef.current = resolvedSpacingFt;
        const adaptiveWaypoints = buildWaypointsFromRoute(routeForWaypoints, resolvedSpacingFt);
        const generatedWaypoints = mergeWaypoints(manualWaypoints, adaptiveWaypoints, 50);
        const defaultStates = generatedWaypoints.map((w) => ({ id: w.id, state: 'pending' }));
        waypointsRef.current = generatedWaypoints;
        waypointStatesRef.current = defaultStates;
        waypointAlertedRef.current = new Set();
        setWaypoints(generatedWaypoints);
        setWaypointStates(defaultStates);
      } catch (err) {
        console.error(err);
        Alert.alert('Error', 'Could not load trail/vehicles.');
      }
    };

    const unsubscribe = navigation.addListener('focus', load);
    return () => {
      active = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, preselectedVehicleId, trailId, user?.id]);

  // --- header start/stop ---
  useLayoutEffect(() => {
    navigation.setOptions({
      title: trailName || 'Tracker',
      headerRight: () => (
        <Button
          title={tracking ? 'Stop' : 'Start'}
          onPress={tracking ? stopTracking : startTracking}
          disabled={!selectedVehicleId}
        />
      ),
    });
  }, [navigation, tracking, selectedVehicleId, trailName]);

  // --- start tracking ---
  const startTracking = async () => {
    if (!user?.id) return Alert.alert('Profile', 'Select a profile first in the Profile tab.');
    if (!selectedVehicleId) return Alert.alert('Vehicle', 'Pick a vehicle to continue.');

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return Alert.alert('Location', 'Permission denied.');
    }

    const initialLoc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const startPt = { ...initialLoc.coords };
    coordsRef.current = [startPt];
    setCoords([startPt]);

    if (!region) {
      setRegion({
        ...initialLoc.coords,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    }

    startTime.current = Date.now();
    setTracking(true);

    // reset to preferred live color on start
    setStrokeColor(liveColor);
    zoneRef.current = 0;
    setDriftFailed(false);
    driftFailedRef.current = false;
    setMaxDeviationM(0);
    criticalDriftConsecutiveRef.current = 0;
    maxDeviationRef.current = 0;
    signalObservationsRef.current = [];
    setWaypointAlert(null);
    waypointAlertedRef.current = new Set();
    const resetStates = (waypointsRef.current || []).map((w) => ({ id: w.id, state: 'pending' }));
    waypointStatesRef.current = resetStates;
    setWaypointStates(resetStates);
    setRfHud(null);

    linkMonitorRef.current?.stop();
    linkMonitorRef.current = createLinkMonitor({ apiBase: API_BASE });
    linkMonitorRef.current.start().catch(() => {});

    watchRef.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, distanceInterval: 1, timeInterval: 1000 },
      (loc) => {
        const rawPt = { ...loc.coords, timestamp: loc.timestamp || Date.now() };
        const nextSignalScore = signalScoreFromAccuracy(rawPt.accuracy);
        const rf = buildRfSample(rawPt, {
          link: linkMonitorRef.current?.snapshot(),
          beacons: waypointsRef.current,
        });
        // RF block travels with the route point so driving-signal can analyze it without a second fetch.
        const pt = { ...rawPt, signalScore: nextSignalScore, rf };
        coordsRef.current.push(pt);
        setCoords([...coordsRef.current]);
        setSignalScore(nextSignalScore);
        setSignalStatus(statusFromSignalScore(nextSignalScore));
        setRfHud(rf);
        signalObservationsRef.current.push({
          index: signalObservationsRef.current.length,
          latitude: pt.latitude,
          longitude: pt.longitude,
          gpsAccuracyM: Number.isFinite(pt.accuracy) ? Number(pt.accuracy) : null,
          speedMps: Number.isFinite(pt.speed) ? Number(pt.speed) : null,
          signalScore: nextSignalScore,
          timestampMs: Number(pt.timestamp || Date.now()),
          ...rf,
        });

        // keep map centered
        setRegion((r) =>
          r
            ? { ...r, latitude: pt.latitude, longitude: pt.longitude }
            : { ...pt, latitudeDelta: 0.01, longitudeDelta: 0.01 }
        );

        // deviation warnings vs official route (if present)
        const official = trail?.route || [];
        if (official.length > 0) {
          const distM = minDistanceToPolylineMeters(pt, official);
          const warn1M = (warningThreshold1 || 50) * FT_TO_M;
          const warn2M = (warningThreshold2 || 75) * FT_TO_M;

          let nextZone = 0;
          let nextColor = liveColor;
          if (distM > warn2M) {
            nextZone = 2;
            nextColor = warn2Color;
          } else if (distM > warn1M) {
            nextZone = 1;
            nextColor = warn1Color;
          }

          // update color if changed
          setStrokeColor((prev) => (prev === nextColor ? prev : nextColor));

          // haptics on upward zone transitions only (no await here)
          if (nextZone > zoneRef.current) {
            Haptics.impactAsync(
              nextZone === 2 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium
            ).catch(() => {});
          }
          zoneRef.current = nextZone;

          if (Number.isFinite(distM)) {
            if (distM > maxDeviationRef.current) {
              maxDeviationRef.current = distM;
              setMaxDeviationM(distM);
            }
            const failM = warn2M * DRIFT_FAIL_THRESHOLD_MULTIPLIER;
            if (distM >= failM) {
              criticalDriftConsecutiveRef.current += 1;
              if (!driftFailedRef.current && criticalDriftConsecutiveRef.current >= DRIFT_FAIL_CONSECUTIVE_POINTS) {
                driftFailedRef.current = true;
                setDriftFailed(true);
                setWaypointAlert('Run marked failed: sustained critical trail drift detected.');
              }
            } else {
              criticalDriftConsecutiveRef.current = 0;
            }
          }
        }

        const waypointStatesLocal = waypointStatesRef.current || [];
        const pendingIdx = waypointStatesLocal.findIndex((s) => s.state === 'pending');
        if (pendingIdx !== -1 && waypointsRef.current[pendingIdx]) {
          const wp = waypointsRef.current[pendingIdx];
          const dToWp = haversineMeters(pt, wp);
          if (dToWp <= WAYPOINT_HIT_RADIUS_M) {
            const updated = waypointStatesLocal.slice();
            const wpRf = {
              linkScore: rf.linkScore ?? null,
              linkLatencyMs: rf.linkLatencyMs ?? null,
              networkType: rf.networkType ?? null,
              cellularGeneration: rf.cellularGeneration ?? null,
              beaconRssiDbm: rf.beaconRssiDbm ?? null,
              beaconDistanceM: rf.beaconDistanceM ?? null,
            };
            if (nextSignalScore >= WAYPOINT_MIN_SIGNAL_SCORE) {
              updated[pendingIdx] = {
                id: wp.id,
                state: 'reached',
                signalScore: nextSignalScore,
                gpsAccuracyM: Number.isFinite(pt.accuracy) ? Number(pt.accuracy) : null,
                timestampMs: Number(pt.timestamp || Date.now()),
                ...wpRf,
              };
            } else {
              updated[pendingIdx] = {
                id: wp.id,
                state: 'missed',
                signalScore: nextSignalScore,
                gpsAccuracyM: Number.isFinite(pt.accuracy) ? Number(pt.accuracy) : null,
                timestampMs: Number(pt.timestamp || Date.now()),
                ...wpRf,
              };
              if (!waypointAlertedRef.current.has(wp.id)) {
                setWaypointAlert(`Waypoint ${pendingIdx + 1} missed expected signal quality.`);
                waypointAlertedRef.current.add(wp.id);
              }
            }
            waypointStatesRef.current = updated;
            setWaypointStates(updated);
          }
        }
      }
    );
  };

  // --- stop tracking ---
  const stopTracking = async () => {
    watchRef.current?.remove();
    watchRef.current = null;
    const linkSnapshot = linkMonitorRef.current?.snapshot() || {};
    linkMonitorRef.current?.stop();
    setTracking(false);

    const runCoords = coordsRef.current;
    if (!runCoords || runCoords.length === 0) {
      return Alert.alert('No GPS', 'No GPS points recorded.');
    }

    const duration = (Date.now() - (startTime.current || Date.now())) / 1000;
    const avgSpeed =
      runCoords.reduce((sum, c) => sum + (c.speed || 0), 0) / runCoords.length || 0;

    try {
      const payload = {
        trailId,
        name: selectedRunName || null,
        coords: runCoords,
        duration,
        avgSpeed,
        driftStatus: driftFailedRef.current ? 'fail' : 'pass',
        maxDeviationM: maxDeviationRef.current || 0,
        vehicleId: selectedVehicleId,
        userId: user.id,
        groupId: preselectedGroupId || null,
      };
      const res = await axios.post(`${API_BASE}/api/routes`, payload);

      const summary = summarizeWaypoints(waypointsRef.current, waypointStatesRef.current);
      const rfSummary = summarizeRfSamples(signalObservationsRef.current, { carrier: linkSnapshot.carrier });
      const perWaypoint = (waypointStatesRef.current || []).map((s) => {
        const wp = (waypointsRef.current || []).find((w) => w.id === s.id) || {};
        return { ...s, latitude: wp.latitude ?? null, longitude: wp.longitude ?? null, beaconKind: wp.beacon?.kind || 'virtual' };
      });
      const waypointStatus =
        summary.coverageRate == null
          ? 'needs_review'
          : summary.coverageRate >= 0.9
          ? 'pass'
          : summary.coverageRate >= 0.7
          ? 'needs_review'
          : 'fail';
      if (authToken && res.data?.id) {
        await axios.post(`${API_BASE}/api/routes/${res.data.id}/signal-analysis`, {
          status: waypointStatus,
          waypointSummary: {
            ...summary,
            spacingFt: waypointSpacingRef.current,
            hitRadiusM: WAYPOINT_HIT_RADIUS_M,
            minSignalScore: WAYPOINT_MIN_SIGNAL_SCORE,
            perWaypoint,
          },
          observations: signalObservationsRef.current.slice(-2500),
          rfSummary,
        });
      }

      // clear local buffer
      coordsRef.current = [];
      setCoords([]);
      signalObservationsRef.current = [];

      navigation.replace('RunDetail', {
        run: res.data,
        trailName,
        signalAnalysis: {
          status: waypointStatus,
          waypointSummary: {
            ...summary,
            spacingFt: waypointSpacingRef.current,
            hitRadiusM: WAYPOINT_HIT_RADIUS_M,
            minSignalScore: WAYPOINT_MIN_SIGNAL_SCORE,
            perWaypoint,
          },
          rfSummary,
        },
      });
    } catch (err) {
      console.error(err);
      Alert.alert('Upload failed', err.response?.data?.error || err.message);
    }
  };

  // --- render states ---
  if (!user) {
    return (
      <View style={styles.center}>
        <Text>Select a profile first in the Profile tab.</Text>
      </View>
    );
  }

  if (vehicles === null || !trail) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (vehicles.length === 0) {
    const handleAddVehicle = () => {
      const parent = navigation.getParent();
      parent?.navigate('ProfileTab', { screen: 'AddVehicle' });
    };
    return (
      <View style={styles.center}>
        <Text style={{ marginBottom: 16, color: '#666' }}>No vehicles on file. Add one to start.</Text>
        <Button title="Add a Vehicle" onPress={handleAddVehicle} />
      </View>
    );
  }

  if (!tracking) {
    return (
      <View style={styles.container}>
        <Text style={styles.subheader}>Select Your Vehicle</Text>
        {vehicles.map((v) => (
          <TouchableOpacity
            key={v.id}
            style={[styles.vehicleItem, v.id === selectedVehicleId && styles.selectedVehicle]}
            onPress={() => setSelectedVehicleId(v.id)}
          >
            <Text>{`${v.make} ${v.model} (${v.year})`}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  // tracking map
  const startMarker = coords[0];
  const lastMarker = coords[coords.length - 1];
  const official = trail?.route || [];
  const waypointSummary = summarizeWaypoints(waypoints, waypointStates);
  const signalStatusLabel =
    signalStatus === 'good' ? 'Signal Good' : signalStatus === 'degraded' ? 'Signal Degraded' : 'Signal Weak';
  const signalStatusStyle =
    signalStatus === 'good' ? styles.statusGood : signalStatus === 'degraded' ? styles.statusDegraded : styles.statusWeak;

  return (
    <View style={styles.mapContainer}>
      <MapBase
        style={styles.map}
        initialRegion={region}
        tilesEnabled={true}
        cacheEnabled={Platform.OS === 'android'}
      >
        {/* official route */}
        {official.length > 1 && (
          <Polyline coordinates={official} strokeWidth={4} strokeColor={officialColor} />
        )}

        {/* live route */}
        {coords.length > 1 && <Polyline coordinates={coords} strokeWidth={4} strokeColor={strokeColor} />}

        {/* markers */}
        {trail?.coords && <Marker coordinate={trail.coords} title="Trailhead" />}
        {trail?.endCoords && <Marker coordinate={trail.endCoords} title="End" pinColor="green" />}
        {startMarker && <Marker coordinate={startMarker} title="Start (This run)" />}
        {lastMarker && <Marker coordinate={lastMarker} title="You" />}
        {trail?.endCoords && <Circle center={trail.endCoords} radius={6} />}
      </MapBase>

      <View style={styles.topOverlay}>
        <View style={[styles.signalChip, signalStatusStyle]}>
          <Text style={styles.signalChipText}>
            {signalStatusLabel} • {Math.round(signalScore * 100)}%
          </Text>
        </View>
        <View style={styles.progressChip}>
          <Text style={styles.progressText}>
            Waypoints {waypointSummary.reachedWaypoints}/{waypointSummary.totalWaypoints || 0}
            {waypointSummary.coverageRate == null ? '' : ` (${Math.round(waypointSummary.coverageRate * 100)}%)`}
          </Text>
        </View>
        {rfHud ? (
          <View style={styles.progressChip}>
            <Text style={styles.progressText}>
              {formatRfLink(rfHud)}
            </Text>
          </View>
        ) : null}
        {rfHud?.beaconId ? (
          <View style={styles.progressChip}>
            <Text style={styles.progressText}>
              Beacon {rfHud.beaconId} • {Math.round(rfHud.beaconDistanceM)} m • {Math.round(rfHud.beaconRssiDbm)} dBm
              {rfHud.beaconRssiSource === 'modeled' ? ' (est.)' : ''}
            </Text>
          </View>
        ) : null}
        <View style={styles.progressChip}>
          <Text style={styles.progressText}>
            Drift: {Math.round(maxDeviationM)}m max {driftFailed ? '• FAILED' : ''}
          </Text>
        </View>
        {waypointAlert ? (
          <View style={styles.alertBanner}>
            <Text style={styles.alertText}>{waypointAlert}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  mapContainer: { flex: 1 },
  map: { flex: 1 },
  subheader: { marginBottom: 8, fontWeight: '500' },
  vehicleItem: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 4,
    marginBottom: 8,
  },
  selectedVehicle: {
    borderColor: '#007AFF',
    backgroundColor: '#E6F0FF',
  },
  topOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
  },
  signalChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    marginBottom: 6,
  },
  statusGood: { backgroundColor: '#177245' },
  statusDegraded: { backgroundColor: '#8a5b00' },
  statusWeak: { backgroundColor: '#8b1f1f' },
  signalChipText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  progressChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.78)',
    marginBottom: 6,
  },
  progressText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  alertBanner: {
    backgroundColor: 'rgba(153,27,27,0.88)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  alertText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
