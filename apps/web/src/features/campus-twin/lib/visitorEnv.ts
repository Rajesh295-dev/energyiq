import type { SyncEnvironmentRequest } from '../../../types/api';

export function detectBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.trim().length > 0 ? tz : 'America/New_York';
  } catch {
    return 'America/New_York';
  }
}

export function currentMinutesInTimezone(timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return hh * 60 + mm;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

export type GeoResult =
  | { status: 'granted'; latitudeDeg: number; longitudeDeg: number }
  | { status: 'denied'; message: string }
  | { status: 'unavailable'; message: string };

/**
 * Optional approximate location request (low accuracy, rounded to 0.1 deg / ~11 km).
 * Never stores precise coordinates in storage or blocks app usage if denied.
 */
export function requestApproxLocation(): Promise<GeoResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      status: 'unavailable',
      message: 'Geolocation is unavailable in this browser. Pick a city instead.',
    });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 10) / 10;
        const lon = Math.round(pos.coords.longitude * 10) / 10;
        resolve({ status: 'granted', latitudeDeg: lat, longitudeDeg: lon });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            status: 'denied',
            message: 'Location permission denied. Using your browser timezone (pick a city for live weather).',
          });
        } else {
          resolve({
            status: 'unavailable',
            message: 'Could not determine approximate location. Using your browser timezone.',
          });
        }
      },
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 6_000 },
    );
  });
}

export function buildDefaultSyncPayload(cityId?: string | null, approx?: { lat: number; lon: number } | null): SyncEnvironmentRequest {
  const timezone = detectBrowserTimezone();
  if (cityId) {
    return { cityId, timezone, useLiveWeather: true };
  }
  if (approx) {
    return {
      timezone,
      latitudeDeg: approx.lat,
      longitudeDeg: approx.lon,
      locationLabel: 'Your approximate area',
      useLiveWeather: true,
    };
  }
  return { timezone, useLiveWeather: true };
}
