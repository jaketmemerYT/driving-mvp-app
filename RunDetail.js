// RunDetail.js
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, useContext } from 'react';
import { View, ActivityIndicator, StyleSheet, Text, Button, Alert, Linking, ScrollView, TouchableOpacity } from 'react-native';
import { Marker, Polyline, Circle } from 'react-native-maps';
import axios from 'axios';
import MapBase from './MapBase';
import { API_BASE } from './config';
import { useRouteColors } from './useRouteColors';
import { buildDeviationSegments } from './geoUtils';
import { UserContext } from './UserContext';
import { computeOwnerRunInsights } from './runInsights';
import { summarizeRfSamples } from './rfTelemetry';

const FLAG_NOTE = '⚑ Retest RF here';
const CP_COLORS = { strong: '#15803d', ok: '#2563eb', weak: '#d97706', dead: '#b91c1c' };
const cpColor = (cp) => CP_COLORS[cp?.rf?.quality] || '#64748b';
const fmtDbm = (v) => (v == null ? 'n/a' : `${Math.round(v)} dBm`);
const fmtSplit = (s) => (s == null ? 'n/a' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);

function statusRank(status) {
  if (status === 'pass') return 3;
  if (status === 'needs_review') return 2;
  if (status === 'fail') return 1;
  return 0;
}

function formatStatusLabel(status) {
  return String(status || 'unknown').replace('_', ' ');
}

function formatTime(ts) {
  if (!ts) return '—';
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return new Date(n).toLocaleTimeString();
}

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
  const [checkpoints, setCheckpoints] = useState([]);
  const [selectedCpId, setSelectedCpId] = useState(null);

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

  const flagCheckpoint = useCallback(async (cp) => {
    if (!authToken || !run?.id) return;
    const flagged = !cp.note?.startsWith(FLAG_NOTE);
    try {
      const res = await axios.patch(
        `${API_BASE}/api/routes/${run.id}/checkpoints/${cp.id}`,
        { note: flagged ? FLAG_NOTE : null },
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      setCheckpoints((prev) => prev.map((c) => (c.id === cp.id ? { ...c, note: res.data?.note ?? null } : c)));
    } catch (e) {
      Alert.alert('Could not update checkpoint', e?.response?.data?.error || e?.message || 'Unknown error');
    }
  }, [authToken, run?.id]);

  const focusCheckpoint = useCallback((cp) => {
    setSelectedCpId(cp.id);
    mapRef.current?.animateToRegion?.(
      { latitude: cp.latitude, longitude: cp.longitude, latitudeDelta: 0.004, longitudeDelta: 0.004 },
      400
    );
  }, []);

  const selectedCp = useMemo(
    () => checkpoints.find((c) => c.id === selectedCpId) || null,
    [checkpoints, selectedCpId]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      if (!run?.id) return;
      try {
        const res = await axios.get(`${API_BASE}/api/routes/${run.id}/checkpoints`);
        if (active) setCheckpoints(Array.isArray(res.data?.checkpoints) ? res.data.checkpoints : []);
      } catch (e) {
        if (active) setCheckpoints([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [run?.id]);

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

  // Prefer the uploaded rollup; fall back to deriving it from RF blocks stored on the route points.
  const rfSummary = useMemo(() => {
    if (signalAnalysis?.rfSummary?.sampleCount) return signalAnalysis.rfSummary;
    const pts = Array.isArray(run?.coords) ? run.coords : [];
    const samples = pts
      .filter((p) => p && p.rf)
      .map((p, index) => ({ index, latitude: p.latitude, longitude: p.longitude, ...p.rf }));
    return samples.length ? summarizeRfSamples(samples) : null;
  }, [run?.coords, signalAnalysis?.rfSummary]);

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

  const analysisTimeline = useMemo(() => {
    const status = analysisJob?.status || null;
    const hasJob = !!analysisJob;
    const started = !!analysisJob?.startedAt;
    const completed = status === 'completed';
    const failed = status === 'failed';
    return [
      {
        key: 'queued',
        label: 'Queued',
        detail: hasJob ? `Created ${formatTime(analysisJob?.createdAt)}` : 'Not requested',
        state: hasJob ? 'done' : 'pending',
      },
      {
        key: 'running',
        label: 'Processing',
        detail: started ? `Started ${formatTime(analysisJob?.startedAt)}` : 'Waiting for worker',
        state: status === 'running' ? 'active' : started ? 'done' : 'pending',
      },
      {
        key: 'certified',
        label: 'Certified',
        detail: completed
          ? `Status ${formatStatusLabel(
              analysisJob?.metadata?.finalCertificationStatus || certification?.status || 'unknown'
            )}`
          : failed
          ? 'Certification failed'
          : 'Awaiting completion',
        state: completed ? 'done' : failed ? 'error' : 'pending',
      },
      {
        key: 'report',
        label: 'Report ready',
        detail: openReportUrl ? 'Report available to open' : 'Report not available yet',
        state: openReportUrl ? 'done' : failed ? 'error' : 'pending',
      },
    ];
  }, [analysisJob, certification?.status, openReportUrl]);

  const badgeDeltaText = useMemo(() => {
    const previous = analysisJob?.metadata?.previousCertificationStatus || null;
    const current = analysisJob?.metadata?.finalCertificationStatus || certification?.status || null;
    if (!previous && !current) return null;
    if (!previous && current) return `New badge status: ${formatStatusLabel(current)}`;
    if (previous && !current) return null;
    if (previous === current) return `Badge unchanged: ${formatStatusLabel(current)}`;
    const delta = statusRank(current) - statusRank(previous);
    if (delta > 0) {
      return `Badge improved: ${formatStatusLabel(previous)} → ${formatStatusLabel(current)} (+${delta})`;
    }
    if (delta < 0) {
      return `Badge regressed: ${formatStatusLabel(previous)} → ${formatStatusLabel(current)} (${delta})`;
    }
    return `Badge changed: ${formatStatusLabel(previous)} → ${formatStatusLabel(current)}`;
  }, [analysisJob?.metadata?.finalCertificationStatus, analysisJob?.metadata?.previousCertificationStatus, certification?.status]);

  const timelineDotStyle = (state) => {
    if (state === 'done') return styles.timelineDotDone;
    if (state === 'active') return styles.timelineDotActive;
    if (state === 'error') return styles.timelineDotError;
    return styles.timelineDotPending;
  };

  if (loading || !run) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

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
        {badgeDeltaText ? <Text style={styles.certMeta}>{badgeDeltaText}</Text> : null}
        <View style={styles.timelineWrap}>
          {analysisTimeline.map((step, idx) => (
            <View key={step.key} style={styles.timelineRow}>
              <View style={styles.timelineTrackCol}>
                <View style={[styles.timelineDotBase, timelineDotStyle(step.state)]} />
                {idx < analysisTimeline.length - 1 ? <View style={styles.timelineLine} /> : null}
              </View>
              <View style={styles.timelineTextCol}>
                <Text style={styles.timelineLabel}>{step.label}</Text>
                <Text style={styles.timelineDetail}>{step.detail}</Text>
              </View>
            </View>
          ))}
        </View>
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
      {rfSummary ? (
        <View style={styles.certPanel}>
          <Text style={styles.certTitle}>
            RF Telemetry{rfSummary.health ? ` • Health ${rfSummary.health.score} (${rfSummary.health.label})` : ''}
          </Text>
          {rfSummary.link ? (
            <Text style={styles.certMeta}>
              Link: {Math.round((rfSummary.link.availability || 0) * 100)}% available
              {rfSummary.link.latencyMeanMs != null ? ` • ${rfSummary.link.latencyMeanMs} ms avg` : ''}
              {rfSummary.link.latencyP95Ms != null ? ` • ${rfSummary.link.latencyP95Ms} ms p95` : ''}
              {rfSummary.carrier ? ` • ${rfSummary.carrier}` : ''}
            </Text>
          ) : (
            <Text style={styles.certMeta}>Link: not sampled for this run</Text>
          )}
          {rfSummary.link?.technologyMix ? (
            <Text style={styles.certMeta}>
              Technology:{' '}
              {Object.keys(rfSummary.link.technologyMix)
                .map((k) => `${k.toUpperCase()} ${Math.round((rfSummary.link.technologyMix[k] / rfSummary.link.sampleCount) * 100)}%`)
                .join(' • ')}
              {rfSummary.link.handoffs ? ` • ${rfSummary.link.handoffs} handoffs` : ''}
            </Text>
          ) : null}
          {rfSummary.gps ? (
            <Text style={styles.certMeta}>
              GPS accuracy: {rfSummary.gps.meanAccuracyM ?? 'n/a'} m avg • {rfSummary.gps.p95AccuracyM ?? 'n/a'} m p95
            </Text>
          ) : null}
          {rfSummary.beacon ? (
            <Text style={styles.certMeta}>
              Beacons: {rfSummary.beacon.beaconCount} • RSSI {rfSummary.beacon.minRssiDbm} to {rfSummary.beacon.maxRssiDbm} dBm
              {rfSummary.beacon.source === 'modeled' ? ' (modeled)' : rfSummary.beacon.source === 'measured' ? ' (measured)' : ' (mixed)'}
              {` • min margin ${rfSummary.beacon.minMarginDb} dB`}
            </Text>
          ) : null}
          {isOwner && rfSummary.beacon?.perBeacon?.some((b) => b.kind !== 'virtual') ? (
            <Text style={styles.certMeta}>
              Physical beacon sites viable:{' '}
              {rfSummary.beacon.perBeacon.filter((b) => b.kind !== 'virtual' && b.placementOk).length}/
              {rfSummary.beacon.perBeacon.filter((b) => b.kind !== 'virtual').length}
            </Text>
          ) : null}
          {isOwner && rfSummary.link?.deadZones?.length ? (
            <Text style={styles.certMeta}>
              Link dead zones: {rfSummary.link.deadZones.length} (marked on the map)
            </Text>
          ) : null}
          {isOwner && Array.isArray(signalAnalysis?.waypointSummary?.perWaypoint)
            ? signalAnalysis.waypointSummary.perWaypoint.slice(0, 8).map((w, idx) => (
                <Text key={w.id || idx} style={styles.certMeta}>
                  {w.state === 'reached' ? '✓' : w.state === 'missed' ? '✗' : '•'} {w.id}
                  {w.beaconRssiDbm != null ? ` • ${Math.round(w.beaconRssiDbm)} dBm` : ''}
                  {w.linkLatencyMs != null ? ` • ${Math.round(w.linkLatencyMs)} ms` : ''}
                  {w.cellularGeneration || w.networkType ? ` • ${String(w.cellularGeneration || w.networkType).toUpperCase()}` : ''}
                </Text>
              ))
            : null}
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
      {checkpoints.length > 0 ? (
        <View style={styles.certPanel}>
          <Text style={styles.certTitle}>Checkpoints • {checkpoints.length} (tap to fly to)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {checkpoints.map((cp, i) => (
              <TouchableOpacity
                key={cp.id}
                onPress={() => focusCheckpoint(cp)}
                style={[styles.cpChip, { borderColor: cpColor(cp) }, cp.id === selectedCpId && { backgroundColor: cpColor(cp) }]}
              >
                <Text style={[styles.cpChipText, cp.id === selectedCpId && styles.cpChipTextActive]}>
                  {cp.note?.startsWith(FLAG_NOTE) ? '⚑ ' : ''}{cp.label === 'Finish' ? '🏁' : i + 1} · {fmtDbm(cp.rf?.minRssiDbm)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {selectedCp ? (
            <View style={styles.cpDetail}>
              <Text style={styles.certMeta}>
                {selectedCp.label} • {(selectedCp.distanceM / 1000).toFixed(2)} km • elapsed {fmtSplit(selectedCp.elapsedS)} • leg {fmtSplit(selectedCp.legS)}
                {selectedCp.legAvgSpeedMps != null ? ` @ ${(selectedCp.legAvgSpeedMps * 2.23694).toFixed(1)} mph` : ''}
              </Text>
              <Text style={styles.certMeta}>
                Signal on leg: worst {fmtDbm(selectedCp.rf?.minRssiDbm)}, avg {fmtDbm(selectedCp.rf?.meanRssiDbm)}
                {selectedCp.rf?.generation ? ` (${selectedCp.rf.generation.toUpperCase()})` : ''}
                {selectedCp.rf?.meanLatencyMs != null ? ` • ${selectedCp.rf.meanLatencyMs} ms` : ''}
                {selectedCp.rf?.beaconMarginDb != null ? ` • beacon margin ${selectedCp.rf.beaconMarginDb} dB` : ''}
              </Text>
              <Text style={styles.cpSource}>
                Data: {(selectedCp.rf?.sources || []).length ? selectedCp.rf.sources.join(' + ') : 'none'}
                {selectedCp.rf?.sources?.includes('simulated') ? ' (simulated values are not field measurements)' : ''}
              </Text>
              {selectedCp.note ? <Text style={styles.certMeta}>{selectedCp.note}</Text> : null}
              {isOwner ? (
                <View style={styles.actionsRow}>
                  <Button
                    title={selectedCp.note?.startsWith(FLAG_NOTE) ? 'Clear RF retest flag' : '⚑ Flag for RF retest'}
                    onPress={() => flagCheckpoint(selectedCp)}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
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
        {checkpoints.map((cp, i) => (
          <Marker
            key={`cp-${cp.id}`}
            coordinate={{ latitude: cp.latitude, longitude: cp.longitude }}
            title={`${cp.label}${cp.note?.startsWith(FLAG_NOTE) ? ' ⚑' : ''}`}
            description={`Worst ${fmtDbm(cp.rf?.minRssiDbm)} • leg ${fmtSplit(cp.legS)}`}
            pinColor={cp.rf?.quality === 'dead' ? 'red' : cp.rf?.quality === 'weak' ? 'orange' : cp.rf?.quality === 'strong' ? 'green' : 'blue'}
            onPress={() => setSelectedCpId(cp.id)}
          />
        ))}
        {isOwner &&
          (rfSummary?.link?.deadZones || [])
            .filter((z) => z.latitude != null && z.longitude != null)
            .map((z, idx) => (
              <Circle
                key={`deadzone-${idx}`}
                center={{ latitude: z.latitude, longitude: z.longitude }}
                radius={25}
                strokeColor="rgba(185,28,28,0.9)"
                fillColor="rgba(185,28,28,0.25)"
              />
            ))}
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
  timelineWrap: { marginTop: 8, marginBottom: 2 },
  timelineRow: { flexDirection: 'row' },
  timelineTrackCol: { width: 20, alignItems: 'center' },
  timelineTextCol: { flex: 1, paddingBottom: 10 },
  timelineDotBase: { width: 10, height: 10, borderRadius: 5, marginTop: 2 },
  timelineDotDone: { backgroundColor: '#15803d' },
  timelineDotActive: { backgroundColor: '#2563eb' },
  timelineDotError: { backgroundColor: '#b91c1c' },
  timelineDotPending: { backgroundColor: '#94a3b8' },
  timelineLine: { width: 2, flex: 1, backgroundColor: '#cbd5e1', marginTop: 2, marginBottom: -2 },
  timelineLabel: { color: '#0f172a', fontWeight: '700', fontSize: 12 },
  timelineDetail: { color: '#475569', fontSize: 12, marginTop: 1 },
  cpChip: { borderWidth: 2, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, marginRight: 6, marginTop: 4, backgroundColor: '#fff' },
  cpChipText: { fontSize: 12, fontWeight: '700', color: '#123' },
  cpChipTextActive: { color: '#fff' },
  cpDetail: { marginTop: 6 },
  cpSource: { color: '#64748b', fontSize: 11, fontStyle: 'italic' },
});
