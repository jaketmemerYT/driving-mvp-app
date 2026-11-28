// Contact.js
import React, { useContext } from 'react';
import { View, Text, StyleSheet, Button, TouchableOpacity } from 'react-native';
import { UserContext } from './UserContext';

export default function Contact({ navigation }) {
  const { user, pendingInvitations } = useContext(UserContext);
  const inviteCount = pendingInvitations?.length || 0;

  return (
    <View style={styles.container}>
      {inviteCount > 0 ? (
        <TouchableOpacity
          style={styles.inviteBanner}
          onPress={() => navigation.navigate('GroupInvitations')}
          activeOpacity={0.85}
        >
          <Text style={styles.inviteBannerTitle}>
            You have {inviteCount} pending group invitation{inviteCount === 1 ? '' : 's'}
          </Text>
          <Text style={styles.inviteBannerText}>
            Review invites to accept or decline them.
          </Text>
        </TouchableOpacity>
      ) : null}

      <Text style={styles.label}>Name:</Text>
      <Text style={styles.value}>{user?.name || '—'}</Text>

      <Text style={styles.label}>Email:</Text>
      <Text style={styles.value}>{user?.email || '—'}</Text>

      {user?.role === 'admin' ? (
        <View style={styles.adminButton}>
          <Button title="Open Admin Panel" onPress={() => navigation.navigate('AdminPanel')} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  label: {
    fontWeight: '600',
    marginTop: 12,
  },
  value: {
    fontSize: 16,
    marginTop: 4,
    color: '#333',
  },
  adminButton: {
    marginTop: 24,
  },
  inviteBanner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
  },
  inviteBannerTitle: {
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 4,
  },
  inviteBannerText: {
    color: '#92400E',
  },
});
