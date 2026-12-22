import { describe, expect, it } from 'vitest';
import { computeClockHandAngles } from '../lib/clockHands';

function normalizeAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

describe('computeClockHandAngles (Administration Hall clock tower)', () => {
  it('points both hands straight up (12:00 / 00:00) at 0 and 720 minutes', () => {
    for (const mins of [0, 720, 1440]) {
      const a = computeClockHandAngles(mins);
      expect(normalizeAngleRad(a.hourAngleRad)).toBeCloseTo(0, 6);
      expect(normalizeAngleRad(a.minuteAngleRad)).toBeCloseTo(0, 6);
    }
  });

  it('places minute hand at 9 and hour hand between 1 and 2 at 13:45 (825 min)', () => {
    const a = computeClockHandAngles(13 * 60 + 45);
    // 9 o'clock is +pi/2 around +Z
    expect(normalizeAngleRad(a.minuteAngleRad)).toBeCloseTo(Math.PI / 2, 6);
    // 1:45 is 1.75 / 12 of a clockwise circle (-52.5 deg)
    expect(a.hours12).toBeCloseTo(1.75, 6);
    expect(a.hourAngleRad).toBeCloseTo(-(1.75 / 12) * Math.PI * 2, 6);
    // Strictly between 1 o'clock (-30 deg) and 2 o'clock (-60 deg)
    expect(a.hourAngleRad).toBeLessThan(-Math.PI / 6);
    expect(a.hourAngleRad).toBeGreaterThan(-Math.PI / 3);
  });

  it('computes exact angles for acceptance checkpoints 10:15 and 16:45', () => {
    const morning = computeClockHandAngles(10 * 60 + 15);
    // Minute at 3 o'clock (-pi/2); hour just past 10 toward 11 (-307.5 deg)
    expect(morning.minuteAngleRad).toBeCloseTo(-Math.PI / 2, 6);
    expect(morning.hours12).toBeCloseTo(10.25, 6);
    expect(morning.hourAngleRad).toBeCloseTo(-(10.25 / 12) * Math.PI * 2, 6);

    const afternoon = computeClockHandAngles(16 * 60 + 45);
    // Minute at 9 o'clock (-1.5pi === +pi/2); hour between 4 and 5 (-142.5 deg)
    expect(normalizeAngleRad(afternoon.minuteAngleRad)).toBeCloseTo(Math.PI / 2, 6);
    expect(afternoon.hours12).toBeCloseTo(4.75, 6);
    expect(afternoon.hourAngleRad).toBeCloseTo(-(4.75 / 12) * Math.PI * 2, 6);
  });

  it('wraps negative or >1440 minute values safely', () => {
    expect(computeClockHandAngles(-15).normalizedMinutes).toBe(1425);
    expect(computeClockHandAngles(1500).normalizedMinutes).toBe(60);
  });
});
