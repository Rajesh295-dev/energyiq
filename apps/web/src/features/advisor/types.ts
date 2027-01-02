import type { Provenance, Season, UpdateCampusSimulationRequest, WeatherCondition } from '../../types/api';

export type AdvisorMode = 'GROQ_CLOUD' | 'OLLAMA_LOCAL' | 'DETERMINISTIC_FALLBACK';

export interface AdvisorCitation {
  toolName: string;
  provenance: Provenance;
  summary: string;
  timestamp: string;
}

export interface ToolCallAudit {
  toolName: string;
  durationMs: number;
  status: 'OK' | 'ERROR' | 'DENIED';
  provenance: Provenance;
  summary: string;
}

export interface ForecastPointDto {
  timestamp: string;
  valueKw: number;
  lowerKw: number;
  upperKw: number;
  baselineKw: number;
}

export interface ForecastPayloadDto {
  provenance: Provenance;
  modelVersion: string;
  horizonHours: number;
  peakKw: number;
  peakAt: string;
  minKw?: number;
  totalEnergyKwh?: number;
  simulatedLocalTime?: string | null;
  timezone?: string | null;
  isColdStart?: boolean;
  coldStartReason?: string | null;
  causalHistoryCount?: number;
  metrics?: Record<string, number>;
  points: ForecastPointDto[];
}

export interface AnomalyFindingDto {
  timestamp: string;
  observedDemandKw: number;
  expectedDemandKw: number;
  residualKw: number;
  anomalyScore: number;
  isAnomaly: boolean;
  severity: 'NORMAL' | 'LOW' | 'MEDIUM' | 'HIGH';
  explanation: string;
}

export interface AnomalyPayloadDto {
  provenance: Provenance;
  modelVersion: string;
  anomalyCount: number;
  findings: AnomalyFindingDto[];
}

export interface OptimizationScheduleStepDto {
  timestamp: string;
  batteryChargeKw: number;
  batteryDischargeKw: number;
  batterySocPct: number;
  gridImportKw: number;
  tariffRateCurrencyPerKwh?: number;
}

export interface OptimizationPayloadDto {
  provenance: Provenance;
  status: 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE';
  solver: string;
  solveTimeMs: number;
  constraintViolations: number;
  timestepMinutes?: number;
  inputSource?: 'DETERMINISTIC_SEASONAL_PROFILE' | 'ML_FORECAST' | 'CUSTOM_ARRAY';
  forecastModelVersion?: string | null;
  forecastIssuedAt?: string | null;
  isColdStart?: boolean;
  fallbackReason?: string | null;
  infeasibilityReason?: string | null;
  constraintsUsed?: {
    gridCapacityKw?: number;
    gridCapacityMw?: number;
    evHubATargetKwh?: number;
    evHubBTargetKwh?: number;
    initialSocPct?: number;
  };
  metrics: Record<string, number>;
  schedule?: OptimizationScheduleStepDto[];
}

export interface ActionProposalDto {
  proposalId: string;
  actionType: 'UPDATE_SIMULATION';
  requiresConfirmation: true;
  mutatesState: false;
  status?: 'PENDING' | 'APPLIED' | 'DISMISSED' | 'EXPIRED' | 'REJECTED';
  summary: string;
  payload: UpdateCampusSimulationRequest;
  payloadSha256?: string;
  expectedSequence?: number;
  expiresAt?: string;
  provenance: Provenance;
}

export interface AdvisorCampusContext {
  season: Season;
  weatherCondition: WeatherCondition;
  timeOfDayMinutes: number;
  campusTotalDemandKw: number;
  solarGenerationKw: number;
  batterySocPct: number;
  gridImportKw: number;
  gridCapacityKw?: number;
  outdoorTempC: number;
  evHubAActiveKw: number;
  evHubBActiveKw: number;
  evHubAOccupancyPct: number;
  evHubBOccupancyPct: number;
  simulationMode: 'LIVE' | 'EXPLORE';
}

export interface AdvisorChatRequest {
  message: string;
  context: AdvisorCampusContext;
}

export interface AdvisorChatResponse {
  schemaVersion: string;
  kind: 'ADVISOR_RESPONSE';
  mode: AdvisorMode;
  model: string;
  fallbackReason?: string | null;
  answer: string;
  citations: AdvisorCitation[];
  toolCalls: ToolCallAudit[];
  latencyMs: number;
  checkedAt: string;
  ttftMs?: number | null;
  inferenceMode?: 'streaming' | 'non_streaming' | 'deterministic' | null;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens?: number;
  } | null;
  forecast?: ForecastPayloadDto | null;
  solarForecast?: ForecastPayloadDto | null;
  anomalies?: AnomalyPayloadDto | null;
  optimization?: OptimizationPayloadDto | null;
  actionProposal?: ActionProposalDto | null;
}
