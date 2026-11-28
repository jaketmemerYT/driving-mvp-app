// config.js
import { Platform } from 'react-native';
import { resolveApiBase } from './config-utils';

let extraApi = null;
try {
  const Constants = require('expo-constants');
  extraApi = Constants?.expoConfig?.extra?.API_BASE || Constants?.manifest?.extra?.API_BASE;
} catch (err) {
  console.info('expo-constants not available; using local API config fallback.');
  extraApi = null;
}

export const API_BASE = resolveApiBase({
  raw: process.env.EXPO_PUBLIC_API_BASE || extraApi,
  platform: Platform.OS,
});

// ---- Map tiles (MapTiler) ----
export const USE_MAP_TILES       = true;
export const MAPTILER_STYLE      = 'streets-v2'; // 'streets-v2', 'outdoor-v2', 'satellite', etc.
export const MAPTILER_TILE_SIZE  = 256;          // 256 works everywhere with UrlTile
export const MAPTILER_MAX_Z      = 19;
export const MAPTILER_KEY        = process.env.EXPO_PUBLIC_MAPTILER_KEY || '';

// IMPORTANT: keep this EXACT shape (no /tiles, no @2x)
export const MAPTILER_TILE_URL_TEMPLATE =
  'https://api.maptiler.com/maps/{style}/{z}/{x}/{y}.png?key={key}';
