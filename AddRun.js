import React, { useState, useEffect, useContext, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Button,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import { Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import { UserContext } from './UserContext';
import { API_BASE } from './config';
import MapThumbSnapshot from './MapThumbSnapshot';
import { useRouteColors } from './useRouteColors';
import { haversineMeters } from './waypointUtils';
import { openExternalMapToCoordinate } from './navigationUtils';

const TOTAL_STEPS = 4;
const TRAILHEAD_ARRIVAL_RADIUS_M = 20;

function formatRunName(trailName, index) {
  const base = String(trailName || 'Trail').trim() || 'Trail';
  const runNumber = Number.isFinite(Number(index)) && Number(index) > 0 ? Math.floor(Number(index)) : 1;
  return `${base} - Run #${runNumber}`;
}

function regionFromRoute(route = []) {
  const pts = route.filter((p) => p && typeof p.latitude === 'number' && typeof p.longitude === 'number');
  if (!pts.length) return { latitude: 37.7749, longitude: -122.4194, latitudeDelta: 0.2, longitudeDelta: 0.2 };
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  pts.forEach((p) => {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLon) minLon = p.longitude;
    if (p.longitude > maxLon) maxLon = p.longitude;
  });
  const latSpan = Math.max(0.01, maxLat - minLat);
  const lonSpan = Math.max(0.01, maxLon - minLon);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: latSpan * 1.3,
    longitudeDelta: lonSpan * 1.3,
  };
}

export default function AddRun({ route, navigation }) {
  const { user } = useContext(UserContext);
  const { officialColor, signatureOfficial } = useRouteColors();
  const preselectedTrailId = route?.params?.trailId || null;
  const preselectedGroupId = route?.params?.groupId || route?.params?.initialGroupId || null;

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [trailheads, setTrailheads] = useState([]);
  const [groups, setGroups] = useState([]);
  const [categories, setCategories] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [name, setName] = useState('');
  const [trailId, setTrailId] = useState(preselectedTrailId);
  const [groupId, setGroupId] = useState(null);
  const [selCats, setSelCats] = useState([]);
  const [vehicleId, setVehicleId] = useState(null);
  const [trailheadDistanceM, setTrailheadDistanceM] = useState(null);
  const [trailheadArrived, setTrailheadArrived] = useState(false);
  const [locationStatus, setLocationStatus] = useState('unknown');
  const [currentCoords, setCurrentCoords] = useState(null);
  const [nextTrailRunNumber, setNextTrailRunNumber] = useState(1);
  const trailheadWatchRef = useRef(null);
  const autoRunNameRef = useRef('');
  const hasUserSelectedTrailRef = useRef(!!preselectedTrailId);

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'New Run Wizard' });
  }, [navigation]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [tRes, gRes, cRes, vRes] = await Promise.all([
          axios.get(`${API_BASE}/api/trailheads`),
          axios.get(`${API_BASE}/api/groups`),
          axios.get(`${API_BASE}/api/categories`),
          axios.get(`${API_BASE}/api/vehicles?userId=${encodeURIComponent(user?.id || '')}`),
        ]);
        if (!active) return;
        setTrailheads(Array.isArray(tRes.data) ? tRes.data : []);
        setGroups(Array.isArray(gRes.data) ? gRes.data : []);
        setCategories(Array.isArray(cRes.data) ? cRes.data : []);
        setVehicles(Array.isArray(vRes.data) ? vRes.data : []);
        if (!groupId && Array.isArray(gRes.data) && gRes.data.length) {
          const hasPreselected = preselectedGroupId && gRes.data.some((g) => g.id === preselectedGroupId);
          setGroupId(hasPreselected ? preselectedGroupId : gRes.data[0].id);
        }
        if (!vehicleId && Array.isArray(vRes.data) && vRes.data.length === 1) setVehicleId(vRes.data[0].id);
      } catch (e) {
        console.error('AddRun load failed:', e);
        Alert.alert('Error', 'Could not load run setup data.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [groupId, preselectedGroupId, trailId, user?.id, vehicleId]);

  const toggleCat = (id) => {
    setSelCats((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const selectedTrail = useMemo(() => trailheads.find((t) => t.id === trailId) || null, [trailheads, trailId]);
  const selectedGroup = useMemo(() => groups.find((g) => g.id === groupId) || null, [groups, groupId]);
  const selectedVehicle = useMemo(() => vehicles.find((v) => v.id === vehicleId) || null, [vehicles, vehicleId]);
  const selectedCategoryNames = useMemo(
    () => categories.filter((c) => selCats.includes(c.id)).map((c) => c.name),
    [categories, selCats]
  );

  const selectedTrailCoords = selectedTrail?.coords || null;
  const sortedTrailheads = useMemo(() => {
    if (!currentCoords) return trailheads;
    return [...trailheads].sort((a, b) => {
      const da =
        a?.coords && Number.isFinite(Number(a.coords.latitude)) && Number.isFinite(Number(a.coords.longitude))
          ? haversineMeters(currentCoords, a.coords)
          : Number.POSITIVE_INFINITY;
      const db =
        b?.coords && Number.isFinite(Number(b.coords.latitude)) && Number.isFinite(Number(b.coords.longitude))
          ? haversineMeters(currentCoords, b.coords)
          : Number.POSITIVE_INFINITY;
      return da - db;
    });
  }, [currentCoords, trailheads]);

  useEffect(() => {
    if (!sortedTrailheads.length) return;
    if (hasUserSelectedTrailRef.current) return;
    const nearestId = sortedTrailheads[0].id;
    if (nearestId && nearestId !== trailId) {
      setTrailId(nearestId);
    }
  }, [sortedTrailheads, trailId]);

  useEffect(() => {
    let active = true;

    const clearTrailheadWatch = () => {
      try {
        trailheadWatchRef.current?.remove?.();
      } catch {}
      trailheadWatchRef.current = null;
    };

    const onLocation = (loc) => {
      if (!active) return;
      setCurrentCoords({
        latitude: Number(loc.coords.latitude),
        longitude: Number(loc.coords.longitude),
      });
      if (!selectedTrailCoords) return;
      const d = haversineMeters(loc.coords, selectedTrailCoords);
      if (!Number.isFinite(d)) return;
      setTrailheadDistanceM(d);
      setTrailheadArrived(d <= TRAILHEAD_ARRIVAL_RADIUS_M);
    };

    if (!selectedTrailCoords) {
      setTrailheadDistanceM(null);
      setTrailheadArrived(false);
    }

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      setLocationStatus(status);
      if (status !== 'granted') {
        clearTrailheadWatch();
        return;
      }
      try {
        const initial = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        onLocation(initial);
      } catch {}
      clearTrailheadWatch();
      trailheadWatchRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 5, timeInterval: 5000 },
        onLocation
      );
    })();

    return () => {
      active = false;
      clearTrailheadWatch();
    };
  }, [selectedTrailCoords?.latitude, selectedTrailCoords?.longitude]);

  useEffect(() => {
    let active = true;
    if (!trailId) {
      setNextTrailRunNumber(1);
      return;
    }
    (async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/routes?trailId=${encodeURIComponent(trailId)}`);
        if (!active) return;
        const count = Array.isArray(res.data) ? res.data.length : 0;
        setNextTrailRunNumber(count + 1);
      } catch (err) {
        console.warn('Unable to fetch runs for default run name:', err?.message || err);
        if (active) setNextTrailRunNumber(1);
      }
    })();
    return () => {
      active = false;
    };
  }, [trailId]);

  const defaultRunName = useMemo(
    () => formatRunName(selectedTrail?.name || 'Trail', nextTrailRunNumber),
    [selectedTrail?.name, nextTrailRunNumber]
  );

  useEffect(() => {
    if (!selectedTrail) return;
    const previousAuto = autoRunNameRef.current;
    if (!name || name === previousAuto) {
      setName(defaultRunName);
      autoRunNameRef.current = defaultRunName;
      return;
    }
    autoRunNameRef.current = defaultRunName;
  }, [defaultRunName, selectedTrail, name]);

  const handleNavigateToTrailhead = useCallback(async () => {
    try {
      if (!selectedTrailCoords) return;
      await openExternalMapToCoordinate(
        selectedTrailCoords.latitude,
        selectedTrailCoords.longitude,
        `${selectedTrail?.name || 'Trail'} trailhead`
      );
    } catch (err) {
      Alert.alert('Navigation unavailable', err?.message || 'Could not open external maps.');
    }
  }, [selectedTrail?.name, selectedTrailCoords]);

  const canNext =
    (step === 1 && !!trailId) ||
    (step === 2 && !!groupId) ||
    (step === 3 && !!vehicleId) ||
    step === 4;

  const begin = () => {
    if (!user) return Alert.alert('No user selected');
    if (!trailId) return Alert.alert('Pick a trail');
    if (!groupId) return Alert.alert('Pick a group');
    if (!vehicleId) return Alert.alert('Pick a vehicle');
    if (!trailheadArrived) return Alert.alert('Trailhead required', `You must be within ${TRAILHEAD_ARRIVAL_RADIUS_M}m of the trailhead to start this run.`);

    navigation.navigate('Tracker', {
      userId: user.id,
      trailId,
      trailName: selectedTrail?.name,
      runName: String(name || '').trim() || defaultRunName,
      groupId,
      categoryIds: selCats,
      vehicleId,
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <Text>Loading run wizard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.stepHeader}>
        <Text style={styles.stepTitle}>Step {step} of {TOTAL_STEPS}</Text>
        <Text style={styles.stepHint}>
          {step === 1 && 'Choose trail'}
          {step === 2 && 'Choose group and tags'}
          {step === 3 && 'Choose vehicle'}
          {step === 4 && 'Review and start'}
        </Text>
      </View>

      <ScrollView style={styles.content}>
        {step === 1 && (
          <>
            <Text style={styles.label}>Select Trail</Text>
            {sortedTrailheads.map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[styles.card, trailId === t.id && styles.selected]}
                onPress={() => {
                  hasUserSelectedTrailRef.current = true;
                  setTrailId(t.id);
                }}
              >
                <Text style={styles.cardTitle}>{t.name}</Text>
                <Text style={styles.cardMeta}>
                  {t.difficulty || 'Unknown'}
                  {' • '}
                  {new Date(t.timestamp || Date.now()).toLocaleDateString()}
                  {currentCoords && t?.coords
                    ? ` • ${Math.round(haversineMeters(currentCoords, t.coords))}m away`
                    : ''}
                </Text>
                <View style={styles.thumbWrap}>
                  <MapThumbSnapshot
                    style={styles.thumb}
                    region={regionFromRoute(t.route || [t.coords || null].filter(Boolean))}
                    fitCoords={Array.isArray(t.route) ? t.route : []}
                    cacheKey={`trail:${t.id}:${signatureOfficial}`}
                  >
                    {Array.isArray(t.route) && t.route.length > 1 ? (
                      <Polyline
                        coordinates={t.route.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))}
                        strokeWidth={3}
                        strokeColor={officialColor}
                      />
                    ) : null}
                  </MapThumbSnapshot>
                </View>
              </TouchableOpacity>
            ))}
            {selectedTrail ? (
              <View style={styles.reviewCard}>
                <Text style={styles.reviewText}>
                  {locationStatus !== 'granted'
                    ? 'Location permission is required to verify trailhead arrival.'
                    : trailheadDistanceM == null
                    ? 'Checking distance to trailhead…'
                    : `Distance to trailhead: ${Math.max(0, Math.round(trailheadDistanceM))}m (must be within ${TRAILHEAD_ARRIVAL_RADIUS_M}m)`}
                </Text>
                <Button title="Navigate to Trailhead" onPress={handleNavigateToTrailhead} />
              </View>
            ) : null}
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.label}>Optional Run Name</Text>
            <TextInput
              style={styles.input}
              placeholder={defaultRunName}
              value={name}
              onChangeText={setName}
            />
            <Text style={styles.label}>Group (required)</Text>
            {groups.map((g) => (
              <TouchableOpacity
                key={g.id}
                style={[styles.item, groupId === g.id && styles.selected]}
                onPress={() => setGroupId(g.id)}
              >
                <Text>{g.name}</Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.label}>Tags (optional)</Text>
            <View style={styles.chipContainer}>
              {categories.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.chip, selCats.includes(c.id) && styles.chipSel]}
                  onPress={() => toggleCat(c.id)}
                >
                  <Text style={selCats.includes(c.id) && styles.chipTextSel}>{c.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.label}>Vehicle (required)</Text>
            {vehicles.length === 0 ? (
              <Text style={styles.empty}>No vehicles found for your profile. Add one in Profile first.</Text>
            ) : (
              vehicles.map((v) => (
                <TouchableOpacity
                  key={v.id}
                  style={[styles.item, vehicleId === v.id && styles.selected]}
                  onPress={() => setVehicleId(v.id)}
                >
                  <Text>{`${v.make} ${v.model} (${v.year})`}</Text>
                </TouchableOpacity>
              ))
            )}
          </>
        )}

        {step === 4 && (
          <>
            <Text style={styles.label}>Review</Text>
            <View style={styles.reviewCard}>
              <Text style={styles.reviewText}>Driver: {user?.name || 'Unknown'}</Text>
              <Text style={styles.reviewText}>Run: {(String(name || '').trim() || defaultRunName)}</Text>
              <Text style={styles.reviewText}>Trail: {selectedTrail?.name || 'Not selected'}</Text>
              <Text style={styles.reviewText}>Group: {selectedGroup?.name || 'Not selected'}</Text>
              <Text style={styles.reviewText}>Vehicle: {selectedVehicle ? `${selectedVehicle.make} ${selectedVehicle.model}` : 'Not selected'}</Text>
              <Text style={styles.reviewText}>Tags: {selectedCategoryNames.length ? selectedCategoryNames.join(', ') : 'None'}</Text>
              <Text style={styles.reviewText}>
                Trailhead: {!selectedTrail ? 'Not selected' : locationStatus !== 'granted'
                  ? 'Location permission required'
                  : trailheadDistanceM == null
                  ? 'Checking distance...'
                  : trailheadArrived
                  ? `Arrived (${Math.round(trailheadDistanceM)}m away)`
                  : `Not arrived (${Math.round(trailheadDistanceM)}m away; need <= ${TRAILHEAD_ARRIVAL_RADIUS_M}m)`}
              </Text>
            </View>
            <Button
              title={trailheadArrived ? 'Start Run' : 'Start Run (reach trailhead first)'}
              onPress={begin}
              disabled={!trailheadArrived}
            />
            {!trailheadArrived ? (
              <View style={styles.trailheadActionWrap}>
                <Button title="Navigate to Trailhead" onPress={handleNavigateToTrailhead} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Button title="Back" onPress={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1} />
        <Button
          title={step === TOTAL_STEPS ? 'Ready' : 'Next'}
          onPress={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
          disabled={!canNext || step === TOTAL_STEPS}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stepHeader: { padding: 12, borderBottomWidth: 1, borderColor: '#e5e7eb' },
  stepTitle: { fontWeight: '700', fontSize: 16 },
  stepHint: { color: '#6b7280', marginTop: 2 },
  content: { flex: 1, padding: 12 },
  label: { fontWeight: '600', marginBottom: 8, marginTop: 10 },
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 6, padding: 10 },
  card: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 10, marginBottom: 10 },
  cardTitle: { fontWeight: '700' },
  cardMeta: { color: '#6b7280', marginTop: 2, marginBottom: 6, fontSize: 12 },
  thumbWrap: { height: 90, borderRadius: 8, overflow: 'hidden' },
  thumb: { flex: 1 },
  item: { padding: 12, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 6, marginBottom: 8 },
  selected: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  chipContainer: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: '#eee', marginRight: 8, marginBottom: 8 },
  chipSel: { backgroundColor: '#2563eb' },
  chipTextSel: { color: '#fff' },
  reviewCard: { backgroundColor: '#f8fafc', borderRadius: 8, padding: 10, marginBottom: 12 },
  reviewText: { color: '#334155', marginBottom: 4 },
  trailheadActionWrap: { marginTop: 8 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderTopWidth: 1,
    borderColor: '#e5e7eb',
  },
  empty: { color: '#6b7280' },
});
