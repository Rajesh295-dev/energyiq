import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../lib/api/client';
import type {
  LightingEffectiveMode,
  SyncEnvironmentRequest,
  UpdateCampusSimulationRequest,
} from '../types/api';
import { ErrorPanel, LoadingState } from '../components/FeedbackStates';
import { buildDefaultSyncPayload } from '../features/campus-twin/lib/visitorEnv';
import type { AppRoute } from '../app/useAppRoute';
import type { TelemetryStreamStatus } from '../features/campus-twin/lib/useCampusTelemetryStream';
import { resolveAtmosphere } from '../features/campus-twin/environment/atmosphere';
import { resolveSeasonVisuals } from '../features/campus-twin/environment/seasons';
import type { CameraGoal, StageViewportRect } from '../features/campus-twin/scene/CameraRig';
import { CameraPresetsBar } from '../features/campus-twin/scene/CameraPresetsBar';
import type { FloatingAssetLabel } from '../features/campus-twin/scene/CampusCanvas';
import type { CampusSelectionId } from '../features/campus-twin/scene/CampusMasterplan';
import { CampusFallback2D } from '../features/campus-twin/fallback/CampusFallback2D';
import { TwinControlsBar } from '../features/campus-twin/controls/TwinControlsBar';
import { AssetInspector } from '../features/campus-twin/controls/AssetInspector';
import {
  formatKw,
  parseBatterySocPct,
  parseEvHubStats,
} from '../features/campus-twin/lib/simMetrics';
import {
  buildRecordedSampleFromSim,
  type RecordedSessionSample,
} from '../features/campus-twin/lib/energyActivity';
import { markRendererUnavailable } from '../features/campus-twin/lib/rendererMetrics';

const LazyCampusCanvas = lazy(() => import('../features/campus-twin/scene/CampusCanvas'));

interface CampusPageProps {
  telemetryStatus?: TelemetryStreamStatus;
  onNavigate?: (route: AppRoute) => void;
  focusedVehicleId?: string | null;
  onConsumeFocusedVehicle?: () => void;
  onOpenAdvisor?: () => void;
  advisorOpen?: boolean;
  onChromeToneChange?: (tone: 'light' | 'dark') => void;
}

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

export function CampusPage({
  telemetryStatus = 'LIVE',
  onNavigate,
  focusedVehicleId = null,
  onConsumeFocusedVehicle,
  onOpenAdvisor,
  advisorOpen = false,
  onChromeToneChange,
}: CampusPageProps) {
  const queryClient = useQueryClient();
  const reducedMotion = usePrefersReducedMotion();
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() => detectWebGLSupport());
  const [fallbackReason, setFallbackReason] = useState<string | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<CampusSelectionId | null>('overview');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [isCameraFocused, setIsCameraFocused] = useState(false);
  const [pendingMinutes, setPendingMinutes] = useState<number | null>(null);
  const [cameraGoal, setCameraGoal] = useState<CameraGoal | null>(null);
  const [followEvActive, setFollowEvActive] = useState(false);
  const [recordedSamples, setRecordedSamples] = useState<RecordedSessionSample[]>([]);
  const [stageRect, setStageRect] = useState<StageViewportRect | null>(null);
  const stageAnchorRef = useRef<HTMLDivElement | null>(null);
  const nonceRef = useRef(1);

  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
  });

  const citiesQuery = useQuery({
    queryKey: ['location-cities'],
    queryFn: ({ signal }) => apiClient.listLocationCities(signal),
    staleTime: 60 * 60 * 1000,
  });

  const syncMutation = useMutation({
    mutationFn: (payload: SyncEnvironmentRequest) => apiClient.syncCampusEnvironment(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
      setPendingMinutes(null);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateCampusSimulationRequest) => apiClient.updateCampusSimulation(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
      setPendingMinutes(null);
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => apiClient.resetCampusSimulation(buildDefaultSyncPayload()),
    onSuccess: (updated) => {
      queryClient.setQueryData(['campus-simulation'], updated);
      setPendingMinutes(null);
      setSelectedVehicleId(null);
      nonceRef.current += 1;
      setCameraGoal({ id: 'overview', nonce: nonceRef.current });
      setIsCameraFocused(false);
      setSelectedId('overview');
    },
  });

  const sim = simQuery.data;
  const evHubs = sim?.evSimulation?.hubs ?? [];
  const evVehicles = sim?.evSimulation?.vehicles ?? [];
  const isTelemetryStale = telemetryStatus === 'STALE' || telemetryStatus === 'DISCONNECTED';
  const isTelemetryUnavailable = !sim || telemetryStatus === 'DISCONNECTED';

  // Clear local slider preview whenever authoritative server clock updates (e.g., header Day/Night presets)
  useEffect(() => {
    setPendingMinutes(null);
  }, [sim?.timeOfDayMinutes]);

  // Drop selected vehicle if it has aged out after exiting
  useEffect(() => {
    if (selectedVehicleId && sim?.evSimulation && !sim.evSimulation.vehicles.some((v) => v.vehicleId === selectedVehicleId)) {
      setSelectedVehicleId(null);
      setFollowEvActive(false);
    }
  }, [selectedVehicleId, sim?.evSimulation]);

  // Record bounded real session simulation samples (tagged SIMULATED; never fabricated history)
  useEffect(() => {
    if (!sim) return;
    const sample = buildRecordedSampleFromSim(sim);
    setRecordedSamples((prev) => {
      const next = prev.filter((s) => s.key !== sample.key);
      next.push(sample);
      return next.length > 48 ? next.slice(next.length - 48) : next;
    });
  }, [sim]);

  const zoneDims = useMemo(() => {
    const dims: Record<string, number> = {};
    for (const z of sim?.zones ?? []) {
      dims[z.zoneId] = z.activeDimPct;
    }
    return dims;
  }, [sim]);

  const season = sim?.season ?? 'SPRING';
  const weather = sim?.weatherCondition ?? 'CLEAR';
  const seasonPalette = useMemo(() => resolveSeasonVisuals(season, weather), [season, weather]);

  const atmosphere = useMemo(() => {
    const envMinutes = pendingMinutes ?? sim?.timeOfDayMinutes ?? 720;
    const isPreviewing = pendingMinutes !== null;
    const approxElev = isPreviewing
      ? Math.sin(((envMinutes - 330) / 780) * Math.PI) * 58
      : (sim?.solarElevationDeg ?? 55);
    const approxAzim = isPreviewing
      ? 90 + (envMinutes / 1439) * 180
      : (sim?.solarAzimuthDeg ?? 180);
    return resolveAtmosphere({
      timeOfDayMinutes: envMinutes,
      dayOfYear: sim?.dayOfYear ?? 110,
      season,
      weather,
      solarElevationDeg: approxElev,
      solarAzimuthDeg: approxAzim,
      daylightBand: sim?.daylightBand ?? 'DAY',
    });
  }, [sim, pendingMinutes, season, weather]);

  useEffect(() => {
    onChromeToneChange?.(atmosphere.uiChromeTone);
  }, [atmosphere.uiChromeTone, onChromeToneChange]);

  // Measure the left open campus stage rect on desktop so the edge-to-edge canvas preserves
  // the university's exact original apparent size and left-aligned screen coordinates.
  useEffect(() => {
    const el = stageAnchorRef.current;
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < 1024) {
        setStageRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width > 80 && r.height > 80) {
        setStageRect((prev) => {
          if (
            prev &&
            Math.abs(prev.x - r.left) < 0.5 &&
            Math.abs(prev.y - r.top) < 0.5 &&
            Math.abs(prev.width - r.width) < 0.5 &&
            Math.abs(prev.height - r.height) < 0.5
          ) {
            return prev;
          }
          return { x: r.left, y: r.top, width: r.width, height: r.height };
        });
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Build live projected floating building & infrastructure labels from authoritative backend state
  const floatingLabels = useMemo<FloatingAssetLabel[]>(() => {
    if (!sim) return [];
    const bld = (id: string) => sim.buildings.find((b) => b.assetId === id);
    const eng = bld('bld-engineering');
    const sci = bld('bld-science');
    const lab = bld('bld-research-lab');
    const lib = bld('bld-library');
    const adm = bld('bld-admin');
    const nres = bld('bld-north-residence');
    const sres = bld('bld-south-residence');
    const sports = bld('bld-sports-center');
    const westCanopy = sim.energyAssets.find((e) => e.assetId === 'solar-west-canopy');
    const evA = parseEvHubStats(sim, 'ev-west-hub');
    const evB = parseEvHubStats(sim, 'ev-south-hub');
    const batterySoc = parseBatterySocPct(sim);

    const evABadge = evA.waiting > 0 ? `${evA.active}/${evA.total} · ${evA.waiting}Q` : `${evA.active}/${evA.total}`;
    const evBBadge = evB.waiting > 0 ? `${evB.active}/${evB.total} · ${evB.waiting}Q` : `${evB.active}/${evB.total}`;

    const out: FloatingAssetLabel[] = [];
    if (nres) out.push({ id: 'bld-north-residence', name: 'Residence Hall North', badge: formatKw(nres.totalDemandKw), tone: 'green', anchor: [-22, 16.5, -42] });
    if (lab) out.push({ id: 'bld-research-lab', name: 'Research Laboratory', badge: formatKw(lab.totalDemandKw), tone: 'green', anchor: [7, 19.5, -45.5] });
    if (sres) out.push({ id: 'bld-south-residence', name: 'Residence Hall South', badge: formatKw(sres.totalDemandKw), tone: 'green', anchor: [30, 16.0, -38] });
    if (sci) out.push({ id: 'bld-science', name: 'Science & Math Complex', badge: formatKw(sci.totalDemandKw), tone: 'green', anchor: [-38, 16.5, -24] });
    if (lib) out.push({ id: 'bld-library', name: 'Library', badge: formatKw(lib.totalDemandKw), tone: 'neutral', anchor: [0, 14.2, -22.2] });
    if (sports) out.push({ id: 'bld-sports-center', name: 'Sports Center', badge: formatKw(sports.totalDemandKw), tone: 'green', anchor: [35, 14.5, -11] });
    if (eng) out.push({ id: 'bld-engineering', name: 'Engineering Hall', badge: formatKw(eng.totalDemandKw), tone: 'green', anchor: [-44, 16.2, 0] });
    if (adm) out.push({ id: 'bld-admin', name: 'Administration Hall', badge: formatKw(adm.totalDemandKw), tone: 'neutral', anchor: [0, 1.5, 30.2] });
    if (westCanopy) out.push({ id: 'solar-west-canopy', name: 'Solar Parking Canopy', badge: formatKw(westCanopy.currentPowerKw), tone: 'green', anchor: [-32.5, 7.6, 31.2] });
    if (evA.total > 0) out.push({ id: 'ev-west-hub', name: 'EV Hub A', badge: evABadge, tone: evA.waiting > 0 ? 'amber' : evA.active > 0 ? 'green' : 'neutral', anchor: [-26.2, 7.2, 14.6] });
    if (evB.total > 0) out.push({ id: 'ev-south-hub', name: 'EV Hub B', badge: evBBadge, tone: evB.waiting > 0 ? 'amber' : evB.active > 0 ? 'green' : 'neutral', anchor: [29.0, 7.2, 14.5] });
    if (batterySoc !== null) out.push({ id: 'bess-central-01', name: 'Battery', sublabel: '(2.0 MWh)', badge: `${batterySoc}%`, tone: 'violet', anchor: [-56.0, 7.8, 20.5] });
    out.push({ id: 'grid-main-substation', name: 'Substation', badge: 'Grid', tone: 'amber', anchor: [-57.5, 7.8, 34.5] });
    return out;
  }, [sim]);

  const triggerCamera = useCallback((id: CampusSelectionId) => {
    nonceRef.current += 1;
    setCameraGoal({ id, nonce: nonceRef.current });
  }, []);

  const handleSelect = useCallback(
    (id: CampusSelectionId | null) => {
      const target = id ?? 'overview';
      setFollowEvActive(false);
      setSelectedId(target);
      setIsCameraFocused(target !== 'overview');
      triggerCamera(target);
    },
    [triggerCamera],
  );

  const handleSelectVehicle = useCallback((vehicleId: string | null) => {
    setSelectedVehicleId(vehicleId);
    if (!vehicleId) {
      setFollowEvActive(false);
    }
  }, []);

  useEffect(() => {
    if (!focusedVehicleId) return;
    setSelectedVehicleId(focusedVehicleId);
    setFollowEvActive(true);
    setIsCameraFocused(true);
    onConsumeFocusedVehicle?.();
  }, [focusedVehicleId, onConsumeFocusedVehicle]);

  useEffect(() => {
    if (!webglAvailable) {
      markRendererUnavailable('WebGL unavailable in this browser; 2D fallback active.');
    }
  }, [webglAvailable]);

  const handleWebGLFailure = useCallback(() => {
    const reason = 'WebGL initialization or context lost';
    setFallbackReason(reason);
    setWebglAvailable(false);
    markRendererUnavailable(reason);
  }, []);

  const handleZoneOverride = useCallback(
    (zoneId: string, mode: LightingEffectiveMode, dimPct?: number) => {
      updateMutation.mutate({
        zoneOverrides: { [zoneId]: { mode, dimPct: mode === 'DIM' ? (dimPct ?? 50) : null } },
      });
    },
    [updateMutation],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--eiq-bg)] lg:bg-transparent lg:overflow-hidden">
      {(simQuery.error || updateMutation.error || resetMutation.error) && (
        <div className="relative z-30 border-b border-[var(--eiq-border)] bg-[var(--eiq-surface)]/90 px-4 py-2 backdrop-blur-md">
          <ErrorPanel
            title="Authoritative campus simulation unavailable"
            message={
              (simQuery.error ?? updateMutation.error ?? resetMutation.error)?.message ??
              'Unable to reach EnergyIQ core-api.'
            }
            correlationId={
              simQuery.error instanceof ApiRequestError ? simQuery.error.correlationId : undefined
            }
            onRetry={() => void simQuery.refetch()}
          />
        </div>
      )}

      {/* Full-viewport 3D campus canvas extends underneath existing header, right sidebar, timeline, and footer on desktop */}
      <div className="flex flex-1 flex-col gap-3 p-3 lg:pointer-events-none lg:min-h-0 lg:flex-row lg:px-4 lg:py-3">
        <div
          ref={stageAnchorRef}
          className="relative h-[440px] w-full shrink-0 overflow-hidden rounded-2xl border border-[var(--eiq-border)] bg-[#c9dec8] shadow-[var(--eiq-shadow-md)] sm:h-[520px] lg:pointer-events-none lg:h-auto lg:flex-1 lg:min-h-0 lg:overflow-visible lg:rounded-none lg:border-transparent lg:bg-transparent lg:shadow-none"
        >
          <div className="absolute inset-0 lg:pointer-events-auto lg:fixed lg:inset-0 lg:z-0">
            {webglAvailable ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center bg-[var(--eiq-bg)] p-6">
                    <LoadingState label="Loading Gautam University 3D campus…" />
                  </div>
                }
              >
                <LazyCampusCanvas
                  season={season}
                  dayOfYear={sim?.dayOfYear ?? 110}
                  timeOfDayMinutes={pendingMinutes ?? sim?.timeOfDayMinutes ?? 720}
                  palette={atmosphere}
                  seasonPalette={seasonPalette}
                  weather={weather}
                  zoneDims={zoneDims}
                  solarFlowKw={sim?.solarGenerationKw ?? 0}
                  gridFlowKw={sim?.netGridImportKw ?? 0}
                  evHubs={evHubs}
                  evVehicles={evVehicles}
                  selectedVehicleId={selectedVehicleId}
                  onSelectVehicle={(vid) => handleSelectVehicle(vid)}
                  isTelemetryStale={isTelemetryStale}
                  floatingLabels={floatingLabels}
                  selectedId={selectedId}
                  onSelect={handleSelect}
                  cameraGoal={cameraGoal}
                  stageRect={stageRect}
                  followEvActive={followEvActive}
                  onCameraUserInterrupt={() => setFollowEvActive(false)}
                  reducedMotion={reducedMotion}
                  onWebGLFailure={handleWebGLFailure}
                />
              </Suspense>
            ) : (
              <CampusFallback2D
                isNight={atmosphere.isNight}
                timeLabel={sim?.timeLabel ?? '12:00'}
                seasonLabel={seasonPalette.label}
                seasonPalette={seasonPalette}
                zoneDims={zoneDims}
                evVehicles={evVehicles}
                selectedVehicleId={selectedVehicleId}
                onSelectVehicle={(vid) => handleSelectVehicle(vid)}
                selectedId={selectedId}
                onSelect={(id) => handleSelect(id)}
                reason={fallbackReason}
              />
            )}
          </div>

          {/* Compact interruptible camera navigation bar */}
          {webglAvailable && (
            <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5">
              <CameraPresetsBar
                selectedId={isCameraFocused ? selectedId : 'overview'}
                hasSelectedVehicle={Boolean(selectedVehicleId)}
                followEvActive={followEvActive}
                onSelectPreset={(id) => handleSelect(id)}
                onToggleFollowEv={() => {
                  if (!selectedVehicleId) return;
                  setFollowEvActive((prev) => !prev);
                  setIsCameraFocused(true);
                }}
              />
            </div>
          )}

          {/* Compact Reference Feeder & Non-EV Traffic Legend (bottom-right inside campus viewport) */}
          <div className="eiq-campus-glass-surface eiq-campus-legend pointer-events-none absolute bottom-3 right-3 z-20 hidden rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold text-[#232e24] sm:block">
            <div aria-label="Simulated electrical feeder legend" className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-block h-[3px] w-7 rounded-full bg-[#1ed794]" aria-hidden="true" />
                <span>Solar feeder</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="inline-block h-[3px] w-7 rounded-full bg-[#8f62f7]" aria-hidden="true" />
                <span>Battery feeder</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="inline-block h-[3px] w-7 rounded-full bg-[#f5b027]" aria-hidden="true" />
                <span>Grid feeder</span>
              </div>
            </div>
            <div
              aria-label="Ambient decorative traffic legend"
              className="mt-1.5 flex items-center gap-2.5 border-t border-[#e3e0d3] pt-1.5 text-[11px] font-medium text-[#4c584c]"
            >
              <span
                className="inline-block h-2.5 w-4 rounded-[3px] border border-[#3b6b52] bg-[#efeade]"
                aria-hidden="true"
              />
              <span>Campus loop traffic (non-EV)</span>
            </div>
          </div>
        </div>

        {/* Compact Responsive Right-Side Sidebar (contained scrolling on smaller heights) */}
        <div className="pointer-events-auto relative z-20 flex w-full shrink-0 flex-col lg:min-h-0 lg:w-[306px] xl:w-[332px]">
          <AssetInspector
            sim={sim}
            telemetryUnavailable={isTelemetryUnavailable}
            displayMinutes={pendingMinutes ?? sim?.timeOfDayMinutes ?? 720}
            recordedSamples={recordedSamples}
            selectedId={selectedId}
            selectedVehicleId={selectedVehicleId}
            onSelect={(id) => handleSelect(id)}
            onSelectVehicle={handleSelectVehicle}
            onZoneOverride={handleZoneOverride}
            onClearOverrides={() =>
              updateMutation.mutate({ clearZoneOverrides: true, campusLightingMode: 'AUTO' })
            }
            onResetSimulation={() => resetMutation.mutate()}
            onOpenMonitor={() => onNavigate?.('monitor')}
            isUpdating={updateMutation.isPending || resetMutation.isPending}
            glass
          />
        </div>
      </div>

      {/* Authoritative 24-Hour Bottom Timeline Bar */}
      <TwinControlsBar
        sim={sim}
        cities={citiesQuery.data ?? []}
        pendingMinutes={pendingMinutes}
        onClockPreview={(m) => setPendingMinutes(m)}
        onClockCommit={(m) => {
          setPendingMinutes(null);
          updateMutation.mutate({ timeOfDayMinutes: m });
        }}
        onSyncEnvironment={(payload) => syncMutation.mutate(payload)}
        onReturnToLive={() => resetMutation.mutate()}
        isUpdating={updateMutation.isPending || resetMutation.isPending || syncMutation.isPending}
        onOpenAdvisor={onOpenAdvisor}
        advisorOpen={advisorOpen}
        glass
      />
    </div>
  );
}
