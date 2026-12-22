export type CampusSelectionId =
  | 'overview'
  | 'entrance'
  | 'bld-engineering'
  | 'bld-science'
  | 'bld-research-lab'
  | 'bld-library'
  | 'bld-admin'
  | 'bld-north-residence'
  | 'bld-south-residence'
  | 'bld-sports-center'
  | 'solar-eng-roof'
  | 'solar-west-canopy'
  | 'ev-west-hub'
  | 'ev-south-hub'
  | 'bess-central-01'
  | 'grid-main-substation'
  | 'lzn-campus-streets'
  | 'lzn-campus-pathways'
  | 'lzn-campus-parking'
  | 'lzn-campus-courtyard';

export interface CameraPreset {
  pos: [number, number, number];
  target: [number, number, number];
}

export const CAMPUS_CAMERA_PRESETS: Record<CampusSelectionId, CameraPreset> = {
  // Straight-facing symmetrical axis overview centered on Gate, Admin Hall, Clock Tower, Quad & Library (13/13 labels)
  overview: { pos: [0, 90, 120], target: [0, 1.5, 2.0] },
  entrance: { pos: [0, 10.5, 72], target: [0, 3.6, 52] },
  'bld-engineering': { pos: [-20, 18, 22], target: [-44, 6.5, 1] },
  'solar-eng-roof': { pos: [-26, 24, 16], target: [-44, 12.5, 1] },
  'bld-science': { pos: [-20, 18, -4], target: [-38, 6, -23] },
  'bld-research-lab': { pos: [20, 18, -20], target: [4, 5.5, -42.5] },
  'bld-library': { pos: [12, 22, 6], target: [0, 7.5, -22.8] },
  'bld-admin': { pos: [14, 18.5, 50], target: [0, 11.0, 23.6] },
  'bld-north-residence': { pos: [-12, 16, -20], target: [-22, 5.5, -41] },
  'bld-south-residence': { pos: [40, 16, -16], target: [30, 5.5, -37] },
  'bld-sports-center': { pos: [18, 20, 12], target: [35, 5.5, -11] },
  'solar-west-canopy': { pos: [-18, 16, 48], target: [-32.5, 3, 31.2] },
  'ev-west-hub': { pos: [-12, 12, 28], target: [-24.5, 1.5, 16.5] },
  'ev-south-hub': { pos: [18, 12, 28], target: [29.0, 1.5, 14.5] },
  'bess-central-01': { pos: [-40, 12, 34], target: [-56.0, 2, 20.5] },
  'grid-main-substation': { pos: [-42, 14, 49], target: [-57.5, 2.5, 34.5] },
  'lzn-campus-streets': { pos: [18, 24, 62], target: [0, 1.5, 36] },
  'lzn-campus-pathways': { pos: [16, 22, 24], target: [0, 1.5, 2.5] },
  'lzn-campus-parking': { pos: [-16, 18, 48], target: [-32.5, 1.5, 31.2] },
  'lzn-campus-courtyard': { pos: [16, 18, 19], target: [0, 1.5, 2.9] },
};

export const CAMPUS_JUMP_OPTIONS: Array<{ group: string; items: Array<{ id: CampusSelectionId; label: string }> }> = [
  {
    group: 'Overview & Entrance',
    items: [
      { id: 'overview', label: 'Campus Overview' },
      { id: 'entrance', label: 'Gautam University Entrance' },
    ],
  },
  {
    group: 'Buildings (8)',
    items: [
      { id: 'bld-engineering', label: 'Raman Engineering Hall' },
      { id: 'bld-science', label: 'Curie Science & Math Complex' },
      { id: 'bld-research-lab', label: 'Materials Research Lab' },
      { id: 'bld-library', label: 'Central Knowledge Library' },
      { id: 'bld-admin', label: 'Founders Administration Hall' },
      { id: 'bld-north-residence', label: 'North Quad Residence Hall' },
      { id: 'bld-south-residence', label: 'South Meadow Residence Hall' },
      { id: 'bld-sports-center', label: 'Sports & Recreation Center' },
    ],
  },
  {
    group: 'Energy Infrastructure (6)',
    items: [
      { id: 'solar-eng-roof', label: 'Engineering Rooftop Solar (650 kW)' },
      { id: 'solar-west-canopy', label: 'West Lot Solar Canopy (550 kW)' },
      { id: 'ev-west-hub', label: 'West Commuter EV Hub' },
      { id: 'ev-south-hub', label: 'South Lot EV Hub' },
      { id: 'bess-central-01', label: 'Central Battery Bank (2 MWh)' },
      { id: 'grid-main-substation', label: 'Main Utility Substation' },
    ],
  },
  {
    group: 'Outdoor Lighting Zones (4)',
    items: [
      { id: 'lzn-campus-streets', label: 'Campus Avenue Streetlights' },
      { id: 'lzn-campus-pathways', label: 'Pedestrian Pathway Bollards' },
      { id: 'lzn-campus-parking', label: 'Parking Lot Floodlights' },
      { id: 'lzn-campus-courtyard', label: 'Central Courtyard Lighting' },
    ],
  },
];
