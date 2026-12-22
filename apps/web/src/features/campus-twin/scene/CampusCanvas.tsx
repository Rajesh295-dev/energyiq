import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Season, WeatherCondition } from '../../../types/api';
import type { AtmospherePalette } from '../environment/types';
import type { SeasonVisualPalette } from '../environment/seasons';
import { CameraRig, type CameraGoal } from './CameraRig';
import { CampusGrounds } from './CampusGrounds';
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
import { FeederRoutes } from './FeederRoutes';
import { WeatherEffects } from './WeatherEffects';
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
  floatingLabels: FloatingAssetLabel[];
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId | null) => void;
  cameraGoal: CameraGoal | null;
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

function SkyDome({ palette }: { palette: AtmospherePalette }) {
  const uniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(palette.skyTop) },
      horizonColor: { value: new THREE.Color(palette.skyHorizon) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    uniforms.topColor.value.set(palette.skyTop);
    uniforms.horizonColor.value.set(palette.skyHorizon);
  }, [palette.skyTop, palette.skyHorizon, uniforms]);

  return (
    <mesh name="sky-dome" scale={[-1, 1, 1]}>
      <sphereGeometry args={[280, 24, 16]} />
      <shaderMaterial
        side={THREE.FrontSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec3 vWorldPos;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPos = worldPos.xyz;
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `}
        fragmentShader={`
          uniform vec3 topColor;
          uniform vec3 horizonColor;
          varying vec3 vWorldPos;
          void main() {
            float h = clamp(normalize(vWorldPos).y * 1.65, 0.0, 1.0);
            vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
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
      const r = 240;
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
}: {
  labels: FloatingAssetLabel[];
  refsMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
}) {
  const { camera, size } = useThree();
  const vecRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const vec = vecRef.current;
    for (const lbl of labels) {
      const el = refsMap.current[lbl.id];
      if (!el) continue;
      vec.set(lbl.anchor[0], lbl.anchor[1], lbl.anchor[2]);
      vec.project(camera);
      const visible = vec.z >= -1 && vec.z <= 1;
      const x = (vec.x * 0.5 + 0.5) * size.width;
      const y = (-vec.y * 0.5 + 0.5) * size.height;
      const inBounds = visible && x > 18 && x < size.width - 18 && y > 18 && y < size.height - 18;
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

const BADGE_CLASSES: Record<FloatingAssetLabel['tone'], string> = {
  green: 'bg-[#1f7d3a] text-white',
  violet: 'bg-[#7c4dff] text-white',
  amber: 'bg-[#c97a19] text-white',
  neutral: 'bg-[#e8e7df] text-[#1d271e] border border-[#c6c8bc]',
};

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
  floatingLabels,
  selectedId,
  onSelect,
  cameraGoal,
  reducedMotion,
  onWebGLFailure,
}: CampusCanvasProps) {
  const [shadowMapSize] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048,
  );
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dimSig = Object.entries(zoneDims)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(',');

  const d = (id: string) => zoneDims[id] ?? 0;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <CanvasErrorBoundary onError={onWebGLFailure}>
        <Canvas
          frameloop="demand"
          dpr={[1, 2]}
          shadows
          style={{ width: '100%', height: '100%', display: 'block' }}
          camera={{ fov: 40, near: 0.5, far: 580, position: [0, 90, 120] }}
          gl={{ antialias: true, powerPreference: 'default', preserveDrawingBuffer: false }}
          onPointerMissed={() => onSelect('overview')}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.08;
            gl.domElement.addEventListener(
              'webglcontextlost',
              (e) => {
                e.preventDefault();
                onWebGLFailure();
              },
              { once: true },
            );
          }}
          role="img"
          aria-label="Interactive 3D digital twin of fictional Gautam University full campus"
          className="block h-full w-full touch-none"
        >
          <color attach="background" args={[palette.skyHorizon]} />
          <fog attach="fog" args={[palette.fogColor, palette.fogNear, palette.fogFar]} />

          <SkyDome palette={palette} />
          <StaticStars visible={palette.nightFactor > 0.35 && weather === 'CLEAR'} />
          <WeatherEffects weather={weather} nightFactor={palette.nightFactor} reducedMotion={reducedMotion} />

          {weather === 'CLEAR' && (
            <mesh position={[palette.sunPosition[0] * 1.6, palette.sunPosition[1] * 1.6, palette.sunPosition[2] * 1.6]}>
              <sphereGeometry args={[palette.isNight ? 4.2 : 5.4, 16, 16]} />
              <meshBasicMaterial color={palette.isNight ? '#dce6f7' : '#fff6de'} />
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
            shadow-camera-left={-95}
            shadow-camera-right={95}
            shadow-camera-top={95}
            shadow-camera-bottom={-95}
            shadow-camera-near={10}
            shadow-camera-far={280}
            shadow-bias={-0.0005}
            shadow-normalBias={0.05}
          />

          <CampusGrounds
            season={season}
            dayOfYear={dayOfYear}
            streetDimPct={d('lzn-campus-streets')}
            pathwayDimPct={d('lzn-campus-pathways')}
            courtyardDimPct={d('lzn-campus-courtyard')}
            seasonPalette={seasonPalette}
            isRain={weather === 'RAIN'}
            reducedMotion={reducedMotion}
            onSelectZone={(id) => onSelect(id)}
          />

          <FeederRoutes
            nightFactor={palette.nightFactor}
            solarFlowKw={solarFlowKw}
            gridFlowKw={gridFlowKw}
            reducedMotion={reducedMotion}
          />

          <GautamEntrance
            streetDimPct={d('lzn-campus-streets')}
            season={season}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'entrance'}
            onSelect={() => onSelect('entrance')}
          />

          <RamanEngineeringHall
            interiorDimPct={d('lzn-eng-interior')}
            exteriorDimPct={d('lzn-eng-exterior')}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            position={[-44, 0, 1]}
            rotation={[0, 0.22, 0]}
            scale={[0.72, 0.86, 0.82]}
            selectedAssetId={selectedId}
            onSelectBuilding={() => onSelect('bld-engineering')}
            onSelectSolar={() => onSelect('solar-eng-roof')}
          />
          <FoundersAdminHall
            lights={{ interiorDimPct: d('lzn-adm-interior'), exteriorDimPct: d('lzn-adm-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-admin'}
            timeOfDayMinutes={timeOfDayMinutes}
            onSelect={() => onSelect('bld-admin')}
          />
          <CurieScienceComplex
            lights={{ interiorDimPct: d('lzn-sci-interior'), exteriorDimPct: d('lzn-sci-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-science'}
            onSelect={() => onSelect('bld-science')}
          />
          <MaterialsResearchLab
            lights={{ interiorDimPct: d('lzn-res-lab-interior'), exteriorDimPct: d('lzn-res-lab-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-research-lab'}
            onSelect={() => onSelect('bld-research-lab')}
          />
          <CentralLibrary
            lights={{ interiorDimPct: d('lzn-lib-interior'), exteriorDimPct: d('lzn-lib-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-library'}
            onSelect={() => onSelect('bld-library')}
          />
          <NorthResidenceHall
            lights={{ interiorDimPct: d('lzn-nres-interior'), exteriorDimPct: d('lzn-nres-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-north-residence'}
            onSelect={() => onSelect('bld-north-residence')}
          />
          <SouthResidenceHall
            lights={{ interiorDimPct: d('lzn-sres-interior'), exteriorDimPct: d('lzn-sres-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-south-residence'}
            onSelect={() => onSelect('bld-south-residence')}
          />
          <SportsRecCenter
            lights={{ interiorDimPct: d('lzn-sports-interior'), exteriorDimPct: d('lzn-sports-exterior') }}
            nightFactor={palette.nightFactor}
            snowCap={seasonPalette.snowCap}
            selected={selectedId === 'bld-sports-center'}
            onSelect={() => onSelect('bld-sports-center')}
          />

          <EnergyInfrastructure
            parkingDimPct={d('lzn-campus-parking')}
            snowCap={seasonPalette.snowCap}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id)}
          />

          <CameraRig goal={cameraGoal} reducedMotion={reducedMotion} />
          <LabelProjector labels={floatingLabels} refsMap={labelRefs} />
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
              solarFlowKw,
              gridFlowKw,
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
              className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-center shadow-[0_2px_8px_rgba(20,30,22,0.22)] transition-shadow hover:shadow-md ${
                isSelected
                  ? 'border-[#145a32] bg-[#f4faf2] ring-2 ring-[#1b7f37]/40'
                  : 'border-[#c8c6b8] bg-[#fcfbf6]/95'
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
