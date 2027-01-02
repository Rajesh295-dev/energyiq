import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../lib/api/client';
import type {
  EvFixtureId,
  EvLifecycleStatus,
  EvVehicleStateDto,
  PublicDashboardDescriptor,
} from '../types/api';
import { ErrorPanel, LoadingState } from '../components/FeedbackStates';
import { CampusEnergyActivityPanel } from '../features/campus-twin/controls/CampusEnergyActivityPanel';
import {
  buildRecordedSampleFromSim,
  type RecordedSessionSample,
} from '../features/campus-twin/lib/energyActivity';
import {
  formatKw,
  getHubDisplayName,
  getShortBuildingName,
} from '../features/campus-twin/lib/simMetrics';
import type { TelemetryStreamStatus } from '../features/campus-twin/lib/useCampusTelemetryStream';
import { useRendererMetrics } from '../features/campus-twin/lib/rendererMetrics';
import { buildDefaultSyncPayload } from '../features/campus-twin/lib/visitorEnv';
import type { AppRoute } from '../app/useAppRoute';
import { isLegacyOperationsPath } from '../app/useAppRoute';
import { EvHubMatrixCard } from '../features/monitor/EvHubMatrixCard';
import { GrafanaDashboardPanel } from '../features/monitor/GrafanaDashboardPanel';
import { resolveGrafanaEmbedState } from '../features/monitor/grafanaEmbed';
import { RendererDiagnosticsTab } from '../features/monitor/RendererDiagnosticsTab';
import { SystemStatusPanel } from '../features/status/SystemStatusPanel';

type MonitorTabId = 'twin' | 'ai-observability' | 'campus-energy' | 'ev-operations' | 'system-health' | 'renderer';

interface MonitorPageProps {
  telemetryStatus?: TelemetryStreamStatus;
  onNavigate?: (route: AppRoute) => void;
  onFocusVehicleInCampus?: (vehicleId: string) => void;
}

const FALLBACK_PUBLIC_DASHBOARDS: Record<
  'ai-observability' | 'campus-energy' | 'ev-operations' | 'system-health',
  PublicDashboardDescriptor
> = {
  'ai-observability': {
    id: 'ai-observability',
    title: 'AI Observability',
    category: 'LLMOps & AI',
    description:
      'AI Engine request performance, provider-reported token usage, resource utilization, model availability, operations summary, and simulated optimization impact.',
    publicPath: '/public-dashboards/e1900004000040008000000000000004?kiosk&theme=dark',
  },
  'campus-energy': {
    id: 'campus-energy',
    title: 'Campus Energy',
    category: 'Energy & Grid',
    description:
      'Prometheus-backed global campus demand, solar PV generation, net grid import, and energy balance drift.',
    publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=dark',
  },
  'ev-operations': {
    id: 'ev-operations',
    title: 'EV Operations',
    category: 'EV Fleet',
    description:
      'Charging demand by hub, waiting queues, active vehicle states, arrivals, departures, and curtailments.',
    publicPath: '/public-dashboards/e1900002000040008000000000000002?kiosk&theme=dark',
  },
  'system-health': {
    id: 'system-health',
    title: 'System Health',
    category: 'Platform SLA',
    description:
      'Service availability, telemetry freshness, aggregate throughput/p95 latency, and active session concurrency.',
    publicPath: '/public-dashboards/e1900003000040008000000000000003?kiosk&theme=dark',
  },
};

const MONITOR_TABS: Array<{ id: MonitorTabId; label: string }> = [
  { id: 'system-health', label: 'System Health' },
  { id: 'ai-observability', label: 'AI Observability' },
  { id: 'campus-energy', label: 'Campus Energy' },
  { id: 'ev-operations', label: 'EV Operations' },
  { id: 'twin', label: 'Live Twin & EV' },
  { id: 'renderer', label: '3D Renderer' },
];

function resolveInitialMonitorTab(): MonitorTabId {
  if (typeof window === 'undefined') return 'system-health';
  const requested = new URLSearchParams(window.location.search).get('tab');
  if (requested && MONITOR_TABS.some((t) => t.id === requested)) {
    return requested as MonitorTabId;
  }
  if (isLegacyOperationsPath(window.location.pathname)) {
    return 'system-health';
  }
  return 'system-health';
}

const LIFECYCLE_FILTERS: Array<'ALL' | EvLifecycleStatus> = [
  'ALL',
  'ARRIVING',
  'EN_ROUTE',
  'WAITING',
  'PARKING',
  'CHARGING',
  'CHARGE_COMPLETE',
  'DEPARTING',
  'EXITED',
];

function FullscreenIcon({ active }: { active: boolean }) {
  return active ? (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6 2.5v3.5H2.5M10 2.5v3.5h3.5M6 13.5V10H2.5M10 13.5V10h3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 6V2.5H6M13.5 6V2.5H10M2.5 10v3.5H6M13.5 10v3.5H10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M9.5 2.5h4v4M13.5 2.5 7 9M6.5 4H3.5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1H11a1 1 0 0 0 1-1v-3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Full-width operational `/monitor` workspace uniting interactive React EV/port inspection
 * and browser-local 3D diagnostics with public-safe Grafana OSS dark-theme dashboards.
 */
export function MonitorPage({
  telemetryStatus = 'LIVE',
  onNavigate,
  onFocusVehicleInCampus,
}: MonitorPageProps) {
  const rendererMetrics = useRendererMetrics();
  const queryClient = useQueryClient();
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeTab, setActiveTab] = useState<MonitorTabId>(resolveInitialMonitorTab);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EvLifecycleStatus>('ALL');
  const [hubFilter, setHubFilter] = useState<'ALL' | 'ev-west-hub' | 'ev-south-hub'>('ALL');
  const [recordedSamples, setRecordedSamples] = useState<RecordedSessionSample[]>([]);

  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
  });

  const dashboardsQuery = useQuery({
    queryKey: ['public-dashboards'],
    queryFn: ({ signal }) => apiClient.getPublicDashboards(signal),
    staleTime: 30_000,
    retry: false,
  });

  const systemStatusQuery = useQuery({
    queryKey: ['system-status'],
    queryFn: ({ signal }) => apiClient.getSystemStatus(signal),
    staleTime: 15_000,
    retry: false,
  });
  // Fail-closed: QA deterministic fixtures stay hidden unless backend explicitly advertises them enabled.
  const evFixturesEnabled = systemStatusQuery.data?.evFixturesEnabled === true;

  const fixtureMutation = useMutation({
    mutationFn: (payload: { fixtureId: EvFixtureId; timeScale: number }) =>
      apiClient.initEvFixture(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
      setSelectedVehicleId(updated.evSimulation?.vehicles[0]?.vehicleId ?? null);
    },
  });

  const stepMutation = useMutation({
    mutationFn: (dtSeconds: number) => apiClient.stepEvFixture({ dtSeconds }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
    },
  });

  const exitFixtureMutation = useMutation({
    mutationFn: () => apiClient.resetCampusSimulation(buildDefaultSyncPayload()),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
      setSelectedVehicleId(null);
    },
  });

  const sim = simQuery.data;
  const evSim = sim?.evSimulation;

  useEffect(() => {
    if (!sim) return;
    const sample = buildRecordedSampleFromSim(sim);
    setRecordedSamples((prev) => {
      const next = prev.filter((s) => s.key !== sample.key);
      next.push(sample);
      return next.length > 64 ? next.slice(next.length - 64) : next;
    });
  }, [sim]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setActiveTab(resolveInitialMonitorTab());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const filteredVehicles = useMemo(() => {
    const vehicles = evSim?.vehicles ?? [];
    const term = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (hubFilter !== 'ALL' && v.destinationHubId !== hubFilter) return false;
      if (!term) return true;
      return (
        v.displayLabel.toLowerCase().includes(term) ||
        v.vehicleId.toLowerCase().includes(term) ||
        v.modelName.toLowerCase().includes(term)
      );
    });
  }, [evSim?.vehicles, hubFilter, searchQuery, statusFilter]);

  const selectedVehicle: EvVehicleStateDto | null =
    selectedVehicleId && evSim
      ? evSim.vehicles.find((v) => v.vehicleId === selectedVehicleId) ?? null
      : null;

  const resolveDescriptor = (
    id: 'ai-observability' | 'campus-energy' | 'ev-operations' | 'system-health',
  ): PublicDashboardDescriptor =>
    dashboardsQuery.data?.publicDashboards?.find((d) => d.id === id) ?? FALLBACK_PUBLIC_DASHBOARDS[id];

  const toggleFullscreen = async () => {
    const el = workspaceRef.current;
    if (!el || typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen permission restrictions
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = MONITOR_TABS.findIndex((t) => t.id === activeTab);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MONITOR_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MONITOR_TABS.length) % MONITOR_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MONITOR_TABS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      setActiveTab(MONITOR_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const isGrafanaTab =
    activeTab === 'ai-observability' ||
    activeTab === 'campus-energy' ||
    activeTab === 'ev-operations' ||
    activeTab === 'system-health';
  const activeDescriptor = isGrafanaTab ? resolveDescriptor(activeTab) : null;
  const grafanaEmbed = activeDescriptor
    ? resolveGrafanaEmbedState(activeDescriptor, dashboardsQuery.data)
    : null;

  return (
    <div
      ref={workspaceRef}
      className="eiq-monitor-dark flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-x-hidden bg-[var(--mon-bg)] text-[var(--mon-ink)]"
      data-testid="monitor-page"
    >
      {/* Integrated Dark Observability Workspace Tab Strip (fixed height across all 5 tabs) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#22262e] bg-[#14161d] px-3 py-1.5 sm:min-h-[44px] sm:flex-nowrap sm:px-4">
        <nav
          aria-label="Monitor sections"
          role="tablist"
          onKeyDown={handleTabKeyDown}
          className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {MONITOR_TABS.map((tab, idx) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                data-testid={`monitor-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`cursor-pointer whitespace-nowrap rounded-[6px] px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#A3C99A] ${
                  isActive
                    ? 'bg-[#293E30] font-semibold text-[#A3C99A]'
                    : 'bg-transparent font-medium text-[#9fa7b3] hover:bg-[#1e222a] hover:text-[#e6edf3]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {isGrafanaTab && grafanaEmbed?.available ? (
          <div className="flex w-full shrink-0 items-center justify-between gap-2 text-[11px] text-[#9fa7b3] sm:w-auto sm:justify-end">
            <span>Aggregated simulation data</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                aria-pressed={isFullscreen}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#2c323d] bg-[#1c2029] text-[#c7d0d9] transition-colors hover:border-[#3e4656] hover:bg-[#252a35] hover:text-white focus-visible:outline-2 focus-visible:outline-[#3fb950]"
              >
                <FullscreenIcon active={isFullscreen} />
              </button>
              <a
                href={grafanaEmbed.embedUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Open in Grafana"
                title="Open in Grafana"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#2c323d] bg-[#1c2029] text-[#c7d0d9] no-underline transition-colors hover:border-[#3fb950] hover:bg-[#145a32] hover:text-white focus-visible:outline-2 focus-visible:outline-[#3fb950]"
              >
                <ExternalLinkIcon />
              </a>
            </div>
          </div>
        ) : (
          <div className="hidden h-7 shrink-0 sm:block" aria-hidden="true" />
        )}
      </div>

      {/* Independent Scrollable Content Area below Persistent Monitor Navigation */}
      <div className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col lg:overflow-y-auto">

      {/* Tab 1: Interactive Live Twin & 26-Port EV Inspector (Session-Specific Telemetry) */}
      {activeTab === 'twin' && simQuery.isLoading && !sim && (
        <div className="mx-auto w-[95%] max-w-[1680px] px-4 py-10 sm:px-6">
          <LoadingState label="Loading campus energy & EV telemetry monitor…" />
        </div>
      )}
      {activeTab === 'twin' && simQuery.error && !sim && (
        <div className="mx-auto w-[95%] max-w-[1680px] px-4 py-10 sm:px-6">
          <ErrorPanel
            title="Unable to load campus monitor"
            message={simQuery.error.message}
            correlationId={simQuery.error instanceof ApiRequestError ? simQuery.error.correlationId : undefined}
            onRetry={() => void simQuery.refetch()}
          />
        </div>
      )}
      {activeTab === 'twin' && sim && (
        <div className="mx-auto w-full max-w-[1680px] space-y-4 px-3 py-3 sm:px-5" data-testid="monitor-panel-twin">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mon-ink-muted)]">
            <span>
              <strong className="font-semibold text-[var(--mon-ink)]">Visitor Session Scope</strong> &middot;{' '}
              {sim.timeLabel} ({sim.timezoneAbbr ?? sim.timezone}) &middot; Isolated to this browser tab (simulated)
            </span>
          </div>
          {/* Authoritative 5-KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-3.5 shadow-[var(--mon-shadow)]">
              <div className="text-[11px] font-medium text-[var(--mon-ink-muted)]">Total Campus Demand</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--mon-ink)]">{formatKw(sim.campusTotalDemandKw)}</div>
              <div className="text-[10.5px] text-[var(--mon-ink-muted)]">SIMULATED</div>
            </div>
            <div className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-3.5 shadow-[var(--mon-shadow)]">
              <div className="text-[11px] font-medium text-[var(--mon-ink-muted)]">Solar Generation</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--mon-green)]">{formatKw(sim.solarGenerationKw)}</div>
              <div className="text-[10.5px] text-[var(--mon-ink-muted)]">{sim.weatherCondition}</div>
            </div>
            <div className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-3.5 shadow-[var(--mon-shadow)]">
              <div className="text-[11px] font-medium text-[var(--mon-ink-muted)]">Net Grid Import</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--mon-orange)]">{formatKw(sim.netGridImportKw)}</div>
              <div className="text-[10.5px] text-[var(--mon-ink-muted)]">Cap {formatKw(sim.gridImportCapacityKw)}</div>
            </div>
            <div className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-3.5 shadow-[var(--mon-shadow)]">
              <div className="text-[11px] font-medium text-[var(--mon-ink-muted)]">EV Charging Load</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--mon-green)]">
                {evSim ? `${evSim.totalChargingKw.toFixed(1)} kW` : `${sim.evChargingKw.toFixed(1)} kW`}
              </div>
              <div className="text-[10.5px] text-[var(--mon-ink-muted)] tabular-nums">
                {evSim ? `${evSim.occupiedPorts}/${evSim.totalPorts} ports · ${evSim.waitingCount} wait` : '26 ports'}
              </div>
            </div>
            <div className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-3.5 shadow-[var(--mon-shadow)]">
              <div className="text-[11px] font-medium text-[var(--mon-ink-muted)]">Balance Reconciliation</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--mon-ink)]">
                {sim.campusDoubleCountErrorKw.toFixed(1)} kW
              </div>
              <div className="text-[10.5px] text-[var(--mon-ink-muted)]">
                EV drift {evSim ? evSim.evEnergyBalanceErrorKw.toFixed(1) : '0.0'} kW
              </div>
            </div>
          </div>

          {/* Preserved Full-Scale Session Campus Energy Activity Chart */}
          <CampusEnergyActivityPanel
            sim={sim}
            displayMinutes={sim.timeOfDayMinutes}
            recordedSamples={recordedSamples}
            variant="full"
            theme="dark"
          />

          {/* Full 26-Port EV Hub Matrices (16 Hub A + 10 Hub B) */}
          {evSim && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {evSim.hubs.map((hub) => (
                <EvHubMatrixCard
                  key={hub.hubId}
                  hub={hub}
                  selectedVehicleId={selectedVehicleId}
                  onSelectVehicle={(vid) => setSelectedVehicleId(vid)}
                />
              ))}
            </div>
          )}

          {/* Selected Vehicle Inspection & 3D Camera Focus Link */}
          {selectedVehicle && (
            <section
              aria-live="polite"
              data-testid="monitor-selected-vehicle"
              className="rounded-md border border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] p-4 shadow-[var(--mon-shadow)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--mon-ink)]">
                  {selectedVehicle.displayLabel} &middot; {selectedVehicle.modelName} (
                  {selectedVehicle.category.replace('_', ' ')})
                </h3>
                <div className="flex items-center gap-3">
                  {onFocusVehicleInCampus && selectedVehicle.status !== 'EXITED' && (
                    <button
                      type="button"
                      onClick={() => onFocusVehicleInCampus(selectedVehicle.vehicleId)}
                      className="cursor-pointer rounded border border-[var(--mon-green-border)] bg-[#145a32] px-3 py-1 text-xs font-semibold text-white hover:bg-[#196f3d]"
                    >
                      Follow in 3D Campus
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedVehicleId(null)}
                    className="cursor-pointer text-xs font-semibold text-[var(--mon-green)] hover:underline"
                  >
                    Clear selection
                  </button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-[var(--mon-ink)] sm:grid-cols-5 tabular-nums">
                <div><span className="text-[var(--mon-ink-muted)]">Status:</span> <strong>{selectedVehicle.status}</strong></div>
                <div><span className="text-[var(--mon-ink-muted)]">Destination:</span> <strong>{getHubDisplayName(selectedVehicle.destinationHubId)}</strong></div>
                <div><span className="text-[var(--mon-ink-muted)]">Port / Queue:</span> <strong>{selectedVehicle.assignedPortId ?? (selectedVehicle.queuePosition ? `Q#${selectedVehicle.queuePosition}` : '—')}</strong></div>
                <div><span className="text-[var(--mon-ink-muted)]">SoC:</span> <strong>{selectedVehicle.currentSocPct.toFixed(1)}% &rarr; {selectedVehicle.targetSocPct.toFixed(0)}%</strong></div>
                <div><span className="text-[var(--mon-ink-muted)]">Power:</span> <strong>{selectedVehicle.chargingPowerKw.toFixed(1)} kW</strong></div>
              </div>
            </section>
          )}

          {/* Active EV Fleet (Searchable & Filterable) + Recent Lifecycle Events */}
          {evSim && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <section className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)] xl:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[var(--mon-ink)]">
                    Active Vehicles ({filteredVehicles.length} of {evSim.vehicles.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="search"
                      aria-label="Filter active vehicles by ID or model"
                      placeholder="Search EV ID or model..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] px-2.5 py-1 text-xs text-[var(--mon-ink)] placeholder:text-[var(--mon-ink-muted)]"
                    />
                    <select
                      aria-label="Filter by lifecycle status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EvLifecycleStatus)}
                      className="rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] px-2 py-1 text-xs text-[var(--mon-ink)]"
                    >
                      {LIFECYCLE_FILTERS.map((st) => (
                        <option key={st} value={st}>
                          {st === 'ALL' ? 'All statuses' : st}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter by EV hub"
                      value={hubFilter}
                      onChange={(e) => setHubFilter(e.target.value as 'ALL' | 'ev-west-hub' | 'ev-south-hub')}
                      className="rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] px-2 py-1 text-xs text-[var(--mon-ink)]"
                    >
                      <option value="ALL">All hubs</option>
                      <option value="ev-west-hub">EV Hub A</option>
                      <option value="ev-south-hub">EV Hub B</option>
                    </select>
                  </div>
                </div>
                <div className="mt-2 max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--mon-surface)] text-[10.5px] uppercase tracking-wide text-[var(--mon-ink-muted)]">
                      <tr className="border-b border-[var(--mon-border)]">
                        <th className="py-1.5 pr-2">ID</th>
                        <th className="py-1.5 pr-2">Model</th>
                        <th className="py-1.5 pr-2">Status</th>
                        <th className="py-1.5 pr-2">Hub / Port</th>
                        <th className="py-1.5 pr-2 text-right">SoC</th>
                        <th className="py-1.5 text-right">Power</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--mon-border-subtle)] tabular-nums">
                      {filteredVehicles.map((v) => (
                        <tr
                          key={v.vehicleId}
                          onClick={() => setSelectedVehicleId(v.vehicleId)}
                          className={`cursor-pointer transition-colors hover:bg-[var(--mon-surface-hover)] ${
                            selectedVehicleId === v.vehicleId ? 'bg-[var(--mon-green-bg)]' : ''
                          }`}
                        >
                          <td className="py-1.5 pr-2 font-semibold text-[var(--mon-ink)]">{v.displayLabel}</td>
                          <td className="py-1.5 pr-2 text-[var(--mon-ink-secondary)]">{v.modelName}</td>
                          <td className="py-1.5 pr-2 text-[var(--mon-ink)]">{v.status}</td>
                          <td className="py-1.5 pr-2 text-[var(--mon-ink-secondary)]">
                            {getHubDisplayName(v.destinationHubId)}
                            {v.assignedPortId ? ` · ${v.assignedPortId}` : ''}
                          </td>
                          <td className="py-1.5 pr-2 text-right text-[var(--mon-ink)]">{v.currentSocPct.toFixed(0)}%</td>
                          <td className="py-1.5 text-right font-semibold text-[var(--mon-ink)]">{v.chargingPowerKw.toFixed(1)} kW</td>
                        </tr>
                      ))}
                      {filteredVehicles.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-[var(--mon-ink-muted)]">
                            No active vehicles match the selected filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)]">
                <h2 className="text-sm font-bold text-[var(--mon-ink)]">Recent EV Lifecycle Events</h2>
                <ul className="mt-2 max-h-72 divide-y divide-[var(--mon-border-subtle)] overflow-y-auto text-xs" role="list">
                  {evSim.recentEvents.slice(0, 16).map((evt) => (
                    <li key={evt.eventId} className="flex items-start justify-between gap-2 py-1.5">
                      <div>
                        <div className="font-medium text-[var(--mon-ink)]">{evt.summary}</div>
                        <div className="text-[10.5px] text-[var(--mon-ink-muted)]">
                          {evt.eventType} &middot; {evt.provenance}
                        </div>
                      </div>
                      {evt.powerDeltaKw !== null && evt.powerDeltaKw !== 0 && (
                        <span className="shrink-0 font-semibold tabular-nums text-[var(--mon-green)]">
                          {evt.powerDeltaKw > 0 ? `+${evt.powerDeltaKw.toFixed(1)}` : evt.powerDeltaKw.toFixed(1)} kW
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {/* 8-Building Authoritative Demand Breakdown */}
          <section className="rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--mon-ink)]">Building Demand Breakdown (8 Buildings)</h2>
              <span className="text-xs text-[var(--mon-ink-muted)] tabular-nums">
                Non-lighting: {formatKw(sim.campusNonLightingKw)} &middot; Lighting: {formatKw(sim.campusTotalLightingKw)} &middot; EV: {sim.evChargingKw.toFixed(1)} kW
              </span>
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--mon-border)] text-[10.5px] uppercase tracking-wide text-[var(--mon-ink-muted)]">
                  <tr>
                    <th className="py-1.5 pr-3">Building</th>
                    <th className="py-1.5 pr-3 text-right">Rated (kW)</th>
                    <th className="py-1.5 pr-3 text-right">Int. Lighting</th>
                    <th className="py-1.5 pr-3 text-right">Ext. Lighting</th>
                    <th className="py-1.5 text-right">Total Demand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mon-border-subtle)] tabular-nums">
                  {sim.buildings.map((b) => (
                    <tr key={b.assetId}>
                      <td className="py-1.5 pr-3 font-semibold text-[var(--mon-ink)]">
                        {getShortBuildingName(b.assetId, b.name)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-[var(--mon-ink-secondary)]">{b.ratedLoadKw.toFixed(0)}</td>
                      <td className="py-1.5 pr-3 text-right text-[var(--mon-ink-secondary)]">{b.interiorLightingKw.toFixed(1)} kW</td>
                      <td className="py-1.5 pr-3 text-right text-[var(--mon-ink-secondary)]">{b.exteriorLightingKw.toFixed(1)} kW</td>
                      <td className="py-1.5 text-right font-bold text-[var(--mon-ink)]">{b.totalDemandKw.toFixed(1)} kW</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Isolated QA Deterministic Fixture Controls (backend-gated, fail-closed) */}
          {evFixturesEnabled && (
          <details className="rounded-md border border-[var(--mon-amber-border)] bg-[var(--mon-surface)] p-4 text-xs text-[var(--mon-ink-secondary)]">
            <summary className="cursor-pointer font-bold text-[var(--mon-amber)]">
              Deterministic Test Fixtures (QA / Lifecycle Verification)
            </summary>
            <p className="mt-2">
              Runs an isolated, separately labeled <strong className="text-[var(--mon-ink)]">SIMULATED TEST FIXTURE · ACCELERATED</strong> inside this visitor tab only.
              Does not affect live defaults or other visitors.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={fixtureMutation.isPending}
                onClick={() => fixtureMutation.mutate({ fixtureId: 'full-lifecycle-single', timeScale: 10 })}
                className="cursor-pointer rounded border border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] px-3 py-1 font-semibold text-[var(--mon-amber)] hover:brightness-110"
              >
                Start Single-Vehicle Lifecycle Fixture
              </button>
              <button
                type="button"
                disabled={fixtureMutation.isPending}
                onClick={() => fixtureMutation.mutate({ fixtureId: 'full-hub-queue', timeScale: 1 })}
                className="cursor-pointer rounded border border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] px-3 py-1 font-semibold text-[var(--mon-amber)] hover:brightness-110"
              >
                Start Full 26/26 Queue Fixture
              </button>
              {evSim?.isTestFixture && (
                <>
                  <button
                    type="button"
                    disabled={stepMutation.isPending}
                    onClick={() => stepMutation.mutate(2)}
                    className="cursor-pointer rounded border border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] px-3 py-1 font-semibold text-[var(--mon-green)] hover:brightness-110"
                  >
                    Step +2s
                  </button>
                  <button
                    type="button"
                    disabled={stepMutation.isPending}
                    onClick={() => stepMutation.mutate(10)}
                    className="cursor-pointer rounded border border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] px-3 py-1 font-semibold text-[var(--mon-green)] hover:brightness-110"
                  >
                    Step +10s
                  </button>
                  <button
                    type="button"
                    disabled={exitFixtureMutation.isPending}
                    onClick={() => exitFixtureMutation.mutate()}
                    className="cursor-pointer rounded border border-[var(--mon-amber-border)] bg-[var(--mon-surface-elevated)] px-3 py-1 font-semibold text-[var(--mon-amber)] hover:bg-[var(--mon-surface-hover)]"
                  >
                    Return to Live Campus
                  </button>
                </>
              )}
            </div>
          </details>
          )}
        </div>
      )}

      {/* Tabs 2–5: Public-Safe Grafana OSS Dashboards + Compact Expandable System Readiness */}
      {activeTab === 'system-health' ? (
        <div className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col" data-testid="monitor-panel-system-health">
          <div className="eiq-status-dark shrink-0">
            <SystemStatusPanel compact />
          </div>
          <GrafanaDashboardPanel
            descriptor={resolveDescriptor('system-health')}
            catalog={dashboardsQuery.data}
            isLoading={dashboardsQuery.isLoading}
            onRetry={() => void dashboardsQuery.refetch()}
            iframeMinHeightClassName="min-h-[calc(100dvh-160px)] md:min-h-[1640px]"
          />
        </div>
      ) : (
        isGrafanaTab && (
          <GrafanaDashboardPanel
            descriptor={resolveDescriptor(activeTab)}
            catalog={dashboardsQuery.data}
            isLoading={dashboardsQuery.isLoading}
            onRetry={() => void dashboardsQuery.refetch()}
            iframeMinHeightClassName={
              activeTab === 'ai-observability'
                ? 'min-h-[calc(100dvh-120px)] md:min-h-[1440px]'
                : undefined
            }
          />
        )
      )}

      {/* Tab 5: Browser-Local 3D WebGL Renderer Diagnostics */}
      {activeTab === 'renderer' && (
        <div className="mx-auto w-full max-w-[1680px] px-3 py-3 sm:px-5">
          <RendererDiagnosticsTab
            metrics={rendererMetrics}
            telemetryStatus={telemetryStatus}
            onOpenCampus={onNavigate ? () => onNavigate('campus') : undefined}
          />
        </div>
      )}
      </div>
    </div>
  );
}
