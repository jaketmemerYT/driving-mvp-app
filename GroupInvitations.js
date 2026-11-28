// GroupInvitations.js
import React, { useState, useEffect, useContext } from 'react';
import {
  View,
  Text,
  FlatList,
  Button,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
} from 'react-native';
import axios from 'axios';
import { API_BASE } from './config';
import { UserContext } from './UserContext';

export default function GroupInvitations({ navigation }) {
  const { user, authToken, pendingInvitations, refreshPendingInvitations } = useContext(UserContext);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState({});

  useEffect(() => {
    loadInvitations();
    // Refresh every 10 seconds
    const interval = setInterval(loadInvitations, 10000);
    return () => clearInterval(interval);
  }, [authToken]);

  const loadInvitations = async () => {
    if (!authToken) {
      setLoading(false);
      return;
    }

    try {
      await refreshPendingInvitations(authToken);
    } catch (err) {
      console.error('Error loading invitations:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = async (invitationId, groupName) => {
    setActionInProgress(prev => ({ ...prev, [invitationId]: true }));
    try {
      await axios.post(
        `${API_BASE}/api/invitations/${invitationId}/accept`,
        {},
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      Alert.alert('Success', `You've joined ${groupName}!`);
      await refreshPendingInvitations(authToken);
    } catch (err) {
      console.error('Error accepting invitation:', err);
      Alert.alert('Error', 'Failed to accept invitation');
    } finally {
      setActionInProgress(prev => ({ ...prev, [invitationId]: false }));
    }
  };

  const handleDecline = async (invitationId) => {
    setActionInProgress(prev => ({ ...prev, [invitationId]: true }));
    try {
      await axios.post(
        `${API_BASE}/api/invitations/${invitationId}/decline`,
        {},
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      Alert.alert('Success', 'Invitation declined');
      await refreshPendingInvitations(authToken);
    } catch (err) {
      console.error('Error declining invitation:', err);
      Alert.alert('Error', 'Failed to decline invitation');
    } finally {
      setActionInProgress(prev => ({ ...prev, [invitationId]: false }));
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const invitations = pendingInvitations || [];

  if (!invitations || invitations.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>📬</Text>
        <Text style={styles.emptyText}>No pending invitations</Text>
        <Text style={styles.emptySubtext}>
          You'll see group invitations here when someone adds you to their group.
        </Text>
      </View>
    );
  }

  return (
    <FlatList
      data={invitations}
      keyExtractor={item => item.id}
      contentContainerStyle={styles.container}
      refreshing={false}
      onRefresh={loadInvitations}
      ListHeaderComponent={() => (
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Group Invitations</Text>
          <Text style={styles.headerSubtitle}>
            {invitations.length} pending {invitations.length === 1 ? 'invitation' : 'invitations'}
          </Text>
        </View>
      )}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <View style={styles.cardContent}>
            <View style={styles.cardHeader}>
              <Text style={styles.groupName}>{item.groupName}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>Pending</Text>
              </View>
            </View>
            <Text style={styles.inviteFrom}>
              You’ve been invited by {item.fromUserName} to {item.groupName}!
            </Text>
            <Text style={styles.timestamp}>
              {new Date(item.timestamp).toLocaleDateString()}
            </Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.button, styles.declineButton]}
              onPress={() => handleDecline(item.id)}
              disabled={actionInProgress[item.id]}
            >
              <Text style={styles.declineButtonText}>
                {actionInProgress[item.id] ? 'Processing...' : 'Decline'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.acceptButton]}
              onPress={() => handleAccept(item.id, item.groupName)}
              disabled={actionInProgress[item.id]}
            >
              <Text style={styles.acceptButtonText}>
                {actionInProgress[item.id] ? 'Processing...' : 'Accept'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  container: {
    padding: 16,
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#6b7280',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtext: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  cardContent: {
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    flex: 1,
  },
  badge: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
  },
  inviteFrom: {
    fontSize: 14,
    color: '#4b5563',
    marginBottom: 4,
  },
  timestamp: {
    fontSize: 12,
    color: '#9ca3af',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  declineButton: {
    backgroundColor: '#f3f4f6',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  declineButtonText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 14,
  },
  acceptButton: {
    backgroundColor: '#3b82f6',
  },
  acceptButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});
