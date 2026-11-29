// GroupDetail.js
import React, { useState, useEffect, useLayoutEffect, useContext, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Button,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  Modal,
  ScrollView,
} from 'react-native';
import axios from 'axios';
import { API_BASE } from './config';
import { UserContext } from './UserContext';

export default function GroupDetail({ route, navigation }) {
  const { groupId, groupName, openInvite } = route.params;
  const { user, authToken } = useContext(UserContext);
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [allTrails, setAllTrails] = useState([]);
  const [allRoutes, setAllRoutes] = useState([]);
  const [selectedChallengeTrailId, setSelectedChallengeTrailId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [inviteSending, setInviteSending] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: groupName || 'Group' });
  }, [navigation, groupName]);

  useEffect(() => {
    loadGroupData();
  }, [groupId]);

  useEffect(() => {
    if (openInvite) {
      setShowInviteModal(true);
    }
  }, [openInvite]);

  const loadGroupData = async () => {
    setLoading(true);
    try {
      const [groupRes, membersRes, usersRes, trailsRes, routesRes] = await Promise.all([
        axios.get(`${API_BASE}/api/groups/${groupId}`),
        axios.get(`${API_BASE}/api/groups/${groupId}/users`),
        axios.get(`${API_BASE}/api/users`),
        axios.get(`${API_BASE}/api/trailheads`),
        axios.get(`${API_BASE}/api/routes`),
      ]);
      setGroup(groupRes.data);
      setMembers(membersRes.data);
      setAllUsers(usersRes.data);
      setAllTrails(Array.isArray(trailsRes.data) ? trailsRes.data : []);
      setAllRoutes(Array.isArray(routesRes.data) ? routesRes.data : []);
    } catch (err) {
      console.error('Error loading group:', err);
      Alert.alert('Error', 'Failed to load group details');
    } finally {
      setLoading(false);
    }
  };

  const challengeTrailNameById = useMemo(() => {
    const out = {};
    allTrails.forEach((trail) => {
      if (trail?.id) out[trail.id] = trail.name || 'Trail';
    });
    return out;
  }, [allTrails]);

  const memberIds = useMemo(() => new Set(members.map((m) => m.id)), [members]);
  const oneWeekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const groupRoutes = useMemo(
    () =>
      allRoutes.filter(
        (run) =>
          run &&
          run.groupId === groupId &&
          memberIds.has(run.userId) &&
          run.driftStatus !== 'fail'
      ),
    [allRoutes, groupId, memberIds]
  );

  const weeklyGroupRoutes = useMemo(
    () => groupRoutes.filter((run) => Number(run.timestamp || 0) >= oneWeekAgoMs),
    [groupRoutes, oneWeekAgoMs]
  );

  const challengeTrailOptions = useMemo(() => {
    const counts = new Map();
    const addCount = (trailId) => counts.set(trailId, (counts.get(trailId) || 0) + 1);
    weeklyGroupRoutes.forEach((run) => addCount(run.trailId));
    if (counts.size === 0) {
      groupRoutes.forEach((run) => addCount(run.trailId));
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([trailId, count]) => ({
        trailId,
        count,
        label: challengeTrailNameById[trailId] || 'Trail',
      }))
      .slice(0, 6);
  }, [challengeTrailNameById, groupRoutes, weeklyGroupRoutes]);

  useEffect(() => {
    if (!challengeTrailOptions.length) {
      setSelectedChallengeTrailId(null);
      return;
    }
    if (
      selectedChallengeTrailId &&
      challengeTrailOptions.some((option) => option.trailId === selectedChallengeTrailId)
    ) {
      return;
    }
    setSelectedChallengeTrailId(challengeTrailOptions[0].trailId);
  }, [challengeTrailOptions, selectedChallengeTrailId]);

  const weeklyTrailRuns = useMemo(
    () => weeklyGroupRoutes.filter((run) => run.trailId === selectedChallengeTrailId),
    [selectedChallengeTrailId, weeklyGroupRoutes]
  );
  const allTimeTrailRuns = useMemo(
    () => groupRoutes.filter((run) => run.trailId === selectedChallengeTrailId),
    [groupRoutes, selectedChallengeTrailId]
  );

  const userNameById = useMemo(() => {
    const map = {};
    allUsers.forEach((u) => {
      if (u?.id) map[u.id] = u.name || u.email || 'Unknown';
    });
    return map;
  }, [allUsers]);

  const challengeStandings = useMemo(() => {
    const byUserBest = new Map();
    weeklyTrailRuns.forEach((run) => {
      const duration = Number(run.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const prev = byUserBest.get(run.userId);
      if (!prev || duration < prev.duration) {
        byUserBest.set(run.userId, { run, duration, attempts: 1 });
      } else {
        prev.attempts += 1;
      }
    });
    return Array.from(byUserBest.entries())
      .map(([uid, payload]) => ({
        userId: uid,
        bestRun: payload.run,
        bestDuration: payload.duration,
        attempts: weeklyTrailRuns.filter((r) => r.userId === uid).length,
      }))
      .sort((a, b) => a.bestDuration - b.bestDuration)
      .slice(0, 10);
  }, [weeklyTrailRuns]);

  const currentUserChallengeInsight = useMemo(() => {
    if (!user?.id || !selectedChallengeTrailId) return null;
    const userAllTime = allTimeTrailRuns
      .filter((run) => run.userId === user.id)
      .map((run) => Number(run.duration))
      .filter((duration) => Number.isFinite(duration) && duration > 0);
    const userWeekly = weeklyTrailRuns
      .filter((run) => run.userId === user.id)
      .map((run) => Number(run.duration))
      .filter((duration) => Number.isFinite(duration) && duration > 0);
    if (!userAllTime.length) {
      return {
        hasHistory: false,
        message: 'Set your first clean run this week to enter the challenge standings.',
      };
    }
    const allTimeBest = Math.min(...userAllTime);
    const weeklyBest = userWeekly.length ? Math.min(...userWeekly) : null;
    const targetDuration = Math.max(1, Math.round(allTimeBest - Math.max(2, allTimeBest * 0.02)));
    const achieved = weeklyBest != null && weeklyBest <= targetDuration;
    return {
      hasHistory: true,
      allTimeBest,
      weeklyBest,
      targetDuration,
      achieved,
    };
  }, [allTimeTrailRuns, selectedChallengeTrailId, user?.id, weeklyTrailRuns]);

  const formatDuration = useCallback((seconds) => {
    const total = Number(seconds);
    if (!Number.isFinite(total) || total <= 0) return '—';
    const rounded = Math.round(total);
    const mins = Math.floor(rounded / 60);
    const secs = rounded % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }, []);

  const startChallengeRun = useCallback(() => {
    if (!selectedChallengeTrailId) return;
    navigation.navigate('AddRun', {
      trailId: selectedChallengeTrailId,
      groupId,
    });
  }, [groupId, navigation, selectedChallengeTrailId]);

  const handleSendInvitation = async () => {
    if (!selectedUserId) {
      Alert.alert('Error', 'Please select a user to invite');
      return;
    }

    setInviteSending(true);
    try {
      await axios.post(
        `${API_BASE}/api/groups/${groupId}/invitations`,
        { toUserId: selectedUserId },
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      Alert.alert('Success', 'Invitation sent!');
      setShowInviteModal(false);
      setSelectedUserId(null);
      loadGroupData();
    } catch (err) {
      console.error('Error sending invitation:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to send invitation');
    } finally {
      setInviteSending(false);
    }
  };

  const handleRemoveMember = (memberId, memberName) => {
    Alert.alert(
      'Remove Member',
      `Remove ${memberName} from this group?`,
      [
        { text: 'Cancel' },
        {
          text: 'Remove',
          onPress: async () => {
            try {
              await axios.delete(`${API_BASE}/api/groups/${groupId}/users/${memberId}`);
              Alert.alert('Success', 'Member removed');
              loadGroupData();
            } catch (err) {
              console.error('Error removing member:', err);
              Alert.alert('Error', 'Failed to remove member');
            }
          },
          style: 'destructive',
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const availableUsers = allUsers.filter(u => !members.some(m => m.id === u.id));
  const isUserGroupMember = members.some(m => m.id === user?.id);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Group Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Group Information</Text>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Name:</Text>
            <Text style={styles.value}>{group?.name}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Type:</Text>
            <Text style={styles.value}>{group?.isPrivate ? 'Private' : 'Public'}</Text>
          </View>
        </View>

        {/* Members Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>🏆 Weekly Group Challenge</Text>
            {selectedChallengeTrailId ? (
              <Button title="Run Challenge" onPress={startChallengeRun} color="#2563eb" />
            ) : null}
          </View>
          <Text style={styles.challengeSubtle}>Window: last 7 days • clean runs only</Text>
          {challengeTrailOptions.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.challengeChipsWrap}>
              {challengeTrailOptions.map((option) => {
                const selected = option.trailId === selectedChallengeTrailId;
                return (
                  <TouchableOpacity
                    key={option.trailId}
                    style={[styles.challengeChip, selected && styles.challengeChipSelected]}
                    onPress={() => setSelectedChallengeTrailId(option.trailId)}
                  >
                    <Text style={[styles.challengeChipText, selected && styles.challengeChipTextSelected]}>
                      {option.label} ({option.count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={styles.emptyText}>No clean group runs yet. Start the first challenge run.</Text>
          )}

          {currentUserChallengeInsight ? (
            <View style={[styles.challengeCard, currentUserChallengeInsight.achieved ? styles.challengeCardSuccess : null]}>
              <Text style={styles.challengeCardTitle}>🎯 Your challenge target</Text>
              {!currentUserChallengeInsight.hasHistory ? (
                <Text style={styles.challengeCardText}>{currentUserChallengeInsight.message}</Text>
              ) : (
                <>
                  <Text style={styles.challengeCardText}>
                    Personal best: {formatDuration(currentUserChallengeInsight.allTimeBest)} • Target:{' '}
                    {formatDuration(currentUserChallengeInsight.targetDuration)}
                  </Text>
                  <Text style={styles.challengeCardText}>
                    Weekly best:{' '}
                    {currentUserChallengeInsight.weeklyBest == null
                      ? 'No run yet'
                      : formatDuration(currentUserChallengeInsight.weeklyBest)}
                  </Text>
                  <Text style={styles.challengeCardText}>
                    {currentUserChallengeInsight.achieved
                      ? 'Badge unlocked: You beat your target this week. 🚀'
                      : 'Push a little harder to beat your target and unlock your weekly badge.'}
                  </Text>
                </>
              )}
            </View>
          ) : null}

          <Text style={styles.challengeStandingsTitle}>Standings</Text>
          {!challengeStandings.length ? (
            <Text style={styles.emptyText}>No qualifying runs for this challenge trail this week.</Text>
          ) : (
            challengeStandings.map((entry, idx) => (
              <View key={`${entry.userId}-${entry.bestRun.id}`} style={styles.standingRow}>
                <Text style={styles.standingRank}>
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                </Text>
                <View style={styles.standingMain}>
                  <Text style={styles.standingName}>
                    {userNameById[entry.userId] || 'Driver'}
                    {entry.userId === user?.id ? ' (you)' : ''}
                  </Text>
                  <Text style={styles.standingMeta}>
                    Best: {formatDuration(entry.bestDuration)} • Attempts: {entry.attempts}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Members Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Members ({members.length})</Text>
            {isUserGroupMember && (
              <Button
                title="+ Invite"
                onPress={() => setShowInviteModal(true)}
                color="#3b82f6"
              />
            )}
          </View>

          {members.length === 0 ? (
            <Text style={styles.emptyText}>No members yet</Text>
          ) : (
            <FlatList
              scrollEnabled={false}
              data={members}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <View style={styles.memberItem}>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>{item.name}</Text>
                    <Text style={styles.memberEmail}>{item.email}</Text>
                  </View>
                  {isUserGroupMember && item.id !== user?.id && (
                    <Button
                      title="Remove"
                      onPress={() => handleRemoveMember(item.id, item.name)}
                      color="#ef4444"
                    />
                  )}
                </View>
              )}
            />
          )}
        </View>
      </ScrollView>

      {/* Invite Modal */}
      <Modal
        visible={showInviteModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowInviteModal(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Invite User to {group?.name}</Text>

            {availableUsers.length === 0 ? (
              <Text style={styles.emptyText}>All users are already members</Text>
            ) : (
              <FlatList
                scrollEnabled={false}
                data={availableUsers}
                keyExtractor={item => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[
                      styles.userOption,
                      selectedUserId === item.id && styles.userOptionSelected,
                    ]}
                    onPress={() => setSelectedUserId(item.id)}
                  >
                    <View style={styles.userOptionContent}>
                      <Text style={styles.userOptionName}>{item.name}</Text>
                      <Text style={styles.userOptionEmail}>{item.email}</Text>
                    </View>
                    {selectedUserId === item.id && (
                      <Text style={styles.checkmark}>✓</Text>
                    )}
                  </TouchableOpacity>
                )}
              />
            )}

            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                onPress={() => {
                  setShowInviteModal(false);
                  setSelectedUserId(null);
                }}
                color="#666"
              />
              <Button
                title={inviteSending ? 'Sending...' : 'Send Invitation'}
                onPress={handleSendInvitation}
                disabled={!selectedUserId || inviteSending}
                color="#3b82f6"
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  scrollContent: {
    padding: 16,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  section: {
    marginBottom: 24,
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
  },
  challengeSubtle: {
    color: '#6b7280',
    marginBottom: 10,
    fontSize: 12,
  },
  challengeChipsWrap: {
    marginBottom: 10,
  },
  challengeChip: {
    backgroundColor: '#e5e7eb',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 8,
  },
  challengeChipSelected: {
    backgroundColor: '#1d4ed8',
  },
  challengeChipText: {
    color: '#1f2937',
    fontWeight: '600',
  },
  challengeChipTextSelected: {
    color: '#fff',
  },
  challengeCard: {
    backgroundColor: '#eff6ff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  challengeCardSuccess: {
    backgroundColor: '#ecfdf5',
    borderColor: '#86efac',
  },
  challengeCardTitle: {
    fontWeight: '700',
    marginBottom: 4,
    color: '#1e3a8a',
  },
  challengeCardText: {
    color: '#1f2937',
    marginTop: 2,
    fontSize: 13,
  },
  challengeStandingsTitle: {
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
    marginTop: 2,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  standingRank: {
    width: 34,
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  standingMain: {
    flex: 1,
  },
  standingName: {
    fontWeight: '700',
    color: '#111827',
  },
  standingMeta: {
    color: '#4b5563',
    fontSize: 12,
    marginTop: 2,
  },
  infoRow: {
    flexDirection: 'row',
    paddingVertical: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6b7280',
    width: 80,
  },
  value: {
    fontSize: 14,
    color: '#1f2937',
    flex: 1,
  },
  emptyText: {
    textAlign: 'center',
    color: '#9ca3af',
    paddingVertical: 16,
  },
  memberItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  memberEmail: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
    color: '#1f2937',
  },
  userOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  userOptionSelected: {
    backgroundColor: '#eff6ff',
  },
  userOptionContent: {
    flex: 1,
  },
  userOptionName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  userOptionEmail: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  checkmark: {
    fontSize: 18,
    color: '#3b82f6',
    marginLeft: 8,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
});
