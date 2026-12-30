import { useState, type KeyboardEvent } from 'react';
import { DomainGlyph } from './PublicationVisuals';

type PipelineScenarioId = 'day' | 'night' | 'winter';
type TransportMode = 'ws' | 'rest';
type StageId = 'inputs' | 'engine' | 'transport' | 'state' | 'viz';

interface PipelineScenario {
  id: PipelineScenarioId;
  label: string;
  seasonWeather: string;
  clockLabel: string;
  baseDemandKw: number;
  baseDemandLabel: string;
  solarKw: number;
  solarLabel: string;
  tempLabel: string;
  tariffLabel: string;
  solarActive: boolean;
  nightFactorLabel: string;
  lightingState: string;
  skyState: string;
  weatherEffect: string;
  evSummary: string;
  atmosphereHex: string;
  windowGlow: string;
}

/**
 * Verified non-EV base profiles sampled directly from
 * contracts/data/campus-deterministic-profiles-v1.json (indices 48 = 12:00, 88 = 22:00).
 * Runs 100% offline with zero live backend dependency.
 */
const PIPELINE_SCENARIOS: Record<PipelineScenarioId, PipelineScenario> = {
  day: {
    id: 'day',
    label: 'Spring · Day',
    seasonWeather: 'SPRING · CLEAR',
    clockLabel: '12:00 local',
    baseDemandKw: 2708.0,
    baseDemandLabel: '2,708.0 kW',
    solarKw: 1001.8,
    solarLabel: '1,001.8 kW',
    tempLabel: '14.9°C',
    tariffLabel: '$0.150/kWh',
    solarActive: true,
    nightFactorLabel: '0.00',
    lightingState: 'Exterior off · Auto interior',
    skyState: 'Clear midday · high sun elevation',
    weatherEffect: 'None (dry daylight)',
    evSummary: '26 ports · 8-state splines',
    atmosphereHex: '#b8d7ca',
    windowGlow: '#e8e4d8',
  },
  night: {
    id: 'night',
    label: 'Spring · Night',
    seasonWeather: 'SPRING · CLEAR',
    clockLabel: '22:00 local',
    baseDemandKw: 2492.2,
    baseDemandLabel: '2,492.2 kW',
    solarKw: 0.0,
    solarLabel: '0.0 kW',
    tempLabel: '14.9°C',
    tariffLabel: '$0.090/kWh',
    solarActive: false,
    nightFactorLabel: '1.00',
    lightingState: '20 zones active · night bloom',
    skyState: 'Night sky · moon + 260 static stars',
    weatherEffect: 'Street & facade lighting on',
    evSummary: '26 ports · headlights & glow',
    atmosphereHex: '#1d2f3c',
    windowGlow: '#ffd97d',
  },
  winter: {
    id: 'winter',
    label: 'Winter · Snow',
    seasonWeather: 'WINTER · SNOW',
    clockLabel: '12:00 local',
    baseDemandKw: 3386.0,
    baseDemandLabel: '3,386.0 kW',
    solarKw: 94.2,
    solarLabel: '94.2 kW',
    tempLabel: '−1.8°C',
    tariffLabel: '$0.158/kWh',
    solarActive: true,
    nightFactorLabel: '0.10',
    lightingState: 'Elevated HVAC + winter daylight',
    skyState: 'Overcast · low winter sun arc',
    weatherEffect: 'Snow particles · bare deciduous trees',
    evSummary: '26 ports · winter road-graph',
    atmosphereHex: '#cfd9df',
    windowGlow: '#f2e8cf',
  },
};

const STAGE_ORDER: StageId[] = ['inputs', 'engine', 'transport', 'state', 'viz'];

interface StageSpec {
  id: StageId;
  number: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  accent: string;
  sourcePaths: string[];
  summary: (s: PipelineScenario, t: TransportMode) => string;
  payloadPreview: (s: PipelineScenario, t: TransportMode) => string;
  engineeringNote: (t: TransportMode) => string;
  metricBadge: (s: PipelineScenario, t: TransportMode) => string;
}

const STAGE_SPECS: Record<StageId, StageSpec> = {
  inputs: {
    id: 'inputs',
    number: '01',
    title: 'Environmental Inputs',
    shortTitle: 'Inputs',
    subtitle: 'Time, weather, lighting & EV activity',
    accent: '#1a5229',
    sourcePaths: [
      'apps/web/src/features/campus-twin/controls/TwinControlsBar.tsx',
      'services/core-api/src/main/java/com/energyiq/core/simulation/CampusSimulationController.java',
    ],
    summary: (s) =>
      `Visitor controls emit typed SyncEnvironmentRequest / UpdateCampusSimulationRequest payloads carrying ${s.seasonWeather} at ${s.clockLabel}, timezone context, 20 lighting zone toggles, and optional EV fixture triggers.`,
    payloadPreview: (s) =>
      `season=${s.seasonWeather.split(' · ')[0]} · weather=${s.seasonWeather.split(' · ')[1]} · time=${s.clockLabel} · lighting=20 zones`,
    engineeringNote: () =>
      'All state-changing inputs require validated DTOs and server-issued X-Session-Token credentials, preventing arbitrary client overrides of physics constants.',
    metricBadge: (s) => s.seasonWeather,
  },
  engine: {
    id: 'engine',
    number: '02',
    title: 'Simulation Engine',
    shortTitle: 'Java Engine',
    subtitle: 'Authoritative physics & EV ticker',
    accent: '#1B3528',
    sourcePaths: [
      'services/core-api/src/main/java/com/energyiq/core/simulation/CampusSimulationService.java',
      'services/core-api/src/main/java/com/energyiq/core/simulation/SolarGeometryCalculator.java',
      'services/core-api/src/main/java/com/energyiq/core/simulation/LightingDemandCalculator.java',
      'services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvSimulationEngine.java',
    ],
    summary: (s) =>
      `Java 21 computes solar geometry, seasonal HVAC demand (${s.tempLabel}), exact 20-zone lighting reconciliation (0.0 kW drift), and 8-state EV charging across 26 ports on campus-road-graph-v1.json splines. Non-EV base demand: ${s.baseDemandLabel}; Solar PV: ${s.solarLabel}.`,
    payloadPreview: (s) =>
      `baseDemand=${s.baseDemandLabel} · solar=${s.solarLabel} · tariff=${s.tariffLabel} · bess=50% SoC (static) · drift=0.0 kW`,
    engineeringNote: () =>
      'Single authoritative source of truth: Python stays stateless with zero DB credentials, and control updates persist in PostgreSQL V7 separately from 1 Hz EV sequence ticks.',
    metricBadge: (s) => `${s.baseDemandLabel} base`,
  },
  transport: {
    id: 'transport',
    number: '03',
    title: 'Telemetry Delivery',
    shortTitle: 'Transport',
    subtitle: 'RFC 6455 WS & gzip REST fallback',
    accent: '#255485',
    sourcePaths: [
      'services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvWebSocketConfig.java',
      'services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvTelemetryWebSocketHandler.java',
      'services/core-api/src/main/java/com/energyiq/core/simulation/CampusSimulationController.java',
    ],
    summary: (_s, t) =>
      t === 'ws'
        ? 'Locally, EvTelemetryWebSocketHandler pushes trimmed schema 1.0.0 SIMULATED SNAPSHOT frames at 1 Hz over plain RFC 6455 (/ws/v1/simulation/campus). First-frame AUTH verifies X-Session-Token within 5 s before emitting any telemetry or starting EvSessionTicker.'
        : 'Behind Cloudflare Access staging (where WebSocket upgrades return HTTP 426), the client switches cleanly to bounded 2-second GET /api/v1/simulation/campus polling, compressing 38,455 B raw JSON to 5,936 B gzip (84.6% smaller).',
    payloadPreview: (_s, t) =>
      t === 'ws'
        ? 'ws /ws/v1/simulation/campus · 1 Hz push · first-frame AUTH (5s TTL) · -39.4% trimmed raw'
        : 'GET /api/v1/simulation/campus · 2s poll · 5,936 B gzip (84.6% reduction) · ~10.69 MB/hr',
    engineeringNote: (t) =>
      t === 'ws'
        ? 'Keeping the session token out of the WebSocket query string prevents credential leaks in proxy/access logs; origins are strictly allowlisted with wildcard rejected.'
        : 'Dual-mode transport avoids forcing paid proxy upgrades while keeping staging well inside a 512 MiB memory envelope (~1,800 req/visitor-hr).',
    metricBadge: (_s, t) => (t === 'ws' ? '1 Hz · WS' : '2 s · gzip'),
  },
  state: {
    id: 'state',
    number: '04',
    title: 'Frontend State',
    shortTitle: 'React State',
    subtitle: 'Query cache & atmosphere derivation',
    accent: '#5335a6',
    sourcePaths: [
      'apps/web/src/features/campus-twin/lib/useCampusTelemetryStream.ts',
      'apps/web/src/features/campus-twin/environment/atmosphere.ts',
      'apps/web/src/pages/CampusPage.tsx',
    ],
    summary: (s, t) =>
      `useCampusTelemetryStream validates provenance === 'SIMULATED' and writes snapshots into the shared TanStack Query cache (['campus-simulation']). CampusPage derives ${s.skyState} via resolveAtmosphere() (nightFactor ${s.nightFactorLabel}) while tracking stale (>4.5 s) and ${t === 'ws' ? 'sequence-gap resync (+5)' : 'polling failure'} states.`,
    payloadPreview: (s, t) =>
      `cache=['campus-simulation'] · status=${t === 'ws' ? 'LIVE' : 'POLLING_FALLBACK'} · nightFactor=${s.nightFactorLabel} · staleAfter=4500ms`,
    engineeringNote: () =>
      'Only engineering routes (/engineering*) pause this hook automatically, keeping the publication offline-safe without clearing active sessionStorage credentials.',
    metricBadge: (s) => `nightFactor ${s.nightFactorLabel}`,
  },
  viz: {
    id: 'viz',
    number: '05',
    title: 'Visualization Layer',
    shortTitle: 'Three.js',
    subtitle: '3D scene, flows, EVs & 2D fallback',
    accent: '#0f695f',
    sourcePaths: [
      'apps/web/src/features/campus-twin/scene/CampusCanvas.tsx',
      'apps/web/src/features/campus-twin/scene/FeederRoutes.tsx',
      'apps/web/src/features/campus-twin/scene/vehicles/EvVehiclesLayer.tsx',
      'apps/web/src/features/campus-twin/fallback/CampusFallback2D.tsx',
    ],
    summary: (s) =>
      `CampusCanvas maps authoritative state to 15 Meshopt GLBs (724 draw calls, 57–61 fps on M4 Pro): EnvironmentRig shifts sky/lighting (${s.lightingState}), WeatherEffects renders ${s.weatherEffect.toLowerCase()}, FeederRoutes drives ${s.solarActive ? `emerald Solar (${s.solarLabel})` : 'paused Solar (0.0 kW)'} + amber Grid pulses, and EvVehiclesLayer animates ${s.evSummary}.`,
    payloadPreview: (s) =>
      `GLBs=15 (3.1 MB) · drawCalls=724 · solarPulse=${s.solarActive ? 'ACTIVE' : 'PAUSED'} · fallback=CampusFallback2D`,
    engineeringNote: () =>
      'LabelProjector projects 3D anchor coordinates directly onto DOM refs inside useFrame(), preventing React re-renders on every animation frame.',
    metricBadge: () => '724 draw calls',
  },
};

const MAX_GRID_CAP_KW = 5000;

/**
 * Chapter 03 interactive engineering visualization:
 * Traces how EnergyIQ turns authoritative Java simulation data into a synchronized 3D twin.
 */
export function SimulationPipelineFlow() {
  const [scenarioId, setScenarioId] = useState<PipelineScenarioId>('day');
  const [transport, setTransport] = useState<TransportMode>('ws');
  const [selectedStage, setSelectedStage] = useState<StageId>('engine');

  const scenario = PIPELINE_SCENARIOS[scenarioId];
  const stage = STAGE_SPECS[selectedStage];
  const transportAccent = transport === 'ws' ? '#255485' : '#874807';
  const demandPct = Math.min(100, Math.round((scenario.baseDemandKw / MAX_GRID_CAP_KW) * 100));
  const solarPct = Math.min(100, Math.round((scenario.solarKw / 1200) * 100));

  const onStageKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedStage(STAGE_ORDER[(idx + 1) % STAGE_ORDER.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedStage(STAGE_ORDER[(idx - 1 + STAGE_ORDER.length) % STAGE_ORDER.length]);
    }
  };

  return (
    <section
      aria-labelledby="sim-to-viz-heading"
      className="my-8 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      {/* Top editorial control header */}
      <div className="flex flex-col gap-3 border-b border-[var(--pub-border)] px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-[56ch]">
          <p className="eiq-code inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0f695f]">
            <DomainGlyph kind="cube" className="h-3.5 w-3.5" />
            <span>From Simulation to Visualization</span>
          </p>
          <h3 id="sim-to-viz-heading" className="mt-1 text-base font-bold text-[var(--pub-ink)] sm:text-lg">
            How EnergyIQ Synchronizes Physics into a 3D Twin
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            Switch scenario or transport mode to trace how authoritative values propagate across five layers. Select any stage to inspect exact contracts and files.
          </p>
        </div>

        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <div role="group" aria-label="Pipeline simulation scenario" className="flex flex-wrap gap-1 text-xs">
            {(Object.keys(PIPELINE_SCENARIOS) as PipelineScenarioId[]).map((id) => {
              const active = scenarioId === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScenarioId(id)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                    active
                      ? 'bg-[#1B3528] text-[#F1F5EF]'
                      : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
                  }`}
                >
                  {PIPELINE_SCENARIOS[id].label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Telemetry transport mode"
            className="flex gap-1 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={transport === 'ws'}
              onClick={() => setTransport('ws')}
              className={`eiq-code cursor-pointer rounded px-2 py-1 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#255485] ${
                transport === 'ws'
                  ? 'bg-[#255485] text-white'
                  : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
              }`}
            >
              WS 1 Hz
            </button>
            <button
              type="button"
              aria-pressed={transport === 'rest'}
              onClick={() => setTransport('rest')}
              className={`eiq-code cursor-pointer rounded px-2 py-1 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#874807] ${
                transport === 'rest'
                  ? 'bg-[#874807] text-white'
                  : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
              }`}
            >
              REST 2 s
            </button>
          </div>
        </div>
      </div>

      {/* Desktop SVG signal rail connecting the 5 interactive stages */}
      <div className="px-5 pt-4">
        <div className="hidden md:block" aria-hidden="true">
          <svg viewBox="0 0 920 34" className="h-8 w-full overflow-visible">
            {/* Base track */}
            <line x1="92" y1="17" x2="828" y2="17" stroke="#d5d1c0" strokeWidth="2" />
            {/* Animated propagation segments */}
            <line
              x1="92"
              y1="17"
              x2="276"
              y2="17"
              stroke="#1a5229"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              className="eiq-flow-line"
            />
            <line
              x1="276"
              y1="17"
              x2="460"
              y2="17"
              stroke={transportAccent}
              strokeWidth="2.5"
              strokeDasharray={transport === 'ws' ? '6 5' : '3 7'}
              className="eiq-flow-line"
            />
            <line
              x1="460"
              y1="17"
              x2="644"
              y2="17"
              stroke="#5335a6"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              className="eiq-flow-line"
            />
            <line
              x1="644"
              y1="17"
              x2="828"
              y2="17"
              stroke={scenario.solarActive ? '#0f695f' : '#874807'}
              strokeWidth="2.5"
              strokeDasharray="6 6"
              className="eiq-flow-line"
            />
            {STAGE_ORDER.map((id, idx) => {
              const cx = 92 + idx * 184;
              const isSelected = selectedStage === id;
              const color = id === 'transport' ? transportAccent : STAGE_SPECS[id].accent;
              return (
                <g key={id}>
                  <circle
                    cx={cx}
                    cy="17"
                    r={isSelected ? '9' : '6'}
                    fill={isSelected ? color : '#faf8f2'}
                    stroke={color}
                    strokeWidth="2.5"
                    style={{ transition: 'all 220ms ease' }}
                  />
                  {isSelected && <circle cx={cx} cy="17" r="3" fill="#faf8f2" />}
                </g>
              );
            })}
          </svg>
        </div>

        {/* 5-Stage Interactive Selector Grid (hairline editorial strips, not heavy boxes) */}
        <div
          role="group"
          aria-label="Simulation-to-visualization pipeline stages"
          className="grid grid-cols-1 gap-2 md:mt-1 md:grid-cols-5 md:gap-2.5"
        >
          {STAGE_ORDER.map((id, idx) => {
            const spec = STAGE_SPECS[id];
            const isSelected = selectedStage === id;
            const accent = id === 'transport' ? transportAccent : spec.accent;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedStage(id)}
                onKeyDown={(e) => onStageKeyDown(e, idx)}
                className={`group flex cursor-pointer flex-col justify-between border-l-2 px-3 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] md:border-l-0 md:border-t-2 md:rounded-b-lg ${
                  isSelected
                    ? 'bg-[#efeadd]'
                    : 'bg-[#f8f6ef] hover:bg-[#f2eee3]'
                }`}
                style={{
                  borderColor: isSelected ? accent : 'rgba(27, 53, 40, 0.16)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="eiq-code text-[10.5px] font-bold" style={{ color: accent }}>
                      {spec.number}
                    </span>
                    <span className="eiq-code text-[10px] text-[var(--pub-ink-muted)] tabular-nums">
                      {spec.metricBadge(scenario, transport)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-bold leading-snug text-[var(--pub-ink)]">
                    {spec.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--pub-ink-muted)]">
                    {spec.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Downstream Propagation Snapshot (SVG schematic bars, no heavy charts) */}
        <div
          aria-label="Propagated scenario output values"
          className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--pub-border)] py-3.5 sm:grid-cols-3"
        >
          {/* Base Demand vs 5,000 kW Cap */}
          <div>
            <div className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--pub-ink)]">Non-EV base demand</span>
              <span className="eiq-code font-bold text-[#1B3528] tabular-nums">
                {scenario.baseDemandLabel} <span className="font-normal text-[var(--pub-ink-muted)]">/ 5,000</span>
              </span>
            </div>
            <svg viewBox="0 0 240 12" className="mt-1.5 h-3 w-full" aria-hidden="true">
              <rect x="0" y="2" width="240" height="8" rx="4" fill="#e5e1d4" />
              <rect
                x="0"
                y="2"
                width={(demandPct / 100) * 240}
                height="8"
                rx="4"
                fill={scenario.id === 'winter' ? '#874807' : '#1B3528'}
                style={{ transition: 'width 320ms ease, fill 260ms ease' }}
              />
            </svg>
            <p className="mt-1 text-[10.5px] text-[var(--pub-ink-muted)]">
              {demandPct}% of substation cap · tariff {scenario.tariffLabel}
            </p>
          </div>

          {/* Solar PV Generation & Feeder Pulse */}
          <div>
            <div className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--pub-ink)]">Solar PV feeder</span>
              <span className="eiq-code font-bold text-[#1a7532] tabular-nums">
                {scenario.solarLabel}
              </span>
            </div>
            <svg viewBox="0 0 240 12" className="mt-1.5 h-3 w-full" aria-hidden="true">
              <rect x="0" y="2" width="240" height="8" rx="4" fill="#e5e1d4" />
              <rect
                x="0"
                y="2"
                width={scenario.solarActive ? Math.max(8, (solarPct / 100) * 240) : 0}
                height="8"
                rx="4"
                fill="#1a7532"
                style={{ transition: 'width 320ms ease' }}
              />
              {scenario.solarActive && (
                <line
                  x1="4"
                  y1="6"
                  x2={Math.max(12, (solarPct / 100) * 240 - 4)}
                  y2="6"
                  stroke="#d9f4df"
                  strokeWidth="2"
                  strokeDasharray="6 6"
                  className="eiq-flow-line"
                />
              )}
            </svg>
            <p className="mt-1 text-[10.5px] text-[var(--pub-ink-muted)]">
              {scenario.solarActive ? 'Directional pulse active in 3D scene' : 'Pulse paused at 0.0 kW (nighttime)'}
            </p>
          </div>

          {/* Synchronized 3D Atmosphere Swatch */}
          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 56 40"
              className="h-10 w-14 shrink-0 overflow-hidden rounded-md border border-[var(--pub-border)]"
              aria-hidden="true"
            >
              <rect
                x="0"
                y="0"
                width="56"
                height="40"
                fill={scenario.atmosphereHex}
                style={{ transition: 'fill 320ms ease' }}
              />
              <rect x="0" y="29" width="56" height="11" fill={scenario.id === 'night' ? '#1c2f25' : scenario.id === 'winter' ? '#dce4e8' : '#b7ccb0'} />
              <rect x="13" y="15" width="13" height="16" fill={scenario.id === 'night' ? '#3d2c28' : '#6e4c41'} />
              <rect x="30" y="19" width="15" height="12" fill={scenario.id === 'night' ? '#585249' : '#b0a792'} />
              <rect x="16" y="20" width="3" height="4" fill={scenario.windowGlow} style={{ transition: 'fill 300ms ease' }} />
              <rect x="21" y="20" width="3" height="4" fill={scenario.windowGlow} style={{ transition: 'fill 300ms ease' }} />
              <rect x="33" y="23" width="3" height="4" fill={scenario.windowGlow} style={{ transition: 'fill 300ms ease' }} />
              <rect x="39" y="23" width="3" height="4" fill={scenario.windowGlow} style={{ transition: 'fill 300ms ease' }} />
            </svg>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[var(--pub-ink)]">{scenario.skyState}</div>
              <p className="mt-0.5 text-[10.5px] text-[var(--pub-ink-muted)]">
                {scenario.lightingState} · {scenario.tempLabel}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Stage Inspector */}
      <div
        role="region"
        aria-live="polite"
        aria-label={`Details for stage ${stage.number} ${stage.title}`}
        className="border-t border-[var(--pub-border)] bg-[#faf8f2] px-5 py-4"
        style={{
          borderLeft: `3px solid ${selectedStage === 'transport' ? transportAccent : stage.accent}`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[var(--pub-ink)]">
            <span
              className="eiq-code mr-1.5"
              style={{ color: selectedStage === 'transport' ? transportAccent : stage.accent }}
            >
              {stage.number}
            </span>
            {stage.title}
          </h4>
          <span className="eiq-code rounded bg-[#ebe8dc] px-2 py-0.5 text-[10.5px] font-medium text-[#1B3528]">
            {stage.payloadPreview(scenario, transport)}
          </span>
        </div>

        <p className="mt-2 max-w-[82ch] text-xs leading-relaxed text-[#283429]">
          {stage.summary(scenario, transport)}
        </p>

        <p className="mt-2 max-w-[82ch] text-[11.5px] leading-relaxed text-[#354236]">
          <strong className="text-[var(--pub-ink)]">Engineering note:</strong> {stage.engineeringNote(transport)}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[var(--pub-ink-muted)]">
          <span className="font-semibold text-[var(--pub-ink)]">Source:</span>
          {stage.sourcePaths.map((p) => (
            <code key={p} className="eiq-code break-all text-[#354236]">
              {p.split('/').slice(-2).join('/')}
            </code>
          ))}
        </div>
      </div>

      {/* Provenance footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pub-border)] bg-[var(--pub-paper)] px-5 py-2 text-[11px] text-[var(--pub-ink-muted)]">
        <span>
          Verified non-EV base profile: <code className="eiq-code text-[#1a5229]">campus-deterministic-profiles-v1.json</code> (SIMULATED).
        </span>
        <span className="eiq-code">Arrow keys navigate stages · Offline-safe</span>
      </div>
    </section>
  );
}
