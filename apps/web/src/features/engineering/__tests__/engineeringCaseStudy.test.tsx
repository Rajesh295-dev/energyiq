import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App';
import { resolveAppRoute } from '../../../app/useAppRoute';
import EngineeringShell from '../EngineeringShell';
import { CASE_STUDY_CHAPTERS } from '../data/caseStudyContent';
import { EVIDENCE_REGISTRY } from '../data/evidenceRegistry';
import { apiClient } from '../../../lib/api/client';

describe('Inside EnergyIQ Hybrid Editorial Publication', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('resolves all three approved engineering routes cleanly including trailing slashes', () => {
    expect(resolveAppRoute('/engineering')).toBe('engineering');
    expect(resolveAppRoute('/engineering/')).toBe('engineering');
    expect(resolveAppRoute('/engineering/architecture')).toBe('engineering-architecture');
    expect(resolveAppRoute('/engineering/architecture/')).toBe('engineering-architecture');
    expect(resolveAppRoute('/engineering/journal')).toBe('engineering-journal');
    expect(resolveAppRoute('/operations')).toBe('monitor');
  });

  it('renders authentic crossfade hero, simplified metrics, domain-icon chapter nav, and interactive explainers', async () => {
    const user = userEvent.setup();
    render(
      <EngineeringShell
        subRoute="overview"
        onNavigateSubRoute={vi.fn()}
        onReturnToCampus={vi.fn()}
      />,
    );

    // Revised engineering-first opening direction & balanced hero architecture strip + domain schematic
    expect(screen.getByText('Engineering an Intelligent Software System')).toBeInTheDocument();
    expect(
      screen.getByText(
        /An end-to-end engineering case study exploring the architecture, implementation, and evolution of a software product/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Core engineering architecture pillars' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Illustrated editorial schematic/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/Base demand 2,492 kW/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Day' }));
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Base demand 2,708 kW/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Winter Snow' }));
    expect(screen.getByRole('button', { name: 'Winter Snow' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Base demand 3,386 kW/i)).toBeInTheDocument();

    // Interactive schematic component tooltip displays verified simulation context
    await user.click(screen.getByRole('button', { name: 'Inspect Battery Storage' }));
    const heroStatuses = screen.getAllByRole('status');
    expect(heroStatuses.some((el) => /2\.0 MWh · 50% SoC/i.test(el.textContent ?? ''))).toBe(true);

    // Global Advisor button intentionally omitted on publication masthead
    expect(screen.queryByTestId('advisor-toggle-button')).not.toBeInTheDocument();

    // Simplified executive metrics & 6 chapters
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('26')).toBeInTheDocument();
    expect(screen.getByText('224')).toBeInTheDocument();
    expect(screen.getByText('5–28 ms')).toBeInTheDocument();
    expect(CASE_STUDY_CHAPTERS).toHaveLength(6);
    for (const chap of CASE_STUDY_CHAPTERS) {
      expect(screen.getByRole('heading', { name: chap.title })).toBeInTheDocument();
    }

    // Meaningful chapter navigation labels with SVG icons
    const desktopToc = screen.getByRole('navigation', { name: 'Chapter contents' });
    const tocLinks = within(desktopToc).getAllByRole('link');
    expect(tocLinks).toHaveLength(6);
    expect(tocLinks[0]).toHaveTextContent('Engineering Vision');
    expect(tocLinks[1]).toHaveTextContent('System Architecture');
    expect(tocLinks[2]).toHaveTextContent('Product Experience');
    expect(tocLinks[3]).toHaveTextContent('Applied AI');
    expect(tocLinks[4]).toHaveTextContent('Agentic Systems');
    expect(tocLinks[5]).toHaveTextContent('Constraints & Ops');
    expect(tocLinks[0].querySelector('svg')).not.toBeNull();

    // Chapter 02 interactive three-runtime architecture diagram
    const sysArchRegion = screen.getByRole('region', {
      name: /Three-Runtime Topology & Cross-Service Data Flow/i,
    });
    expect(within(sysArchRegion).getByText('Zero DB creds in AI')).toBeInTheDocument();
    await user.click(within(sysArchRegion).getByRole('button', { name: /Inspect Applied AI & Optimizer/i }));
    expect(within(sysArchRegion).getByText(/Zero database credentials and zero write authority/i)).toBeInTheDocument();

    await user.click(within(sysArchRegion).getByRole('button', { name: /Inspect GroqCloud Inference/i }));
    expect(within(sysArchRegion).getByText(/GroqCloud hosts openai\/gpt-oss-20b for conversational inference/i)).toBeInTheDocument();

    // Chapter 05 Spec-Driven Development & audit methodology strip + closing reflection
    expect(screen.getByRole('heading', { name: /How AI-Assisted Velocity Stayed Accountable/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Rethinking Modern Software Engineering' })).toBeInTheDocument();

    // Chapter 03 interactive Simulation-to-Visualization pipeline
    const pipeline = screen.getByRole('region', { name: /How EnergyIQ Synchronizes Physics into a 3D Twin/i });
    expect(within(pipeline).getByRole('button', { name: /01.*Environmental Inputs/i })).toBeInTheDocument();
    const engineStageBtn = within(pipeline).getByRole('button', { name: /02.*Simulation Engine/i });
    expect(engineStageBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(pipeline).getByText('1,001.8 kW')).toBeInTheDocument();

    await user.click(within(pipeline).getByRole('button', { name: 'Spring · Night' }));
    expect(within(pipeline).getByText('0.0 kW')).toBeInTheDocument();
    expect(within(pipeline).getByText(/Pulse paused at 0\.0 kW/i)).toBeInTheDocument();

    await user.click(within(pipeline).getByRole('button', { name: 'Winter · Snow' }));
    expect(within(pipeline).getByText('94.2 kW')).toBeInTheDocument();

    await user.click(within(pipeline).getByRole('button', { name: 'REST 2 s' }));
    fireEvent.keyDown(engineStageBtn, { key: 'ArrowRight' });
    expect(within(pipeline).getByRole('button', { name: /03.*Telemetry Delivery/i })).toHaveAttribute('aria-pressed', 'true');
    expect(within(pipeline).getByText(/84\.6% smaller/i)).toBeInTheDocument();

    // Secondary expandable digital twin screenshot evidence + full-resolution lightbox
    const screenshotSummary = screen.getByText(/Inspect captured digital twin screenshots/i);
    await user.click(screenshotSummary);
    const ch3Details = screenshotSummary.closest('details');
    expect(ch3Details).not.toBeNull();
    await user.click(within(ch3Details!).getByRole('button', { name: 'Inspect full resolution' }));
    const lightbox = screen.getByRole('dialog', { name: /Full-resolution capture/i });
    expect(lightbox).toBeInTheDocument();
    await user.click(within(lightbox).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /Full-resolution capture/i })).not.toBeInTheDocument();

    // Measured 3D rendering benchmark preserved
    expect(screen.getByText('724 (-46.8%)')).toBeInTheDocument();

    // Vercel-inspired dark benchmark stage toggles v2 <-> v1
    expect(screen.getByText(/v2 Authoritative: Deterministic Opt beats ML in 5\/6 scenarios/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'v1 Archived' }));
    expect(screen.getByText(/v1 Archived: Historical Phase 8B benchmark/i)).toBeInTheDocument();

    // Figma-inspired V7 proposal stepper switches branches cleanly
    await user.click(screen.getByRole('button', { name: 'Tamper (422)' }));
    expect(screen.getByText('Rejected · HTTP 422')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stale Rev (409)' }));
    expect(screen.getByText(/Even a clock-only update increments control_revision/i)).toBeInTheDocument();

    // Focused AI Advisor & Human Approval captures in Chapter 05
    expect(screen.getByAltText(/2x Retina capture of the EnergyIQ Advisor OR-Tools Dispatch/i)).toHaveAttribute('loading', 'lazy');
    expect(screen.getByRole('button', { name: '1 · Confirmation Required' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('PENDING · No state change yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '2 · Server Applied' }));
    expect(screen.getByRole('button', { name: '2 · Server Applied' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('APPLIED · Verified by server')).toBeInTheDocument();

    // Secondary expandable full Advisor context & dark monitor capture
    expect(screen.getByText(/Inspect complete application context \(campus twin \+ Advisor drawer\)/i)).toBeInTheDocument();
    expect(screen.getByAltText(/EnergyIQ dark operational monitoring view/i)).toHaveAttribute('loading', 'lazy');

    // Click inline evidence citation -> accessible dialog
    const evButtons = screen.getAllByRole('button', { name: 'EIQ-EV-17' });
    await user.click(evButtons[0]);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/224 passing application tests/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close evidence details' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supports keyboard navigation across Architecture Evolution stages and ordered ADR-0001..0010 on /engineering/architecture', async () => {
    const user = userEvent.setup();
    render(
      <EngineeringShell
        subRoute="architecture"
        onNavigateSubRoute={vi.fn()}
        onReturnToCampus={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: /System Architecture & Decision Ledger/i })).toBeInTheDocument();
    expect(screen.getByText(/PostgreSQL 16\.16 \(Flyway V1–V7\)/i)).toBeInTheDocument();

    const adrHeadings = screen.getAllByText(/^ADR-00\d\d$/).map((el) => el.textContent);
    expect(adrHeadings.indexOf('ADR-0002')).toBeGreaterThan(-1);
    expect(adrHeadings.indexOf('ADR-0002')).toBeLessThan(adrHeadings.indexOf('ADR-0003'));

    const stageOneBtn = screen.getByRole('button', { name: /Phase 1/i });
    await user.click(stageOneBtn);
    expect(stageOneBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(stageOneBtn, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /Phase 2/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('filters all 12 postmortems, vertical chronology, and master evidence index on /engineering/journal', async () => {
    const user = userEvent.setup();
    render(
      <EngineeringShell
        subRoute="journal"
        onNavigateSubRoute={vi.fn()}
        onReturnToCampus={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: /Documented Failures & Root-Cause Traces \(12\)/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Master Evidence Index \(EIQ-EV-01 – EIQ-EV-18\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Security & Auth' }));
    expect(screen.getByRole('heading', { name: /Documented Failures & Root-Cause Traces \(2\)/i })).toBeInTheDocument();
    expect(screen.getByText(/Cloud \/actuator\* Returning 200 SPA HTML/i)).toBeInTheDocument();
    expect(screen.getByText(/Rejecting afterCommit\(\) for Flyway V7/i)).toBeInTheDocument();
  });

  it('links every chapter evidence ID to valid entries in the canonical evidence registry', () => {
    for (const chap of CASE_STUDY_CHAPTERS) {
      expect(chap.evidenceIds.length).toBeGreaterThan(0);
      for (const id of chap.evidenceIds) {
        expect(EVIDENCE_REGISTRY[id]).toBeDefined();
      }
    }
  });

  it('decouples /engineering* from live telemetry header and preserves sessionStorage credentials across navigation', async () => {
    window.history.replaceState(null, '', '/engineering');
    window.sessionStorage.setItem('energyiq.session.id', 's-preserved-test-1234');
    window.sessionStorage.setItem('energyiq.session.token', 'tok-preserved-test-5678');

    const getCampusSpy = vi.spyOn(apiClient, 'getCampus').mockRejectedValue(new Error('offline'));
    const getSimSpy = vi.spyOn(apiClient, 'getCampusSimulation').mockRejectedValue(new Error('offline'));
    const syncSpy = vi.spyOn(apiClient, 'syncCampusEnvironment').mockRejectedValue(new Error('offline'));

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Inside EnergyIQ' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();
    expect(screen.queryByText(/SIMULATED · DISCONNECTED/i)).not.toBeInTheDocument();
    expect(getCampusSpy).not.toHaveBeenCalled();
    expect(getSimSpy).not.toHaveBeenCalled();
    expect(syncSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('app-footer')).toBeInTheDocument();

    const user = userEvent.setup();
    const subNav = screen.getByRole('navigation', { name: 'Case study sections' });
    await user.click(within(subNav).getByRole('link', { name: 'Architecture' }));
    expect(await screen.findByRole('heading', { name: /System Architecture & Decision Ledger/i })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/engineering/architecture');

    await user.click(screen.getByRole('button', { name: /Live Twin/i }));
    expect(await screen.findByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem('energyiq.session.id')).toBe('s-preserved-test-1234');
    expect(window.sessionStorage.getItem('energyiq.session.token')).toBe('tok-preserved-test-5678');
    expect(getCampusSpy).toHaveBeenCalled();

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    await user.click(within(primaryNav).getByRole('link', { name: 'Monitor' }));
    expect(screen.queryByTestId('app-footer')).not.toBeInTheDocument();
  });

  it('renders /engineering/cloud as the fourth independent page between Architecture and Engineering Log', async () => {
    expect(resolveAppRoute('/engineering/cloud')).toBe('engineering-cloud');
    window.history.pushState({}, '', '/engineering/cloud');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: /From Local Compose to Distributed Cloud/i })).toBeInTheDocument();

    const subNav = screen.getByRole('navigation', { name: 'Case study sections' });
    const links = within(subNav).getAllByRole('link').map((a) => a.textContent?.trim());
    expect(links).toEqual([
      'Case Study',
      'Architecture',
      'Cloud Deployment & Observability',
      'Engineering Log',
    ]);

    const user = userEvent.setup();
    expect(screen.getByRole('heading', { name: 'Closing the Observability Gap Without Expanding the Attack Surface' })).toBeInTheDocument();

    expect(screen.getByText(/GroqCloud is a separate outbound dependency for conversational AI inference/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /GroqCloud: GroqCloud \(External\)/i }));
    expect(screen.getByText(/External conversational inference using openai\/gpt-oss-20b/i)).toBeInTheDocument();

    // Interactive topology node selection
    await user.click(screen.getByRole('button', { name: /Oracle Ubuntu VM/i }));
    expect(screen.getByText(/Restricted POST panel queries/i)).toBeInTheDocument();

    // Interactive telemetry flow switch
    await user.click(screen.getByRole('tab', { name: 'Events Push (Loki)' }));
    expect(screen.getByRole('heading', { name: /Core API Sanitizer → Basic Auth Push → Loki public_events/i })).toBeInTheDocument();

    // Interactive validation matrix filter
    const matrixGroup = screen.getByRole('group', { name: /Filter validation matrix by layer/i });
    await user.click(within(matrixGroup).getByRole('button', { name: 'Security' }));
    expect(screen.getByText(/Nginx login\/root\/admin HTTP 404/i)).toBeInTheDocument();

    // Sanitization check: no full correlation IDs or Worker deployment IDs leaked
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('c474fde957e14326a2ae6bb2589937fb');
    expect(text).not.toContain('541d28d9-24c8-40a8-85dd-d8488597d9f1');
    expect(text).not.toContain('ee45cf9f-e6d7-4073-ad13-568448cb0100');
  });

  it('switches homepage System Explorer between Campus Digital Twin, Cloud Architecture, and static Monitor preview', async () => {
    window.history.pushState({}, '', '/engineering');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );

    const explorer = await screen.findByTestId('homepage-system-explorer');
    const tabs = within(explorer).getByRole('tablist', { name: 'System Explorer views' });
    expect(within(tabs).getByRole('tab', { name: 'Campus Digital Twin' })).toHaveAttribute('aria-selected', 'true');

    const user = userEvent.setup();
    await user.click(within(tabs).getByRole('tab', { name: 'Cloud Architecture' }));
    expect(within(explorer).getByRole('heading', { name: /Hybrid Cloud Runtime & Observability Split/i })).toBeInTheDocument();

    await user.click(within(tabs).getByRole('tab', { name: 'Monitor' }));
    expect(within(explorer).getByText(/Recorded deployment capture/i)).toBeInTheDocument();
    expect(within(explorer).getByRole('link', { name: /Open Live Monitor/i })).toHaveAttribute('href', '/monitor');
    expect(explorer.querySelector('iframe')).toBeNull();
  });
});
