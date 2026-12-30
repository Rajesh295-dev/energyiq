import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ARCHITECTURAL_COLORS, createClockFaceTexture, createSolarPanelTexture } from '../materials';
import { computeClockHandAngles } from '../../lib/clockHands';
import { useBuildingGlb, type ArchitecturalPbrSuite } from '../lib/architecturalMaterials';

export interface BuildingLightState {
  interiorDimPct: number;
  exteriorDimPct: number;
}

interface BuildingMeshProps {
  lights: BuildingLightState;
  nightFactor: number;
  snowCap: boolean;
  selected: boolean;
  pbrSuite: ArchitecturalPbrSuite;
  onSelect: () => void;
}

interface PaneSpec {
  pos: [number, number, number];
  rotY: number;
  w: number;
  h: number;
  seed: number;
}

/**
 * Shared instanced window renderer coupled strictly to each building's OWN lighting zone.
 */
function BuildingWindowGrid({
  panes,
  interiorDimPct,
  nightFactor,
  reflectiveGlass = false,
}: {
  panes: PaneSpec[];
  interiorDimPct: number;
  nightFactor: number;
  reflectiveGlass?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const intFactor = Math.max(0, Math.min(1, interiorDimPct / 100));
  const duskGlow = Math.max(0, Math.min(1, nightFactor));

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    panes.forEach((p, i) => {
      dummy.position.set(p.pos[0], p.pos[1], p.pos[2]);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.w, p.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      if (intFactor <= 0.02) {
        color.set(ARCHITECTURAL_COLORS.glassNightOff);
      } else if (duskGlow < 0.28) {
        const s = (p.seed % 5) * 0.024;
        color.setRGB(0.11 + s, 0.20 + s, 0.29 + s * 1.25);
      } else if (intFactor <= 0.16) {
        color.set(p.seed < 20 ? '#eab86e' : '#192738');
      } else {
        const warmth = 0.72 + (p.seed / 100) * 0.28;
        const offBay = p.seed > 87;
        if (offBay) {
          color.set('#28384a');
        } else {
          const glow = Math.min(1, intFactor * (0.42 + duskGlow * 0.58));
          color.setRGB(
            Math.min(1, 0.96 * warmth * glow + 0.06),
            Math.min(1, 0.80 * warmth * glow + 0.08),
            Math.min(1, 0.50 * warmth * glow + 0.12),
          );
        }
      }
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [panes, intFactor, duskGlow]);

  // Phase B vertical-slice glazing reflects the CC0 HDRI during daytime while preserving warm dusk glow
  if (reflectiveGlass && duskGlow < 0.35) {
    return (
      <instancedMesh ref={ref} args={[undefined, undefined, panes.length]}>
        <planeGeometry args={[1, 1]} />
        <meshPhysicalMaterial
          color="#d7e4ef"
          roughness={0.07}
          metalness={0.18}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
          envMapIntensity={1.55}
        />
      </instancedMesh>
    );
  }

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, panes.length]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color="#ffffff" />
    </instancedMesh>
  );
}

export function SconceStrip({ positions, exteriorDimPct }: { positions: Array<[number, number, number]>; exteriorDimPct: number }) {
  const f = Math.max(0, Math.min(1, exteriorDimPct / 100));
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.42, 0.28, 0.22);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.count = positions.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [positions]);

  if (positions.length === 0) return null;

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={f > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#3c4248'}
        emissive={ARCHITECTURAL_COLORS.warmLamp}
        emissiveIntensity={f * 2.4}
      />
    </instancedMesh>
  );
}

function SelectionRing({ w, d, visible }: { w: number; d: number; visible: boolean }) {
  if (!visible) return null;
  const r = Math.hypot(w, d) / 2 + 1.2;
  return (
    <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[r - 0.5, r, 4]} />
      <meshBasicMaterial color={ARCHITECTURAL_COLORS.selectionAccent} transparent opacity={0.85} />
    </mesh>
  );
}

function useSharedSolarTex() {
  const tex = useMemo(() => createSolarPanelTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

function usePedimentGeometry(width: number, height: number, depth: number) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, height);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    return g;
  }, [width, height, depth]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

function useSharedClockFaceTex() {
  const tex = useMemo(() => createClockFaceTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/**
 * 1. Founders Administration Hall (bld-admin) — FRONT-CENTER at (0, 23.6)
 * Georgian brick hall with classical portico, prominent brick-and-limestone clock tower,
 * four live clock dials synchronized to authoritative campus time, octagonal belfry cupola,
 * verdigris bell spire, and flanking rooftop PV arrays.
 */
export function FoundersAdminHall({
  lights,
  nightFactor,
  snowCap,
  selected,
  pbrSuite,
  timeOfDayMinutes = 720,
  onSelect,
}: BuildingMeshProps & { timeOfDayMinutes?: number }) {
  const solarTex = useSharedSolarTex();
  const clockTex = useSharedClockFaceTex();
  const pedimentGeo = usePedimentGeometry(8.2, 2.2, 1.4);
  const glbRoot = useBuildingGlb('/assets/models/admin-hall.glb', pbrSuite, snowCap, true);
  const { hourAngleRad, minuteAngleRad } = computeClockHandAngles(timeOfDayMinutes);
  const extFactor = Math.max(0, Math.min(1, lights.exteriorDimPct / 100));
  // Dial illuminates softly at night tied to the existing exterior lighting zone (zero extra load).
  const clockGlow = nightFactor > 0.15 ? 0.15 + extFactor * nightFactor * 0.85 : 0;

  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const y of [2.5, 5.8]) {
    for (const x of [-8.8, -6.2, -3.6, 3.6, 6.2, 8.8]) {
      idx += 1;
      panes.push({ pos: [x, y, 5.24], rotY: 0, w: 1.35, h: 1.9, seed: (idx * 31) % 100 });
      idx += 1;
      panes.push({ pos: [x, y, -5.24], rotY: Math.PI, w: 1.35, h: 1.9, seed: (idx * 47) % 100 });
    }
    for (const z of [-2.6, 0, 2.6]) {
      idx += 1;
      panes.push({ pos: [11.24, y, z], rotY: Math.PI / 2, w: 1.3, h: 1.85, seed: (idx * 23) % 100 });
      panes.push({ pos: [-11.24, y, z], rotY: -Math.PI / 2, w: 1.3, h: 1.85, seed: (idx * 59) % 100 });
    }
  }
  const roofColor = snowCap ? '#dce5ee' : '#3a4652';
  const dialFaces: Array<{ pos: [number, number, number]; rotY: number }> = [
    { pos: [0, 13.35, 1.88], rotY: 0 },
    { pos: [0, 13.35, -1.88], rotY: Math.PI },
    { pos: [1.88, 13.35, 0], rotY: Math.PI / 2 },
    { pos: [-1.88, 13.35, 0], rotY: -Math.PI / 2 },
  ];

  return (
    <group position={[0, 0, 23.6]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          {/* Plinth & Front/Rear steps */}
          <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[23.6, 0.7, 11.8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestoneDark} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.25, 6.6]} receiveShadow>
            <boxGeometry args={[8.4, 0.5, 1.8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.25, -6.2]} receiveShadow>
            <boxGeometry args={[7.6, 0.5, 1.4]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.8} />
          </mesh>
          {/* Brick core */}
          <mesh position={[0, 4.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[22.4, 7.2, 10.4]} />
            <meshStandardMaterial color="#8f4f3e" roughness={0.88} />
          </mesh>
          {/* Limestone cornice */}
          <mesh position={[0, 7.95, 0]} castShadow>
            <boxGeometry args={[23.2, 0.52, 11.2]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
          </mesh>
          {/* Pitched slate gable roof */}
          <mesh position={[0, 9.6, 0]} castShadow>
            <boxGeometry args={[22.6, 2.8, 10.6]} />
            <meshStandardMaterial color={roofColor} roughness={0.82} />
          </mesh>
          {/* Sloped rooftop Solar PV arrays flanking the central clock tower */}
          {[-7.2, 7.2].map((px) => (
            <mesh key={px} position={[px, 11.12, 1.8]} rotation={[0.24, 0, 0]} castShadow>
              <boxGeometry args={[7.4, 0.14, 3.6]} />
              <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.28} metalness={0.5} />
            </mesh>
          ))}
          {/* South-facing Classical Portico with white columns & triangular pediment */}
          {[-2.8, -1.0, 1.0, 2.8].map((x) => (
            <mesh key={x} position={[x, 3.9, 6.3]} castShadow>
              <cylinderGeometry args={[0.28, 0.34, 6.8, 12]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.72} />
            </mesh>
          ))}
          <mesh position={[0, 7.6, 6.1]} castShadow>
            <boxGeometry args={[7.8, 0.65, 2.2]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
          </mesh>
          <mesh geometry={pedimentGeo} position={[0, 7.9, 6.3]} castShadow>
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
          </mesh>

          <group name="admin-clock-tower-fallback">
            <mesh position={[0, 11.15, 0]} castShadow receiveShadow>
              <boxGeometry args={[4.1, 1.8, 4.1]} />
              <meshStandardMaterial color="#8f4f3e" roughness={0.88} />
            </mesh>
            <mesh position={[0, 10.65, 0]} castShadow>
              <boxGeometry args={[4.45, 0.3, 4.45]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
            </mesh>
            <mesh position={[0, 12.02, 0]} castShadow>
              <boxGeometry args={[4.55, 0.36, 4.55]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
            </mesh>
            <mesh position={[0, 13.35, 0]} castShadow receiveShadow>
              <boxGeometry args={[3.72, 2.48, 3.72]} />
              <meshStandardMaterial color="#eee6d8" roughness={0.72} />
            </mesh>
            {[[-1.78, -1.78], [1.78, -1.78], [-1.78, 1.78], [1.78, 1.78]].map(([cx, cz], i) => (
              <mesh key={i} position={[cx, 13.35, cz]} castShadow>
                <boxGeometry args={[0.38, 2.52, 0.38]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestoneDark} roughness={0.74} />
              </mesh>
            ))}
            <mesh position={[0, 14.72, 0]} castShadow>
              <boxGeometry args={[4.3, 0.34, 4.3]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.72} />
            </mesh>
            <mesh position={[0, 15.62, 0]} castShadow>
              <cylinderGeometry args={[1.34, 1.44, 1.52, 8]} />
              <meshStandardMaterial color="#2f3a42" roughness={0.78} />
            </mesh>
            {Array.from({ length: 8 }).map((_, idxB) => {
              const ang = (idxB / 8) * Math.PI * 2 + Math.PI / 8;
              return (
                <mesh
                  key={idxB}
                  position={[Math.cos(ang) * 1.42, 15.62, Math.sin(ang) * 1.42]}
                  castShadow
                >
                  <cylinderGeometry args={[0.11, 0.13, 1.58, 8]} />
                  <meshStandardMaterial color="#f0e9db" roughness={0.7} />
                </mesh>
              );
            })}
            <mesh position={[0, 16.46, 0]} castShadow>
              <cylinderGeometry args={[1.68, 1.62, 0.28, 8]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.7} />
            </mesh>
            <mesh position={[0, 17.85, 0]} castShadow>
              <coneGeometry args={[1.5, 2.58, 8]} />
              <meshStandardMaterial color={snowCap ? '#dfe8f0' : '#40606b'} roughness={0.48} metalness={0.38} />
            </mesh>
            <mesh position={[0, 19.32, 0]}>
              <cylinderGeometry args={[0.04, 0.055, 0.58, 8]} />
              <meshStandardMaterial color="#d2ab58" roughness={0.3} metalness={0.7} />
            </mesh>
            <mesh position={[0, 19.62, 0]}>
              <sphereGeometry args={[0.13, 10, 10]} />
              <meshStandardMaterial color="#e0b963" roughness={0.3} metalness={0.72} />
            </mesh>
          </group>
        </>
      )}

      {/* Four synchronized live clock faces with crisp dial ticks, brass bezels, and live hands */}
      <group name="admin-clock-tower">
        {dialFaces.map((df, i) => (
          <group key={i} position={df.pos} rotation={[0, df.rotY, 0]}>
            <mesh position={[0, 0, -0.02]}>
              <ringGeometry args={[1.0, 1.15, 28]} />
              <meshStandardMaterial color="#b08b46" roughness={0.42} metalness={0.55} />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <circleGeometry args={[1.02, 28]} />
              <meshStandardMaterial
                map={clockTex}
                color="#fbf7ee"
                emissive="#f5d48f"
                emissiveMap={clockTex}
                emissiveIntensity={clockGlow}
                roughness={0.55}
              />
            </mesh>
            <group name={`clock-hour-hand-${i}`} position={[0, 0, 0.04]} rotation={[0, 0, hourAngleRad]}>
              <mesh position={[0, 0.25, 0]}>
                <boxGeometry args={[0.1, 0.56, 0.03]} />
                <meshBasicMaterial color="#181c20" />
              </mesh>
            </group>
            <group name={`clock-minute-hand-${i}`} position={[0, 0, 0.06]} rotation={[0, 0, minuteAngleRad]}>
              <mesh position={[0, 0.36, 0]}>
                <boxGeometry args={[0.065, 0.78, 0.03]} />
                <meshBasicMaterial color="#181c20" />
              </mesh>
            </group>
            <mesh position={[0, 0, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.075, 0.075, 0.04, 12]} />
              <meshStandardMaterial color="#c99f4f" roughness={0.35} metalness={0.65} />
            </mesh>
          </group>
        ))}
      </group>

      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} reflectiveGlass />
      <SconceStrip positions={[[-4.6, 3.1, 5.45], [4.6, 3.1, 5.45], [-9.2, 7.2, 5.45], [9.2, 7.2, 5.45]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={24} d={13} visible={selected} />
    </group>
  );
}

/**
 * 2. Curie Science & Mathematics Complex (bld-science) — UPPER-WEST at (-38, -23)
 * Twin precast/glass wings, glazed skybridge, fume exhausts, and rooftop PV arrays.
 */
export function CurieScienceComplex({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const solarTex = useSharedSolarTex();
  const glbRoot = useBuildingGlb('/assets/models/science-complex.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const wingX of [-8.8, 8.8]) {
    for (const y of [2.6, 6.0, 9.4]) {
      for (const z of [-6.0, -3.0, 0, 3.0, 6.0]) {
        idx += 1;
        panes.push({ pos: [wingX + 5.24, y, z], rotY: Math.PI / 2, w: 2.0, h: 2.0, seed: (idx * 29) % 100 });
        panes.push({ pos: [wingX - 5.24, y, z], rotY: -Math.PI / 2, w: 2.0, h: 2.0, seed: (idx * 43) % 100 });
      }
      for (const x of [-3.0, 0, 3.0]) {
        idx += 1;
        panes.push({ pos: [wingX + x, y, 8.24], rotY: 0, w: 2.0, h: 2.0, seed: (idx * 17) % 100 });
        panes.push({ pos: [wingX + x, y, -8.24], rotY: Math.PI, w: 2.0, h: 2.0, seed: (idx * 53) % 100 });
      }
    }
  }
  const intFactor = Math.max(0, Math.min(1, lights.interiorDimPct / 100));

  return (
    <group position={[-38, 0, -23]} scale={[0.84, 0.88, 0.84]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          {[-8.8, 8.8].map((wx) => (
            <group key={wx} position={[wx, 0, 0]}>
              <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
                <boxGeometry args={[11.2, 0.7, 17.2]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.concreteDark} roughness={0.85} />
              </mesh>
              <mesh position={[0, 5.9, 0]} castShadow receiveShadow>
                <boxGeometry args={[10.4, 10.6, 16.4]} />
                <meshStandardMaterial color="#d9dedf" roughness={0.72} />
              </mesh>
              <mesh position={[0, 11.4, 0]} castShadow>
                <boxGeometry args={[10.8, 0.5, 16.8]} />
                <meshStandardMaterial color={snowCap ? '#dfe7ef' : '#53626e'} roughness={0.65} />
              </mesh>
              {[-3.2, 1.8].map((pz) => (
                <mesh key={pz} position={[0, 11.82, pz]} rotation={[-0.22, 0, 0]} castShadow>
                  <boxGeometry args={[7.8, 0.14, 3.6]} />
                  <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.28} metalness={0.5} />
                </mesh>
              ))}
              {[-2.2, 2.2].map((sx) => (
                <mesh key={sx} position={[sx, 12.6, -5.8]} castShadow>
                  <cylinderGeometry args={[0.38, 0.45, 1.8, 10]} />
                  <meshStandardMaterial color="#8f9aa3" roughness={0.5} metalness={0.45} />
                </mesh>
              ))}
            </group>
          ))}
          <mesh position={[0, 9.2, 0]}>
            <boxGeometry args={[7.8, 0.4, 5.6]} />
            <meshStandardMaterial color={snowCap ? '#e0e9f2' : '#2d3944'} roughness={0.55} />
          </mesh>
        </>
      )}
      <mesh position={[0, 7.2, 0]} castShadow>
        <boxGeometry args={[7.4, 3.6, 5.2]} />
        <meshStandardMaterial
          color={intFactor > 0.1 && nightFactor > 0.28 ? '#e6c996' : '#4a708c'}
          emissive={ARCHITECTURAL_COLORS.warmWindow}
          emissiveIntensity={nightFactor > 0.28 ? intFactor * nightFactor * 0.8 : 0}
          roughness={0.2}
          metalness={0.4}
        />
      </mesh>
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-8.8, 10.6, 8.4], [8.8, 10.6, 8.4], [0, 5.0, 2.75]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={28} d={18} visible={selected} />
    </group>
  );
}

/**
 * 3. Advanced Materials Research Lab (bld-research-lab) — NORTH-CENTER at (4, -39)
 * Modern horizontal lab with sawtooth clerestory northlight roof & rooftop PV arrays.
 */
export function MaterialsResearchLab({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const solarTex = useSharedSolarTex();
  const glbRoot = useBuildingGlb('/assets/models/research-lab.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const y of [2.5, 5.6]) {
    for (const x of [-10, -6, -2, 2, 6, 10]) {
      idx += 1;
      panes.push({ pos: [x, y, 8.54], rotY: 0, w: 3.1, h: 1.45, seed: (idx * 37) % 100 });
      panes.push({ pos: [x, y, -8.54], rotY: Math.PI, w: 3.1, h: 1.45, seed: (idx * 61) % 100 });
    }
  }
  const intFactor = Math.max(0, Math.min(1, lights.interiorDimPct / 100));

  return (
    <group position={[4, 0, -42.5]} scale={[0.84, 0.9, 0.84]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[28.4, 0.7, 18.2]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.concreteDark} roughness={0.86} />
          </mesh>
          <mesh position={[0, 4.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[26.8, 7.6, 17.0]} />
            <meshStandardMaterial color="#b4bbc1" roughness={0.78} />
          </mesh>
          <mesh position={[0, 8.2, 0]} castShadow>
            <boxGeometry args={[27.2, 0.55, 17.4]} />
            <meshStandardMaterial color="#313c47" roughness={0.5} metalness={0.4} />
          </mesh>
          {[-8.2, 0, 8.2].map((bx) => (
            <group key={bx} position={[bx, 9.6, 0]}>
              <mesh rotation={[0, 0, -0.24]} castShadow>
                <boxGeometry args={[7.4, 0.45, 16.0]} />
                <meshStandardMaterial color={snowCap ? '#dee7f0' : '#4a5661'} roughness={0.65} />
              </mesh>
              <mesh position={[-0.2, 0.34, 0]} rotation={[0, 0, -0.24]}>
                <boxGeometry args={[6.4, 0.12, 12.6]} />
                <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.3} metalness={0.5} />
              </mesh>
            </group>
          ))}
        </>
      )}
      {[-8.2, 0, 8.2].map((bx) => (
        <mesh key={bx} position={[bx + 3.35, 9.3, 0]}>
          <boxGeometry args={[0.25, 2.0, 15.6]} />
          <meshStandardMaterial
            color={intFactor > 0.1 && nightFactor > 0.28 ? '#e5c690' : '#446885'}
            emissive={ARCHITECTURAL_COLORS.warmWindow}
            emissiveIntensity={nightFactor > 0.28 ? intFactor * nightFactor * 0.75 : 0}
          />
        </mesh>
      ))}
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-10, 7.6, 8.7], [0, 7.6, 8.7], [10, 7.6, 8.7]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={29} d={18} visible={selected} />
    </group>
  );
}

/**
 * 4. Central Knowledge Library (bld-library) — DEAD-CENTER behind Quad at (0, -14)
 * Iconic limestone rotunda with ribbed blue-grey dome and grand south-facing colonnaded portico.
 */
export function CentralLibrary({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const pedimentGeo = usePedimentGeometry(9.2, 2.4, 1.8);
  const glbRoot = useBuildingGlb('/assets/models/library.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const y of [2.6, 5.9]) {
    for (const z of [-6.0, -3.0, 0, 3.0, 6.0]) {
      idx += 1;
      panes.push({ pos: [-9.04, y, z], rotY: -Math.PI / 2, w: 1.85, h: 2.3, seed: (idx * 27) % 100 });
      panes.push({ pos: [9.04, y, z], rotY: Math.PI / 2, w: 1.85, h: 2.3, seed: (idx * 41) % 100 });
    }
    for (const x of [-5.5, 5.5]) {
      idx += 1;
      panes.push({ pos: [x, y, 8.54], rotY: 0, w: 1.8, h: 2.2, seed: (idx * 19) % 100 });
    }
    for (const x of [-5.5, -2.5, 2.5, 5.5]) {
      idx += 1;
      panes.push({ pos: [x, y, -8.54], rotY: Math.PI, w: 1.8, h: 2.2, seed: (idx * 33) % 100 });
    }
  }
  const intFactor = Math.max(0, Math.min(1, lights.interiorDimPct / 100));

  return (
    <group position={[0, 0, -22.8]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
            <boxGeometry args={[19.8, 0.8, 18.8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestoneDark} roughness={0.8} />
          </mesh>
          <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[18.0, 7.6, 17.0]} />
            <meshStandardMaterial color="#e0d6c5" roughness={0.78} />
          </mesh>
          <mesh position={[0, 8.5, 0]} castShadow>
            <boxGeometry args={[18.8, 0.55, 17.8]} />
            <meshStandardMaterial color={snowCap ? '#dfe8f1' : '#c9beab'} roughness={0.74} />
          </mesh>
          {[-3.4, -1.7, 0, 1.7, 3.4].map((x) => (
            <mesh key={x} position={[x, 4.1, 10.2]} castShadow>
              <cylinderGeometry args={[0.32, 0.38, 7.2, 12]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.72} />
            </mesh>
          ))}
          <mesh position={[0, 7.9, 9.8]} castShadow>
            <boxGeometry args={[8.8, 0.72, 2.8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
          </mesh>
          <mesh geometry={pedimentGeo} position={[0, 8.24, 10.1]} castShadow>
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
          </mesh>
          <mesh position={[0, 0.25, 11.4]} receiveShadow>
            <boxGeometry args={[9.4, 0.5, 2.4]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.82} />
          </mesh>
          <mesh position={[0, 10.6, 0]} castShadow>
            <cylinderGeometry args={[6.4, 6.7, 3.8, 28]} />
            <meshStandardMaterial color="#d8cfbe" roughness={0.72} />
          </mesh>
          <mesh position={[0, 12.5, 0]} castShadow>
            <sphereGeometry args={[6.0, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial
              color={snowCap ? '#e3ebf3' : '#586d80'}
              roughness={0.44}
              metalness={0.38}
            />
          </mesh>
        </>
      )}
      <mesh position={[0, 11.1, 0]}>
        <cylinderGeometry args={[6.48, 6.48, 1.5, 28]} />
        <meshStandardMaterial
          color={intFactor > 0.1 && nightFactor > 0.25 ? '#f1d49c' : '#4a6f8b'}
          emissive={ARCHITECTURAL_COLORS.warmWindow}
          emissiveIntensity={nightFactor > 0.25 ? intFactor * nightFactor * 1.15 : 0}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[0, 18.8, 0]}>
        <cylinderGeometry args={[1.1, 1.2, 1.4, 12]} />
        <meshStandardMaterial
          color="#f7dfb0"
          emissive={ARCHITECTURAL_COLORS.warmLamp}
          emissiveIntensity={intFactor * nightFactor * 1.8}
        />
      </mesh>
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-5.8, 3.5, 8.75], [5.8, 3.5, 8.75], [-6.5, 7.6, 8.75], [6.5, 7.6, 8.75]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={20} d={22} visible={selected} />
    </group>
  );
}

/**
 * 5. Residence Hall North (bld-north-residence) — FAR NW at (-22, -41)
 */
export function NorthResidenceHall({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const solarTex = useSharedSolarTex();
  const glbRoot = useBuildingGlb('/assets/models/residence-north.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const y of [2.4, 5.4, 8.4]) {
    for (const x of [-8.0, -5.0, -2.0, 1.0, 4.0, 7.0]) {
      idx += 1;
      panes.push({ pos: [x, y, 5.54], rotY: 0, w: 1.35, h: 1.65, seed: (idx * 37) % 100 });
      panes.push({ pos: [x, y, -5.54], rotY: Math.PI, w: 1.35, h: 1.65, seed: (idx * 23) % 100 });
    }
  }
  const roof = snowCap ? '#dde6f0' : '#4a4a50';

  return (
    <group position={[-22, 0, -41]} scale={[0.88, 0.86, 0.84]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          <mesh position={[0, 5.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[20.0, 10.2, 11.0]} />
            <meshStandardMaterial color="#a66c55" roughness={0.86} />
          </mesh>
          <mesh position={[0, 10.4, 0]} castShadow>
            <boxGeometry args={[20.8, 0.5, 11.8]} />
            <meshStandardMaterial color={snowCap ? '#dfe8f2' : '#434348'} roughness={0.8} />
          </mesh>
          <mesh position={[0, 11.9, 0]} castShadow>
            <boxGeometry args={[19.8, 2.5, 10.6]} />
            <meshStandardMaterial color={roof} roughness={0.84} />
          </mesh>
          <mesh position={[0, 13.3, 1.8]} rotation={[0.2, 0, 0]} castShadow>
            <boxGeometry args={[15.0, 0.14, 3.8]} />
            <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.3} metalness={0.5} />
          </mesh>
        </>
      )}
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-6.0, 2.2, 5.75], [0, 2.2, 5.75], [6.0, 2.2, 5.75]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={21} d={12} visible={selected} />
    </group>
  );
}

/**
 * 6. Residence Hall South (bld-south-residence) — FAR NE at (30, -37), north of Sports Center
 */
export function SouthResidenceHall({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const solarTex = useSharedSolarTex();
  const glbRoot = useBuildingGlb('/assets/models/residence-south.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const y of [2.4, 5.4, 8.2]) {
    for (const x of [-9.0, -6.0, -3.0, 0, 3.0, 6.0, 9.0]) {
      idx += 1;
      panes.push({ pos: [x, y, 5.54], rotY: 0, w: 1.4, h: 1.6, seed: (idx * 29) % 100 });
      panes.push({ pos: [x, y, -5.54], rotY: Math.PI, w: 1.4, h: 1.6, seed: (idx * 47) % 100 });
    }
  }
  const roof = snowCap ? '#dde6ef' : '#584b47';

  return (
    <group position={[30, 0, -37]} scale={[0.84, 0.86, 0.84]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          <mesh position={[0, 4.9, 0]} castShadow receiveShadow>
            <boxGeometry args={[22.0, 9.8, 11.0]} />
            <meshStandardMaterial color="#a96b52" roughness={0.85} />
          </mesh>
          <mesh position={[0, 10.6, 0]} castShadow>
            <boxGeometry args={[22.8, 2.2, 11.8]} />
            <meshStandardMaterial color={roof} roughness={0.82} />
          </mesh>
          <mesh position={[0, 11.85, 1.8]} rotation={[0.22, 0, 0]} castShadow>
            <boxGeometry args={[16.2, 0.14, 3.6]} />
            <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.3} metalness={0.5} />
          </mesh>
        </>
      )}
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-7.5, 2.4, 5.75], [0, 2.4, 5.75], [7.5, 2.4, 5.75]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={23} d={12} visible={selected} />
    </group>
  );
}

/**
 * 7. Sports & Recreation Center + Gymnasium (bld-sports-center) — MID-EAST at (35, -11)
 * Sweeping barrel-vault steel roof topped with curved solar PV arrays, glazed SW facade facing Quad & EV Hub B.
 */
export function SportsRecCenter({ lights, nightFactor, snowCap, selected, pbrSuite, onSelect }: BuildingMeshProps) {
  const solarTex = useSharedSolarTex();
  const glbRoot = useBuildingGlb('/assets/models/sports-center.glb', pbrSuite, snowCap);
  const panes: PaneSpec[] = [];
  let idx = 0;
  for (const x of [-10.0, -6.0, -2.0, 2.0, 6.0, 10.0]) {
    idx += 1;
    panes.push({ pos: [x, 4.6, 9.04], rotY: 0, w: 2.8, h: 3.6, seed: (idx * 31) % 100 });
    panes.push({ pos: [x, 4.6, -9.04], rotY: Math.PI, w: 2.8, h: 3.6, seed: (idx * 43) % 100 });
  }
  const intFactor = Math.max(0, Math.min(1, lights.interiorDimPct / 100));

  return (
    <group position={[35, 0, -11]} scale={[0.86, 0.88, 0.84]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {glbRoot ? (
        <primitive object={glbRoot} />
      ) : (
        <>
          <mesh position={[0, 4.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[26.0, 8.4, 18.0]} />
            <meshStandardMaterial color="#cfd5d9" roughness={0.68} />
          </mesh>
          <mesh position={[0, 1.35, 0]} castShadow>
            <boxGeometry args={[26.4, 2.7, 18.4]} />
            <meshStandardMaterial color="#2f5f59" roughness={0.78} />
          </mesh>
          <mesh position={[0, 8.2, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.44, 1, 1]} castShadow>
            <cylinderGeometry args={[9.4, 9.4, 26.8, 24, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color={snowCap ? '#e1eaf2' : '#6c7e8f'} roughness={0.44} metalness={0.35} />
          </mesh>
          {[-3.2, 0, 3.2].map((zOff) => {
            const yCrown = 8.2 + Math.sqrt(Math.max(0, 9.4 * 9.4 - zOff * zOff)) * 0.44 + 0.14;
            return (
              <mesh
                key={zOff}
                position={[0, yCrown, zOff]}
                rotation={[zOff * 0.052, 0, 0]}
                castShadow
              >
                <boxGeometry args={[21.5, 0.16, 2.6]} />
                <meshStandardMaterial map={solarTex} color={snowCap ? '#d2dee9' : '#ffffff'} roughness={0.28} metalness={0.55} />
              </mesh>
            );
          })}
        </>
      )}
      <mesh position={[-13.8, 2.6, 0]} castShadow>
        <boxGeometry args={[2.2, 5.2, 8.4]} />
        <meshStandardMaterial
          color={intFactor > 0.1 && nightFactor > 0.25 ? '#ecd19c' : '#3e627d'}
          emissive={ARCHITECTURAL_COLORS.warmWindow}
          emissiveIntensity={nightFactor > 0.25 ? intFactor * nightFactor * 0.95 : 0}
          roughness={0.2}
        />
      </mesh>
      <BuildingWindowGrid panes={panes} interiorDimPct={lights.interiorDimPct} nightFactor={nightFactor} />
      <SconceStrip positions={[[-9.0, 7.6, 9.25], [0, 7.6, 9.25], [9.0, 7.6, 9.25]]} exteriorDimPct={lights.exteriorDimPct} />
      <SelectionRing w={28} d={20} visible={selected} />
    </group>
  );
}
