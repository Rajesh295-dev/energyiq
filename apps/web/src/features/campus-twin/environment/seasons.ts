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
        lawnBase: '#5b8444',
        lawnAccent: '#658e4c',
        lawnPatchA: '#6f9552',
        lawnPatchB: '#4e7439',
        barkColor: '#695340',
        canopyColors: ['#5c923c', '#4f8034', '#72a34c'],
        deciduousPalette: ['#689b42', '#578936', '#79a84e', '#4f8034', '#61933e', '#82af58'],
        fallRemainingGreens: ['#528a2e'],
        blossomPinkPalette: ['#e3a9bc', '#d898ae', '#edd0da', '#cf89a2'],
        blossomWhitePalette: ['#f5f0ea', '#eae4dc', '#f8f5f0', '#eee3e7'],
        flowerColors: ['#cc6a88', '#d9be5e', '#eee8de', '#8f77b8', '#d38768'],
        shrubColors: ['#4f8039', '#5d8f44', '#436e30'],
        fallenLeafColors: null,
        blossomColor: '#e3a9bc',
        evergreenColor: '#356338',
        evergreenHighlight: '#487946',
        snowCap: false,
        skyWarmthHex: '#c8def2',
        label: 'Spring',
        shortDesc: 'Fresh leaf-out, pink & white blossoms, pathway blooms',
      };
    case 'SUMMER':
      return {
        lawnBase: '#4b7537',
        lawnAccent: '#568040',
        lawnPatchA: '#618b48',
        lawnPatchB: '#40662e',
        barkColor: '#5c493a',
        canopyColors: ['#3c7129', '#4a8134', '#356324'],
        deciduousPalette: ['#3c7129', '#498033', '#356324', '#568d3d', '#40762c', '#5e9243'],
        fallRemainingGreens: ['#3c7129'],
        blossomPinkPalette: null,
        blossomWhitePalette: null,
        flowerColors: null,
        shrubColors: ['#3c6e2c', '#487d36', '#325d25'],
        fallenLeafColors: null,
        blossomColor: null,
        evergreenColor: '#2c582b',
        evergreenHighlight: '#3d6c38',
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
        evergreenColor: isSnow ? '#315943' : '#2b5536',
        evergreenHighlight: isSnow ? '#417056' : '#396b45',
        snowCap: isSnow,
        skyWarmthHex: isSnow ? '#cfd8e3' : '#d5dde7',
        label: 'Winter',
        shortDesc: isSnow
          ? 'Bare deciduous branches, evergreens & snowfall'
          : 'Bare deciduous branches, dormant turf & low winter sun',
      };
  }
}
