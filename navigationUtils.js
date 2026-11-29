import { Linking, Platform } from 'react-native';

export async function openExternalMapToCoordinate(latitude, longitude, label = 'Destination') {
  if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
    throw new Error('Invalid destination coordinates');
  }

  const lat = Number(latitude);
  const lon = Number(longitude);
  const encoded = encodeURIComponent(label || 'Destination');

  const candidates =
    Platform.OS === 'ios'
      ? [
          `maps://?daddr=${lat},${lon}&q=${encoded}`,
          `http://maps.apple.com/?daddr=${lat},${lon}&q=${encoded}`,
        ]
      : [
          `google.navigation:q=${lat},${lon}`,
          `geo:${lat},${lon}?q=${lat},${lon}(${encoded})`,
          `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
        ];

  for (const url of candidates) {
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        return true;
      }
    } catch {}
  }

  throw new Error('No navigation app is available to open this destination.');
}
