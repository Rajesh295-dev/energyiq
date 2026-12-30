import { useState } from 'react';
import { CampusOpeningHeroVisual } from './PublicationVisuals';
import { HybridCloudTopologyDiagram } from './CloudOpsVisuals';

export type SystemExplorerView = 'twin' | 'cloud' | 'monitor';

const EXPLORER_TABS: Array<{ id: SystemExplorerView; label: string }> = [
  { id: 'twin', label: 'Campus Digital Twin' },
  { id: 'cloud', label: 'Cloud Architecture' },
  { id: 'monitor', label: 'Monitor' },
];

/**
 * Unified 3-view homepage System Explorer sharing one outer container, width, and styling:
 *  1. Campus Digital Twin (default) — existing interactive SVG schematic & controls
 *  2. Cloud Architecture — existing interactive HybridCloudTopologyDiagram
 *  3. Monitor — recorded dark monitoring capture (zero iframes, zero background polling)
 */
export function HomepageSystemExplorer() {
  const [view, setView] = useState<SystemExplorerView>('twin');

  return (
    <div
      data-testid="homepage-system-explorer"
      className="mt-5 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]"
    >
      {/* Unified view selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] bg-[#faf8f2] px-4 py-2.5">
        <span className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
          System Explorer
        </span>
        <div
          role="tablist"
          aria-label="System Explorer views"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--pub-border)] bg-[#f5f3ea] p-0.5"
        >
          {EXPLORER_TABS.map((tab) => {
            const active = tab.id === view;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setView(tab.id)}
                className={`cursor-pointer whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                  active
                    ? 'bg-[#1B3528] text-[#F1F5EF]'
                    : 'text-[#354236] hover:bg-[#ebe8dc] hover:text-[var(--pub-ink)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Consistent inner stage preserving outer container & layout stability */}
      <div role="tabpanel" aria-label={EXPLORER_TABS.find((t) => t.id === view)?.label}>
        {view === 'twin' && (
          <div className="[&>figure]:m-0 [&>figure]:rounded-none [&>figure]:border-0">
            <CampusOpeningHeroVisual />
          </div>
        )}

        {view === 'cloud' && (
          <div className="[&>section]:my-0 [&>section]:rounded-none [&>section]:border-0">
            <HybridCloudTopologyDiagram />
          </div>
        )}

        {view === 'monitor' && (
          <figure className="bg-[#111217] text-[#e6edf3]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c323d] bg-[#181b1f] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="eiq-code rounded border border-[#3a424e] bg-[#22262c] px-2 py-0.5 text-[10.5px] font-semibold text-[#c7d0d9]">
                  Recorded deployment capture
                </span>
                <span className="text-[#9aa5b1]">
                  Captured 2026-12-27 &middot; Static preview (no live iframe)
                </span>
              </div>
              <a
                href="/monitor"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1B3528] px-3 py-1 text-[11.5px] font-semibold text-[#F1F5EF] no-underline transition-colors hover:bg-[#145a32] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8fcf9a]"
              >
                <span>Open Live Monitor</span>
                <span aria-hidden="true">&#8594;</span>
              </a>
            </div>
            <div className="aspect-[16/10] w-full overflow-hidden bg-[#111217]">
              <img
                src="/assets/case-study/monitor-dashboard.webp"
                alt="Recorded dark monitoring capture of EnergyIQ Monitor showing live campus energy, EV operations, and balance diagnostics"
                width={2880}
                height={1800}
                loading="lazy"
                className="h-full w-full object-contain"
              />
            </div>
            <figcaption className="border-t border-[#2c323d] bg-[#181b1f] px-4 py-2.5 text-xs leading-relaxed text-[#c7d0d9]">
              Authentic recorded dark monitoring capture from <span className="eiq-code text-[#e6edf3]">/monitor</span> (captured 2026-12-27). Rendered as a static image on the case study homepage so zero background telemetry requests or embedded Grafana iframes run here. Values shown are <span className="eiq-code">SIMULATED</span> campus data at capture time; unavailable private metrics are not fabricated or hidden.
            </figcaption>
          </figure>
        )}
      </div>
    </div>
  );
}
