import React, { useContext, useEffect, useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert, ScrollView } from 'react-native';
import axios from 'axios';
import { API_BASE } from './config';
import { UserContext } from './UserContext';

export default function AdminSettings({ navigation }) {
  const { user } = useContext(UserContext);
  const [numbers, setNumbers] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    navigation.setOptions({ title: 'SMS Targets' });
  }, [navigation]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await axios.get(`${API_BASE}/api/admin/settings`);
        if (!active) return;
        setNumbers((res.data.smsNotifyNumbers || []).join(', '));
      } catch (err) {
        console.error(err);
        Alert.alert('Error', 'Failed to load SMS targets.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const onSave = async () => {
    try {
      const smsNotifyNumbers = numbers
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      await axios.patch(`${API_BASE}/api/admin/settings`, { smsNotifyNumbers });
      Alert.alert('Saved', 'SMS target list updated.');
    } catch (err) {
      console.error(err);
      Alert.alert('Save failed', err?.response?.data?.error || 'Unable to save SMS targets.');
    }
  };

  if (!user?.role || user.role !== 'admin') {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Administrator access required.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.label}>Notification Phone Numbers</Text>
      <Text style={styles.instructions}>Enter one or more comma-separated numbers, for example +15551234567.</Text>
      <TextInput
        style={styles.input}
        value={numbers}
        onChangeText={setNumbers}
        placeholder="+15551234567, +15557654321"
        autoCapitalize="none"
        editable={!loading}
        multiline
      />
      <Button title="Save SMS Targets" onPress={onSave} disabled={loading} />
      <Text style={styles.note}>
        These numbers are used by the backend to send SMS alerts. If the list is empty, alerts will not be dispatched.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 16, backgroundColor: '#fff' },
  label: { fontWeight: '700', fontSize: 16, marginBottom: 8 },
  instructions: { color: '#555', marginBottom: 12 },
  input: {
    borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
    padding: 12, minHeight: 100, textAlignVertical: 'top', marginBottom: 20,
  },
  message: { marginTop: 24, color: '#d00', textAlign: 'center', fontSize: 16 },
  note: { marginTop: 16, color: '#444', fontSize: 13, lineHeight: 20 },
});
