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
  | 'RECREATION'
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
  evFixturesEnabled?: boolean;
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
  RECREATION: 'Recreation',
  SOLAR_PV: 'Solar PV',
  BATTERY_STORAGE: 'Battery Storage',
  EV_CHARGING: 'EV Charging',
  UTILITY_GRID: 'Utility Grid',
};

export type LightingZoneType =
  | 'INTERIOR'
  | 'EXTERIOR'
  | 'STREETLIGHT'
  | 'PATHWAY'
  | 'PARKING_LOT'
  | 'COURTYARD';

export type LightingControlMode = 'AUTO' | 'ON' | 'OFF';
export type LightingEffectiveMode = 'AUTO' | 'ON' | 'OFF' | 'DIM';
export type LightingTriggerReason =
  | 'DAYLIGHT_SUFFICIENT'
  | 'DUSK_SCHEDULE'
  | 'WEATHER_LOW_LUX'
  | 'OCCUPANCY_DAYLIGHT'
  | 'OCCUPANCY_EGRESS'
  | 'MANUAL_ON'
  | 'MANUAL_OFF'
  | 'MANUAL_DIM';
export type DaylightBand = 'NIGHT' | 'DAWN' | 'DAY' | 'SUNSET';
export type Season = 'SPRING' | 'SUMMER' | 'FALL' | 'WINTER';
export type WeatherCondition = 'CLEAR' | 'PARTLY_CLOUDY' | 'OVERCAST' | 'FOG' | 'RAIN' | 'SNOW';

export interface ZoneOverridePatch {
  mode: LightingEffectiveMode;
  dimPct?: number | null;
}

export interface UpdateCampusSimulationRequest {
  season?: Season;
  weatherCondition?: WeatherCondition;
  timeOfDayMinutes?: number;
  dayOfYear?: number;
  campusLightingMode?: LightingEffectiveMode;
  campusLightingDimPct?: number;
  clearZoneOverrides?: boolean;
  zoneOverrides?: Record<string, ZoneOverridePatch>;
}

export interface CampusBuildingStateDto {
  assetId: string;
  name: string;
  category: AssetCategory;
  ratedLoadKw: number;
  nonLightingRatedKw: number;
  nonLightingDemandKw: number;
  interiorLightingKw: number;
  exteriorLightingKw: number;
  totalDemandKw: number;
  doubleCountErrorKw: number;
  interiorZoneId: string;
  exteriorZoneId: string;
  feederLinkIds: string[];
  provenance: Provenance;
}

export interface CampusEnergyAssetStateDto {
  assetId: string;
  name: string;
  category: AssetCategory;
  ratedCapacityLabel: string;
  currentPowerKw: number;
  detailNote: string;
  feederLinkIds: string[];
  provenance: Provenance;
}

export interface CampusZoneStateDto {
  zoneId: string;
  assetId: string | null;
  name: string;
  zoneType: LightingZoneType;
  feederLinkId: string;
  fixtureCount: number;
  fixtureRatedW: number;
  ratedPowerKw: number;
  overrideMode: LightingEffectiveMode;
  dimOverridePct: number | null;
  isManualOverride: boolean;
  effectiveMode: LightingEffectiveMode;
  activeDimPct: number;
  activePowerKw: number;
  triggerReason: LightingTriggerReason;
  provenance: Provenance;
}

export interface SyncEnvironmentRequest {
  timezone?: string | null;
  cityId?: string | null;
  latitudeDeg?: number | null;
  longitudeDeg?: number | null;
  locationLabel?: string | null;
  useLiveWeather?: boolean | null;
  referenceInstantIso?: string | null;
}

export interface CityPresetDto {
  id: string;
  label: string;
  timezone: string;
  latitudeDeg: number;
  longitudeDeg: number;
}

export type WeatherSource = 'EXTERNAL_OPEN_METEO' | 'SIMULATED_FALLBACK' | 'MANUAL_SCENARIO';
export type SimulationMode = 'LIVE' | 'EXPLORE';

export interface CampusSimulationResponse {
  schemaVersion: string;
  runId: string;
  sequence: number;
  provenance: Provenance;
  unitSystem: string;
  isFictionalCampus: boolean;
  latitudeDeg: number;
  longitudeDeg?: number;
  timezone: string;
  timezoneAbbr?: string;
  localDateLabel?: string | null;
  dstActive?: boolean;
  hemisphere?: 'NORTH' | 'SOUTH';
  locationLabel?: string;
  simulationMode?: SimulationMode;
  weatherSource?: WeatherSource;
  weatherObservedAt?: string | null;
  weatherMessage?: string;
  hasExternalWeather?: boolean;
  weatherStale?: boolean;
  cloudCoverPct?: number | null;
  precipitationMm?: number | null;
  wmoCode?: number | null;
  season: Season;
  weatherCondition: WeatherCondition;
  dayOfYear: number;
  timeOfDayMinutes: number;
  timeLabel: string;
  sunriseMinutes: number;
  sunsetMinutes: number;
  daylightDurationHours: number;
  solarElevationDeg: number;
  solarAzimuthDeg: number;
  ambientLuxProxy: number;
  isDaylight: boolean;
  daylightBand: DaylightBand;
  outdoorTempC: number;
  occupancyFactor: number;
  hvacLoadFactor: number;
  weatherSolarAttenuation: number;
  activeTariffUsdPerKwh: number;
  estimatedHourlyCostUsd: number;
  campusLightingMode: LightingEffectiveMode;
  campusLightingDimPct: number;
  campusRatedNonCoincidentKw: number;
  campusNonLightingKw: number;
  campusBuildingLightingKw: number;
  campusOutdoorLightingKw: number;
  campusTotalLightingKw: number;
  evChargingKw: number;
  campusTotalDemandKw: number;
  solarGenerationKw: number;
  netGridImportKw: number;
  netGridExportKw: number;
  gridImportCapacityKw: number;
  gridCapacityMarginKw: number;
  campusDoubleCountErrorKw: number;
  buildings: CampusBuildingStateDto[];
  energyAssets: CampusEnergyAssetStateDto[];
  zones: CampusZoneStateDto[];
  evSimulation?: EvSimulationSnapshotDto | null;
  assumptions: string[];
}

export type EvLifecycleStatus =
  | 'ARRIVING'
  | 'EN_ROUTE'
  | 'WAITING'
  | 'PARKING'
  | 'CHARGING'
  | 'CHARGE_COMPLETE'
  | 'DEPARTING'
  | 'EXITED';

export type EvVehicleCategory = 'COMPACT_EV' | 'SEDAN' | 'HATCHBACK' | 'SUV';
export type EvCurtailmentReason =
  | 'NONE'
  | 'TAPER_HIGH_SOC'
  | 'HUB_CAPACITY_LIMIT'
  | 'GRID_CAPACITY_LIMIT'
  | 'VEHICLE_LIMIT';
export type EvChargerTier = 'L2_AC' | 'DC_FAST';
export type EvPortStatus = 'AVAILABLE' | 'RESERVED' | 'CHARGING' | 'COMPLETE';
export type EvEventType =
  | 'VEHICLE_ARRIVING'
  | 'VEHICLE_EN_ROUTE'
  | 'VEHICLE_QUEUED'
  | 'VEHICLE_REASSIGNED'
  | 'PORT_RESERVED'
  | 'CHARGING_STARTED'
  | 'CHARGING_CURTAILED'
  | 'CHARGE_COMPLETE'
  | 'PORT_RELEASED'
  | 'VEHICLE_DEPARTING'
  | 'VEHICLE_EXITED';
export type EvFixtureId = 'full-lifecycle-single' | 'full-hub-queue' | 'grid-headroom-clamp';

export interface EvChargingPortDto {
  portId: string;
  hubId: string;
  chargerTier: EvChargerTier;
  maxPowerKw: number;
  efficiency: number;
  bayX: number;
  bayZ: number;
  bayHeadingRad: number;
  status: EvPortStatus;
  occupyingVehicleId: string | null;
  deliveredPowerKw: number;
}

export interface EvHubStateDto {
  hubId: string;
  displayName: string;
  ratedPowerKw: number;
  totalPorts: number;
  occupiedPorts: number;
  chargingPorts: number;
  availablePorts: number;
  waitingCount: number;
  livePowerKw: number;
  flexibleLoadRatio: number;
  hubCurtailed: boolean;
  ports: EvChargingPortDto[];
  queueVehicleIds: string[];
}

export interface EvVehicleStateDto {
  vehicleId: string;
  displayLabel: string;
  category: EvVehicleCategory;
  modelName: string;
  colorHex: string;
  status: EvLifecycleStatus;
  positionX: number;
  positionZ: number;
  headingRad: number;
  speedMps: number;
  routeId: string;
  routeProgress: number;
  destinationHubId: string;
  assignedPortId: string | null;
  queuePosition: number | null;
  batteryCapacityKwh: number;
  currentSocPct: number;
  targetSocPct: number;
  maxChargeRateKw: number;
  chargingPowerKw: number;
  energyDeliveredKwh: number;
  curtailmentReason: EvCurtailmentReason;
  arrivedAt: string;
  chargingStartedAt: string | null;
  chargingEndedAt: string | null;
  headlightsOn: boolean;
  provenance: Provenance;
}

export interface EvSimulationEventDto {
  eventId: string;
  sequence: number;
  eventType: EvEventType;
  vehicleId: string;
  hubId: string | null;
  portId: string | null;
  summary: string;
  powerDeltaKw: number | null;
  occurredAt: string;
  provenance: Provenance;
}

export interface EvSimulationSnapshotDto {
  schemaVersion: string;
  seed: number;
  sequence: number;
  provenance: Provenance;
  unitSystem: string;
  isTestFixture: boolean;
  fixtureId: string | null;
  fixtureLabel: string | null;
  timeScale: number;
  totalPorts: number;
  occupiedPorts: number;
  chargingPorts: number;
  waitingCount: number;
  totalChargingKw: number;
  totalActiveVehicles: number;
  evEnergyBalanceErrorKw: number;
  hubs: EvHubStateDto[];
  vehicles: EvVehicleStateDto[];
  recentEvents: EvSimulationEventDto[];
}

export interface EvFixtureRequest {
  fixtureId: EvFixtureId;
  seed?: number | null;
  timeScale?: number | null;
}

export interface EvFixtureStepRequest {
  dtSeconds: number;
}

export interface WsTelemetryEnvelope {
  schemaVersion: '1.0.0';
  eventType: 'SNAPSHOT' | 'STATUS_CHANGED' | 'RUN_RESET' | 'HEARTBEAT' | 'ERROR';
  runId: string;
  sequence: number;
  simulationTime: string;
  emittedAt: string;
  provenance: Provenance;
  unitSystem: 'SI';
  payload: {
    totalLoadKw?: number;
    totalSolarKw?: number;
    evChargingKw?: number;
    gridImportKw?: number;
    gridExportKw?: number;
    batterySocPct?: number;
    energyBalanceErrorKw?: number;
    campusSimulation?: CampusSimulationResponse | null;
    evSimulation?: EvSimulationSnapshotDto | null;
    message?: string | null;
    code?: string | null;
  };
}

export interface LightingZoneDto {
  id: string;
  campusId: string;
  assetId: string | null;
  feederLinkId: string;
  name: string;
  zoneType: LightingZoneType;
  fixtureCount: number;
  fixtureRatedW: number;
  ratedPowerKw: number;
  defaultMode: LightingEffectiveMode;
  defaultDimPct: number;
  egressMinPct: number;
  scheduleProfile: string;
  occupancyCoupled: boolean;
  daylightResponsive: boolean;
  duskElevationDeg: number;
  weatherLuxThreshold: number;
  provenance: Provenance;
}

export interface LightingZoneListResponse {
  schemaVersion: string;
  provenance: Provenance;
  unitSystem: string;
  zones: LightingZoneDto[];
  totalRatedPowerKw: number;
}

export interface LightingZoneStateDto {
  zoneId: string;
  assetId: string | null;
  name: string;
  zoneType: LightingZoneType;
  feederLinkId: string;
  fixtureCount: number;
  fixtureRatedW: number;
  ratedPowerKw: number;
  overrideMode: LightingControlMode;
  isManualOverride: boolean;
  effectiveMode: LightingEffectiveMode;
  activeDimPct: number;
  activePowerKw: number;
  triggerReason: LightingTriggerReason;
  provenance: Provenance;
}

export interface UpdateLightingControlRequest {
  timeOfDayMinutes?: number;
  dayOfYear?: number;
  campusLightingMode?: LightingControlMode;
  zoneOverrides?: Record<string, LightingControlMode>;
}

export interface VerticalSliceLightingResponse {
  schemaVersion: string;
  runId: string;
  sequence: number;
  provenance: Provenance;
  unitSystem: string;
  isFictionalCampus: boolean;
  latitudeDeg: number;
  timezone: string;
  dayOfYear: number;
  season: Season;
  timeOfDayMinutes: number;
  timeLabel: string;
  solarElevationDeg: number;
  solarAzimuthDeg: number;
  sunriseMinutes: number;
  sunsetMinutes: number;
  isDaylight: boolean;
  daylightBand: DaylightBand;
  campusLightingMode: LightingControlMode;
  buildingId: string;
  buildingRatedLoadKw: number;
  buildingNonLightingRatedKw: number;
  buildingSimulatedNonLightingKw: number;
  buildingInteriorLightingKw: number;
  buildingExteriorLightingKw: number;
  buildingTotalDemandKw: number;
  buildingLightingDoubleCountErrorKw: number;
  outdoorSliceRatedKw: number;
  outdoorSliceLightingKw: number;
  sliceTotalDemandKw: number;
  zones: LightingZoneStateDto[];
  assumptions: string[];
}

export interface PublicDashboardDescriptor {
  id: string;
  title: string;
  category: string;
  description: string;
  publicPath: string;
}

export interface ObservabilityDashboardsResponse {
  schemaVersion: string;
  checkedAt: string;
  grafanaConfigured: boolean;
  grafanaReachable: boolean;
  publicBaseUrl: string;
  theme: string;
  privateAdminNote: string;
  publicDashboards: PublicDashboardDescriptor[];
}
