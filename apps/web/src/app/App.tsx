import { lazy, Suspense, useEffect, useRef, useState } from 'react';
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
import { AppFooter } from '../components/AppFooter';
import { LoadingState } from '../components/FeedbackStates';
import { CampusPage } from '../pages/CampusPage';
import { AssetsPage } from '../pages/AssetsPage';
import { MonitorPage } from '../pages/MonitorPage';
import {
  fromEngineeringSubRoute,
  isEngineeringRoute,
  toEngineeringSubRoute,
  useAppRoute,
  type AppRoute,
} from './useAppRoute';

const LazyEngineeringShell = lazy(() => import('../features/engineering/EngineeringShell'));

const ASSETS_DISCLAIMER =
  'Gautam University is a fictional university. All campus energy records are SIMULATED reference data, not real-world telemetry.';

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

function SelectChevron() {
  return (
    <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" className="pointer-events-none h-3 w-3 shrink-0 opacity-70">
      <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function App() {
  const { route, navigate } = useAppRoute();
  const onEngineering = isEngineeringRoute(route);
  const queryClient = useQueryClient();
  const [tempUnit] = useTemperatureUnit();
  const [focusedVehicleId, setFocusedVehicleId] = useState<string | null>(null);
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const [campusChromeTone, setCampusChromeTone] = useState<'light' | 'dark'>('light');

  // Single shared plain RFC 6455 WebSocket telemetry stream across operational routes only;
  // paused cleanly while reading /engineering* without clearing sessionStorage credentials.
  const { status: telemetryStatus } = useCampusTelemetryStream(!onEngineering);

  const campusQuery = useQuery({
    queryKey: ['campus'],
    queryFn: ({ signal }) => apiClient.getCampus(signal),
    enabled: !onEngineering,
  });

  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
    enabled: !onEngineering,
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

  // Automatically initialize visitor's session with browser IANA timezone on operational routes only
  const initialSyncedRef = useRef(false);
  useEffect(() => {
    if (onEngineering || initialSyncedRef.current) return;
    initialSyncedRef.current = true;
    syncMutation.mutate(buildDefaultSyncPayload());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onEngineering]);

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

  // Naturally advance campus clock & periodically refresh weather cache while in LIVE mode on operational routes
  useEffect(() => {
    if (onEngineering || !sim || sim.simulationMode !== 'LIVE') return;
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
  }, [onEngineering, sim?.simulationMode, sim?.timezone, sim?.timeOfDayMinutes, sim?.weatherObservedAt, sim?.latitudeDeg, sim?.longitudeDeg, sim?.locationLabel]);

  const season = sim?.season ?? 'SPRING';
  const weather = sim?.weatherCondition ?? 'CLEAR';
  const isWinter = season === 'WINTER';
  const displayMinutes = sim?.timeOfDayMinutes ?? 720;
  const isDayPreset = displayMinutes >= 540 && displayMinutes <= 960;
  const isNightPreset = displayMinutes >= 1200 || displayMinutes < 300;
  const batterySoc = parseBatterySocPct(sim);
  const selectedSeasonLabel = SEASON_OPTIONS.find((s) => s.id === season)?.label ?? 'Spring';
  const selectedWeatherObj = WEATHER_OPTIONS.find((w) => w.id === weather) ?? WEATHER_OPTIONS[0];
  const selectedWeatherLabel = isNightPreset ? selectedWeatherObj.nightLabel : selectedWeatherObj.dayLabel;

  const handleSeasonChange = (nextSeason: Season) => {
    const patch: UpdateCampusSimulationRequest = { season: nextSeason };
    if (nextSeason !== 'WINTER' && weather === 'SNOW') {
      patch.weatherCondition = 'OVERCAST';
    }
    updateMutation.mutate(patch);
  };

  const isCampusGlass = route === 'campus';
  const isCampusNightGlass =
    isCampusGlass &&
    (campusChromeTone === 'dark' || (typeof sim?.solarElevationDeg === 'number' && sim.solarElevationDeg <= 1.5));

  return (
    <div
      className={`flex flex-col text-[var(--eiq-ink)] ${
        isCampusGlass
          ? `eiq-campus-glass-shell bg-[var(--eiq-bg)] lg:bg-transparent ${isCampusNightGlass ? 'eiq-campus-night' : ''}`
          : 'bg-[var(--eiq-bg)]'
      } ${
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

      {!onEngineering && (
        <>
          <header
            className={`relative z-30 shrink-0 border-b px-3 py-1.5 xl:px-4 xl:py-2 ${
              isCampusGlass
                ? 'eiq-campus-glass-surface'
                : 'border-[var(--eiq-border)] bg-[var(--eiq-surface)] shadow-[var(--eiq-shadow-sm)]'
            }`}
          >
        <div className="mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 min-[1520px]:flex-nowrap">
          {/* Left: Brand Lockup + University Title + Primary Nav */}
          <div className="flex shrink-0 items-center gap-2 xl:gap-3">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('campus');
              }}
              className="flex shrink-0 items-center gap-1.5 text-[19px] font-bold tracking-tight text-[#1c261d] no-underline xl:gap-2 xl:text-[21px]"
            >
              <LeafLogo />
              <span>EnergyIQ</span>
            </a>

            <span className="hidden h-6 w-px bg-[var(--eiq-border)] sm:block" aria-hidden="true" />

            <div className="hidden shrink-0 whitespace-nowrap leading-tight sm:block">
              <div className="text-[12px] font-bold text-[#1c261d] xl:text-[13px]">Gautam University</div>
              <div className="text-[10.5px] font-medium text-[#546054] xl:text-[11px]">Campus Microgrid Digital Twin</div>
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
          <div className="flex shrink-0 items-center gap-x-3 xl:gap-x-4">
            <span
              className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-bold tracking-wide xl:text-[11px] ${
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
              <div className="eiq-header-metrics hidden shrink-0 items-center border-l border-[var(--eiq-border)] pl-3 md:flex xl:pl-3.5 tabular-nums">
                <div className="flex flex-col justify-center whitespace-nowrap pr-2.5 leading-tight">
                  <div className="text-[11px] font-medium text-[#5a665a]">Demand</div>
                  <div className="flex h-[18px] items-center text-[14px] font-semibold text-[#1c261d]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.campusTotalDemandKw)}
                  </div>
                </div>
                <span className="h-6 w-px bg-[var(--eiq-border)]" aria-hidden="true" />
                <div className="flex flex-col justify-center whitespace-nowrap px-2.5 leading-tight">
                  <div className="text-[11px] font-medium text-[#5a665a]">Solar</div>
                  <div className="flex h-[18px] items-center text-[14px] font-semibold text-[#1a7532]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.solarGenerationKw)}
                  </div>
                </div>
                <span className="h-6 w-px bg-[var(--eiq-border)]" aria-hidden="true" />
                <div className="flex flex-col justify-center whitespace-nowrap px-2.5 leading-tight">
                  <div className="text-[11px] font-medium text-[#5a665a]">Grid import</div>
                  <div className="flex h-[18px] items-center text-[14px] font-semibold text-[#b85214]">
                    {headerStatus === 'DISCONNECTED' ? '—' : formatKw(sim.netGridImportKw)}
                  </div>
                </div>
                <span className="h-6 w-px bg-[var(--eiq-border)]" aria-hidden="true" />
                <div
                  className="flex flex-col justify-center whitespace-nowrap pl-2.5 leading-tight"
                  title="Seeded initial BESS state of charge (stationary in live twin; dispatch modeled in Advisor optimization)"
                >
                  <div className="text-[11px] font-medium text-[#5a665a]">Battery</div>
                  <div className="flex h-[18px] items-center gap-1.5 text-[14px] font-semibold text-[#1c261d]">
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

          {/* Right: Season Select, Weather Select, Temperature, Day/Night Pill Toggle */}
          <div className="eiq-header-controls flex max-w-full flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap min-[1520px]:border-l min-[1520px]:border-[var(--eiq-border)] min-[1520px]:pl-3.5">
            <label className="relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#e3d39d] bg-[#fbf5dd] px-2.5 text-[12px] font-semibold text-[#2d2b1d] shadow-[var(--eiq-shadow-sm)] focus-within:ring-2 focus-within:ring-[#145a32]/40">
              <span className="sr-only">Season</span>
              <SunIcon className="h-3.5 w-3.5 shrink-0" color="#d99414" />
              <span aria-hidden="true" className="whitespace-nowrap text-[12px] font-semibold text-[#252417]">
                {selectedSeasonLabel}
              </span>
              <SelectChevron />
              <select
                aria-label="Season"
                value={season}
                disabled={updateMutation.isPending}
                onChange={(e) => handleSeasonChange(e.target.value as Season)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              >
                {SEASON_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label
              className="relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dfd9c8] bg-[#f8f5ec] px-2.5 text-[12px] font-semibold text-[#2a2f2a] shadow-[var(--eiq-shadow-sm)] focus-within:ring-2 focus-within:ring-[#145a32]/40"
              title={
                sim && typeof sim.outdoorTempC === 'number'
                  ? `${formatTemp(sim.outdoorTempC, tempUnit, 1)} · ${sim.weatherMessage ?? 'SIMULATED'}`
                  : undefined
              }
            >
              <span className="sr-only">Weather</span>
              <WeatherIcon weather={weather} isNight={isNightPreset} />
              <span aria-hidden="true" className="whitespace-nowrap text-[12px] font-semibold text-[#252b25]">
                {selectedWeatherLabel}
              </span>
              <SelectChevron />
              <select
                aria-label="Weather"
                value={weather}
                disabled={updateMutation.isPending}
                onChange={(e) => updateMutation.mutate({ weatherCondition: e.target.value as WeatherCondition })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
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
              <span className="hidden px-0.5 text-[13px] font-semibold leading-none tabular-nums text-[#3f4b40] lg:inline-flex lg:items-center">
                {formatTemp(sim.outdoorTempC, tempUnit)}
              </span>
            )}

            <div
              role="group"
              aria-label="Time of day presets"
              className="flex h-8 shrink-0 items-center rounded-full border border-[#c9cabf] bg-[#f7f5ed] p-[3px] shadow-[var(--eiq-shadow-sm)]"
            >
              <button
                type="button"
                aria-pressed={isDayPreset}
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ timeOfDayMinutes: 720 })}
                className={`inline-flex h-full cursor-pointer items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold leading-none transition-colors xl:gap-1.5 xl:px-3 ${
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
                className={`inline-flex h-full cursor-pointer items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold leading-none transition-colors xl:gap-1.5 xl:px-3 ${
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
        </>
      )}

      <main id="main-content" className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
        {route === 'campus' && (
          <CampusPage
            telemetryStatus={telemetryStatus}
            onNavigate={navigate}
            focusedVehicleId={focusedVehicleId}
            onConsumeFocusedVehicle={() => setFocusedVehicleId(null)}
            onOpenAdvisor={() => setAdvisorOpen(true)}
            advisorOpen={advisorOpen}
            onChromeToneChange={setCampusChromeTone}
          />
        )}
        {route === 'assets' && (
          <AssetsPage
            campus={campusQuery.data}
            onOpenAdvisor={() => setAdvisorOpen(true)}
            advisorOpen={advisorOpen}
          />
        )}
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
        {isEngineeringRoute(route) && (
          <Suspense fallback={<LoadingState label="Loading Inside EnergyIQ case study" />}>
            <LazyEngineeringShell
              subRoute={toEngineeringSubRoute(route)}
              onNavigateSubRoute={(sub) => navigate(fromEngineeringSubRoute(sub))}
              onReturnToCampus={() => navigate('campus')}
            />
          </Suspense>
        )}
      </main>

      {route !== 'monitor' && (
        <AppFooter
          onNavigateEngineering={() => navigate('engineering')}
          disclaimer={route === 'assets' ? ASSETS_DISCLAIMER : undefined}
          glass={isCampusGlass}
        />
      )}

      <AdvisorDrawer
        open={advisorOpen}
        onClose={() => setAdvisorOpen(false)}
        sim={sim}
        onProposalApplied={(updated) => queryClient.setQueryData(['campus-simulation'], updated)}
      />
    </div>
  );
}
