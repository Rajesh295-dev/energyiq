/**
 * Pure helper converting authoritative campus simulation minutes (0..1439)
 * into clockwise clock-hand angles around a +Z-facing Three.js clock dial.
 *
 * Right-handed +Z rotation:
 *   0 rad    -> 12 o'clock (+Y)
 *  -pi/2 rad ->  3 o'clock (+X)
 *  -pi rad   ->  6 o'clock (-Y)
 *  +pi/2 rad ->  9 o'clock (-X)
 */
export interface ClockHandAngles {
  normalizedMinutes: number;
  hours12: number;
  minutes: number;
  hourAngleRad: number;
  minuteAngleRad: number;
}

export function computeClockHandAngles(timeOfDayMinutes: number): ClockHandAngles {
  const safe = Number.isFinite(timeOfDayMinutes) ? timeOfDayMinutes : 720;
  const normalizedMinutes = ((safe % 1440) + 1440) % 1440;
  const minutes = normalizedMinutes % 60;
  const hours12 = (normalizedMinutes / 60) % 12;

  return {
    normalizedMinutes,
    hours12,
    minutes,
    hourAngleRad: -(hours12 / 12) * Math.PI * 2,
    minuteAngleRad: -(minutes / 60) * Math.PI * 2,
  };
}
