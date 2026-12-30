import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import type { Season } from '../../../types/api';
import { ARCHITECTURAL_COLORS, createSignTexture } from './materials';
import { useBuildingGlb, type ArchitecturalPbrSuite } from './lib/architecturalMaterials';
import { loadNormalizedGlbVariants, type NormalizedGlbVariant } from '../lib/pbrAssets';
import { resolveRenderDiagnosticSpec } from '../lib/renderingConfig';
import { buildShrubClusterGeometry } from './vegetation/branchGeometry';

interface GautamEntranceProps {
  streetDimPct: number;
  season?: Season;
  snowCap?: boolean;
  pbrSuite: ArchitecturalPbrSuite;
  selected: boolean;
  onSelect: () => void;
}

/**
 * Branded fictional Gautam University main entrance gateway (z = +52)
 * positioned across the foreground approach boulevard without straightening or relocating roads.
 * Blender-authored brick-and-limestone gatehouse + wrought-iron gates with live glowing sconces,
 * bronze finials, gold-on-sandstone GAUTAM UNIVERSITY signage, and seasonal pier-base planters.
 */
export function GautamEntrance({
  streetDimPct,
  season = 'SPRING',
  snowCap = false,
  pbrSuite,
  selected,
  onSelect,
}: GautamEntranceProps) {
  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);
  const { gl, invalidate } = useThree();
  const lampFactor = Math.max(0, Math.min(1, streetDimPct / 100));
  const glbRoot = useBuildingGlb(
    '/assets/models/entrance-gateway.glb',
    pbrSuite,
    snowCap,
    diagSpec.demoAreaUpgrades,
  );
  const planterShrubGeo = useMemo(() => buildShrubClusterGeometry(), []);
  const [demoShrubVariant, setDemoShrubVariant] = useState<NormalizedGlbVariant | null>(null);

  useEffect(() => {
    if (!diagSpec.demoAreaUpgrades) return;
    let cancelled = false;
    loadNormalizedGlbVariants('/assets/demo_archviz/models/shrub_03_opt.glb', gl)
      .then((vars) => {
        if (!cancelled && vars[0]) {
          setDemoShrubVariant(vars[0]);
          invalidate();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [diagSpec.demoAreaUpgrades, gl, invalidate]);

  const planterMaterial = useMemo(() => {
    const firstPartMat = demoShrubVariant?.parts[0]?.material;
    if (!firstPartMat) return null;
    const baseMat = Array.isArray(firstPartMat) ? firstPartMat[0] : firstPartMat;
    const clone = (baseMat as THREE.MeshStandardMaterial).clone();
    clone.color.set(snowCap ? '#dce6ef' : season === 'FALL' ? '#b87638' : '#387224');
    clone.roughness = 0.85;
    clone.needsUpdate = true;
    return clone;
  }, [demoShrubVariant, season, snowCap]);

  useEffect(() => {
    return () => {
      planterMaterial?.dispose();
    };
  }, [planterMaterial]);

  useEffect(() => {
    return () => {
      planterShrubGeo.dispose();
    };
  }, [planterShrubGeo]);

  const mainSignTex = useMemo(
    () =>
      createSignTexture('GAUTAM UNIVERSITY', '', {
        bg: '#2b241d',
        fg: '#f2cb7d',
        accent: '#d8b468',
        width: 1280,
        height: 190,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      mainSignTex.dispose();
    };
  }, [mainSignTex]);

  const planterColor = snowCap
    ? '#dce5ef'
    : season === 'SPRING'
      ? '#e288a7'
      : season === 'SUMMER'
        ? '#2e6322'
        : season === 'FALL'
          ? '#9e5c2c'
          : '#384c35';

  return (
    <group
      name="gautam-university-entrance"
      position={[0, 0, 52]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {glbRoot ? (
        <>
          <primitive object={glbRoot} />
          {[-7.2, 7.2].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh position={[0, 6.55, 0]}>
                <sphereGeometry args={[0.38, 12, 12]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#5b5142'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.2}
                />
              </mesh>
              <mesh position={[0, 3.3, 1.05]}>
                <boxGeometry args={[0.42, 0.24, 0.14]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#3c434a'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.2}
                />
              </mesh>
              <mesh position={[0, 3.3, -1.05]}>
                <boxGeometry args={[0.42, 0.24, 0.14]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#3c434a'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.0}
                />
              </mesh>
              {diagSpec.demoAreaUpgrades && demoShrubVariant && planterMaterial && !snowCap ? (
                <group position={[x < 0 ? -1.8 : 1.8, 0.40, 1.3]}>
                  <mesh
                    geometry={demoShrubVariant.parts[0].geometry}
                    material={planterMaterial}
                    scale={[1.45, 0.95, 1.45]}
                    castShadow
                    receiveShadow
                  />
                  <mesh
                    geometry={demoShrubVariant.parts[0].geometry}
                    material={planterMaterial}
                    position={[0.42, 0, -0.18]}
                    rotation={[0, 1.7, 0]}
                    scale={[1.15, 0.80, 1.15]}
                    castShadow
                    receiveShadow
                  />
                </group>
              ) : (
                <mesh position={[x < 0 ? -1.8 : 1.8, 0.62, 1.3]} geometry={planterShrubGeo} scale={[0.92, 0.85, 0.92]} castShadow>
                  <meshStandardMaterial color={planterColor} roughness={0.86} />
                </mesh>
              )}
            </group>
          ))}
        </>
      ) : (
        <>
          {/* Left & Right Monumental Brick + Limestone Gate Piers framing the 8.2m approach road */}
          {[-7.2, 7.2].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.9, 0.84, 2.5]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestoneDark} roughness={0.82} />
              </mesh>
              <mesh position={[0, 3.25, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.25, 4.9, 1.95]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.brick} roughness={0.88} />
              </mesh>
              {[-0.98, 0.98].map((px) => (
                <mesh key={px} position={[px, 3.25, 0.72]} castShadow receiveShadow>
                  <boxGeometry args={[0.42, 5.0, 0.56]} />
                  <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
                </mesh>
              ))}
              <mesh position={[0, 5.95, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.9, 0.56, 2.5]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
              </mesh>
              <mesh position={[0, 6.55, 0]}>
                <sphereGeometry args={[0.38, 12, 12]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#5b5142'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.2}
                />
              </mesh>
              <mesh position={[0, 3.3, 1.05]}>
                <boxGeometry args={[0.42, 0.24, 0.14]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#3c434a'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.2}
                />
              </mesh>
              <mesh position={[0, 3.3, -1.05]}>
                <boxGeometry args={[0.42, 0.24, 0.14]} />
                <meshStandardMaterial
                  color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#3c434a'}
                  emissive={ARCHITECTURAL_COLORS.warmLamp}
                  emissiveIntensity={lampFactor * 2.0}
                />
              </mesh>
              <mesh position={[x < 0 ? -1.8 : 1.8, 0.22, 1.3]} castShadow receiveShadow>
                <boxGeometry args={[2.4, 0.44, 1.8]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.82} />
              </mesh>
              {diagSpec.demoAreaUpgrades && demoShrubVariant && planterMaterial && !snowCap ? (
                <group position={[x < 0 ? -1.8 : 1.8, 0.40, 1.3]}>
                  <mesh
                    geometry={demoShrubVariant.parts[0].geometry}
                    material={planterMaterial}
                    scale={[1.45, 0.95, 1.45]}
                    castShadow
                    receiveShadow
                  />
                  <mesh
                    geometry={demoShrubVariant.parts[0].geometry}
                    material={planterMaterial}
                    position={[0.42, 0, -0.18]}
                    rotation={[0, 1.7, 0]}
                    scale={[1.15, 0.80, 1.15]}
                    castShadow
                    receiveShadow
                  />
                </group>
              ) : (
                <mesh position={[x < 0 ? -1.8 : 1.8, 0.62, 1.3]} geometry={planterShrubGeo} scale={[0.92, 0.85, 0.92]} castShadow>
                  <meshStandardMaterial color={planterColor} roughness={0.86} />
                </mesh>
              )}
            </group>
          ))}

          {/* Flanking Low Brick Wing Walls & Wrought-Iron Fences */}
          {[-11.8, 11.8].map((x) => (
            <group key={x} position={[x, 0, 0.2]}>
              <mesh position={[x < 0 ? 2.4 : -2.4, 0.72, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.8, 1.44, 0.68]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.brick} roughness={0.86} />
              </mesh>
              <mesh position={[x < 0 ? 2.4 : -2.4, 1.5, 0]} castShadow>
                <boxGeometry args={[3.95, 0.2, 0.86]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
              </mesh>
              <mesh position={[x < 0 ? 2.4 : -2.4, 2.05, 0]} castShadow>
                <boxGeometry args={[3.5, 0.9, 0.12]} />
                <meshStandardMaterial color="#1f252b" roughness={0.5} metalness={0.65} />
              </mesh>
              <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.25, 2.8, 1.25]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.brick} roughness={0.86} />
              </mesh>
              <mesh position={[0, 2.95, 0]} castShadow>
                <boxGeometry args={[1.5, 0.34, 1.5]} />
                <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.76} />
              </mesh>
            </group>
          ))}

          {[-4.85, 4.85].map((x) => (
            <mesh
              key={`gate-${x}`}
              position={[x, 1.65, -0.8]}
              rotation={[0, x < 0 ? -0.42 : 0.42, 0]}
              castShadow
            >
              <boxGeometry args={[2.1, 2.6, 0.12]} />
              <meshStandardMaterial color="#1e242a" roughness={0.45} metalness={0.7} />
            </mesh>
          ))}

          <mesh position={[0, 6.28, 0]} castShadow receiveShadow>
            <boxGeometry args={[17.8, 1.65, 2.15]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
          </mesh>
          <mesh position={[0, 7.26, 0]} castShadow>
            <boxGeometry args={[18.8, 0.36, 2.65]} />
            <meshStandardMaterial color={snowCap ? '#e1e9f2' : ARCHITECTURAL_COLORS.limestoneDark} roughness={0.74} />
          </mesh>
          <mesh position={[0, 5.4, 0]} receiveShadow>
            <boxGeometry args={[15.0, 0.12, 1.9]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.bronze} roughness={0.6} metalness={0.35} />
          </mesh>
        </>
      )}
      {/* Recessed soffit linear downlight strip driven by campus streetlights zone */}
      <mesh position={[0, 5.32, 0]}>
        <boxGeometry args={[11.6, 0.04, 0.26]} />
        <meshStandardMaterial
          color={lampFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#55585c'}
          emissive={ARCHITECTURAL_COLORS.warmLamp}
          emissiveIntensity={lampFactor * 2.2}
          roughness={0.35}
        />
      </mesh>

      {/* Gold-on-Dark-Stone Branded Signage — Arrival (+Z) & Exit (-Z) */}
      <mesh position={[0, 6.28, 1.09]}>
        <planeGeometry args={[12.8, 1.28]} />
        <meshStandardMaterial
          map={mainSignTex}
          emissive="#f4d8a3"
          emissiveMap={mainSignTex}
          emissiveIntensity={0.08 + lampFactor * 0.45}
          roughness={0.42}
        />
      </mesh>
      <mesh position={[0, 6.28, -1.09]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[12.8, 1.28]} />
        <meshStandardMaterial
          map={mainSignTex}
          emissive="#f4d8a3"
          emissiveMap={mainSignTex}
          emissiveIntensity={0.08 + lampFactor * 0.36}
          roughness={0.42}
        />
      </mesh>

      {/* Subtle architectural selection accents flanking pier bases (zero line across road/crosswalk) */}
      {selected &&
        [-7.2, 7.2].map((px) => (
          <mesh key={`sel-${px}`} position={[px, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.15, 2.55, 24]} />
            <meshBasicMaterial color={ARCHITECTURAL_COLORS.selectionAccent} transparent opacity={0.85} />
          </mesh>
        ))}
    </group>
  );
}
