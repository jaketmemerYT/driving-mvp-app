// GroupDetail.js
import React, { useState, useEffect, useLayoutEffect, useContext } from 'react';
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
  TextInput,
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
      const [groupRes, membersRes, usersRes] = await Promise.all([
        axios.get(`${API_BASE}/api/groups/${groupId}`),
        axios.get(`${API_BASE}/api/groups/${groupId}/users`),
        axios.get(`${API_BASE}/api/users`),
      ]);
      setGroup(groupRes.data);
      setMembers(membersRes.data);
      setAllUsers(usersRes.data);
    } catch (err) {
      console.error('Error loading group:', err);
      Alert.alert('Error', 'Failed to load group details');
    } finally {
      setLoading(false);
    }
  };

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
