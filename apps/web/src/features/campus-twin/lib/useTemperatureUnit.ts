import { useCallback, useEffect, useState } from 'react';
import { readTempUnitPref, writeTempUnitPref, type TemperatureUnit } from './temperature';

const EVENT_NAME = 'energyiq:temp-unit-change';

export function useTemperatureUnit(): [TemperatureUnit, (next: TemperatureUnit) => void] {
  const [unit, setUnitState] = useState<TemperatureUnit>(() => readTempUnitPref());

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<TemperatureUnit>;
      if (custom.detail === 'F' || custom.detail === 'C') {
        setUnitState(custom.detail);
      }
    };
    window.addEventListener(EVENT_NAME, handler);
    return () => window.removeEventListener(EVENT_NAME, handler);
  }, []);

  const setUnit = useCallback((next: TemperatureUnit) => {
    writeTempUnitPref(next);
    setUnitState(next);
    window.dispatchEvent(new CustomEvent<TemperatureUnit>(EVENT_NAME, { detail: next }));
  }, []);

  return [unit, setUnit];
}
