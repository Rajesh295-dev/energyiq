import decisionEvalSnapshot from './decisionEvalSnapshot.json';
import type {
  ChapterContent,
  ValidatedResultMetric,
} from './types';

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function findEvalScenario(id: string) {
  const match = decisionEvalSnapshot.scenarios.find((s) => s.scenarioId === id);
  if (!match) {
    throw new Error(`Missing scenario ${id} in decisionEvalSnapshot.json`);
  }
  return match;
}

const EVAL_FALL_CLEAR = findEvalScenario('heldout_fall_clear');
const EVAL_WINTER_SNOW = findEvalScenario('heldout_winter_snow');
const EVAL_WINTER_CLEAR = findEvalScenario('heldout_winter_clear');
const EVAL_ROLLING = decisionEvalSnapshot.rolling6h15m;
const ML_ANOM_EVAL = decisionEvalSnapshot.mlManifest.anomalyEvaluation;

const V2 = decisionEvalSnapshot.authoritativeV2;
const V2_FALL_CLEAR = V2.scenarios.find((s) => s.scenarioId === 'heldout_fall_clear')!;
const V2_FALL_RAIN = V2.scenarios.find((s) => s.scenarioId === 'heldout_fall_rain')!;
const V2_WINTER_CLEAR = V2.scenarios.find((s) => s.scenarioId === 'heldout_winter_clear')!;
const V2_WINTER_SNOW = V2.scenarios.find((s) => s.scenarioId === 'heldout_winter_snow')!;
const V2_ROLLING = V2.rolling6h15m;
const V2_DET_MIN_MS = Math.min(...V2.scenarios.map((s) => s.detSolveTimeMs));
const V2_DET_MAX_MS = Math.max(...V2.scenarios.map((s) => s.detSolveTimeMs));
const V2_ML_MIN_MS = Math.min(...V2.scenarios.map((s) => s.mlSolveTimeMs));
const V2_ML_MAX_MS = Math.max(...V2.scenarios.map((s) => s.mlSolveTimeMs));
const V2_Z_ONLY = V2.anomalyAblation.zScoreOnly3p5;
const V2_Z_EVT = V2.anomalyAblation.zScoreOnlyEvent;
const V2_IF_ONLY = V2.anomalyAblation.isolationForestOnly;
const V2_COMB = V2.anomalyAblation.combinedIfAndZ3p5;
const V2_COMB_EVT = V2.anomalyAblation.combinedEvent;

export const CASE_STUDY_META = {
  title: 'Inside EnergyIQ',
  headline: 'Engineering an Intelligent Software System',
  theme: 'Modern Software Engineering Through an Intelligent Product',
  author: 'Rajesh Gautam',
  subtitle:
    'An end-to-end engineering case study exploring the architecture, implementation, and evolution of a software product that integrates full-stack development, cloud infrastructure, applied AI, and agentic systems. A closer look at the technical decisions, constraints, and trade-offs that shaped the system.',
  updatedAt: '2026-12-30',
  readingTimeSummary: '6 min story · 18 min with technical dives',
};

export const CLOSING_REFLECTION = {
  id: 'closing-reflection',
  eyebrow: 'Closing Reflection',
  title: 'Rethinking Modern Software Engineering',
  lead: 'EnergyIQ started as an effort to move beyond traditional database-driven applications. Building it from concept to cloud-qualified prototype reshaped how I think about the boundaries of modern software engineering.',
  paragraphs: [
    'Building EnergyIQ reinforced how much of the engineering work lives across boundaries rather than inside any single layer. One product required contract-first APIs, deterministic state reconciliation, transport trade-offs, edge access controls, container memory budgets, reproducible ML evaluation, and bounded agent workflows.',
    'AI-assisted tooling accelerated scaffolding, which made human engineering judgment more valuable. Reviewing generated output meant rejecting optimistic assumptions: catching a cold-start replay bug that fabricated savings, refusing dual-write transaction risk before deployment, fixing mislabeled quota fallbacks, and holding cloud readiness until services survived real 512 MiB container caps.',
    'The campus microgrid, solar arrays, EV fleet, and 3D scene gave those constraints a tangible home. The takeaway carries well beyond energy: reliable intelligent systems depend on clear invariants, honest evaluation, operational restraint, and direct engineering ownership.',
  ],
  quote:
    'Adding an LLM on top never compensates for mismatched assumptions underneath; it makes them louder. Intelligent systems are still disciplined systems engineering.',
  context: 'Grounded in repository commits, ADR-0001 through ADR-0010, docs/engineering/journal.md, and verified local evaluations.',
};

export const EXECUTIVE_METRICS: ValidatedResultMetric[] = [
  {
    label: 'Passing automated tests',
    value: '233',
    detail: 'Java 83 (+1 skip) · Python 48 · Web 102',
    scope: 'verified-local',
    scopeLabel: 'Local PASS',
    evidenceIds: ['EIQ-EV-19'],
  },
  {
    label: 'Constrained solver latency',
    value: `${V2_DET_MIN_MS}–${V2_DET_MAX_MS} ms`,
    detail: 'OR-Tools CBC · synthetic held-out eval',
    scope: 'verified-local',
    scopeLabel: 'Synthetic eval',
    evidenceIds: ['EIQ-EV-07', 'EIQ-EV-13'],
  },
  {
    label: 'Coupled domain assets',
    value: '14',
    detail: '20 zones · 0.0 kW reconciliation drift',
    scope: 'verified-local',
    scopeLabel: 'Verified locally',
    evidenceIds: ['EIQ-EV-02'],
  },
  {
    label: 'Real-time EV endpoints',
    value: '26',
    detail: '8-state lifecycle · <0.05 m spline parity',
    scope: 'verified-local',
    scopeLabel: 'Verified locally',
    evidenceIds: ['EIQ-EV-03'],
  },
];

export const VERIFIED_LEDGER = {
  verifiedToday: [
    '233 passing local application tests (83 Java, 48 Python, 102 Web; 1 Java exporter skipped, 0 failures). Earlier CI separately verified 9/9 contracts (run 52717377234).',
    'PostgreSQL 16 Flyway V1–V7 integration verified in CI (PostgresMigrationIT PASS, 6.34 s) alongside campus_year_v2 (35,040 rows, 0.0 kW drift).',
    'Deployed cloud stack live: Cloudflare Worker (same-origin gateway, public visitor mode, VITE_API_BASE_URL guard) + Railway Core API/AI Engine/PG16 + Oracle Cloud VM (Grafana OSS, Alloy, Nginx, IP-based Let\'s Encrypt TLS).',
    'Cloud observability & session hardening verified: Bearer scrape auth (Alloy → Grafana Cloud), Loki Basic auth (HTTP 204/200 owner-verified), 3 public dashboards in Monitor, and session recovery race fixes.',
    'Owner-verified cloud telemetry: all three scrape jobs up, PostgreSQL TPS and AI Engine resource series visible, with private-source collection ages below 16s in the observed window (EIQ-EV-18).',
    'Owner-confirmed public desktop and mobile access (Dec 30); production login removed while preview Access remains configured. Public-mode gateway regressions and Advisor argument validation passed locally (EIQ-EV-19/20).',
    'Historical local benchmarks (not prod SLAs): 512 MiB Compose sim (375/375 HTTP 200, 102.8 ms p95, 84.6% gzip, CpuAdmissionGuard(2) 63.9 s → 74.9 ms) and 15 Meshopt GLBs (3.1 MB, 724 draw calls).',
  ],
  pendingOrLimited: [
    'Cloud AI Engine and PostgreSQL metrics now flow through Core API; a Core API outage interrupts all three scrape jobs even if private services remain healthy. Independent monitoring and sustained cloud failure testing remain open.',
    'Visitor session credentials (X-Session-Token) remain in-memory (2h TTL, reset on Railway redeploy) even though V7 control state persists.',
    'Both ML datasets and tariff profiles are synthetic SIMULATED reference data, not physical utility meters or live SCADA.',
    'v2 demand P10–P90 empirical interval coverage (72.76%) stays below an 80% target.',
    'Public edge rate limits are per Worker isolate, not distributed quotas; Core API session admission is per instance. Post-switch endpoint probes, sustained public traffic testing and comprehensive penetration testing remain open.',
    'Free-tier capacity and service quotas remain operational constraints (no SLA guarantees); redacted Oracle Nginx/Alloy configs and probe logs are pending repository archival.',
  ],
};

export const CASE_STUDY_CHAPTERS: ChapterContent[] = [
  {
    id: 'ch-1',
    number: '01',
    title: 'From Concept to Engineering Vision',
    subtitle: 'Exploring modern software engineering through a simulation-driven operational platform.',
    readingTime: '2 min',
    recommendedFor: ['recruiter', 'manager', 'engineer'],
    topicsCovered: ['Engineering vision, product scope & provenance discipline'],
    evidenceIds: ['EIQ-EV-01', 'EIQ-EV-02'],
    lead: 'Traditional operational applications often rely on database-backed workflows, periodic reporting, and static visualizations. With EnergyIQ, I wanted to explore a different approach: a connected system where operational data, simulation models, real-time visualization, predictive analytics, and AI-assisted decisions work together within a coherent architecture.',
    paragraphs: [
      'Once subsystems depend on one another, the engineering work shifts quickly to state coupling, cross-service consistency, real-time transport budgets, constrained optimization under uncertainty, and safe approval of AI-generated proposals.',
      'To keep reporting honest, every data value carries an explicit provenance contract across API and UI: SIMULATED for campus telemetry, EXTERNAL for Open-Meteo weather observations, PREDICTED for ML forecasts, and OPTIMIZED_RECOMMENDATION for solver schedules. Simulated output is never presented as live physical telemetry.',
    ],
    reflection: {
      id: 'refl-ch1',
      topic: 'Why I Chose This Engineering Problem',
      quoteOrSummary:
        'I built EnergyIQ to test what operational software looks like when simulation, real-time visualization, and evaluated ML all run inside the same codebase. The campus microgrid gives those requirements concrete constraints, so state consistency, latency, security boundaries, and human oversight have to hold up together.',
      context: 'Personal motivation. The facility domains below illustrate where this pattern could apply outside the simulated campus.',
    },
    conceptualNote: {
      title: 'Where This System Pattern Generalizes (Outside Current Scope)',
      body: 'Gautam University is intentionally fictional and simulated. The same architecture (deterministic core state, contract-first APIs, evaluated forecasting, constrained optimization, and human-gated control) transfers directly to other complex operational environments:',
      domains: [
        'Hospitals (backup power & HVAC scheduling)',
        'Airports (terminal loads & fleet depots)',
        'School Districts (multi-site assets & budgets)',
        'Smart Facilities (tariff-aware automation)',
      ],
    },
  },
  {
    id: 'ch-2',
    number: '02',
    title: 'Architecting a Modern Full-Stack System',
    subtitle: 'Three-runtime modular monorepo, technology selection, contracts, and disciplined omissions',
    readingTime: '2 min',
    recommendedFor: ['manager', 'engineer'],
    topicsCovered: ['System architecture, ADR evolution & Spec-Driven Development'],
    evidenceIds: ['EIQ-EV-01', 'EIQ-EV-05', 'EIQ-EV-09', 'EIQ-EV-13'],
    lead: 'Modern systems fail fastest when infrastructure complexity outpaces what a team can verify. EnergyIQ uses a lean three-runtime modular monorepo shaped by Spec-Driven Development (Constitution v2.0.1), shared root contracts/, and ten chronological Architecture Decision Records.',
    paragraphs: [
      'Each runtime earns its boundary: React 19 + TypeScript owns interactive product UI behind a Cloudflare Worker edge gateway; Spring Boot 3.4.5 (Java 21) is the sole owner of PostgreSQL 16 (Flyway V1–V7), session credentials, domain state, and transactional proposals; FastAPI (Python 3.12) stays stateless and holds no database credentials. It runs local ML inference and OR-Tools optimization, and orchestrates conversational LLM inference through GroqCloud (openai/gpt-oss-20b) when available.',
      'Technology restraint mattered as much as selection. Skipping Kafka, Kubernetes, Terraform, and premature microservices kept operational failure modes legible and hosting costs minimal: if the Python AI Engine or external inference provider is offline or rate-limited, Core API still owns product state, authentication, and simulation; affected AI capabilities or telemetry may become unavailable.',
    ],
    reflection: {
      id: 'refl-ch2',
      topic: 'How My Engineering Scope Expanded',
      quoteOrSummary:
        'Full-stack work here reached well past the frontend, API, and database. It pulled in edge networking, zero-trust boundaries, cross-language contracts, observability, applied ML, and bounded AI tooling. Deciding what to leave out mattered most: skipping Kafka, Kubernetes, Terraform, and extra microservices let me invest in contract validation, graceful degradation, and realistic failure handling.',
      context: 'Documented across Constitution v2.0.1 and ADR-0001 through ADR-0010.',
    },
    includesArchitectureEvolution: true,
  },
  {
    id: 'ch-3',
    number: '03',
    title: 'Engineering the Product Experience',
    subtitle: 'Frontend–backend integration, cross-service consistency, real-time transport & 3D performance',
    readingTime: '3 min',
    recommendedFor: ['engineer'],
    topicsCovered: ['Full-stack integration, state parity, rendering perf & WS fallback'],
    evidenceIds: ['EIQ-EV-02', 'EIQ-EV-03', 'EIQ-EV-10'],
    lead: 'Great product engineering makes backend invariants visible in the browser without drifting across layers. EnergyIQ uses a coupled campus simulation and 3D scene as concrete proof points for state reconciliation, cross-language parity, resilient transport, and frame-budget discipline.',
    paragraphs: [
      'Each building load decomposes cleanly across 20 independent zones: total_building_kw = non_lighting_base_kw + interior_lighting_kw + exterior_lighting_kw. Toggling Library Interior at 22:00 drops demand by an exact -84.0 kW while holding neighbors constant at 0.0 kW reconciliation drift against the 4,975.44 / 5,000.00 kW non-coincident peak.',
      'Frontend and backend geometry share contracts/data/campus-road-graph-v1.json, verified to <0.05 m spline parity between Java and Three.js, eliminating an earlier 40.19 m turnoff jump. Offline Blender Meshopt GLBs (15 models, 3.1 MB) cut draw calls by 46.8% (1,360 → 724) at 57–61 fps on Apple M4 Pro while keeping an accessible CampusFallback2D view intact whenever WebGL is unavailable.',
      'Real-time delivery pairs plain RFC 6455 WebSockets locally (1 Hz cadence, first-frame AUTH) with a bounded 2-second gzipped REST polling fallback in the cloud gateway (84.6% smaller: 38,455 B raw → 5,936 B gzip). Note: stationary battery bess-central-01 stays static at 50% SoC inside the live twin; dispatch schedules run on demand as advisory recommendations.',
    ],
    comparisons: [
      {
        id: 'comp-rendering',
        title: '3D Modernization Draw-Call & Asset Benchmark (Apple M4 Pro, 1440×900)',
        caption: 'Measured renderer instrumentation across unified adaptive day/night mode.',
        provenance: 'MEASURED',
        headers: ['Render State', 'FPS / Frame Time', 'Draw Calls', 'Triangles', 'JS Heap'],
        rows: [
          { label: 'Before (Procedural + High Geo)', values: ['61 fps (16.5 ms)', '1,360', '1,028,138', '111.9 MB'] },
          { label: 'After (15 Meshopt GLBs + Inst.)', values: ['57–61 fps (16.5–17.7 ms)', '724 (-46.8%)', '970,314', '106.5 MB'], highlight: true },
        ],
        footnote: 'Spring / Sunny / 12:00. Cold 15-GLB load: 1,010.2 ms; warm reload: 167.6–308.8 ms; 2D SVG fallback verified via headless --disable-webgl.',
        evidenceIds: ['EIQ-EV-03'],
      },
      {
        id: 'comp-transport',
        title: 'Local WebSocket vs. Cloud Gzip REST Polling',
        caption: 'Measured wire payloads across local Docker and Cloudflare Worker Access staging.',
        provenance: 'MEASURED',
        headers: ['Transport Mode', 'Cadence', 'Payload Size', 'Why Chosen'],
        rows: [
          { label: 'Local RFC 6455 WS (ADR-0003)', values: ['1 Hz push', 'Trimmed (-39.4% raw)', 'Low-latency interactive 3D twin locally'] },
          { label: 'Cloud REST Polling Fallback', values: ['2s poll', '5,936 B gzip vs 38,455 B raw (84.6%)', 'Worker Access returns WS 426; fits 512 MiB cap'], highlight: true },
        ],
        footnote: 'At 2s polling (1,800 req/visitor-hr), measured compressed egress is ~10.69 MB per visitor-hour.',
        evidenceIds: ['EIQ-EV-03', 'EIQ-EV-10'],
      },
    ],
  },
  {
    id: 'ch-4',
    number: '04',
    title: 'Integrating and Evaluating Applied AI',
    subtitle: 'Cross-language dataset parity, chronological splits, OR-Tools benchmarks & baseline rigor',
    readingTime: '4 min',
    recommendedFor: ['manager', 'engineer'],
    topicsCovered: ['Applied ML, systematic evaluation & optimization trade-offs'],
    evidenceIds: ['EIQ-EV-06', 'EIQ-EV-07', 'EIQ-EV-13'],
    lead: 'Separating what ML predicts (demand and solar uncertainty), what math optimizes (OR-Tools CBC schedules), and what the language model explains made every assumption testable, including the benchmarks where simpler deterministic and statistical baselines won.',
    paragraphs: [
      `After resolving an earlier +975.8 kW Java/Python rated-load divergence via a Hybrid architecture (minimal campus-physics-v1.json plus Java-exported 35,040-row campus_year_v2.csv.gz, 0.0 kW drift), ${V2.modelVersion} was retrained on a strict chronological split (23,328 train / 5,856 val / 5,856 untouched Nov–Dec test). Demand HistGradientBoosting reached MAE ${V2.demandEvaluation.histGradientBoosting.maeKw} kW (RMSE ${V2.demandEvaluation.histGradientBoosting.rmseKw} kW, ${V2.demandEvaluation.p10p90CoveragePct}% P10–P90 coverage), beating Ridge (${V2.demandEvaluation.ridge.maeKw} kW), Seasonal-Naive (${V2.demandEvaluation.seasonalNaive.maeKw} kW), and Persistence-1h (${V2.demandEvaluation.persistence1h.maeKw} kW).`,
      `Under authoritative v2 evaluation (tariff-campus-java-v1, 6/6 oracle bounds valid, 0 hard violations), Deterministic Opt (${V2_DET_MIN_MS}–${V2_DET_MAX_MS} ms) beat ML-forecast Opt (${V2_ML_MIN_MS}–${V2_ML_MAX_MS} ms) in 5 of 6 held-out scenarios as 24h autoregressive demand rollouts drifted to 352–452 kW MAE versus 31–116 kW for Java profiles. Across 44 multi-fault events (spikes, sustained drift, stuck sensors, gradual ramps), the simpler |z| >= 3.5 rule beat IsolationForest on both F1 (${V2_Z_ONLY.f1.toFixed(4)} vs. ${V2_IF_ONLY.f1.toFixed(4)}) and mean detection delay (${V2_Z_EVT.meanDetectionDelayMinutes} vs. 47.9 min), while the combined gate delivered highest precision (${V2_COMB.precision.toFixed(4)}) and fewest false positives (${V2_COMB.falsePositives}).`,
    ],
    comparisons: [
      {
        id: 'comp-causal-replay-v2',
        title: 'Authoritative v2 Held-Out Replay (tariff-campus-java-v1)',
        caption: `Java-exported campus_year_v2 + ${V2.modelVersion}. Energy & modeled $0.40/kW-day demand charges are illustrative SIMULATED rates.`,
        provenance: 'SIMULATED',
        headers: ['Scenario', 'Baseline', 'Det. Opt', 'ML Opt', 'Oracle Bound'],
        rows: [
          { label: 'Fall Clear (Nov 01)', values: [formatUsd(V2_FALL_CLEAR.baselineCostUsd), formatUsd(V2_FALL_CLEAR.detOptCostUsd), formatUsd(V2_FALL_CLEAR.mlOptCostUsd), formatUsd(V2_FALL_CLEAR.oracleCostUsd)], highlight: true },
          { label: 'Fall Rain (Nov 06)', values: [formatUsd(V2_FALL_RAIN.baselineCostUsd), formatUsd(V2_FALL_RAIN.detOptCostUsd), formatUsd(V2_FALL_RAIN.mlOptCostUsd), formatUsd(V2_FALL_RAIN.oracleCostUsd)] },
          { label: 'Winter Clear (Dec 01)', values: [formatUsd(V2_WINTER_CLEAR.baselineCostUsd), formatUsd(V2_WINTER_CLEAR.detOptCostUsd), formatUsd(V2_WINTER_CLEAR.mlOptCostUsd), formatUsd(V2_WINTER_CLEAR.oracleCostUsd)] },
          { label: 'Winter Snow (Dec 13)', values: [formatUsd(V2_WINTER_SNOW.baselineCostUsd), formatUsd(V2_WINTER_SNOW.detOptCostUsd), formatUsd(V2_WINTER_SNOW.mlOptCostUsd), formatUsd(V2_WINTER_SNOW.oracleCostUsd)] },
          { label: `Rolling 6h×15m (${V2_ROLLING.totalIntervals} steps)`, values: [`${V2_ROLLING.totalPlannedViolations} viol.`, 'Not run', formatUsd(V2_ROLLING.totalRealizedCostUsd), `${V2_ROLLING.totalRealizedGridViolations} grid viol.`] },
        ],
        footnote: `Differences between v1 and v2 reflect multiple concurrent changes (dataset, tariff profile, evaluation dates, and retrained models), not the physics correction alone.`,
        evidenceIds: ['EIQ-EV-06', 'EIQ-EV-07', 'EIQ-EV-13'],
      },
      {
        id: 'comp-anomaly-ablation-v2',
        title: 'Multi-Fault Anomaly Detection Ablation (v2, 44 Events / 326 Fault Samples)',
        caption: 'Spikes, sustained drift, stuck-sensor flatlines, and gradual ramps (holdout never used for tuning).',
        provenance: 'SIMULATED',
        headers: ['Detector', 'Precision / Recall', 'Sample F1', 'FP / FPR', 'Event Recall · Delay'],
        rows: [
          { label: 'Statistical |z| >= 3.5 only', values: [`${V2_Z_ONLY.precision.toFixed(4)} / ${V2_Z_ONLY.recall.toFixed(4)}`, V2_Z_ONLY.f1.toFixed(4), `${V2_Z_ONLY.falsePositives} / ${(V2_Z_ONLY.falsePositiveRate * 100).toFixed(2)}%`, `${V2_Z_EVT.eventsDetected}/${V2_Z_EVT.eventsTotal} · ${V2_Z_EVT.meanDetectionDelayMinutes} min`], highlight: true },
          { label: 'IsolationForest only', values: [`${V2_IF_ONLY.precision.toFixed(4)} / ${V2_IF_ONLY.recall.toFixed(4)}`, V2_IF_ONLY.f1.toFixed(4), `${V2_IF_ONLY.falsePositives} / ${(V2_IF_ONLY.falsePositiveRate * 100).toFixed(2)}%`, `${V2_Z_EVT.eventsDetected}/${V2_Z_EVT.eventsTotal} · 47.9 min`] },
          { label: 'Combined IF AND |z| >= 3.5', values: [`${V2_COMB.precision.toFixed(4)} / ${V2_COMB.recall.toFixed(4)}`, V2_COMB.f1.toFixed(4), `${V2_COMB.falsePositives} / ${(V2_COMB.falsePositiveRate * 100).toFixed(2)}%`, `${V2_COMB_EVT.eventsDetected}/${V2_COMB_EVT.eventsTotal} · ${V2_COMB_EVT.meanDetectionDelayMinutes} min`] },
        ],
        footnote: `Archived v1 evaluated 60 isolated spikes only (${ML_ANOM_EVAL.truePositives} TP / ${ML_ANOM_EVAL.falsePositives} FP / ${ML_ANOM_EVAL.falseNegatives} FN, F1 ${ML_ANOM_EVAL.f1}).`,
        evidenceIds: ['EIQ-EV-06'],
      },
      {
        id: 'comp-causal-replay',
        title: 'Historical v1 Held-Out Replay (Archived, tariff-spec007-historical-v1)',
        caption: 'Preserved untouched for reproducibility of the earlier Phase 8B benchmark.',
        provenance: 'SIMULATED',
        headers: ['Scenario', 'Baseline', 'Det. Opt', 'ML Opt', 'Oracle Bound'],
        rows: [
          { label: 'Fall Clear (Nov 10)', values: [formatUsd(EVAL_FALL_CLEAR.baselineCostUsd), formatUsd(EVAL_FALL_CLEAR.detOptCostUsd), formatUsd(EVAL_FALL_CLEAR.mlOptCostUsd), formatUsd(EVAL_FALL_CLEAR.oracleCostUsd)] },
          { label: 'Winter Snow (Dec 24)', values: [formatUsd(EVAL_WINTER_SNOW.baselineCostUsd), formatUsd(EVAL_WINTER_SNOW.detOptCostUsd), formatUsd(EVAL_WINTER_SNOW.mlOptCostUsd), formatUsd(EVAL_WINTER_SNOW.oracleCostUsd)] },
          { label: 'Winter Clear (Dec 22)', values: [formatUsd(EVAL_WINTER_CLEAR.baselineCostUsd), formatUsd(EVAL_WINTER_CLEAR.detOptCostUsd), formatUsd(EVAL_WINTER_CLEAR.mlOptCostUsd), formatUsd(EVAL_WINTER_CLEAR.oracleCostUsd)] },
          { label: `Rolling 6h×15m (${EVAL_ROLLING.totalIntervals} steps)`, values: [`${EVAL_ROLLING.totalPlannedViolations} viol.`, 'Not run', formatUsd(EVAL_ROLLING.totalRealizedCostUsd), `${EVAL_ROLLING.totalRealizedGridViolations} grid viol.`] },
        ],
        footnote: `6/6 oracleLowerBoundValid=true in decision_eval_v1.json (schema ${decisionEvalSnapshot.decisionEvalSchemaVersion}).`,
        evidenceIds: ['EIQ-EV-07'],
      },
    ],
    limitations: [
      {
        id: 'lim-ml-synthetic',
        title: 'Multi-Factor v1 → v2 Comparison & Synthetic Data Caveat',
        summary: `Both archived ${decisionEvalSnapshot.mlManifest.modelVersion} and authoritative ${V2.modelVersion} train on synthetic campus curves rather than physical building sub-meters, and both tariffs are illustrative SIMULATED rates. Changes between v1 and v2 optimization numbers reflect dataset, tariff, date, and model changes together, not physics reconciliation alone. Demand P10–P90 empirical coverage (${V2.demandEvaluation.p10p90CoveragePct}%) remains below 80%.`,
        evidenceIds: ['EIQ-EV-06', 'EIQ-EV-07', 'EIQ-EV-13'],
      },
    ],
  },
  {
    id: 'ch-5',
    number: '05',
    title: 'Building Trustworthy Agentic Systems',
    subtitle: 'GroqCloud inference, bounded MCP tools, human approval & transactional integrity',
    readingTime: '3 min',
    recommendedFor: ['manager', 'engineer'],
    topicsCovered: ['Agentic safety, distributed state, SDD & engineering ownership'],
    evidenceIds: ['EIQ-EV-08', 'EIQ-EV-09', 'EIQ-EV-13', 'EIQ-EV-19'],
    lead: 'EnergyIQ integrates GroqCloud for conversational AI inference, enabling the Advisor to interpret natural-language operational questions, explain measured and simulated conditions, and suggest actions grounded in tool results. The LLM is a reasoning and explanation layer, not an autonomous actuator. Forecasting and optimization remain dedicated computational workloads; executing a state-changing proposal requires schema validation, explicit human approval, and a single PostgreSQL transaction.',
    paragraphs: [
      'The Advisor exposes 7 bounded tools (also usable locally over stdio via official mcp==1.30.0, which is excluded from the HTTP runtime Docker image). The provider abstraction supports GroqCloud (openai/gpt-oss-20b), optional local Ollama, and a zero-key DeterministicFallbackProvider; provider credentials remain server-side. Two-phase token reserve/reconcile accounting enforces configured budgets (10 RPM / 7,200 TPM / 190,000 TPD), while prompt-injection regex screening serves as defense-in-depth behind server-side allowlists. Quota or provider failure can trigger grounded local fallback without granting the LLM direct write authority.',
      'Public-release qualification audited SQL construction and the Advisor execution boundary. The executor exposes no SQL or shell tool; strict schema validation now rejects unexpected keys, invalid enums and out-of-range or coerced numeric arguments before dispatch. Three new local security regressions include a supplied malicious-provider simulation; valid proposals still require server-enforced confirmation.',
      'Distributed state integrity shaped the database design before deployment. During architectural review for Flyway V7, TransactionSynchronization.afterCommit() was evaluated and rejected because applying in-memory state after commit cannot guarantee atomicity across crashes or restarts. Instead, V7 persists authoritative control state (~512 B/row, ≤ ~256 KiB data at 500 sessions, zero 1 Hz EV writes) inside the same PostgreSQL transaction as proposal status, using control_revision decoupled from the 1 Hz EV sequence.',
      'Clock and context consistency follow the same rule: forecast queries carry explicit DST-aware simulated dates and timezones (never substituting the host wall clock) alongside a bounded 168h causal demand ring buffer that invalidates on incompatible scenario jumps and surfaces cold-start indicators in the UI.',
    ],
    reflection: {
      id: 'refl-ch5',
      topic: 'Independent Auditing & Technical Ownership',
      quoteOrSummary:
        'AI coding assistants accelerated scaffolding, which shifted my highest-value work to auditing boundaries and challenging green checkmarks. I held cloud readiness until services passed real 512 MiB Docker caps, sent back an early ML optimization report when a cold-start seed fabricated $8,560-vs-$11,511 savings, fixed a tool-step limit bug mislabeled as NO_API_KEY, traced a leaked CORS_ALLOWED_ORIGINS shell override, and deferred Oracle Always Free after capacity throttling instead of upgrading to paid infrastructure.',
      context: 'Every technical correction cited above is recorded in docs/engineering/journal.md and repository commit history.',
    },
    comparisons: [
      {
        id: 'comp-groq-eval',
        title: 'Advisor Evaluation Summary (Deterministic + Bounded Live GroqCloud)',
        caption: 'Owner-executed December 25 evaluation of grounded tool routing, prompt-injection resistance, and quota fallback; not a fresh production load test.',
        provenance: 'MEASURED',
        headers: ['Evaluation Suite', 'Cases Run', 'Measured Outcome', 'Key Safeguards Verified'],
        rows: [
          { label: 'Deterministic Intent & Security Suite', values: ['22 cases', '22/22 PASS', 'Routing, SI 5,000 kW / 5 MW guard, injection block'] },
          { label: 'Bounded Live GroqCloud (openai/gpt-oss-20b)', values: ['7 + rerun', `5/6 live + injection blocked (${decisionEvalSnapshot.groqEvalSummary.injectionBlockedLatencyMs} ms)`, 'Reserve/reconcile quotas; tool-step limit fallback fix'], highlight: true },
        ],
        footnote: 'Initial run: 3/7 live (3 TPM-fallback + 1 injection block). Targeted rerun: 2/3 live (1 hit MAX_TOOL_ITERATIONS=3). Zero leaked keys.',
        evidenceIds: ['EIQ-EV-08'],
      },
    ],
  },
  {
    id: 'ch-6',
    number: '06',
    title: 'Engineering Under Real-World Constraints',
    subtitle: 'Cloud resource limits, zero-trust security, operational reliability & 12 documented postmortems',
    readingTime: '4 min',
    recommendedFor: ['recruiter', 'manager', 'engineer'],
    topicsCovered: ['Cloud infrastructure, security, reliability & root-cause postmortems'],
    evidenceIds: ['EIQ-EV-04', 'EIQ-EV-05', 'EIQ-EV-10', 'EIQ-EV-11', 'EIQ-EV-12', 'EIQ-EV-13', 'EIQ-EV-17', 'EIQ-EV-18', 'EIQ-EV-19', 'EIQ-EV-20'],
    lead: 'Almost none of the twelve documented engineering incidents were syntax errors. They emerged at real-world system boundaries: static-vs-Worker routing precedence, shell environment leaks, cross-language physics drift, and CPU saturation inside 512 MiB container caps.',
    paragraphs: [
      'Public production uses an explicit PUBLIC_VISITOR_ACCESS opt-in at the Cloudflare Worker; preview Access remains restricted to the operator. The gateway allows only approved routes, requires visitor credentials for scoped APIs, validates mutation origins, blocks reserved /actuator*, /internal/* and documentation endpoints before SPA fallback, and injects server-only origin authentication. PostgreSQL and AI Engine remain private-networked.',
      'Abuse controls bound each public Worker isolate to 600 requests/minute overall, up to 120 per IP, 5 session issues and 10 AI requests per IP per minute; Core API separately limits session issuance to 30/minute per instance and 500 active sessions. These are resource safeguards, not globally distributed quotas or a guarantee against abuse.',
      'In an isolated local 512 MiB Compose simulation, Core API peaked at 324.7 MiB, AI Engine at 189.2 MiB, and PostgreSQL at 28.55 MiB across 25 concurrent visitors (375/375 HTTP 200, 102.8 ms p95, zero restarts). Adding CpuAdmissionGuard(2) converted a 25× concurrent optimization burst from 63.9 s queuing into 74.9 ms clean shedding (10 HTTP 200 + 15 HTTP 429). Locally, Prometheus/Grafana OSS/Loki passed 13/13 acceptance. Cloud monitoring now uses Oracle Alloy, Grafana OSS and Grafana Cloud instead of co-locating monitoring storage with application containers.',
      'Closing the observability gap required more than adding charts: private services remain private, an opt-in asynchronous relay exposes bounded aggregate telemetry through dedicated Bearer-authenticated Core API endpoints, and missing AI metrics are no longer substituted with zero in combined CPU and memory queries. The cost is a shared monitoring failure domain, documented in the Cloud Deployment & Observability chapter.',
    ],
    postmortemIds: ['pm-physics-drift', 'pm-dual-write-design', 'pm-actuator-webgl'],
  },
];
