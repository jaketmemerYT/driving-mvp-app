// AddUser.js
import React, { useEffect, useState, useLayoutEffect, useContext } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import axios from 'axios';
import { API_BASE } from './config';
import { UserContext } from './UserContext';

export default function AddUser({ route, navigation }) {
  const editId = route?.params?.userId || null;
  const isEdit = !!editId;

  const { user, setUser, register, refreshUsers } = useContext(UserContext) || {};

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(isEdit);

  useLayoutEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Edit Profile' : 'New Profile' });
  }, [navigation, isEdit]);

  useEffect(() => {
    let active = true;
    if (!isEdit) return;
    (async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/users/${editId}`);
        if (!active) return;
        setName(res.data?.name || '');
        setEmail(res.data?.email || '');
      } catch (e) {
        console.error(e);
        Alert.alert('Error', 'Could not load user.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [isEdit, editId]);

  const onSave = async () => {
    const payload = { name: name.trim(), email: email.trim() || undefined };
    if (!payload.name) {
      Alert.alert('Name required', 'Please enter a name.');
      return;
    }

    if (!isEdit) {
      if (!password || password.length < 6) {
        Alert.alert('Password required', 'Please enter a password of at least 6 characters.');
        return;
      }
      if (password !== confirm) {
        Alert.alert('Passwords do not match', 'Please make sure both password fields match.');
        return;
      }
    }

    try {
      if (isEdit) {
        const res = await axios.put(`${API_BASE}/api/users/${editId}`, {
          ...payload,
          ...(password ? { password } : {})
        });
        if (user?.id === editId) setUser?.(res.data);
        await refreshUsers?.();
        navigation.goBack();
      } else {
        const created = await register?.(payload.name, payload.email, password);
        if (created) {
          setUser?.(created);
          await refreshUsers?.();
          navigation.popToTop();
        }
      }
    } catch (e) {
      console.error(e);
      Alert.alert('Error', e.response?.data?.error || (isEdit ? 'Could not save changes.' : 'Could not create profile.'));
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" /></View>;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Display Name</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="e.g., Alex Rider"
        autoCapitalize="words"
      />

      <Text style={styles.label}>Email</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="alex@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <Text style={styles.label}>{isEdit ? 'New Password (optional)' : 'Password'}</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        placeholder="••••••••"
        secureTextEntry
        autoCapitalize="none"
      />

      {!isEdit ? (
        <>
          <Text style={styles.label}>Confirm Password</Text>
          <TextInput
            style={styles.input}
            value={confirm}
            onChangeText={setConfirm}
            placeholder="••••••••"
            secureTextEntry
            autoCapitalize="none"
          />
        </>
      ) : null}

      <Button title={isEdit ? 'Save Changes' : 'Create Profile'} onPress={onSave} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontWeight: '600', marginTop: 16, marginBottom: 8 },
  input: {
    borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10,
    backgroundColor: '#fff',
  },
});
