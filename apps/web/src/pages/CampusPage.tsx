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
import { resolveAtmosphere } from '../features/campus-twin/environment/atmosphere';
import { resolveSeasonVisuals } from '../features/campus-twin/environment/seasons';
import type { CameraGoal } from '../features/campus-twin/scene/CameraRig';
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

const LazyCampusCanvas = lazy(() => import('../features/campus-twin/scene/CampusCanvas'));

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

export function CampusPage() {
  const queryClient = useQueryClient();
  const reducedMotion = usePrefersReducedMotion();
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() => detectWebGLSupport());
  const [fallbackReason, setFallbackReason] = useState<string | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<CampusSelectionId | null>('bld-library');
  const [isCameraFocused, setIsCameraFocused] = useState(false);
  const [pendingMinutes, setPendingMinutes] = useState<number | null>(null);
  const [cameraGoal, setCameraGoal] = useState<CameraGoal | null>(null);
  const [recordedSamples, setRecordedSamples] = useState<RecordedSessionSample[]>([]);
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
      nonceRef.current += 1;
      setCameraGoal({ id: 'overview', nonce: nonceRef.current });
      setIsCameraFocused(false);
      setSelectedId('bld-library');
    },
  });

  const sim = simQuery.data;

  // Clear local slider preview whenever authoritative server clock updates (e.g., header Day/Night presets)
  useEffect(() => {
    setPendingMinutes(null);
  }, [sim?.timeOfDayMinutes]);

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
    if (evA.total > 0) out.push({ id: 'ev-west-hub', name: 'EV Hub A', badge: `${evA.active}/${evA.total}`, tone: evA.active > 0 ? 'green' : 'neutral', anchor: [-24.5, 7.0, 16.5] });
    if (evB.total > 0) out.push({ id: 'ev-south-hub', name: 'EV Hub B', badge: `${evB.active}/${evB.total}`, tone: evB.active > 0 ? 'green' : 'neutral', anchor: [29.0, 7.0, 14.5] });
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
      setSelectedId(target);
      setIsCameraFocused(target !== 'overview');
      triggerCamera(target);
    },
    [triggerCamera],
  );

  const handleWebGLFailure = useCallback(() => {
    setFallbackReason('WebGL initialization or context lost');
    setWebglAvailable(false);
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
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--eiq-bg)] lg:overflow-hidden">
      {(simQuery.error || updateMutation.error || resetMutation.error) && (
        <div className="z-20 border-b border-[var(--eiq-border)] bg-[var(--eiq-surface)] px-4 py-2">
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

      {/* Side-by-side Warm Ivory Workspace: Rounded 3D Campus Viewport + Clean Right Activity Panel */}
      <div className="flex flex-1 flex-col gap-3 p-3 lg:min-h-0 lg:flex-row lg:px-4 lg:py-3">
        <div className="relative h-[440px] w-full shrink-0 overflow-hidden rounded-2xl border border-[var(--eiq-border)] bg-[#c9dec8] shadow-[var(--eiq-shadow-md)] sm:h-[520px] lg:h-auto lg:flex-1 lg:min-h-0">
          <div className="absolute inset-0">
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
                  floatingLabels={floatingLabels}
                  selectedId={selectedId}
                  onSelect={handleSelect}
                  cameraGoal={cameraGoal}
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
                selectedId={selectedId}
                onSelect={(id) => handleSelect(id)}
                reason={fallbackReason}
              />
            )}
          </div>

          {/* Subtle Overview Reset button when zoomed into a specific asset */}
          {isCameraFocused && (
            <button
              type="button"
              onClick={() => handleSelect('overview')}
              className="absolute left-3 top-3 z-20 cursor-pointer rounded-full border border-[#d6d3c5] bg-[#fcfbf6]/95 px-3 py-1 text-[11.5px] font-semibold text-[#1d281e] shadow-[var(--eiq-shadow-sm)] hover:bg-[#efede4]"
            >
              Campus Overview
            </button>
          )}

          {/* Compact Reference Feeder Legend (bottom-right inside campus viewport) */}
          <div
            aria-label="Simulated electrical feeder legend"
            className="pointer-events-none absolute bottom-3 right-3 z-20 hidden rounded-xl border border-[#d8d5c7] bg-[#fcfbf6]/95 px-3.5 py-2.5 text-[12px] font-semibold text-[#232e24] shadow-[var(--eiq-shadow-sm)] sm:block"
          >
            <div className="flex flex-col gap-1.5">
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
          </div>
        </div>

        {/* Right-Side Clean Live Campus Activity Panel (matches reference proportions) */}
        <div className="w-full shrink-0 lg:min-h-0 lg:w-[310px] xl:w-[338px]">
          <AssetInspector
            sim={sim}
            displayMinutes={pendingMinutes ?? sim?.timeOfDayMinutes ?? 720}
            recordedSamples={recordedSamples}
            selectedId={selectedId}
            onSelect={(id) => handleSelect(id)}
            onZoneOverride={handleZoneOverride}
            onClearOverrides={() =>
              updateMutation.mutate({ clearZoneOverrides: true, campusLightingMode: 'AUTO' })
            }
            onResetSimulation={() => resetMutation.mutate()}
            isUpdating={updateMutation.isPending || resetMutation.isPending}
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
      />
    </div>
  );
}
