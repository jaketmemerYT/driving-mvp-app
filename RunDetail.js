// RunDetail.js
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, useContext } from 'react';
import { View, ActivityIndicator, StyleSheet, Text, Button, Alert, Linking } from 'react-native';
import { Marker, Polyline } from 'react-native-maps';
import axios from 'axios';
import MapBase from './MapBase';
import { API_BASE } from './config';
import { useRouteColors } from './useRouteColors';
import { buildDeviationSegments } from './geoUtils';
import { UserContext } from './UserContext';
import { computeOwnerRunInsights } from './runInsights';

export default function RunDetail({ route, navigation }) {
  const { user, authToken } = useContext(UserContext);
  const { liveColor, warn1Color, warn2Color, warningThreshold1, warningThreshold2, officialColor } = useRouteColors();
  const { run, trailName, ownerName: initialOwnerName, certification: initialCertification, signalAnalysis: initialSignalAnalysis } = route.params || {};

  const [trail, setTrail] = useState(null);
  const [ownerName, setOwnerName] = useState(initialOwnerName || null);
  const [certification, setCertification] = useState(initialCertification || null);
  const [signalAnalysis, setSignalAnalysis] = useState(initialSignalAnalysis || null);
  const [analysisJob, setAnalysisJob] = useState(null);
  const [analysisSubmitting, setAnalysisSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ownerInsight, setOwnerInsight] = useState(null);
  const mapRef = useRef(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: trailName || 'Run Detail' });
  }, [navigation, trailName]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!run?.trailId) {
          setTrail(null);
          return;
        }
        setLoading(true);
        const res = await axios.get(`${API_BASE}/api/trailheads/${run.trailId}`);
        if (!active) return;
        setTrail(res.data);
      } catch (e) {
        console.error('RunDetail trail fetch error:', e?.message || e);
        if (active) setTrail(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [run?.trailId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.userId || initialOwnerName) return;
      try {
        const res = await axios.get(`${API_BASE}/api/users`);
        if (!active) return;
        const found = (res.data || []).find((u) => u.id === run.userId);
        setOwnerName(found?.name || found?.email || null);
      } catch (e) {
        console.warn('RunDetail owner fetch error:', e?.message || e);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialOwnerName, run?.userId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.id) return;
      try {
        const res = await axios.get(`${API_BASE}/api/routes/${run.id}/certification`);
        if (active) setCertification(res.data || null);
      } catch (e) {
        if (e?.response?.status !== 404) {
          console.error('RunDetail certification fetch error:', e?.message || e);
        }
        if (active) setCertification(initialCertification || null);
      }
    })();
    return () => {
      active = false;
    };
  }, [analysisJob?.status, initialCertification, run?.id]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.id) return;
      try {
        const res = await axios.get(`${API_BASE}/api/routes/${run.id}/signal-analysis`);
        if (active) setSignalAnalysis(res.data || null);
      } catch (e) {
        if (e?.response?.status !== 404) {
          console.error('RunDetail signal analysis fetch error:', e?.message || e);
        }
        if (active) setSignalAnalysis(initialSignalAnalysis || null);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialSignalAnalysis, run?.id]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.id || !authToken || user?.id !== run?.userId) return;
      try {
        const res = await axios.get(`${API_BASE}/api/routes/${run.id}/signal-certification-job`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (active) setAnalysisJob(res.data || null);
      } catch (e) {
        if (e?.response?.status !== 404) {
          console.warn('RunDetail analysis job fetch error:', e?.message || e);
        }
        if (active) setAnalysisJob(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [authToken, run?.id, run?.userId, user?.id]);

  useEffect(() => {
    if (!run?.id || !authToken || user?.id !== run?.userId) return undefined;
    if (!analysisJob || !['queued', 'running'].includes(analysisJob.status)) return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/routes/${run.id}/signal-certification-job`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        setAnalysisJob(res.data || null);
      } catch (e) {
        console.warn('RunDetail analysis job poll error:', e?.message || e);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [analysisJob, authToken, run?.id, run?.userId, user?.id]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.id || !run?.trailId || !run?.userId) {
        if (active) setOwnerInsight(null);
        return;
      }
      try {
        const res = await axios.get(
          `${API_BASE}/api/routes?userId=${encodeURIComponent(run.userId)}&trailId=${encodeURIComponent(run.trailId)}`
        );
        if (!active) return;
        const insightsByRunId = computeOwnerRunInsights(Array.isArray(res.data) ? res.data : [], run.userId);
        setOwnerInsight(insightsByRunId[run.id] || null);
      } catch (e) {
        console.warn('RunDetail owner insight fetch error:', e?.message || e);
        if (active) setOwnerInsight(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [run?.id, run?.trailId, run?.userId]);

  const officialRoute = useMemo(
    () => (trail?.route && Array.isArray(trail.route) ? trail.route : []),
    [trail?.route]
  );
  const startCoords = trail?.coords || (run?.coords && run.coords[0]) || null;
  const endCoords   = trail?.endCoords || (run?.coords && run.coords[run.coords.length - 1]) || null;

  const coloredSegments = useMemo(() => {
    const runPts = Array.isArray(run?.coords) ? run.coords : [];
    return buildDeviationSegments(runPts, officialRoute, {
      liveRouteColor: liveColor,
      warningColor1: warn1Color,
      warningColor2: warn2Color,
      warningThreshold1,
      warningThreshold2,
    });
  }, [run?.coords, officialRoute, liveColor, warn1Color, warn2Color, warningThreshold1, warningThreshold2]);

  const allFitCoords = useMemo(() => {
    const arr = [];
    (officialRoute || []).forEach(p => arr.push({ latitude: p.latitude, longitude: p.longitude }));
    (run?.coords || []).forEach(p => arr.push({ latitude: p.latitude, longitude: p.longitude }));
    return arr;
  }, [officialRoute, run?.coords]);

  const onMapLayout = useCallback(() => {
    if (!mapRef.current || allFitCoords.length < 2) return;
    mapRef.current.fitToCoordinates(allFitCoords, {
      edgePadding: { top: 24, right: 24, bottom: 24, left: 24 },
      animated: false,
    });
  }, [allFitCoords]);

  if (loading || !run) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const initialRegion = startCoords
    ? { latitude: startCoords.latitude, longitude: startCoords.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 }
    : run?.coords?.[0]
    ? { latitude: run.coords[0].latitude, longitude: run.coords[0].longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }
    : { latitude: 37.7749, longitude: -122.4194, latitudeDelta: 0.2, longitudeDelta: 0.2 };

  const isOwner = user?.id === run?.userId;
  const peakSignalScore =
    Array.isArray(signalAnalysis?.observations) && signalAnalysis.observations.length
      ? Math.max(
          ...signalAnalysis.observations.map((o) =>
            Number.isFinite(Number(o.signalScore)) ? Number(o.signalScore) : 0
          )
        )
      : null;

  const openReportUrl = useMemo(() => {
    const candidate =
      analysisJob?.reportUrl ||
      certification?.metadata?.reportUrl ||
      certification?.reportPath ||
      null;
    if (!candidate) return null;
    if (String(candidate).startsWith('http://') || String(candidate).startsWith('https://')) {
      return candidate;
    }
    if (String(candidate).startsWith('/')) {
      return `${API_BASE}${candidate}`;
    }
    return `${API_BASE}/${candidate}`;
  }, [analysisJob?.reportUrl, certification?.metadata?.reportUrl, certification?.reportPath]);

  const triggerAnalysis = useCallback(async () => {
    if (!authToken || !run?.id) return;
    setAnalysisSubmitting(true);
    try {
      const res = await axios.post(
        `${API_BASE}/api/routes/${run.id}/signal-certification-jobs`,
        {},
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      setAnalysisJob(res.data || null);
      Alert.alert('Signal analysis queued', 'TrailSignal analysis has been queued. Status will refresh automatically.');
    } catch (e) {
      Alert.alert('Analysis request failed', e?.response?.data?.error || e?.message || 'Unknown error');
    } finally {
      setAnalysisSubmitting(false);
    }
  }, [authToken, run?.id]);

  const openReport = useCallback(async () => {
    if (!openReportUrl) return;
    try {
      await Linking.openURL(openReportUrl);
    } catch (e) {
      Alert.alert('Unable to open report', e?.message || 'Could not open report URL');
    }
  }, [openReportUrl]);

  return (
    <View style={styles.container}>
      <View style={styles.certPanel}>
        <Text style={styles.certTitle}>Run Metadata</Text>
        <Text style={styles.certMeta}>Run: {run?.name || `${trailName || 'Trail'} Run`}</Text>
        <Text style={styles.certMeta}>Driver: {ownerName || 'Unknown'}</Text>
        <Text style={styles.certMeta}>
          Duration: {Math.round(run?.duration || 0)}s • Distance: {Number((run?.distance || 0) / 1000).toFixed(2)} km
        </Text>
        <Text style={styles.certMeta}>
          Avg speed: {Number(run?.avgSpeed || 0).toFixed(1)} m/s • Top speed: {Number(run?.maxSpeed || 0).toFixed(1)} m/s
        </Text>
        <Text style={styles.certMeta}>Recorded: {new Date(run?.timestamp || Date.now()).toLocaleString()}</Text>
      </View>
      {certification?.status ? (
        <View style={styles.certPanel}>
          <Text style={styles.certTitle}>{certification.badge || 'RF Certification'}</Text>
          <Text style={styles.certMeta}>
            Status: {certification.status.replace('_', ' ')} | Detector: {certification.detector || 'n/a'}
          </Text>
          <Text style={styles.certMeta}>
            Detection {certification.detectionRate != null ? `${(certification.detectionRate * 100).toFixed(0)}%` : 'n/a'}
            {' '}• False alarms {certification.falseAlarmRate != null ? `${(certification.falseAlarmRate * 100).toFixed(0)}%` : 'n/a'}
          </Text>
        </View>
      ) : null}
      <View style={styles.certPanel}>
        <Text style={styles.certTitle}>TrailSignal Analysis</Text>
        <Text style={styles.certMeta}>
          Job status: {analysisJob?.status || 'not requested'}
          {analysisJob?.errorMessage ? ` • ${analysisJob.errorMessage}` : ''}
        </Text>
        {isOwner ? (
          <View style={styles.actionsRow}>
            <Button
              title={analysisSubmitting ? 'Queuing...' : 'Analyze This Run'}
              onPress={triggerAnalysis}
              disabled={analysisSubmitting || analysisJob?.status === 'running' || analysisJob?.status === 'queued'}
            />
            <View style={styles.actionSpacer} />
            <Button title="Open Report" onPress={openReport} disabled={!openReportUrl} />
          </View>
        ) : null}
      </View>
      {signalAnalysis?.waypointSummary ? (
        <View style={styles.certPanel}>
          <Text style={styles.certTitle}>Waypoint Signal Coverage</Text>
          <Text style={styles.certMeta}>
            Status: {(signalAnalysis.status || 'needs_review').replace('_', ' ')} | Coverage:{' '}
            {signalAnalysis.waypointSummary.coverageRate == null
              ? 'n/a'
              : `${Math.round(signalAnalysis.waypointSummary.coverageRate * 100)}%`}
          </Text>
          <Text style={styles.certMeta}>
            Reached {signalAnalysis.waypointSummary.reachedWaypoints || 0}
            {' / '}
            {signalAnalysis.waypointSummary.totalWaypoints || 0}
            {' '}• Missed {signalAnalysis.waypointSummary.missedWaypoints || 0}
          </Text>
        </View>
      ) : null}
      <View style={styles.certPanel}>
        <Text style={styles.certTitle}>Trail Drift</Text>
        <Text style={styles.certMeta}>
          Status: {run?.driftStatus === 'fail' ? 'failed' : 'pass'} | Max deviation:{' '}
          {run?.maxDeviationM != null ? `${Math.round(run.maxDeviationM)}m` : 'n/a'}
        </Text>
      </View>
      {isOwner ? (
        <View style={styles.certPanel}>
          <Text style={styles.certTitle}>Creator-Only Insights</Text>
          {ownerInsight?.isPersonalBest ? (
            <Text style={styles.certMeta}>🏁 This run is your personal best on this trail.</Text>
          ) : Number.isFinite(ownerInsight?.deltaFromBestS) ? (
            <Text style={styles.certMeta}>Time from personal best: +{Math.round(ownerInsight.deltaFromBestS)}s</Text>
          ) : null}
          {Number.isFinite(ownerInsight?.deltaFromPreviousS) ? (
            <Text style={styles.certMeta}>
              {ownerInsight.deltaFromPreviousS <= 0 ? 'Improved' : 'Slower'} by {Math.abs(Math.round(ownerInsight.deltaFromPreviousS))}s vs your previous trail run
            </Text>
          ) : null}
          {Number.isFinite(ownerInsight?.bestDurationS) ? (
            <Text style={styles.certMeta}>Best trail duration: {Math.round(ownerInsight.bestDurationS)}s</Text>
          ) : null}
          {Number.isFinite(ownerInsight?.completedRunsOnTrail) ? (
            <Text style={styles.certMeta}>Completed runs on this trail: {ownerInsight.completedRunsOnTrail}</Text>
          ) : null}
          <Text style={styles.certMeta}>
            Peak signal strength: {peakSignalScore == null ? 'n/a' : `${Math.round(peakSignalScore * 100)}%`}
          </Text>
          <Text style={styles.certMeta}>
            Waypoint spacing: {signalAnalysis?.waypointSummary?.spacingFt != null
              ? `${Math.round(signalAnalysis.waypointSummary.spacingFt)} ft`
              : 'n/a'}
          </Text>
          <Text style={styles.certMeta}>
            Route points: {Array.isArray(run?.coords) ? run.coords.length : 0}
          </Text>
        </View>
      ) : null}
      <MapBase ref={mapRef} style={styles.map} initialRegion={initialRegion} onLayout={onMapLayout}>
        {startCoords && <Marker coordinate={{ latitude: startCoords.latitude, longitude: startCoords.longitude }} title="Start" />}
        {endCoords &&   <Marker coordinate={{ latitude: endCoords.latitude,   longitude: endCoords.longitude }} title="End"   pinColor="green" />}

        {officialRoute.length > 1 && (
          <Polyline
            coordinates={officialRoute.map(p => ({ latitude: p.latitude, longitude: p.longitude }))}
            strokeWidth={4}
            strokeColor={officialColor}
          />
        )}

        {coloredSegments.length === 0 && Array.isArray(run?.coords) && run.coords.length > 1 ? (
          <Polyline
            coordinates={run.coords.map(p => ({ latitude: p.latitude, longitude: p.longitude }))}
            strokeWidth={4}
            strokeColor={liveColor}
          />
        ) : (
          coloredSegments.map((seg, idx) => (
            <Polyline key={`seg-${idx}-${seg.color}`} coordinates={seg.coordinates} strokeWidth={4} strokeColor={seg.color} />
          ))
        )}
      </MapBase>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF' },
  map: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  certPanel: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ddd',
    backgroundColor: '#f8fafc',
  },
  certTitle: { fontWeight: '700', color: '#123', marginBottom: 2 },
  certMeta: { color: '#345', fontSize: 12 },
  actionsRow: { flexDirection: 'row', marginTop: 8, alignItems: 'center' },
  actionSpacer: { width: 8 },
});
