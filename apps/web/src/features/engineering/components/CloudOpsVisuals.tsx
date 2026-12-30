import { useState, type KeyboardEvent } from 'react';
import {
  CLOUD_TOPOLOGY_NODES,
  FEATURED_INVESTIGATIONS,
  TELEMETRY_FLOWS,
  TRUST_BOUNDARIES,
  VALIDATION_MATRIX,
  type ValidationLayer,
} from '../data/cloudAndOpsData';
import { VerificationScopeBadge } from './EditorialBadges';

const NODE_IDS = CLOUD_TOPOLOGY_NODES.map((n) => n.id);
const VALIDATION_LAYERS: ValidationLayer[] = [
  'All',
  'Automated',
  'Infrastructure',
  'Integration',
  'Security',
  'Browser',
];

export function HybridCloudTopologyDiagram() {
  const [selectedId, setSelectedId] = useState<(typeof NODE_IDS)[number]>('core');
  const active = CLOUD_TOPOLOGY_NODES.find((n) => n.id === selectedId) ?? CLOUD_TOPOLOGY_NODES[0];

  const onNodeKeyDown = (e: KeyboardEvent<SVGGElement>, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedId(NODE_IDS[(idx + 1) % NODE_IDS.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedId(NODE_IDS[(idx - 1 + NODE_IDS.length) % NODE_IDS.length]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId(NODE_IDS[idx]);
    }
  };

  return (
    <section
      aria-labelledby="cloud-topology-diagram-heading"
      className="my-7 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pub-border)] px-5 py-4">
        <div className="max-w-[62ch]">
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            Interactive Hybrid Topology
          </p>
          <h3 id="cloud-topology-diagram-heading" className="mt-1 text-base font-bold text-[var(--pub-ink)] sm:text-lg">
            Hybrid Cloud Runtime &amp; Observability Split
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            Select any node (or use arrow keys) to inspect its role, security rule, and verification scope.
          </p>
        </div>
        <span className="eiq-code rounded border border-[var(--pub-border)] bg-[#f5f3ea] px-2.5 py-1 text-[10.5px] font-semibold text-[#1B3528]">
          Private DB &amp; AI unexposed
        </span>
      </div>

      <div className="overflow-x-auto bg-[#f8f6ee] px-4 py-4">
        <svg
          viewBox="0 0 830 250"
          role="img"
          aria-label="Interactive hybrid cloud architecture connecting Browser Visitor, Cloudflare Worker, Railway Core API, private AI Engine and PostgreSQL 16, Oracle Cloud Ubuntu VM, Grafana Cloud, and the external GroqCloud inference provider."
          className="h-auto w-full min-w-[680px]"
        >
          {/* Private Railway zone */}
          <rect x="414" y="14" width="408" height="96" rx="12" fill="#edf1eb" stroke="#9eb09f" strokeWidth="1.2" strokeDasharray="5 4" />
          <text x="428" y="28" fontSize="9.5" fontWeight="700" fill="#2c4432" letterSpacing="0.06em">
            RAILWAY APPLICATION NETWORK
          </text>

          {/* Observability zone */}
          <rect x="200" y="142" width="444" height="98" rx="12" fill="#f7f1e7" stroke="#c9b498" strokeWidth="1.2" strokeDasharray="5 4" />
          <text x="214" y="156" fontSize="9.5" fontWeight="700" fill="#6d4008" letterSpacing="0.06em">
            OBSERVABILITY STORAGE &amp; UI (OFF APP 512 MiB BUDGET)
          </text>

          {/* Edges */}
          <line x1="168" y1="112" x2="214" y2="66" stroke="#255485" strokeWidth="2.1" className="eiq-flow-line" />
          <line x1="168" y1="138" x2="214" y2="190" stroke="#874807" strokeWidth="2.1" className="eiq-flow-line" />
          <line x1="380" y1="63" x2="428" y2="63" stroke="#255485" strokeWidth="2.2" className="eiq-flow-line" />
          <line x1="596" y1="63" x2="646" y2="63" stroke="#5335a6" strokeWidth="2.2" className="eiq-flow-line" />
          <line x1="322" y1="164" x2="478" y2="92" stroke="#874807" strokeWidth="1.9" strokeDasharray="5 3" className="eiq-flow-line" />
          <line x1="536" y1="92" x2="536" y2="164" stroke="#0f695f" strokeWidth="2.1" className="eiq-flow-line" />
          <line x1="390" y1="193" x2="454" y2="193" stroke="#0f695f" strokeWidth="2.1" className="eiq-flow-line" />

          {/* Private AI Engine outbound inference (not a Railway-hosted service) */}
          <line x1="729" y1="92" x2="734.5" y2="164" stroke="#874807" strokeWidth="1.9" strokeDasharray="5 3" className="eiq-flow-line" />
          <path d="M 730 157 L 734.5 164 L 738 156" fill="none" stroke="#874807" strokeWidth="1.5" />
          <rect x="687" y="119" width="90" height="14" rx="3" fill="#faf8f2" stroke="#dcc3a3" strokeWidth="0.8" />
          <text x="732" y="129" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#6d4008">Outbound HTTPS</text>

          {/* Edge labels */}
          <rect x="383" y="45" width="42" height="14" rx="3" fill="#faf8f2" stroke="#c8d5e3" strokeWidth="0.8" />
          <text x="404" y="55" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#183459">Origin</text>

          <rect x="599" y="45" width="44" height="14" rx="3" fill="#faf8f2" stroke="#d0c6ea" strokeWidth="0.8" />
          <text x="621" y="55" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#341e73">App + relay</text>

          <rect x="358" y="119" width="76" height="14" rx="3" fill="#faf8f2" stroke="#dcc3a3" strokeWidth="0.8" />
          <text x="396" y="129" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#6d4008">Bearer 5/10s</text>

          <rect x="498" y="119" width="76" height="14" rx="3" fill="#faf8f2" stroke="#bdd9d3" strokeWidth="0.8" />
          <text x="536" y="129" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#0d473f">Loki Basic 204</text>

          <rect x="396" y="176" width="52" height="14" rx="3" fill="#faf8f2" stroke="#bdd9d3" strokeWidth="0.8" />
          <text x="422" y="186" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#0d473f">RW / Read</text>

          {CLOUD_TOPOLOGY_NODES.map((node, idx) => {
            const isSelected = node.id === selectedId;
            return (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-label={`${node.label}: ${node.provider}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedId(node.id)}
                onKeyDown={(e) => onNodeKeyDown(e, idx)}
                className="cursor-pointer focus:outline-none"
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height={node.h}
                  rx="10"
                  fill={node.fill}
                  stroke={node.stroke}
                  strokeWidth={isSelected ? 2.8 : 1.4}
                />
                <text x={node.x + node.w / 2} y={node.y + 24} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={node.textFill}>
                  {node.label}
                </text>
                <text x={node.x + node.w / 2} y={node.y + 41} textAnchor="middle" fontSize="9.2" fill="#4f5a50">
                  {node.subtitle}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="border-t border-[var(--pub-border)] bg-[var(--pub-paper)] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="eiq-code text-[10.5px] font-semibold uppercase tracking-wider text-[var(--pub-ink-muted)]">
              {active.provider} &middot; {active.sourceRef}
            </span>
            <h4 className="text-sm font-bold text-[var(--pub-ink)]">{active.label}</h4>
          </div>
          <VerificationScopeBadge scope={active.evidenceScope} label={active.scopeLabel} />
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[#2c382d]">{active.role}</p>
        <p className="mt-1.5 border-l-2 border-[#1B3528]/40 pl-2.5 text-xs leading-relaxed text-[#354236]">
          <strong className="text-[var(--pub-ink)]">Boundary rule:</strong> {active.securityRule}
        </p>
      </div>
    </section>
  );
}

export function TelemetryFlowExplorer() {
  const [flowId, setFlowId] = useState<'metrics' | 'logs'>('metrics');
  const flow = TELEMETRY_FLOWS.find((f) => f.id === flowId) ?? TELEMETRY_FLOWS[0];

  return (
    <section
      aria-labelledby="telemetry-flow-heading"
      className="my-7 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pub-border)] px-5 py-4">
        <div>
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#0f695f]">
            Telemetry Transport Flows
          </p>
          <h3 id="telemetry-flow-heading" className="mt-0.5 text-base font-bold text-[var(--pub-ink)]">
            {flow.title}
          </h3>
        </div>
        <div role="tablist" aria-label="Telemetry flow selector" className="inline-flex rounded-full border border-[var(--pub-border)] bg-[#f5f3ea] p-0.5">
          {TELEMETRY_FLOWS.map((item) => {
            const active = item.id === flowId;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFlowId(item.id)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  active ? 'bg-[#1B3528] text-[#F1F5EF]' : 'text-[#2c382d] hover:text-[var(--pub-ink)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-5 py-4">
        <p className="text-[13.5px] leading-relaxed text-[#2c382d]">{flow.summary}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          <span className="eiq-code rounded border border-[var(--pub-border)] bg-[#f8f6ee] px-2.5 py-1 text-[#1B3528]">
            {flow.cadence}
          </span>
          <span className="eiq-code rounded border border-[var(--pub-border)] bg-[#f8f6ee] px-2.5 py-1 text-[#255485]">
            {flow.auth}
          </span>
        </div>

        <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          {flow.steps.map((s) => (
            <li key={s.step} className="rounded-xl border border-[var(--pub-border)] bg-[#f8f6ee] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eiq-code inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1B3528] text-[10.5px] font-bold text-[#F1F5EF]">
                  {s.step}
                </span>
                {s.statusNote && (
                  <span className="eiq-code text-[10px] font-semibold text-[#1a5229]">{s.statusNote}</span>
                )}
              </div>
              <h4 className="mt-2 text-xs font-bold text-[var(--pub-ink)]">{s.actor}</h4>
              <p className="mt-1 text-xs leading-relaxed text-[#354236]">{s.detail}</p>
            </li>
          ))}
        </ol>

        <p className="mt-3 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
          <strong className="text-[var(--pub-ink)]">Safety guardrail:</strong> {flow.boundaryRule}
        </p>
      </div>
    </section>
  );
}

export function TrustBoundaryExplorer() {
  const [selectedId, setSelectedId] = useState(TRUST_BOUNDARIES[2].id);
  const active = TRUST_BOUNDARIES.find((b) => b.id === selectedId) ?? TRUST_BOUNDARIES[0];

  return (
    <section
      aria-labelledby="trust-boundary-heading"
      className="my-7 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="border-b border-[var(--pub-border)] px-5 py-4">
        <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1B3528]">
          Interactive Trust-Boundary Matrix
        </p>
        <h3 id="trust-boundary-heading" className="mt-0.5 text-base font-bold text-[var(--pub-ink)]">
          Credential Scopes: Permitted vs. Explicitly Rejected
        </h3>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="divide-y divide-[var(--pub-border)]">
          {TRUST_BOUNDARIES.map((row) => {
            const selected = row.id === selectedId;
            return (
              <button
                key={row.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedId(row.id)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B3528] ${
                  selected ? 'bg-[#ebf3ea]' : 'hover:bg-[#f5f3ea]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--pub-ink)]">{row.boundary}</div>
                  <div className="eiq-code mt-0.5 truncate text-[10.5px] text-[var(--pub-ink-muted)]">
                    {row.mechanism}
                  </div>
                </div>
                <VerificationScopeBadge scope={row.scope} label={row.scopeLabel} />
              </button>
            );
          })}
        </div>

        <aside className="border-t border-[var(--pub-border)] bg-[#f8f6ee] p-5 lg:border-l lg:border-t-0">
          <p className="eiq-code text-[10.5px] font-semibold uppercase tracking-wider text-[var(--pub-ink-muted)]">
            Selected Boundary
          </p>
          <h4 className="mt-1 text-sm font-bold text-[var(--pub-ink)]">{active.boundary}</h4>
          <dl className="mt-3 space-y-2.5 text-xs leading-relaxed">
            <div>
              <dt className="font-bold text-[#1a5229]">Permits</dt>
              <dd className="text-[#253126]">{active.permits}</dd>
            </div>
            <div>
              <dt className="font-bold text-[#962a1a]">Explicitly rejects</dt>
              <dd className="text-[#3e221e]">{active.rejects}</dd>
            </div>
            <div>
              <dt className="font-bold text-[var(--pub-ink)]">Semantics note</dt>
              <dd className="text-[#354236]">{active.semanticsNote}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  );
}

export function FeaturedInvestigationSteppers({ onOpenJournal }: { onOpenJournal: () => void }) {
  const [openId, setOpenId] = useState(FEATURED_INVESTIGATIONS[0].id);

  return (
    <div className="my-7 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--pub-ink)]">
          Four Featured Investigations (of 11 documented)
        </h3>
        <button
          type="button"
          onClick={onOpenJournal}
          className="cursor-pointer text-xs font-semibold text-[#1a5229] underline-offset-2 hover:underline"
        >
          Open Engineering Log for all 11 records &#8594;
        </button>
      </div>

      {FEATURED_INVESTIGATIONS.map((inv) => {
        const isOpen = inv.id === openId;
        return (
          <article key={inv.id} className="overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? '' : inv.id)}
              className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-left transition-colors hover:bg-[#f5f3ea] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B3528]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="eiq-code rounded bg-[#1B3528] px-1.5 py-0.5 text-[10.5px] font-bold text-[#F1F5EF]">
                  {inv.number}
                </span>
                <span className="text-sm font-bold text-[var(--pub-ink)]">{inv.title}</span>
              </div>
              <div className="flex items-center gap-2">
                <VerificationScopeBadge scope={inv.scope} label={inv.scopeLabel} />
                <span aria-hidden="true" className="text-xs text-[var(--pub-ink-muted)]">
                  {isOpen ? '▲' : '▼'}
                </span>
              </div>
            </button>

            {isOpen && (
              <div className="border-t border-[var(--pub-border)] bg-[#f8f6ee] px-4 py-4">
                <p className="text-[13.5px] leading-relaxed text-[#2c382d]">{inv.summary}</p>
                <ol className="mt-3 space-y-2.5">
                  {inv.steps.map((st) => {
                    const borderTone =
                      st.tone === 'confirmed'
                        ? 'border-l-[#1a5229] bg-[#ebf3ea]'
                        : st.tone === 'hardening'
                          ? 'border-l-[#255485] bg-[#eef3f9]'
                          : 'border-l-[#b8b3a2] bg-[var(--pub-paper)]';
                    return (
                      <li key={st.label} className={`rounded-r-lg border-l-[3px] px-3 py-2 text-xs leading-relaxed text-[#253126] ${borderTone}`}>
                        <strong className="font-bold text-[var(--pub-ink)]">{st.label}:</strong> {st.detail}
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-3 text-xs font-medium text-[#1a5229]">
                  <strong className="font-bold">Lesson:</strong> {inv.lesson}
                </p>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function ValidationMatrixExplorer() {
  const [layer, setLayer] = useState<ValidationLayer>('All');
  const rows = layer === 'All'
    ? VALIDATION_MATRIX
    : VALIDATION_MATRIX.filter((r) => r.layer === layer);

  return (
    <section
      aria-labelledby="validation-matrix-heading"
      className="my-7 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pub-border)] px-5 py-4">
        <div>
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            Five-Layer Validation Matrix
          </p>
          <h3 id="validation-matrix-heading" className="mt-0.5 text-base font-bold text-[var(--pub-ink)]">
            Repo-Verified vs. Owner-Verified Deployed Evidence
          </h3>
        </div>
        <div role="group" aria-label="Filter validation matrix by layer" className="flex flex-wrap gap-1.5">
          {VALIDATION_LAYERS.map((item) => {
            const active = item === layer;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setLayer(item)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[#1B3528] bg-[#1B3528] text-[#F1F5EF]'
                    : 'border-[var(--pub-border)] bg-[#f5f3ea] text-[#2c382d] hover:bg-[#ebe8dc]'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead className="border-b border-[var(--pub-border)] bg-[#f5f3ea] text-[10.5px] uppercase tracking-wider text-[var(--pub-ink-muted)]">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Layer</th>
              <th className="px-4 py-2.5 font-semibold">Check</th>
              <th className="px-4 py-2.5 font-semibold">Provenance</th>
              <th className="px-4 py-2.5 font-semibold">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--pub-border)]">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-[#f8f6ee]">
                <td className="eiq-code whitespace-nowrap px-4 py-3 font-semibold text-[#1B3528]">{r.layer}</td>
                <td className="px-4 py-3 text-[#253126]">{r.check}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <VerificationScopeBadge scope={r.scope} label={r.scopeLabel} />
                </td>
                <td className="px-4 py-3 text-[#2c382d]">{r.result}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
