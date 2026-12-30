export type EngineeringSubRoute = 'overview' | 'architecture' | 'cloud' | 'journal';

export type VerificationScope =
  | 'verified-local'
  | 'verified-deployed'
  | 'partial'
  | 'pending-qa'
  | 'planned';

export type ProvenanceLabel = 'MEASURED' | 'SIMULATED' | 'CONCEPTUAL' | 'REFLECTION';

export type ReadingDepth = 'recruiter' | 'manager' | 'engineer';

export interface EvidenceRecord {
  id: string;
  title: string;
  date: string;
  commits: string;
  artifacts: string[];
  adrs: string[];
  specs: string[];
  observedResult: string;
  scope: VerificationScope;
  scopeLabel: string;
  limitation: string;
}

export interface DecisionRecordData {
  id: string;
  adrNumber: string;
  title: string;
  status: string;
  problem: string;
  constraints: string;
  optionsConsidered: string[];
  chosenDecision: string;
  tradeoffs: string;
  evidenceIds: string[];
  sourcePath: string;
}

export interface ComparisonRow {
  label: string;
  values: string[];
  highlight?: boolean;
}

export interface ComparisonTableData {
  id: string;
  title: string;
  caption: string;
  provenance: ProvenanceLabel;
  headers: string[];
  rows: ComparisonRow[];
  footnote?: string;
  evidenceIds: string[];
}

export type FailureDomain =
  | 'Simulation & 3D'
  | 'Observability'
  | 'AI & Optimization'
  | 'Security & Auth'
  | 'Cloud & CI';

export interface ChallengePostmortemData {
  id: string;
  title: string;
  domain: FailureDomain;
  severity: 'High' | 'Medium';
  evidenceIds: string[];
  expected: string;
  happened: string;
  investigation: string;
  rootCause: string;
  solution: string;
  regressionPrevention: string;
  remainingUnresolved: string;
}

export interface ValidatedResultMetric {
  label: string;
  value: string;
  detail: string;
  scope: VerificationScope;
  scopeLabel: string;
  evidenceIds: string[];
}

export interface LimitationNote {
  id: string;
  title: string;
  summary: string;
  evidenceIds: string[];
}

export interface OwnerReflectionData {
  id: string;
  topic: string;
  quoteOrSummary: string;
  context: string;
}

export interface ScreenshotSpecData {
  id: string;
  filename: string;
  title: string;
  route: string;
  viewport: string;
  caption: string;
  verifiedBasis: string;
  imageSrc?: string;
  evidenceIds: string[];
}

export interface ArchitectureStageNode {
  id: string;
  label: string;
  role: string;
  x: number;
  y: number;
  tone: 'frontend' | 'gateway' | 'backend' | 'data' | 'ai' | 'obs';
}

export interface ArchitectureStageEdge {
  from: string;
  to: string;
  label: string;
  /** Optional control Y coordinate for routing bypass edges cleanly above/below middle nodes. */
  curveY?: number;
}

export interface ArchitectureStage {
  id: string;
  stepNumber: number;
  phaseLabel: string;
  title: string;
  commitRange: string;
  summary: string;
  addedCapabilities: string[];
  limitationSolved: string;
  tradeoffAccepted: string;
  evidenceIds: string[];
  nodes: ArchitectureStageNode[];
  edges: ArchitectureStageEdge[];
}

export interface JournalMilestoneEntry {
  id: string;
  phase: string;
  date: string;
  commits: string;
  title: string;
  summary: string;
  verification: string;
  scope: VerificationScope;
  evidenceIds: string[];
}

export interface ChapterContent {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  readingTime: string;
  recommendedFor: ReadingDepth[];
  topicsCovered: string[];
  evidenceIds: string[];
  lead: string;
  paragraphs: string[];
  reflection?: OwnerReflectionData;
  decisions?: DecisionRecordData[];
  comparisons?: ComparisonTableData[];
  results?: ValidatedResultMetric[];
  postmortemIds?: string[];
  limitations?: LimitationNote[];
  screenshots?: ScreenshotSpecData[];
  conceptualNote?: {
    title: string;
    body: string;
    domains: string[];
  };
  includesArchitectureEvolution?: boolean;
}
