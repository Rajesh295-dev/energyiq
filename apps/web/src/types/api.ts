export type Provenance =
  | 'SIMULATED'
  | 'HISTORICAL'
  | 'PREDICTED'
  | 'EXTERNAL'
  | 'OPTIMIZED_RECOMMENDATION';

export type AssetCategory =
  | 'ACADEMIC'
  | 'RESIDENCE'
  | 'LIBRARY'
  | 'RESEARCH'
  | 'ADMINISTRATIVE'
  | 'SOLAR_PV'
  | 'BATTERY_STORAGE'
  | 'EV_CHARGING'
  | 'UTILITY_GRID';

export type LinkTier = 'MV_FEEDER' | 'LV_DISTRIBUTION' | 'PV_INTERCONNECT';

export type ServiceStatus = 'UP' | 'DEGRADED' | 'DOWN';

export interface CampusResponse {
  id: string;
  name: string;
  isFictional: boolean;
  provenance: Provenance;
  timezone: string;
  currencyCode: string;
  canvasWidth: number;
  canvasHeight: number;
  schemaVersion: string;
  assetCount: number;
  linkCount: number;
  scenarioCount: number;
  categoryCounts: Record<string, number>;
}

export interface EnergyAssetSummary {
  id: string;
  campusId: string;
  name: string;
  category: AssetCategory;
  description: string;
  schematicX: number;
  schematicY: number;
  ratedLoadKw: number | null;
  ratedGenerationKw: number | null;
  energyCapacityKwh: number | null;
  maxChargeKw: number | null;
  maxDischargeKw: number | null;
  socMinPct: number | null;
  socMaxPct: number | null;
  initialSocPct: number | null;
  roundTripEfficiency: number | null;
  chargerCount: number | null;
  flexibleLoadRatio: number | null;
  maxImportKw: number | null;
  maxExportKw: number | null;
  provenance: Provenance;
  unitSystem: string;
}

export interface DistributionLinkDto {
  id: string;
  campusId: string;
  sourceAssetId: string;
  targetAssetId: string;
  tier: LinkTier;
  capacityKw: number;
  lineLossFactor: number;
  provenance: Provenance;
}

export interface AssetListResponse {
  schemaVersion: string;
  provenance: Provenance;
  unitSystem: string;
  assets: EnergyAssetSummary[];
}

export interface AssetDetailResponse {
  schemaVersion: string;
  asset: EnergyAssetSummary;
  inboundLinks: DistributionLinkDto[];
  outboundLinks: DistributionLinkDto[];
}

export interface ScenarioDefinitionDto {
  id: string;
  campusId: string;
  name: string;
  description: string;
  randomSeed: number;
  timestepMinutes: number;
  horizonHours: number;
  loadMultiplier: number;
  solarMultiplier: number;
  evMultiplier: number;
  tariffMultiplier: number;
  optimizationEnabled: boolean;
  provenance: Provenance;
}

export interface ScenarioListResponse {
  schemaVersion: string;
  provenance: Provenance;
  scenarios: ScenarioDefinitionDto[];
}

export interface ServiceHealthSnapshot {
  service: 'core-api' | 'database' | 'ai-engine';
  status: ServiceStatus;
  latencyMs: number;
  checkedAt: string;
  message: string;
}

export interface SystemStatusResponse {
  schemaVersion: string;
  overallStatus: ServiceStatus;
  checkedAt: string;
  dataClassification: 'OPERATIONAL_STATUS';
  services: ServiceHealthSnapshot[];
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  timestamp: string;
  correlationId: string;
  fieldErrors: Array<{ field: string; issue: string }>;
}

export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  ACADEMIC: 'Academic',
  RESIDENCE: 'Residence',
  LIBRARY: 'Library',
  RESEARCH: 'Research',
  ADMINISTRATIVE: 'Administrative',
  SOLAR_PV: 'Solar PV',
  BATTERY_STORAGE: 'Battery Storage',
  EV_CHARGING: 'EV Charging',
  UTILITY_GRID: 'Utility Grid',
};
