import { useEffect, useState } from 'react';
import type {
  CampusSimulationResponse,
  CampusZoneStateDto,
  LightingEffectiveMode,
} from '../../../types/api';
import { CATEGORY_LABELS } from '../../../types/api';
import {
  formatKw,
  getOccupancyStatus,
  parseBatterySocPct,
} from '../lib/simMetrics';
import {
  computeBuildingUtilization,
  computeEnergyAssetUtilization,
  type RecordedSessionSample,
} from '../lib/energyActivity';
import { CampusEnergyActivityPanel } from './CampusEnergyActivityPanel';
import { LiveEvActivityPanel } from './LiveEvActivityPanel';
import { formatTemp } from '../lib/temperature';
import { useTemperatureUnit } from '../lib/useTemperatureUnit';
import type { CampusSelectionId } from '../scene/CampusMasterplan';

interface AssetInspectorProps {
  sim: CampusSimulationResponse | undefined;
  telemetryUnavailable?: boolean;
  displayMinutes: number;
  recordedSamples: RecordedSessionSample[];
  selectedId: CampusSelectionId | null;
  selectedVehicleId: string | null;
  onSelect: (id: CampusSelectionId) => void;
  onSelectVehicle: (vehicleId: string | null) => void;
  onZoneOverride: (zoneId: string, mode: LightingEffectiveMode, dimPct?: number) => void;
  onClearOverrides: () => void;
  onResetSimulation: () => void;
  onOpenMonitor?: () => void;
  isUpdating: boolean;
  glass?: boolean;
}

const BUILDING_OPTIONS: ReadonlyArray<{ id: CampusSelectionId; label: string }> = [
  { id: 'bld-admin', label: 'Administration Hall' },
  { id: 'bld-engineering', label: 'Engineering Hall' },
  { id: 'bld-science', label: 'Science & Mathematics Complex' },
  { id: 'bld-research-lab', label: 'Research Laboratory' },
  { id: 'bld-library', label: 'Library' },
  { id: 'bld-north-residence', label: 'Residence Hall North' },
  { id: 'bld-south-residence', label: 'Residence Hall South' },
  { id: 'bld-sports-center', label: 'Sports Center' },
];

const BUILDING_IDS: ReadonlySet<string> = new Set(BUILDING_OPTIONS.map((b) => b.id));

function HallIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M3 10L12 4l9 6M5 10v9M9 10v9M15 10v9M19 10v9M3 19h18" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SolarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5 17l2.5-9h9L19 17H5ZM6.5 12.5h11M12 8v9M9 20h6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BatteryIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="7" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.65" />
      <path d="M21 10v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 12h2M12.5 12h2M13.5 11v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function BulbIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.2 1.4 1.3 2.4h5c.1-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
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
    <span className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-[1px] text-[9.5px] font-bold tracking-wide uppercase ${styles}`}>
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#1e291f]">
          <BulbIcon className="h-[16px] w-[16px] text-[#4f5d50]" />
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
          <span className="whitespace-nowrap text-[10px] font-medium text-[#546054] tabular-nums">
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
 * Right-side "Live campus activity" inspector matching the Phase 3A layout:
 * 1. Integrated top campus energy overview (`⚡ Live campus activity` + status pill, Demand/Grid import,
 *    utilization meter, Available/Cap, compact 24h Demand/Solar/Grid trend graph).
 * 2. Consolidated expandable `Buildings` section (All Buildings + 8 campus buildings dropdown, synced
 *    bidirectionally with 3D selection & camera focus, zero bulk mutations).
 * 3. Independent expandable `Solar array` and `Battery` sections (collapsed by default).
 * 4. Unified expandable `Live EV Activity` section (expanded by default) with 26-port telemetry,
 *    Hub A (16) & Hub B (10) segmented indicators, combined kW, <= 6 diverse vehicles, and Monitor link.
 * 5. Preserved bottom `Outdoor lighting | Auto All | Reset` footer.
 */
export function AssetInspector({
  sim,
  telemetryUnavailable = false,
  displayMinutes,
  recordedSamples,
  selectedId,
  selectedVehicleId,
  onSelect,
  onSelectVehicle,
  onZoneOverride,
  onClearOverrides,
  onResetSimulation,
  onOpenMonitor,
  isUpdating,
  glass = false,
}: AssetInspectorProps) {
  // Mutually exclusive asset sections (all collapsed by default so Live EV Activity gets primary vertical space)
  const [expandedAssetRow, setExpandedAssetRow] = useState<'buildings' | 'solar' | 'battery' | null>(null);
  const buildingsExpanded = expandedAssetRow === 'buildings';
  const solarExpanded = expandedAssetRow === 'solar';
  const batteryExpanded = expandedAssetRow === 'battery';
  const [evExpanded, setEvExpanded] = useState(true);
  const [showAdvancedModes, setShowAdvancedModes] = useState(false);
  const [showAllOutdoor, setShowAllOutdoor] = useState(false);
  const [tempUnit] = useTemperatureUnit();

  const selectedBuildingId =
    selectedId && BUILDING_IDS.has(selectedId) ? selectedId : null;

  // Synchronize canvas/2D clicks smoothly to the matching expandable section
  useEffect(() => {
    if (selectedId && BUILDING_IDS.has(selectedId)) {
      setExpandedAssetRow('buildings');
    } else if (selectedId === 'solar-west-canopy') {
      setExpandedAssetRow('solar');
    } else if (selectedId === 'bess-central-01') {
      setExpandedAssetRow('battery');
    } else if (selectedId === 'ev-west-hub' || selectedId === 'ev-south-hub') {
      setEvExpanded(true);
    }
  }, [selectedId]);

  useEffect(() => {
    if (selectedVehicleId) {
      setEvExpanded(true);
    }
  }, [selectedVehicleId]);

  const zoneById = new Map((sim?.zones ?? []).map((z) => [z.zoneId, z]));
  const outdoorZones = (sim?.zones ?? []).filter((z) => z.assetId === null);
  const buildings = sim?.buildings ?? [];

  const isContextualAsset =
    Boolean(selectedId) &&
    selectedId !== 'overview' &&
    selectedId !== 'entrance' &&
    !BUILDING_IDS.has(selectedId as string) &&
    selectedId !== 'solar-west-canopy' &&
    selectedId !== 'bess-central-01' &&
    selectedId !== 'ev-west-hub' &&
    selectedId !== 'ev-south-hub';

  const contextEnergy = isContextualAsset
    ? sim?.energyAssets.find((e) => e.assetId === selectedId)
    : undefined;
  const contextOutdoor = isContextualAsset
    ? sim?.zones.find((z) => z.zoneId === selectedId && z.assetId === null)
    : undefined;

  const batterySoc = parseBatterySocPct(sim);
  const occupancyLabel = getOccupancyStatus(sim);

  // Authoritative aggregate metrics across campus buildings (derived strictly from backend state)
  const totalBuildings = buildings.length;
  const combinedDemandKw = buildings.reduce((sum, b) => sum + b.totalDemandKw, 0);
  const combinedRatedKw = buildings.reduce((sum, b) => sum + b.ratedLoadKw, 0);
  const combinedUtilPct = combinedRatedKw > 0 ? Math.min(100, (combinedDemandKw / combinedRatedKw) * 100) : 0;
  const occupiedCount = buildings.filter(
    (b) => b.category === 'RESIDENCE' || (sim?.occupancyFactor ?? 0) >= 0.2,
  ).length;
  const intOnCount = buildings.filter((b) => (zoneById.get(b.interiorZoneId)?.activeDimPct ?? 0) > 5).length;
  const intDimCount = buildings.filter((b) => {
    const z = zoneById.get(b.interiorZoneId);
    return z?.effectiveMode === 'DIM' && z.activeDimPct > 5;
  }).length;
  const extOnCount = buildings.filter((b) => (zoneById.get(b.exteriorZoneId)?.activeDimPct ?? 0) > 5).length;
  const extDimCount = buildings.filter((b) => {
    const z = zoneById.get(b.exteriorZoneId);
    return z?.effectiveMode === 'DIM' && z.activeDimPct > 5;
  }).length;

  const handleBuildingDropdownChange = (value: string) => {
    onSelectVehicle(null);
    setExpandedAssetRow('buildings');
    if (value === 'ALL') {
      onSelect('overview');
    } else {
      onSelect(value as CampusSelectionId);
    }
  };

  const renderInlineBuildingsPanel = () => {
    const selectedBld = selectedBuildingId
      ? buildings.find((b) => b.assetId === selectedBuildingId)
      : undefined;

    return (
      <div className="space-y-2 border-t border-[#d8e3d2] px-2.5 pb-2.5 pt-2">
        <label className="block">
          <span className="sr-only">Select building</span>
          <select
            aria-label="Select building"
            data-testid="building-selector"
            value={selectedBuildingId ?? 'ALL'}
            onChange={(e) => handleBuildingDropdownChange(e.target.value)}
            className="w-full cursor-pointer rounded-lg border border-[#c6d6c1] bg-[#fcfbf6] px-2 py-1 text-[11.5px] font-semibold text-[#1a241b] focus:border-[#145a32] focus:outline-none focus:ring-2 focus:ring-[#145a32]/25"
          >
            <option value="ALL">All Buildings</option>
            {BUILDING_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {!selectedBuildingId ? (
          <div className="space-y-1.5" data-testid="all-buildings-summary">
            <dl className="grid grid-cols-2 gap-y-0.5 text-[11px]">
              <dt className="font-medium text-[#4a564a]">Combined load</dt>
              <dd className="text-right font-bold tabular-nums text-[#1a241b]">
                {combinedDemandKw.toFixed(1)} kW
              </dd>
              <dt className="font-medium text-[#4a564a]">Utilization</dt>
              <dd className="text-right font-semibold tabular-nums text-[#1a592d]">
                {combinedUtilPct.toFixed(0)}% of {formatKw(combinedRatedKw)}
              </dd>
              <dt
                className="font-medium text-[#4a564a]"
                title="Derived from authoritative campus occupancyFactor and building category."
              >
                Occupied buildings
              </dt>
              <dd className="text-right font-semibold tabular-nums text-[#1f2c21]">
                {occupiedCount}/{totalBuildings} ({occupancyLabel})
              </dd>
              <dt className="font-medium text-[#4a564a]">Interior lighting</dt>
              <dd className="text-right font-semibold tabular-nums text-[#1f2c21]">
                {intOnCount}/{totalBuildings} ON{intDimCount > 0 ? ` · ${intDimCount} DIM` : ''}
              </dd>
              <dt className="font-medium text-[#4a564a]">Exterior lighting</dt>
              <dd className="text-right font-semibold tabular-nums text-[#1f2c21]">
                {extOnCount}/{totalBuildings} ON{extDimCount > 0 ? ` · ${extDimCount} DIM` : ''}
              </dd>
            </dl>
            <div
              role="progressbar"
              aria-label="Combined building rated capacity utilization"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(combinedUtilPct)}
              className="h-1.5 w-full overflow-hidden rounded-full bg-[#dce3d8]"
            >
              <div
                className="h-full rounded-full bg-[#1b7f37] motion-safe:transition-all motion-safe:duration-300"
                style={{ width: `${Math.max(combinedDemandKw > 0 ? 2 : 0, combinedUtilPct)}%` }}
              />
            </div>
          </div>
        ) : selectedBld ? (() => {
          const bUtil = computeBuildingUtilization(selectedBld);
          const intZone = zoneById.get(selectedBld.interiorZoneId);
          const extZone = zoneById.get(selectedBld.exteriorZoneId);
          return (
            <div className="space-y-1.5" data-testid="selected-building-inspector">
              <dl className="grid grid-cols-2 gap-y-0.5 text-[11px]">
                <dt className="font-medium text-[#4a564a]">Live load</dt>
                <dd className="text-right font-bold tabular-nums text-[#1a241b]">
                  {selectedBld.totalDemandKw.toFixed(1)} kW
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

              <div className="space-y-1.5 border-t border-[#dde3d8] pt-1.5">
                {intZone && (
                  <LightSwitchRow
                    zone={intZone}
                    label="Interior Lighting"
                    onZoneOverride={onZoneOverride}
                    isUpdating={isUpdating}
                    showModeButtons={showAdvancedModes}
                  />
                )}
                {extZone && (
                  <LightSwitchRow
                    zone={extZone}
                    label="Exterior Lighting"
                    onZoneOverride={onZoneOverride}
                    isUpdating={isUpdating}
                    showModeButtons={showAdvancedModes}
                  />
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#dde3d8] pt-1 text-[10px] text-[#556155]">
                <button
                  type="button"
                  onClick={() => setShowAdvancedModes((v) => !v)}
                  className="cursor-pointer font-semibold text-[#1a6130] hover:underline"
                >
                  {showAdvancedModes ? 'Hide lighting modes' : 'Show lighting modes'}
                </button>
                <span className="tabular-nums">Rated {formatKw(selectedBld.ratedLoadKw)}</span>
              </div>
            </div>
          );
        })() : (
          <p className="text-[10px] text-[#556155]">Building telemetry unavailable in current snapshot.</p>
        )}
      </div>
    );
  };

  const renderInlineEnergyDetails = (assetId: 'solar-west-canopy' | 'bess-central-01') => {
    const asset = sim?.energyAssets.find((e) => e.assetId === assetId);
    if (!sim || !asset) return null;
    const eUtil = computeEnergyAssetUtilization(sim, asset);

    return (
      <div className="space-y-1.5 border-t border-[#d8e3d2] px-2.5 pb-2.5 pt-2">
        <dl className="grid grid-cols-2 gap-y-0.5 text-[11px]">
          <dt className="text-[#4a564a]">Rated capacity</dt>
          <dd className="text-right font-semibold">{asset.ratedCapacityLabel}</dd>
          <dt className="text-[#4a564a]">Live output / load</dt>
          <dd className="text-right font-bold tabular-nums">{asset.currentPowerKw.toFixed(1)} kW</dd>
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
        <p className="text-[10px] leading-snug text-[#4e5a4e]">{eUtil?.note ?? asset.detailNote}</p>
      </div>
    );
  };

  return (
    <aside
      aria-label="Live campus activity and lighting inspector"
      className={`flex h-full min-h-0 flex-col gap-2 overflow-y-auto rounded-2xl border p-2.5 ${
        glass
          ? 'eiq-campus-glass-surface'
          : 'border-[var(--eiq-border)] bg-[var(--eiq-surface)] shadow-[var(--eiq-shadow-sm)]'
      }`}
    >
      {/* 1. Integrated Top Energy Overview (heading + status + meter + capacity + 24h graph) */}
      <CampusEnergyActivityPanel
        sim={sim}
        telemetryUnavailable={telemetryUnavailable}
        displayMinutes={displayMinutes}
        recordedSamples={recordedSamples}
        variant="integrated"
      />

      {/* 2. Consolidated Buildings + Solar Array + Battery */}
      <div className="space-y-1" data-testid="asset-accordion-list">
        {/* Buildings */}
        <section
          className={`overflow-hidden rounded-xl border transition-colors ${
            buildingsExpanded ? 'border-[#c5dac0] bg-[#eef5ea]' : 'border-[#e4e2d6] bg-[#fcfbf6]'
          }`}
        >
          <button
            type="button"
            aria-expanded={buildingsExpanded}
            aria-controls="inspector-panel-buildings"
            onClick={() => setExpandedAssetRow((prev) => (prev === 'buildings' ? null : 'buildings'))}
            className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors ${
              buildingsExpanded ? 'font-bold text-[#142516]' : 'text-[#212b22] hover:bg-[#f2f1e8]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={buildingsExpanded ? 'text-[#19612d]' : 'text-[#4f5b50]'}>
                <HallIcon className="h-[17px] w-[17px]" />
              </span>
              <span className="truncate text-[12px] min-[1440px]:text-[13px]">Buildings</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <StatusChip
                label={
                  !sim || telemetryUnavailable
                    ? '—'
                    : totalBuildings > 0
                      ? `${occupiedCount}/${totalBuildings} OCC.`
                      : occupancyLabel
                }
                tone={
                  !sim || telemetryUnavailable
                    ? 'neutral'
                    : occupiedCount > 0 && (sim?.occupancyFactor ?? 0) >= 0.45
                      ? 'green'
                      : 'neutral'
                }
              />
              <Chevron expanded={buildingsExpanded} />
            </span>
          </button>

          {buildingsExpanded && sim && (
            <div id="inspector-panel-buildings" role="region" aria-label="Buildings details">
              {renderInlineBuildingsPanel()}
            </div>
          )}
        </section>

        {/* Solar array */}
        <section
          className={`overflow-hidden rounded-xl border transition-colors ${
            solarExpanded ? 'border-[#c5dac0] bg-[#eef5ea]' : 'border-[#e4e2d6] bg-[#fcfbf6]'
          }`}
        >
          <button
            type="button"
            aria-expanded={solarExpanded}
            aria-controls="inspector-panel-solar"
            onClick={() => {
              const next = expandedAssetRow !== 'solar';
              setExpandedAssetRow(next ? 'solar' : null);
              if (next) onSelect('solar-west-canopy');
            }}
            className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors ${
              solarExpanded ? 'font-bold text-[#142516]' : 'text-[#212b22] hover:bg-[#f2f1e8]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={solarExpanded ? 'text-[#19612d]' : 'text-[#4f5b50]'}>
                <SolarIcon className="h-[17px] w-[17px]" />
              </span>
              <span className="truncate text-[12px] min-[1440px]:text-[13px]">Solar array</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <StatusChip
                label={
                  !sim || telemetryUnavailable
                    ? '—'
                    : (sim?.solarGenerationKw ?? 0) > 10
                      ? 'GENERATING'
                      : 'IDLE'
                }
                tone={!sim || telemetryUnavailable ? 'neutral' : (sim?.solarGenerationKw ?? 0) > 10 ? 'green' : 'neutral'}
              />
              <Chevron expanded={solarExpanded} />
            </span>
          </button>

          {solarExpanded && sim && (
            <div id="inspector-panel-solar" role="region" aria-label="Solar array details">
              {renderInlineEnergyDetails('solar-west-canopy')}
            </div>
          )}
        </section>

        {/* Battery */}
        <section
          className={`overflow-hidden rounded-xl border transition-colors ${
            batteryExpanded ? 'border-[#c5dac0] bg-[#eef5ea]' : 'border-[#e4e2d6] bg-[#fcfbf6]'
          }`}
        >
          <button
            type="button"
            aria-expanded={batteryExpanded}
            aria-controls="inspector-panel-battery"
            onClick={() => {
              const next = expandedAssetRow !== 'battery';
              setExpandedAssetRow(next ? 'battery' : null);
              if (next) onSelect('bess-central-01');
            }}
            className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors ${
              batteryExpanded ? 'font-bold text-[#142516]' : 'text-[#212b22] hover:bg-[#f2f1e8]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={batteryExpanded ? 'text-[#19612d]' : 'text-[#4f5b50]'}>
                <BatteryIcon className="h-[17px] w-[17px]" />
              </span>
              <span className="truncate text-[12px] min-[1440px]:text-[13px]">Battery</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <StatusChip
                label={
                  !sim || telemetryUnavailable
                    ? '—'
                    : batterySoc !== null
                      ? `STANDBY ${batterySoc}%`
                      : 'STANDBY'
                }
                tone={!sim || telemetryUnavailable ? 'neutral' : 'violet'}
              />
              <Chevron expanded={batteryExpanded} />
            </span>
          </button>

          {batteryExpanded && sim && (
            <div id="inspector-panel-battery" role="region" aria-label="Battery details">
              {renderInlineEnergyDetails('bess-central-01')}
            </div>
          )}
        </section>
      </div>

      {/* 3. Unified Expandable Live EV Activity Section (expanded by default) */}
      <LiveEvActivityPanel
        evSim={sim?.evSimulation}
        telemetryUnavailable={telemetryUnavailable}
        expanded={evExpanded}
        onToggleExpanded={() => setEvExpanded((v) => !v)}
        selectedVehicleId={selectedVehicleId}
        onSelectVehicle={onSelectVehicle}
        onFocusHub={(hubId) => onSelect(hubId)}
        onOpenMonitor={onOpenMonitor}
      />

      {/* Contextual detail panel when another infrastructure/outdoor item is clicked in 3D/2D */}
      {sim && contextEnergy && (
        <section
          aria-live="polite"
          className="space-y-1.5 rounded-xl border border-[#c5dac0] bg-[#eef5ea] p-2 shadow-[var(--eiq-shadow-sm)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[12.5px] font-bold text-[#1a241b]">{contextEnergy.name}</h3>
            <StatusChip label={CATEGORY_LABELS[contextEnergy.category]} tone="violet" />
          </div>
          <dl className="grid grid-cols-2 gap-y-0.5 text-[10.5px]">
            <dt className="text-[#4a564a]">Rated capacity</dt>
            <dd className="text-right font-semibold">{contextEnergy.ratedCapacityLabel}</dd>
            <dt className="text-[#4a564a]">Live output / load</dt>
            <dd className="text-right font-bold tabular-nums">{contextEnergy.currentPowerKw.toFixed(1)} kW</dd>
          </dl>
          <p className="text-[10px] text-[#4e5a4e]">
            {computeEnergyAssetUtilization(sim, contextEnergy)?.note ?? contextEnergy.detailNote}
          </p>
        </section>
      )}

      {sim && contextOutdoor && !contextEnergy && (
        <section
          aria-live="polite"
          className="space-y-1.5 rounded-xl border border-[#c5dac0] bg-[#eef5ea] p-2 shadow-[var(--eiq-shadow-sm)]"
        >
          <h3 className="text-[12.5px] font-bold text-[#1a241b]">{contextOutdoor.name}</h3>
          <LightSwitchRow
            zone={contextOutdoor}
            label={contextOutdoor.name.replace('Campus Avenue ', '')}
            onZoneOverride={onZoneOverride}
            isUpdating={isUpdating}
            showModeButtons={true}
          />
        </section>
      )}

      {/* 4. Preserved Outdoor Lighting | Auto All | Reset Footer */}
      {sim && (
        <div className="mt-auto space-y-1.5 border-t border-[#e4e2d6] pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowAllOutdoor((v) => !v)}
              aria-expanded={showAllOutdoor}
              className="cursor-pointer whitespace-nowrap text-[10.5px] font-semibold text-[#1a592d] hover:underline"
            >
              {showAllOutdoor
                ? 'Hide outdoor lighting'
                : `Outdoor lighting (${outdoorZones.length})`}
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onClearOverrides}
                disabled={isUpdating}
                className="cursor-pointer whitespace-nowrap rounded-full border border-[#d6d3c5] bg-[#f6f4ec] px-2 py-0.5 text-[9.5px] font-semibold text-[#2d382e] hover:bg-[#e8e5d8]"
              >
                Auto All
              </button>
              <button
                type="button"
                onClick={onResetSimulation}
                disabled={isUpdating}
                className="cursor-pointer whitespace-nowrap rounded-full border border-[#d6d3c5] bg-[#f6f4ec] px-2 py-0.5 text-[9.5px] font-semibold text-[#2d382e] hover:bg-[#e8e5d8]"
              >
                Reset
              </button>
            </div>
          </div>

          {showAllOutdoor && (
            <div className="space-y-2 pt-1">
              <div className="space-y-1.5 rounded-xl border border-[#e0ded2] bg-[#f8f6ef] p-2">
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
              <p className="text-[10px] text-[#5c665c] tabular-nums">
                {sim.season} &middot; {formatTemp(sim.outdoorTempC, tempUnit)} &middot; Tariff ${sim.activeTariffUsdPerKwh.toFixed(3)}/kWh &middot; ${sim.estimatedHourlyCostUsd.toFixed(2)}/h &middot; Drift {sim.campusDoubleCountErrorKw.toFixed(1)} kW
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
