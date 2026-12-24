import { useEffect, useMemo, useState } from 'react';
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
import { EvHubMatrixCard } from '../features/monitor/EvHubMatrixCard';
import { GrafanaDashboardPanel } from '../features/monitor/GrafanaDashboardPanel';
import { RendererDiagnosticsTab } from '../features/monitor/RendererDiagnosticsTab';

type MonitorTabId = 'twin' | 'campus-energy' | 'ev-operations' | 'system-health' | 'renderer';

interface MonitorPageProps {
  telemetryStatus?: TelemetryStreamStatus;
  onNavigate?: (route: AppRoute) => void;
  onFocusVehicleInCampus?: (vehicleId: string) => void;
}

const FALLBACK_PUBLIC_DASHBOARDS: Record<
  'campus-energy' | 'ev-operations' | 'system-health',
  PublicDashboardDescriptor
> = {
  'campus-energy': {
    id: 'campus-energy',
    title: 'Campus Energy',
    category: 'Energy & Grid',
    description:
      'Prometheus-backed global campus demand, solar PV generation, net grid import, and energy balance drift.',
    publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=light',
  },
  'ev-operations': {
    id: 'ev-operations',
    title: 'EV Operations',
    category: 'EV Fleet',
    description:
      'Charging demand by hub, waiting queues, active vehicle states, arrivals, departures, and curtailments.',
    publicPath: '/public-dashboards/e1900002000040008000000000000002?kiosk&theme=light',
  },
  'system-health': {
    id: 'system-health',
    title: 'System Health',
    category: 'Platform SLA',
    description:
      'Service availability, telemetry freshness, aggregate throughput/p95 latency, and active session concurrency.',
    publicPath: '/public-dashboards/e1900003000040008000000000000003?kiosk&theme=light',
  },
};

const MONITOR_TABS: Array<{ id: MonitorTabId; label: string }> = [
  { id: 'twin', label: 'Live Twin & EV' },
  { id: 'campus-energy', label: 'Campus Energy' },
  { id: 'ev-operations', label: 'EV Operations' },
  { id: 'system-health', label: 'System Health' },
  { id: 'renderer', label: '3D Renderer' },
];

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

/**
 * Full-width operational `/monitor` workspace uniting interactive React EV/port inspection
 * and browser-local 3D diagnostics with public-safe Grafana OSS Light-Theme dashboards.
 */
export function MonitorPage({
  telemetryStatus = 'LIVE',
  onNavigate,
  onFocusVehicleInCampus,
}: MonitorPageProps) {
  const rendererMetrics = useRendererMetrics();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<MonitorTabId>('twin');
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

  if (simQuery.isLoading && !sim) {
    return (
      <div className="mx-auto w-[95%] max-w-[1680px] px-4 py-10 sm:px-6">
        <LoadingState label="Loading campus energy & EV telemetry monitor…" />
      </div>
    );
  }

  if (simQuery.error && !sim) {
    return (
      <div className="mx-auto w-[95%] max-w-[1680px] px-4 py-10 sm:px-6">
        <ErrorPanel
          title="Unable to load campus monitor"
          message={simQuery.error.message}
          correlationId={simQuery.error instanceof ApiRequestError ? simQuery.error.correlationId : undefined}
          onRetry={() => void simQuery.refetch()}
        />
      </div>
    );
  }

  if (!sim) return null;

  const selectedVehicle: EvVehicleStateDto | null =
    selectedVehicleId && evSim
      ? evSim.vehicles.find((v) => v.vehicleId === selectedVehicleId) ?? null
      : null;

  const resolveDescriptor = (id: 'campus-energy' | 'ev-operations' | 'system-health'): PublicDashboardDescriptor =>
    dashboardsQuery.data?.publicDashboards.find((d) => d.id === id) ?? FALLBACK_PUBLIC_DASHBOARDS[id];

  return (
    <div
      className="mx-auto w-[95%] max-w-[1680px] space-y-5 px-2 py-5 sm:px-4"
      data-testid="monitor-page"
    >
      {/* Page Title & Live Telemetry Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--eiq-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--eiq-ink)]">
            Campus Energy &amp; Observability Monitor
          </h1>
          <p className="mt-1 text-sm text-[var(--eiq-ink-muted)]">
            Interactive visitor-session EV &amp; 26-port inspection paired with global-aggregate Grafana OSS analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-[#badcb0] bg-[#d8efcf] px-2.5 py-1 font-bold text-[#17592a]">
            Stream: {telemetryStatus}
          </span>
          <span className="rounded-full border border-[var(--eiq-border)] bg-[var(--eiq-surface)] px-2.5 py-1 font-semibold tabular-nums text-[#3f4b40]">
            Your Session &middot; Seq #{sim.sequence} &middot; {sim.timeLabel} ({sim.timezoneAbbr ?? sim.timezone})
          </span>
        </div>
      </div>

      {/* Monitor Navigation Tabs (Public-Safe Grafana Dashboards + Interactive React Views) */}
      <nav
        aria-label="Monitor sections"
        role="tablist"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-1.5 shadow-[var(--eiq-shadow-sm)]"
      >
        {MONITOR_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`monitor-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-[#145a32] text-white shadow-sm'
                  : 'text-[#253126] hover:bg-[#efede2]'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Tab 1: Interactive Live Twin & 26-Port EV Inspector (Preserves All Existing Monitor Functionality) */}
      {activeTab === 'twin' && (
        <div className="space-y-5" data-testid="monitor-panel-twin">
          {/* Authoritative 5-KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-3.5 shadow-[var(--eiq-shadow-sm)]">
              <div className="text-[11px] font-medium text-[#556155]">Total Campus Demand</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#1a241b]">{formatKw(sim.campusTotalDemandKw)}</div>
              <div className="text-[10.5px] text-[#5c685c]">SIMULATED</div>
            </div>
            <div className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-3.5 shadow-[var(--eiq-shadow-sm)]">
              <div className="text-[11px] font-medium text-[#556155]">Solar Generation</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#1a7532]">{formatKw(sim.solarGenerationKw)}</div>
              <div className="text-[10.5px] text-[#5c685c]">{sim.weatherCondition}</div>
            </div>
            <div className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-3.5 shadow-[var(--eiq-shadow-sm)]">
              <div className="text-[11px] font-medium text-[#556155]">Net Grid Import</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#b85214]">{formatKw(sim.netGridImportKw)}</div>
              <div className="text-[10.5px] text-[#5c685c]">Cap {formatKw(sim.gridImportCapacityKw)}</div>
            </div>
            <div className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-3.5 shadow-[var(--eiq-shadow-sm)]">
              <div className="text-[11px] font-medium text-[#556155]">EV Charging Load</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#145a32]">
                {evSim ? `${evSim.totalChargingKw.toFixed(1)} kW` : `${sim.evChargingKw.toFixed(1)} kW`}
              </div>
              <div className="text-[10.5px] text-[#5c685c] tabular-nums">
                {evSim ? `${evSim.occupiedPorts}/${evSim.totalPorts} ports · ${evSim.waitingCount} wait` : '26 ports'}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-3.5 shadow-[var(--eiq-shadow-sm)]">
              <div className="text-[11px] font-medium text-[#556155]">Balance Reconciliation</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#1a241b]">
                {sim.campusDoubleCountErrorKw.toFixed(1)} kW
              </div>
              <div className="text-[10.5px] text-[#5c685c]">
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
              className="rounded-2xl border border-[#c5dac0] bg-[#eef5ea] p-4 shadow-[var(--eiq-shadow-sm)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1a241b]">
                  {selectedVehicle.displayLabel} &middot; {selectedVehicle.modelName} (
                  {selectedVehicle.category.replace('_', ' ')})
                </h3>
                <div className="flex items-center gap-3">
                  {onFocusVehicleInCampus && selectedVehicle.status !== 'EXITED' && (
                    <button
                      type="button"
                      onClick={() => onFocusVehicleInCampus(selectedVehicle.vehicleId)}
                      className="cursor-pointer rounded-full border border-[#145a32] bg-[#145a32] px-3 py-1 text-xs font-semibold text-white hover:bg-[#114b29]"
                    >
                      Follow in 3D Campus
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedVehicleId(null)}
                    className="cursor-pointer text-xs font-semibold text-[#1a592d] hover:underline"
                  >
                    Clear selection
                  </button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5 tabular-nums">
                <div><span className="text-[#546054]">Status:</span> <strong>{selectedVehicle.status}</strong></div>
                <div><span className="text-[#546054]">Destination:</span> <strong>{getHubDisplayName(selectedVehicle.destinationHubId)}</strong></div>
                <div><span className="text-[#546054]">Port / Queue:</span> <strong>{selectedVehicle.assignedPortId ?? (selectedVehicle.queuePosition ? `Q#${selectedVehicle.queuePosition}` : '—')}</strong></div>
                <div><span className="text-[#546054]">SoC:</span> <strong>{selectedVehicle.currentSocPct.toFixed(1)}% &rarr; {selectedVehicle.targetSocPct.toFixed(0)}%</strong></div>
                <div><span className="text-[#546054]">Power:</span> <strong>{selectedVehicle.chargingPowerKw.toFixed(1)} kW</strong></div>
              </div>
            </section>
          )}

          {/* Active EV Fleet (Searchable & Filterable) + Recent Lifecycle Events */}
          {evSim && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <section className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)] xl:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#1a241b]">
                    Active Vehicles ({filteredVehicles.length} of {evSim.vehicles.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="search"
                      aria-label="Filter active vehicles by ID or model"
                      placeholder="Search EV ID or model..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="rounded-lg border border-[var(--eiq-border)] bg-[#faf9f4] px-2.5 py-1 text-xs text-[#1a241b] placeholder:text-[#728072]"
                    />
                    <select
                      aria-label="Filter by lifecycle status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EvLifecycleStatus)}
                      className="rounded-lg border border-[var(--eiq-border)] bg-[#faf9f4] px-2 py-1 text-xs text-[#1a241b]"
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
                      className="rounded-lg border border-[var(--eiq-border)] bg-[#faf9f4] px-2 py-1 text-xs text-[#1a241b]"
                    >
                      <option value="ALL">All hubs</option>
                      <option value="ev-west-hub">EV Hub A</option>
                      <option value="ev-south-hub">EV Hub B</option>
                    </select>
                  </div>
                </div>
                <div className="mt-2 max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--eiq-surface)] text-[10.5px] uppercase tracking-wide text-[#5c685c]">
                      <tr className="border-b border-[#e4e2d6]">
                        <th className="py-1.5 pr-2">ID</th>
                        <th className="py-1.5 pr-2">Model</th>
                        <th className="py-1.5 pr-2">Status</th>
                        <th className="py-1.5 pr-2">Hub / Port</th>
                        <th className="py-1.5 pr-2 text-right">SoC</th>
                        <th className="py-1.5 text-right">Power</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#efede4] tabular-nums">
                      {filteredVehicles.map((v) => (
                        <tr
                          key={v.vehicleId}
                          onClick={() => setSelectedVehicleId(v.vehicleId)}
                          className={`cursor-pointer transition-colors hover:bg-[#f1f5ed] ${
                            selectedVehicleId === v.vehicleId ? 'bg-[#e3f1dc]' : ''
                          }`}
                        >
                          <td className="py-1.5 pr-2 font-semibold text-[#1a241b]">{v.displayLabel}</td>
                          <td className="py-1.5 pr-2 text-[#4c584c]">{v.modelName}</td>
                          <td className="py-1.5 pr-2">{v.status}</td>
                          <td className="py-1.5 pr-2 text-[#4c584c]">
                            {getHubDisplayName(v.destinationHubId)}
                            {v.assignedPortId ? ` · ${v.assignedPortId}` : ''}
                          </td>
                          <td className="py-1.5 pr-2 text-right">{v.currentSocPct.toFixed(0)}%</td>
                          <td className="py-1.5 text-right font-semibold">{v.chargingPowerKw.toFixed(1)} kW</td>
                        </tr>
                      ))}
                      {filteredVehicles.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-[#5c685c]">
                            No active vehicles match the selected filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]">
                <h2 className="text-sm font-bold text-[#1a241b]">Recent EV Lifecycle Events</h2>
                <ul className="mt-2 max-h-72 divide-y divide-[#efede4] overflow-y-auto text-xs" role="list">
                  {evSim.recentEvents.slice(0, 16).map((evt) => (
                    <li key={evt.eventId} className="flex items-start justify-between gap-2 py-1.5">
                      <div>
                        <div className="font-medium text-[#1a241b]">{evt.summary}</div>
                        <div className="text-[10.5px] text-[#5c685c]">
                          {evt.eventType} &middot; {evt.provenance}
                        </div>
                      </div>
                      {evt.powerDeltaKw !== null && evt.powerDeltaKw !== 0 && (
                        <span className="shrink-0 font-semibold tabular-nums text-[#1a592d]">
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
          <section className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1a241b]">Building Demand Breakdown (8 Buildings)</h2>
              <span className="text-xs text-[#546054] tabular-nums">
                Non-lighting: {formatKw(sim.campusNonLightingKw)} &middot; Lighting: {formatKw(sim.campusTotalLightingKw)} &middot; EV: {sim.evChargingKw.toFixed(1)} kW
              </span>
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e4e2d6] text-[10.5px] uppercase tracking-wide text-[#5c685c]">
                  <tr>
                    <th className="py-1.5 pr-3">Building</th>
                    <th className="py-1.5 pr-3 text-right">Rated (kW)</th>
                    <th className="py-1.5 pr-3 text-right">Int. Lighting</th>
                    <th className="py-1.5 pr-3 text-right">Ext. Lighting</th>
                    <th className="py-1.5 text-right">Total Demand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efede4] tabular-nums">
                  {sim.buildings.map((b) => (
                    <tr key={b.assetId}>
                      <td className="py-1.5 pr-3 font-semibold text-[#1a241b]">
                        {getShortBuildingName(b.assetId, b.name)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-[#4c584c]">{b.ratedLoadKw.toFixed(0)}</td>
                      <td className="py-1.5 pr-3 text-right">{b.interiorLightingKw.toFixed(1)} kW</td>
                      <td className="py-1.5 pr-3 text-right">{b.exteriorLightingKw.toFixed(1)} kW</td>
                      <td className="py-1.5 text-right font-bold text-[#1a241b]">{b.totalDemandKw.toFixed(1)} kW</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Isolated QA Deterministic Fixture Controls */}
          <details className="rounded-2xl border border-[#e4dec9] bg-[#faf7ec] p-4 text-xs text-[#544d38]">
            <summary className="cursor-pointer font-bold text-[#5c4009]">
              Deterministic Test Fixtures (QA / Lifecycle Verification)
            </summary>
            <p className="mt-2">
              Runs an isolated, separately labeled <strong>SIMULATED TEST FIXTURE · ACCELERATED</strong> inside this visitor tab only.
              Does not affect live defaults or other visitors.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={fixtureMutation.isPending}
                onClick={() => fixtureMutation.mutate({ fixtureId: 'full-lifecycle-single', timeScale: 10 })}
                className="cursor-pointer rounded-full border border-[#c8a24a] bg-white px-3 py-1 font-semibold text-[#6f3f05] hover:bg-[#fef3d6]"
              >
                Start Single-Vehicle Lifecycle Fixture
              </button>
              <button
                type="button"
                disabled={fixtureMutation.isPending}
                onClick={() => fixtureMutation.mutate({ fixtureId: 'full-hub-queue', timeScale: 1 })}
                className="cursor-pointer rounded-full border border-[#c8a24a] bg-white px-3 py-1 font-semibold text-[#6f3f05] hover:bg-[#fef3d6]"
              >
                Start Full 26/26 Queue Fixture
              </button>
              {evSim?.isTestFixture && (
                <>
                  <button
                    type="button"
                    disabled={stepMutation.isPending}
                    onClick={() => stepMutation.mutate(2)}
                    className="cursor-pointer rounded-full border border-[#145a32] bg-[#e2f3de] px-3 py-1 font-semibold text-[#145a32] hover:bg-[#d2ebc9]"
                  >
                    Step +2s
                  </button>
                  <button
                    type="button"
                    disabled={stepMutation.isPending}
                    onClick={() => stepMutation.mutate(10)}
                    className="cursor-pointer rounded-full border border-[#145a32] bg-[#e2f3de] px-3 py-1 font-semibold text-[#145a32] hover:bg-[#d2ebc9]"
                  >
                    Step +10s
                  </button>
                  <button
                    type="button"
                    disabled={exitFixtureMutation.isPending}
                    onClick={() => exitFixtureMutation.mutate()}
                    className="cursor-pointer rounded-full border border-[#a86a17] bg-white px-3 py-1 font-semibold text-[#6f3f05] hover:bg-[#fae8bc]"
                  >
                    Return to Live Campus
                  </button>
                </>
              )}
            </div>
          </details>
        </div>
      )}

      {/* Tabs 2–4: Public-Safe Grafana OSS Light-Theme Dashboards */}
      {(activeTab === 'campus-energy' || activeTab === 'ev-operations' || activeTab === 'system-health') && (
        <GrafanaDashboardPanel
          descriptor={resolveDescriptor(activeTab)}
          catalog={dashboardsQuery.data}
          isLoading={dashboardsQuery.isLoading}
          onRetry={() => void dashboardsQuery.refetch()}
        />
      )}

      {/* Tab 5: Browser-Local 3D WebGL Renderer Diagnostics */}
      {activeTab === 'renderer' && (
        <RendererDiagnosticsTab
          metrics={rendererMetrics}
          telemetryStatus={telemetryStatus}
          onOpenCampus={onNavigate ? () => onNavigate('campus') : undefined}
        />
      )}
    </div>
  );
}
