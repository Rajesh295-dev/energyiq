import { useState, type KeyboardEvent } from 'react';
import { ARCHITECTURE_EVOLUTION_STAGES } from '../data/architectureAndJournalData';
import type { ArchitectureStageNode } from '../data/types';
import { EvidenceChip } from './EditorialBadges';

const NODE_COLORS: Record<ArchitectureStageNode['tone'], { fill: string; stroke: string; text: string }> = {
  frontend: { fill: '#edf6eb', stroke: '#2c7840', text: '#163d20' },
  gateway: { fill: '#e8eef7', stroke: '#2f5e9e', text: '#183459' },
  backend: { fill: '#1B3528', stroke: '#14291f', text: '#F1F5EF' },
  data: { fill: '#f3eefc', stroke: '#5d3eb5', text: '#351f73' },
  ai: { fill: '#fbf1df', stroke: '#a15a0a', text: '#613404' },
  obs: { fill: '#e7f3ef', stroke: '#146950', text: '#0d4534' },
};

export function ArchitectureEvolutionExplorer() {
  const [selectedIndex, setSelectedIndex] = useState(ARCHITECTURE_EVOLUTION_STAGES.length - 1);
  const stage = ARCHITECTURE_EVOLUTION_STAGES[selectedIndex];

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSelectedIndex((idx + 1) % ARCHITECTURE_EVOLUTION_STAGES.length);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSelectedIndex(
        (idx - 1 + ARCHITECTURE_EVOLUTION_STAGES.length) % ARCHITECTURE_EVOLUTION_STAGES.length,
      );
    }
  };

  return (
    <section
      aria-labelledby="arch-evolution-heading"
      className="my-6 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-5 shadow-[var(--eiq-shadow-sm)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--eiq-border)] pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1a5229]">
            Interactive System Evolution
          </p>
          <h3 id="arch-evolution-heading" className="mt-0.5 text-lg font-bold text-[var(--eiq-ink)]">
            Phase 1 Foundation to Cloud-Qualified Intelligent System
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {stage.evidenceIds.map((id) => (
            <EvidenceChip key={id} id={id} />
          ))}
        </div>
      </div>

      {/* Stage selector rail */}
      <div
        role="group"
        aria-label="Architecture evolution stages"
        className="mt-4 flex flex-wrap gap-1.5"
      >
        {ARCHITECTURE_EVOLUTION_STAGES.map((item, idx) => {
          const active = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32] ${
                active
                  ? 'border-[#1B3528] bg-[#1B3528] font-semibold text-[#F1F5EF]'
                  : 'border-[var(--eiq-border)] bg-[#f7f5ed] text-[#2c362d] hover:bg-[#ebe8dc]'
              }`}
            >
              <span className="block text-[10px] opacity-80">{item.phaseLabel}</span>
              <span className="block whitespace-nowrap">Stage {item.stepNumber}</span>
            </button>
          );
        })}
      </div>

      {/* Semantic SVG Architecture Diagram */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--eiq-border)] bg-[#f8f6ee] p-3">
        <svg
          viewBox="0 0 860 236"
          role="img"
          aria-label={`Architecture diagram for ${stage.phaseLabel}: ${stage.title}`}
          className="h-auto w-full min-w-[600px]"
        >
          <defs>
            <marker
              id={`eiq-arrow-${stage.id}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#46604d" />
            </marker>
          </defs>

          {stage.edges.map((edge) => {
            const fromNode = stage.nodes.find((n) => n.id === edge.from);
            const toNode = stage.nodes.find((n) => n.id === edge.to);
            if (!fromNode || !toNode) return null;
            const nodeW = 174;
            const nodeH = 54;
            const isRightToLeft = fromNode.x > toNode.x;
            const x1 = isRightToLeft ? fromNode.x : fromNode.x + nodeW;
            const y1 = fromNode.y + nodeH / 2;
            const x2 = isRightToLeft ? toNode.x + nodeW + 4 : toNode.x - 4;
            const y2 = toNode.y + nodeH / 2;
            const mx = (x1 + x2) / 2;
            const pillW = Math.max(78, Math.ceil(edge.label.length * 5.8 + 18));
            const isCurved = typeof edge.curveY === 'number';
            const cy = edge.curveY ?? 0;
            const labelY = isCurved ? (y1 + y2) / 4 + cy / 2 : (y1 + y2) / 2;
            const cx1 = isRightToLeft ? x1 - 95 : x1 + 95;
            const cx2 = isRightToLeft ? x2 + 95 : x2 - 95;

            return (
              <g key={`${edge.from}-${edge.to}`}>
                {isCurved ? (
                  <path
                    d={`M ${x1} ${y1 - 8} C ${cx1} ${cy}, ${cx2} ${cy}, ${x2} ${y2 - 14}`}
                    fill="none"
                    stroke="#46604d"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    markerEnd={`url(#eiq-arrow-${stage.id})`}
                  />
                ) : (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#46604d"
                    strokeWidth="1.6"
                    markerEnd={`url(#eiq-arrow-${stage.id})`}
                  />
                )}
                <rect
                  x={mx - pillW / 2}
                  y={isCurved ? cy - 2 : labelY - 9}
                  width={pillW}
                  height="18"
                  rx="4"
                  fill="#fcfbf6"
                  stroke="#d9d6c8"
                  strokeWidth="0.9"
                />
                <text
                  x={mx}
                  y={isCurved ? cy + 10.5 : labelY + 3.5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#233326"
                >
                  {edge.label}
                </text>
              </g>
            );
          })}

          {stage.nodes.map((node) => {
            const colors = NODE_COLORS[node.tone];
            return (
              <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                <rect
                  width="174"
                  height="54"
                  rx="8"
                  fill={colors.fill}
                  stroke={colors.stroke}
                  strokeWidth="1.5"
                />
                <text
                  x="87"
                  y="23"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill={colors.text}
                >
                  {node.label}
                </text>
                <text
                  x="87"
                  y="40"
                  textAnchor="middle"
                  fontSize="10.2"
                  fill={colors.text}
                  opacity="0.88"
                >
                  {node.role}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Stage narrative breakdown */}
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-base font-bold text-[var(--eiq-ink)]">
            {stage.phaseLabel}: {stage.title}
          </h4>
          <span className="eiq-code text-xs text-[var(--eiq-ink-muted)]">
            Commits: {stage.commitRange}
          </span>
        </div>
        <p className="text-[14px] leading-relaxed text-[#29352b]">{stage.summary}</p>

        <div className="grid grid-cols-1 gap-4 border-t border-[var(--eiq-border)] pt-3 md:grid-cols-3 md:gap-0 md:divide-x md:divide-[var(--eiq-border)]">
          <div className="md:pr-4">
            <h5 className="text-[11px] font-bold uppercase tracking-wider text-[#1a5229]">
              Added Capabilities
            </h5>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12.5px] text-[#29352b]">
              {stage.addedCapabilities.map((cap) => (
                <li key={cap}>{cap}</li>
              ))}
            </ul>
          </div>
          <div className="md:px-4">
            <h5 className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
              Limitation Solved
            </h5>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#29352b]">
              {stage.limitationSolved}
            </p>
          </div>
          <div className="md:pl-4">
            <h5 className="text-[11px] font-bold uppercase tracking-wider text-[#7a4b12]">
              Trade-off Accepted
            </h5>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#29352b]">
              {stage.tradeoffAccepted}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
