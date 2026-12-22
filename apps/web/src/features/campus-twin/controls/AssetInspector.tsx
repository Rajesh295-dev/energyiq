import { useState } from 'react';
import type {
  CampusSimulationResponse,
  CampusZoneStateDto,
  LightingEffectiveMode,
} from '../../../types/api';
import { CATEGORY_LABELS } from '../../../types/api';
import {
  formatKw,
  getOccupancyStatus,
  getShortBuildingName,
  parseBatterySocPct,
  parseEvHubStats,
} from '../lib/simMetrics';
import {
  computeBuildingUtilization,
  computeEnergyAssetUtilization,
  type RecordedSessionSample,
} from '../lib/energyActivity';
import { CampusEnergyActivityPanel } from './CampusEnergyActivityPanel';
import { formatTemp } from '../lib/temperature';
import { useTemperatureUnit } from '../lib/useTemperatureUnit';
import type { CampusSelectionId } from '../scene/CampusMasterplan';

interface AssetInspectorProps {
  sim: CampusSimulationResponse | undefined;
  displayMinutes: number;
  recordedSamples: RecordedSessionSample[];
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId) => void;
  onZoneOverride: (zoneId: string, mode: LightingEffectiveMode, dimPct?: number) => void;
  onClearOverrides: () => void;
  onResetSimulation: () => void;
  isUpdating: boolean;
}

function PulseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M3 13h4l2.5-7 4 12 2.5-5H21" stroke="#1b7f37" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HallIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M3 10L12 4l9 6M5 10v9M9 10v9M15 10v9M19 10v9M3 19h18" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SolarIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5 17l2.5-9h9L19 17H5ZM6.5 12.5h11M12 8v9M9 20h6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BatteryIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="7" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.65" />
      <path d="M21 10v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 12h2M12.5 12h2M13.5 11v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CarIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5 15l1.8-5.2A2 2 0 0 1 8.7 8.5h6.6a2 2 0 0 1 1.9 1.3L19 15M4 15h16v3.5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1V17H7v1.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V15Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="7.5" cy="14" r="0.8" fill="currentColor" />
      <circle cx="16.5" cy="14" r="0.8" fill="currentColor" />
    </svg>
  );
}

function BookIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 6.5C10.5 5 8 4.8 4.5 5.2v12.6C8 17.4 10.5 17.7 12 19.2c1.5-1.5 4-1.8 7.5-1.4V5.2C16 4.8 13.5 5 12 6.5ZM12 6.5v12.7" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BulbIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.2 1.4 1.3 2.4h5c.1-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 text-[#4c5a4c]">
      <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatusChip({
  label,
  tone = 'green',
}: {
  label: string;
  tone?: 'green' | 'violet' | 'amber' | 'neutral';
}) {
  const styles = {
    green: 'bg-[#d8efcf] text-[#17592a] border-[#badcb0]',
    violet: 'bg-[#e7dffa] text-[#4d2cb3] border-[#cbb9f2]',
    amber: 'bg-[#faedd1] text-[#96530a] border-[#e8cc93]',
    neutral: 'bg-[#ece9df] text-[#4c554c] border-[#d6d3c7]',
  }[tone];
  return (
    <span className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold tracking-wide uppercase ${styles}`}>
      {label}
    </span>
  );
}

function LightSwitchRow({
  zone,
  label,
  onZoneOverride,
  isUpdating,
  showModeButtons,
}: {
  zone: CampusZoneStateDto;
  label: string;
  onZoneOverride: (zoneId: string, mode: LightingEffectiveMode, dimPct?: number) => void;
  isUpdating: boolean;
  showModeButtons: boolean;
}) {
  const isOn = zone.activeDimPct > 5;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-[14px] font-medium text-[#1e291f]">
          <BulbIcon className="h-[19px] w-[19px] text-[#4f5d50]" />
          <span>{label}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-label={`${label} switch (${zone.activePowerKw.toFixed(1)} kW)`}
          disabled={isUpdating}
          onClick={() => onZoneOverride(zone.zoneId, isOn ? 'OFF' : 'ON')}
          className="eiq-switch"
          style={{ backgroundColor: isOn ? '#1d7a36' : '#c6c9be' }}
        >
          <span
            className="eiq-switch-thumb"
            style={{ transform: isOn ? 'translateX(20px)' : 'translateX(0px)' }}
          />
        </button>
      </div>

      {showModeButtons && (
        <div className="flex items-center justify-between gap-1.5 pl-6">
          <span className="whitespace-nowrap text-[10.5px] font-medium text-[#546054] tabular-nums">
            {zone.activePowerKw.toFixed(1)} kW &middot; {zone.activeDimPct.toFixed(0)}%
          </span>
          <div className="flex shrink-0 gap-0.5" role="group" aria-label={`${label} lighting mode`}>
            {(['AUTO', 'ON', 'OFF', 'DIM'] as LightingEffectiveMode[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={zone.overrideMode === m}
                disabled={isUpdating}
                onClick={() => onZoneOverride(zone.zoneId, m, m === 'DIM' ? 50 : undefined)}
                className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none transition-colors ${
                  zone.overrideMode === m
                    ? 'border-[#145a32] bg-[#145a32] text-white'
                    : 'border-[#d3d0c2] bg-[#fcfbf6] text-[#2c362d] hover:bg-[#eae8dc]'
                }`}
              >
                {m === 'AUTO' ? 'Auto' : m === 'ON' ? 'On' : m === 'OFF' ? 'Off' : 'Dim'}
              </button>
            ))}
          </div>
        </div>
      )}
      {showModeButtons && zone.overrideMode === 'DIM' && (
        <label className="flex items-center gap-2 pl-6 text-[10px] text-[#525d52]">
          <span>Dim</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            aria-label={`${label} dim percentage`}
            defaultValue={zone.activeDimPct}
            key={`${zone.zoneId}-${zone.dimOverridePct ?? 50}`}
            onMouseUp={(e) => onZoneOverride(zone.zoneId, 'DIM', Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => onZoneOverride(zone.zoneId, 'DIM', Number((e.target as HTMLInputElement).value))}
            className="flex-1 cursor-pointer accent-[#145a32]"
          />
        </label>
      )}
    </div>
  );
}

/**
 * Authoritative right-side "Live campus activity" panel matching the owner-approved reference image.
 * Default card displays Central Knowledge Library (or user-selected asset) with clean toggle switches,
 * while keeping AUTO/ON/OFF/DIM, outdoor lighting zones, and all 8 buildings cleanly accessible.
 */
export function AssetInspector({
  sim,
  displayMinutes,
  recordedSamples,
  selectedId,
  onSelect,
  onZoneOverride,
  onClearOverrides,
  onResetSimulation,
  isUpdating,
}: AssetInspectorProps) {
  const [showAdvancedModes, setShowAdvancedModes] = useState(false);
  const [showAllOutdoor, setShowAllOutdoor] = useState(false);
  const [tempUnit] = useTemperatureUnit();

  const zoneById = new Map((sim?.zones ?? []).map((z) => [z.zoneId, z]));
  const outdoorZones = (sim?.zones ?? []).filter((z) => z.assetId === null);

  // Determine which asset powers the bottom detail card (defaults to Library like the reference image!)
  const activeCardId: CampusSelectionId =
    selectedId && selectedId !== 'overview' && selectedId !== 'entrance'
      ? selectedId
      : 'bld-library';

  const activeBuilding =
    sim?.buildings.find((b) => b.assetId === activeCardId) ??
    sim?.buildings.find((b) => b.assetId === 'bld-library') ??
    sim?.buildings[0];
  const selectedEnergy = sim?.energyAssets.find((e) => e.assetId === activeCardId);
  const selectedOutdoor = sim?.zones.find((z) => z.zoneId === activeCardId && z.assetId === null);

  const isEnergyCard = Boolean(selectedEnergy && activeCardId !== activeBuilding?.assetId);
  const isOutdoorCard = Boolean(selectedOutdoor && !isEnergyCard);

  const eng = sim?.buildings.find((b) => b.assetId === 'bld-engineering');
  const lib = sim?.buildings.find((b) => b.assetId === 'bld-library');
  const libInt = zoneById.get('lzn-lib-interior');
  const evStats = parseEvHubStats(sim);
  const batterySoc = parseBatterySocPct(sim);
  const occupancyLabel = getOccupancyStatus(sim);

  const activityRows: Array<{
    id: CampusSelectionId;
    label: string;
    icon: React.ReactNode;
    status: string;
    tone: 'green' | 'violet' | 'amber' | 'neutral';
  }> = [
    {
      id: 'bld-engineering',
      label: 'Engineering Hall',
      icon: <HallIcon className="h-[19px] w-[19px]" />,
      status: eng && eng.totalDemandKw > 250 ? occupancyLabel : 'STANDBY',
      tone: eng && eng.totalDemandKw > 250 ? 'green' : 'neutral',
    },
    {
      id: 'solar-west-canopy',
      label: 'Solar array',
      icon: <SolarIcon className="h-[19px] w-[19px]" />,
      status: (sim?.solarGenerationKw ?? 0) > 10 ? 'GENERATING' : 'IDLE',
      tone: (sim?.solarGenerationKw ?? 0) > 10 ? 'green' : 'neutral',
    },
    {
      id: 'bess-central-01',
      label: 'Battery',
      icon: <BatteryIcon className="h-[19px] w-[19px]" />,
      status: batterySoc !== null ? `STANDBY ${batterySoc}%` : 'STANDBY',
      tone: 'violet',
    },
    {
      id: 'ev-west-hub',
      label: 'EV hub',
      icon: <CarIcon className="h-[19px] w-[19px]" />,
      status: evStats.total > 0 ? `${evStats.active}/${evStats.total} CHARGING` : 'ACTIVE',
      tone: evStats.active > 0 ? 'green' : 'neutral',
    },
    {
      id: 'bld-library',
      label: 'Library',
      icon: <BookIcon className="h-[19px] w-[19px]" />,
      status:
        libInt && libInt.activeDimPct > 5
          ? libInt.effectiveMode === 'DIM'
            ? 'DIMMED'
            : 'LIGHTS ON'
          : lib && lib.interiorLightingKw > 0
            ? 'LIGHTS ON'
            : 'LIGHTS OFF',
      tone: libInt && libInt.activeDimPct > 5 ? 'green' : 'neutral',
    },
  ];

  const cardIntZone = activeBuilding ? zoneById.get(activeBuilding.interiorZoneId) : undefined;
  const cardExtZone = activeBuilding ? zoneById.get(activeBuilding.exteriorZoneId) : undefined;
  const cardLightsOn = (cardIntZone?.activeDimPct ?? 0) > 5 || (cardExtZone?.activeDimPct ?? 0) > 5;

  return (
    <aside
      aria-label="Live campus activity and lighting inspector"
      className="flex h-full flex-col gap-1 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-2 shadow-[var(--eiq-shadow-sm)] lg:overflow-y-auto min-[1440px]:gap-2 min-[1440px]:p-3"
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-0.5">
        <PulseIcon />
        <h2 className="text-[15px] font-bold tracking-tight text-[#1a241b] min-[1440px]:text-[17.5px]">Live campus activity</h2>
      </div>

      {/* Primary 5-row Activity List matching reference image */}
      <ul className="divide-y divide-[#e4e2d6]" role="list">
        {activityRows.map((row) => {
          const isSelected = activeCardId === row.id;
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onSelect(row.id)}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-[2.5px] text-left transition-colors min-[1440px]:px-2.5 min-[1440px]:py-1.5 ${
                  isSelected
                    ? 'bg-[#e3f1dc] font-bold text-[#142516]'
                    : 'text-[#212b22] hover:bg-[#f0efe6]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={isSelected ? 'text-[#19612d]' : 'text-[#4f5b50]'}>{row.icon}</span>
                  <span className="truncate text-[12.5px] min-[1440px]:text-[13.5px]">{row.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <StatusChip label={row.status} tone={row.tone} />
                  <ChevronRight />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* Selected Asset Detail Card */}
      {sim && !isEnergyCard && !isOutdoorCard && activeBuilding && (() => {
        const bUtil = computeBuildingUtilization(activeBuilding);
        return (
          <section
            aria-live="polite"
            className="space-y-1 rounded-2xl border border-[#dbe4d6] bg-[#f1f5ed] p-2 shadow-[var(--eiq-shadow-sm)] min-[1440px]:space-y-2 min-[1440px]:p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#dce9d8] text-[#1a5e2d] min-[1440px]:h-8 min-[1440px]:w-8">
                  {activeBuilding.assetId === 'bld-library' ? (
                    <BookIcon className="h-[14px] w-[14px] min-[1440px]:h-[16px] min-[1440px]:w-[16px]" />
                  ) : (
                    <HallIcon className="h-[14px] w-[14px] min-[1440px]:h-[16px] min-[1440px]:w-[16px]" />
                  )}
                </span>
                <h3 className="truncate text-[13.5px] font-bold tracking-tight text-[#1a241b] min-[1440px]:text-[15.5px]">
                  {getShortBuildingName(activeBuilding.assetId, activeBuilding.name)}
                </h3>
              </div>
              <StatusChip
                label={cardLightsOn ? 'LIGHTS ON' : 'LIGHTS OFF'}
                tone={cardLightsOn ? 'green' : 'neutral'}
              />
            </div>

            <dl className="grid grid-cols-2 gap-y-0.5 border-y border-[#dde3d8] py-1 text-[11.5px] min-[1440px]:py-1.5 min-[1440px]:text-[12px]">
              <dt className="font-medium text-[#4a564a]">Live load</dt>
              <dd className="text-right font-bold tabular-nums text-[#1a241b]">
                {activeBuilding.totalDemandKw.toFixed(1)} kW
              </dd>
              <dt className="font-medium text-[#4a564a]">Occupancy</dt>
              <dd className="text-right font-semibold uppercase tracking-wide text-[#1f2c21]">
                {occupancyLabel}
              </dd>
              <dt className="font-medium text-[#4a564a]">Utilization</dt>
              <dd className="text-right font-semibold tabular-nums text-[#1a592d]">
                {bUtil.pct.toFixed(0)}% of {bUtil.capacityText.replace(' rated', '')}
              </dd>
            </dl>

            <div className="space-y-1">
              {cardIntZone && (
                <LightSwitchRow
                  zone={cardIntZone}
                  label="Interior Lighting"
                  onZoneOverride={onZoneOverride}
                  isUpdating={isUpdating}
                  showModeButtons={showAdvancedModes}
                />
              )}
              {cardExtZone && (
                <LightSwitchRow
                  zone={cardExtZone}
                  label="Exterior Lighting"
                  onZoneOverride={onZoneOverride}
                  isUpdating={isUpdating}
                  showModeButtons={showAdvancedModes}
                />
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#dde3d8] pt-0.5 text-[10px] text-[#556155]">
              <button
                type="button"
                onClick={() => setShowAdvancedModes((v) => !v)}
                className="cursor-pointer font-semibold text-[#1a6130] hover:underline"
              >
                {showAdvancedModes ? 'Hide lighting modes' : 'Show lighting modes'}
              </button>
              <span className="tabular-nums">Rated {formatKw(activeBuilding.ratedLoadKw)}</span>
            </div>
          </section>
        );
      })()}

      {/* Energy Asset Detail Card */}
      {sim && isEnergyCard && selectedEnergy && (() => {
        const eUtil = computeEnergyAssetUtilization(sim, selectedEnergy);
        return (
          <section
            aria-live="polite"
            className="space-y-2 rounded-2xl border border-[#dbe4d6] bg-[#f1f5ed] p-3 shadow-[var(--eiq-shadow-sm)]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-[#1a241b]">{selectedEnergy.name}</h3>
              <StatusChip label={CATEGORY_LABELS[selectedEnergy.category]} tone="violet" />
            </div>
            <dl className="grid grid-cols-2 gap-y-1 border-y border-[#dde3d8] py-1.5 text-[12px]">
              <dt className="text-[#4a564a]">Rated capacity</dt>
              <dd className="text-right font-semibold">{selectedEnergy.ratedCapacityLabel}</dd>
              <dt className="text-[#4a564a]">Live output / load</dt>
              <dd className="text-right font-bold tabular-nums">{selectedEnergy.currentPowerKw.toFixed(1)} kW</dd>
              {eUtil && (
                <>
                  <dt className="text-[#4a564a]">{eUtil.label}</dt>
                  <dd className="text-right font-semibold tabular-nums text-[#1a592d]">
                    {eUtil.currentText.includes('%')
                      ? eUtil.currentText
                      : `${eUtil.currentText} (${eUtil.pct.toFixed(0)}%)`}
                  </dd>
                </>
              )}
            </dl>
            {eUtil && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#dce3d8]">
                <div
                  className="h-full rounded-full motion-safe:transition-all motion-safe:duration-300"
                  style={{
                    width: `${Math.max(2, eUtil.pct)}%`,
                    backgroundColor: eUtil.tone === 'violet' ? '#7c4dff' : '#1b7f37',
                  }}
                />
              </div>
            )}
            <p className="text-[11px] leading-snug text-[#4e5a4e]">
              {eUtil?.note ?? selectedEnergy.detailNote}
            </p>
          </section>
        );
      })()}

      {/* Outdoor Lighting Zone Card */}
      {sim && isOutdoorCard && selectedOutdoor && (
        <section
          aria-live="polite"
          className="space-y-2 rounded-2xl border border-[#dbe4d6] bg-[#f1f5ed] p-3 shadow-[var(--eiq-shadow-sm)]"
        >
          <h3 className="text-[15px] font-bold text-[#1a241b]">{selectedOutdoor.name}</h3>
          <LightSwitchRow
            zone={selectedOutdoor}
            label={selectedOutdoor.name.replace('Campus Avenue ', '')}
            onZoneOverride={onZoneOverride}
            isUpdating={isUpdating}
            showModeButtons={true}
          />
        </section>
      )}

      {/* Campus-Wide Live Power Utilization Meter & Compact 24h Dynamic Energy Trend Chart */}
      {sim && (
        <CampusEnergyActivityPanel
          sim={sim}
          displayMinutes={displayMinutes}
          recordedSamples={recordedSamples}
        />
      )}

      {/* Collapsible Outdoor Lighting & All Buildings Drawer (keeps default panel serene!) */}
      {sim && (
        <div className="mt-auto space-y-1.5 border-t border-[#e4e2d6] pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowAllOutdoor((v) => !v)}
              aria-expanded={showAllOutdoor}
              className="cursor-pointer whitespace-nowrap text-[11px] font-semibold text-[#1a592d] hover:underline"
            >
              {showAllOutdoor ? 'Hide details' : `Outdoor (${outdoorZones.length}) & buildings (${sim.buildings.length})`}
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onClearOverrides}
                disabled={isUpdating}
                className="cursor-pointer whitespace-nowrap rounded-full border border-[#d6d3c5] bg-[#f6f4ec] px-2 py-0.5 text-[10px] font-semibold text-[#2d382e] hover:bg-[#e8e5d8]"
              >
                Auto All
              </button>
              <button
                type="button"
                onClick={onResetSimulation}
                disabled={isUpdating}
                className="cursor-pointer whitespace-nowrap rounded-full border border-[#d6d3c5] bg-[#f6f4ec] px-2 py-0.5 text-[10px] font-semibold text-[#2d382e] hover:bg-[#e8e5d8]"
              >
                Reset
              </button>
            </div>
          </div>

          {showAllOutdoor && (
            <div className="space-y-2.5 pt-1">
              <div className="space-y-2 rounded-xl border border-[#e0ded2] bg-[#f8f6ef] p-2.5">
                {outdoorZones.map((z) => (
                  <LightSwitchRow
                    key={z.zoneId}
                    zone={z}
                    label={z.name.replace('Campus Avenue ', '').replace('Pedestrian ', '')}
                    onZoneOverride={onZoneOverride}
                    isUpdating={isUpdating}
                    showModeButtons={true}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {sim.buildings.map((b) => (
                  <button
                    key={b.assetId}
                    type="button"
                    onClick={() => onSelect(b.assetId as CampusSelectionId)}
                    className={`cursor-pointer rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                      activeCardId === b.assetId
                        ? 'border-[#145a32] bg-[#e2f0dc] font-bold'
                        : 'border-[#dddace] bg-[#fcfbf6] hover:bg-[#f0eee4]'
                    }`}
                  >
                    <div className="truncate">{getShortBuildingName(b.assetId, b.name).replace('Complex', '').trim()}</div>
                    <div className="tabular-nums text-[10px] text-[#566256]">{formatKw(b.totalDemandKw)}</div>
                  </button>
                ))}
              </div>
              <p className="text-[10.5px] text-[#5c665c] tabular-nums">
                {sim.season} &middot; {formatTemp(sim.outdoorTempC, tempUnit)} &middot; Tariff ${sim.activeTariffUsdPerKwh.toFixed(3)}/kWh &middot; ${sim.estimatedHourlyCostUsd.toFixed(2)}/h &middot; Drift {sim.campusDoubleCountErrorKw.toFixed(1)} kW
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
