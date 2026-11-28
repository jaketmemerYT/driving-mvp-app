import React, { useContext, useEffect, useState } from 'react';
import { View, Text, Button, StyleSheet, FlatList, Alert } from 'react-native';
import axios from 'axios';
import { API_BASE } from './config';
import { UserContext } from './UserContext';

export default function AdminUsers({ navigation }) {
  const { user } = useContext(UserContext);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    navigation.setOptions({ title: 'User Roles' });
  }, [navigation]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/users`);
        if (!active) return;
        setUsers(res.data || []);
      } catch (err) {
        console.error(err);
        Alert.alert('Error', 'Failed to load users.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const updateRole = async (uid, newRole) => {
    try {
      await axios.patch(`${API_BASE}/api/admin/users/${uid}/role`, { role: newRole });
      setUsers((prev) => prev.map((u) => (u.id === uid ? { ...u, role: newRole } : u)));
      if (uid === user.id) {
        Alert.alert('Role changed', 'Your role has been updated. Please sign in again if needed.');
      }
    } catch (err) {
      console.error(err);
      Alert.alert('Update failed', err?.response?.data?.error || 'Unable to update role.');
    }
  };

  const renderUser = ({ item }) => {
    const isSelf = item.id === user.id;
    const canChange = user.role === 'admin' && !isSelf;
    return (
      <View style={styles.row}>
        <View style={styles.main}>
          <Text style={styles.userName}>{item.name}</Text>
          <Text style={styles.userMeta}>{item.email || 'No email'}</Text>
          <Text style={styles.roleBadge}>{item.role || 'user'}</Text>
          {isSelf ? <Text style={styles.selfTag}>You</Text> : null}
        </View>
        {canChange ? (
          <Button
            title={item.role === 'admin' ? 'Demote' : 'Promote'}
            onPress={() => updateRole(item.id, item.role === 'admin' ? 'user' : 'admin')}
          />
        ) : null}
      </View>
    );
  };

  if (!user?.role || user.role !== 'admin') {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Administrator access required.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Manage user roles</Text>
      <Text style={styles.subtitle}>Promote or demote users. You cannot change your own role here.</Text>
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={renderUser}
        refreshing={loading}
        onRefresh={() => {
          setLoading(true);
          axios.get(`${API_BASE}/api/users`).then((res) => setUsers(res.data || [])).catch((err) => {
            console.error(err);
            Alert.alert('Error', 'Unable to refresh users.');
          }).finally(() => setLoading(false));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 16 },
  header: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  subtitle: { color: '#555', marginBottom: 20 },
  row: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 12,
    backgroundColor: '#FAFAFA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  main: { flex: 1, marginRight: 12 },
  userName: { fontSize: 16, fontWeight: '600' },
  userMeta: { color: '#555', marginTop: 4 },
  roleBadge: { marginTop: 8, color: '#0F172A', fontWeight: '700' },
  selfTag: { marginTop: 4, color: '#2563EB' },
  message: { marginTop: 24, color: '#d00', textAlign: 'center', fontSize: 16 },
});
