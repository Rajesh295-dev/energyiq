import { useState } from 'react';
import decisionEvalSnapshot from '../data/decisionEvalSnapshot.json';
import { DomainGlyph } from './PublicationVisuals';

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const V2 = decisionEvalSnapshot.authoritativeV2;
const V2_Z = V2.anomalyAblation.zScoreOnly3p5;
const V2_Z_EVT = V2.anomalyAblation.zScoreOnlyEvent;
const V2_IF = V2.anomalyAblation.isolationForestOnly;
const V2_COMB = V2.anomalyAblation.combinedIfAndZ3p5;
const V2_COMB_EVT = V2.anomalyAblation.combinedEvent;

interface BarScenario {
  name: string;
  base: number;
  det: number;
  ml: number;
  oracle: number;
  detMs: string;
  mlMs: string;
  winner: 'Det' | 'ML';
}

const V2_BAR_SCENARIOS: BarScenario[] = V2.scenarios
  .filter((s) => ['heldout_fall_clear', 'heldout_fall_rain', 'heldout_winter_clear', 'heldout_winter_snow'].includes(s.scenarioId))
  .map((s) => ({
    name:
      s.scenarioId === 'heldout_fall_clear'
        ? 'Fall Clear (Nov 01)'
        : s.scenarioId === 'heldout_fall_rain'
          ? 'Fall Rain (Nov 06)'
          : s.scenarioId === 'heldout_winter_clear'
            ? 'Winter Clear (Dec 01)'
            : 'Winter Snow (Dec 13)',
    base: s.baselineCostUsd,
    det: s.detOptCostUsd,
    ml: s.mlOptCostUsd,
    oracle: s.oracleCostUsd,
    detMs: `${s.detSolveTimeMs} ms`,
    mlMs: `${s.mlSolveTimeMs} ms`,
    winner: s.detOptCostUsd <= s.mlOptCostUsd ? 'Det' : 'ML',
  }));

const V1_BAR_SCENARIOS: BarScenario[] = decisionEvalSnapshot.scenarios
  .filter((s) => ['heldout_fall_clear', 'heldout_winter_clear', 'heldout_winter_snow'].includes(s.scenarioId))
  .map((s) => ({
    name:
      s.scenarioId === 'heldout_fall_clear'
        ? 'Fall Clear (Nov 10)'
        : s.scenarioId === 'heldout_winter_clear'
          ? 'Winter Clear (Dec 22)'
          : 'Winter Snow (Dec 24)',
    base: s.baselineCostUsd,
    det: s.detOptCostUsd,
    ml: s.mlOptCostUsd,
    oracle: s.oracleCostUsd,
    detMs: `${s.detSolveTimeMs} ms`,
    mlMs: `${s.mlSolveTimeMs.toLocaleString('en-US')} ms`,
    winner: s.detOptCostUsd <= s.mlOptCostUsd ? 'Det' : 'ML',
  }));

/**
 * Vercel-inspired Deep Botanical Forest dark data stage (Chapter 04).
 * Replaces horizontally clipped mobile tables with crisp responsive comparative bars
 * plus an anomaly ablation dumbbell chart.
 */
export function DarkBenchmarkStage() {
  const [dataset, setDataset] = useState<'v2' | 'v1'>('v2');
  const rows = dataset === 'v2' ? V2_BAR_SCENARIOS : V1_BAR_SCENARIOS;
  const maxCost = Math.max(...rows.map((r) => r.base));

  return (
    <section
      aria-labelledby="dark-stage-heading"
      className="my-8 overflow-hidden rounded-2xl border border-[#355041] bg-[#14261c] p-5 text-[#F1F5EF] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#355041] pb-4">
        <div className="max-w-[60ch]">
          <p className="eiq-code inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A9C2B0]">
            <DomainGlyph kind="ai" className="h-3.5 w-3.5 text-[#4ADE80]" />
            <span>Comparative Evaluation · Held-Out Replay (SIMULATED)</span>
          </p>
          <h3 id="dark-stage-heading" className="mt-1.5 text-lg font-bold tracking-tight text-[#F1F5EF] sm:text-xl">
            {dataset === 'v2'
              ? 'v2 Authoritative: Deterministic Opt beats ML in 5/6 scenarios'
              : 'v1 Archived: Historical Phase 8B benchmark (preserved)'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#A9C2B0]">
            {dataset === 'v2'
              ? 'campus_year_v2 (Java-exported, 0.0 kW drift) · tariff-campus-java-v1 · phase4-v2.0.0. Differences from v1 reflect dataset, tariff, dates, and retrained models together, not physics alone.'
              : 'Historical report preserved untouched · tariff-spec007-historical-v1 · phase4-v1.0.0.'}
          </p>
        </div>

        <div role="group" aria-label="Evaluation dataset version" className="flex shrink-0 gap-1.5 text-xs">
          <button
            type="button"
            aria-pressed={dataset === 'v2'}
            onClick={() => setDataset('v2')}
            className={`cursor-pointer rounded-full px-3 py-1.5 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80] ${
              dataset === 'v2'
                ? 'bg-[#4ADE80] text-[#102016]'
                : 'border border-[#476755] text-[#D7E6DA] hover:bg-[#1E3A2A]'
            }`}
          >
            v2 Authoritative
          </button>
          <button
            type="button"
            aria-pressed={dataset === 'v1'}
            onClick={() => setDataset('v1')}
            className={`cursor-pointer rounded-full px-3 py-1.5 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80] ${
              dataset === 'v1'
                ? 'bg-[#FBBF24] text-[#1F1606]'
                : 'border border-[#476755] text-[#D7E6DA] hover:bg-[#1E3A2A]'
            }`}
          >
            v1 Archived
          </button>
        </div>
      </div>

      {/* Comparative dispatch bars (zero clipped mobile digits) */}
      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
        {rows.map((r) => (
          <div key={r.name} className="border-t border-[#2E483A] pt-3.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-semibold text-[#F1F5EF]">
              <span>{r.name}</span>
              <span
                className={`eiq-code rounded px-2 py-0.5 text-[10.5px] font-bold ${
                  r.winner === 'Det'
                    ? 'bg-[#1D4A2E] text-[#86EFAC]'
                    : 'bg-[#34265E] text-[#DDD6FE]'
                }`}
              >
                Lowest: {r.winner}
              </span>
            </div>

            <div className="eiq-code mt-2.5 space-y-2 tabular-nums">
              {[
                { label: 'Base', val: r.base, color: '#6E8577', text: '#C5D5CA' },
                { label: `Det (${r.detMs})`, val: r.det, color: '#4ADE80', text: '#86EFAC' },
                { label: `ML (${r.mlMs})`, val: r.ml, color: '#A78BFA', text: '#DDD6FE' },
                { label: 'Oracle', val: r.oracle, color: '#FBBF24', text: '#FDE68A' },
              ].map((bar) => (
                <div key={bar.label} className="grid grid-cols-[100px_minmax(0,1fr)_84px] items-center gap-2">
                  <span style={{ color: bar.text }} className="truncate text-[11px]">
                    {bar.label}
                  </span>
                  <div className="h-2 overflow-hidden rounded-full bg-[#243B2E]">
                    <div
                      className="h-full rounded-full transition-[width] duration-200 ease-out"
                      style={{
                        width: `${Math.max(8, (bar.val / maxCost) * 100).toFixed(1)}%`,
                        backgroundColor: bar.color,
                      }}
                    />
                  </div>
                  <span className="text-right text-[11.5px] font-medium text-[#F1F5EF]">
                    {formatUsd(bar.val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Anomaly Ablation Dumbbell Chart */}
      <div className="mt-6 border-t border-[#355041] pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#F1F5EF]">
            Multi-Fault Anomaly Ablation (44 Events · 326 Fault / 5,530 Normal)
          </h4>
          <span className="eiq-code text-[11px] text-[#A9C2B0]">
            ● Sample F1 &nbsp; ○ Precision &nbsp; (0.0–1.0)
          </span>
        </div>

        <div className="mt-3.5 space-y-3 text-xs">
          {[
            {
              name: '|z| >= 3.5 only',
              f1: V2_Z.f1,
              prec: V2_Z.precision,
              color: '#4ADE80',
              meta: `${V2_Z_EVT.meanDetectionDelayMinutes} min · ${V2_Z.falsePositives} FP`,
            },
            {
              name: 'IsolationForest only',
              f1: V2_IF.f1,
              prec: V2_IF.precision,
              color: '#A78BFA',
              meta: `47.9 min · ${V2_IF.falsePositives} FP`,
            },
            {
              name: 'Combined IF + |z|>=3.5',
              f1: V2_COMB.f1,
              prec: V2_COMB.precision,
              color: '#FBBF24',
              meta: `${V2_COMB_EVT.meanDetectionDelayMinutes} min · ${V2_COMB.falsePositives} FP`,
            },
          ].map((row) => (
            <div
              key={row.name}
              className="grid grid-cols-1 gap-1.5 sm:grid-cols-[175px_minmax(0,1fr)_126px] sm:items-center sm:gap-3"
            >
              <span className="font-medium text-[#E6EFE8]">{row.name}</span>
              <div className="relative h-6 rounded-md bg-[#20382B]">
                <div
                  className="absolute top-2.5 h-1 rounded-full"
                  style={{
                    left: `${(row.f1 * 100).toFixed(2)}%`,
                    width: `${((row.prec - row.f1) * 100).toFixed(2)}%`,
                    backgroundColor: row.color,
                  }}
                />
                <span
                  title={`F1 ${row.f1.toFixed(4)}`}
                  className="absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full"
                  style={{ left: `${(row.f1 * 100).toFixed(2)}%`, backgroundColor: row.color }}
                />
                <span
                  title={`Precision ${row.prec.toFixed(4)}`}
                  className="absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 bg-[#14261c]"
                  style={{ left: `${(row.prec * 100).toFixed(2)}%`, borderColor: row.color }}
                />
              </div>
              <span className="eiq-code text-[11px] font-medium text-[#C5D5CA] sm:text-right">
                {row.meta}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[11.5px] leading-relaxed text-[#A9C2B0]">
          The simpler <span className="eiq-code text-[#86EFAC]">|z| &gt;= 3.5</span> baseline beat IsolationForest on both F1 ({V2_Z.f1.toFixed(4)} vs. {V2_IF.f1.toFixed(4)}) and detection delay ({V2_Z_EVT.meanDetectionDelayMinutes} vs. 47.9 min). Combining both achieved highest precision ({V2_COMB.precision.toFixed(4)}) and fewest false positives ({V2_COMB.falsePositives}).
        </p>
      </div>
    </section>
  );
}

type FlowCaseKey = 'happy' | 'tamper' | 'stale' | 'replay';

const PROPOSAL_FLOWS: Record<
  FlowCaseKey,
  {
    label: string;
    guardText: string;
    outcomeTitle: string;
    outcomeCopy: string;
    detail: string;
    ok: boolean;
  }
> = {
  happy: {
    label: 'Single-TX Happy Path',
    guardText: 'SHA-256 hash matches, season/weather valid, control_revision unchanged.',
    outcomeTitle: '5. Single PG TX',
    outcomeCopy: 'Proposal APPLIED & visitor_simulation_controls commit together.',
    detail:
      'Because control_revision is decoupled from the 1 Hz EV telemetry sequence, live vehicle ticks do not falsely invalidate pending approvals. Footprint: ~512 B/row (≤ ~256 KiB data at 500 sessions; zero 1 Hz EV writes).',
    ok: true,
  },
  tamper: {
    label: 'Tamper (422)',
    guardText: 'Canonical payload SHA-256 mismatch detected prior to execution.',
    outcomeTitle: 'Rejected · HTTP 422',
    outcomeCopy: 'Proposal marked REJECTED; control state remains untouched.',
    detail:
      'Modified parameters cannot bypass server-side canonical JSON hashing or field allowlists. Zero mutation reaches simulation controls.',
    ok: false,
  },
  stale: {
    label: 'Stale Rev (409)',
    guardText: 'control_revision advanced via manual edit, weather, or clock change.',
    outcomeTitle: 'Rejected · HTTP 409',
    outcomeCopy: 'Stale approval blocked; operator must request a fresh proposal.',
    detail:
      'Even a clock-only update increments control_revision, guaranteeing approvals only apply against the state the operator inspected.',
    ok: false,
  },
  replay: {
    label: 'Double Approval (409)',
    guardText: 'Conditional UPDATE ... WHERE status = PENDING matches 0 rows.',
    outcomeTitle: 'Rejected · HTTP 409',
    outcomeCopy: 'Concurrent approval race yields exactly 1 APPLIED / 1 409.',
    detail:
      'Verified by automated concurrency tests: duplicate or concurrent approvals cannot apply a proposal twice.',
    ok: false,
  },
};

/**
 * Figma-inspired animated state-flow diagram for Chapter 05 (V6/V7 Proposal Integrity).
 * Explicitly frames TransactionSynchronization.afterCommit() as evaluated & rejected in analysis.
 */
export function ProposalTransactionStepper() {
  const [flowKey, setFlowKey] = useState<FlowCaseKey>('happy');
  const flow = PROPOSAL_FLOWS[flowKey];

  return (
    <section
      aria-labelledby="proposal-stepper-heading"
      className="my-8 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pub-border)] pb-4">
        <div className="max-w-[58ch]">
          <p className="eiq-code inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            <DomainGlyph kind="shield" className="h-3.5 w-3.5" />
            <span>Interactive State Flow · Flyway V6 / V7</span>
          </p>
          <h3 id="proposal-stepper-heading" className="mt-1 text-base font-bold text-[var(--pub-ink)] sm:text-lg">
            Human-in-the-Loop Proposal &amp; Single-Transaction Integrity
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            <span className="eiq-code">afterCommit()</span> was <strong>evaluated and rejected during architectural analysis</strong> (before deploying dual-write risk), leading to single-TX <span className="eiq-code">visitor_simulation_controls</span>.
          </p>
        </div>

        <div role="group" aria-label="Proposal approval scenario" className="flex flex-wrap gap-1.5 text-xs">
          {(Object.keys(PROPOSAL_FLOWS) as FlowCaseKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={flowKey === key}
              onClick={() => setFlowKey(key)}
              className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                flowKey === key
                  ? 'bg-[#1B3528] text-[#F1F5EF]'
                  : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
              }`}
            >
              {PROPOSAL_FLOWS[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Animated SVG connector rail on desktop */}
      <div className="mt-4 hidden md:block" aria-hidden="true">
        <svg viewBox="0 0 920 26" className="h-6 w-full">
          <line x1="92" y1="13" x2="828" y2="13" stroke="#cfcbb9" strokeWidth="2" />
          <line
            x1="92"
            y1="13"
            x2={flow.ok ? '828' : '640'}
            y2="13"
            stroke={flow.ok ? '#1a7532' : '#9c5609'}
            strokeWidth="2.5"
            className="eiq-flow-line"
          />
          {[92, 276, 460, 644, 828].map((cx, i) => (
            <circle
              key={cx}
              cx={cx}
              cy="13"
              r="5"
              fill={i === 4 && !flow.ok ? '#9a2c1c' : '#1B3528'}
            />
          ))}
        </svg>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-2.5 md:grid-cols-5">
        <div className="rounded-lg border border-[var(--pub-border)] bg-[#f5f3ea] p-3 text-xs">
          <div className="eiq-code font-bold text-[#5335a6]">1. LLM + Tools</div>
          <p className="mt-1 leading-snug text-[#354236]">7 bounded MCP tools emit JSON. Zero write authority.</p>
        </div>
        <div className="min-w-0 rounded-lg border border-[var(--pub-border)] bg-[#f5f3ea] p-3 text-xs">
          <div className="eiq-code font-bold text-[#1B3528]">2. Core API V6</div>
          <p className="mt-1 leading-snug text-[#354236]">Stores <span className="eiq-code">PENDING</span> row + hash + <span className="eiq-code break-words [overflow-wrap:anywhere]">expected_control_revision</span>.</p>
        </div>
        <div className="rounded-lg border border-[var(--pub-border)] bg-[#f5f3ea] p-3 text-xs">
          <div className="eiq-code font-bold text-[#1a5229]">3. Human Click</div>
          <p className="mt-1 leading-snug text-[#354236]">Operator clicks Approve with <span className="eiq-code">X-Session-Token</span>.</p>
        </div>
        <div className="rounded-lg border border-[var(--pub-border)] bg-[#f5f3ea] p-3 text-xs">
          <div className="eiq-code font-bold text-[#1B3528]">4. Guard Check</div>
          <p className="mt-1 leading-snug text-[#354236]">{flow.guardText}</p>
        </div>
        <div
          className={`rounded-lg border p-3 text-xs transition-colors ${
            flow.ok
              ? 'border-[#b3d9ae] bg-[#e3f1e1] text-[#163d20]'
              : 'border-[#e7c78e] bg-[#fbf0da] text-[#6d4008]'
          }`}
        >
          <div className={`eiq-code font-bold ${flow.ok ? 'text-[#165327]' : 'text-[#9a2c1c]'}`}>
            {flow.outcomeTitle}
          </div>
          <p className="mt-1 leading-snug">{flow.outcomeCopy}</p>
        </div>
      </div>

      <p className="mt-4 border-t border-[var(--pub-border)] pt-3 text-xs leading-relaxed text-[#2c382d]">
        {flow.detail}
      </p>
    </section>
  );
}

/** Chapter 06: 25× concurrent OR-Tools saturation comparison (63.9 s → 74.9 ms). */
export function SaturationReplayStrip() {
  const [mode, setMode] = useState<'guarded' | 'unguarded'>('guarded');

  return (
    <section
      aria-labelledby="sat-heading"
      className="my-7 rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eiq-code inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            <DomainGlyph kind="clock" className="h-3.5 w-3.5" />
            <span>512 MiB Burst Qualification · 25 Simultaneous Solves</span>
          </p>
          <h3 id="sat-heading" className="mt-0.5 text-sm font-bold text-[var(--pub-ink)]">
            CpuAdmissionGuard(2): Tail latency dropped 63.9 s &#8594; 74.9 ms
          </h3>
        </div>
        <div role="group" aria-label="Saturation mode" className="flex gap-1.5 text-xs">
          <button
            type="button"
            aria-pressed={mode === 'unguarded'}
            onClick={() => setMode('unguarded')}
            className={`cursor-pointer rounded-full px-3 py-1 font-semibold ${
              mode === 'unguarded'
                ? 'bg-[#9a2c1c] text-white'
                : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c]'
            }`}
          >
            Before (63.9 s)
          </button>
          <button
            type="button"
            aria-pressed={mode === 'guarded'}
            onClick={() => setMode('guarded')}
            className={`cursor-pointer rounded-full px-3 py-1 font-semibold ${
              mode === 'guarded'
                ? 'bg-[#1B3528] text-[#F1F5EF]'
                : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c]'
            }`}
          >
            After (74.9 ms)
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-2.5 text-xs">
        <div className="grid grid-cols-[120px_minmax(0,1fr)_84px] items-center gap-3">
          <span className="font-medium text-[var(--pub-ink)]">Before · Queued</span>
          <div className="h-3 overflow-hidden rounded-full bg-[#e6e2d5]">
            <div
              className={`h-full rounded-full bg-[#9a2c1c] transition-[width] duration-300 ease-out ${
                mode === 'unguarded' ? 'w-full' : 'w-full opacity-35'
              }`}
            />
          </div>
          <span className="eiq-code text-right font-semibold text-[#9a2c1c]">63,975 ms</span>
        </div>

        <div className="grid grid-cols-[120px_minmax(0,1fr)_84px] items-center gap-3">
          <span className="font-medium text-[var(--pub-ink)]">After · Guarded</span>
          <div className="h-3 overflow-hidden rounded-full bg-[#e6e2d5]">
            <div
              className={`h-full rounded-full bg-[#1a7532] transition-[width] duration-300 ease-out ${
                mode === 'guarded' ? 'w-[12%]' : 'w-[12%] opacity-40'
              }`}
            />
          </div>
          <span className="eiq-code text-right font-semibold text-[#1a5229]">74.9 ms</span>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
        {mode === 'unguarded'
          ? 'Unbounded concurrent OR-Tools CBC calls saturated CPU and RAM simultaneously inside the 512 MiB container cap.'
          : '10 solves returned HTTP 200 and 15 excess requests shed cleanly with HTTP 429 AI_ENGINE_BUSY while AI Engine stayed at 189.2 MiB RSS.'}
      </p>
    </section>
  );
}
