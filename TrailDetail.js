// TrailDetail.js
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { View, Alert, Button, ActivityIndicator, StyleSheet, Text } from 'react-native';
import { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import MapBase from './MapBase';
import { API_BASE } from './config';
import { useRouteColors } from './useRouteColors';
import { openExternalMapToCoordinate } from './navigationUtils';

const TRAILHEAD_ARRIVAL_RADIUS_M = 20;

// Haversine (meters)
function distanceMeters(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const sq = s1 * s1 + s2 * s2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(sq));
}

export default function TrailDetail({ route, navigation }) {
  const { officialColor } = useRouteColors();
  const { trailId, trailName } = route.params;

  const [trail, setTrail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [arrived, setArrived] = useState(false);
  const [distanceToTrailheadM, setDistanceToTrailheadM] = useState(null);
  const watcher = useRef(null);
  const mapRef = useRef(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: trailName || 'Trail' });
  }, [navigation, trailName]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    axios
      .get(`${API_BASE}/api/trailheads/${trailId}`)
      .then((res) => {
        if (!active) return;
        setTrail(res.data);
      })
      .catch((e) => console.error(e))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [trailId]);

  useEffect(() => {
    let mounted = true;
    if (!trail?.coords || arrived) return;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!mounted || status !== 'granted') return;

      try { watcher.current?.remove?.(); } catch {}
      watcher.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 1 },
        (loc) => {
          if (!mounted) return;
          const d = distanceMeters(loc.coords, trail.coords);
          setDistanceToTrailheadM(d);
          if (d <= TRAILHEAD_ARRIVAL_RADIUS_M) {
            try { watcher.current?.remove?.(); } catch {}
            watcher.current = null;
            setArrived(true);
            Alert.alert('Arrived', 'You have reached the trailhead.');
          }
        }
      );
    })();

    return () => {
      mounted = false;
      try { watcher.current?.remove?.(); } catch {}
      watcher.current = null;
    };
  }, [trail?.coords, arrived]);

  const initialRegion = useMemo(() => {
    const start = trail?.coords;
    if (start) {
      return {
        latitude: start.latitude,
        longitude: start.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
    }
    return { latitude: 37.7749, longitude: -122.4194, latitudeDelta: 0.2, longitudeDelta: 0.2 };
  }, [trail?.coords]);

  const allFitCoords = useMemo(() => {
    const pts = [];
    if (trail?.route?.length) trail.route.forEach(p => pts.push({ latitude: p.latitude, longitude: p.longitude }));
    if (trail?.coords) pts.push(trail.coords);
    if (trail?.endCoords) pts.push(trail.endCoords);
    return pts;
  }, [trail?.route, trail?.coords, trail?.endCoords]);

  const onMapLayout = useCallback(() => {
    if (!mapRef.current || allFitCoords.length < 2) return;
    mapRef.current.fitToCoordinates(allFitCoords, {
      edgePadding: { top: 24, right: 24, bottom: 24, left: 24 },
      animated: false,
    });
  }, [allFitCoords]);

  const handleNavigateToTrailhead = useCallback(async () => {
    try {
      if (!trail?.coords) return;
      await openExternalMapToCoordinate(trail.coords.latitude, trail.coords.longitude, `${trail.name || 'Trail'} trailhead`);
    } catch (err) {
      Alert.alert('Navigation unavailable', err?.message || 'Could not open external maps.');
    }
  }, [trail?.coords, trail?.name]);

  if (loading || !trail?.coords) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const { coords: startCoords, endCoords, waypoints = [], route: officialRoute = [] } = trail;

  return (
    <View style={styles.container}>
      <MapBase ref={mapRef} style={styles.map} initialRegion={initialRegion} onLayout={onMapLayout}>
        <Marker coordinate={startCoords} title={trail.name} />
        {endCoords && <Marker coordinate={endCoords} title="Trail End" pinColor="green" />}
        {Array.isArray(waypoints) &&
          waypoints.map((wp, idx) => (
            <Marker
              key={`trail-wp-${idx}`}
              coordinate={{ latitude: wp.latitude, longitude: wp.longitude }}
              title={wp.label || `Waypoint ${idx + 1}`}
              description={wp.beacon?.kind && wp.beacon.kind !== 'virtual' ? 'Planned physical beacon site' : 'Virtual beacon'}
              pinColor={wp.beacon?.kind && wp.beacon.kind !== 'virtual' ? '#f97316' : '#a855f7'}
            />
          ))}

        {officialRoute.length > 1 && (
          <Polyline
            coordinates={officialRoute.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))}
            strokeWidth={4}
            strokeColor={officialColor}
          />
        )}
      </MapBase>

      <View style={styles.footer}>
        {!arrived ? (
          <Button title="Navigate to Trailhead" onPress={handleNavigateToTrailhead} />
        ) : (
          <Button
            title="Start Run"
            onPress={() =>
              navigation.navigate('AddRun', {
                trailId,
                trailName: trail.name,
              })
            }
          />
        )}
        <Text style={styles.meta}>
          {officialRoute.length} points • Difficulty: {trail.difficulty || 'Unknown'}
        </Text>
        {!arrived ? (
          <Text style={styles.meta}>
            {distanceToTrailheadM == null
              ? 'Checking trailhead proximity…'
              : `Distance to trailhead: ${Math.max(0, Math.round(distanceToTrailheadM))}m (must be within ${TRAILHEAD_ARRIVAL_RADIUS_M}m)`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  footer: { padding: 12, gap: 8 },
  meta: { color: '#666', textAlign: 'center' },
});
