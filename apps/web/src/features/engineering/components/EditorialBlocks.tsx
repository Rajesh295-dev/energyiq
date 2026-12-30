import { useState } from 'react';
import type {
  ChallengePostmortemData,
  ComparisonTableData,
  DecisionRecordData,
  EvidenceRecord,
  LimitationNote,
  OwnerReflectionData,
  ScreenshotSpecData,
  ValidatedResultMetric,
} from '../data/types';
import { GITHUB_BLOB_BASE } from '../data/evidenceRegistry';
import {
  EditorialProvenanceTag,
  EvidenceChip,
  VerificationScopeBadge,
} from './EditorialBadges';

export function EvidenceReferenceCard({ record }: { record: EvidenceRecord }) {
  return (
    <article
      className="rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4"
      aria-label={`Evidence ${record.id}: ${record.title}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <EvidenceChip id={record.id} />
          <span className="eiq-code text-[11px] text-[var(--eiq-ink-muted)]">{record.date}</span>
        </div>
        <VerificationScopeBadge scope={record.scope} label={record.scopeLabel} />
      </div>

      <h3 className="mt-2 text-sm font-semibold leading-snug text-[var(--eiq-ink)]">
        {record.title}
      </h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[#2d382f]">{record.observedResult}</p>

      <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--eiq-border)] pt-2.5 text-[12px]">
        <div>
          <dt className="font-semibold text-[var(--eiq-ink-muted)]">Commits / Baseline</dt>
          <dd className="eiq-code mt-0.5 text-[var(--eiq-ink)]">{record.commits}</dd>
        </div>
        <div>
          <dt className="font-semibold text-[var(--eiq-ink-muted)]">Artifacts</dt>
          <dd className="eiq-code mt-1 space-y-0.5 text-[11px] leading-snug text-[#354236]">
            {record.artifacts.map((artifact) => (
              <div key={artifact} className="break-words [overflow-wrap:anywhere]">
                {artifact}
              </div>
            ))}
          </dd>
        </div>
        {(record.adrs.length > 0 || record.specs.length > 0) && (
          <div>
            <dt className="font-semibold text-[var(--eiq-ink-muted)]">Specs &amp; ADRs</dt>
            <dd className="mt-0.5 text-[#354236]">
              {[...record.adrs, ...record.specs].join(' · ')}
            </dd>
          </div>
        )}
        <div>
          <dt className="font-semibold text-[var(--eiq-ink-muted)]">Limitation / Caveat</dt>
          <dd className="mt-0.5 text-[#5b4d34]">{record.limitation}</dd>
        </div>
      </dl>
    </article>
  );
}

export function DecisionRecordCard({ decision }: { decision: DecisionRecordData }) {
  return (
    <section
      aria-labelledby={`decision-${decision.id}`}
      className="my-5 rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-5 shadow-[var(--eiq-shadow-sm)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--eiq-border)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-[#1B3528] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#F1F5EF]">
            {decision.adrNumber}
          </span>
          <span className="text-[11.5px] font-semibold text-[#1a5229]">{decision.status}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {decision.evidenceIds.map((id) => (
            <EvidenceChip key={id} id={id} />
          ))}
        </div>
      </div>

      <h3
        id={`decision-${decision.id}`}
        className="mt-3 text-base font-bold tracking-tight text-[var(--eiq-ink)]"
      >
        {decision.title}
      </h3>

      <dl className="mt-3 grid grid-cols-1 gap-3 text-[13.5px] leading-relaxed sm:grid-cols-2">
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
            Problem
          </dt>
          <dd className="mt-1 text-[#253126]">{decision.problem}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
            Constraints
          </dt>
          <dd className="mt-1 text-[#253126]">{decision.constraints}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
            Options Considered
          </dt>
          <dd className="mt-1 text-[#253126]">{decision.optionsConsidered.join(' · ')}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
            Chosen Decision
          </dt>
          <dd className="mt-1 font-medium text-[var(--eiq-ink)]">{decision.chosenDecision}</dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--eiq-border)] pt-3 text-[12.5px]">
        <p className="text-[#455046]">
          <span className="font-semibold text-[var(--eiq-ink)]">Trade-offs: </span>
          {decision.tradeoffs}
        </p>
        <a
          href={`${GITHUB_BLOB_BASE}/${decision.sourcePath}`}
          target="_blank"
          rel="noopener noreferrer"
          className="eiq-code min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-[11.5px] font-semibold text-[#145a32] underline-offset-2 hover:underline"
        >
          {decision.sourcePath.split('/').pop()} &#8599;
        </a>
      </div>
    </section>
  );
}

export function TechnicalComparisonTable({ table }: { table: ComparisonTableData }) {
  return (
    <section
      aria-labelledby={`comp-${table.id}`}
      className="my-6 rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`comp-${table.id}`} className="text-[15px] font-bold text-[var(--eiq-ink)]">
            {table.title}
          </h3>
          <p className="mt-1 text-[12.5px] text-[var(--eiq-ink-muted)]">{table.caption}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <EditorialProvenanceTag provenance={table.provenance} />
          {table.evidenceIds.map((id) => (
            <EvidenceChip key={id} id={id} />
          ))}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--eiq-border)]">
        <table className="w-full border-collapse text-left text-[12px]">
          <caption className="sr-only">{table.caption}</caption>
          <thead className="bg-[var(--eiq-surface-muted)] text-[10.5px] uppercase tracking-wider text-[#3d473e]">
            <tr>
              {table.headers.map((header) => (
                <th key={header} scope="col" className="px-2.5 py-2 font-semibold whitespace-nowrap">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--eiq-border)] tabular-nums">
            {table.rows.map((row) => (
              <tr
                key={row.label}
                className={row.highlight ? 'bg-[#eef6ec]' : 'bg-[var(--eiq-surface)]'}
              >
                <th
                  scope="row"
                  className="px-2.5 py-2 font-sans font-semibold text-[var(--eiq-ink)]"
                >
                  {row.label}
                </th>
                {row.values.map((val, idx) => (
                  <td key={`${row.label}-${idx}`} className="px-2.5 py-2 text-[#232f25]">
                    {val}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {table.footnote && (
        <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--eiq-ink-muted)]">
          {table.footnote}
        </p>
      )}
    </section>
  );
}

export function ChallengePostmortemCard({
  postmortem,
  defaultOpen = false,
}: {
  postmortem: ChallengePostmortemData;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <article className="rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-4 py-3.5 text-left transition-colors hover:bg-[#f4f2e8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-[#ebe8dc] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#2d382f]">
              {postmortem.domain}
            </span>
            {postmortem.evidenceIds.map((id) => (
              <EvidenceChip key={id} id={id} />
            ))}
          </div>
          <h3 className="mt-1.5 text-[15px] font-bold leading-snug text-[var(--eiq-ink)]">
            {postmortem.title}
          </h3>
        </div>
        <span
          aria-hidden="true"
          className="mt-1 shrink-0 rounded-full border border-[var(--eiq-border)] bg-[#f7f5ed] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d3f26]"
        >
          {open ? 'Hide trace −' : 'Inspect 7-part trace +'}
        </span>
      </button>

      {open && (
        <div className="border-t border-[var(--eiq-border)] px-4 py-4">
          <dl className="grid grid-cols-1 gap-3 text-[13.5px] leading-relaxed md:grid-cols-2">
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[#1a5229]">
                1. Expected
              </dt>
              <dd className="mt-0.5 text-[#273328]">{postmortem.expected}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[#9c3018]">
                2. What Happened
              </dt>
              <dd className="mt-0.5 text-[#273328]">{postmortem.happened}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                3. Investigation
              </dt>
              <dd className="mt-0.5 text-[#273328]">{postmortem.investigation}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                4. Root Cause
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--eiq-ink)]">{postmortem.rootCause}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[#145a32]">
                5. Solution Implemented
              </dt>
              <dd className="mt-0.5 text-[#273328]">{postmortem.solution}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                6. Regression Prevention
              </dt>
              <dd className="mt-0.5 text-[#273328]">{postmortem.regressionPrevention}</dd>
            </div>
          </dl>
          <div className="mt-3 rounded-lg border border-[#e7c78e] bg-[#fbf5e6] px-3 py-2 text-[12.5px] text-[#6d4008]">
            <span className="font-bold">7. Remaining Unresolved: </span>
            {postmortem.remainingUnresolved}
          </div>
        </div>
      )}
    </article>
  );
}

export function ValidatedResultsGrid({ metrics }: { metrics: ValidatedResultMetric[] }) {
  return (
    <div className="my-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
      {metrics.map((m) => (
        <article
          key={m.label}
          className="flex flex-col justify-between rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                {m.label}
              </span>
              <VerificationScopeBadge scope={m.scope} label={m.scopeLabel} />
            </div>
            <p className="mt-2 text-lg font-bold tracking-tight text-[var(--eiq-ink)] tabular-nums">
              {m.value}
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#354236]">{m.detail}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--eiq-border)] pt-2">
            {m.evidenceIds.map((id) => (
              <EvidenceChip key={id} id={id} />
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

export function LimitationCallout({ note }: { note: LimitationNote }) {
  return (
    <aside
      aria-label={`Acknowledged limitation: ${note.title}`}
      className="my-5 rounded-xl border border-[#e3c489] border-l-4 border-l-[#9c5609] bg-[#fcf6e8] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#754006]">{note.title}</h3>
        <div className="flex flex-wrap gap-1">
          {note.evidenceIds.map((id) => (
            <EvidenceChip key={id} id={id} />
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5c390c]">{note.summary}</p>
    </aside>
  );
}

export function OwnerReflectionCallout({ reflection }: { reflection: OwnerReflectionData }) {
  return (
    <aside
      aria-label={`Author perspective: ${reflection.topic}`}
      className="my-7 border-l-[3px] border-l-[#1B3528] py-1 pl-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1B3528]">
          Author Reflection &middot; {reflection.topic}
        </span>
        <EditorialProvenanceTag provenance="REFLECTION" />
      </div>
      <blockquote className="eiq-pub-serif mt-2 text-[19px] font-medium leading-[1.52] text-[#14261c]">
        &ldquo;{reflection.quoteOrSummary}&rdquo;
      </blockquote>
      <p className="mt-2 text-xs text-[#4f5a50]">{reflection.context}</p>
    </aside>
  );
}

export function ScreenshotEvidenceFigure({ spec }: { spec: ScreenshotSpecData }) {
  if (spec.imageSrc) {
    return (
      <figure className="my-6 rounded-xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--eiq-ink)]">{spec.title}</span>
            <span className="eiq-code text-[11px] text-[var(--eiq-ink-muted)]">{spec.route}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {spec.evidenceIds.map((id) => (
              <EvidenceChip key={id} id={id} />
            ))}
          </div>
        </div>
        <img
          src={spec.imageSrc}
          alt={spec.title}
          loading="lazy"
          className="aspect-video w-full rounded-lg border border-[var(--eiq-border)] object-cover"
        />
        <figcaption className="mt-2.5 text-[12.5px] leading-relaxed text-[var(--eiq-ink-muted)]">
          {spec.caption}
        </figcaption>
      </figure>
    );
  }

  return (
    <aside
      aria-label={`Planned visual capture: ${spec.title}`}
      className="my-4 rounded-xl border border-[var(--eiq-border)] bg-[#f7f5ee] px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] font-bold text-[var(--eiq-ink)]">{spec.title}</span>
          <span className="eiq-code text-[11px] text-[var(--eiq-ink-muted)]">{spec.route}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-[#d6cab2] bg-[#f4efe4] px-2 py-0.5 text-[10.5px] font-semibold text-[#5b4d34]">
            Capture Queued
          </span>
          {spec.evidenceIds.map((id) => (
            <EvidenceChip key={id} id={id} />
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#3b473c]">
        {spec.verifiedBasis} <span className="text-[var(--eiq-ink-muted)]">(Target file: <code className="eiq-code text-[11px]">{spec.filename}</code>; no mock or synthetic image substituted.)</span>
      </p>
    </aside>
  );
}
