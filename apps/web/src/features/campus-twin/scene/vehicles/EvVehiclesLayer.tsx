import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EvVehicleCategory, EvVehicleStateDto } from '../../../../types/api';
import { loadCompressedGlb } from '../../lib/assetLoader';
import { createContactShadowTexture, createLightPoolTexture } from '../materials';
import { lerpAngle, shortestAngleDelta, VEHICLE_SILHOUETTES } from './vehicleGeometry';
import {
  buildVehicleWheelGeometries,
  createSharedWheelMaterials,
  getCampusSurfaceY,
  getCleanedVehicleBodyTemplate,
  VEHICLE_WHEEL_SPECS,
  type SharedWheelMaterials,
  type VehicleWheelGeometries,
} from './vehicleRig';

interface EvVehiclesLayerProps {
  vehicles: EvVehicleStateDto[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  reducedMotion: boolean;
  isStale: boolean;
}

interface PoseRefState {
  x: number;
  y: number;
  z: number;
  heading: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetHeading: number;
  wheelAngle: number;
  steerAngle: number;
  lastSpeed: number;
  pitchRad: number;
  wheelRadius: number;
  wheelbase: number;
}

interface VehicleDomRefs {
  root: THREE.Group | null;
  chassis: THREE.Group | null;
  frontSteerL: THREE.Group | null;
  frontSteerR: THREE.Group | null;
  wheels: Array<THREE.Group | null>;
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

function SculptedVehicleBody({
  colorHex,
  headlightsActive,
  brakeLit,
  isCharging,
  cleanedTemplate,
}: {
  colorHex: string;
  headlightsActive: boolean;
  brakeLit: boolean;
  isCharging: boolean;
  cleanedTemplate: THREE.Group;
}) {
  const { clonedRoot, dynamicMats } = useMemo(() => {
    const root = cleanedTemplate.clone(true);
    const paintMats: THREE.MeshStandardMaterial[] = [];
    const hlMats: THREE.MeshStandardMaterial[] = [];
    const tlMats: THREE.MeshStandardMaterial[] = [];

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

    return { clonedRoot: root, dynamicMats: { paintMats, hlMats, tlMats } };
  }, [cleanedTemplate]);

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
  cleanTemplates,
  wheelGeosByCat,
  wheelMats,
  posesRef,
  refsMap,
}: {
  vehicle: EvVehicleStateDto;
  isSelected: boolean;
  onSelect: () => void;
  poolTex: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  cleanTemplates: Partial<Record<EvVehicleCategory, THREE.Group>>;
  wheelGeosByCat: Record<EvVehicleCategory, VehicleWheelGeometries>;
  wheelMats: SharedWheelMaterials;
  posesRef: React.MutableRefObject<Map<string, PoseRefState>>;
  refsMap: React.MutableRefObject<Map<string, VehicleDomRefs>>;
}) {
  const spec = VEHICLE_SILHOUETTES[vehicle.category] ?? VEHICLE_SILHOUETTES.SEDAN;
  const wSpec = VEHICLE_WHEEL_SPECS[vehicle.category] ?? VEHICLE_WHEEL_SPECS.SEDAN;
  const wGeo = wheelGeosByCat[vehicle.category] ?? wheelGeosByCat.SEDAN;
  const wheelY = wSpec.wheelRadius;
  const bodyY = wSpec.wheelRadius * 0.85 + spec.bodyHeight / 2;
  const cabinY = bodyY + spec.bodyHeight / 2 + spec.cabinHeight / 2 - 0.03;
  const frontZ = spec.length / 2;
  const headlightsActive = vehicle.headlightsOn && vehicle.status !== 'EXITED';
  const brakeLit = headlightsActive || vehicle.status === 'WAITING' || vehicle.status === 'PARKING';
  const isCharging = vehicle.status === 'CHARGING';
  const ringColor = STATUS_RING_COLORS[vehicle.status] ?? '#145a32';
  const initialPose = posesRef.current.get(vehicle.vehicleId);
  const ix = initialPose?.x ?? vehicle.positionX;
  const iz = initialPose?.z ?? vehicle.positionZ;
  const iy = initialPose?.y ?? getCampusSurfaceY(ix, iz);
  const ih = initialPose?.heading ?? vehicle.headingRad;
  const cleanedTemplate = cleanTemplates[vehicle.category];

  const ensureEntry = () => {
    let entry = refsMap.current.get(vehicle.vehicleId);
    if (!entry) {
      entry = {
        root: null,
        chassis: null,
        frontSteerL: null,
        frontSteerR: null,
        wheels: [null, null, null, null],
      };
      refsMap.current.set(vehicle.vehicleId, entry);
    }
    return entry;
  };

  return (
    <group
      ref={(el) => {
        if (el) {
          ensureEntry().root = el;
        } else {
          refsMap.current.delete(vehicle.vehicleId);
        }
      }}
      name={`ev-vehicle-${vehicle.vehicleId}`}
      position={[ix, iy, iz]}
      rotation={[0, ih, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Crisp contact ambient-occlusion shadow directly underneath tires & chassis */}
      <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[wSpec.chassisWidth * 1.44, wSpec.length * 1.15]} />
        <meshBasicMaterial map={contactShadowTex} transparent opacity={0.82} depthWrite={false} />
      </mesh>

      {/* Selected or queuing highlight ring */}
      {(isSelected || vehicle.status === 'WAITING') && (
        <mesh position={[0, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[spec.length * 0.54, spec.length * 0.62, 28]} />
          <meshBasicMaterial color={ringColor} transparent opacity={isSelected ? 0.92 : 0.65} depthWrite={false} />
        </mesh>
      )}

      {/* Articulated Chassis Group (subtle pitch on acceleration / braking) */}
      <group
        ref={(el) => {
          if (el) ensureEntry().chassis = el;
        }}
      >
        {cleanedTemplate ? (
          <SculptedVehicleBody
            colorHex={vehicle.colorHex}
            headlightsActive={headlightsActive}
            brakeLit={brakeLit}
            isCharging={isCharging}
            cleanedTemplate={cleanedTemplate}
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

        {/* Recessed dark upper wheel-well arch liners (strictly >= axle height, never clip ground) */}
        {[
          [-wSpec.wheelOffsetX * 0.96, wSpec.wheelOffsetZ],
          [wSpec.wheelOffsetX * 0.96, wSpec.wheelOffsetZ],
          [-wSpec.wheelOffsetX * 0.96, -wSpec.wheelOffsetZ],
          [wSpec.wheelOffsetX * 0.96, -wSpec.wheelOffsetZ],
        ].map(([wx, wz], idx) => (
          <mesh
            key={`arch-${idx}`}
            position={[wx, wheelY, wz]}
            geometry={wGeo.wellArchGeo}
            material={wheelMats.wellMat}
          />
        ))}
      </group>

      {/* Front Left Wheel (steer pivot -> spin group) */}
      <group
        position={[-wSpec.wheelOffsetX, wheelY, wSpec.wheelOffsetZ]}
        ref={(el) => {
          if (el) ensureEntry().frontSteerL = el;
        }}
      >
        <group
          ref={(el) => {
            if (el) ensureEntry().wheels[0] = el;
          }}
        >
          <mesh geometry={wGeo.tireGeo} material={wheelMats.tireMat} castShadow />
          <mesh geometry={wGeo.hubGeo} material={wheelMats.hubMat} />
          <mesh geometry={wGeo.rimGeo} material={wheelMats.rimMat} />
        </group>
      </group>

      {/* Front Right Wheel (steer pivot -> spin group) */}
      <group
        position={[wSpec.wheelOffsetX, wheelY, wSpec.wheelOffsetZ]}
        ref={(el) => {
          if (el) ensureEntry().frontSteerR = el;
        }}
      >
        <group
          ref={(el) => {
            if (el) ensureEntry().wheels[1] = el;
          }}
        >
          <mesh geometry={wGeo.tireGeo} material={wheelMats.tireMat} castShadow />
          <mesh geometry={wGeo.hubGeo} material={wheelMats.hubMat} />
          <mesh geometry={wGeo.rimGeo} material={wheelMats.rimMat} />
        </group>
      </group>

      {/* Rear Left Wheel (spin group only) */}
      <group
        position={[-wSpec.wheelOffsetX, wheelY, -wSpec.wheelOffsetZ]}
        ref={(el) => {
          if (el) ensureEntry().wheels[2] = el;
        }}
      >
        <mesh geometry={wGeo.tireGeo} material={wheelMats.tireMat} castShadow />
        <mesh geometry={wGeo.hubGeo} material={wheelMats.hubMat} />
        <mesh geometry={wGeo.rimGeo} material={wheelMats.rimMat} />
      </group>

      {/* Rear Right Wheel (spin group only) */}
      <group
        position={[wSpec.wheelOffsetX, wheelY, -wSpec.wheelOffsetZ]}
        ref={(el) => {
          if (el) ensureEntry().wheels[3] = el;
        }}
      >
        <mesh geometry={wGeo.tireGeo} material={wheelMats.tireMat} castShadow />
        <mesh geometry={wGeo.hubGeo} material={wheelMats.hubMat} />
        <mesh geometry={wGeo.rimGeo} material={wheelMats.rimMat} />
      </group>

      {/* Additive warm asphalt headlight beam pool strictly during dusk/night active states */}
      {headlightsActive &&
        (vehicle.status === 'ARRIVING' ||
          vehicle.status === 'EN_ROUTE' ||
          vehicle.status === 'DEPARTING' ||
          vehicle.status === 'PARKING' ||
          vehicle.status === 'WAITING') && (
          <mesh position={[0, 0.02, frontZ + 2.2]} rotation={[-Math.PI / 2, 0, 0]}>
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
    </group>
  );
}

/**
 * Renders backend-authoritative EV vehicles using sculpted Meshopt GLB bodies paired with
 * upright, articulated, ground-grounded 3D wheel assemblies synced to actual displacement and yaw rate.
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
  const refsMap = useRef<Map<string, VehicleDomRefs>>(new Map());
  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  const wheelMats = useMemo(() => createSharedWheelMaterials(), []);
  const wheelGeosByCat = useMemo<Record<EvVehicleCategory, VehicleWheelGeometries>>(
    () => ({
      COMPACT_EV: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.COMPACT_EV),
      HATCHBACK: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.HATCHBACK),
      SEDAN: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.SEDAN),
      SUV: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.SUV),
    }),
    [],
  );
  const [cleanTemplates, setCleanTemplates] = useState<Partial<Record<EvVehicleCategory, THREE.Group>>>({});

  useEffect(() => {
    return () => {
      poolTex.dispose();
      contactShadowTex.dispose();
      wheelMats.dispose();
      Object.values(wheelGeosByCat).forEach((bundle) => {
        bundle.tireGeo.dispose();
        bundle.rimGeo.dispose();
        bundle.hubGeo.dispose();
        bundle.wellArchGeo.dispose();
      });
    };
  }, [poolTex, contactShadowTex, wheelMats, wheelGeosByCat]);

  useEffect(() => {
    let cancelled = false;
    const entries = Object.entries(MODEL_PATHS) as Array<[EvVehicleCategory, string]>;
    Promise.allSettled(
      entries.map(async ([cat, url]) => {
        const gltf = await loadCompressedGlb(url, gl);
        return [cat, getCleanedVehicleBodyTemplate(gltf.scene, cat)] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const loaded: Partial<Record<EvVehicleCategory, THREE.Group>> = {};
      for (const r of results) {
        if (r.status === 'fulfilled') {
          loaded[r.value[0]] = r.value[1];
        }
      }
      setCleanTemplates(loaded);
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
      const wSpec = VEHICLE_WHEEL_SPECS[v.category] ?? VEHICLE_WHEEL_SPECS.SEDAN;
      const targetY = getCampusSurfaceY(v.positionX, v.positionZ);
      const existing = posesRef.current.get(v.vehicleId);
      const jumpDist = existing ? Math.hypot(v.positionX - existing.x, v.positionZ - existing.z) : Infinity;
      if (!existing || reducedMotion || isStale || jumpDist > 12.0) {
        posesRef.current.set(v.vehicleId, {
          x: v.positionX,
          y: targetY,
          z: v.positionZ,
          heading: v.headingRad,
          targetX: v.positionX,
          targetY,
          targetZ: v.positionZ,
          targetHeading: v.headingRad,
          wheelAngle: existing?.wheelAngle ?? 0,
          steerAngle: 0,
          lastSpeed: v.speedMps,
          pitchRad: 0,
          wheelRadius: wSpec.wheelRadius,
          wheelbase: wSpec.wheelbase,
        });
        const refs = refsMap.current.get(v.vehicleId);
        if (refs?.root) {
          refs.root.position.set(v.positionX, targetY, v.positionZ);
          refs.root.rotation.set(0, v.headingRad, 0);
        }
        if (refs?.chassis) refs.chassis.rotation.x = 0;
        if (refs?.frontSteerL) refs.frontSteerL.rotation.y = 0;
        if (refs?.frontSteerR) refs.frontSteerR.rotation.y = 0;
      } else {
        existing.targetX = v.positionX;
        existing.targetY = targetY;
        existing.targetZ = v.positionZ;
        existing.targetHeading = v.headingRad;
        existing.wheelRadius = wSpec.wheelRadius;
        existing.wheelbase = wSpec.wheelbase;
      }
    }
    invalidate();
  }, [vehicles, reducedMotion, isStale, invalidate]);

  useFrame((_, delta) => {
    if (reducedMotion || isStale) return;
    // Never early-return without invalidating under frameloop="demand" (would stall at >60 Hz).
    const stepDt = Math.min(Math.max(delta, 0.001), 0.1);

    const posAlpha = 1 - Math.exp(-stepDt * 5.2);
    const steerAlpha = 1 - Math.exp(-stepDt * 8.5);
    let anyMoving = false;

    posesRef.current.forEach((pose, id) => {
      const dx = pose.targetX - pose.x;
      const dy = pose.targetY - pose.y;
      const dz = pose.targetZ - pose.z;
      const dAng = shortestAngleDelta(pose.heading, pose.targetHeading);
      const distRemaining = Math.hypot(dx, dz);
      const moving = distRemaining > 0.012 || Math.abs(dy) > 0.001 || Math.abs(dAng) > 0.006;

      if (moving) {
        const moveX = dx * posAlpha;
        const moveY = dy * posAlpha;
        const moveZ = dz * posAlpha;
        const yawStep = dAng * posAlpha;

        pose.x += moveX;
        pose.y += moveY;
        pose.z += moveZ;
        pose.heading = lerpAngle(pose.heading, pose.targetHeading, posAlpha);

        // Project motion onto vehicle forward axis (+Z local = sin(h), cos(h))
        const fwdX = Math.sin(pose.heading);
        const fwdZ = Math.cos(pose.heading);
        const signedDs = moveX * fwdX + moveZ * fwdZ;
        const instSpeed = stepDt > 1e-4 ? signedDs / stepDt : 0;

        // Spin wheels strictly by traveled arc length (positive X rotation rolls forward along +Z)
        pose.wheelAngle += signedDs / pose.wheelRadius;

        // Ackermann-style front steering angle from yaw rate vs. linear speed
        const desiredSteer =
          Math.abs(signedDs) > 0.005
            ? THREE.MathUtils.clamp(
                Math.atan2(pose.wheelbase * yawStep, Math.max(Math.abs(signedDs), 0.12)) *
                  (signedDs >= 0 ? 1 : -1),
                -0.42,
                0.42,
              )
            : 0;
        pose.steerAngle += (desiredSteer - pose.steerAngle) * steerAlpha;

        // Subtle longitudinal pitch (nose dips lightly on braking, lifts lightly on launch)
        const accel = stepDt > 1e-4 ? (instSpeed - pose.lastSpeed) / stepDt : 0;
        pose.lastSpeed = instSpeed;
        const desiredPitch = THREE.MathUtils.clamp(-accel * 0.0032, -0.014, 0.014);
        pose.pitchRad += (desiredPitch - pose.pitchRad) * steerAlpha;

        const refs = refsMap.current.get(id);
        if (refs?.root) {
          refs.root.position.set(pose.x, pose.y, pose.z);
          refs.root.rotation.set(0, pose.heading, 0);
        }
        if (refs?.chassis) {
          refs.chassis.rotation.x = pose.pitchRad;
        }
        if (refs?.frontSteerL) refs.frontSteerL.rotation.y = pose.steerAngle;
        if (refs?.frontSteerR) refs.frontSteerR.rotation.y = pose.steerAngle;
        if (refs?.wheels) {
          for (let i = 0; i < 4; i += 1) {
            const wg = refs.wheels[i];
            if (wg) wg.rotation.x = pose.wheelAngle;
          }
        }
        anyMoving = true;
      } else if (Math.abs(pose.steerAngle) > 0.01 || Math.abs(pose.pitchRad) > 0.001) {
        pose.steerAngle *= 1 - steerAlpha;
        pose.pitchRad *= 1 - steerAlpha;
        const refs = refsMap.current.get(id);
        if (refs?.frontSteerL) refs.frontSteerL.rotation.y = pose.steerAngle;
        if (refs?.frontSteerR) refs.frontSteerR.rotation.y = pose.steerAngle;
        if (refs?.chassis) refs.chassis.rotation.x = pose.pitchRad;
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
          cleanTemplates={cleanTemplates}
          wheelGeosByCat={wheelGeosByCat}
          wheelMats={wheelMats}
          posesRef={posesRef}
          refsMap={refsMap}
        />
      ))}
    </group>
  );
}
