import { useEffect, useMemo } from 'react';
import type { Season } from '../../../types/api';
import type { SeasonVisualPalette } from '../environment/seasons';
import { ARCHITECTURAL_COLORS, createLightPoolTexture, createSeasonalLawnTexture } from './materials';
import type { CampusSelectionId } from './CampusMasterplan';
import {
  buildDashedStripeGeometry,
  buildRibbonGeometry,
  buildRoadNetwork,
  sampleRoadStreetlights,
} from './roadNetwork';
import { CampusVegetation } from './vegetation/CampusVegetation';
import { createRoadSampler } from './vegetation/treeSpecs';

interface CampusGroundsProps {
  season: Season;
  dayOfYear: number;
  streetDimPct: number;
  pathwayDimPct: number;
  courtyardDimPct: number;
  seasonPalette: SeasonVisualPalette;
  isRain: boolean;
  reducedMotion: boolean;
  onSelectZone: (id: CampusSelectionId) => void;
}

export function CampusGrounds({
  season,
  dayOfYear,
  streetDimPct,
  pathwayDimPct,
  courtyardDimPct,
  seasonPalette,
  isRain,
  reducedMotion,
  onSelectZone,
}: CampusGroundsProps) {
  const streetFactor = Math.max(0, Math.min(1, streetDimPct / 100));
  const pathFactor = Math.max(0, Math.min(1, pathwayDimPct / 100));
  const courtFactor = Math.max(0, Math.min(1, courtyardDimPct / 100));

  const poolTex = useMemo(() => createLightPoolTexture(), []);
  useEffect(() => () => poolTex.dispose(), [poolTex]);

  const lawnTex = useMemo(
    () => createSeasonalLawnTexture(seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB),
    [seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB],
  );
  useEffect(() => () => lawnTex.dispose(), [lawnTex]);

  const roadAssets = useMemo(() => {
    const segments = buildRoadNetwork();
    const builtMeshes = segments.map((seg) => {
      const halfW = seg.width / 2;
      const curbW = 0.28;
      const asphaltGeo = buildRibbonGeometry(seg.curve, seg.samples, -halfW, halfW, 0.06, 0.06);
      const curbLeftGeo = seg.hasCurbs
        ? buildRibbonGeometry(seg.curve, seg.samples, -halfW - curbW, -halfW + 0.02, 0.1, 0.05)
        : null;
      const curbRightGeo = seg.hasCurbs
        ? buildRibbonGeometry(seg.curve, seg.samples, halfW - 0.02, halfW + curbW, 0.1, 0.05)
        : null;
      const sidewalkLeftGeo = seg.hasSidewalk
        ? buildRibbonGeometry(
            seg.curve,
            seg.samples,
            -halfW - curbW - seg.sidewalkWidth,
            -halfW - curbW + 0.04,
            0.048,
            0.08,
          )
        : null;
      const sidewalkRightGeo = seg.hasSidewalk
        ? buildRibbonGeometry(
            seg.curve,
            seg.samples,
            halfW + curbW - 0.04,
            halfW + curbW + seg.sidewalkWidth,
            0.048,
            0.08,
          )
        : null;
      const stripeGeo = seg.hasCenterline
        ? buildDashedStripeGeometry(seg.curve, 0.078, 2.1, 2.3, 0.22, 4.4, 4.4)
        : null;
      return { seg, asphaltGeo, curbLeftGeo, curbRightGeo, sidewalkLeftGeo, sidewalkRightGeo, stripeGeo };
    });
    const streetlights = sampleRoadStreetlights(segments);
    const roadSampler = createRoadSampler(segments);
    return { builtMeshes, streetlights, roadSampler };
  }, []);

  useEffect(() => {
    return () => {
      roadAssets.builtMeshes.forEach((m) => {
        m.asphaltGeo.dispose();
        m.curbLeftGeo?.dispose();
        m.curbRightGeo?.dispose();
        m.sidewalkLeftGeo?.dispose();
        m.sidewalkRightGeo?.dispose();
        m.stripeGeo?.dispose();
      });
    };
  }, [roadAssets]);

  const bollards: Array<[number, number]> = [
    [-2.8, 12.2], [2.8, 12.2], [-2.8, -5.2], [2.8, -5.2],
    [-8.5, 2.5], [8.5, 2.5], [-6.2, -3.6], [6.2, -3.6],
    [-6.2, 8.6], [6.2, 8.6], [-15.5, -9.2], [15.5, -9.2],
    [-16.0, 12.8], [16.0, 12.8], [-5.4, 30.8], [5.4, 30.8],
  ];

  const courtyardLamps: Array<[number, number]> = [
    [-5.8, 0], [5.8, 0], [0, -5.6], [0, 5.6],
  ];

  const roadColor = seasonPalette.snowCap ? '#5c6670' : isRain ? '#1e252e' : '#41464d';
  const curbColor = seasonPalette.snowCap ? '#d2dce6' : ARCHITECTURAL_COLORS.limestoneDark;
  const paverColor = seasonPalette.snowCap ? '#d6e0ea' : isRain ? '#b7b3a8' : '#e0d6c2';

  return (
    <group name="campus-grounds">
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[380, 380]} />
        <meshStandardMaterial map={lawnTex} color="#ffffff" roughness={isRain ? 0.62 : 0.94} />
      </mesh>

      {/* Continuous Parametric 3D Road Network */}
      <group
        name="campus-road-network"
        onClick={(e) => {
          e.stopPropagation();
          onSelectZone('lzn-campus-streets');
        }}
      >
        {roadAssets.builtMeshes.map(({ seg, asphaltGeo, curbLeftGeo, curbRightGeo, sidewalkLeftGeo, sidewalkRightGeo, stripeGeo }) => (
          <group key={seg.id} name={`road-${seg.id}`}>
            {sidewalkLeftGeo && (
              <mesh geometry={sidewalkLeftGeo} receiveShadow>
                <meshStandardMaterial color={paverColor} roughness={0.86} />
              </mesh>
            )}
            {sidewalkRightGeo && (
              <mesh geometry={sidewalkRightGeo} receiveShadow>
                <meshStandardMaterial color={paverColor} roughness={0.86} />
              </mesh>
            )}
            <mesh geometry={asphaltGeo} receiveShadow>
              <meshStandardMaterial
                color={roadColor}
                roughness={isRain ? 0.14 : 0.88}
                metalness={isRain ? 0.28 : 0.02}
              />
            </mesh>
            {curbLeftGeo && (
              <mesh geometry={curbLeftGeo} receiveShadow>
                <meshStandardMaterial color={curbColor} roughness={0.8} />
              </mesh>
            )}
            {curbRightGeo && (
              <mesh geometry={curbRightGeo} receiveShadow>
                <meshStandardMaterial color={curbColor} roughness={0.8} />
              </mesh>
            )}
            {stripeGeo && (
              <mesh geometry={stripeGeo}>
                <meshBasicMaterial color="#e7e6dd" />
              </mesh>
            )}
          </group>
        ))}

        {/* Seamless Rounded T-Junction Apron */}
        <mesh position={[0, 0.059, 36.2]} receiveShadow>
          <cylinderGeometry args={[6.4, 6.4, 0.012, 24]} />
          <meshStandardMaterial
            color={roadColor}
            roughness={isRain ? 0.14 : 0.88}
            metalness={isRain ? 0.28 : 0.02}
          />
        </mesh>

        {/* Three White Zebra Crosswalks at Founders T-Junction */}
        {[-2.8, -1.7, -0.6, 0.6, 1.7, 2.8].map((x) => (
          <mesh key={`xs-${x}`} position={[x, 0.084, 41.2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.62, 2.2]} />
            <meshBasicMaterial color="#f0efe8" />
          </mesh>
        ))}
        {[-2.1, -1.05, 0, 1.05, 2.1].map((dz) => (
          <mesh key={`xw-${dz}`} position={[-6.8, 0.084, 36.0 + dz]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.1, 0.56]} />
            <meshBasicMaterial color="#f0efe8" />
          </mesh>
        ))}
        {[-2.1, -1.05, 0, 1.05, 2.1].map((dz) => (
          <mesh key={`xe-${dz}`} position={[6.8, 0.084, 36.0 + dz]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.1, 0.56]} />
            <meshBasicMaterial color="#f0efe8" />
          </mesh>
        ))}
        {[-1.8, -0.9, 0, 0.9, 1.8].map((dz) => (
          <mesh
            key={`xevb-${dz}`}
            position={[41.2 + dz * 0.55, 0.084, 22.8 - dz * 0.72]}
            rotation={[-Math.PI / 2, 0, -0.66]}
          >
            <planeGeometry args={[2.0, 0.48]} />
            <meshBasicMaterial color="#f0efe8" />
          </mesh>
        ))}
      </group>

      {/* Expanded Open Central Academic Quadrangle (31m open span between Library at -22.8 and Admin Hall at +23.6) */}
      <group
        position={[0, 0, 2.9]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectZone('lzn-campus-courtyard');
        }}
      >
        {/* Expansive open manicured quad lawn */}
        <mesh position={[0, 0.025, 0]} receiveShadow>
          <cylinderGeometry args={[16.8, 16.8, 0.04, 44]} />
          <meshStandardMaterial map={lawnTex} color="#fbfaf6" roughness={0.92} />
        </mesh>
        {/* Circular limestone ring promenade */}
        <mesh position={[0, 0.048, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <ringGeometry args={[9.8, 12.0, 48]} />
          <meshStandardMaterial color={paverColor} roughness={0.82} />
        </mesh>
        {/* North-south axial promenade linking Library portico steps (-12.6) & Admin Hall north steps (+18.4) */}
        <mesh position={[0, 0.052, 0]} receiveShadow>
          <boxGeometry args={[3.6, 0.04, 31.4]} />
          <meshStandardMaterial color={paverColor} roughness={0.82} />
        </mesh>
        {/* Symmetrical intersecting diagonal X walkways */}
        <mesh position={[0, 0.05, 0]} rotation={[0, Math.PI / 4, 0]} receiveShadow>
          <boxGeometry args={[2.45, 0.038, 34.0]} />
          <meshStandardMaterial color={paverColor} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.05, 0]} rotation={[0, -Math.PI / 4, 0]} receiveShadow>
          <boxGeometry args={[2.45, 0.038, 34.0]} />
          <meshStandardMaterial color={paverColor} roughness={0.82} />
        </mesh>
        {/* Symmetrical east-west walkway */}
        <mesh position={[0, 0.049, 0]} receiveShadow>
          <boxGeometry args={[36.0, 0.034, 2.3]} />
          <meshStandardMaterial color={paverColor} roughness={0.82} />
        </mesh>
        {/* Central fountain stone plaza */}
        <mesh position={[0, 0.064, 0]} receiveShadow>
          <cylinderGeometry args={[5.8, 6.0, 0.09, 36]} />
          <meshStandardMaterial color={paverColor} roughness={0.78} />
        </mesh>
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.45, 2.65, 0.56, 24]} />
          <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
        </mesh>
        <mesh position={[0, 0.64, 0]}>
          <cylinderGeometry args={[2.1, 2.1, 0.06, 20]} />
          <meshStandardMaterial
            color={seasonPalette.snowCap ? '#cfe2f0' : '#4a8ea8'}
            roughness={seasonPalette.snowCap ? 0.8 : 0.15}
            metalness={0.25}
          />
        </mesh>
        {/* 8 symmetrical classic wood-and-iron courtyard benches facing the central fountain */}
        {Array.from({ length: 8 }).map((_, bIdx) => {
          const ang = (bIdx / 8) * Math.PI * 2 + Math.PI / 8;
          const bx = Math.cos(ang) * 8.4;
          const bz = Math.sin(ang) * 8.4;
          return (
            <group key={`bench-${bIdx}`} position={[bx, 0, bz]} rotation={[0, -ang + Math.PI / 2, 0]}>
              <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.65, 0.09, 0.52]} />
                <meshStandardMaterial color={seasonPalette.snowCap ? '#d8e2ec' : ARCHITECTURAL_COLORS.cedar} roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.68, -0.22]} rotation={[0.16, 0, 0]} castShadow>
                <boxGeometry args={[1.65, 0.36, 0.07]} />
                <meshStandardMaterial color={seasonPalette.snowCap ? '#d8e2ec' : ARCHITECTURAL_COLORS.cedar} roughness={0.8} />
              </mesh>
              {[-0.64, 0.64].map((lx) => (
                <mesh key={lx} position={[lx, 0.21, 0]} castShadow>
                  <boxGeometry args={[0.1, 0.42, 0.46]} />
                  <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.6} />
                </mesh>
              ))}
            </group>
          );
        })}
        {courtyardLamps.map(([lx, lz], idx) => (
          <group key={idx} position={[lx, 0, lz]}>
            <mesh position={[0, 1.75, 0]} castShadow>
              <cylinderGeometry args={[0.065, 0.085, 3.5, 8]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.5} />
            </mesh>
            <mesh position={[0, 3.62, 0]}>
              <sphereGeometry args={[0.24, 12, 12]} />
              <meshStandardMaterial
                color={courtFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#586066'}
                emissive={ARCHITECTURAL_COLORS.warmLamp}
                emissiveIntensity={courtFactor * 2.6}
              />
            </mesh>
            {courtFactor > 0.05 && (
              <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[7.2, 7.2]} />
                <meshBasicMaterial map={poolTex} transparent opacity={courtFactor * 0.45} depthWrite={false} />
              </mesh>
            )}
          </group>
        ))}
      </group>

      {/* Multi-Species Procedural 4-Season Vegetation (Bare Winter Branches, Fall Litter, Spring Blooms) */}
      <CampusVegetation
        season={season}
        dayOfYear={dayOfYear}
        seasonPalette={seasonPalette}
        roadSampler={roadAssets.roadSampler}
        reducedMotion={reducedMotion}
      />

      {/* Road-Network-Aligned Streetlights */}
      {roadAssets.streetlights.map((sl, i) => (
        <group
          key={`${sl.roadId}-${i}`}
          position={[sl.x, 0, sl.z]}
          rotation={[0, sl.rotY, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectZone('lzn-campus-streets');
          }}
        >
          <mesh position={[0, 2.75, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.115, 5.5, 8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 5.42, 0.55]} castShadow>
            <boxGeometry args={[0.09, 0.09, 1.15]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.55} />
          </mesh>
          <mesh position={[0, 5.34, 1.05]}>
            <boxGeometry args={[0.42, 0.13, 0.62]} />
            <meshStandardMaterial
              color={streetFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#565d64'}
              emissive={ARCHITECTURAL_COLORS.warmLamp}
              emissiveIntensity={streetFactor * 2.9}
            />
          </mesh>
          {streetFactor > 0.05 && (
            <mesh position={[0, 0.11, 1.35]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[10.5, 10.5]} />
              <meshBasicMaterial map={poolTex} transparent opacity={streetFactor * 0.48} depthWrite={false} />
            </mesh>
          )}
        </group>
      ))}

      {/* Pedestrian Pathway Bollards */}
      {bollards.map(([bx, bz], i) => (
        <group
          key={i}
          position={[bx, 0, bz]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectZone('lzn-campus-pathways');
          }}
        >
          <mesh position={[0, 0.48, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.12, 0.96, 8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.88, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.16, 8]} />
            <meshStandardMaterial
              color={pathFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#4a5056'}
              emissive={ARCHITECTURAL_COLORS.warmLamp}
              emissiveIntensity={pathFactor * 2.5}
            />
          </mesh>
          {pathFactor > 0.05 && (
            <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[4.2, 4.2]} />
              <meshBasicMaterial map={poolTex} transparent opacity={pathFactor * 0.42} depthWrite={false} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
