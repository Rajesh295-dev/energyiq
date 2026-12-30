import { useState, type KeyboardEvent } from 'react';
import { DomainGlyph, type DomainGlyphKind } from './PublicationVisuals';

interface EngineeringPillar {
  id: string;
  step: string;
  title: string;
  stack: string;
  detail: string;
  accent: string;
  icon: DomainGlyphKind;
  targetId: string;
}

const HERO_PILLARS: EngineeringPillar[] = [
  {
    id: 'product',
    step: '01',
    title: 'Full-Stack Product',
    stack: 'React 19 · TS · WS / gzip',
    detail: 'Interactive UI, 724 draw calls, 2D fallback',
    accent: '#0f695f',
    icon: 'cube',
    targetId: 'ch-3',
  },
  {
    id: 'core',
    step: '02',
    title: 'State & Transactions',
    stack: 'Java 21 · Spring · PG 16',
    detail: 'Flyway V1–V7, single-TX proposals',
    accent: '#1B3528',
    icon: 'network',
    targetId: 'ch-2',
  },
  {
    id: 'ai',
    step: '03',
    title: 'Applied AI & Agents',
    stack: 'Python 3.12 · OR-Tools · MCP',
    detail: 'Evaluated ML, 7 bounded tools',
    accent: '#5335a6',
    icon: 'ai',
    targetId: 'ch-4',
  },
  {
    id: 'ops',
    step: '04',
    title: 'Cloud & Reliability',
    stack: 'Worker JWT · 512 MiB · CI',
    detail: 'Fail-closed edge, admission guard',
    accent: '#874807',
    icon: 'shield',
    targetId: 'ch-6',
  },
];

/**
 * Compact 4-pillar end-to-end engineering strip placed in the opening hero so
 * modern software engineering reads immediately alongside the domain schematic.
 */
export function HeroEngineeringStrip({
  onJumpToChapter,
}: {
  onJumpToChapter: (chapterId: string) => void;
}) {
  return (
    <nav
      aria-label="Core engineering architecture pillars"
      className="mt-5 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2">
        <span className="eiq-code text-[10.5px] font-semibold uppercase tracking-wider text-[#1a5229]">
          System Scope &middot; End-to-End Engineering Layers
        </span>
        <span className="eiq-code text-[10.5px] text-[var(--pub-ink-muted)]">
          3 runtimes &middot; Contract-first &middot; Select layer to jump
        </span>
      </div>

      {/* Subtle animated signal connector on desktop */}
      <div className="hidden px-4 pt-3 md:block" aria-hidden="true">
        <svg viewBox="0 0 920 12" className="h-3 w-full">
          <line x1="115" y1="6" x2="805" y2="6" stroke="#d5d1c0" strokeWidth="1.5" />
          <line
            x1="115"
            y1="6"
            x2="805"
            y2="6"
            stroke="#1B3528"
            strokeWidth="2"
            strokeDasharray="6 6"
            className="eiq-flow-line"
            opacity="0.55"
          />
          {[115, 345, 575, 805].map((cx, idx) => (
            <circle key={cx} cx={cx} cy="6" r="3.5" fill={HERO_PILLARS[idx].accent} />
          ))}
        </svg>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[var(--pub-border)] sm:grid-cols-2 sm:divide-y-0 md:grid-cols-4 md:divide-x">
        {HERO_PILLARS.map((pillar) => (
          <button
            key={pillar.id}
            type="button"
            onClick={() => onJumpToChapter(pillar.targetId)}
            className="group flex cursor-pointer flex-col items-start px-4 py-3 text-left transition-colors hover:bg-[#f2efe5] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B3528]"
          >
            <span
              className="eiq-code inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider"
              style={{ color: pillar.accent }}
            >
              <DomainGlyph kind={pillar.icon} className="h-3.5 w-3.5" />
              <span>{pillar.step}</span>
            </span>
            <span className="mt-1 text-[13px] font-bold text-[var(--pub-ink)] group-hover:underline underline-offset-2">
              {pillar.title}
            </span>
            <span className="eiq-code mt-0.5 text-[10.5px] font-medium text-[#2c382d]">
              {pillar.stack}
            </span>
            <span className="mt-0.5 text-[11px] leading-snug text-[var(--pub-ink-muted)]">
              {pillar.detail}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}

type ArchNodeId = 'edge' | 'core' | 'db' | 'ai' | 'llm';

interface ArchNodeSpec {
  id: ArchNodeId;
  title: string;
  runtime: string;
  tag: string;
  accent: string;
  fill: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  owns: string;
  boundary: string;
  failureMode: string;
  sourcePath: string;
}

const ARCH_NODE_ORDER: ArchNodeId[] = ['edge', 'core', 'db', 'ai', 'llm'];

const ARCH_NODES: Record<ArchNodeId, ArchNodeSpec> = {
  edge: {
    id: 'edge',
    title: 'Web & Edge Gateway',
    runtime: 'React 19 · Cloudflare Worker',
    tag: 'Zero-Trust Edge',
    accent: '#255485',
    fill: '#e8eef7',
    text: '#163152',
    x: 16,
    y: 72,
    w: 174,
    h: 92,
    owns: 'Renders the interactive 3D/2D product UI and editorial routes; public mode bounds API requests and requires visitor credentials on scoped routes. Protected mode verifies Access JWTs.',
    boundary: 'run_worker_first blocks /actuator*, /v3/api-docs*, and /swagger-ui* with HTTP 403 prior to SPA fallback; injects server-to-server origin header.',
    failureMode: 'When WebSocket upgrades return HTTP 426 at the cloud gateway, client switches automatically to 2s gzipped REST polling (84.6% smaller).',
    sourcePath: 'apps/web/worker.ts',
  },
  core: {
    id: 'core',
    title: 'Core API & State Engine',
    runtime: 'Java 21 · Spring Boot 3.4.5',
    tag: 'Authoritative Owner',
    accent: '#1B3528',
    fill: '#1B3528',
    text: '#F1F5EF',
    x: 256,
    y: 58,
    w: 204,
    h: 120,
    owns: 'Deterministic domain state, 20 lighting zones, EV 8-state ticker (1 Hz WS), X-Session-Token auth, and single-TX proposal validation.',
    boundary: 'Fails closed on OriginAuthFilter; sole owner of database migrations and state mutations. Caps container RSS to 324.7 MiB under 512 MiB sim.',
    failureMode: 'Independent of AI Engine availability. Core product, controls, auth, and monitoring stay online if Python is down.',
    sourcePath: 'services/core-api/.../CampusSimulationService.java',
  },
  db: {
    id: 'db',
    title: 'PostgreSQL 16',
    runtime: 'Flyway V1–V7 · Private Net',
    tag: 'Single-Owner Store',
    accent: '#0f695f',
    fill: '#e6f3f0',
    text: '#0e473f',
    x: 256,
    y: 212,
    w: 204,
    h: 64,
    owns: '14 assets, 20 zones, V6 advisor proposals, and V7 visitor_simulation_controls (~512 B/row, zero 1 Hz EV writes).',
    boundary: 'Private networking only (public TCP proxy removed in staging). Single-TX updates prevent dual-write inconsistency.',
    failureMode: 'Visitor session credentials remain in-memory (2h TTL) and reset on Core API restart; documented honestly as a pending improvement.',
    sourcePath: 'services/core-api/.../V7__visitor_simulation_controls.sql',
  },
  ai: {
    id: 'ai',
    title: 'Applied AI & Optimizer',
    runtime: 'Python 3.12 · FastAPI · uv',
    tag: 'Stateless Compute',
    accent: '#5335a6',
    fill: '#f1ecfc',
    text: '#341e73',
    x: 528,
    y: 58,
    w: 196,
    h: 120,
    owns: 'phase4-v2.0.0 HGB/IF inference, OR-Tools CBC MILP dispatch, 7 schema-checked MCP tools, and CpuAdmissionGuard(2).',
    boundary: 'Zero database credentials and zero write authority over product state; private-networked behind Core API.',
    failureMode: 'Under 25× concurrent solve bursts, admission guard sheds excess calls cleanly (HTTP 429 AI_ENGINE_BUSY, 63.9 s → 74.9 ms).',
    sourcePath: 'services/ai-engine/app/main.py',
  },
  llm: {
    id: 'llm',
    title: 'GroqCloud Inference',
    runtime: 'gpt-oss-20b · Optional local',
    tag: 'Bounded Explanation',
    accent: '#874807',
    fill: '#fbf1df',
    text: '#5e3305',
    x: 786,
    y: 72,
    w: 148,
    h: 92,
    owns: 'GroqCloud hosts openai/gpt-oss-20b for conversational inference. The Advisor uses grounded tools and can propose actions, but does not execute state changes directly; optional Ollama and deterministic fallback keep the provider interface interchangeable.',
    boundary: 'Provider credentials stay server-side. Two-phase reserve/reconcile protects configured budgets (10 RPM / 7,200 TPM / 190,000 TPD); regex screening backs server-side tool allowlists.',
    failureMode: 'Automatically degrades to zero-key DeterministicFallbackProvider with grounded local tool outputs on quota or outage.',
    sourcePath: 'services/ai-engine/app/advisor/engine.py',
  },
};

/**
 * Prominent animated end-to-end architecture diagram for Chapter 02.
 * Balances domain visuals with first-class systems & security architecture.
 */
export function SystemArchitectureFlowDiagram() {
  const [selectedId, setSelectedId] = useState<ArchNodeId>('core');
  const active = ARCH_NODES[selectedId];

  const onNodeKeyDown = (e: KeyboardEvent<SVGGElement>, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedId(ARCH_NODE_ORDER[(idx + 1) % ARCH_NODE_ORDER.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedId(ARCH_NODE_ORDER[(idx - 1 + ARCH_NODE_ORDER.length) % ARCH_NODE_ORDER.length]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId(ARCH_NODE_ORDER[idx]);
    }
  };

  return (
    <section
      aria-labelledby="sys-arch-diagram-heading"
      className="my-8 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pub-border)] px-5 py-4">
        <div className="max-w-[60ch]">
          <p className="eiq-code inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#255485]">
            <DomainGlyph kind="network" className="h-3.5 w-3.5" />
            <span>Interactive System Architecture &middot; Trust &amp; Failure Boundaries</span>
          </p>
          <h3 id="sys-arch-diagram-heading" className="mt-1 text-base font-bold text-[var(--pub-ink)] sm:text-lg">
            Three-Runtime Topology &amp; Cross-Service Data Flow
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            Select any service node to inspect ownership, security boundary rules, graceful degradation behavior, and source file.
          </p>
        </div>
        <span className="eiq-code rounded border border-[var(--pub-border)] bg-[#f5f3ea] px-2.5 py-1 text-[10.5px] font-semibold text-[#1B3528]">
          9/9 contracts verified
        </span>
      </div>

      {/* Responsive SVG Architecture Diagram */}
      <div className="overflow-x-auto bg-[#f8f6ee] px-4 py-4">
        <svg
          viewBox="0 0 950 292"
          role="img"
          aria-label="Interactive three-runtime architecture diagram connecting Cloudflare Worker Edge, Java 21 Core API, private PostgreSQL 16, stateless FastAPI AI Engine, and GroqCloud inference with optional local and deterministic alternatives."
          className="h-auto w-full min-w-[680px]"
        >
          {/* Trust Zone Backdrop: Public Edge vs Private Internal Network */}
          <rect x="234" y="22" width="512" height="260" rx="14" fill="#eef1e9" stroke="#9eb09f" strokeWidth="1.2" strokeDasharray="5 4" />
          <text x="252" y="42" fontSize="10.5" fontWeight="700" fill="#2c4432" letterSpacing="0.06em">
            PRIVATE APPLICATION NETWORK (512 MiB CONTAINER CAPS · NO PUBLIC DB PROXY)
          </text>

          {/* Animated Flow Connectors */}
          {/* Edge -> Core */}
          <line x1="190" y1="118" x2="256" y2="118" stroke="#255485" strokeWidth="2.4" className="eiq-flow-line" />
          <rect x="194" y="95" width="58" height="16" rx="4" fill="#faf8f2" stroke="#c8d5e3" strokeWidth="0.9" />
          <text x="223" y="106" textAnchor="middle" fontSize="8.2" fontWeight="700" fill="#183459">Origin auth</text>

          {/* Core -> DB (Single Owner) */}
          <line x1="358" y1="178" x2="358" y2="212" stroke="#0f695f" strokeWidth="2.4" className="eiq-flow-line" />
          <rect x="368" y="186" width="84" height="16" rx="4" fill="#faf8f2" stroke="#bdd9d3" strokeWidth="0.9" />
          <text x="410" y="197" textAnchor="middle" fontSize="8.8" fontWeight="700" fill="#0d473f">Single-TX V7</text>

          {/* Core -> AI Engine */}
          <line x1="460" y1="118" x2="528" y2="118" stroke="#5335a6" strokeWidth="2.4" className="eiq-flow-line" />
          <rect x="466" y="95" width="56" height="16" rx="4" fill="#faf8f2" stroke="#d0c6ea" strokeWidth="0.9" />
          <text x="494" y="106" textAnchor="middle" fontSize="8.4" fontWeight="700" fill="#341e73">REST JSON</text>

          {/* AI Engine -> LLM */}
          <line x1="724" y1="118" x2="786" y2="118" stroke="#874807" strokeWidth="2.4" strokeDasharray="5 5" className="eiq-flow-line" />
          <rect x="727" y="95" width="56" height="16" rx="4" fill="#faf8f2" stroke="#e4cfa7" strokeWidth="0.9" />
          <text x="755" y="106" textAnchor="middle" fontSize="8.4" fontWeight="700" fill="#613404">Optional</text>

          {/* Subtle "Zero DB Access" indicator from AI to DB */}
          <path d="M 626 178 C 626 244, 520 244, 460 244" fill="none" stroke="#9c5609" strokeWidth="1.2" strokeDasharray="3 4" opacity="0.55" />
          <rect x="524" y="235" width="118" height="17" rx="4" fill="#fbf5e6" stroke="#e4cfa7" strokeWidth="0.9" />
          <text x="583" y="246.5" textAnchor="middle" fontSize="8.8" fontWeight="700" fill="#6d4008">
            Zero DB creds in AI
          </text>

          {/* Interactive Node Cards */}
          {ARCH_NODE_ORDER.map((id, idx) => {
            const node = ARCH_NODES[id];
            const isSelected = selectedId === id;
            return (
              <g
                key={id}
                transform={`translate(${node.x}, ${node.y})`}
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${node.title}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedId(id)}
                onKeyDown={(e) => onNodeKeyDown(e, idx)}
                className="cursor-pointer outline-none"
              >
                {isSelected && (
                  <rect
                    x="-4"
                    y="-4"
                    width={node.w + 8}
                    height={node.h + 8}
                    rx="12"
                    fill="none"
                    stroke={node.accent}
                    strokeWidth="2"
                  />
                )}
                <rect
                  width={node.w}
                  height={node.h}
                  rx="9"
                  fill={node.fill}
                  stroke={node.accent}
                  strokeWidth={isSelected ? '2' : '1.3'}
                />
                <text
                  x={node.w / 2}
                  y={node.h < 76 ? 21 : 26}
                  textAnchor="middle"
                  fontSize="9.2"
                  fontWeight="700"
                  fill={node.text}
                  opacity="0.82"
                  letterSpacing="0.04em"
                >
                  {node.tag.toUpperCase()}
                </text>
                <text
                  x={node.w / 2}
                  y={node.h < 76 ? 39 : 48}
                  textAnchor="middle"
                  fontSize="12.5"
                  fontWeight="700"
                  fill={node.text}
                >
                  {node.title}
                </text>
                <text
                  x={node.w / 2}
                  y={node.h < 76 ? 54 : 69}
                  textAnchor="middle"
                  fontSize="9.8"
                  fill={node.text}
                  opacity="0.88"
                >
                  {node.runtime}
                </text>
                {node.h >= 92 && (
                  <text
                    x={node.w / 2}
                    y={node.h - 14}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="600"
                    fill={node.text}
                    opacity="0.72"
                  >
                    {id === 'edge'
                      ? 'WS 1 Hz · 2s gzip fallback'
                      : id === 'core'
                        ? '324.7 MiB peak · Independent'
                        : id === 'ai'
                          ? '189.2 MiB · 7 MCP tools'
                          : 'Zero-key fallback ready'}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Contextual Node Inspector */}
      <div
        role="region"
        aria-live="polite"
        aria-label={`Details for ${active.title}`}
        className="border-t border-[var(--pub-border)] bg-[#faf8f2] px-5 py-4"
        style={{ borderLeft: `3px solid ${active.accent}` }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold text-[var(--pub-ink)]">{active.title}</h4>
            <span className="eiq-code rounded bg-[#ebe8dc] px-2 py-0.5 text-[10.5px] font-semibold text-[#1B3528]">
              {active.runtime}
            </span>
          </div>
          <code className="eiq-code text-[11px] text-[var(--pub-ink-muted)]">
            {active.sourcePath}
          </code>
        </div>

        <dl className="mt-3 grid grid-cols-1 gap-3 text-xs leading-relaxed md:grid-cols-3">
          <div>
            <dt className="eiq-code text-[10.5px] font-bold uppercase tracking-wider text-[#1a5229]">
              Owns
            </dt>
            <dd className="mt-1 text-[#283429]">{active.owns}</dd>
          </div>
          <div>
            <dt className="eiq-code text-[10.5px] font-bold uppercase tracking-wider text-[#255485]">
              Boundary Rule
            </dt>
            <dd className="mt-1 text-[#283429]">{active.boundary}</dd>
          </div>
          <div>
            <dt className="eiq-code text-[10.5px] font-bold uppercase tracking-wider text-[#874807]">
              Degradation &amp; Limits
            </dt>
            <dd className="mt-1 text-[#283429]">{active.failureMode}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

const SDD_STEPS = [
  {
    num: '01',
    label: 'Specify',
    detail: 'Constitution v2.0.1 & phase spec',
    accent: '#1a5229',
  },
  {
    num: '02',
    label: 'Contracts',
    detail: 'OpenAPI, WS, MCP & physics JSON',
    accent: '#255485',
  },
  {
    num: '03',
    label: 'Implement',
    detail: 'Bounded AI-assisted vertical slices',
    accent: '#5335a6',
  },
  {
    num: '04',
    label: 'Audit',
    detail: 'Reject false gains & dual writes',
    accent: '#9a2c1c',
  },
  {
    num: '05',
    label: 'Verify',
    detail: '200 tests, 9/9 contracts, 512 MiB sim',
    accent: '#0f695f',
  },
  {
    num: '06',
    label: 'Checkpoint',
    detail: 'Evidence index, ADR & owner review',
    accent: '#1B3528',
  },
];

/**
 * Compact Chapter 05 workflow strip illustrating Spec-Driven Development,
 * AI-assisted engineering velocity, and independent human auditing.
 */
export function SpecDrivenWorkflowStrip() {
  return (
    <section
      aria-labelledby="sdd-workflow-heading"
      className="my-7 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--pub-border)] pb-3">
        <div>
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            Engineering Methodology &middot; Spec-Driven Development
          </p>
          <h3 id="sdd-workflow-heading" className="mt-0.5 text-sm font-bold text-[var(--pub-ink)]">
            How AI-Assisted Velocity Stayed Accountable to Human Ownership
          </h3>
        </div>
        <span className="eiq-code text-[10.5px] text-[var(--pub-ink-muted)]">
          Constitution v2.0.1 &middot; Spec Kit 1.5.1
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {SDD_STEPS.map((step) => (
          <li
            key={step.num}
            className="border-t-2 pt-2.5 text-xs"
            style={{ borderColor: step.accent }}
          >
            <span className="eiq-code text-[10.5px] font-bold" style={{ color: step.accent }}>
              {step.num}
            </span>
            <p className="mt-0.5 font-bold text-[var(--pub-ink)]">{step.label}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--pub-ink-muted)]">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
