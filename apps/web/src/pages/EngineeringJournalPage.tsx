import { useMemo, useState } from 'react';
import {
  FAILURE_POSTMORTEMS,
  JOURNAL_MILESTONES,
} from '../features/engineering/data/architectureAndJournalData';
import { EVIDENCE_REGISTRY } from '../features/engineering/data/evidenceRegistry';
import type { EngineeringSubRoute, FailureDomain } from '../features/engineering/data/types';
import {
  EvidenceChip,
  VerificationScopeBadge,
} from '../features/engineering/components/EditorialBadges';
import {
  ChallengePostmortemCard,
  LimitationCallout,
} from '../features/engineering/components/EditorialBlocks';

interface EngineeringJournalPageProps {
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
}

const DOMAIN_FILTERS: Array<'All' | FailureDomain> = [
  'All',
  'Simulation & 3D',
  'Observability',
  'AI & Optimization',
  'Security & Auth',
  'Cloud & CI',
];

const SCOPE_LABELS = {
  'verified-local': 'Verified locally',
  'verified-deployed': 'Verified local + live',
  partial: 'Local / owner evidence · checks pending',
  'pending-qa': 'Pending host QA',
  planned: 'Planned',
} as const;

export function EngineeringJournalPage({
  onNavigateSubRoute,
}: EngineeringJournalPageProps) {
  const [selectedDomain, setSelectedDomain] = useState<'All' | FailureDomain>('All');

  const filteredPostmortems = useMemo(() => {
    if (selectedDomain === 'All') return FAILURE_POSTMORTEMS;
    return FAILURE_POSTMORTEMS.filter((pm) => pm.domain === selectedDomain);
  }, [selectedDomain]);

  const evidenceList = useMemo(() => Object.values(EVIDENCE_REGISTRY), []);

  return (
    <div className="eiq-pub-enter mx-auto w-full max-w-[1160px] px-4 pb-16 pt-8 sm:px-6 lg:pt-12">
      <header className="border-b border-[var(--pub-border)] pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[70ch]">
            <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
              Inside EnergyIQ &middot; Audits, Corrections &amp; Engineering Log
            </p>
            <h1 className="eiq-pub-serif mt-1.5 text-3xl font-semibold tracking-tight text-[var(--pub-ink)] sm:text-4xl">
              Engineering Journal &amp; Failure Postmortems
            </h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-[#2c382d]">
              Sanitized public record of root-cause debugging incidents, architectural evaluations (including rejected designs like <span className="eiq-code">afterCommit()</span>), verified milestones, and the master evidence registry.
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
              onClick={() => onNavigateSubRoute('architecture')}
              className="cursor-pointer rounded-full border border-[var(--pub-border-strong)] bg-[var(--pub-paper)] px-3.5 py-1.5 text-xs font-semibold text-[#1f3a25] hover:bg-[#ebe8dc]"
            >
              Architecture &#8594;
            </button>
          </div>
        </div>
      </header>

      {/* Filterable Postmortems Section */}
      <section aria-labelledby="failure-log-heading" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="failure-log-heading" className="eiq-pub-serif text-2xl font-semibold text-[var(--pub-ink)]">
              Documented Failures &amp; Root-Cause Traces ({filteredPostmortems.length})
            </h2>
            <p className="mt-0.5 text-sm text-[var(--pub-ink-muted)]">
              Seven-part postmortems: Expected &#8594; Happened &#8594; Investigation &#8594; Root Cause &#8594; Fix &#8594; Prevention &#8594; Remaining Unresolved.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter failure postmortems by engineering domain"
            className="flex flex-wrap gap-1.5"
          >
            {DOMAIN_FILTERS.map((domain) => {
              const active = selectedDomain === domain;
              return (
                <button
                  key={domain}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedDomain(domain)}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32] ${
                    active
                      ? 'border-[#1B3528] bg-[#1B3528] text-[#F1F5EF]'
                      : 'border-[var(--pub-border)] bg-[var(--pub-paper)] text-[#2b372c] hover:bg-[#ebe8dc]'
                  }`}
                >
                  {domain}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {filteredPostmortems.map((pm, idx) => (
            <ChallengePostmortemCard
              key={pm.id}
              postmortem={pm}
              defaultOpen={idx === 0}
            />
          ))}
        </div>
      </section>

      {/* Vertical Milestone Timeline Rail (GitHub-inspired chronology distinct from accordions) */}
      <section aria-labelledby="milestone-ledger-heading" className="mt-14">
        <div className="border-b border-[var(--pub-border)] pb-3">
          <h2 id="milestone-ledger-heading" className="eiq-pub-serif text-2xl font-semibold text-[var(--pub-ink)]">
            Verified Milestone Chronology
          </h2>
          <p className="mt-1 text-sm text-[var(--pub-ink-muted)]">
            Commit checkpoints paired with observed test, build, and deployment acceptance scope.
          </p>
        </div>

        <ol className="relative mt-6 space-y-7 border-l-2 border-[#1B3528]/25 pl-6">
          {JOURNAL_MILESTONES.map((ms) => (
            <li key={ms.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-[#f5f3ea] bg-[#1B3528]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eiq-code rounded bg-[#1B3528] px-2 py-0.5 text-[11px] font-bold text-[#F1F5EF]">
                    {ms.phase}
                  </span>
                  <span className="eiq-code text-xs text-[var(--pub-ink-muted)]">{ms.date}</span>
                  <span className="eiq-code text-xs text-[#2b372c]">{ms.commits}</span>
                </div>
                <VerificationScopeBadge scope={ms.scope} label={SCOPE_LABELS[ms.scope]} />
              </div>

              <h3 className="mt-2 text-base font-bold text-[var(--pub-ink)]">{ms.title}</h3>
              <p className="mt-1 max-w-[78ch] text-[13.5px] leading-relaxed text-[#2c382d]">{ms.summary}</p>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                <span className="font-medium text-[#1a5229]">Evidence: {ms.verification}</span>
                <span className="flex flex-wrap gap-1.5">
                  {ms.evidenceIds.map((id) => (
                    <EvidenceChip key={id} id={id} />
                  ))}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Master Evidence Registry (replaces the clipped sticky sidebar from /engineering) */}
      <section aria-labelledby="evidence-registry-heading" className="mt-14">
        <div className="border-b border-[var(--pub-border)] pb-3">
          <h2 id="evidence-registry-heading" className="eiq-pub-serif text-2xl font-semibold text-[var(--pub-ink)]">
            Master Evidence Index (EIQ-EV-01 – EIQ-EV-20)
          </h2>
          <p className="mt-1 text-sm text-[var(--pub-ink-muted)]">
            Complete verifiable registry synchronized against repository artifacts, ADRs, and test reports.
          </p>
        </div>

        <div className="mt-4 divide-y divide-[var(--pub-border)] border-b border-[var(--pub-border)]">
          {evidenceList.map((ev) => (
            <article key={ev.id} className="grid grid-cols-1 gap-2 py-4 md:grid-cols-[120px_minmax(0,1fr)_220px] md:items-start md:gap-5">
              <div className="flex items-center gap-2 md:flex-col md:items-start md:gap-1">
                <EvidenceChip id={ev.id} />
                <span className="eiq-code text-[11px] text-[var(--pub-ink-muted)]">{ev.date}</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--pub-ink)]">{ev.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[#2c382d]">{ev.observedResult}</p>
                <p className="mt-1 text-xs text-[#6d4008]">{ev.limitation}</p>
              </div>
              <div className="flex flex-col gap-1 md:items-end md:text-right">
                <VerificationScopeBadge scope={ev.scope} label={ev.scopeLabel} />
                <span className="eiq-code text-[11px] text-[var(--pub-ink-muted)]">{ev.commits}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="mt-8">
        <LimitationCallout
          note={{
            id: 'journal-sanitization-policy',
            title: 'Public Log Sanitization Boundary',
            summary:
              'Credentials, Access JWT headers, internal Railway service IDs, operator personal emails, and session tokens are permanently stripped from this public log.',
            evidenceIds: ['EIQ-EV-05', 'EIQ-EV-08', 'EIQ-EV-09'],
          }}
        />
      </div>
    </div>
  );
}
