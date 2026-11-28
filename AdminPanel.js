import React, { useContext } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { UserContext } from './UserContext';

export default function AdminPanel({ navigation }) {
  const { user } = useContext(UserContext);

  if (user?.role !== 'admin') {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Administrator access is required to use this section.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Administrator Tools</Text>
      <Text style={styles.subtitle}>Use the controls below to manage SMS targets and user roles.</Text>
      <View style={styles.buttonGroup}>
        <Button title="Manage SMS Targets" onPress={() => navigation.navigate('AdminSettings')} />
      </View>
      <View style={styles.buttonGroup}>
        <Button title="Manage User Roles" onPress={() => navigation.navigate('AdminUsers')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 12 },
  subtitle: { fontSize: 16, color: '#555', marginBottom: 24 },
  buttonGroup: { marginBottom: 16 },
  message: { fontSize: 16, color: '#d00', textAlign: 'center', marginTop: 40 },
});
