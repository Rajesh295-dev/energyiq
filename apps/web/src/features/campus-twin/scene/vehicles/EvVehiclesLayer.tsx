import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EvVehicleCategory, EvVehicleStateDto } from '../../../../types/api';
import { loadCompressedGlb } from '../../lib/assetLoader';
import { createContactShadowTexture, createLightPoolTexture } from '../materials';
import { lerpAngle, shortestAngleDelta, VEHICLE_SILHOUETTES } from './vehicleGeometry';

interface EvVehiclesLayerProps {
  vehicles: EvVehicleStateDto[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  reducedMotion: boolean;
  isStale: boolean;
}

interface PoseRefState {
  x: number;
  z: number;
  heading: number;
  targetX: number;
  targetZ: number;
  targetHeading: number;
}

const MODEL_PATHS: Record<EvVehicleCategory, string> = {
  COMPACT_EV: '/assets/models/compact-ev.glb',
  HATCHBACK: '/assets/models/hatchback-ev.glb',
  SEDAN: '/assets/models/sedan-ev.glb',
  SUV: '/assets/models/suv-ev.glb',
};

const STATUS_RING_COLORS: Record<string, string> = {
  CHARGING: '#10b981',
  WAITING: '#d98a1c',
  CHARGE_COMPLETE: '#7c4dff',
  PARKING: '#0ea5e9',
  ARRIVING: '#1b7f37',
  EN_ROUTE: '#1b7f37',
  DEPARTING: '#64748b',
  EXITED: '#94a3b8',
};

function SculptedVehicleModel({
  colorHex,
  headlightsActive,
  brakeLit,
  isCharging,
  templateScene,
}: {
  colorHex: string;
  headlightsActive: boolean;
  brakeLit: boolean;
  isCharging: boolean;
  templateScene: THREE.Group;
}) {
  const { clonedRoot, dynamicMats } = useMemo(() => {
    const root = templateScene.clone(true);
    const paintMats: THREE.MeshStandardMaterial[] = [];
    const hlMats: THREE.MeshStandardMaterial[] = [];
    const tlMats: THREE.MeshStandardMaterial[] = [];
    const screenMats: THREE.MeshStandardMaterial[] = [];

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const cloneMat = (m: THREE.Material): THREE.Material => {
        const name = (m.name || '').toLowerCase();
        if (
          name.includes('car_paint') ||
          name.includes('headlight') ||
          name.includes('taillight')
        ) {
          const next = m.clone() as THREE.MeshStandardMaterial;
          if (name.includes('car_paint')) paintMats.push(next);
          if (name.includes('headlight')) hlMats.push(next);
          if (name.includes('taillight')) tlMats.push(next);
          return next;
        }
        return m;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else if (mesh.material) {
        mesh.material = cloneMat(mesh.material);
      }
    });

    return { clonedRoot: root, dynamicMats: { paintMats, hlMats, tlMats, screenMats } };
  }, [templateScene]);

  useEffect(() => {
    return () => {
      dynamicMats.paintMats.forEach((m) => m.dispose());
      dynamicMats.hlMats.forEach((m) => m.dispose());
      dynamicMats.tlMats.forEach((m) => m.dispose());
    };
  }, [dynamicMats]);

  useEffect(() => {
    for (const m of dynamicMats.paintMats) {
      m.color.set(colorHex);
      m.roughness = 0.22;
      m.metalness = 0.36;
    }
    for (const m of dynamicMats.hlMats) {
      m.color.set(headlightsActive ? '#fffbe8' : '#d5dde3');
      m.emissive.set('#fff3c4');
      m.emissiveIntensity = headlightsActive ? 3.6 : 0.0;
    }
    for (const m of dynamicMats.tlMats) {
      m.color.set(brakeLit ? '#ff3b30' : '#6c1e1e');
      m.emissive.set('#ef4444');
      m.emissiveIntensity = brakeLit ? 2.6 : isCharging ? 0.55 : 0.0;
    }
  }, [dynamicMats, colorHex, headlightsActive, brakeLit, isCharging]);

  return <primitive object={clonedRoot} />;
}

function EvVehicleMesh({
  vehicle,
  isSelected,
  onSelect,
  poolTex,
  contactShadowTex,
  templates,
  posesRef,
  groupRefs,
}: {
  vehicle: EvVehicleStateDto;
  isSelected: boolean;
  onSelect: () => void;
  poolTex: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  templates: Partial<Record<EvVehicleCategory, THREE.Group>>;
  posesRef: React.MutableRefObject<Map<string, PoseRefState>>;
  groupRefs: React.MutableRefObject<Map<string, THREE.Group>>;
}) {
  const spec = VEHICLE_SILHOUETTES[vehicle.category] ?? VEHICLE_SILHOUETTES.SEDAN;
  const wheelY = spec.wheelRadius;
  const bodyY = spec.wheelRadius * 0.85 + spec.bodyHeight / 2;
  const cabinY = bodyY + spec.bodyHeight / 2 + spec.cabinHeight / 2 - 0.03;
  const frontZ = spec.length / 2;
  const rearZ = -spec.length / 2;
  const headlightsActive = vehicle.headlightsOn && vehicle.status !== 'EXITED';
  const brakeLit = headlightsActive || vehicle.status === 'WAITING' || vehicle.status === 'PARKING';
  const isCharging = vehicle.status === 'CHARGING';
  const ringColor = STATUS_RING_COLORS[vehicle.status] ?? '#145a32';
  const initialPose = posesRef.current.get(vehicle.vehicleId);
  const ix = initialPose?.x ?? vehicle.positionX;
  const iz = initialPose?.z ?? vehicle.positionZ;
  const ih = initialPose?.heading ?? vehicle.headingRad;
  const templateScene = templates[vehicle.category];

  return (
    <group
      ref={(el) => {
        if (el) {
          groupRefs.current.set(vehicle.vehicleId, el);
        } else {
          groupRefs.current.delete(vehicle.vehicleId);
        }
      }}
      name={`ev-vehicle-${vehicle.vehicleId}`}
      position={[ix, 0.075, iz]}
      rotation={[0, ih, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Grounded contact ambient occlusion shadow beneath chassis & tires */}
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[spec.width * 1.48, spec.length * 1.18]} />
        <meshBasicMaterial map={contactShadowTex} transparent opacity={0.78} depthWrite={false} />
      </mesh>

      {/* Selected or queuing highlight ring (no permanent clutter badges on every vehicle) */}
      {(isSelected || vehicle.status === 'WAITING') && (
        <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[spec.length * 0.54, spec.length * 0.62, 28]} />
          <meshBasicMaterial color={ringColor} transparent opacity={isSelected ? 0.92 : 0.65} depthWrite={false} />
        </mesh>
      )}

      {templateScene ? (
        <SculptedVehicleModel
          colorHex={vehicle.colorHex}
          headlightsActive={headlightsActive}
          brakeLit={brakeLit}
          isCharging={isCharging}
          templateScene={templateScene}
        />
      ) : (
        <>
          <mesh position={[0, bodyY, 0]} castShadow receiveShadow>
            <boxGeometry args={[spec.width, spec.bodyHeight, spec.length]} />
            <meshStandardMaterial color={vehicle.colorHex} roughness={0.28} metalness={0.38} />
          </mesh>
          <mesh position={[0, cabinY, spec.cabinOffsetZ]} castShadow receiveShadow>
            <boxGeometry args={[spec.width * 0.84, spec.cabinHeight, spec.cabinLength]} />
            <meshStandardMaterial color="#1f2d38" roughness={0.1} metalness={0.62} />
          </mesh>
        </>
      )}

      {/* Additive warm asphalt headlight beam pool strictly during dusk/night active states */}
      {headlightsActive &&
        (vehicle.status === 'ARRIVING' ||
          vehicle.status === 'EN_ROUTE' ||
          vehicle.status === 'DEPARTING' ||
          vehicle.status === 'PARKING' ||
          vehicle.status === 'WAITING') && (
          <mesh position={[0, 0.025, frontZ + 2.2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.6, 4.4]} />
            <meshBasicMaterial
              map={poolTex}
              color="#fff2c2"
              transparent
              opacity={0.44}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        )}

      {/* Keep reference wheel height alignment explicit for typecheck readability */}
      <mesh visible={false} position={[0, wheelY, rearZ]}>
        <boxGeometry args={[0.01, 0.01, 0.01]} />
      </mesh>
    </group>
  );
}

/**
 * Renders backend-authoritative EV vehicles using Blender-authored sculpted GLB models
 * across campus roads, waiting queues, and all 26 charging ports.
 */
export function EvVehiclesLayer({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  reducedMotion,
  isStale,
}: EvVehiclesLayerProps) {
  const { gl, invalidate } = useThree();
  const posesRef = useRef<Map<string, PoseRefState>>(new Map());
  const groupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const frameAccumRef = useRef(0);
  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  const [templates, setTemplates] = useState<Partial<Record<EvVehicleCategory, THREE.Group>>>({});

  useEffect(() => {
    return () => {
      poolTex.dispose();
      contactShadowTex.dispose();
    };
  }, [poolTex, contactShadowTex]);

  useEffect(() => {
    let cancelled = false;
    const entries = Object.entries(MODEL_PATHS) as Array<[EvVehicleCategory, string]>;
    Promise.allSettled(
      entries.map(async ([cat, url]) => {
        const gltf = await loadCompressedGlb(url, gl);
        return [cat, gltf.scene] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const loaded: Partial<Record<EvVehicleCategory, THREE.Group>> = {};
      for (const r of results) {
        if (r.status === 'fulfilled') {
          loaded[r.value[0]] = r.value[1];
        }
      }
      setTemplates(loaded);
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [gl, invalidate]);

  useEffect(() => {
    const aliveIds = new Set(vehicles.map((v) => v.vehicleId));
    for (const id of Array.from(posesRef.current.keys())) {
      if (!aliveIds.has(id)) {
        posesRef.current.delete(id);
      }
    }
    for (const v of vehicles) {
      const existing = posesRef.current.get(v.vehicleId);
      const jumpDist = existing ? Math.hypot(v.positionX - existing.x, v.positionZ - existing.z) : Infinity;
      if (!existing || reducedMotion || isStale || jumpDist > 12.0) {
        posesRef.current.set(v.vehicleId, {
          x: v.positionX,
          z: v.positionZ,
          heading: v.headingRad,
          targetX: v.positionX,
          targetZ: v.positionZ,
          targetHeading: v.headingRad,
        });
        const g = groupRefs.current.get(v.vehicleId);
        if (g) {
          g.position.set(v.positionX, 0.075, v.positionZ);
          g.rotation.set(0, v.headingRad, 0);
        }
      } else {
        existing.targetX = v.positionX;
        existing.targetZ = v.positionZ;
        existing.targetHeading = v.headingRad;
      }
    }
    invalidate();
  }, [vehicles, reducedMotion, isStale, invalidate]);

  useFrame((_, delta) => {
    if (reducedMotion || isStale) return;
    frameAccumRef.current += delta;
    if (frameAccumRef.current < 0.016) return;
    const stepDt = Math.min(frameAccumRef.current, 0.1);
    frameAccumRef.current = 0;

    const alpha = 1 - Math.exp(-stepDt * 5.2);
    let anyMoving = false;
    posesRef.current.forEach((pose, id) => {
      const dx = pose.targetX - pose.x;
      const dz = pose.targetZ - pose.z;
      const dAng = shortestAngleDelta(pose.heading, pose.targetHeading);
      if (Math.hypot(dx, dz) > 0.015 || Math.abs(dAng) > 0.008) {
        pose.x += dx * alpha;
        pose.z += dz * alpha;
        pose.heading = lerpAngle(pose.heading, pose.targetHeading, alpha);
        const g = groupRefs.current.get(id);
        if (g) {
          g.position.set(pose.x, 0.075, pose.z);
          g.rotation.set(0, pose.heading, 0);
        }
        anyMoving = true;
      }
    });
    if (anyMoving) {
      invalidate();
    }
  });

  return (
    <group name="campus-ev-vehicles">
      {vehicles.map((v) => (
        <EvVehicleMesh
          key={v.vehicleId}
          vehicle={v}
          isSelected={selectedVehicleId === v.vehicleId}
          onSelect={() => onSelectVehicle(v.vehicleId)}
          poolTex={poolTex}
          contactShadowTex={contactShadowTex}
          templates={templates}
          posesRef={posesRef}
          groupRefs={groupRefs}
        />
      ))}
    </group>
  );
}
