import { useState } from 'react';
import type {
  CampusSimulationResponse,
  CityPresetDto,
  SyncEnvironmentRequest,
} from '../../../types/api';
import { formatMinutesLabel } from '../environment/atmosphere';
import { formatTemp } from '../lib/temperature';
import { useTemperatureUnit } from '../lib/useTemperatureUnit';
import { buildDefaultSyncPayload, requestApproxLocation } from '../lib/visitorEnv';
import { AiAdvisorButton } from '../../advisor/AiAdvisorButton';

interface TwinControlsBarProps {
  sim: CampusSimulationResponse | undefined;
  cities: CityPresetDto[];
  pendingMinutes: number | null;
  onClockPreview: (minutes: number) => void;
  onClockCommit: (minutes: number) => void;
  onSyncEnvironment: (payload: SyncEnvironmentRequest) => void;
  onReturnToLive: () => void;
  isUpdating: boolean;
  onOpenAdvisor?: () => void;
  advisorOpen?: boolean;
  glass?: boolean;
}

const HOUR_TICKS = ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00', '24:00'];

function ClockBadgeIcon({ isExplore }: { isExplore: boolean }) {
  return (
    <span
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-sm ${
        isExplore ? 'bg-[#b86714]' : 'bg-[#156d2c]'
      }`}
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
        <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="M10 5.8V10l2.8 1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function PinIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M8 14.2S3 9.7 3 6.2a5 5 0 1 1 10 0c0 3.5-5 8-5 8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="8" cy="6.2" r="1.7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function SyncIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

/**
 * Authoritative 24-hour bottom timeline bar matching the owner-approved reference design.
 * Supports natural local clock sync, optional city / approximate geolocation popover,
 * Explore Scenario indicator, Return to Live Campus / Sync with My Environment,
 * and integrated in-flow AI Advisor trigger (zero floating overlap).
 * Zero Play, Pause, Resume, or simulation speed controls.
 */
export function TwinControlsBar({
  sim,
  cities,
  pendingMinutes,
  onClockPreview,
  onClockCommit,
  onSyncEnvironment,
  onReturnToLive,
  isUpdating,
  onOpenAdvisor,
  advisorOpen = false,
  glass = false,
}: TwinControlsBarProps) {
  const [envOpen, setEnvOpen] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<string>('');
  const [tempUnit, setTempUnit] = useTemperatureUnit();

  const displayMinutes = pendingMinutes ?? sim?.timeOfDayMinutes ?? 720;
  const pct = (Math.max(0, Math.min(1440, displayMinutes)) / 1440) * 100;
  const isExplore = sim?.simulationMode === 'EXPLORE';

  const handleUseApproxLocation = async () => {
    setGeoStatus('Requesting approximate location…');
    const res = await requestApproxLocation();
    if (res.status === 'granted') {
      setSelectedCityId('');
      setGeoStatus(`Synced approx. area (${res.latitudeDeg.toFixed(1)}°, ${res.longitudeDeg.toFixed(1)}°). Not stored.`);
      onSyncEnvironment(buildDefaultSyncPayload(null, { lat: res.latitudeDeg, lon: res.longitudeDeg }));
    } else {
      setGeoStatus(res.message);
    }
  };

  const handleCitySelect = (cityId: string) => {
    setSelectedCityId(cityId);
    setGeoStatus(null);
    if (!cityId) {
      onSyncEnvironment(buildDefaultSyncPayload());
    } else {
      onSyncEnvironment(buildDefaultSyncPayload(cityId));
    }
  };

  const weatherBadgeText =
    sim?.weatherSource === 'EXTERNAL_OPEN_METEO'
      ? sim.weatherStale
        ? 'Stale cache'
        : 'Live weather'
      : sim?.weatherSource === 'MANUAL_SCENARIO'
        ? 'Simulated (explore)'
        : 'Simulated fallback';

  const lastUpdatedLabel = sim?.weatherObservedAt
    ? new Date(sim.weatherObservedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <section
      aria-label="24-hour simulated campus timeline"
      className={`pointer-events-auto relative z-20 shrink-0 border-t px-4 py-2 sm:px-6 ${
        glass ? 'eiq-campus-glass-surface' : 'border-[var(--eiq-border)] bg-[var(--eiq-surface)]'
      }`}
    >
      <div className="mx-auto flex flex-wrap items-center gap-3 lg:flex-nowrap lg:gap-4">
        {/* Left: Clock badge + Live / Explore label */}
        <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <ClockBadgeIcon isExplore={isExplore} />
          <div className="leading-tight">
            <div className="text-[14.5px] text-[#1b241c]">
              <span className="font-bold">{isExplore ? 'Explore scenario:' : 'Live campus:'}</span>{' '}
              <span className="font-extrabold tabular-nums">{formatMinutesLabel(displayMinutes)}</span>
              {sim?.timezoneAbbr && (
                <span className="ml-1.5 text-[11px] font-semibold text-[#556155]">{sim.timezoneAbbr}</span>
              )}
            </div>
            {sim && (
              <div className="text-[10px] font-medium text-[#5a665a]">
                {sim.localDateLabel ? `${sim.localDateLabel} · ` : ''}
                {sim.hemisphere === 'SOUTH' ? 'Southern Hem.' : 'Northern Hem.'}
                {sim.dstActive ? ' · DST' : ''}
              </div>
            )}
          </div>
          {sim && typeof sim.outdoorTempC === 'number' && (
            <span className="sr-only">{formatTemp(sim.outdoorTempC, tempUnit)}</span>
          )}
        </div>

        {/* Center: Full-width 24-hour timeline track + 3-hour markers */}
        <div
          className="min-w-[220px] flex-1 select-none pt-0.5"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== 'INPUT') {
              e.preventDefault();
            }
          }}
        >
          <div className="relative flex h-6 select-none items-center">
            <div className="pointer-events-none absolute inset-x-0 h-[5px] rounded-full bg-[#dad8cb]" />
            <div
              className="pointer-events-none absolute left-0 h-[5px] rounded-full"
              style={{
                width: `${pct}%`,
                backgroundColor: isExplore ? '#c77a1e' : '#1b7f37',
              }}
            />
            <input
              type="range"
              min={0}
              max={1439}
              step={15}
              value={displayMinutes}
              disabled={isUpdating}
              aria-label="Time of day slider (24-hour timeline)"
              onChange={(e) => onClockPreview(Number(e.target.value))}
              onPointerUp={(e) => onClockCommit(Number((e.target as HTMLInputElement).value))}
              onMouseUp={(e) => onClockCommit(Number((e.target as HTMLInputElement).value))}
              onTouchEnd={(e) => onClockCommit(Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => onClockCommit(Number((e.target as HTMLInputElement).value))}
              className="eiq-timeline-range relative z-10 w-full select-none"
            />
          </div>

          <div className="pointer-events-none relative mt-0.5 flex select-none items-center justify-between text-[11px] font-medium tabular-nums text-[#3f4a3f]">
            {HOUR_TICKS.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>
        </div>

        {/* Right: Location/Weather Popover + Sync Control + Integrated AI Advisor */}
        <div className="relative flex shrink-0 items-center gap-2 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setEnvOpen((o) => !o)}
            aria-expanded={envOpen}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#d6d3c5] bg-[#f7f5ed] px-2.5 py-1 text-[11.5px] font-semibold text-[#2a342b] transition-colors hover:bg-[#ebe8dc]"
            title={sim?.weatherMessage ?? 'Configure location and inspect weather source'}
          >
            <PinIcon />
            <span className="max-w-[96px] truncate sm:max-w-[120px]">{sim?.locationLabel ?? 'Local TZ'}</span>
          </button>

          {isExplore ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={onReturnToLive}
              aria-label="Sync with My Environment"
              title="Sync with My Environment"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#145a32] bg-[#e2f1dc] px-2.5 py-1 text-[12px] font-semibold text-[#145a32] transition-colors hover:bg-[#d2e9c9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32] focus-visible:ring-offset-1 sm:px-3"
            >
              <SyncIcon />
              <span className="hidden sm:inline xl:hidden">Sync</span>
              <span className="hidden xl:inline">Sync with My Environment</span>
            </button>
          ) : (
            <span className="hidden items-center gap-1.5 text-[12px] font-medium text-[#2c362d] min-[1560px]:inline-flex">
              <span>Explore (24-hour timeline)</span>
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#8e958a] text-[10px] font-bold text-[#4a544a]"
                title="Scrubbing the timeline or changing Season, Weather, or Lights enters an independent Explore Scenario mode."
              >
                i
              </span>
            </span>
          )}

          {onOpenAdvisor && (
            <AiAdvisorButton onClick={onOpenAdvisor} open={advisorOpen} />
          )}

          {/* Compact Location & Weather Source Popover */}
          {envOpen && (
            <div
              role="dialog"
              aria-label="Location and weather synchronization"
              className="absolute bottom-11 right-0 z-40 w-[300px] whitespace-normal rounded-2xl border border-[#d6d3c5] bg-[#fcfbf6] p-3.5 text-[12px] text-[#1f2920] shadow-[0_8px_28px_rgba(20,30,22,0.18)]"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5e2d6]">
                <span className="font-bold text-[#145a32]">Environment &amp; Weather</span>
                <button
                  type="button"
                  onClick={() => setEnvOpen(false)}
                  aria-label="Close location dialog"
                  className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#546054] hover:bg-[#ebe8dc]"
                >
                  Close
                </button>
              </div>

              <div className="mt-2.5 space-y-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[#4c584c]">City preset (hemisphere &amp; DST)</span>
                  <select
                    aria-label="City preset"
                    value={selectedCityId}
                    disabled={isUpdating}
                    onChange={(e) => handleCitySelect(e.target.value)}
                    className="w-full cursor-pointer rounded-lg border border-[#cfccc0] bg-[#f7f5ed] px-2 py-1.5 text-[12px] font-medium"
                  >
                    <option value="">Use browser timezone</option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => void handleUseApproxLocation()}
                  className="w-full cursor-pointer rounded-lg border border-[#145a32]/40 bg-[#eaf4e6] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#145a32] hover:bg-[#dbeed5]"
                >
                  Use approximate location (~11 km)
                </button>

                {geoStatus && (
                  <p className="rounded-lg bg-[#f3f1e8] px-2 py-1.5 text-[11px] text-[#455046]">{geoStatus}</p>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#4c584c]">Temperature unit</span>
                  <div role="group" aria-label="Temperature unit preference" className="flex rounded-full border border-[#cfccc0] bg-[#f7f5ed] p-0.5">
                    {(['F', 'C'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        aria-pressed={tempUnit === u}
                        onClick={() => setTempUnit(u)}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          tempUnit === u ? 'bg-[#145a32] text-white' : 'text-[#39453a] hover:bg-[#e8e5d8]'
                        }`}
                      >
                        °{u}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1 border-t border-[#e5e2d6] pt-2 text-[11px] text-[#4d594e]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Weather source:</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        sim?.weatherStale
                          ? 'bg-[#fbf0da] text-[#9c5609]'
                          : sim?.weatherSource === 'EXTERNAL_OPEN_METEO'
                            ? 'bg-[#e5f2e1] text-[#19612d]'
                            : 'bg-[#eceae1] text-[#4c554c]'
                      }`}
                    >
                      {weatherBadgeText}
                    </span>
                  </div>
                  {sim && typeof sim.outdoorTempC === 'number' && (
                    <div className="flex flex-wrap gap-x-2 text-[11px] font-medium text-[#2c362d] tabular-nums">
                      <span>{formatTemp(sim.outdoorTempC, tempUnit, 1)}</span>
                      {sim.cloudCoverPct !== null && sim.cloudCoverPct !== undefined && (
                        <span>&middot; {sim.cloudCoverPct.toFixed(0)}% cloud</span>
                      )}
                      {sim.precipitationMm !== null && sim.precipitationMm !== undefined && (
                        <span>&middot; {sim.precipitationMm.toFixed(1)} mm</span>
                      )}
                    </div>
                  )}
                  {lastUpdatedLabel && (
                    <p className="text-[10px] text-[#5e685e]">Last updated: {lastUpdatedLabel}</p>
                  )}
                  <p>{sim?.weatherMessage ?? 'Using deterministic seasonal simulation.'}</p>
                  {sim?.weatherSource === 'EXTERNAL_OPEN_METEO' && (
                    <p>
                      <a
                        href="https://open-meteo.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-[#145a32] underline"
                      >
                        Weather data by Open-Meteo.com
                      </a>{' '}
                      (CC BY 4.0)
                    </p>
                  )}
                  <p className="text-[10px] text-[#667066]">
                    Energy loads &amp; solar kW are SIMULATED. Backend stores Celsius; only your °F/°C preference is saved locally.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => {
                    onSyncEnvironment(buildDefaultSyncPayload(selectedCityId || null));
                    setEnvOpen(false);
                  }}
                  className="w-full cursor-pointer rounded-full bg-[#145a32] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0e4626]"
                >
                  Return to Live Campus
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
