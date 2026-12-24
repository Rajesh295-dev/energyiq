import type { EvHubStateDto, EvPortStatus } from '../../types/api';

const PORT_STYLES: Record<EvPortStatus, string> = {
  AVAILABLE: 'border-[#d6d4c7] bg-[#faf9f4] text-[#4c584c]',
  RESERVED: 'border-[#cbb9f2] bg-[#efeafd] text-[#4d2cb3]',
  CHARGING: 'border-[#a7d6a0] bg-[#e2f3de] text-[#155728]',
  COMPLETE: 'border-[#9adcc1] bg-[#dff5eb] text-[#0e6645]',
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
