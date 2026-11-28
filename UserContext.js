// UserContext.js
import React, { createContext, useState, useEffect } from 'react';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from './config';

const STORAGE_KEY = 'DRIVING_MVP_AUTH_TOKEN';
const apiBase = API_BASE;
axios.defaults.timeout = 10000;

export const UserContext = createContext({
  users: [],
  user: null,
  authToken: null,
  authLoading: true,
  pendingInvitations: [],
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  setUser: () => {},
  refreshUsers: () => {},
  refreshPendingInvitations: async () => {},
  updatePreferences: async () => {},
});

function isConnectivityError(err) {
  if (!err) return false;
  if (!err.response) return true;
  if (err.code === 'ECONNABORTED') return true;
  return false;
}

export function UserProvider({ children }) {
    const [users, setUsers] = useState(null);
  const [user, setUserState] = useState(null);
  const [authToken, setAuthToken] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [pendingInvitations, setPendingInvitations] = useState(null);
  const [backendError, setBackendError] = useState(null);
  const [backendStatus, setBackendStatus] = useState('idle');

  const setUser = u => {
    if (!u) return setUserState(null);
    setUserState({ ...u, preferences: u.preferences || {} });
  };

  const setToken = async token => {
    if (token) {
      axios.defaults.headers.common.Authorization = `Bearer ${token}`;
      await AsyncStorage.setItem(STORAGE_KEY, token);
    } else {
      delete axios.defaults.headers.common.Authorization;
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
    setAuthToken(token);
  };

  const setBackendOffline = (err) => {
    const message = err?.response?.data?.error || err?.message || 'Unable to reach backend.';
    console.warn('[UserContext] backend offline:', message, err?.code || 'no-code');
    setBackendError(message);
    setBackendStatus('offline');
  };

  const setBackendHealthy = () => {
    setBackendError(null);
    setBackendStatus('healthy');
  };

  const restoreSession = async () => {
    try {
      const savedToken = await AsyncStorage.getItem(STORAGE_KEY);
      if (savedToken) {
        axios.defaults.headers.common.Authorization = `Bearer ${savedToken}`;
        const res = await axios.get(`${apiBase}/api/auth/me`, { timeout: 10000 });
        await setToken(savedToken);
        setUser(res.data);
      }
    } catch (err) {
      if (isConnectivityError(err)) {
        setBackendOffline(err);
      }
      await setToken(null);
      setUser(null);
    }
  };

  const refreshUsers = async () => {
    try {
      const res = await axios.get(`${apiBase}/api/users`);
      setUsers(Array.isArray(res.data) ? res.data : []);
      setBackendHealthy();
    } catch (err) {
      if (isConnectivityError(err)) {
        setBackendOffline(err);
      }
      setUsers([]);
    }
  };

  const refreshPendingInvitations = async (tokenOverride = authToken) => {
    if (!tokenOverride) {
      setPendingInvitations([]);
      return [];
    }

    try {
      const res = await axios.get(`${apiBase}/api/invitations`, {
        headers: { Authorization: `Bearer ${tokenOverride}` },
      });
      const invites = Array.isArray(res.data) ? res.data : [];
      setPendingInvitations(invites);
      return invites;
    } catch (err) {
      if (isConnectivityError(err)) {
        setBackendOffline(err);
      } else {
        console.error('[UserContext] failed to refresh invitations:', err);
      }
      setPendingInvitations([]);
      return [];
    }
  };

  const login = async (email, password) => {
    const res = await axios.post(`${apiBase}/api/auth/login`, { email, password });
    await setToken(res.data.token);
    setUser(res.data.user);
    await refreshUsers();
    await refreshPendingInvitations(res.data.token);
    return res.data.user;
  };

  const register = async (name, email, password) => {
    const res = await axios.post(`${apiBase}/api/auth/register`, { name, email, password });
    await setToken(res.data.token);
    setUser(res.data.user);
    await refreshUsers();
    await refreshPendingInvitations(res.data.token);
    return res.data.user;
  };

  const logout = async () => {
    await setToken(null);
    setUser(null);
    setPendingInvitations([]);
  };

  const updatePreferences = async prefsUpdate => {
    if (!user) return;
    const updated = {
      ...user,
      preferences: {
        ...(user.preferences || {}),
        ...prefsUpdate,
      },
    };
    setUser(updated);

    try {
      const res = await axios.patch(
        `${apiBase}/api/users/${user.id}/preferences`,
        { preferences: updated.preferences }
      );
      setUser(res.data);
    } catch (err) {
      console.error('Failed to save preferences:', err);
    }
  };

  const initializeApp = async () => {
    setAuthLoading(true);
    setBackendError(null);
    setBackendStatus('checking');

    await Promise.allSettled([restoreSession(), refreshUsers()]);
    setAuthLoading(false);
  };

  const retryStartup = async () => {
    await initializeApp();
  };

  useEffect(() => {
    initializeApp();
  }, []);

  return (
    <UserContext.Provider
      value={{
        users,
        user,
        authToken,
        authLoading,
        backendError,
        backendStatus,
        pendingInvitations,
        login,
        register,
        logout,
        setUser,
        refreshUsers,
        refreshPendingInvitations,
        retryStartup,
        updatePreferences,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}
