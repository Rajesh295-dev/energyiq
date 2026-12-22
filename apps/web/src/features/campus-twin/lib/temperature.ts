export type TemperatureUnit = 'F' | 'C';

const TEMP_UNIT_KEY = 'energyiq.prefs.tempUnit';

export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

export function formatTemp(celsius: number, unit: TemperatureUnit, decimals = 0): string {
  const val = unit === 'F' ? celsiusToFahrenheit(celsius) : celsius;
  return `${val.toFixed(decimals)}°${unit}`;
}

/**
 * Persists ONLY the display unit preference ('F' | 'C') locally.
 * Defaults to Fahrenheit ('F'); backend always stores and computes in Celsius.
 */
export function readTempUnitPref(): TemperatureUnit {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TEMP_UNIT_KEY);
      if (saved === 'C' || saved === 'F') return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'F';
}

export function writeTempUnitPref(unit: TemperatureUnit): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TEMP_UNIT_KEY, unit);
    }
  } catch {
    // Ignore storage access errors
  }
}
