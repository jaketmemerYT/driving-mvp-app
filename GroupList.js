// GroupList.js
import React, {
    useState,
    useEffect,
    useLayoutEffect,
    useCallback,
    useContext
  } from 'react';
  import {
    View,
    FlatList,
    TouchableOpacity,
    Text,
    ActivityIndicator,
    StyleSheet,
    Button,
    Alert,
  } from 'react-native';
  import { useFocusEffect } from '@react-navigation/native';
  import axios from 'axios';
  import { API_BASE } from './config';
  import { UserContext } from './UserContext';

  export default function GroupList({ navigation }) {
    const { user } = useContext(UserContext);
    const { pendingInvitations } = useContext(UserContext);
    const [groups, setGroups]       = useState(null);
    const [members, setMembers]     = useState({}); // groupId -> [members]
    const [refreshing, setRefreshing] = useState(false);
    const [loadingMembers, setLoadingMembers] = useState({});

    // Load groups
    const loadGroups = async () => {
      setRefreshing(true);
      try {
        const res = await axios.get(`${API_BASE}/api/groups`);
        setGroups(res.data);
        // Load members for each group
        res.data.forEach(group => {
          loadGroupMembers(group.id);
        });
      } catch (err) {
        console.error('Error fetching groups:', err);
        Alert.alert('Error', 'Failed to load groups');
      } finally {
        setRefreshing(false);
      }
    };

    const loadGroupMembers = async (groupId) => {
      setLoadingMembers(prev => ({ ...prev, [groupId]: true }));
      try {
        const res = await axios.get(`${API_BASE}/api/groups/${groupId}/users`);
        setMembers(prev => ({ ...prev, [groupId]: res.data }));
      } catch (err) {
        console.error(`Error loading members for group ${groupId}:`, err);
      } finally {
        setLoadingMembers(prev => ({ ...prev, [groupId]: false }));
      }
    };

    const handleInviteUser = (groupId, groupName) => {
      navigation.navigate('GroupDetail', { groupId, groupName, openInvite: true });
    };

    // Initial load
    useEffect(() => {
      loadGroups();
    }, []);

    // Reload on focus
    useFocusEffect(
      useCallback(() => {
        loadGroups();
      }, [])
    );

    // Header button
    useLayoutEffect(() => {
      navigation.setOptions({
        headerTitle: 'Groups',
        headerRight: () => (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.invitesButton}
              onPress={() => navigation.navigate('GroupInvitations')}
            >
              <Text style={styles.invitesButtonText}>
                Invites{pendingInvitations?.length ? ` (${pendingInvitations.length})` : ''}
              </Text>
            </TouchableOpacity>
            <Button title="New" onPress={() => navigation.navigate('AddGroup')} />
          </View>
        ),
      });
    }, [navigation, pendingInvitations?.length]);

    // Loading state
    if (groups === null) {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" />
        </View>
      );
    }

    return (
      <FlatList
        data={groups}
        keyExtractor={(item, idx) => (item.id ? String(item.id) : String(idx))}
        refreshing={refreshing}
        onRefresh={loadGroups}
        ListEmptyComponent={() => (
          <Text style={styles.empty}>No groups yet.</Text>
        )}
        ListHeaderComponent={() => pendingInvitations?.length ? (
          <TouchableOpacity
            style={styles.inviteBanner}
            onPress={() => navigation.navigate('GroupInvitations')}
          >
            <Text style={styles.inviteBannerTitle}>
              You have {pendingInvitations.length} pending group invitation{pendingInvitations.length === 1 ? '' : 's'}
            </Text>
            <Text style={styles.inviteBannerText}>Open invitations to accept or decline them now.</Text>
          </TouchableOpacity>
        ) : null}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.item}
            onPress={() => navigation.navigate('GroupDetail', { groupId: item.id, groupName: item.name })}
          >
            <View style={styles.itemHeader}>
              <Text style={styles.title}>{item.name}</Text>
              <Text style={[styles.badge, !!item.isPrivate ? styles.badgePrivate : styles.badgePublic]}>
                {!!item.isPrivate ? 'Private' : 'Public'}
              </Text>
            </View>

            {loadingMembers[item.id] ? (
              <ActivityIndicator size="small" style={styles.memberLoading} />
            ) : (
              <Text style={styles.memberCount}>
                {(members[item.id] || []).length} member{(members[item.id] || []).length !== 1 ? 's' : ''}
              </Text>
            )}

            <View style={styles.actions}>
              <Button
                title="Invite"
                onPress={() => handleInviteUser(item.id, item.name)}
                color="#3b82f6"
              />
              <Button
                title="Manage"
                onPress={() => navigation.navigate('GroupDetail', { groupId: item.id, groupName: item.name })}
                color="#666"
              />
            </View>
          </TouchableOpacity>
        )}
      />
    );
  }

  const styles = StyleSheet.create({
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    empty: { textAlign: 'center', marginTop: 32, color: '#666' },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    invitesButton: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: '#EFF6FF',
      borderWidth: 1,
      borderColor: '#BFDBFE',
      marginRight: 8,
    },
    invitesButtonText: { color: '#1D4ED8', fontWeight: '700' },
    inviteBanner: {
      marginHorizontal: 16,
      marginTop: 16,
      marginBottom: 8,
      padding: 14,
      borderRadius: 12,
      backgroundColor: '#FFFBEB',
      borderWidth: 1,
      borderColor: '#FDE68A',
    },
    inviteBannerTitle: { fontWeight: '700', color: '#92400E', marginBottom: 4 },
    inviteBannerText: { color: '#92400E' },
    item: {
      padding: 16,
      borderBottomWidth: 1,
      borderColor: '#eee',
      backgroundColor: '#fff',
    },
    itemHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    title: {
      fontSize: 16,
      fontWeight: 'bold',
      flex: 1,
    },
    badge: {
      fontSize: 12,
      fontWeight: '600',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 4,
      overflow: 'hidden',
    },
    badgePublic: {
      backgroundColor: '#d1d5db',
      color: '#374151',
    },
    badgePrivate: {
      backgroundColor: '#dbeafe',
      color: '#1e40af',
    },
    memberCount: {
      color: '#6b7280',
      fontSize: 13,
      marginBottom: 12,
    },
    memberLoading: {
      marginBottom: 12,
    },
    actions: {
      flexDirection: 'row',
      gap: 8,
    },
  });
