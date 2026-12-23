import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../lib/api/client';
import type {
  EvFixtureId,
  EvHubStateDto,
  EvPortStatus,
  EvVehicleStateDto,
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

interface MonitorPageProps {
  telemetryStatus?: TelemetryStreamStatus;
}

const PORT_STYLES: Record<EvPortStatus, string> = {
  AVAILABLE: 'border-[#d6d4c7] bg-[#faf9f4] text-[#4c584c]',
  RESERVED: 'border-[#cbb9f2] bg-[#efeafd] text-[#4d2cb3]',
  CHARGING: 'border-[#a7d6a0] bg-[#e2f3de] text-[#155728]',
  COMPLETE: 'border-[#9adcc1] bg-[#dff5eb] text-[#0e6645]',
};

function EvHubMatrixCard({
  hub,
  selectedVehicleId,
  onSelectVehicle,
}: {
  hub: EvHubStateDto;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
}) {
  const powerPct = hub.ratedPowerKw > 0 ? Math.min(100, (hub.livePowerKw / hub.ratedPowerKw) * 100) : 0;

  return (
    <section
      aria-label={`${hub.displayName} charging port matrix`}
      data-testid={`monitor-hub-${hub.hubId}`}
      className="space-y-3 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#1a241b]">{hub.displayName}</h2>
          <p className="text-xs text-[#546054] tabular-nums">
            {hub.occupiedPorts}/{hub.totalPorts} occupied &middot; {hub.chargingPorts} charging &middot;{' '}
            {hub.availablePorts} available
            {hub.waitingCount > 0 ? ` · ${hub.waitingCount} waiting` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {hub.hubCurtailed && (
            <span className="rounded border border-[#e8cc93] bg-[#faedd1] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#96530a]">
              Curtailed
            </span>
          )}
          <span className="rounded border border-[#badcb0] bg-[#d8efcf] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[#17592a]">
            {hub.livePowerKw.toFixed(1)} / {hub.ratedPowerKw.toFixed(0)} kW
          </span>
        </div>
      </div>

      {/* Hub rated power utilization bar */}
      <div className="space-y-1">
        <div
          role="progressbar"
          aria-label={`${hub.displayName} power limit utilization`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(powerPct)}
          className="h-2 w-full overflow-hidden rounded-full bg-[#e3e2d6]"
        >
          <div
            className="h-full rounded-full motion-safe:transition-all motion-safe:duration-300"
            style={{
              width: `${Math.max(powerPct > 0 ? 2 : 0, powerPct)}%`,
              backgroundColor: hub.hubCurtailed ? '#d98a1c' : '#1b7f37',
            }}
          />
        </div>
        <div className="flex justify-between text-[11px] text-[#5c685c] tabular-nums">
          <span>Flexibility ratio {Math.round(hub.flexibleLoadRatio * 100)}%</span>
          <span>{powerPct.toFixed(0)}% of hub limit</span>
        </div>
      </div>

      {/* All configured ports grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {hub.ports.map((port) => {
          const isSelected = port.occupyingVehicleId !== null && port.occupyingVehicleId === selectedVehicleId;
          return (
            <button
              key={port.portId}
              type="button"
              data-testid={`port-tile-${port.portId}`}
              disabled={!port.occupyingVehicleId}
              onClick={() => port.occupyingVehicleId && onSelectVehicle(port.occupyingVehicleId)}
              className={`rounded-xl border p-2 text-left transition-colors ${PORT_STYLES[port.status]} ${
                port.occupyingVehicleId ? 'cursor-pointer hover:brightness-95' : 'cursor-default opacity-85'
              } ${isSelected ? 'ring-2 ring-[#145a32]' : ''}`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                <span>{port.portId}</span>
                <span className="text-[9.5px] font-semibold opacity-85">
                  {port.chargerTier === 'DC_FAST' ? 'DC 50' : 'L2 19.2'}
                </span>
              </div>
              <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide">{port.status}</div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] tabular-nums">
                <span className="truncate">{port.occupyingVehicleId ?? 'Open'}</span>
                <span className="font-bold">{port.deliveredPowerKw.toFixed(1)} kW</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Waiting FIFO Queue */}
      {hub.queueVehicleIds.length > 0 && (
        <div className="rounded-xl border border-[#e8cc93] bg-[#fef7e4] px-3 py-2 text-xs text-[#6f3f05]">
          <span className="font-bold">Waiting Queue ({hub.queueVehicleIds.length}): </span>
          {hub.queueVehicleIds.map((vid, idx) => (
            <button
              key={vid}
              type="button"
              onClick={() => onSelectVehicle(vid)}
              className="mr-2 cursor-pointer font-semibold underline decoration-[#c69539] hover:text-[#4c2b03]"
            >
              #{idx + 1} {vid}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Dedicated `/monitor` page containing the relocated full-scale Campus Energy Activity chart,
 * horizontal grid utilization meter, complete 26-port EV hub matrices (16 Hub A + 10 Hub B),
 * active fleet table, recent EV events, and 8-building authoritative demand breakdown.
 */
export function MonitorPage({ telemetryStatus = 'LIVE' }: MonitorPageProps) {
  const rendererMetrics = useRendererMetrics();
  const queryClient = useQueryClient();
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [recordedSamples, setRecordedSamples] = useState<RecordedSessionSample[]>([]);

  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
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

  if (simQuery.isLoading && !sim) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <LoadingState label="Loading campus energy & EV telemetry monitor…" />
      </div>
    );
  }

  if (simQuery.error && !sim) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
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

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6" data-testid="monitor-page">
      {/* Page Title & Status */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--eiq-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--eiq-ink)]">
            Campus Energy &amp; EV Monitor
          </h1>
          <p className="mt-1 text-sm text-[var(--eiq-ink-muted)]">
            Authoritative SIMULATED microgrid telemetry, 24-hour energy profile, and all 26 EV charging ports across Hub A and Hub B.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-[#badcb0] bg-[#d8efcf] px-2.5 py-1 font-bold text-[#17592a]">
            Stream: {telemetryStatus}
          </span>
          <span className="rounded-full border border-[var(--eiq-border)] bg-[var(--eiq-surface)] px-2.5 py-1 font-semibold tabular-nums text-[#3f4b40]">
            Seq #{sim.sequence} &middot; {sim.timeLabel} ({sim.timezoneAbbr ?? sim.timezone})
          </span>
        </div>
      </div>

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

      {/* Relocated Full-Scale Campus Utilization Meter & 24-Hour Energy Trend Graph */}
      <CampusEnergyActivityPanel
        sim={sim}
        displayMinutes={sim.timeOfDayMinutes}
        recordedSamples={recordedSamples}
        variant="full"
      />

      {/* Full 26-Port EV Hub Matrices */}
      {evSim && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

      {/* Selected Vehicle Inspection Card */}
      {selectedVehicle && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-[#c5dac0] bg-[#eef5ea] p-4 shadow-[var(--eiq-shadow-sm)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1a241b]">
              {selectedVehicle.displayLabel} &middot; {selectedVehicle.modelName} ({selectedVehicle.category.replace('_', ' ')})
            </h3>
            <button
              type="button"
              onClick={() => setSelectedVehicleId(null)}
              className="cursor-pointer text-xs font-semibold text-[#1a592d] hover:underline"
            >
              Clear selection
            </button>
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

      {/* Active EV Fleet & Recent Lifecycle Events */}
      {evSim && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]">
            <h2 className="text-sm font-bold text-[#1a241b]">
              Active Vehicles ({evSim.vehicles.length})
            </h2>
            <div className="mt-2 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--eiq-surface)] text-[10.5px] uppercase tracking-wide text-[#5c685c]">
                  <tr className="border-b border-[#e4e2d6]">
                    <th className="py-1.5 pr-2">ID</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5 pr-2">Hub / Port</th>
                    <th className="py-1.5 pr-2 text-right">SoC</th>
                    <th className="py-1.5 text-right">Power</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efede4] tabular-nums">
                  {evSim.vehicles.map((v) => (
                    <tr
                      key={v.vehicleId}
                      onClick={() => setSelectedVehicleId(v.vehicleId)}
                      className={`cursor-pointer transition-colors hover:bg-[#f1f5ed] ${
                        selectedVehicleId === v.vehicleId ? 'bg-[#e3f1dc]' : ''
                      }`}
                    >
                      <td className="py-1.5 pr-2 font-semibold text-[#1a241b]">{v.displayLabel}</td>
                      <td className="py-1.5 pr-2">{v.status}</td>
                      <td className="py-1.5 pr-2 text-[#4c584c]">
                        {getHubDisplayName(v.destinationHubId)}
                        {v.assignedPortId ? ` · ${v.assignedPortId}` : ''}
                      </td>
                      <td className="py-1.5 pr-2 text-right">{v.currentSocPct.toFixed(0)}%</td>
                      <td className="py-1.5 text-right font-semibold">{v.chargingPowerKw.toFixed(1)} kW</td>
                    </tr>
                  ))}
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

      {/* Isolated WebGL & 3D Renderer Observability (kept off homepage canvas per ADR-0006) */}
      <section
        aria-label="3D renderer and performance diagnostics"
        data-testid="monitor-renderer-diagnostics"
        className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1a241b]">3D Renderer &amp; Performance Telemetry</h2>
            <p className="text-xs text-[#546054]">
              Measured browser WebGL diagnostics from Campus View (on-demand rendering). Visit Campus first to populate active frame counters.
            </p>
          </div>
          <span className="rounded-full border border-[#badcb0] bg-[#e2f3de] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#17592a]">
            {rendererMetrics.renderMode}
          </span>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-6 tabular-nums">
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Frame Rate</dt>
            <dd className="mt-1 text-base font-bold text-[#1a241b]">{rendererMetrics.fps} fps</dd>
            <dd className="text-[10.5px] text-[#546054]">
              avg {rendererMetrics.frameTimeMs} ms &middot; p95 {rendererMetrics.p95FrameTimeMs} ms
            </dd>
          </div>
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Draw Calls</dt>
            <dd className="mt-1 text-base font-bold text-[#1a241b]">{rendererMetrics.drawCalls}</dd>
            <dd className="text-[10.5px] text-[#546054]">{rendererMetrics.triangles.toLocaleString()} tris</dd>
          </div>
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">GPU Buffers</dt>
            <dd className="mt-1 text-base font-bold text-[#1a241b]">
              {rendererMetrics.geometries} geo / {rendererMetrics.textures} tex
            </dd>
            <dd className="text-[10.5px] text-[#546054]">{rendererMetrics.programs} shader programs</dd>
          </div>
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">3D Asset Load</dt>
            <dd className="mt-1 text-base font-bold text-[#1a241b]">{rendererMetrics.assetLoadDurationMs} ms</dd>
            <dd className="text-[10.5px] text-[#546054]">{rendererMetrics.loadedAssetCount} GLB loads</dd>
          </div>
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">JS Memory</dt>
            <dd className="mt-1 text-base font-bold text-[#1a241b]">
              {rendererMetrics.jsHeapUsedMb !== null ? `${rendererMetrics.jsHeapUsedMb} MB` : 'N/A'}
            </dd>
            <dd className="text-[10.5px] text-[#546054]">
              {rendererMetrics.jsHeapLimitMb !== null ? `of ${rendererMetrics.jsHeapLimitMb} MB heap` : 'Browser-restricted'}
            </dd>
          </div>
          <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-2.5">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Stream &amp; GPU</dt>
            <dd className="mt-1 text-sm font-bold text-[#1a241b]">{telemetryStatus}</dd>
            <dd className="truncate text-[10.5px] text-[#546054]" title={rendererMetrics.gpuRenderer}>
              {rendererMetrics.gpuRenderer}
            </dd>
          </div>
        </dl>
      </section>

      {/* Isolated QA Deterministic Fixture Controls (collapsed by default; clearly labeled SIMULATED) */}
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
  );
}
