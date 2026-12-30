import { useState } from 'react';
import { GITHUB_REPO_URL } from '../data/evidenceRegistry';
import type { EngineeringSubRoute } from '../data/types';

interface EngineeringSubNavProps {
  activeSubRoute: EngineeringSubRoute;
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
  onReturnToCampus: () => void;
  progressPct?: number;
}

const SUB_TABS: Array<{ id: EngineeringSubRoute; label: string; href: string }> = [
  { id: 'overview', label: 'Case Study', href: '/engineering' },
  { id: 'architecture', label: 'Architecture', href: '/engineering/architecture' },
  { id: 'cloud', label: 'Cloud Deployment & Observability', href: '/engineering/cloud' },
  { id: 'journal', label: 'Engineering Log', href: '/engineering/journal' },
];

function LeafMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M5.5 22.5C5.5 11.8 13.8 5 23.5 4.5C23 14.2 16.2 22.5 5.5 22.5Z" fill="#1b7f37" />
      <path d="M6.5 21.5C10.5 16.8 14.8 12.6 20.8 7.6" stroke="#f5f3ea" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Independent 48px editorial masthead for /engineering* routes.
 * Global AI Advisor button is intentionally omitted here and presented inside
 * Chapter 05 via authentic product evidence (operational routes keep Advisor intact).
 */
export function EngineeringSubNav({
  activeSubRoute,
  onNavigateSubRoute,
  onReturnToCampus,
  progressPct,
}: EngineeringSubNavProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSubRoute = (id: EngineeringSubRoute) => {
    setMobileMenuOpen(false);
    onNavigateSubRoute(id);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--pub-border)] bg-[#faf8f2]/95 backdrop-blur-xs">
      <div className="mx-auto flex h-12 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-6">
          <a
            href="/engineering"
            onClick={(e) => {
              e.preventDefault();
              handleSubRoute('overview');
            }}
            className="flex shrink-0 items-center gap-2 rounded text-[13.5px] font-semibold tracking-tight text-[var(--pub-ink)] no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
          >
            <LeafMark />
            <span className="whitespace-nowrap">Inside EnergyIQ</span>
          </a>

          <nav aria-label="Case study sections" className="hidden items-center gap-5 md:flex">
            {SUB_TABS.map((tab) => {
              const active = activeSubRoute === tab.id;
              return (
                <a
                  key={tab.id}
                  href={tab.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSubRoute(tab.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative whitespace-nowrap rounded py-3.5 text-xs font-medium no-underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                    active
                      ? 'font-semibold text-[var(--pub-ink)] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#1B3528]'
                      : 'text-[var(--pub-ink-muted)] hover:text-[var(--pub-ink)]'
                  }`}
                >
                  {tab.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-[var(--pub-ink-muted)] no-underline transition-colors hover:text-[var(--pub-ink)] sm:inline-flex focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
          >
            <span>Source</span>
            <span aria-hidden="true">&#8599;</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>

          <button
            type="button"
            onClick={onReturnToCampus}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#1B3528] bg-[#1B3528] px-3.5 py-1 text-xs font-semibold text-[#F1F5EF] transition-colors hover:bg-[#14291f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32] focus-visible:ring-offset-1"
          >
            <span>Live Twin</span>
            <span aria-hidden="true" className="hidden sm:inline">&#8594;</span>
          </button>

          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="pub-mobile-nav"
            aria-label={mobileMenuOpen ? 'Close publication menu' : 'Open publication menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--pub-border)] bg-[#f5f3ea] text-[var(--pub-ink)] md:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              {mobileMenuOpen ? (
                <path d="M5 5l10 10M15 5L5 15" />
              ) : (
                <path d="M3 6.5h14M3 13.5h14" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          id="pub-mobile-nav"
          className="border-t border-[var(--pub-border)] bg-[#faf8f2] px-4 py-3 md:hidden"
        >
          <nav aria-label="Mobile case study sections" className="flex flex-col gap-1">
            {SUB_TABS.map((tab) => {
              const active = activeSubRoute === tab.id;
              return (
                <a
                  key={tab.id}
                  href={tab.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSubRoute(tab.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-lg px-3 py-2 text-sm no-underline ${
                    active
                      ? 'bg-[#1B3528] font-semibold text-[#F1F5EF]'
                      : 'font-medium text-[var(--pub-ink)] hover:bg-[#ebe8dc]'
                  }`}
                >
                  {tab.label}
                </a>
              );
            })}
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 border-t border-[var(--pub-border)] px-3 pt-2.5 text-xs font-semibold text-[#1a5229] no-underline hover:underline"
            >
              Source Code &#8599;
            </a>
          </nav>
        </div>
      )}

      {typeof progressPct === 'number' && (
        <div
          role="progressbar"
          aria-label="Case study reading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPct)}
          className="h-[2px] w-full bg-[#e4e0d2]"
        >
          <div
            className="h-full bg-[#1B3528] transition-[width] duration-100 ease-out"
            style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
          />
        </div>
      )}
    </header>
  );
}
