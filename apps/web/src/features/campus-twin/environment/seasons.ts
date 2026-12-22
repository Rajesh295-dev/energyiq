import type { Season, WeatherCondition } from '../../../types/api';

export interface SeasonVisualPalette {
  lawnBase: string;
  lawnAccent: string;
  lawnPatchA: string;
  lawnPatchB: string;
  barkColor: string;
  canopyColors: [string, string, string];
  /** Extended species-varied deciduous canopy palette used by procedural vegetation. */
  deciduousPalette: string[];
  /** Remaining green tones blended into early-stage Fall canopies. */
  fallRemainingGreens: string[];
  /** Distinct pink and white spring blossom tones (null outside Spring). */
  blossomPinkPalette: string[] | null;
  blossomWhitePalette: string[] | null;
  /** Spring ornamental flowerbed palette along pathways & entrances (null outside Spring). */
  flowerColors: string[] | null;
  /** Foundation shrub palette matching the active season. */
  shrubColors: [string, string, string];
  /** Fallen autumn leaf litter colors (null outside Fall). */
  fallenLeafColors: string[] | null;
  blossomColor: string | null;
  evergreenColor: string;
  evergreenHighlight: string;
  snowCap: boolean;
  skyWarmthHex: string;
  label: string;
  shortDesc: string;
}

export function resolveSeasonVisuals(
  season: Season,
  weather: WeatherCondition,
): SeasonVisualPalette {
  const isSnow = season === 'WINTER' && weather === 'SNOW';
  switch (season) {
    case 'SPRING':
      return {
        lawnBase: '#5d923d',
        lawnAccent: '#6ea847',
        lawnPatchA: '#7bb54d',
        lawnPatchB: '#4f8233',
        barkColor: '#5c4939',
        canopyColors: ['#5ea136', '#4a8a2b', '#79b746'],
        deciduousPalette: ['#78b642', '#5c9d34', '#8cc254', '#4d8b2c', '#69aa3b', '#93c85c'],
        fallRemainingGreens: ['#5c9d34'],
        blossomPinkPalette: ['#efa2ba', '#e588a8', '#f6c2d3', '#dc7598'],
        blossomWhitePalette: ['#f7f3ed', '#ede7df', '#faf6f0', '#f0e2e4'],
        flowerColors: ['#e86f99', '#f6d44b', '#fbf5ec', '#a985d8', '#f29572'],
        shrubColors: ['#4d8832', '#5e9b3d', '#407529'],
        fallenLeafColors: null,
        blossomColor: '#ec9bb5',
        evergreenColor: '#295628',
        evergreenHighlight: '#366931',
        snowCap: false,
        skyWarmthHex: '#dbeaf6',
        label: 'Spring',
        shortDesc: 'Fresh leaf-out, pink & white blossoms, pathway blooms',
      };
    case 'SUMMER':
      return {
        lawnBase: '#3e712a',
        lawnAccent: '#4b8133',
        lawnPatchA: '#558b3a',
        lawnPatchB: '#336122',
        barkColor: '#554336',
        canopyColors: ['#2e661f', '#3d7928', '#245218'],
        deciduousPalette: ['#2c611e', '#3a7526', '#234f18', '#4a8730', '#316a21', '#518c34'],
        fallRemainingGreens: ['#2c611e'],
        blossomPinkPalette: null,
        blossomWhitePalette: null,
        flowerColors: null,
        shrubColors: ['#2c5e20', '#387028', '#224c19'],
        fallenLeafColors: null,
        blossomColor: null,
        evergreenColor: '#1d441e',
        evergreenHighlight: '#2b5828',
        snowCap: false,
        skyWarmthHex: '#d4e9fa',
        label: 'Summer',
        shortDesc: 'Full dense canopies, mature green lawns & cooling load',
      };
    case 'FALL':
      return {
        lawnBase: '#72753d',
        lawnAccent: '#807e43',
        lawnPatchA: '#8e8446',
        lawnPatchB: '#626634',
        barkColor: '#4e3f35',
        canopyColors: ['#d06a24', '#ae3a24', '#dfb034'],
        deciduousPalette: [
          '#b83824', // crimson maple
          '#d45d20', // burnt orange
          '#e08624', // warm amber
          '#e4b434', // golden yellow
          '#9e4822', // russet oak
          '#c97728', // copper orange
        ],
        fallRemainingGreens: ['#4c702c', '#5e7e34', '#6d8238'],
        blossomPinkPalette: null,
        blossomWhitePalette: null,
        flowerColors: null,
        shrubColors: ['#6e6132', '#82522d', '#4c632c'],
        fallenLeafColors: ['#b53b22', '#cf6122', '#de8d26', '#d8ae32', '#8d4c26', '#a85a26'],
        blossomColor: null,
        evergreenColor: '#254a2b',
        evergreenHighlight: '#335d36',
        snowCap: false,
        skyWarmthHex: '#eadfd1',
        label: 'Fall',
        shortDesc: 'Peak autumn foliage, thinning bare branches & fallen leaves',
      };
    case 'WINTER':
      return {
        lawnBase: isSnow ? '#dce5ef' : '#857d5d',
        lawnAccent: isSnow ? '#cfdae6' : '#948a67',
        lawnPatchA: isSnow ? '#e4ecf4' : '#a1936d',
        lawnPatchB: isSnow ? '#c6d3e0' : '#6c6d4f',
        barkColor: isSnow ? '#4b433d' : '#51443a',
        canopyColors: isSnow ? ['#a4aeb8', '#8d969e', '#c6d1dc'] : ['#695f56', '#5a524b', '#756b62'],
        deciduousPalette: [],
        fallRemainingGreens: [],
        blossomPinkPalette: null,
        blossomWhitePalette: null,
        flowerColors: null,
        shrubColors: isSnow ? ['#354c40', '#44594c', '#5e645e'] : ['#324d34', '#6e654b', '#5d5742'],
        fallenLeafColors: null,
        blossomColor: null,
        evergreenColor: isSnow ? '#2d4c3b' : '#26492f',
        evergreenHighlight: isSnow ? '#3c614c' : '#325a3c',
        snowCap: isSnow,
        skyWarmthHex: isSnow ? '#cfd8e3' : '#d5dde7',
        label: 'Winter',
        shortDesc: isSnow
          ? 'Bare deciduous branches, evergreens & snowfall'
          : 'Bare deciduous branches, dormant turf & low winter sun',
      };
  }
}
