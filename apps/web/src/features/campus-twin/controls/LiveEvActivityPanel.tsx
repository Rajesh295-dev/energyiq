import type {
  EvChargingPortDto,
  EvHubStateDto,
  EvLifecycleStatus,
  EvPortStatus,
  EvSimulationSnapshotDto,
  EvVehicleStateDto,
} from '../../../types/api';
import { getHubDisplayName } from '../lib/simMetrics';
import type { CampusSelectionId } from '../scene/CampusMasterplan';

interface LiveEvActivityPanelProps {
  evSim: EvSimulationSnapshotDto | null | undefined;
  telemetryUnavailable?: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string | null) => void;
  onFocusHub: (hubId: CampusSelectionId) => void;
  onOpenMonitor?: () => void;
}

const STATUS_BADGE: Record<EvLifecycleStatus, { label: string; cls: string }> = {
  ARRIVING: { label: 'ARRIVING', cls: 'bg-[#e7eef5] text-[#284d70] border-[#bfd0e0]' },
  EN_ROUTE: { label: 'EN ROUTE', cls: 'bg-[#e7eef5] text-[#284d70] border-[#bfd0e0]' },
  WAITING: { label: 'WAITING', cls: 'bg-[#faedd1] text-[#96530a] border-[#e8cc93]' },
  PARKING: { label: 'PARKING', cls: 'bg-[#e7dffa] text-[#4d2cb3] border-[#cbb9f2]' },
  CHARGING: { label: 'CHARGING', cls: 'bg-[#d8efcf] text-[#17592a] border-[#badcb0]' },
  CHARGE_COMPLETE: { label: 'COMPLETE', cls: 'bg-[#dff5eb] text-[#0e6645] border-[#a8e0c7]' },
  DEPARTING: { label: 'DEPARTING', cls: 'bg-[#ece9df] text-[#455046] border-[#d3d0c4]' },
  EXITED: { label: 'EXITED', cls: 'bg-[#f1f0ea] text-[#5c655c] border-[#dad7cd]' },
};

const PORT_SEGMENT_COLOR: Record<EvPortStatus, string> = {
  CHARGING: '#1b7f37',
  RESERVED: '#7c4dff',
  COMPLETE: '#10b981',
  AVAILABLE: '#dcd9cc',
};

const DIVERSE_STATUS_ORDER: ReadonlyArray<EvLifecycleStatus> = [
  'EN_ROUTE',
  'ARRIVING',
  'PARKING',
  'WAITING',
  'CHARGING',
  'CHARGE_COMPLETE',
  'DEPARTING',
  'EXITED',
];

function CarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 15l1.8-5.2A2 2 0 0 1 8.7 8.5h6.6a2 2 0 0 1 1.9 1.3L19 15M4 15h16v3.5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1V17H7v1.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V15Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="7.5" cy="14" r="0.8" fill="currentColor" />
      <circle cx="16.5" cy="14" r="0.8" fill="currentColor" />
    </svg>
  );
}

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 text-[#4c5a4c] motion-safe:transition-transform ${expanded ? 'rotate-90' : ''}`}
    >
      <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Selects up to 6 vehicles representing diverse active lifecycle stages where available,
 * avoiding flooding the compact list with only waiting or only parked vehicles.
 * Never fabricates vehicles: returns fewer than 6 if fewer active vehicles exist.
 */
function pickDiverseVehicles(vehicles: EvVehicleStateDto[], limit = 6): EvVehicleStateDto[] {
  if (vehicles.length <= limit) {
    const orderMap = new Map(DIVERSE_STATUS_ORDER.map((s, idx) => [s, idx]));
    return [...vehicles].sort((a, b) => {
      const sa = orderMap.get(a.status) ?? 99;
      const sb = orderMap.get(b.status) ?? 99;
      return sa !== sb ? sa - sb : a.vehicleId.localeCompare(b.vehicleId);
    });
  }

  const buckets = new Map<EvLifecycleStatus, EvVehicleStateDto[]>();
  for (const status of DIVERSE_STATUS_ORDER) {
    buckets.set(status, []);
  }
  for (const v of vehicles) {
    buckets.get(v.status)?.push(v);
  }
  for (const list of buckets.values()) {
    list.sort((a, b) => {
      if (b.chargingPowerKw !== a.chargingPowerKw) return b.chargingPowerKw - a.chargingPowerKw;
      return a.vehicleId.localeCompare(b.vehicleId);
    });
  }

  const selected: EvVehicleStateDto[] = [];
  const cursors = new Map<EvLifecycleStatus, number>();
  for (const status of DIVERSE_STATUS_ORDER) {
    cursors.set(status, 0);
  }

  while (selected.length < limit) {
    let addedInRound = false;
    for (const status of DIVERSE_STATUS_ORDER) {
      if (selected.length >= limit) break;
      const list = buckets.get(status) ?? [];
      const idx = cursors.get(status) ?? 0;
      if (idx < list.length) {
        selected.push(list[idx]);
        cursors.set(status, idx + 1);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
  }

  return selected;
}

function HubPortSegmentsRow({
  hub,
  telemetryUnavailable,
  fallbackLabel,
  fallbackPorts,
  onFocusHub,
}: {
  hub: EvHubStateDto | undefined;
  telemetryUnavailable: boolean;
  fallbackLabel: string;
  fallbackPorts: number;
  onFocusHub: (hubId: CampusSelectionId) => void;
}) {
  const ports: EvChargingPortDto[] =
    hub?.ports && hub.ports.length > 0
      ? hub.ports
      : Array.from({ length: fallbackPorts }, (_, i) => ({
          portId: `${fallbackLabel}-${i + 1}`,
          hubId: hub?.hubId ?? 'ev-west-hub',
          chargerTier: 'L2_AC',
          maxPowerKw: 19.2,
          efficiency: 0.92,
          bayX: 0,
          bayZ: 0,
          bayHeadingRad: 0,
          status: 'AVAILABLE' as EvPortStatus,
          occupyingVehicleId: null,
          deliveredPowerKw: 0,
        }));

  const hubId = (hub?.hubId ?? (fallbackPorts === 16 ? 'ev-west-hub' : 'ev-south-hub')) as CampusSelectionId;
  const label = hub ? `${hub.displayName} (${hub.totalPorts})` : `${fallbackLabel} (${fallbackPorts})`;
  const occupied = hub?.occupiedPorts ?? 0;
  const total = hub?.totalPorts ?? fallbackPorts;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
        <button
          type="button"
          onClick={() => onFocusHub(hubId)}
          className="cursor-pointer font-semibold text-[#1a592d] hover:underline"
        >
          {label}
        </button>
        <span className="text-[#455145]">
          <strong className="font-bold text-[#1a241b]">
            {!hub || telemetryUnavailable ? '—' : `${occupied}/${total}`}
          </strong>
          {hub && !telemetryUnavailable ? ` · ${hub.livePowerKw.toFixed(0)}/${hub.ratedPowerKw.toFixed(0)} kW` : ''}
        </span>
      </div>
      <div
        className="flex items-center gap-[2px]"
        role="img"
        aria-label={`${label}: ${occupied} of ${total} ports occupied`}
        data-testid={`hub-segments-${hubId}`}
      >
        {ports.map((p) => (
          <span
            key={p.portId}
            title={`${p.portId} · ${p.status}${p.occupyingVehicleId ? ` (${p.occupyingVehicleId})` : ''}`}
            className="h-2 flex-1 rounded-[2px]"
            style={{ backgroundColor: PORT_SEGMENT_COLOR[p.status] }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Unified expandable "Live EV Activity" sidebar section.
 * Expanded by default; combines total active/occupied/waiting counts, Hub A (16) and Hub B (10)
 * segmented port occupancy bars, combined charging kW, up to 6 diverse active lifecycle vehicles,
 * inline selected vehicle details, and a "View all vehicles in Monitor" link.
 */
export function LiveEvActivityPanel({
  evSim,
  telemetryUnavailable = false,
  expanded,
  onToggleExpanded,
  selectedVehicleId,
  onSelectVehicle,
  onFocusHub,
  onOpenMonitor,
}: LiveEvActivityPanelProps) {
  const isUnavailable = telemetryUnavailable || !evSim;
  const hubA = evSim?.hubs.find((h) => h.hubId === 'ev-west-hub');
  const hubB = evSim?.hubs.find((h) => h.hubId === 'ev-south-hub');
  const featured = evSim ? pickDiverseVehicles(evSim.vehicles, 6) : [];
  const selectedVehicle =
    selectedVehicleId && evSim
      ? evSim.vehicles.find((v) => v.vehicleId === selectedVehicleId) ?? null
      : null;

  const occupied = evSim?.occupiedPorts ?? 0;
  const totalPorts = evSim?.totalPorts ?? 26;
  const waiting = evSim?.waitingCount ?? 0;
  const statusChipLabel = isUnavailable
    ? '—'
    : waiting > 0
      ? `${occupied}/${totalPorts} · ${waiting} WAIT`
      : `${occupied}/${totalPorts} OCC.`;
  const statusChipClass = isUnavailable
    ? 'bg-[#ece9df] text-[#4c554c] border-[#d6d3c7]'
    : waiting > 0
      ? 'bg-[#faedd1] text-[#96530a] border-[#e8cc93]'
      : occupied > 0
        ? 'bg-[#d8efcf] text-[#17592a] border-[#badcb0]'
        : 'bg-[#ece9df] text-[#4c554c] border-[#d6d3c7]';

  return (
    <section
      aria-label="Live EV activity"
      data-testid="live-ev-activity-panel"
      className={`overflow-hidden rounded-xl border transition-colors ${
        expanded ? 'border-[#c5dac0] bg-[#eef5ea]' : 'border-[#e4e2d6] bg-[#fcfbf6]'
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="inspector-panel-live-ev-activity"
        onClick={onToggleExpanded}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors ${
          expanded ? 'font-bold text-[#142516]' : 'text-[#212b22] hover:bg-[#f2f1e8]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={expanded ? 'text-[#19612d]' : 'text-[#4f5b50]'}>
            <CarIcon className="h-[17px] w-[17px]" />
          </span>
          <span className="truncate text-[12px] min-[1440px]:text-[13px]">
            <span className="text-[#FF6347]">Live</span> EV Activity
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span
            className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide tabular-nums ${statusChipClass}`}
          >
            {statusChipLabel}
          </span>
          <Chevron expanded={expanded} />
        </span>
      </button>

      {expanded && (
        <div
          id="inspector-panel-live-ev-activity"
          role="region"
          aria-label="Live EV Activity details"
          className="space-y-2 border-t border-[#d8e3d2] px-2.5 pb-2.5 pt-2"
        >
          {/* On campus | Occupied | Waiting summary */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f8f7f1] px-2 py-1 text-center text-[10px] tabular-nums">
            <div>
              <div className="text-[9px] text-[#586458]">On campus</div>
              <div className="font-bold text-[#1a241b]">{isUnavailable ? '—' : evSim.totalActiveVehicles}</div>
            </div>
            <div className="border-x border-[#e4e2d6]">
              <div className="text-[9px] text-[#586458]">Occupied</div>
              <div className="font-bold text-[#1a592d]">
                {isUnavailable ? '—' : `${occupied}/${totalPorts}`}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-[#586458]">Waiting</div>
              <div className={`font-bold ${!isUnavailable && waiting > 0 ? 'text-[#96530a]' : 'text-[#1a241b]'}`}>
                {isUnavailable ? '—' : waiting}
              </div>
            </div>
          </div>

          {/* Hub A (16) and Hub B (10) segmented port occupancy indicators */}
          <div className="space-y-1.5">
            <HubPortSegmentsRow
              hub={hubA}
              telemetryUnavailable={isUnavailable}
              fallbackLabel="EV Hub A"
              fallbackPorts={16}
              onFocusHub={onFocusHub}
            />
            <HubPortSegmentsRow
              hub={hubB}
              telemetryUnavailable={isUnavailable}
              fallbackLabel="EV Hub B"
              fallbackPorts={10}
              onFocusHub={onFocusHub}
            />
          </div>

          {/* Combined authoritative charging demand */}
          <div className="flex items-center justify-between gap-2 border-t border-[#d8e3d2] pt-1.5 text-[10.5px] tabular-nums">
            <span className="font-medium text-[#4a564a]">Combined charging demand</span>
            <span className="font-bold text-[#145a32]">
              {(evSim?.totalChargingKw ?? 0).toFixed(1)} kW
            </span>
          </div>

          {/* Compact diverse live vehicle lifecycle list (up to 6 vehicles) */}
          {featured.length > 0 ? (
            <ul className="divide-y divide-[#dde6d8] rounded-lg border border-[#d6e2d0] bg-[#fcfbf6]" role="list">
              {featured.map((v) => {
                const badge = STATUS_BADGE[v.status];
                const isSelected = selectedVehicleId === v.vehicleId;
                return (
                  <li key={v.vehicleId} data-testid="live-ev-activity-row">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelectVehicle(v.vehicleId);
                        onFocusHub(v.destinationHubId as CampusSelectionId);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-1.5 px-2 py-1 text-left transition-colors ${
                        isSelected ? 'bg-[#e3f1dc] font-semibold text-[#142516]' : 'hover:bg-[#f2f1e8]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-bold leading-tight text-[#1a241b]">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: v.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{v.displayLabel}</span>
                          {v.status === 'CHARGING' && (
                            <span className="text-[9.5px] font-medium tabular-nums text-[#1a592d]">
                              {v.chargingPowerKw.toFixed(0)} kW
                            </span>
                          )}
                        </div>
                        <div className="truncate pl-3.5 text-[9.5px] leading-tight text-[#526052]">
                          {getHubDisplayName(v.destinationHubId)}
                          {v.assignedPortId ? ` · ${v.assignedPortId}` : ''}
                          {v.queuePosition !== null ? ` · Q#${v.queuePosition}` : ''}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded border px-1.5 py-[1px] text-[8.5px] font-bold uppercase tracking-wide ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-lg border border-[#d6e2d0] bg-[#fcfbf6] px-2 py-1.5 text-[9.5px] text-[#5e6a5e]">
              {evSim ? 'No active EV vehicles right now.' : 'Waiting for authoritative EV stream…'}
            </p>
          )}

          {/* Selected vehicle details inside Live EV Activity */}
          {selectedVehicle && (
            <div
              aria-live="polite"
              data-testid="selected-vehicle-detail"
              className="space-y-1 rounded-lg border border-[#bad0b4] bg-[#fcfbf6] p-2 text-[10px] tabular-nums"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1a241b]">
                  {selectedVehicle.displayLabel} &middot; {selectedVehicle.modelName}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectVehicle(null)}
                  className="cursor-pointer font-semibold text-[#1a592d] hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 gap-y-0.5 text-[#455145]">
                <span>SoC</span>
                <span className="text-right font-semibold text-[#1a592d]">
                  {selectedVehicle.currentSocPct.toFixed(1)}% &rarr; {selectedVehicle.targetSocPct.toFixed(0)}%
                </span>
                <span>Battery / Power</span>
                <span className="text-right font-bold text-[#1a241b]">
                  {selectedVehicle.batteryCapacityKwh.toFixed(0)} kWh &middot; {selectedVehicle.chargingPowerKw.toFixed(1)} kW
                </span>
                <span>Delivered</span>
                <span className="text-right font-semibold text-[#1a241b]">
                  +{selectedVehicle.energyDeliveredKwh.toFixed(2)} kWh (SIMULATED)
                </span>
              </div>
            </div>
          )}

          {/* Dedicated Monitor link */}
          <div className="flex items-center justify-between pt-0.5 text-[10.5px]">
            <a
              href="/monitor"
              onClick={(e) => {
                if (onOpenMonitor) {
                  e.preventDefault();
                  onOpenMonitor();
                }
              }}
              className="font-semibold text-[#145a32] hover:underline"
            >
              View all vehicles in Monitor &rarr;
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
