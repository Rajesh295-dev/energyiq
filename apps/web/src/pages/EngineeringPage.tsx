import { useEffect, useMemo, useState } from 'react';
import {
  CASE_STUDY_CHAPTERS,
  CASE_STUDY_META,
  CLOSING_REFLECTION,
  EXECUTIVE_METRICS,
  VERIFIED_LEDGER,
} from '../features/engineering/data/caseStudyContent';
import { FAILURE_POSTMORTEMS } from '../features/engineering/data/architectureAndJournalData';
import { EVIDENCE_REGISTRY, GITHUB_REPO_URL } from '../features/engineering/data/evidenceRegistry';
import type { EngineeringSubRoute, EvidenceRecord } from '../features/engineering/data/types';
import { EditorialProvenanceTag } from '../features/engineering/components/EditorialBadges';
import {
  ChallengePostmortemCard,
  LimitationCallout,
  OwnerReflectionCallout,
  TechnicalComparisonTable,
} from '../features/engineering/components/EditorialBlocks';
import {
  ArchitectureEvolutionRibbon,
  AuthenticTwinGallery,
  CampusOpeningHeroVisual,
  DomainGlyph,
  EvidenceDrawerModal,
  type DomainGlyphKind,
} from '../features/engineering/components/PublicationVisuals';
import {
  DarkBenchmarkStage,
  ProposalTransactionStepper,
  SaturationReplayStrip,
} from '../features/engineering/components/InteractiveExplainers';
import { SimulationPipelineFlow } from '../features/engineering/components/SimulationPipelineFlow';
import { AdvisorEvidenceShowcase } from '../features/engineering/components/AdvisorEvidenceShowcase';
import {
  HeroEngineeringStrip,
  SpecDrivenWorkflowStrip,
  SystemArchitectureFlowDiagram,
} from '../features/engineering/components/EngineeringDiagrams';

interface EngineeringPageProps {
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
  onProgressChange?: (pct: number) => void;
}

const CHAPTER_NAV_META: Record<string, { label: string; icon: DomainGlyphKind; color: string }> = {
  'ch-1': { label: 'Engineering Vision', icon: 'vision', color: '#1a5229' },
  'ch-2': { label: 'System Architecture', icon: 'network', color: '#255485' },
  'ch-3': { label: 'Product Experience', icon: 'cube', color: '#0f695f' },
  'ch-4': { label: 'Applied AI', icon: 'ai', color: '#5335a6' },
  'ch-5': { label: 'Agentic Systems', icon: 'shield', color: '#1B3528' },
  'ch-6': { label: 'Constraints & Ops', icon: 'cloud', color: '#874807' },
};

export function EngineeringPage({
  onNavigateSubRoute,
  onProgressChange,
}: EngineeringPageProps) {
  const [activeChapterId, setActiveChapterId] = useState<string>(CASE_STUDY_CHAPTERS[0].id);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord | null>(null);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  const activeChapter = useMemo(
    () => CASE_STUDY_CHAPTERS.find((c) => c.id === activeChapterId) ?? CASE_STUDY_CHAPTERS[0],
    [activeChapterId],
  );
  const activeNavMeta = CHAPTER_NAV_META[activeChapter.id] ?? CHAPTER_NAV_META['ch-1'];

  useEffect(() => {
    const computeProgress = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        onProgressChange?.(0);
        return;
      }
      onProgressChange?.(Math.max(0, Math.min(100, (window.scrollY / scrollable) * 100)));
    };
    computeProgress();
    window.addEventListener('scroll', computeProgress, { passive: true });
    window.addEventListener('resize', computeProgress);
    return () => {
      window.removeEventListener('scroll', computeProgress);
      window.removeEventListener('resize', computeProgress);
    };
  }, [onProgressChange]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateActiveChapter = () => {
      const elements = CASE_STUDY_CHAPTERS.map((c) => document.getElementById(c.id)).filter(
        (el): el is HTMLElement => Boolean(el),
      );
      if (elements.length === 0) return;
      if (window.scrollY <= 12) {
        setActiveChapterId(elements[0].id);
        return;
      }
      const docHeight = document.documentElement.scrollHeight;
      if (
        docHeight > window.innerHeight + 40 &&
        window.innerHeight + window.scrollY >= docHeight - 40
      ) {
        setActiveChapterId(elements[elements.length - 1].id);
        return;
      }
      let current = elements[0].id;
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= 160) {
          current = el.id;
        }
      }
      setActiveChapterId(current);
    };
    updateActiveChapter();
    window.addEventListener('scroll', updateActiveChapter, { passive: true });
    window.addEventListener('resize', updateActiveChapter);
    return () => {
      window.removeEventListener('scroll', updateActiveChapter);
      window.removeEventListener('resize', updateActiveChapter);
    };
  }, []);

  const jumpToId = (targetId: string) => {
    setMobileTocOpen(false);
    if (CASE_STUDY_CHAPTERS.some((c) => c.id === targetId)) {
      setActiveChapterId(targetId);
    }
    const el = document.getElementById(targetId);
    if (el && typeof el.scrollIntoView === 'function') {
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const openEvidence = (id: string) => {
    const rec = EVIDENCE_REGISTRY[id];
    if (rec) setSelectedEvidence(rec);
  };

  return (
    <div className="eiq-pub-enter mx-auto w-full max-w-[1280px] px-4 pb-16 pt-7 sm:px-6 lg:pt-10">
      {/* Opening Editorial Hero with Authentic Day / Night / Winter Snow 3D Campus Crossfade */}
      <section aria-labelledby="case-study-hero-heading" className="mx-auto max-w-[1040px]">
        <div className="max-w-[760px]">
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1a5229]">
            Software Engineering Case Study &middot; End-to-End System Build
          </p>
          <h1
            id="case-study-hero-heading"
            className="eiq-pub-serif mt-2 text-[36px] font-semibold leading-[1.06] text-[var(--pub-ink)] sm:text-[52px]"
          >
            {CASE_STUDY_META.title}
          </h1>
          <p className="mt-2.5 text-[19px] font-medium leading-[1.35] tracking-[-0.015em] text-[#1a5229] sm:text-[23px]">
            {CASE_STUDY_META.headline}
          </p>
          <p className="mt-2.5 max-w-[66ch] text-[15.5px] leading-[1.65] text-[#354236]">
            {CASE_STUDY_META.subtitle}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--pub-ink-muted)]">
            <span>
              By <strong className="font-semibold text-[var(--pub-ink)]">{CASE_STUDY_META.author}</strong>
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>{CASE_STUDY_META.updatedAt}</span>
            <span aria-hidden="true">&middot;</span>
            <span>{CASE_STUDY_META.readingTimeSummary}</span>
            <span aria-hidden="true" className="hidden sm:inline">&middot;</span>
            <nav aria-label="Quick section links" className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => jumpToId('ch-2')} className="cursor-pointer font-medium text-[#1a5229] underline-offset-2 hover:underline">
                Architecture
              </button>
              <button type="button" onClick={() => jumpToId('ch-4')} className="cursor-pointer font-medium text-[#1a5229] underline-offset-2 hover:underline">
                Applied AI
              </button>
              <button type="button" onClick={() => jumpToId('ch-5')} className="cursor-pointer font-medium text-[#1a5229] underline-offset-2 hover:underline">
                Agentic Safety
              </button>
              <button type="button" onClick={() => jumpToId('ch-6')} className="cursor-pointer font-medium text-[#1a5229] underline-offset-2 hover:underline">
                Constraints
              </button>
              <button type="button" onClick={() => jumpToId('closing-reflection')} className="cursor-pointer font-medium text-[#1a5229] underline-offset-2 hover:underline">
                Reflection
              </button>
            </nav>
          </div>
        </div>

        {/* Engineering-first 4-layer architecture strip balancing the domain visual */}
        <HeroEngineeringStrip onJumpToChapter={jumpToId} />

        {/* Domain Context Schematic: Fictional campus simulation powering the engineering story */}
        <div className="mt-5">
          <CampusOpeningHeroVisual />
        </div>

        {/* Simplified Hairline Metric Strip */}
        <dl className="mt-6 grid grid-cols-2 border-y border-[var(--pub-border)] sm:grid-cols-4 sm:divide-x sm:divide-[var(--pub-border)]">
          {EXECUTIVE_METRICS.map((m, idx) => (
            <div
              key={m.label}
              className={`py-4 ${
                idx < 2 ? 'border-b border-[var(--pub-border)] sm:border-b-0' : ''
              } ${idx % 2 === 0 ? 'pr-4 sm:pr-5' : 'pl-4 sm:pl-5'} ${
                idx > 0 ? 'sm:px-5' : 'sm:pl-0'
              }`}
            >
              <dd className="eiq-code text-2xl font-bold tracking-tight text-[var(--pub-ink)] tabular-nums sm:text-[26px]">
                {m.value}
              </dd>
              <dt className="mt-0.5 text-xs font-semibold text-[#1f3a25]">{m.label}</dt>
              <p className="mt-0.5 text-[11.5px] text-[var(--pub-ink-muted)]">{m.detail}</p>
            </div>
          ))}
        </dl>

        {/* Accessible Qualification Disclosure (keeps full honesty without hero clutter) */}
        <details className="mt-3 text-xs text-[var(--pub-ink-muted)]">
          <summary className="cursor-pointer font-medium text-[#1a5229] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] rounded">
            Verification details &amp; evaluation context
          </summary>
          <p className="mt-2 max-w-[82ch] leading-relaxed text-[#354236]">
            Test breakdown: <strong className="text-[var(--pub-ink)]">200 passing application tests</strong> (61 Java passed with 1 intentionally skipped dataset exporter, 45 Python passed, 94 Frontend passed) and <strong className="text-[var(--pub-ink)]">9/9 contract checks</strong> passed. Optimization timings (5–28 ms deterministic vs. 547–755 ms ML-forecast) come from verified synthetic held-out scenarios using illustrative <span className="eiq-code">SIMULATED</span> tariffs. Real PostgreSQL 16 <span className="eiq-code">V7</span> integration testing and live cloud staging verification remain pending.
          </p>
        </details>
      </section>

      {/* Mobile Compact Sticky Chapter Indicator */}
      <div className="sticky top-12 z-20 -mx-4 mt-8 border-y border-[var(--pub-border)] bg-[#f5f3ea]/95 px-4 backdrop-blur-xs xl:hidden">
        <button
          type="button"
          aria-expanded={mobileTocOpen}
          onClick={() => setMobileTocOpen((v) => !v)}
          className="flex h-9 w-full cursor-pointer items-center justify-between text-xs font-semibold text-[var(--pub-ink)]"
        >
          <span className="inline-flex items-center gap-2">
            <span style={{ color: activeNavMeta.color }}>
              <DomainGlyph kind={activeNavMeta.icon} className="h-3.5 w-3.5" />
            </span>
            <span>{activeNavMeta.label}</span>
          </span>
          <span aria-hidden="true" className="text-[var(--pub-ink-muted)]">
            {mobileTocOpen ? '▲' : '▼'}
          </span>
        </button>
        {mobileTocOpen && (
          <nav aria-label="Mobile chapter contents" className="border-t border-[var(--pub-border)] py-2">
            {CASE_STUDY_CHAPTERS.map((chap) => {
              const meta = CHAPTER_NAV_META[chap.id] ?? CHAPTER_NAV_META['ch-1'];
              const active = chap.id === activeChapter.id;
              return (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => jumpToId(chap.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                    active ? 'bg-[#e3f1e1] font-bold text-[#1B3528]' : 'text-[#2c382d]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span style={{ color: meta.color }}>
                      <DomainGlyph kind={meta.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span>{meta.label}</span>
                  </span>
                  <span className="eiq-code text-[11px] text-[var(--pub-ink-muted)]">{chap.readingTime}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Main Editorial Body: Restrained Domain-Icon Margin Nav + Centered 68ch Prose + Break-Out Visuals */}
      <div className="relative mt-12 xl:grid xl:grid-cols-[204px_minmax(0,1fr)] xl:gap-10">
        <aside className="hidden xl:sticky xl:top-20 xl:block xl:self-start">
          <nav aria-label="Chapter contents" className="space-y-1">
            <p className="eiq-code pb-2 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--pub-ink-muted)]">
              Chapters
            </p>
            {CASE_STUDY_CHAPTERS.map((chap) => {
              const meta = CHAPTER_NAV_META[chap.id] ?? CHAPTER_NAV_META['ch-1'];
              const active = chap.id === activeChapter.id;
              return (
                <a
                  key={chap.id}
                  href={`#${chap.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jumpToId(chap.id);
                  }}
                  aria-current={active ? 'location' : undefined}
                  className={`flex items-center gap-2 rounded-r border-l-2 py-1.5 pl-2.5 text-xs leading-snug no-underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                    active
                      ? 'border-l-[#1B3528] font-semibold text-[var(--pub-ink)]'
                      : 'border-l-transparent text-[var(--pub-ink-muted)] hover:text-[var(--pub-ink)]'
                  }`}
                >
                  <span
                    style={{ color: active ? meta.color : '#687369' }}
                    className="transition-colors"
                  >
                    <DomainGlyph kind={meta.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span>{meta.label}</span>
                </a>
              );
            })}
          </nav>
        </aside>

        {/* Continuous Six-Chapter Narrative */}
        <article
          aria-label="Inside EnergyIQ Technical Case Study"
          className="min-w-0 space-y-20"
        >
          {CASE_STUDY_CHAPTERS.map((chap) => {
            const meta = CHAPTER_NAV_META[chap.id] ?? CHAPTER_NAV_META['ch-1'];
            const postmortems = (chap.postmortemIds ?? [])
              .map((pid) => FAILURE_POSTMORTEMS.find((item) => item.id === pid))
              .filter((p): p is NonNullable<typeof p> => Boolean(p));

            return (
              <section
                key={chap.id}
                id={chap.id}
                aria-labelledby={`${chap.id}-heading`}
                className="scroll-mt-24 border-b border-[var(--pub-border)] pb-16 last:border-b-0"
              >
                <div className="mx-auto max-w-[68ch]">
                  <header>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--pub-ink-muted)]">
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold"
                        style={{ color: meta.color }}
                      >
                        <DomainGlyph kind={meta.icon} className="h-3.5 w-3.5" />
                        <span className="eiq-code">{chap.number}</span>
                        <span>{meta.label}</span>
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{chap.readingTime} read</span>
                    </div>
                    <h2
                      id={`${chap.id}-heading`}
                      className="eiq-pub-serif mt-2.5 text-[30px] font-semibold leading-[1.14] text-[var(--pub-ink)] sm:text-[36px]"
                    >
                      {chap.title}
                    </h2>
                    <p className="mt-1.5 text-[14.5px] font-medium" style={{ color: meta.color }}>
                      {chap.subtitle}
                    </p>
                  </header>

                  <p className="mt-5 text-[17px] font-medium leading-[1.6] text-[#172119]">
                    {chap.lead}
                  </p>

                  <div className="mt-4 space-y-4 text-[15.5px] leading-[1.74] text-[#283429]">
                    {chap.paragraphs.map((paragraph, idx) => (
                      <p key={`${chap.id}-p-${idx}`}>{paragraph}</p>
                    ))}
                  </div>

                  {/* Inline Evidence Citations */}
                  <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[var(--pub-ink-muted)]">Evidence:</span>
                    {chap.evidenceIds.map((evId) => (
                      <button
                        key={evId}
                        type="button"
                        onClick={() => openEvidence(evId)}
                        className="eiq-code cursor-pointer rounded border border-[var(--pub-border)] bg-[var(--pub-paper)] px-2 py-0.5 text-[11px] font-semibold text-[#1B3528] underline-offset-2 transition-colors hover:border-[#1B3528] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
                      >
                        {evId}
                      </button>
                    ))}
                  </div>

                  {chap.reflection && (
                    <div className="mt-6">
                      <OwnerReflectionCallout reflection={chap.reflection} />
                    </div>
                  )}

                  {chap.conceptualNote && (
                    <div className="mt-7 border-t border-[var(--pub-border)] pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--pub-ink)]">
                          <DomainGlyph kind="facility" className="h-4 w-4 text-[#1B3528]" />
                          <span>{chap.conceptualNote.title}</span>
                        </h3>
                        <EditorialProvenanceTag provenance="CONCEPTUAL" />
                      </div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#354236]">
                        {chap.conceptualNote.body}
                      </p>
                      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {chap.conceptualNote.domains.map((domain) => (
                          <li
                            key={domain}
                            className="border-l-2 border-[#1B3528]/30 pl-2.5 text-[13px] font-medium text-[#223025]"
                          >
                            {domain}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Break-out Visuals, Authentic Captures & Interactive Explainers */}
                <div className="mx-auto max-w-[980px]">
                  {chap.includesArchitectureEvolution && (
                    <>
                      <SystemArchitectureFlowDiagram />
                      <ArchitectureEvolutionRibbon
                        onOpenArchitecture={() => onNavigateSubRoute('architecture')}
                      />
                    </>
                  )}

                  {chap.id === 'ch-3' && (
                    <>
                      <SimulationPipelineFlow />
                      <AuthenticTwinGallery expandable />
                      {chap.comparisons && (
                        <div className="mt-6 grid grid-cols-1 gap-4">
                          {chap.comparisons.map((comp) => (
                            <TechnicalComparisonTable key={comp.id} table={comp} />
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {chap.id === 'ch-4' && (
                    <>
                      <DarkBenchmarkStage />
                      {chap.comparisons && (
                        <details className="mt-4 rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] px-4 py-3">
                          <summary className="cursor-pointer text-xs font-semibold text-[#1B3528]">
                            Inspect exact numeric tables (v2 replay, 44-event ablation &amp; archived v1)
                          </summary>
                          <div className="mt-3 space-y-4">
                            {chap.comparisons.map((comp) => (
                              <TechnicalComparisonTable key={comp.id} table={comp} />
                            ))}
                          </div>
                        </details>
                      )}
                    </>
                  )}

                  {chap.id === 'ch-5' && (
                    <>
                      <SpecDrivenWorkflowStrip />
                      <ProposalTransactionStepper />
                      <AdvisorEvidenceShowcase />
                      {chap.comparisons && (
                        <div className="mt-4">
                          {chap.comparisons.map((comp) => (
                            <TechnicalComparisonTable key={comp.id} table={comp} />
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {chap.id === 'ch-6' && (
                    <>
                      <SaturationReplayStrip />
                      <figure className="my-7 overflow-hidden rounded-xl border border-[#2c323d] bg-[#111217]">
                        <img
                          src="/assets/case-study/monitor-dashboard.webp"
                          alt="2x Retina EnergyIQ dark operational monitoring view displaying Live Twin and EV metrics, 2,233 kW demand, 0.0 kW balance reconciliation and EV drift, 8 of 26 charging ports active, and the 24h Campus Energy Activity trend chart"
                          loading="lazy"
                          width={2880}
                          height={1800}
                          className="aspect-[16/10] w-full object-cover"
                        />
                        <figcaption className="border-t border-[#2c323d] bg-[#181b1f] px-4 py-2.5 text-xs leading-relaxed text-[#c7d0d9]">
                          <strong className="text-[#e6edf3]">Authentic operational monitoring capture (<span className="eiq-code">/monitor</span>):</strong> Live Twin &amp; EV workspace displaying 2,233 kW demand, 0.0 kW energy balance reconciliation, 0.0 kW EV drift, 8/26 active charging ports (147.7 kW), and the 24-hour Campus Energy Activity profile (<span className="eiq-code">SIMULATED</span>).
                        </figcaption>
                      </figure>
                      {postmortems.length > 0 && (
                        <div className="mt-6 space-y-2.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
                            <h3 className="text-sm font-bold text-[var(--pub-ink)]">
                              Three Headline Engineering Cases (of 11 documented)
                            </h3>
                            <button
                              type="button"
                              onClick={() => onNavigateSubRoute('journal')}
                              className="cursor-pointer text-xs font-semibold text-[#1a5229] underline-offset-2 hover:underline"
                            >
                              Browse all 11 postmortems &amp; timeline &#8594;
                            </button>
                          </div>
                          {postmortems.map((pm, idx) => (
                            <ChallengePostmortemCard
                              key={pm.id}
                              postmortem={pm}
                              defaultOpen={idx === 0}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {chap.limitations && (
                    <div className="mx-auto mt-6 max-w-[68ch]">
                      {chap.limitations.map((lim) => (
                        <LimitationCallout key={lim.id} note={lim} />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}

          {/* Dedicated Closing Reflection: Rethinking Modern Software Engineering */}
          <section
            id={CLOSING_REFLECTION.id}
            aria-labelledby="closing-reflection-heading"
            className="scroll-mt-24 border-b border-[var(--pub-border)] pb-16"
          >
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-[0.1em] text-[#1a5229]">
                {CLOSING_REFLECTION.eyebrow}
              </p>
              <h2
                id="closing-reflection-heading"
                className="eiq-pub-serif mt-2 text-[30px] font-semibold leading-[1.14] text-[var(--pub-ink)] sm:text-[36px]"
              >
                {CLOSING_REFLECTION.title}
              </h2>
              <p className="mt-4 text-[17px] font-medium leading-[1.6] text-[#172119]">
                {CLOSING_REFLECTION.lead}
              </p>
              <div className="mt-4 space-y-4 text-[15.5px] leading-[1.74] text-[#283429]">
                {CLOSING_REFLECTION.paragraphs.map((paragraph, idx) => (
                  <p key={`closing-p-${idx}`}>{paragraph}</p>
                ))}
              </div>
              <aside className="mt-7 border-l-[3px] border-l-[#1B3528] py-1 pl-5">
                <blockquote className="eiq-pub-serif text-[20px] font-medium leading-[1.5] text-[#14261c]">
                  &ldquo;{CLOSING_REFLECTION.quote}&rdquo;
                </blockquote>
                <p className="mt-2 text-xs text-[#4f5a50]">{CLOSING_REFLECTION.context}</p>
              </aside>
            </div>
          </section>

          {/* Closing Verified Today vs. Pending / Honest Limits Ledger */}
          <section
            id="outcomes-ledger"
            aria-labelledby="outcomes-ledger-heading"
            className="scroll-mt-24 mx-auto max-w-[980px] border-t border-[var(--pub-border)] pt-10"
          >
            <div className="max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
                Qualification Summary
              </p>
              <h2
                id="outcomes-ledger-heading"
                className="eiq-pub-serif mt-1.5 text-[28px] font-semibold text-[var(--pub-ink)]"
              >
                Verified Results and Open Limitations
              </h2>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-8 border-y border-[var(--pub-border)] py-6 md:grid-cols-2 md:divide-x md:divide-[var(--pub-border)]">
              <div className="md:pr-6">
                <h3 className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1a5229]">
                  <DomainGlyph kind="shield" className="h-4 w-4" />
                  <span>Verified Today (Local)</span>
                </h3>
                <ul className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed text-[#253126]">
                  {VERIFIED_LEDGER.verifiedToday.map((item) => (
                    <li key={item} className="border-l-2 border-[#1a7532]/50 pl-3">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="md:pl-6">
                <h3 className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9c5609]">
                  <DomainGlyph kind="grid" className="h-4 w-4" />
                  <span>Pending &amp; Known Limitations</span>
                </h3>
                <ul className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed text-[#3e3222]">
                  {VERIFIED_LEDGER.pendingOrLimited.map((item) => (
                    <li key={item} className="border-l-2 border-[#9c5609]/45 pl-3">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateSubRoute('architecture')}
                className="cursor-pointer rounded-full bg-[#1B3528] px-4 py-2 text-xs font-semibold text-[#F1F5EF] transition-colors hover:bg-[#14291f]"
              >
                Inspect Architecture &amp; ADRs &#8594;
              </button>
              <button
                type="button"
                onClick={() => onNavigateSubRoute('journal')}
                className="cursor-pointer rounded-full border border-[var(--pub-border-strong)] bg-[var(--pub-paper)] px-4 py-2 text-xs font-semibold text-[var(--pub-ink)] transition-colors hover:bg-[#ebe8dc]"
              >
                Browse All 11 Postmortems
              </button>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-[var(--pub-border-strong)] bg-transparent px-4 py-2 text-xs font-semibold text-[#1a5229] no-underline hover:bg-[#ebe8dc]"
              >
                View Source on GitHub &#8599;
              </a>
            </div>
          </section>
        </article>
      </div>

      <EvidenceDrawerModal
        record={selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
      />
    </div>
  );
}
