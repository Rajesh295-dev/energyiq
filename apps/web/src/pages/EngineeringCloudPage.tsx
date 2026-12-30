import { useEffect, useState } from 'react';
import {
  CLOUD_LIMITATIONS,
  CLOUD_OPS_META,
  CLOUD_OPS_METRICS,
  CLOUD_OPS_SECTIONS,
  CLOUD_REFLECTION,
  PRIVATE_RELAY_COPY,
  DISTRIBUTED_DEPLOYMENT_ROLES,
  INFRASTRUCTURE_TRADEOFFS,
  LOCAL_TO_CLOUD_COPY,
} from '../features/engineering/data/cloudAndOpsData';
import type { EngineeringSubRoute } from '../features/engineering/data/types';
import { VerificationScopeBadge } from '../features/engineering/components/EditorialBadges';
import {
  FeaturedInvestigationSteppers,
  HybridCloudTopologyDiagram,
  TelemetryFlowExplorer,
  TrustBoundaryExplorer,
  ValidationMatrixExplorer,
} from '../features/engineering/components/CloudOpsVisuals';

interface EngineeringCloudPageProps {
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
}

export function EngineeringCloudPage({ onNavigateSubRoute }: EngineeringCloudPageProps) {
  const [activeId, setActiveId] = useState<string>(CLOUD_OPS_SECTIONS[0].id);

  useEffect(() => {
    const onScroll = () => {
      let current: string = CLOUD_OPS_SECTIONS[0].id;
      for (const sec of CLOUD_OPS_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (el && el.getBoundingClientRect().top <= 160) {
          current = sec.id;
        }
      }
      setActiveId(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const jumpTo = (id: string) => {
    setActiveId(id);
    const el = document.getElementById(id);
    if (el && typeof el.scrollIntoView === 'function') {
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <div className="eiq-pub-enter mx-auto w-full max-w-[1280px] px-4 pb-16 pt-8 sm:px-6 lg:pt-12">
      <header className="mx-auto max-w-[1040px] border-b border-[var(--pub-border)] pb-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[70ch]">
            <p className="eiq-code text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1a5229]">
              Inside EnergyIQ &middot; Cloud Deployment &amp; Observability
            </p>
            <h1 className="eiq-pub-serif mt-2 text-3xl font-semibold leading-[1.08] tracking-tight text-[var(--pub-ink)] sm:text-[44px]">
              {CLOUD_OPS_META.title}
            </h1>
            <p className="mt-3 text-[15.5px] leading-[1.65] text-[#2c382d]">
              {CLOUD_OPS_META.subtitle}
            </p>
            <p className="mt-3 text-xs text-[var(--pub-ink-muted)]">
              Updated {CLOUD_OPS_META.updatedAt} &middot; {CLOUD_OPS_META.readingTime} &middot; 100% offline static case study
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateSubRoute('architecture')}
              className="cursor-pointer rounded-full border border-[var(--pub-border-strong)] bg-[var(--pub-paper)] px-3.5 py-1.5 text-xs font-semibold text-[#1f3a25] hover:bg-[#ebe8dc]"
            >
              &#8592; Architecture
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

        <dl className="mt-6 grid grid-cols-2 border-y border-[var(--pub-border)] sm:grid-cols-4 sm:divide-x sm:divide-[var(--pub-border)]">
          {CLOUD_OPS_METRICS.map((m, idx) => (
            <div
              key={m.label}
              className={`py-4 ${idx < 2 ? 'border-b border-[var(--pub-border)] sm:border-b-0' : ''} ${
                idx % 2 === 0 ? 'pr-4 sm:pr-5' : 'pl-4 sm:pl-5'
              } ${idx > 0 ? 'sm:px-5' : 'sm:pl-0'}`}
            >
              <dd className="eiq-code text-2xl font-bold tracking-tight text-[var(--pub-ink)] tabular-nums">
                {m.value}
              </dd>
              <dt className="mt-0.5 text-xs font-semibold text-[#1f3a25]">{m.label}</dt>
              <p className="mt-0.5 text-[11.5px] text-[var(--pub-ink-muted)]">{m.detail}</p>
            </div>
          ))}
        </dl>
      </header>

      <div className="relative mt-10 xl:grid xl:grid-cols-[204px_minmax(0,1fr)] xl:gap-10">
        <aside className="hidden xl:sticky xl:top-20 xl:block xl:self-start">
          <nav aria-label="Cloud Deployment and Observability sections" className="space-y-1">
            <p className="eiq-code pb-2 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--pub-ink-muted)]">
              Sections
            </p>
            {CLOUD_OPS_SECTIONS.map((sec) => {
              const active = sec.id === activeId;
              return (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo(sec.id);
                  }}
                  aria-current={active ? 'location' : undefined}
                  className={`flex items-center gap-2 rounded-r border-l-2 py-1.5 pl-2.5 text-xs no-underline transition-colors ${
                    active
                      ? 'border-l-[#1B3528] font-semibold text-[var(--pub-ink)]'
                      : 'border-l-transparent text-[var(--pub-ink-muted)] hover:text-[var(--pub-ink)]'
                  }`}
                >
                  <span className="eiq-code text-[10.5px]">{sec.number}</span>
                  <span>{sec.label}</span>
                </a>
              );
            })}
          </nav>
        </aside>

        <article className="min-w-0 space-y-16">
          <section id="cloud-local-to-cloud" aria-labelledby="s1-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">01 &middot; Transition</p>
              <h2 id="s1-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">From Local to Cloud</h2>
              <p className="mt-4 text-[17px] font-medium leading-[1.6] text-[#172119]">{LOCAL_TO_CLOUD_COPY.lead}</p>
              <div className="mt-4 space-y-4 text-[15.5px] leading-[1.74] text-[#283429]">
                {LOCAL_TO_CLOUD_COPY.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </div>
          </section>

          <section id="cloud-topology" aria-labelledby="s2-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#255485]">02 &middot; Topology</p>
              <h2 id="s2-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">Distributed Deployment</h2>
              <p className="mt-4 text-[15.5px] leading-[1.72] text-[#283429]">
                I split application hosting, data and observability across four focused infrastructure roles. GroqCloud is a separate outbound dependency for conversational AI inference, not a fifth hosting or monitoring service.
              </p>
            </div>
            <div className="mx-auto max-w-[980px]">
              <HybridCloudTopologyDiagram />
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                {DISTRIBUTED_DEPLOYMENT_ROLES.map((r) => (
                  <article key={r.name} className="rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[var(--pub-ink)]">{r.name}</h3>
                        <p className="eiq-code text-[10.5px] text-[var(--pub-ink-muted)]">{r.role}</p>
                      </div>
                      <VerificationScopeBadge scope={r.scope} label={r.scopeLabel} />
                    </div>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-[#2c382d]">{r.body}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section id="cloud-observability" aria-labelledby="s3-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#0f695f]">03 &middot; Telemetry</p>
              <h2 id="s3-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">Engineering for Observability</h2>
              <p className="mt-4 text-[15.5px] leading-[1.72] text-[#283429]">
                I kept one dashboard and metric contract across local Docker and cloud deployment instead of maintaining forked dashboards. Auditing all three public dashboards identified 18 required Core API metrics (including scraper-generated <span className="eiq-code">up</span>) and three Loki channels (<span className="eiq-code">campus-energy</span>, <span className="eiq-code">ev-operations</span>, <span className="eiq-code">system-health</span>).
              </p>
            </div>
            <div className="mx-auto max-w-[980px]">
              <TelemetryFlowExplorer />
            </div>
            <div className="mx-auto mt-8 max-w-[68ch]">
              <h3 className="eiq-pub-serif text-2xl font-semibold text-[var(--pub-ink)]">{PRIVATE_RELAY_COPY.title}</h3>
              {PRIVATE_RELAY_COPY.paragraphs.map((p, i) => (
                <p key={i} className="mt-4 text-[15.5px] leading-[1.72] text-[#283429]">{p}</p>
              ))}
            </div>
          </section>

          <section id="cloud-security" aria-labelledby="s4-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1B3528]">04 &middot; Least Privilege</p>
              <h2 id="s4-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">Secure by Design</h2>
              <p className="mt-4 text-[15.5px] leading-[1.72] text-[#283429]">
                My core security rule for this migration was simple: an observability credential must never become an application credential. Curated Grafana dashboards are publicly accessible over TLS, while login, root, and datasource administration routes return <span className="eiq-code">HTTP 404</span>.
              </p>
            </div>
            <div className="mx-auto max-w-[980px]">
              <TrustBoundaryExplorer />
            </div>
          </section>

          <section id="cloud-investigations" aria-labelledby="s5-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#874807]">05 &middot; Debugging &amp; Proof</p>
              <h2 id="s5-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">Production Investigations &amp; Validation</h2>
              <p className="mt-4 text-[15.5px] leading-[1.72] text-[#283429]">
                Most failures surfaced at integration boundaries rather than inside isolated business logic. These five condensed investigations separate confirmed root causes from preventive hardening, paired with a five-layer validation matrix separating repo/CLI checks from owner-verified deployed evidence.
              </p>
            </div>
            <div className="mx-auto max-w-[980px]">
              <FeaturedInvestigationSteppers onOpenJournal={() => onNavigateSubRoute('journal')} />
              <ValidationMatrixExplorer />
            </div>
          </section>

          <section id="cloud-constraints" aria-labelledby="s6-heading" className="scroll-mt-24 border-b border-[var(--pub-border)] pb-14">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#9c5609]">06 &middot; Honesty &amp; Trade-Offs</p>
              <h2 id="s6-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">Engineering Under Constraints</h2>
            </div>
            <div className="mx-auto mt-6 max-w-[980px]">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {INFRASTRUCTURE_TRADEOFFS.map((item) => (
                  <article key={item.id} className="rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-4">
                    <h3 className="text-sm font-bold text-[var(--pub-ink)]">{item.decision}</h3>
                    <dl className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#2c382d]">
                      <div><dt className="inline font-semibold text-[var(--pub-ink)]">Alternative: </dt><dd className="inline">{item.alternative}</dd></div>
                      <div><dt className="inline font-semibold text-[#1a5229]">Chosen: </dt><dd className="inline">{item.chosen}</dd></div>
                      <div><dt className="inline font-semibold text-[#9c5609]">Trade-off: </dt><dd className="inline">{item.tradeOff}</dd></div>
                      <div><dt className="inline font-semibold text-[var(--pub-ink-muted)]">Revisit when: </dt><dd className="inline">{item.revisitTrigger}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>

              <div className="mt-6 rounded-xl border border-[#d6b78a] bg-[#fcf6eb] p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#874807]">
                  Open Operational Limitations
                </h3>
                <ul className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-[#3e3222]">
                  {CLOUD_LIMITATIONS.map((lim) => (
                    <li key={lim} className="border-l-2 border-[#9c5609]/45 pl-3">{lim}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="cloud-reflection" aria-labelledby="s7-heading" className="scroll-mt-24">
            <div className="mx-auto max-w-[68ch]">
              <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">07 &middot; Reflection</p>
              <h2 id="s7-heading" className="eiq-pub-serif mt-2 text-3xl font-semibold text-[var(--pub-ink)]">What Production Taught Me</h2>
              <p className="mt-4 text-[17px] font-medium leading-[1.6] text-[#172119]">{CLOUD_REFLECTION.lead}</p>
              <div className="mt-4 space-y-4 text-[15.5px] leading-[1.74] text-[#283429]">
                {CLOUD_REFLECTION.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              <aside className="mt-7 border-l-[3px] border-l-[#1B3528] py-1 pl-5">
                <blockquote className="eiq-pub-serif text-[20px] font-medium leading-[1.5] text-[#14261c]">
                  &ldquo;{CLOUD_REFLECTION.quote}&rdquo;
                </blockquote>
              </aside>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
}
