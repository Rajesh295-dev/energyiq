import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface FeederRoutesProps {
  visible?: boolean;
  nightFactor: number;
  solarFlowKw: number;
  gridFlowKw: number;
  reducedMotion: boolean;
}

interface FeederSpec {
  id: string;
  kind: 'solar' | 'battery' | 'grid';
  color: string;
  emissive: string;
  points: ReadonlyArray<[number, number, number]>;
}

/**
 * Ground-level visual feeder conduits matching the authoritative Gautam University masterplan
 * with simulation-state-driven directional chevron flow pulses (paused when reducedMotion or flow=0).
 */
const FEEDER_SPECS: ReadonlyArray<FeederSpec> = [
  {
    id: 'solar-feeder-east',
    kind: 'solar',
    color: '#1ee69c',
    emissive: '#10b981',
    points: [
      [-32, 0.16, 28.0],
      [-23, 0.16, 30.8],
      [-11, 0.16, 31.8],
      [0, 0.16, 31.8],
      [13, 0.16, 31.4],
      [21, 0.16, 21.8],
      [23, 0.16, 12.0],
      [24, 0.16, 0.0],
      [16, 0.16, -13.5],
      [14, 0.16, -27.8],
      [6, 0.16, -34.0],
      [-10, 0.16, -33.2],
      [-23, 0.16, -24.0],
      [-30, 0.16, -21.0],
    ],
  },
  {
    id: 'solar-feeder-west',
    kind: 'solar',
    color: '#1ee69c',
    emissive: '#10b981',
    points: [
      [-32, 0.16, 28.0],
      [-43, 0.16, 24.0],
      [-46, 0.16, 14.0],
      [-43, 0.16, 4.0],
      [-35, 0.16, -8.0],
      [-31, 0.16, -19.0],
    ],
  },
  {
    id: 'solar-feeder-eva',
    kind: 'solar',
    color: '#1ee69c',
    emissive: '#10b981',
    points: [
      [-36, 0.16, 22.0],
      [-36.5, 0.16, 17.5],
      [-34.8, 0.16, 14.6],
    ],
  },
  {
    id: 'battery-feeder-main',
    kind: 'battery',
    color: '#a78bfa',
    emissive: '#7c3aed',
    points: [
      [-55, 0.2, 22.5],
      [-50, 0.2, 25.5],
      [-48, 0.2, 30.5],
      [-52, 0.2, 34.0],
      [-56, 0.2, 35.0],
    ],
  },
  {
    id: 'battery-feeder-tie',
    kind: 'battery',
    color: '#a78bfa',
    emissive: '#7c3aed',
    points: [
      [-48, 0.2, 21.5],
      [-43, 0.2, 24.0],
    ],
  },
  {
    id: 'grid-feeder-main',
    kind: 'grid',
    color: '#fbbf24',
    emissive: '#d97706',
    points: [
      [-57, 0.18, 37.8],
      [-48, 0.18, 40.2],
      [-34, 0.18, 42.6],
      [-22, 0.18, 41.8],
      [-14.5, 0.18, 35.0],
      [-11.2, 0.18, 26.2],
    ],
  },
];

function createChevronPulseTexture(baseHex: string, brightHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 32);

    // Repeating bright directional pulse chevron
    ctx.strokeStyle = brightHex;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(24, 3);
    ctx.lineTo(54, 16);
    ctx.lineTo(24, 29);
    ctx.stroke();

    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(82, 3);
    ctx.lineTo(112, 16);
    ctx.lineTo(82, 29);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function FeederRoutes({
  visible = true,
  nightFactor,
  solarFlowKw,
  gridFlowKw,
  reducedMotion,
}: FeederRoutesProps) {
  const { invalidate } = useThree();
  const accumulatorRef = useRef(0);

  const textures = useMemo(
    () => ({
      solar: createChevronPulseTexture('#0fb878', '#baffdf'),
      battery: createChevronPulseTexture('#7c4dff', '#efe7ff'),
      grid: createChevronPulseTexture('#d9860d', '#fff0b3'),
    }),
    [],
  );

  const built = useMemo(() => {
    return FEEDER_SPECS.map((spec) => {
      const curve = new THREE.CatmullRomCurve3(
        spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        false,
        'catmullrom',
        0.35,
      );
      const geo = new THREE.TubeGeometry(curve, 72, 0.28, 8, false);
      const haloGeo = new THREE.TubeGeometry(curve, 72, 0.56, 6, false);
      return { spec, geo, haloGeo };
    });
  }, []);

  useEffect(() => {
    return () => {
      textures.solar.dispose();
      textures.battery.dispose();
      textures.grid.dispose();
      built.forEach((b) => {
        b.geo.dispose();
        b.haloGeo.dispose();
      });
    };
  }, [built, textures]);

  const solarActive = solarFlowKw > 1;
  const gridActive = gridFlowKw > 1;

  // Scroll pulse textures strictly when motion is permitted and authoritative flow > 0
  useFrame((_, delta) => {
    if (!visible || reducedMotion) return;
    if (!solarActive && !gridActive) return;
    accumulatorRef.current += delta;
    if (accumulatorRef.current < 0.05) return; // gentle ~20 fps pulse cadence
    const step = Math.min(accumulatorRef.current, 0.2);
    accumulatorRef.current = 0;

    if (solarActive) {
      textures.solar.offset.x -= step * 1.45;
    }
    if (gridActive) {
      textures.grid.offset.x -= step * 1.25;
    }
    invalidate();
  });

  if (!visible) return null;

  return (
    <group name="campus-feeder-routes">
      {built.map(({ spec, geo, haloGeo }) => {
        const active =
          spec.kind === 'solar' ? solarActive : spec.kind === 'grid' ? gridActive : true;
        const glowBoost = reducedMotion
          ? spec.kind === 'battery'
            ? 0.52
            : active
              ? 0.55
              : 0.2
          : (spec.kind === 'battery' ? 0.68 : active ? 0.85 : 0.28) + nightFactor * 0.45;
        return (
          <group key={spec.id}>
            <mesh geometry={haloGeo}>
              <meshBasicMaterial
                color={spec.color}
                transparent
                opacity={(spec.kind === 'battery' ? 0.3 : active ? 0.22 : 0.08) + nightFactor * 0.14}
                depthWrite={false}
              />
            </mesh>
            <mesh geometry={geo}>
              <meshStandardMaterial
                map={textures[spec.kind]}
                color="#ffffff"
                emissive={spec.emissive}
                emissiveIntensity={glowBoost}
                roughness={0.28}
                metalness={0.05}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
