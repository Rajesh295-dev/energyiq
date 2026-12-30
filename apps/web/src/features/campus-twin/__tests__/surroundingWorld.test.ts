import { describe, expect, it } from 'vitest';
import {
  buildDistantWoodland,
  buildLakeShorelineDetails,
  buildSuburbanHouses,
  LAKE_CENTER,
  LAKE_WATER_Y,
  lakeNormalizedDist,
  PUBLIC_ROAD_Z,
  sampleWorldElevation,
  WORLD_BASE_Y,
  WORLD_HALF_EXTENT,
} from '../scene/surroundingWorldData';

describe('extended surrounding decorative landscape', () => {
  it('extends terrain well beyond maximum reachable camera distance and keeps campus strictly flat', () => {
    expect(WORLD_HALF_EXTENT).toBeGreaterThanOrEqual(800);
    for (const [x, z] of [
      [0, 0],
      [-50, -30],
      [45, 25],
      [0, 52],
      [-68, 30],
    ]) {
      expect(sampleWorldElevation(x, z)).toBeCloseTo(WORLD_BASE_Y, 4);
    }
    expect(sampleWorldElevation(0, 95)).toBeCloseTo(WORLD_BASE_Y, 4);
    expect(sampleWorldElevation(-200, PUBLIC_ROAD_Z)).toBeCloseTo(WORLD_BASE_Y, 4);
    expect(sampleWorldElevation(200, PUBLIC_ROAD_Z)).toBeCloseTo(WORLD_BASE_Y, 4);

    // Distant rolling hills rise naturally in all cardinal directions
    expect(sampleWorldElevation(0, -480)).toBeGreaterThan(18);
    expect(sampleWorldElevation(520, -40)).toBeGreaterThan(10);
    expect(sampleWorldElevation(-520, 0)).toBeGreaterThan(12);
    expect(sampleWorldElevation(0, 420)).toBeGreaterThan(8);
  });

  it('places the irregular natural lake far east behind woodland buffer', () => {
    expect(LAKE_CENTER.x).toBeGreaterThanOrEqual(300);
    expect(sampleWorldElevation(LAKE_CENTER.x, LAKE_CENTER.z)).toBeLessThan(LAKE_WATER_Y - 1.5);
    expect(lakeNormalizedDist(0, 0)).toBeGreaterThan(4.5);
    expect(lakeNormalizedDist(85, -12)).toBeGreaterThan(2.5); // far clear of campus east woodland
    const { reeds, rocks } = buildLakeShorelineDetails();
    expect(reeds.length).toBeGreaterThan(80);
    expect(rocks.length).toBeGreaterThan(30);
  });

  it('places varied suburban houses 3-4x farther west behind a substantial woodland buffer', () => {
    const houses = buildSuburbanHouses();
    expect(houses.length).toBeGreaterThanOrEqual(18);
    expect(houses.some((h) => h.roofKind === 'gable')).toBe(true);
    expect(houses.some((h) => h.roofKind === 'hip')).toBe(true);
    const archetypes = new Set(houses.map((h) => h.archetype));
    expect(archetypes.size).toBeGreaterThanOrEqual(3);
    for (const h of houses) {
      expect(h.x).toBeLessThan(-275); // >205m west of campus loop road behind dense woodland buffer
      expect(h.z).toBeLessThan(PUBLIC_ROAD_Z - 12);
    }

    const trees = buildDistantWoodland(houses);
    expect(trees.length).toBeGreaterThan(600);
    for (const t of trees) {
      expect(lakeNormalizedDist(t.x, t.z)).toBeGreaterThanOrEqual(1.08);
      const insideCampus = t.x > -98 && t.x < 92 && t.z > -104 && t.z < 60;
      expect(insideCampus).toBe(false);
    }
  });
});
