import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api/client';
import type { Season, SyncEnvironmentRequest, UpdateCampusSimulationRequest, WeatherCondition } from '../types/api';
import { formatKw, parseBatterySocPct } from '../features/campus-twin/lib/simMetrics';
import { formatTemp } from '../features/campus-twin/lib/temperature';
import { useTemperatureUnit } from '../features/campus-twin/lib/useTemperatureUnit';
import { useCampusTelemetryStream } from '../features/campus-twin/lib/useCampusTelemetryStream';
import { buildDefaultSyncPayload, currentMinutesInTimezone } from '../features/campus-twin/lib/visitorEnv';
import { EvFixtureBanner } from '../features/campus-twin/controls/EvFixtureBanner';
import { WeatherIcon } from '../features/campus-twin/controls/WeatherIcon';
import { AdvisorDrawer } from '../features/advisor/AdvisorDrawer';
import { CampusPage } from '../pages/CampusPage';
import { AssetsPage } from '../pages/AssetsPage';
import { MonitorPage } from '../pages/MonitorPage';
import { useAppRoute, type AppRoute } from './useAppRoute';

const NAV_ITEMS: Array<{ id: AppRoute; label: string; href: string }> = [
  { id: 'campus', label: 'Campus', href: '/' },
  { id: 'assets', label: 'Assets', href: '/assets' },
  { id: 'monitor', label: 'Monitor', href: '/monitor' },
];

const SEASON_OPTIONS: Array<{ id: Season; label: string }> = [
  { id: 'SPRING', label: 'Spring' },
  { id: 'SUMMER', label: 'Summer' },
  { id: 'FALL', label: 'Fall' },
  { id: 'WINTER', label: 'Winter' },
];

const WEATHER_OPTIONS: Array<{ id: WeatherCondition; dayLabel: string; nightLabel: string }> = [
  { id: 'CLEAR', dayLabel: 'Sunny', nightLabel: 'Clear' },
  { id: 'PARTLY_CLOUDY', dayLabel: 'Partly Cloudy', nightLabel: 'Partly Cloudy' },
  { id: 'OVERCAST', dayLabel: 'Cloudy', nightLabel: 'Cloudy' },
  { id: 'FOG', dayLabel: 'Foggy', nightLabel: 'Foggy' },
  { id: 'RAIN', dayLabel: 'Rainy', nightLabel: 'Rainy' },
  { id: 'SNOW', dayLabel: 'Snowing', nightLabel: 'Snowing' },
];

function LeafLogo() {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M5.5 22.5C5.5 11.8 13.8 5 23.5 4.5C23 14.2 16.2 22.5 5.5 22.5Z"
        fill="#2e8b3c"
      />
      <path
        d="M6.5 21.5C10.5 16.8 14.8 12.6 20.8 7.6"
        stroke="#fcfbf6"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SunIcon({ className = 'w-4 h-4', color = 'currentColor' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="3.8" fill={color} />
      <path
        d="M10 1.8v2.2M10 16v2.2M1.8 10H4M16 10h2.2M4.2 4.2l1.6 1.6M14.2 14.2l1.6 1.6M15.8 4.2l-1.6 1.6M5.8 14.2l-1.6 1.6"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M15.6 12.9A6.4 6.4 0 0 1 7.1 4.4a6.4 6.4 0 1 0 8.5 8.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BatteryGlyph({ pct }: { pct: number }) {
  const fillW = Math.max(2, Math.round((Math.max(0, Math.min(100, pct)) / 100) * 14));
  return (
    <svg width="24" height="13" viewBox="0 0 24 13" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="0.8" y="1" width="19.4" height="11" rx="2.5" stroke="#1b7f37" strokeWidth="1.5" />
      <rect x="21" y="4" width="2.2" height="5" rx="0.8" fill="#1b7f37" />
      <rect x="3" y="3.2" width={fillW} height="6.6" rx="1.2" fill="#1b7f37" />
    </svg>
  );
}

export function App() {
  const { route, navigate } = useAppRoute();
  const queryClient = useQueryClient();
  const [tempUnit] = useTemperatureUnit();
  const [focusedVehicleId, setFocusedVehicleId] = useState<string | null>(null);
  const [advisorOpen, setAdvisorOpen] = useState(false);

  // Single shared plain RFC 6455 WebSocket telemetry stream across Campus and Monitor routes
  const { status: telemetryStatus } = useCampusTelemetryStream(true);

  const campusQuery = useQuery({
    queryKey: ['campus'],
    queryFn: ({ signal }) => apiClient.getCampus(signal),
  });

  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
  });

  const syncMutation = useMutation({
    mutationFn: (payload: SyncEnvironmentRequest) => apiClient.syncCampusEnvironment(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateCampusSimulationRequest) => apiClient.updateCampusSimulation(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
    },
  });

  const exitFixtureMutation = useMutation({
    mutationFn: () => apiClient.resetCampusSimulation(buildDefaultSyncPayload()),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
    },
  });

  // Automatically initialize visitor's session with browser IANA timezone (zero permission prompt)
  const initialSyncedRef = useRef(false);
  useEffect(() => {
    if (initialSyncedRef.current) return;
    initialSyncedRef.current = true;
    syncMutation.mutate(buildDefaultSyncPayload());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sim = simQuery.data;
  const hasValidSim = Boolean(
    sim && sim.provenance === 'SIMULATED' && typeof sim.campusTotalDemandKw === 'number',
  );
  const isExplore = hasValidSim && sim?.simulationMode === 'EXPLORE';
  const headerStatus: 'LIVE' | 'EXPLORE' | 'CONNECTING' | 'STALE' | 'DISCONNECTED' =
    telemetryStatus === 'DISCONNECTED' || (!hasValidSim && simQuery.isError)
      ? 'DISCONNECTED'
      : telemetryStatus === 'STALE'
        ? 'STALE'
        : !hasValidSim
          ? 'CONNECTING'
          : isExplore
            ? 'EXPLORE'
            : 'LIVE';

  // Naturally advance campus clock & periodically refresh weather cache while in LIVE mode
  useEffect(() => {
    if (!sim || sim.simulationMode !== 'LIVE') return;
    const tz = sim.timezone;
    const timer = window.setInterval(() => {
      const localMins = currentMinutesInTimezone(tz);
      const lastWeatherMs = sim.weatherObservedAt ? Date.parse(sim.weatherObservedAt) : 0;
      const weatherNeedsRefresh = Date.now() - lastWeatherMs > 15 * 60_000;
      if ((localMins !== sim.timeOfDayMinutes || weatherNeedsRefresh) && !syncMutation.isPending && !updateMutation.isPending) {
        syncMutation.mutate({
          timezone: tz,
          latitudeDeg: sim.latitudeDeg,
          longitudeDeg: sim.longitudeDeg ?? null,
          locationLabel: sim.locationLabel ?? null,
          useLiveWeather: true,
        });
      }
    }, 30_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim?.simulationMode, sim?.timezone, sim?.timeOfDayMinutes, sim?.weatherObservedAt, sim?.latitudeDeg, sim?.longitudeDeg, sim?.locationLabel]);

  const season = sim?.season ?? 'SPRING';
  const weather = sim?.weatherCondition ?? 'CLEAR';
  const isWinter = season === 'WINTER';
  const displayMinutes = sim?.timeOfDayMinutes ?? 720;
  const isDayPreset = displayMinutes >= 540 && displayMinutes <= 960;
  const isNightPreset = displayMinutes >= 1200 || displayMinutes < 300;
  const batterySoc = parseBatterySocPct(sim);

  const handleSeasonChange = (nextSeason: Season) => {
    const patch: UpdateCampusSimulationRequest = { season: nextSeason };
    if (nextSeason !== 'WINTER' && weather === 'SNOW') {
      patch.weatherCondition = 'OVERCAST';
    }
    updateMutation.mutate(patch);
  };

  return (
    <div
      className={`flex flex-col bg-[var(--eiq-bg)] text-[var(--eiq-ink)] ${
        route === 'campus' || route === 'monitor'
          ? 'min-h-screen lg:h-screen lg:overflow-hidden'
          : 'min-h-screen'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:border focus:border-[var(--eiq-accent)] focus:bg-[var(--eiq-surface)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      <header className="z-30 shrink-0 border-b border-[var(--eiq-border)] bg-[var(--eiq-surface)] px-3 py-1.5 shadow-[var(--eiq-shadow-sm)] xl:px-4 xl:py-2">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-[1560px]:flex-nowrap">
          {/* Left: Brand Lockup + University Title + Primary Nav */}
          <div className="flex shrink-0 items-center gap-2 xl:gap-3">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('campus');
              }}
              className="flex shrink-0 items-center gap-1.5 text-[19px] font-bold tracking-tight text-[#1c261d] no-underline xl:gap-2 xl:text-[22px]"
            >
              <LeafLogo />
              <span>EnergyIQ</span>
            </a>

            <span className="hidden h-6 w-px bg-[var(--eiq-border)] sm:block" aria-hidden="true" />

            <div className="hidden shrink-0 whitespace-nowrap leading-tight sm:block">
              <div className="text-[12px] font-bold text-[#1c261d] xl:text-[13px]">Gautam University</div>
              <div className="text-[10px] font-medium text-[#546054] xl:text-[11px]">Campus Microgrid Digital Twin</div>
            </div>

            <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-0.5 pl-0.5 xl:gap-1 xl:pl-1">
              {NAV_ITEMS.map((item) => {
                const active = route === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(item.id);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold no-underline transition-colors xl:px-3 xl:py-1.5 xl:text-[13px] ${
                      active
                        ? 'bg-[#145a32] text-white shadow-sm'
                        : 'text-[#253126] hover:bg-[#ebeae0]'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Center: Simulated Status + Authoritative KPIs */}
          <div className="flex shrink-0 items-center gap-x-2.5 xl:gap-x-4">
            <span
              className={`inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-bold tracking-wide xl:gap-1.5 xl:text-[11px] ${
                headerStatus === 'DISCONNECTED' || headerStatus === 'STALE'
                  ? 'text-[#962a1a]'
                  : headerStatus === 'EXPLORE' || headerStatus === 'CONNECTING'
                    ? 'text-[#9c5609]'
                    : 'text-[#1a6b2f]'
              }`}
              title={
                headerStatus === 'DISCONNECTED'
                  ? 'Authoritative simulation backend unavailable'
                  : headerStatus === 'STALE'
                    ? 'Simulation telemetry is stale — awaiting fresh authoritative frame'
                    : headerStatus === 'CONNECTING'
                      ? 'Connecting to authoritative simulation backend'
                      : isExplore
                        ? 'Independent explore scenario (simulated values — not live physical telemetry)'
                        : `Synchronized to local clock (${sim?.timezone ?? 'browser'}) — energy loads remain SIMULATED`
              }
            >
              <span
                className={`inline-block h-2 w-2 rounded-full xl:h-2.5 xl:w-2.5 ${
                  headerStatus === 'DISCONNECTED' || headerStatus === 'STALE'
                    ? 'bg-[#c0392b]'
                    : headerStatus === 'EXPLORE' || headerStatus === 'CONNECTING'
                      ? 'bg-[#d98a1c]'
                      : 'bg-[#24943e]'
                }`}
                aria-hidden="true"
              />
              <span>{`SIMULATED · ${headerStatus}`}</span>
            </span>

            {(telemetryStatus === 'RECONNECTING' || telemetryStatus === 'POLLING_FALLBACK') &&
              headerStatus !== 'DISCONNECTED' &&
              headerStatus !== 'STALE' && (
                <span
                  role="status"
                  className="whitespace-nowrap rounded border border-[#e8cc93] bg-[#faedd1] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#96530a]"
                >
                  {telemetryStatus === 'POLLING_FALLBACK' ? 'POLLING' : telemetryStatus}
                </span>
              )}

            {sim && typeof sim.campusTotalDemandKw === 'number' && (
              <div className="hidden shrink-0 items-center gap-2.5 border-l border-[var(--eiq-border)] pl-2.5 md:flex xl:gap-3.5 xl:pl-3.5 tabular-nums">
                <div className="whitespace-nowrap leading-tight">
                  <div className="text-[9.5px] font-medium text-[#5a665a] xl:text-[10px]">Demand</div>
                  <div className="text-[12px] font-bold text-[#1c261d] xl:text-[13px]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.campusTotalDemandKw)}
                  </div>
                </div>
                <div className="whitespace-nowrap leading-tight">
                  <div className="text-[9.5px] font-medium text-[#5a665a] xl:text-[10px]">Solar</div>
                  <div className="text-[12px] font-bold text-[#1a7532] xl:text-[13px]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.solarGenerationKw)}
                  </div>
                </div>
                <div className="whitespace-nowrap leading-tight">
                  <div className="text-[9.5px] font-medium text-[#5a665a] xl:text-[10px]">Grid import</div>
                  <div className="text-[12px] font-bold text-[#b85214] xl:text-[13px]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.netGridImportKw)}
                  </div>
                </div>
                <div className="whitespace-nowrap leading-tight" title="Seeded initial BESS state of charge (stationary in Phase 3A)">
                  <div className="text-[9.5px] font-medium text-[#5a665a] xl:text-[10px]">Battery</div>
                  <div className="flex items-center gap-1 text-[12px] font-bold text-[#1c261d] xl:gap-1.5 xl:text-[13px]">
                    <span>
                      {headerStatus === 'DISCONNECTED'
                        ? '—'
                        : batterySoc !== null
                          ? `${batterySoc}%`
                          : 'N/A'}
                    </span>
                    {headerStatus !== 'DISCONNECTED' && batterySoc !== null && <BatteryGlyph pct={batterySoc} />}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Season Select, Weather Select, Day/Night Pill Toggle */}
          <div className="flex shrink-0 items-center gap-1.5 border-l border-[var(--eiq-border)] pl-2 xl:gap-2 xl:pl-3">
            <label className="relative flex items-center rounded-full border border-[#e3d39d] bg-[#fbf5dd] pl-2.5 pr-1.5 text-[11.5px] font-semibold text-[#2d2b1d] shadow-[var(--eiq-shadow-sm)] xl:text-[12px]">
              <span className="sr-only">Season</span>
              <SunIcon className="h-3.5 w-3.5 shrink-0" color="#d99414" />
              <select
                aria-label="Season"
                value={season}
                disabled={updateMutation.isPending}
                onChange={(e) => handleSeasonChange(e.target.value as Season)}
                className="cursor-pointer bg-transparent py-1 pl-1.5 pr-1 text-[11.5px] font-semibold text-[#252417] focus:outline-none xl:py-1.5 xl:text-[12px]"
              >
                {SEASON_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label
              className="relative flex items-center rounded-full border border-[#dfd9c8] bg-[#f8f5ec] pl-2.5 pr-1.5 text-[11.5px] font-semibold text-[#2a2f2a] shadow-[var(--eiq-shadow-sm)] xl:text-[12px]"
              title={
                sim && typeof sim.outdoorTempC === 'number'
                  ? `${formatTemp(sim.outdoorTempC, tempUnit, 1)} · ${sim.weatherMessage ?? 'SIMULATED'}`
                  : undefined
              }
            >
              <span className="sr-only">Weather</span>
              <WeatherIcon weather={weather} isNight={isNightPreset} />
              <select
                aria-label="Weather"
                value={weather}
                disabled={updateMutation.isPending}
                onChange={(e) => updateMutation.mutate({ weatherCondition: e.target.value as WeatherCondition })}
                className="cursor-pointer bg-transparent py-1 pl-1.5 pr-1 text-[11.5px] font-semibold text-[#252b25] focus:outline-none xl:py-1.5 xl:text-[12px]"
              >
                {WEATHER_OPTIONS.map((w) => (
                  <option key={w.id} value={w.id} disabled={w.id === 'SNOW' && !isWinter}>
                    {w.id === 'SNOW' && !isWinter
                      ? 'Snowing (Winter only)'
                      : isNightPreset
                        ? w.nightLabel
                        : w.dayLabel}
                  </option>
                ))}
              </select>
            </label>

            {sim && typeof sim.outdoorTempC === 'number' && (
              <span className="hidden text-[11.5px] font-semibold tabular-nums text-[#3f4b40] lg:inline">
                {formatTemp(sim.outdoorTempC, tempUnit)}
              </span>
            )}

            <div
              role="group"
              aria-label="Time of day presets"
              className="flex shrink-0 items-center rounded-full border border-[#c9cabf] bg-[#f7f5ed] p-0.5 shadow-[var(--eiq-shadow-sm)]"
            >
              <button
                type="button"
                aria-pressed={isDayPreset}
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ timeOfDayMinutes: 720 })}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors xl:gap-1.5 xl:px-3 xl:text-[12px] ${
                  isDayPreset ? 'bg-[#1a5229] text-white' : 'text-[#2c362d] hover:bg-[#ebeae0]'
                }`}
              >
                <SunIcon className="h-3.5 w-3.5" color={isDayPreset ? '#ffd66b' : '#586258'} />
                <span>Day</span>
              </button>
              <button
                type="button"
                aria-pressed={isNightPreset}
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ timeOfDayMinutes: 1320 })}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors xl:gap-1.5 xl:px-3 xl:text-[12px] ${
                  isNightPreset ? 'bg-[#1a5229] text-white' : 'text-[#2c362d] hover:bg-[#ebeae0]'
                }`}
              >
                <MoonIcon className="h-3.5 w-3.5" />
                <span>Night</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <EvFixtureBanner
        evSim={sim?.evSimulation}
        onExitFixture={() => exitFixtureMutation.mutate()}
      />

      <main id="main-content" className="flex min-h-0 flex-1 flex-col">
        {route === 'campus' && (
          <CampusPage
            telemetryStatus={telemetryStatus}
            onNavigate={navigate}
            focusedVehicleId={focusedVehicleId}
            onConsumeFocusedVehicle={() => setFocusedVehicleId(null)}
          />
        )}
        {route === 'assets' && <AssetsPage campus={campusQuery.data} />}
        {route === 'monitor' && (
          <MonitorPage
            telemetryStatus={telemetryStatus}
            onNavigate={navigate}
            onFocusVehicleInCampus={(vehicleId) => {
              setFocusedVehicleId(vehicleId);
              navigate('campus');
            }}
          />
        )}
      </main>

      {route !== 'campus' && route !== 'monitor' && (
        <footer className="border-t border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--eiq-ink-muted)] sm:px-6">
            <span>
              Gautam University is a fictional university. All campus energy records are SIMULATED reference data, not real-world telemetry.
            </span>
            <span className="font-medium">EnergyIQ &middot; Gautam University Digital Twin</span>
          </div>
        </footer>
      )}

      {!advisorOpen && (
        <button
          type="button"
          onClick={() => setAdvisorOpen(true)}
          aria-label="Open EnergyIQ Advisor"
          data-testid="advisor-toggle-button"
          className="fixed bottom-4 right-4 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#174623] bg-[#1a5229] px-4 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-[#144120]"
        >
          <span className="inline-block h-2 w-2 rounded-full bg-[#7ee787]" aria-hidden="true" />
          <span>Advisor</span>
        </button>
      )}

      <AdvisorDrawer
        open={advisorOpen}
        onClose={() => setAdvisorOpen(false)}
        sim={sim}
        applyingProposal={updateMutation.isPending}
        onApplyProposal={(payload) => updateMutation.mutate(payload)}
      />
    </div>
  );
}
