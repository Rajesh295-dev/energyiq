import type { EvHubStateDto, EvPortStatus } from '../../types/api';

const PORT_STYLES: Record<EvPortStatus, string> = {
  AVAILABLE: 'border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] text-[var(--mon-ink-secondary)]',
  RESERVED: 'border-[var(--mon-purple-border)] bg-[var(--mon-purple-bg)] text-[var(--mon-purple)]',
  CHARGING: 'border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] text-[var(--mon-green)]',
  COMPLETE: 'border-[var(--mon-emerald-border)] bg-[var(--mon-emerald-bg)] text-[var(--mon-emerald)]',
};

interface EvHubMatrixCardProps {
  hub: EvHubStateDto;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
}

/**
 * Interactive charging-port matrix + FIFO waiting queue inspector for EV Hub A (16 bays)
 * and EV Hub B (10 bays). Preserved in React alongside 3D vehicle focus navigation.
 */
export function EvHubMatrixCard({
  hub,
  selectedVehicleId,
  onSelectVehicle,
}: EvHubMatrixCardProps) {
  const powerPct = hub.ratedPowerKw > 0 ? Math.min(100, (hub.livePowerKw / hub.ratedPowerKw) * 100) : 0;

  return (
    <section
      aria-label={`${hub.displayName} charging port matrix`}
      data-testid={`monitor-hub-${hub.hubId}`}
      className="space-y-3 rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--mon-ink)]">{hub.displayName}</h2>
          <p className="text-xs text-[var(--mon-ink-muted)] tabular-nums">
            {hub.occupiedPorts}/{hub.totalPorts} occupied &middot; {hub.chargingPorts} charging &middot;{' '}
            {hub.availablePorts} available
            {hub.waitingCount > 0 ? ` · ${hub.waitingCount} waiting` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {hub.hubCurtailed && (
            <span className="rounded border border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--mon-amber)]">
              Curtailed
            </span>
          )}
          <span className="rounded border border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--mon-green)]">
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
          className="h-2 w-full overflow-hidden rounded-full bg-[var(--mon-track)]"
        >
          <div
            className="h-full rounded-full motion-safe:transition-all motion-safe:duration-300"
            style={{
              width: `${Math.max(powerPct > 0 ? 2 : 0, powerPct)}%`,
              backgroundColor: hub.hubCurtailed ? '#f0b429' : '#3fb950',
            }}
          />
        </div>
        <div className="flex justify-between text-[11px] text-[var(--mon-ink-muted)] tabular-nums">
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
              className={`rounded border p-2 text-left transition-colors ${PORT_STYLES[port.status]} ${
                port.occupyingVehicleId ? 'cursor-pointer hover:brightness-110' : 'cursor-default opacity-80'
              } ${isSelected ? 'ring-2 ring-[var(--mon-green)]' : ''}`}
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
        <div className="rounded border border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] px-3 py-2 text-xs text-[var(--mon-amber)]">
          <span className="font-bold">Waiting Queue ({hub.queueVehicleIds.length}): </span>
          {hub.queueVehicleIds.map((vid, idx) => (
            <button
              key={vid}
              type="button"
              onClick={() => onSelectVehicle(vid)}
              className="mr-2 cursor-pointer font-semibold underline decoration-[var(--mon-amber-border)] hover:text-[var(--mon-ink)]"
            >
              #{idx + 1} {vid}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
