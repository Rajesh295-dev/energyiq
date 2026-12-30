import { useEffect, useRef, useState } from 'react';
import { DomainGlyph } from './PublicationVisuals';

type ApprovalCaptureKey = 'pending' | 'applied';

const APPROVAL_CAPTURES: Record<
  ApprovalCaptureKey,
  {
    label: string;
    src: string;
    alt: string;
    statusLabel: string;
    statusTone: 'amber' | 'green';
    caption: string;
  }
> = {
  pending: {
    label: '1 · Confirmation Required',
    src: '/assets/case-study/advisor-approval-pending.webp',
    alt: '2x Retina capture of EnergyIQ Advisor showing graceful Local tools active (free-tier token budget) fallback in 233 ms with 2 tools, grounded SI unit summary (5,000 kW / 5 MW), and Confirmation Required card proposing season WINTER and weather SNOW gated behind Approve & Apply and Dismiss',
    statusLabel: 'PENDING · No state change yet',
    statusTone: 'amber',
    caption:
      'Captured live when free-tier GroqCloud quota triggered: the Advisor fell back to grounded local tools (233 ms · 2 tools) and kept SI unit checks (5,000 kW / 5 MW) intact while still gating season=WINTER, weather=SNOW behind Approve & Apply.',
  },
  applied: {
    label: '2 · Server Applied',
    src: '/assets/case-study/advisor-approval-applied.webp',
    alt: '2x Retina capture of EnergyIQ Advisor confirmation card transitioned to Action Applied with green banner reading Verified and applied by server after operator confirmation',
    statusLabel: 'APPLIED · Verified by server',
    statusTone: 'green',
    caption:
      'After clicking Approve & Apply, Core API validates proposal hash, session ownership, and control_revision inside a single V7 transaction before returning Verified and applied by server.',
  },
};

/**
 * Chapter 05 focused AI Advisor & human-approval evidence presentation.
 * Uses native 2x Retina lossless WebP captures (758–800 px wide) for razor-sharp
 * text on HiDPI displays; keeps the 1920×1200 full application capture collapsed.
 */
export function AdvisorEvidenceShowcase() {
  const [approvalKey, setApprovalKey] = useState<ApprovalCaptureKey>('pending');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const approval = APPROVAL_CAPTURES[approvalKey];

  useEffect(() => {
    if (!lightboxOpen) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  return (
    <div className="my-7 space-y-4">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Focused Capture 1: OR-Tools Dispatch, Cold-Start ML Input, Battery SoC & Provenance */}
        <figure className="flex flex-col overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pub-ink)]">
              <DomainGlyph kind="ai" className="h-3.5 w-3.5 text-[#5335a6]" />
              <span>OR-Tools Dispatch &amp; Provenance Panel</span>
            </span>
            <span className="eiq-code text-[10.5px] font-medium text-[#1a5229]">SIMULATED</span>
          </div>

          <div className="flex flex-1 items-start justify-center bg-[#f3f1e7] px-3 py-4">
            <img
              src="/assets/case-study/advisor-panel-forecast-opt.webp"
              alt="2x Retina capture of the EnergyIQ Advisor OR-Tools Dispatch OPTIMAL panel showing $306.95 (3.0%) simulated savings, 107.9 kW peak reduction, 0 violations, 2054 ms solve time, ML Forecast phase4-v2.0.0 Cold-start label, Battery Dispatch & SoC chart (50% to 50%, Chg 2110 / Dis 1899 kWh), Peak Net Grid Import 2407/5000 kW bar, and provenance source badges"
              loading="lazy"
              width={758}
              height={870}
              className="h-auto w-full max-w-[400px] rounded-md border border-[var(--pub-border)] bg-[#faf8f2]"
            />
          </div>

          <figcaption className="border-t border-[var(--pub-border)] px-4 py-3 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            <strong className="text-[var(--pub-ink)]">Structured separation of concerns:</strong>{' '}
            <span className="eiq-code">phase4-v2.0.0</span> forecast input (explicit{' '}
            <span className="eiq-code">Cold-start</span> warning) feeds OR-Tools CBC dispatch (
            <span className="eiq-code">OPTIMAL</span>, 0 violations,{' '}
            <span className="eiq-code">2,054 ms</span>, $306.95 simulated savings, 107.9 kW peak
            cut). Battery SoC (50% &rarr; 50%), grid headroom (2,407 / 5,000 kW), and provenance
            tags render directly from structured tool JSON, not free-form LLM prose.
          </figcaption>
        </figure>

        {/* Focused Capture 2: Human Approval Interface (Pending -> Applied) */}
        <figure className="flex flex-col overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pub-ink)]">
              <DomainGlyph kind="shield" className="h-3.5 w-3.5 text-[#1B3528]" />
              <span>Human Approval Gate</span>
            </span>
            <div role="group" aria-label="Proposal approval state capture" className="flex gap-1 text-[11px]">
              {(['pending', 'applied'] as const).map((key) => {
                const active = approvalKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setApprovalKey(key)}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                      active
                        ? 'bg-[#1B3528] text-[#F1F5EF]'
                        : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
                    }`}
                  >
                    {APPROVAL_CAPTURES[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-[#f3f1e7] px-3 py-4">
            <img
              src={approval.src}
              alt={approval.alt}
              loading="lazy"
              width={800}
              height={876}
              className="h-auto w-full max-w-[400px] rounded-md border border-[var(--pub-border)] bg-[#faf8f2]"
            />
            <div
              role="status"
              aria-live="polite"
              className={`eiq-code rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                approval.statusTone === 'green'
                  ? 'border-[#b3d9ae] bg-[#e3f1e1] text-[#165327]'
                  : 'border-[#e7c78e] bg-[#fbf0da] text-[#6d4008]'
              }`}
            >
              {approval.statusLabel}
            </div>
          </div>

          <figcaption className="border-t border-[var(--pub-border)] px-4 py-3 text-xs leading-relaxed text-[var(--pub-ink-muted)]">
            <strong className="text-[var(--pub-ink)]">Observed state transition:</strong>{' '}
            {approval.caption} Rejection/stale-revision paths (HTTP 422 / 409) are traced in the
            stepper above.
          </figcaption>
        </figure>
      </div>

      {/* Secondary Expandable Complete Application Context (1920x1200 HiDPI) */}
      <details className="overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-[#1B3528] hover:bg-[#f5f3ea] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]">
          <span>Inspect complete application context (campus twin + Advisor drawer)</span>
          <span className="eiq-code text-[11px] font-medium text-[var(--pub-ink-muted)]">
            HiDPI 1920&times;1200 capture &middot; SIMULATED
          </span>
        </summary>
        <figure className="border-t border-[var(--pub-border)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2">
            <span className="text-xs text-[var(--pub-ink-muted)]">
              Side-by-side live campus scene and docked Advisor drawer (Winter · Cloudy · Night)
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="cursor-pointer rounded border border-[var(--pub-border)] bg-[#f5f3ea] px-2.5 py-1 text-[11px] font-semibold text-[#1B3528] transition-colors hover:bg-[#ebe8dc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
            >
              Inspect full resolution
            </button>
          </div>
          <img
            src="/assets/case-study/advisor-workflow.webp"
            alt="High-resolution EnergyIQ application view showing the docked Advisor drawer alongside the dark nighttime 3D campus scene"
            loading="lazy"
            width={1920}
            height={1200}
            className="aspect-[16/10] w-full bg-[#e9e5d7] object-cover"
          />
          <figcaption className="border-t border-[var(--pub-border)] px-4 py-2 text-xs text-[var(--pub-ink-muted)]">
            Broader spatial context for the focused panel above. All campus telemetry and dispatch
            estimates are <span className="eiq-code font-medium text-[#1a5229]">SIMULATED</span>{' '}
            reference data.
          </figcaption>
        </figure>
      </details>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-resolution capture: Complete Advisor application view"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14261c]/80 p-3 sm:p-6"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[1280px] flex-col overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[#faf8f2] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2.5">
              <div className="text-xs font-semibold text-[var(--pub-ink)]">
                Complete Advisor Application Context &middot;{' '}
                <span className="font-normal text-[var(--pub-ink-muted)]">
                  Captured EnergyIQ interface (SIMULATED)
                </span>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="cursor-pointer rounded-full border border-[var(--pub-border)] bg-[#f5f3ea] px-3 py-1 text-xs font-semibold text-[var(--pub-ink)] hover:bg-[#ebe8dc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
              >
                Close
              </button>
            </div>
            <div className="overflow-auto bg-[#1b241f]">
              <img
                src="/assets/case-study/advisor-workflow.webp"
                alt="High-resolution EnergyIQ application view showing the docked Advisor drawer alongside the dark nighttime 3D campus scene"
                className="h-auto w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
