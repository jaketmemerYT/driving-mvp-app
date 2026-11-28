import React, { useState, useContext, useEffect } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert, ActivityIndicator, ScrollView, TouchableOpacity } from 'react-native';
import axios from 'axios';
import { UserContext } from './UserContext';
import { API_BASE } from './config';

// Quick access profiles for demo purposes
const QUICK_ACCESS_PROFILES = [
  { email: 'dev1@driving-mvp.test', password: 'DevPass123!', label: 'Dev 1', type: 'dev' },
  { email: 'dev2@driving-mvp.test', password: 'DevPass123!', label: 'Dev 2', type: 'dev' },
  { email: 'demo1-dev1@driving-mvp.test', password: 'DemoPass123!', label: 'Alex Runner', type: 'demo' },
  { email: 'demo2-dev2@driving-mvp.test', password: 'DemoPass123!', label: 'Jordan Walker', type: 'demo' },
  { email: 'demo3-dev1@driving-mvp.test', password: 'DemoPass123!', label: 'Casey Driver', type: 'demo' },
];

function ProfileQuickSelect({ onSelectProfile, loading }) {
  return (
    <View style={styles.quickSelectContainer}>
      <Text style={styles.quickSelectLabel}>Quick Access</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.profileButtonRow}
      >
        {QUICK_ACCESS_PROFILES.map((profile) => (
          <TouchableOpacity
            key={profile.email}
            style={[
              styles.profileButton,
              profile.type === 'dev' ? styles.profileButtonDev : styles.profileButtonDemo,
            ]}
            onPress={() => onSelectProfile(profile)}
            disabled={loading}
          >
            <Text style={styles.profileButtonText}>{profile.label}</Text>
            <Text style={styles.profileButtonSubtext}>{profile.type}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

export default function Login({ navigation, route }) {
  const { login } = useContext(UserContext) || {};
  const prefilledEmail = route?.params?.email || '';

  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(!!prefilledEmail);

  const onLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing credentials', 'Please enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      await login(email.trim(), password);
      navigation.popToTop();
    } catch (e) {
      console.error('Login failed', e);
      Alert.alert('Sign in failed', e.response?.data?.error || e.message || 'Could not sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickSelect = async (profile) => {
    setLoading(true);
    try {
      await login(profile.email, profile.password);
      navigation.popToTop();
    } catch (e) {
      console.error('Login failed', e);
      Alert.alert('Sign in failed', e.response?.data?.error || e.message || 'Could not sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Driving MVP</Text>

      {!showManualEntry && (
        <>
          <ProfileQuickSelect onSelectProfile={handleQuickSelect} loading={loading} />
          <TouchableOpacity onPress={() => setShowManualEntry(true)}>
            <Text style={styles.toggleLink}>Or enter credentials manually</Text>
          </TouchableOpacity>
        </>
      )}

      {showManualEntry && (
        <View style={styles.formContainer}>
          <Text style={styles.formHeading}>Sign In</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            editable={!loading}
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry
            autoCapitalize="none"
            editable={!loading}
          />
          {loading ? (
            <ActivityIndicator size="large" />
          ) : (
            <Button title="Sign In" onPress={onLogin} />
          )}
          {!prefilledEmail && (
            <TouchableOpacity onPress={() => setShowManualEntry(false)}>
              <Text style={styles.toggleLink}>Use quick access instead</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={styles.footer}>
        <Text style={styles.footerText}>New here?</Text>
        <Text style={styles.link} onPress={() => navigation.navigate('AddUser')}>
          Create a profile
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 24,
    backgroundColor: '#fff',
    justifyContent: 'center',
    paddingBottom: 50,
  },
  heading: {
    fontSize: 32,
    fontWeight: '700',
    marginBottom: 32,
    textAlign: 'center',
    color: '#1f2937',
  },
  quickSelectContainer: {
    marginBottom: 32,
    paddingHorizontal: 0,
  },
  quickSelectLabel: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
    color: '#374151',
  },
  profileButtonRow: {
    gap: 12,
    paddingHorizontal: 0,
  },
  profileButton: {
    borderRadius: 12,
    padding: 16,
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  profileButtonDev: {
    backgroundColor: '#dbeafe',
    borderColor: '#3b82f6',
  },
  profileButtonDemo: {
    backgroundColor: '#d1d5db',
    borderColor: '#6b7280',
  },
  profileButtonText: {
    fontWeight: '600',
    fontSize: 14,
    color: '#1f2937',
    marginBottom: 4,
  },
  profileButtonSubtext: {
    fontSize: 12,
    color: '#6b7280',
  },
  formContainer: {
    marginBottom: 32,
  },
  formHeading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 16,
    textAlign: 'center',
    color: '#374151',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    backgroundColor: '#fff',
    fontSize: 16,
  },
  toggleLink: {
    color: '#2563EB',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 14,
  },
  footer: {
    marginTop: 24,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center'
  },
  footerText: {
    color: '#64748B',
    marginRight: 8
  },
  link: {
    color: '#2563EB',
    fontWeight: '600'
  },
});
