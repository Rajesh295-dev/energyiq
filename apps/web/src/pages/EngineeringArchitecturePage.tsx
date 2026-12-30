import { ADR_DECISION_INDEX } from '../features/engineering/data/architectureAndJournalData';
import type { ComparisonTableData, EngineeringSubRoute } from '../features/engineering/data/types';
import { ArchitectureEvolutionExplorer } from '../features/engineering/components/ArchitectureEvolutionExplorer';
import {
  DecisionRecordCard,
  TechnicalComparisonTable,
} from '../features/engineering/components/EditorialBlocks';

interface EngineeringArchitecturePageProps {
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
}

const SERVICE_BOUNDARIES_TABLE: ComparisonTableData = {
  id: 'arch-service-boundaries',
  title: 'Approved Runtime Topology & Ownership Boundaries',
  caption: 'Authoritative data ownership, transport modes, and isolation rules across EnergyIQ services.',
  provenance: 'MEASURED',
  headers: ['Service / Layer', 'Primary Runtime', 'Owns / Responsibilities', 'Boundary Rule'],
  rows: [
    {
      label: 'Web Client & Edge Gateway',
      values: [
        'React 19 + TS + Cloudflare Worker',
        '3D/2D Twin UI, bounded anonymous gateway, preview Access, reserved-route 403 block, SPA routing',
        'Injects server-to-server origin header; never exposes secrets in dist/',
      ],
    },
    {
      label: 'Core API & Simulation Engine',
      values: [
        'Java 21 + Spring Boot 3.4.5',
        'PostgreSQL V1–V7, physics, EV 1 Hz WS, session credentials, V6/V7 single-TX proposal + controls',
        'Fails closed on Origin Auth; independent of AI Engine availability',
      ],
      highlight: true,
    },
    {
      label: 'Applied AI & Optimization Engine',
      values: [
        'Python 3.12 + FastAPI + uv',
        'phase4-v2.0.0 HGB/IF inference, OR-Tools CBC MILP, 7 MCP tools; orchestrates conversational inference',
        'Stateless compute (zero DB creds); private network only; CpuAdmissionGuard(2)',
      ],
    },
    {
      label: 'Conversational Inference (External Provider)',
      values: [
        'GroqCloud · openai/gpt-oss-20b',
        'Natural-language interpretation and tool-grounded explanations; optional Ollama and deterministic fallback',
        'Server-side credentials; bounded budgets and tools; no direct DB access or state mutation',
      ],
    },
    {
      label: 'Operational Data Store',
      values: [
        'PostgreSQL 16.16 (Flyway V1–V7)',
        '14 assets, 14 feeders, 20 lighting zones, V5 FOG, V6 proposals, V7 visitor_simulation_controls',
        'Single-owner Core API access; public TCP proxy removed in staging',
      ],
    },
  ],
  footnote: 'Root contracts/ (OpenAPI YAML + JSON Schema + shared EV road graph + campus-physics-v1.json) validated by scripts/validate_contracts.py (9/9 PASS).',
  evidenceIds: ['EIQ-EV-01', 'EIQ-EV-05', 'EIQ-EV-08', 'EIQ-EV-09', 'EIQ-EV-13'],
};

export function EngineeringArchitecturePage({
  onNavigateSubRoute,
}: EngineeringArchitecturePageProps) {
  return (
    <div className="eiq-pub-enter mx-auto w-full max-w-[1160px] px-4 pb-16 pt-8 sm:px-6 lg:pt-12">
      <header className="border-b border-[var(--pub-border)] pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[70ch]">
            <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
              Inside EnergyIQ &middot; Engineering an Intelligent Software System
            </p>
            <h1 className="eiq-pub-serif mt-1.5 text-3xl font-semibold tracking-tight text-[var(--pub-ink)] sm:text-4xl">
              System Architecture &amp; Decision Ledger
            </h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-[#2c382d]">
              Interactive evolution across seven milestone stages (through Cloud Prep / V6), current runtime boundaries (Flyway V1–V7 and phase4-v2.0.0), and all ten Architectural Decision Records (ADR-0001 through ADR-0010) ordered sequentially.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateSubRoute('overview')}
              className="cursor-pointer rounded-full border border-[var(--pub-border-strong)] bg-[var(--pub-paper)] px-3.5 py-1.5 text-xs font-semibold text-[#1f3a25] hover:bg-[#ebe8dc]"
            >
              &#8592; Case Study
            </button>
            <button
              type="button"
              onClick={() => onNavigateSubRoute('journal')}
              className="cursor-pointer rounded-full bg-[#1B3528] px-3.5 py-1.5 text-xs font-semibold text-[#F1F5EF] hover:bg-[#14291f]"
            >
              Engineering Log &#8594;
            </button>
          </div>
        </div>
      </header>

      <div className="mt-8 space-y-10">
        <ArchitectureEvolutionExplorer />

        <TechnicalComparisonTable table={SERVICE_BOUNDARIES_TABLE} />

        <section aria-labelledby="adr-ledger-heading">
          <div className="border-b border-[var(--pub-border)] pb-3">
            <h2 id="adr-ledger-heading" className="eiq-pub-serif text-2xl font-semibold text-[var(--pub-ink)]">
              Architectural Decision Records (ADR-0001 – ADR-0010)
            </h2>
            <p className="mt-1 text-sm text-[var(--pub-ink-muted)]">
              Ordered chronologically with problem statement, constraints, evaluated options (including superseded ADR-0002), trade-offs, and GitHub links.
            </p>
          </div>

          <div className="mt-4 space-y-4">
            {ADR_DECISION_INDEX.map((adr) => (
              <DecisionRecordCard key={adr.id} decision={adr} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
