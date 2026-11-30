import React, { useState, useRef, useLayoutEffect, useEffect, useMemo, useContext } from 'react';
import {
  View,
  Text,
  TextInput,
  Button,
  Alert,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Switch,
  TouchableOpacity,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';

import MapBase from './MapBase';
import { API_BASE } from './config';
import { UserContext } from './UserContext';
import { useRouteColors } from './useRouteColors';
import { adaptiveWaypointSpacingFt, haversineMeters } from './waypointUtils';

function routeDistanceMeters(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineMeters(points[i - 1], points[i]);
  return total;
}

function interpolateRouteFromWaypoints(start, waypoints, end) {
  const anchors = [start, ...(waypoints || []), end].filter(Boolean);
  if (anchors.length < 2) return [];
  const now = Date.now();
  const out = [];
  for (let i = 0; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    const dist = prev ? haversineMeters(prev, curr) : 0;
    const speed = dist > 0 ? Math.min(18, Math.max(2, dist / 5)) : 0;
    out.push({
      latitude: curr.latitude,
      longitude: curr.longitude,
      speed,
      heading: 0,
      altitude: 0,
      accuracy: 6,
      timestamp: now + i * 5000,
    });
  }
  return out;
}

export default function AddTrail({ navigation }) {
  const { officialColor } = useRouteColors();
  const { user } = useContext(UserContext);

  const [name, setName] = useState('');
  const [difficulty, setDifficulty] = useState('moderate');
  const [startCoords, setStartCoords] = useState(null);
  const [endCoords, setEndCoords] = useState(null);
  const [route, setRoute] = useState([]);
  const [region, setRegion] = useState(null);
  const [recording, setRecording] = useState(false);
  const [addWaypointMode, setAddWaypointMode] = useState(false);
  const [manualWaypoints, setManualWaypoints] = useState([]);
  const [planPhysicalBeacons, setPlanPhysicalBeacons] = useState(false);
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const watchRef = useRef(null);
  const mapRef = useRef(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'New Trail' });
  }, [navigation]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!mounted) return;
        if (status !== 'granted') {
          Alert.alert('Permission needed', 'Allow location to create a trail.');
          return;
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (!mounted || !loc?.coords) return;
        const c = loc.coords;
        const pt = {
          latitude: c.latitude,
          longitude: c.longitude,
          speed: c.speed ?? 0,
          heading: c.heading ?? 0,
          altitude: c.altitude ?? 0,
          accuracy: c.accuracy ?? 0,
          timestamp: loc.timestamp ?? Date.now(),
        };
        setStartCoords({ latitude: pt.latitude, longitude: pt.longitude });
        setRoute([pt]);
        setRegion({
          latitude: pt.latitude,
          longitude: pt.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });
      } catch (err) {
        console.error('Initial location error', err);
        Alert.alert('Location error', err.message || 'Could not get current location.');
      }
    })();
    return () => {
      mounted = false;
      try {
        watchRef.current?.remove?.();
      } catch {}
      watchRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!user?.id) return;
      try {
        const v = await axios.get(`${API_BASE}/api/vehicles?userId=${encodeURIComponent(user.id)}`);
        if (!active) return;
        const list = Array.isArray(v.data) ? v.data : [];
        setVehicles(list);
        if (list.length === 1) setSelectedVehicleId(list[0].id);
      } catch (e) {
        console.error('Vehicle load failed for AddTrail:', e?.message || e);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const onMapPress = (e) => {
    if (recording) return;
    const { coordinate } = e.nativeEvent || {};
    if (!coordinate || coordinate.latitude == null || coordinate.longitude == null) return;
    if (addWaypointMode) {
      setManualWaypoints((prev) => [
        ...prev,
        {
          id: `manual_wp_${prev.length}`,
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
          label: `Waypoint ${prev.length + 1}`,
        },
      ]);
      return;
    }
    setEndCoords({ latitude: coordinate.latitude, longitude: coordinate.longitude });
  };

  const liveStats = useMemo(() => {
    if (route.length < 2) {
      return { distance: 0, duration: 0, avgSpeed: 0 };
    }
    const dist = routeDistanceMeters(route);
    const durSec = Math.max(0, Math.round((route[route.length - 1].timestamp - route[0].timestamp) / 1000));
    const avg = durSec > 0 ? dist / durSec : 0;
    return { distance: dist, duration: durSec, avgSpeed: avg };
  }, [route]);

  const beginRecording = async () => {
    if (!name.trim()) return Alert.alert('Trail name required', 'Please enter a trail name.');
    if (!endCoords) return Alert.alert('Endpoint required', 'Tap map to set a target endpoint before recording.');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return Alert.alert('Permission needed', 'Allow location to record the trail.');
      setRecording(true);
      watchRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 1, timeInterval: 1000 },
        (loc) => {
          const c = loc?.coords;
          if (!c) return;
          const pt = {
            latitude: c.latitude,
            longitude: c.longitude,
            speed: c.speed ?? 0,
            heading: c.heading ?? 0,
            altitude: c.altitude ?? 0,
            accuracy: c.accuracy ?? 0,
            timestamp: loc.timestamp ?? Date.now(),
          };
          setRoute((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.latitude === pt.latitude && last.longitude === pt.longitude) return prev;
            return [...prev, pt];
          });
          const latDelta = region?.latitudeDelta ?? 0.01;
          const lonDelta = region?.longitudeDelta ?? 0.01;
          mapRef.current?.animateToRegion?.({
            latitude: pt.latitude,
            longitude: pt.longitude,
            latitudeDelta: latDelta,
            longitudeDelta: lonDelta,
          });
        }
      );
    } catch (err) {
      console.error('Begin recording error', err);
      Alert.alert('Error', err.message || 'Could not start recording.');
    }
  };

  const saveTrail = async () => {
    try {
      if (!name.trim()) return Alert.alert('Trail name required', 'Please enter a trail name.');
      if (!startCoords) return Alert.alert('Start unavailable', 'Current location is required for trail start.');
      if (!endCoords) return Alert.alert('Endpoint required', 'Tap map to set a target endpoint first.');
      if (!selectedVehicleId) {
        return Alert.alert('Vehicle required', 'Select a vehicle to create the initial seeded run.');
      }

      let routeToSave = route;
      if ((!routeToSave.length || routeToSave.length < 2) && manualWaypoints.length > 0) {
        routeToSave = interpolateRouteFromWaypoints(startCoords, manualWaypoints, endCoords);
      }
      if (routeToSave.length < 2) {
        return Alert.alert('Route required', 'Record a short route, or add waypoint(s) before saving.');
      }

      const payload = {
        name: name.trim(),
        difficulty: difficulty.trim() || 'Unknown',
        coords: { ...startCoords },
        endCoords: { ...endCoords },
        waypoints: manualWaypoints.map((w, idx) => ({
          latitude: w.latitude,
          longitude: w.longitude,
          label: w.label || `Waypoint ${idx + 1}`,
          beacon: {
            kind: planPhysicalBeacons ? 'planned-physical' : 'virtual',
            txPowerDbm: 0,
            frequencyMhz: 433.92,
          },
        })),
        route: routeToSave.map((p) => ({
          latitude: p.latitude,
          longitude: p.longitude,
          speed: p.speed ?? 0,
          heading: p.heading ?? 0,
          altitude: p.altitude ?? 0,
          accuracy: p.accuracy ?? 0,
          timestamp: p.timestamp ?? Date.now(),
        })),
        categoryIds: [],
        groupIds: [],
        seedRun: {
          userId: user?.id,
          vehicleId: selectedVehicleId,
          duration: Math.max(1, Math.round((routeToSave[routeToSave.length - 1].timestamp - routeToSave[0].timestamp) / 1000)),
        },
      };

      const res = await axios.post(`${API_BASE}/api/trailheads`, payload);
      const createdTrail = res.data?.trail || res.data;
      const seededRun = res.data?.seededRun || null;
      navigation.replace('TrailDetail', {
        trailId: createdTrail.id,
        trailName: createdTrail.name,
        seededRunId: seededRun?.id || null,
      });
      Alert.alert(
        'Trail created',
        seededRun
          ? 'Trail saved and initial seeded run created successfully.'
          : 'Trail saved successfully.'
      );
    } catch (err) {
      console.error('Save trail error', err);
      Alert.alert('Error', err.response?.data?.error || err.message || 'Could not save trail.');
    }
  };

  const stopAndSave = async () => {
    try {
      watchRef.current?.remove?.();
    } catch {}
    watchRef.current = null;
    setRecording(false);
    await saveTrail();
  };

  const clearWaypoint = (idx) => {
    setManualWaypoints((prev) => prev.filter((_, i) => i !== idx).map((wp, i) => ({ ...wp, label: `Waypoint ${i + 1}` })));
  };

  const canBeginRecording = !!region && !!name.trim() && !!endCoords && !recording;
  const canStopRecording = recording && route.length > 1;
  const inferredSpacingFt = Math.max(180, adaptiveWaypointSpacingFt(route.length > 1 ? route : [startCoords, ...manualWaypoints, endCoords].filter(Boolean)));

  if (!region) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={styles.dim}>Acquiring GPS…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView style={styles.form} contentContainerStyle={styles.formContent}>
        <TextInput
          style={styles.input}
          placeholder="Trail name"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <Text style={styles.label}>Difficulty</Text>
        <Picker style={styles.picker} selectedValue={difficulty} onValueChange={setDifficulty}>
          <Picker.Item label="Easy" value="easy" />
          <Picker.Item label="Moderate" value="moderate" />
          <Picker.Item label="Hard" value="hard" />
          <Picker.Item label="Expert" value="expert" />
        </Picker>

        <Text style={styles.label}>Vehicle for initial seeded run</Text>
        {vehicles.length === 0 ? (
          <Text style={styles.dim}>Add a vehicle in Profile to enable seeded run creation.</Text>
        ) : (
          vehicles.map((v) => (
            <TouchableOpacity
              key={v.id}
              style={[styles.vehicleItem, selectedVehicleId === v.id && styles.selectedVehicle]}
              onPress={() => setSelectedVehicleId(v.id)}
            >
              <Text>{`${v.make} ${v.model} (${v.year})`}</Text>
            </TouchableOpacity>
          ))
        )}
        <Text style={styles.hint}>
          Endpoint is required. Add optional waypoints, then record route or save directly.
        </Text>
      </ScrollView>

      <View style={styles.mapWrap}>
        <MapBase ref={mapRef} style={styles.map} initialRegion={region} onPress={onMapPress}>
          {startCoords && <Marker coordinate={startCoords} title="Trail Start" pinColor="#007AFF" />}
          {endCoords && <Marker coordinate={endCoords} pinColor="green" title="Target Endpoint" />}
          {manualWaypoints.map((wp, idx) => (
            <Marker
              key={wp.id || `mwp_${idx}`}
              coordinate={wp}
              title={wp.label || `Waypoint ${idx + 1}`}
              description={planPhysicalBeacons ? 'Planned physical beacon site' : 'Virtual beacon'}
              pinColor={planPhysicalBeacons ? '#f97316' : '#a855f7'}
            />
          ))}
          {route.length > 1 && (
            <Polyline
              coordinates={route.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))}
              strokeWidth={4}
              strokeColor={officialColor}
            />
          )}
        </MapBase>
      </View>

      <View style={styles.footer}>
        <View style={styles.row}>
          <Button title={addWaypointMode ? 'Tap: Waypoint Mode ON' : 'Tap: Endpoint Mode ON'} onPress={() => setAddWaypointMode((s) => !s)} />
          <Button
            title="Save Trail Now"
            onPress={saveTrail}
            disabled={
              !selectedVehicleId ||
              recording ||
              !name.trim() ||
              !endCoords ||
              (route.length < 2 && manualWaypoints.length === 0)
            }
          />
        </View>
        {manualWaypoints.length > 0 ? (
          <View style={styles.beaconToggleRow}>
            <View style={styles.beaconToggleText}>
              <Text style={styles.waypointText}>Plan physical beacons at these waypoints</Text>
              <Text style={styles.hint}>
                Every waypoint is a virtual beacon. Turn this on to mark them as candidate sites for real transmitters
                (433.92 MHz) so RF analysis can report link margin per site.
              </Text>
            </View>
            <Switch value={planPhysicalBeacons} onValueChange={setPlanPhysicalBeacons} />
          </View>
        ) : null}
        {manualWaypoints.length > 0 ? (
          <View style={styles.waypointList}>
            {manualWaypoints.map((wp, idx) => (
              <TouchableOpacity key={`wp_item_${idx}`} style={styles.waypointItem} onPress={() => clearWaypoint(idx)}>
                <Text style={styles.waypointText}>
                  {wp.label || `Waypoint ${idx + 1}`} (tap to remove)
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {recording ? (
          <>
            <View style={styles.statsRow}>
              <Text style={styles.stat}>Dist: {(liveStats.distance / 1000).toFixed(2)} km</Text>
              <Text style={styles.stat}>Time: {liveStats.duration}s</Text>
              <Text style={styles.stat}>Avg: {liveStats.avgSpeed.toFixed(1)} m/s</Text>
            </View>
            <Button title="Stop Recording & Save Trail" onPress={stopAndSave} disabled={!canStopRecording} />
          </>
        ) : (
          <>
            <Text style={styles.hint}>
              Adaptive spacing target: ~{inferredSpacingFt} ft between computed waypoints for this route length.
            </Text>
            <Button title="Start Run Recording for Trail Creation" onPress={beginRecording} disabled={!canBeginRecording} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dim: { color: '#666', marginTop: 8 },
  form: { maxHeight: 250, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' },
  formContent: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 },
  map: { flex: 1 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 4, color: '#333' },
  input: { borderWidth: 1, borderColor: '#CCC', padding: 10, borderRadius: 6, marginBottom: 8 },
  picker: { marginBottom: 8 },
  mapWrap: { flex: 1, minHeight: 260, marginTop: 4 },
  footer: { padding: 12 },
  hint: { color: '#666', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  stat: { color: '#333' },
  vehicleItem: {
    padding: 10,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    marginBottom: 6,
  },
  selectedVehicle: {
    borderColor: '#007AFF',
    backgroundColor: '#E6F0FF',
  },
  waypointList: { marginBottom: 8 },
  beaconToggleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  beaconToggleText: { flex: 1, paddingRight: 8 },
  waypointItem: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#f2ecff',
    marginBottom: 4,
  },
  waypointText: { color: '#4c1d95', fontSize: 12, fontWeight: '600' },
});
