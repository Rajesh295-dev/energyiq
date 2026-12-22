import { describe, expect, it } from 'vitest';
import { resolveSeasonVisuals } from '../environment/seasons';
import { buildRoadNetwork } from '../scene/roadNetwork';
import {
  buildCampusTrees,
  buildFallLeafLitter,
  buildSpringFlowerbeds,
  CROSSWALK_EXCLUSION_ZONES,
  createRoadSampler,
  isInsideAnyZone,
  resolveTreeFoliageState,
} from '../scene/vegetation/treeSpecs';

describe('4-season procedural vegetation architecture', () => {
  const trees = buildCampusTrees();
  const roadSampler = createRoadSampler(buildRoadNetwork());

  it('maintains deterministic tree identities, positions, and all 3 categories across seasons', () => {
    const again = buildCampusTrees();
    expect(trees.length).toBe(again.length);
    expect(trees.map((t) => [t.id, t.x, t.z, t.species])).toEqual(
      again.map((t) => [t.id, t.x, t.z, t.species]),
    );
    expect(trees.some((t) => t.species === 'oak')).toBe(true);
    expect(trees.some((t) => t.species === 'maple')).toBe(true);
    expect(trees.some((t) => t.species === 'elm')).toBe(true);
    expect(trees.some((t) => t.species === 'cherry')).toBe(true);
    expect(trees.some((t) => t.species === 'dogwood')).toBe(true);
    expect(trees.some((t) => t.species === 'conifer')).toBe(true);
  });

  it('renders zero deciduous or flowering foliage in Winter while keeping evergreens green', () => {
    for (const t of trees) {
      const state = resolveTreeFoliageState(t, 'WINTER', 356);
      if (t.category === 'evergreen') {
        expect(state.visible).toBe(true);
        expect(state.clusterFraction).toBe(1);
      } else {
        expect(state.visible).toBe(false);
        expect(state.clusterFraction).toBe(0);
      }
    }
    const sunnyWinter = resolveSeasonVisuals('WINTER', 'CLEAR');
    expect(sunnyWinter.snowCap).toBe(false);
    expect(sunnyWinter.flowerColors).toBeNull();
    expect(sunnyWinter.blossomPinkPalette).toBeNull();
    expect(sunnyWinter.fallenLeafColors).toBeNull();

    const snowyWinter = resolveSeasonVisuals('WINTER', 'SNOW');
    expect(snowyWinter.snowCap).toBe(true);
  });

  it('removes blossoms & flowers in Summer and provides distinct pink/white blooms in Spring', () => {
    const spring = resolveSeasonVisuals('SPRING', 'CLEAR');
    expect(spring.blossomPinkPalette?.length).toBeGreaterThan(0);
    expect(spring.blossomWhitePalette?.length).toBeGreaterThan(0);
    expect(spring.flowerColors?.length).toBeGreaterThan(0);
    expect(buildSpringFlowerbeds().length).toBeGreaterThan(100);

    const summer = resolveSeasonVisuals('SUMMER', 'CLEAR');
    expect(summer.blossomPinkPalette).toBeNull();
    expect(summer.blossomWhitePalette).toBeNull();
    expect(summer.flowerColors).toBeNull();
    for (const t of trees) {
      const state = resolveTreeFoliageState(t, 'SUMMER', 172);
      expect(state.isBlossom).toBe(false);
      expect(state.clusterFraction).toBe(1);
    }
  });

  it('includes full, thinning, sparse, and completely bare deciduous trees plus non-crosswalk leaf litter in Fall', () => {
    const dec = trees.filter((t) => t.category !== 'evergreen');
    const stages = new Set(dec.map((t) => resolveTreeFoliageState(t, 'FALL', 266).fallStage));
    expect(stages.has('green_gold')).toBe(true);
    expect(stages.has('peak_color')).toBe(true);
    expect(stages.has('thinning')).toBe(true);
    expect(stages.has('sparse')).toBe(true);
    expect(stages.has('bare')).toBe(true);

    const litter = buildFallLeafLitter(trees, roadSampler);
    expect(litter.patches.length).toBeGreaterThan(40);
    expect(litter.leaves.length).toBeGreaterThan(500);
    // Crosswalks must stay clear of leaf litter
    for (const lf of litter.leaves) {
      expect(isInsideAnyZone(lf.x, lf.z, CROSSWALK_EXCLUSION_ZONES, 0.5)).toBe(false);
    }
    for (const p of litter.patches) {
      expect(isInsideAnyZone(p.x, p.z, CROSSWALK_EXCLUSION_ZONES, 0.5)).toBe(false);
    }
  });
});
