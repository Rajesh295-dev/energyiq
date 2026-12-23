import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  ARCHITECTURAL_COLORS,
  createBrickTexture,
  createSignTexture,
  createSolarPanelTexture,
} from './materials';
import { useBuildingGlb, type ArchitecturalPbrSuite } from './lib/architecturalMaterials';
import { SconceStrip } from './buildings/CampusBuildings';

interface RamanEngineeringHallProps {
  interiorDimPct: number;
  exteriorDimPct: number;
  nightFactor: number;
  snowCap?: boolean;
  pbrSuite: ArchitecturalPbrSuite;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  selectedAssetId: string | null;
  onSelectBuilding: () => void;
  onSelectSolar: () => void;
}

interface WindowSpec {
  pos: [number, number, number];
  rotY: number;
  w: number;
  h: number;
  seed: number;
}

/**
 * Representative academic building: Raman Engineering Hall (bld-engineering, 850 kW rated).
 * Multi-floor limestone/brick facade, recessed double-height glazed entrance with cantilever canopy,
 * vertical brise-soleil fins, InstancedMesh individual windows coupled strictly to lzn-eng-interior,
 * cornice sconces coupled to lzn-eng-exterior, atrium skylight, mechanical penthouse,
 * and south-tilted rooftop Solar PV Array (solar-eng-roof, 650 kW context).
 */
export function RamanEngineeringHall({
  interiorDimPct,
  exteriorDimPct,
  nightFactor,
  snowCap = false,
  pbrSuite,
  position = [0, 0, -32],
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  selectedAssetId,
  onSelectBuilding,
  onSelectSolar,
}: RamanEngineeringHallProps) {
  const intFactor = Math.max(0, Math.min(1, interiorDimPct / 100));
  const extFactor = Math.max(0, Math.min(1, exteriorDimPct / 100));
  const duskGlow = Math.max(0, Math.min(1, nightFactor));
  const glbRoot = useBuildingGlb('/assets/models/engineering-hall.glb', pbrSuite, snowCap);

  const brickTex = useMemo(() => createBrickTexture(), []);
  const solarTex = useMemo(() => createSolarPanelTexture(), []);
  const signTex = useMemo(
    () =>
      createSignTexture('RAMAN ENGINEERING HALL', '', {
        bg: '#262f37',
        fg: '#f6efe0',
        accent: '#d4b276',
        width: 1024,
        height: 140,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      brickTex.dispose();
      solarTex.dispose();
      signTex.dispose();
    };
  }, [brickTex, solarTex, signTex]);

  // Individual multi-floor window specs across all 4 facades (excluding central atrium void)
  const windows = useMemo<WindowSpec[]>(() => {
    const list: WindowSpec[] = [];
    const floorsY = [2.95, 6.75, 10.55];
    let idx = 0;

    // South facade (front) & North facade (rear) wings
    const wingXs = [-16.5, -14.1, -11.7, -9.3, -7.2, 7.2, 9.3, 11.7, 14.1, 16.5];
    for (const y of floorsY) {
      for (const x of wingXs) {
        idx += 1;
        list.push({ pos: [x, y, 8.54], rotY: 0, w: 1.55, h: 2.05, seed: (idx * 37) % 100 });
        idx += 1;
        list.push({ pos: [x, y, -8.54], rotY: Math.PI, w: 1.55, h: 2.05, seed: (idx * 53) % 100 });
      }
      // North rear central bays
      for (const x of [-4.2, -1.4, 1.4, 4.2]) {
        idx += 1;
        list.push({ pos: [x, y, -8.54], rotY: Math.PI, w: 1.8, h: 2.05, seed: (idx * 29) % 100 });
      }
      // Third-floor south bridge windows above double-height atrium
      if (y > 9) {
        for (const x of [-4.2, -1.4, 1.4, 4.2]) {
          idx += 1;
          list.push({ pos: [x, y, 8.54], rotY: 0, w: 1.85, h: 2.05, seed: (idx * 41) % 100 });
        }
      }
    }

    // East & West gable elevations
    const sideZs = [-5.8, -3.0, 0.0, 3.0, 5.8];
    for (const y of floorsY) {
      for (const z of sideZs) {
        idx += 1;
        list.push({ pos: [19.04, y, z], rotY: Math.PI / 2, w: 1.6, h: 2.05, seed: (idx * 19) % 100 });
        idx += 1;
        list.push({ pos: [-19.04, y, z], rotY: -Math.PI / 2, w: 1.6, h: 2.05, seed: (idx * 47) % 100 });
      }
    }
    return list;
  }, []);

  const windowMeshRef = useRef<THREE.InstancedMesh>(null);
  const frameMeshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const winMesh = windowMeshRef.current;
    const frmMesh = frameMeshRef.current;
    if (!winMesh || !frmMesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    windows.forEach((spec, i) => {
      dummy.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      dummy.rotation.set(0, spec.rotY, 0);
      dummy.scale.set(spec.w, spec.h, 1);
      dummy.updateMatrix();
      winMesh.setMatrixAt(i, dummy.matrix);

      // Slightly proud mullion backing frame
      dummy.scale.set(spec.w + 0.16, spec.h + 0.16, 1);
      const offset = 0.04;
      dummy.position.set(
        spec.pos[0] - Math.sin(spec.rotY) * offset,
        spec.pos[1],
        spec.pos[2] - Math.cos(spec.rotY) * offset,
      );
      dummy.updateMatrix();
      frmMesh.setMatrixAt(i, dummy.matrix);

      // Deterministic per-window glass appearance: cool tinted glazing by day, warm occupancy glow at dusk/night
      if (intFactor <= 0.02) {
        color.set(ARCHITECTURAL_COLORS.glassNightOff);
      } else if (duskGlow < 0.28) {
        // Bright daylight: deep recessed architectural sky-tinted glazing
        const shade = (spec.seed % 5) * 0.024;
        color.setRGB(0.11 + shade, 0.20 + shade, 0.29 + shade * 1.25);
      } else if (intFactor <= 0.15) {
        // Closed-building egress minimum: sparse softly glowing corridor panes
        const isEgressBay = spec.seed < 18;
        color.set(isEgressBay ? '#e8bd72' : '#182636');
      } else {
        // Evening / night occupancy with natural subtle room-to-room warmth variation
        const warmth = 0.74 + (spec.seed / 100) * 0.26;
        const dimBay = spec.seed > 86;
        if (dimBay) {
          color.set('#2c3c4f');
        } else {
          const glow = Math.min(1, intFactor * (0.45 + duskGlow * 0.55));
          color.setRGB(
            Math.min(1, 0.96 * warmth * glow + 0.06),
            Math.min(1, 0.80 * warmth * glow + 0.08),
            Math.min(1, 0.52 * warmth * glow + 0.12),
          );
        }
      }
      winMesh.setColorAt(i, color);
    });
    winMesh.instanceMatrix.needsUpdate = true;
    frmMesh.instanceMatrix.needsUpdate = true;
    if (winMesh.instanceColor) winMesh.instanceColor.needsUpdate = true;
  }, [windows, intFactor, duskGlow]);

  // Rooftop south-tilted Solar PV Array specs (solar-eng-roof, 4 rows x 8 panels)
  const solarPanels = useMemo(() => {
    const panels: Array<[number, number, number]> = [];
    const xs = [-14.2, -10.8, -7.4, -4.0, 6.2, 9.6, 13.0, 16.0];
    const zs = [-5.2, -1.8, 1.6, 5.0];
    for (const z of zs) {
      for (const x of xs) {
        // Keep central atrium skylight & NW mechanical penthouse clear
        if (Math.abs(x) < 5.6 && Math.abs(z) < 3.6) continue;
        if (x < -5.5 && z < -0.5) continue;
        panels.push([x, 14.32, z]);
      }
    }
    return panels;
  }, []);

  const solarRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = solarRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    solarPanels.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(-0.34, 0, 0); // Tilted south (+Z) for mid-latitude 40° N
      dummy.scale.set(2.9, 0.1, 1.7);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [solarPanels]);

  // Exterior cornice wall sconces driven by lzn-eng-exterior
  const sconceXs = [-17.5, -13.0, -8.2, 8.2, 13.0, 17.5];
  const buildingSelected = selectedAssetId === 'bld-engineering';
  const solarSelected = selectedAssetId === 'solar-eng-roof';

  return (
    <group name="raman-engineering-hall" position={position} rotation={rotation} scale={scale}>
      {/* Selectable Building Group */}
      <group
        name="bld-engineering"
        onClick={(e) => {
          e.stopPropagation();
          onSelectBuilding();
        }}
      >
        {glbRoot ? (
          <primitive object={glbRoot} />
        ) : (
          <>
            {/* Broad Granite Architectural Plinth & Steps */}
            <mesh position={[0, 0.45, 0.5]} castShadow receiveShadow>
              <boxGeometry args={[40.2, 0.9, 19.4]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestoneDark} roughness={0.82} />
            </mesh>
            {[0, 1, 2].map((step) => (
              <mesh key={step} position={[0, 0.15 + step * 0.24, 10.6 + (2 - step) * 0.72]} receiveShadow>
                <boxGeometry args={[12.8, 0.26, 0.85]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.paverWarm} roughness={0.84} />
              </mesh>
            ))}

            {/* Primary 3-Story Core Shell (brick cladding) */}
            <mesh position={[0, 7.15, 0]} castShadow receiveShadow>
              <boxGeometry args={[38.0, 12.6, 17.0]} />
              <meshStandardMaterial map={brickTex} roughness={0.88} />
            </mesh>

            {/* Horizontal Limestone Floor String-Course Bands */}
            {[4.85, 8.65, 12.55].map((y) => (
              <mesh key={y} position={[0, y, 0]} castShadow receiveShadow>
                <boxGeometry args={[38.45, 0.46, 17.45]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
              </mesh>
            ))}

            {/* Ground-level Limestone Rusticated Base Trim */}
            <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
              <boxGeometry args={[38.28, 1.05, 17.28]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.8} />
            </mesh>

            {/* Vertical Anodized Aluminum Brise-Soleil Shading Fins (South Wings) */}
            {[-15.3, -12.9, -10.5, -8.1, 8.1, 10.5, 12.9, 15.3].map((x) => (
              <mesh key={x} position={[x, 6.9, 8.78]} castShadow>
                <boxGeometry args={[0.24, 11.4, 0.62]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.aluminum} roughness={0.42} metalness={0.55} />
              </mesh>
            ))}

            {/* Atrium Vertical Curtain-Wall Mullions & Colonnade Piers */}
            {[-5.6, -2.8, 0, 2.8, 5.6].map((x) => (
              <mesh key={x} position={[x, 4.9, 8.58]} castShadow>
                <boxGeometry args={[0.22, 7.5, 0.24]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.45} metalness={0.5} />
              </mesh>
            ))}
            {[-5.4, -2.0, 2.0, 5.4].map((x) => (
              <mesh key={x} position={[x, 4.45, 9.65]} castShadow receiveShadow>
                <boxGeometry args={[0.68, 7.1, 0.68]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
              </mesh>
            ))}

            {/* Overhanging Cantilevered Main Entrance Canopy */}
            <mesh position={[0, 8.32, 10.6]} castShadow receiveShadow>
              <boxGeometry args={[14.8, 0.72, 4.4]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.45} />
            </mesh>
            <mesh position={[0, 7.92, 10.55]} receiveShadow>
              <boxGeometry args={[14.2, 0.08, 4.1]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.cedar} roughness={0.72} />
            </mesh>

            {/* Distinct Articulated Roofline: Parapet Coping & Dark Aluminum Drip Edge */}
            <mesh position={[0, 13.75, 0]} castShadow receiveShadow>
              <boxGeometry args={[38.8, 0.62, 17.8]} />
              <meshStandardMaterial color={snowCap ? '#dfe8f2' : ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
            </mesh>
            <mesh position={[0, 13.46, 0]} receiveShadow>
              <boxGeometry args={[37.2, 0.14, 16.2]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.concreteDark} roughness={0.92} />
            </mesh>

            <mesh position={[0, 14.55, 0]} castShadow>
              <boxGeometry args={[10.4, 1.55, 6.4]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.45} />
            </mesh>

            <group position={[-11.8, 15.1, -3.9]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[9.8, 3.0, 6.2]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.concrete} roughness={0.76} />
              </mesh>
              <mesh position={[0, 1.62, 0]} castShadow>
                <boxGeometry args={[10.2, 0.24, 6.6]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.4} />
              </mesh>
              {[-2.2, 2.2].map((cx) => (
                <mesh key={cx} position={[cx, 2.0, 0]} castShadow>
                  <cylinderGeometry args={[0.95, 1.05, 0.65, 16]} />
                  <meshStandardMaterial color="#6e7780" roughness={0.55} metalness={0.4} />
                </mesh>
              ))}
            </group>

            <mesh position={[-19.9, 2.4, -2.5]} castShadow receiveShadow>
              <boxGeometry args={[2.0, 3.4, 5.2]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.concrete} roughness={0.8} />
            </mesh>
            <mesh position={[19.65, 5.2, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.5, 9.0, 4.4]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.78} />
            </mesh>
          </>
        )}

        {/* Double-Height Recessed Glazed Entrance Atrium */}
        <mesh position={[0, 4.9, 7.82]}>
          <boxGeometry args={[11.6, 7.4, 1.4]} />
          <meshStandardMaterial
            color={intFactor > 0.1 && duskGlow >= 0.28 ? '#e6cca0' : '#35546e'}
            emissive={ARCHITECTURAL_COLORS.warmWindow}
            emissiveIntensity={duskGlow >= 0.28 ? intFactor * duskGlow * 0.85 : 0}
            roughness={0.18}
            metalness={0.35}
          />
        </mesh>

        {/* Central Atrium Clerestory Skylight Glazing */}
        <mesh position={[0, 15.35, 0]} castShadow>
          <boxGeometry args={[9.8, 0.18, 5.8]} />
          <meshStandardMaterial
            color={intFactor > 0.15 ? '#e8d0a3' : '#263a4f'}
            emissive={ARCHITECTURAL_COLORS.warmWindow}
            emissiveIntensity={intFactor * 0.72}
            roughness={0.2}
            metalness={0.3}
          />
        </mesh>

        {/* Canopy soffit downlights coupled to exterior zone */}
        {[-4.5, -1.5, 1.5, 4.5].map((x) => (
          <mesh key={x} position={[x, 7.86, 10.6]}>
            <cylinderGeometry args={[0.22, 0.22, 0.04, 12]} />
            <meshStandardMaterial
              color={extFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#4a4f54'}
              emissive={ARCHITECTURAL_COLORS.warmLamp}
              emissiveIntensity={extFactor * 2.4}
            />
          </mesh>
        ))}

        {/* Building Nameplate on Entrance Canopy Fascia */}
        <mesh position={[0, 8.32, 12.82]}>
          <planeGeometry args={[10.8, 0.68]} />
          <meshStandardMaterial
            map={signTex}
            emissive="#f5ddb0"
            emissiveMap={signTex}
            emissiveIntensity={0.05 + extFactor * 0.45}
            roughness={0.45}
          />
        </mesh>

        {/* Instanced Window Backing Frames & Emissive Panes (lzn-eng-interior) */}
        <instancedMesh ref={frameMeshRef} args={[undefined, undefined, windows.length]}>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.35} />
        </instancedMesh>
        <instancedMesh ref={windowMeshRef} args={[undefined, undefined, windows.length]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial color="#ffffff" />
        </instancedMesh>

        {/* Instanced Exterior Cornice Wall Sconces (lzn-eng-exterior) */}
        <SconceStrip
          positions={[
            ...sconceXs.map((x) => [x, 12.15, 8.76] as [number, number, number]),
            ...sconceXs.map((x) => [x, 1.9, 8.72] as [number, number, number]),
          ]}
          exteriorDimPct={exteriorDimPct}
        />

        {/* Building Selection Outline on Plinth */}
        {buildingSelected && (
          <mesh position={[0, 0.08, 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[21.5, 22.3, 4]} />
            <meshBasicMaterial color={ARCHITECTURAL_COLORS.selectionAccent} transparent opacity={0.85} />
          </mesh>
        )}
      </group>

      {/* Rooftop Solar PV Array (solar-eng-roof, independently selectable) */}
      <group
        name="solar-eng-roof"
        onClick={(e) => {
          e.stopPropagation();
          onSelectSolar();
        }}
      >
        <instancedMesh ref={solarRef} args={[undefined, undefined, solarPanels.length]} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            map={solarTex}
            roughness={0.28}
            metalness={0.55}
            emissive={solarSelected ? '#1a668a' : '#000000'}
            emissiveIntensity={solarSelected ? 0.35 : 0}
          />
        </instancedMesh>
        {/* Rooftop inverter combiner enclosure */}
        <mesh position={[16.8, 14.3, -6.2]} castShadow>
          <boxGeometry args={[1.6, 1.5, 0.9]} />
          <meshStandardMaterial color="#cfd5d9" roughness={0.5} metalness={0.35} />
        </mesh>
      </group>
    </group>
  );
}
