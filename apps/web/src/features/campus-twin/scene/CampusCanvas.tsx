import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EvHubStateDto, EvVehicleStateDto, Season, WeatherCondition } from '../../../types/api';
import type { AtmospherePalette } from '../environment/types';
import type { SeasonVisualPalette } from '../environment/seasons';
import { resolveAdaptiveRenderConfig, resolveRenderDiagnosticSpec } from '../lib/renderingConfig';
import {
  markRendererDisposed,
  markRendererInitializing,
  recordRendererFrameSample,
} from '../lib/rendererMetrics';
import { CameraRig, type CameraGoal, type StageViewportRect } from './CameraRig';
import { EnvironmentRig } from './EnvironmentRig';
import { PostProcessingRig } from './PostProcessingRig';
import { CampusGrounds } from './CampusGrounds';
import { SurroundingLandscape } from './SurroundingLandscape';
import { GautamEntrance } from './GautamEntrance';
import { RamanEngineeringHall } from './RamanEngineeringHall';
import {
  CentralLibrary,
  CurieScienceComplex,
  FoundersAdminHall,
  MaterialsResearchLab,
  NorthResidenceHall,
  SouthResidenceHall,
  SportsRecCenter,
} from './buildings/CampusBuildings';
import { EnergyInfrastructure } from './energy/EnergyInfrastructure';
import { AmbientCampusTraffic } from './vehicles/AmbientCampusTraffic';
import { EvVehiclesLayer } from './vehicles/EvVehiclesLayer';
import { FeederRoutes } from './FeederRoutes';
import { WeatherEffects } from './WeatherEffects';
import { useArchitecturalPbrSuite } from './lib/architecturalMaterials';
import type { CampusSelectionId } from './CampusMasterplan';

export interface FloatingAssetLabel {
  id: CampusSelectionId;
  name: string;
  sublabel?: string;
  badge: string;
  tone: 'green' | 'violet' | 'amber' | 'neutral';
  anchor: [number, number, number];
}

export interface CampusCanvasProps {
  season: Season;
  dayOfYear: number;
  timeOfDayMinutes: number;
  palette: AtmospherePalette;
  seasonPalette: SeasonVisualPalette;
  weather: WeatherCondition;
  zoneDims: Record<string, number>;
  solarFlowKw: number;
  gridFlowKw: number;
  evHubs: EvHubStateDto[];
  evVehicles: EvVehicleStateDto[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  isTelemetryStale: boolean;
  floatingLabels: FloatingAssetLabel[];
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId | null) => void;
  cameraGoal: CameraGoal | null;
  stageRect?: StageViewportRect | null;
  followEvActive?: boolean;
  onCameraUserInterrupt?: () => void;
  reducedMotion: boolean;
  onWebGLFailure: () => void;
}

class CanvasErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

function StaticStars({ visible }: { visible: boolean }) {
  const geometry = useMemo(() => {
    const count = 260;
    const positions = new Float32Array(count * 3);
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.42;
      const r = 1120;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r + 14;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!visible) return null;
  return (
    <points geometry={geometry}>
      <pointsMaterial color="#d8e4f5" size={0.9} sizeAttenuation={false} transparent opacity={0.72} />
    </points>
  );
}

/**
 * Projects 3D world anchors directly onto DOM label nodes without extra React re-renders per frame.
 */
function LabelProjector({
  labels,
  refsMap,
  stageRect,
}: {
  labels: FloatingAssetLabel[];
  refsMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
  stageRect?: StageViewportRect | null;
}) {
  const { camera, size } = useThree();
  const vecRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const vec = vecRef.current;
    const minX = (stageRect ? stageRect.x : 0) + 18;
    const maxX = (stageRect ? stageRect.x + stageRect.width : size.width) - 18;
    const minY = (stageRect ? stageRect.y : 0) + 18;
    const maxY = (stageRect ? stageRect.y + stageRect.height : size.height) - 18;
    for (const lbl of labels) {
      const el = refsMap.current[lbl.id];
      if (!el) continue;
      vec.set(lbl.anchor[0], lbl.anchor[1], lbl.anchor[2]);
      vec.project(camera);
      const visible = vec.z >= -1 && vec.z <= 1;
      const x = (vec.x * 0.5 + 0.5) * size.width;
      const y = (-vec.y * 0.5 + 0.5) * size.height;
      const inBounds = visible && x > minX && x < maxX && y > minY && y < maxY;
      el.style.opacity = inBounds ? '1' : '0';
      el.style.pointerEvents = inBounds ? 'auto' : 'none';
      el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -100%)`;
    }
  });

  return null;
}

function SceneInvalidator({ deps }: { deps: unknown[] }) {
  const { invalidate } = useThree();
  useEffect(() => {
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return null;
}

function RendererTelemetryProbe({ renderMode }: { renderMode: string }) {
  const { gl, scene } = useThree();
  const lastSampleAtRef = useRef(0);
  const lastPushAtRef = useRef(0);
  const rendererLabelRef = useRef<string>('');
  const sceneRenderStatsRef = useRef<{ calls: number; triangles: number }>({ calls: 0, triangles: 0 });

  useEffect(() => {
    try {
      const ctx = gl.getContext();
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
      rendererLabelRef.current = dbg
        ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? 'WebGL2 Renderer')
        : String(ctx.getParameter(ctx.RENDERER) ?? 'WebGL2 Renderer');
    } catch {
      rendererLabelRef.current = 'WebGL2 Renderer';
    }

    const prevOnAfterRender = scene.onAfterRender;
    scene.onAfterRender = (...args) => {
      if (typeof prevOnAfterRender === 'function') {
        prevOnAfterRender.apply(scene, args);
      }
      const [renderer] = args;
      sceneRenderStatsRef.current = {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      };
    };
    return () => {
      scene.onAfterRender = prevOnAfterRender;
    };
  }, [gl, scene]);

  useFrame(() => {
    const now = performance.now();
    const elapsedSinceLastFrame = lastSampleAtRef.current > 0 ? now - lastSampleAtRef.current : 16.7;
    lastSampleAtRef.current = now;
    const isIdleDemandGap = elapsedSinceLastFrame > 120;
    const stats = sceneRenderStatsRef.current;

    if (!isIdleDemandGap) {
      recordRendererFrameSample({
        renderMode,
        gpuRenderer: rendererLabelRef.current,
        frameDeltaMs: elapsedSinceLastFrame,
        isIdleDemandGap: false,
        drawCalls: stats.calls || gl.info.render.calls,
        triangles: stats.triangles || gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
      });
    } else if (now - lastPushAtRef.current >= 400 || lastPushAtRef.current === 0) {
      lastPushAtRef.current = now;
      recordRendererFrameSample({
        renderMode,
        gpuRenderer: rendererLabelRef.current,
        frameDeltaMs: elapsedSinceLastFrame,
        isIdleDemandGap: true,
        drawCalls: stats.calls || gl.info.render.calls,
        triangles: stats.triangles || gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
      });
    }
  });

  return null;
}

const BADGE_CLASSES: Record<FloatingAssetLabel['tone'], string> = {
  green: 'bg-[#1f7d3a] text-white',
  violet: 'bg-[#7c4dff] text-white',
  amber: 'bg-[#c97a19] text-white',
  neutral: 'bg-[#e8e7df] text-[#1d271e] border border-[#c6c8bc]',
};

function CampusArchitectureLayer({
  season,
  timeOfDayMinutes,
  nightFactor,
  snowCap,
  anisotropy,
  d,
  selectedId,
  onSelect,
}: {
  season: Season;
  timeOfDayMinutes: number;
  nightFactor: number;
  snowCap: boolean;
  anisotropy: number;
  d: (id: string) => number;
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId | null) => void;
}) {
  const pbrSuite = useArchitecturalPbrSuite(anisotropy);
  return (
    <>
      <GautamEntrance
        streetDimPct={d('lzn-campus-streets')}
        season={season}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'entrance'}
        onSelect={() => onSelect('entrance')}
      />

      <RamanEngineeringHall
        interiorDimPct={d('lzn-eng-interior')}
        exteriorDimPct={d('lzn-eng-exterior')}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        position={[-44, 0, 1]}
        rotation={[0, 0.22, 0]}
        scale={[0.72, 0.86, 0.82]}
        selectedAssetId={selectedId}
        onSelectBuilding={() => onSelect('bld-engineering')}
        onSelectSolar={() => onSelect('solar-eng-roof')}
      />
      <FoundersAdminHall
        lights={{ interiorDimPct: d('lzn-adm-interior'), exteriorDimPct: d('lzn-adm-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-admin'}
        timeOfDayMinutes={timeOfDayMinutes}
        onSelect={() => onSelect('bld-admin')}
      />
      <CurieScienceComplex
        lights={{ interiorDimPct: d('lzn-sci-interior'), exteriorDimPct: d('lzn-sci-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-science'}
        onSelect={() => onSelect('bld-science')}
      />
      <MaterialsResearchLab
        lights={{ interiorDimPct: d('lzn-res-lab-interior'), exteriorDimPct: d('lzn-res-lab-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-research-lab'}
        onSelect={() => onSelect('bld-research-lab')}
      />
      <CentralLibrary
        lights={{ interiorDimPct: d('lzn-lib-interior'), exteriorDimPct: d('lzn-lib-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-library'}
        onSelect={() => onSelect('bld-library')}
      />
      <NorthResidenceHall
        lights={{ interiorDimPct: d('lzn-nres-interior'), exteriorDimPct: d('lzn-nres-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-north-residence'}
        onSelect={() => onSelect('bld-north-residence')}
      />
      <SouthResidenceHall
        lights={{ interiorDimPct: d('lzn-sres-interior'), exteriorDimPct: d('lzn-sres-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-south-residence'}
        onSelect={() => onSelect('bld-south-residence')}
      />
      <SportsRecCenter
        lights={{ interiorDimPct: d('lzn-sports-interior'), exteriorDimPct: d('lzn-sports-exterior') }}
        nightFactor={nightFactor}
        snowCap={snowCap}
        pbrSuite={pbrSuite}
        selected={selectedId === 'bld-sports-center'}
        onSelect={() => onSelect('bld-sports-center')}
      />
    </>
  );
}

export default function CampusCanvas({
  season,
  dayOfYear,
  timeOfDayMinutes,
  palette,
  seasonPalette,
  weather,
  zoneDims,
  solarFlowKw,
  gridFlowKw,
  evHubs,
  evVehicles,
  selectedVehicleId,
  onSelectVehicle,
  isTelemetryStale,
  floatingLabels,
  selectedId,
  onSelect,
  cameraGoal,
  stageRect = null,
  followEvActive = false,
  onCameraUserInterrupt,
  reducedMotion,
  onWebGLFailure,
}: CampusCanvasProps) {
  const [renderConfig] = useState(() => resolveAdaptiveRenderConfig());
  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);
  const followedVehicle = useMemo(
    () => (selectedVehicleId ? evVehicles.find((v) => v.vehicleId === selectedVehicleId) ?? null : null),
    [selectedVehicleId, evVehicles],
  );
  const shadowMapSize =
    diagSpec.mode === 'archviz' && renderConfig.detailTier === 'high' ? 4096 : renderConfig.shadowMapSize;
  const shadowBounds = diagSpec.mode === 'archviz' ? 68 : 76;
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dimSig = Object.entries(zoneDims)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(',');

  const isUnmountingRef = useRef(false);
  const webglCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    isUnmountingRef.current = false;
    markRendererInitializing();
    return () => {
      isUnmountingRef.current = true;
      webglCleanupRef.current?.();
      webglCleanupRef.current = null;
      markRendererDisposed();
    };
  }, []);

  const d = (id: string) => zoneDims[id] ?? 0;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <CanvasErrorBoundary onError={onWebGLFailure}>
        <Canvas
          frameloop="demand"
          dpr={renderConfig.dpr}
          shadows
          style={{ width: '100%', height: '100%', display: 'block' }}
          camera={{ fov: 40, near: 0.5, far: 1800, position: [0, 90, 120] }}
          gl={{ antialias: true, powerPreference: 'default', preserveDrawingBuffer: false }}
          onPointerMissed={() => onSelect('overview')}
          onCreated={({ gl }) => {
            gl.toneMapping =
              diagSpec.toneMapping === 'neutral'
                ? THREE.NeutralToneMapping
                : diagSpec.toneMapping === 'aces'
                  ? THREE.ACESFilmicToneMapping
                  : diagSpec.toneMapping === 'linear'
                    ? THREE.LinearToneMapping
                    : THREE.AgXToneMapping;
            gl.toneMappingExposure = diagSpec.daylight.dayExposure;
            gl.shadowMap.enabled = true;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            const handleContextLost = (e: Event) => {
              e.preventDefault();
              if (isUnmountingRef.current) return;
              onWebGLFailure();
            };
            gl.domElement.addEventListener('webglcontextlost', handleContextLost);
            webglCleanupRef.current = () => {
              gl.domElement.removeEventListener('webglcontextlost', handleContextLost);
            };
          }}
          role="img"
          aria-label="Interactive 3D digital twin of fictional Gautam University full campus"
          className="block h-full w-full touch-none"
        >
          <color attach="background" args={[palette.skyHorizon]} />
          <fog attach="fog" args={[palette.fogColor, palette.fogNear, palette.fogFar]} />

          <EnvironmentRig
            palette={palette}
            sunPosition={palette.sunPosition}
            weather={weather}
            isSnow={seasonPalette.snowCap}
          />
          <StaticStars visible={palette.nightFactor > 0.35 && weather === 'CLEAR'} />
          <WeatherEffects weather={weather} nightFactor={palette.nightFactor} reducedMotion={reducedMotion} />

          {weather === 'CLEAR' && palette.nightFactor > 0.55 && (
            <mesh position={[palette.sunPosition[0] * 10.2, palette.sunPosition[1] * 10.2, palette.sunPosition[2] * 10.2]}>
              <sphereGeometry args={[24, 16, 16]} />
              <meshBasicMaterial color="#dce6f7" fog={false} />
            </mesh>
          )}

          {/* Bright sunny architectural lighting rig */}
          <ambientLight color={palette.ambientColor} intensity={palette.ambientIntensity} />
          <hemisphereLight args={[palette.hemiSkyColor, palette.hemiGroundColor, palette.hemiIntensity]} />
          <directionalLight
            position={palette.sunPosition}
            color={palette.sunColor}
            intensity={palette.sunIntensity}
            castShadow
            shadow-mapSize={[shadowMapSize, shadowMapSize]}
            shadow-camera-left={-shadowBounds}
            shadow-camera-right={shadowBounds}
            shadow-camera-top={shadowBounds}
            shadow-camera-bottom={-shadowBounds}
            shadow-camera-near={14}
            shadow-camera-far={250}
            shadow-bias={diagSpec.mode === 'archviz' ? -0.00018 : -0.00022}
            shadow-normalBias={diagSpec.mode === 'archviz' ? 0.015 : 0.020}
            shadow-radius={diagSpec.mode === 'archviz' ? 1.05 : 1.15}
          />

          <CampusGrounds
            season={season}
            dayOfYear={dayOfYear}
            daylightFactor={1 - palette.nightFactor}
            sunPosition={palette.sunPosition}
            sunColor={palette.sunColor}
            streetDimPct={d('lzn-campus-streets')}
            pathwayDimPct={d('lzn-campus-pathways')}
            courtyardDimPct={d('lzn-campus-courtyard')}
            seasonPalette={seasonPalette}
            isRain={weather === 'RAIN'}
            anisotropy={renderConfig.anisotropy}
            detailTier={renderConfig.detailTier}
            reducedMotion={reducedMotion}
            onSelectZone={(id) => onSelect(id)}
          />

          <SurroundingLandscape
            season={season}
            palette={palette}
            seasonPalette={seasonPalette}
            isRain={weather === 'RAIN'}
            reducedMotion={reducedMotion}
          />

          <FeederRoutes
            nightFactor={palette.nightFactor}
            solarFlowKw={solarFlowKw}
            gridFlowKw={gridFlowKw}
            reducedMotion={reducedMotion}
          />

          <CampusArchitectureLayer
            season={season}
            timeOfDayMinutes={timeOfDayMinutes}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            anisotropy={renderConfig.anisotropy}
            d={d}
            selectedId={selectedId}
            onSelect={onSelect}
          />

          <EnergyInfrastructure
            parkingDimPct={d('lzn-campus-parking')}
            snowCap={seasonPalette.snowCap}
            isRain={weather === 'RAIN'}
            anisotropy={renderConfig.anisotropy}
            evHubs={evHubs}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id)}
          />

          <EvVehiclesLayer
            vehicles={evVehicles}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={onSelectVehicle}
            reducedMotion={reducedMotion}
            isStale={isTelemetryStale}
          />

          <AmbientCampusTraffic
            evVehicles={evVehicles}
            nightFactor={palette.nightFactor}
            reducedMotion={reducedMotion}
          />

          <CameraRig
            goal={cameraGoal}
            stageRect={stageRect}
            followedVehicle={followedVehicle}
            followEvActive={followEvActive}
            onUserInterrupt={onCameraUserInterrupt}
            reducedMotion={reducedMotion}
          />
          {diagSpec.useComposer && (
            <PostProcessingRig
              nightFactor={palette.nightFactor}
              msaaSamples={renderConfig.msaaSamples}
            />
          )}
          <RendererTelemetryProbe renderMode={renderConfig.modeLabel} />
          <LabelProjector labels={floatingLabels} refsMap={labelRefs} stageRect={stageRect} />
          <SceneInvalidator
            deps={[
              season,
              dayOfYear,
              timeOfDayMinutes,
              palette.skyTop,
              palette.sunIntensity,
              seasonPalette.lawnBase,
              weather,
              dimSig,
              selectedId,
              selectedVehicleId,
              solarFlowKw,
              gridFlowKw,
              evVehicles.length,
            ]}
          />
        </Canvas>
      </CanvasErrorBoundary>

      {/* Projected Floating Building & Asset Labels with Live Authoritative kW Badges */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {floatingLabels.map((lbl) => {
          const isSelected = selectedId === lbl.id;
          return (
            <button
              key={lbl.id}
              ref={(el) => {
                labelRefs.current[lbl.id] = el;
              }}
              type="button"
              onClick={() => onSelect(lbl.id)}
              style={{ opacity: 0, position: 'absolute', left: 0, top: 0 }}
              className={`eiq-campus-label-btn flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-center shadow-[0_2px_8px_rgba(20,30,22,0.22)] backdrop-blur-[8px] transition-shadow hover:shadow-md ${
                isSelected
                  ? 'border-[#145a32] bg-[#f4faf2]/92 ring-2 ring-[#1b7f37]/40'
                  : 'border-[#c8c6b8]/85 bg-[#fcfbf6]/88'
              }`}
            >
              <span className="whitespace-nowrap text-[9.5px] font-bold leading-tight text-[#1a241b] xl:text-[10.5px]">
                {lbl.name}
              </span>
              {lbl.sublabel && (
                <span className="whitespace-nowrap text-[8.5px] font-medium leading-none text-[#4c584c]">
                  {lbl.sublabel}
                </span>
              )}
              <span
                className={`mt-0.5 whitespace-nowrap rounded px-1.5 py-[1px] text-[8.5px] font-bold leading-none tabular-nums xl:text-[9px] ${BADGE_CLASSES[lbl.tone]}`}
              >
                {lbl.badge}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
