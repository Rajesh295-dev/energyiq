import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EvVehicleCategory, EvVehicleStateDto } from '../../../../types/api';
import { loadCompressedGlb } from '../../lib/assetLoader';
import { createContactShadowTexture, createLightPoolTexture } from '../materials';
import {
  AMBIENT_FLEET_SPECS,
  buildAmbientCampusLoops,
  buildCampusShuttleGeometries,
  sampleClosedLoop,
  SHUTTLE_WHEEL_SPEC,
  stepAmbientVehicle,
  type AmbientVehicleRuntimeState,
  type AmbientVehicleSpec,
  type TrafficObstacle,
} from './ambientTrafficLogic';
import {
  buildVehicleWheelGeometries,
  createSharedWheelMaterials,
  getCampusSurfaceY,
  getCleanedVehicleBodyTemplate,
  VEHICLE_WHEEL_SPECS,
} from './vehicleRig';
import {
  buildSecondaryTrafficGraph,
  createInitialSecondaryStates,
  SECONDARY_TRAFFIC_SPECS,
  stepSecondaryCommuter,
  type SecondaryCommuterState,
} from './secondaryTrafficLogic';

interface AmbientCampusTrafficProps {
  /** Authoritative backend EVs used strictly for read-only yield / collision avoidance. */
  evVehicles: EvVehicleStateDto[];
  nightFactor: number;
  reducedMotion: boolean;
}

const COMMUTER_MODEL_PATHS: Partial<Record<EvVehicleCategory, string>> = {
  COMPACT_EV: '/assets/models/compact-ev.glb',
  HATCHBACK: '/assets/models/hatchback-ev.glb',
  SEDAN: '/assets/models/sedan-ev.glb',
};

const WHEEL_LOCAL_COORDS = (wSpec: AmbientVehicleSpec['wheelSpec']): Array<[number, number, boolean]> => [
  [-wSpec.wheelOffsetX, wSpec.wheelOffsetZ, true], // Front right (steer)
  [wSpec.wheelOffsetX, wSpec.wheelOffsetZ, true], // Front left (steer)
  [-wSpec.wheelOffsetX, -wSpec.wheelOffsetZ, false], // Rear right
  [wSpec.wheelOffsetX, -wSpec.wheelOffsetZ, false], // Rear left
];

function AmbientCommuterBody({
  colorHex,
  headlightsActive,
  brakeLit,
  cleanedTemplate,
  isHeroSliceVehicle = false,
}: {
  colorHex: string;
  headlightsActive: boolean;
  brakeLit: boolean;
  cleanedTemplate: THREE.Group;
  isHeroSliceVehicle?: boolean;
}) {
  const { clonedRoot, dynamicMats } = useMemo(() => {
    const root = cleanedTemplate.clone(true);
    const paintMats: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [];
    const hlMats: THREE.MeshStandardMaterial[] = [];
    const tlMats: THREE.MeshStandardMaterial[] = [];
    const ownedExtra: THREE.Material[] = [];

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const cloneMat = (m: THREE.Material): THREE.Material => {
        const name = (m.name || '').toLowerCase();
        // Phase B hero vehicle: clearcoat metallic paint + physical HDRI-reflective glasshouse
        if (isHeroSliceVehicle && name.includes('car_paint')) {
          const phys = new THREE.MeshPhysicalMaterial({
            color: colorHex,
            roughness: 0.22,
            metalness: 0.44,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.45,
          });
          paintMats.push(phys);
          return phys;
        }
        if (isHeroSliceVehicle && name.includes('glass_tinted')) {
          const glass = new THREE.MeshPhysicalMaterial({
            color: '#101a24',
            roughness: 0.05,
            metalness: 0.14,
            clearcoat: 1.0,
            clearcoatRoughness: 0.03,
            reflectivity: 1.0,
            envMapIntensity: 1.6,
          });
          ownedExtra.push(glass);
          return glass;
        }
        if (name.includes('car_paint') || name.includes('headlight') || name.includes('taillight')) {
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

    return { clonedRoot: root, dynamicMats: { paintMats, hlMats, tlMats, ownedExtra } };
  }, [cleanedTemplate, isHeroSliceVehicle, colorHex]);

  useEffect(() => {
    return () => {
      dynamicMats.paintMats.forEach((m) => m.dispose());
      dynamicMats.hlMats.forEach((m) => m.dispose());
      dynamicMats.tlMats.forEach((m) => m.dispose());
      dynamicMats.ownedExtra.forEach((m) => m.dispose());
    };
  }, [dynamicMats]);

  useEffect(() => {
    for (const m of dynamicMats.paintMats) {
      m.color.set(colorHex);
      if (isHeroSliceVehicle) {
        m.roughness = 0.22;
        m.metalness = 0.44;
      } else {
        m.roughness = 0.28;
        m.metalness = 0.28;
      }
    }
    for (const m of dynamicMats.hlMats) {
      m.color.set(headlightsActive ? '#fffbe8' : '#d5dde3');
      m.emissive.set('#fff3c4');
      m.emissiveIntensity = headlightsActive ? 3.2 : 0.0;
    }
    for (const m of dynamicMats.tlMats) {
      m.color.set(brakeLit ? '#ff3b30' : '#6c1e1e');
      m.emissive.set('#ef4444');
      m.emissiveIntensity = brakeLit ? 2.2 : 0.0;
    }
  }, [dynamicMats, colorHex, headlightsActive, brakeLit, isHeroSliceVehicle]);

  return <primitive object={clonedRoot} />;
}

/**
 * Lightweight, strictly decorative non-EV campus loop traffic layer:
 * - 1 Campus Loop Shuttle (original merged procedural transit geometry) + 3 neutral commuters
 *   reusing cached Meshopt GLB chassis templates with upright articulated wheels.
 * - Instanced wheels/arches/contact shadows keep draw-call overhead minimal.
 * - Never touches backend telemetry, EV counts, charging bays, or energy calculations.
 */
export function AmbientCampusTraffic({
  evVehicles,
  nightFactor,
  reducedMotion,
}: AmbientCampusTrafficProps) {
  const { gl, invalidate } = useThree();
  const loops = useMemo(() => buildAmbientCampusLoops(), []);
  const secondaryGraph = useMemo(() => buildSecondaryTrafficGraph(), []);
  const shuttleGeos = useMemo(() => buildCampusShuttleGeometries(), []);
  const wheelMats = useMemo(() => createSharedWheelMaterials(), []);
  const commuterWheelGeos = useMemo(() => buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.SEDAN), []);
  const shuttleWheelGeos = useMemo(() => buildVehicleWheelGeometries(SHUTTLE_WHEEL_SPEC), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const shadowPlaneGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const headlightPoolGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(2.5, 4.2);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  const shuttleMats = useMemo(
    () => ({
      ivory: new THREE.MeshStandardMaterial({ color: '#efeade', roughness: 0.36, metalness: 0.08 }),
      sage: new THREE.MeshStandardMaterial({ color: '#3b6b52', roughness: 0.42, metalness: 0.12 }),
      glass: new THREE.MeshStandardMaterial({ color: '#22313b', roughness: 0.12, metalness: 0.62 }),
      trim: new THREE.MeshStandardMaterial({ color: '#24292e', roughness: 0.72, metalness: 0.18 }),
      headlight: new THREE.MeshStandardMaterial({
        color: '#dde4ea',
        emissive: '#fff3c4',
        emissiveIntensity: 0,
        roughness: 0.18,
      }),
      taillight: new THREE.MeshStandardMaterial({
        color: '#7a2222',
        emissive: '#ef4444',
        emissiveIntensity: 0,
        roughness: 0.25,
      }),
    }),
    [],
  );

  const [cleanTemplates, setCleanTemplates] = useState<Partial<Record<EvVehicleCategory, THREE.Group>>>({});

  useEffect(() => {
    let cancelled = false;
    const entries = Object.entries(COMMUTER_MODEL_PATHS) as Array<[EvVehicleCategory, string]>;
    Promise.allSettled(
      entries.map(async ([cat, url]) => {
        const gltf = await loadCompressedGlb(url, gl);
        return [cat, getCleanedVehicleBodyTemplate(gltf.scene, cat)] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const loaded: Partial<Record<EvVehicleCategory, THREE.Group>> = {};
      for (const r of results) {
        if (r.status === 'fulfilled') loaded[r.value[0]] = r.value[1];
      }
      setCleanTemplates(loaded);
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [gl, invalidate]);

  useEffect(() => {
    const headlightsOn = nightFactor > 0.35;
    shuttleMats.headlight.color.set(headlightsOn ? '#fffbe8' : '#dde4ea');
    shuttleMats.headlight.emissiveIntensity = headlightsOn ? 3.2 : 0.0;
    shuttleMats.taillight.color.set(headlightsOn ? '#ff3b30' : '#7a2222');
    shuttleMats.taillight.emissiveIntensity = headlightsOn ? 1.8 : 0.0;
  }, [nightFactor, shuttleMats]);

  useEffect(() => {
    return () => {
      shuttleGeos.dispose();
      wheelMats.dispose();
      commuterWheelGeos.tireGeo.dispose();
      commuterWheelGeos.rimGeo.dispose();
      commuterWheelGeos.hubGeo.dispose();
      commuterWheelGeos.wellArchGeo.dispose();
      shuttleWheelGeos.tireGeo.dispose();
      shuttleWheelGeos.rimGeo.dispose();
      shuttleWheelGeos.hubGeo.dispose();
      shuttleWheelGeos.wellArchGeo.dispose();
      contactShadowTex.dispose();
      poolTex.dispose();
      shadowPlaneGeo.dispose();
      headlightPoolGeo.dispose();
      Object.values(shuttleMats).forEach((m) => m.dispose());
    };
  }, [
    shuttleGeos,
    wheelMats,
    commuterWheelGeos,
    shuttleWheelGeos,
    contactShadowTex,
    poolTex,
    shadowPlaneGeo,
    headlightPoolGeo,
    shuttleMats,
  ]);

  const initialStates = useMemo<AmbientVehicleRuntimeState[]>(
    () =>
      AMBIENT_FLEET_SPECS.map((spec) => {
        const loop = loops[spec.direction];
        const pose = sampleClosedLoop(loop, spec.initialProgress);
        return {
          id: spec.id,
          spec,
          progress: spec.initialProgress,
          distanceM: spec.initialProgress * loop.totalLength,
          speedMps: reducedMotion ? 0 : spec.cruiseSpeedMps * 0.85,
          x: pose.x,
          y: getCampusSurfaceY(pose.x, pose.z),
          z: pose.z,
          headingRad: pose.headingRad,
          wheelAngle: 0,
          steerAngle: 0,
          pitchRad: 0,
          dwellRemainingSec: 0,
          lastDwellIndex: -1,
          simTimeSec: 0,
        };
      }),
    [loops, reducedMotion],
  );

  const statesRef = useRef<AmbientVehicleRuntimeState[]>(initialStates);
  const initialSecondaryStates = useMemo<SecondaryCommuterState[]>(
    () => createInitialSecondaryStates(secondaryGraph, reducedMotion),
    [secondaryGraph, reducedMotion],
  );
  const secondaryStatesRef = useRef<SecondaryCommuterState[]>(initialSecondaryStates);
  const evVehiclesRef = useRef<EvVehicleStateDto[]>(evVehicles);
  const rootRefs = useRef<Array<THREE.Group | null>>([]);
  const chassisRefs = useRef<Array<THREE.Group | null>>([]);
  const secRootRefs = useRef<Array<THREE.Group | null>>([]);
  const secChassisRefs = useRef<Array<THREE.Group | null>>([]);
  const shadowInstRef = useRef<THREE.InstancedMesh | null>(null);
  const commuterTireRef = useRef<THREE.InstancedMesh | null>(null);
  const commuterRimRef = useRef<THREE.InstancedMesh | null>(null);
  const commuterHubRef = useRef<THREE.InstancedMesh | null>(null);
  const commuterArchRef = useRef<THREE.InstancedMesh | null>(null);
  const shuttleTireRef = useRef<THREE.InstancedMesh | null>(null);
  const shuttleRimRef = useRef<THREE.InstancedMesh | null>(null);
  const shuttleHubRef = useRef<THREE.InstancedMesh | null>(null);
  const shuttleArchRef = useRef<THREE.InstancedMesh | null>(null);

  const obstaclesScratchRef = useRef<TrafficObstacle[]>([]);
  const vehicleDummy = useMemo(() => new THREE.Object3D(), []);
  const wheelDummy = useMemo(() => new THREE.Object3D(), []);
  const archDummy = useMemo(() => new THREE.Object3D(), []);
  const parentMat = useMemo(() => new THREE.Matrix4(), []);
  const localMat = useMemo(() => new THREE.Matrix4(), []);
  const worldMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    evVehiclesRef.current = evVehicles;
  }, [evVehicles]);

  // Apply initial / reduced-motion static matrices without triggering per-frame redraws
  const applyVisualTransforms = useMemo(
    () => () => {
      const states = statesRef.current;
      const secStates = secondaryStatesRef.current;
      let commuterWheelIdx = 0;
      let shuttleWheelIdx = 0;
      let shadowIdx = 0;

      for (let i = 0; i < states.length; i += 1) {
        const s = states[i];
        const root = rootRefs.current[i];
        if (root) {
          root.position.set(s.x, s.y, s.z);
          root.rotation.set(0, s.headingRad, 0);
        }
        const chassis = chassisRefs.current[i];
        if (chassis) {
          chassis.rotation.x = s.pitchRad;
        }

        // Instanced ground contact shadow
        if (shadowInstRef.current) {
          vehicleDummy.position.set(s.x, s.y + 0.008, s.z);
          vehicleDummy.rotation.set(0, s.headingRad, 0);
          vehicleDummy.scale.set(
            s.spec.wheelSpec.chassisWidth * 1.42,
            1,
            s.spec.wheelSpec.length * 1.14,
          );
          vehicleDummy.updateMatrix();
          shadowInstRef.current.setMatrixAt(shadowIdx++, vehicleDummy.matrix);
        }

        // Parent matrix for wheel assemblies (exact vehicle pose)
        vehicleDummy.position.set(s.x, s.y, s.z);
        vehicleDummy.rotation.set(0, s.headingRad, 0);
        vehicleDummy.scale.set(1, 1, 1);
        vehicleDummy.updateMatrix();
        parentMat.copy(vehicleDummy.matrix);

        const coords = WHEEL_LOCAL_COORDS(s.spec.wheelSpec);
        const wRadius = s.spec.wheelSpec.wheelRadius;
        const isShuttle = s.spec.kind === 'SHUTTLE';
        const baseTireW = isShuttle ? SHUTTLE_WHEEL_SPEC.tireWidth : VEHICLE_WHEEL_SPECS.SEDAN.tireWidth;
        const baseRadius = isShuttle ? SHUTTLE_WHEEL_SPEC.wheelRadius : VEHICLE_WHEEL_SPECS.SEDAN.wheelRadius;
        const sx = s.spec.wheelSpec.tireWidth / baseTireW;
        const syz = wRadius / baseRadius;

        for (let w = 0; w < 4; w += 1) {
          const [wx, wz, isFront] = coords[w];
          const steer = isFront ? s.steerAngle : 0;

          // Spinning wheel transform (exact ground contact across SEDAN/HATCHBACK/COMPACT_EV radii)
          wheelDummy.position.set(wx, wRadius, wz);
          wheelDummy.rotation.order = 'YXZ';
          wheelDummy.rotation.set(s.wheelAngle, steer, 0);
          wheelDummy.scale.set(sx, syz, syz);
          wheelDummy.updateMatrix();
          worldMat.multiplyMatrices(parentMat, wheelDummy.matrix);

          // Non-spinning arch liner aligned tightly at axle height inside fender lip
          archDummy.position.set(wx * 0.96, wRadius, wz);
          archDummy.rotation.order = 'YXZ';
          archDummy.rotation.set(s.pitchRad * 0.3, 0, 0);
          archDummy.scale.set(sx, syz, syz);
          archDummy.updateMatrix();
          localMat.multiplyMatrices(parentMat, archDummy.matrix);

          if (isShuttle) {
            shuttleTireRef.current?.setMatrixAt(shuttleWheelIdx, worldMat);
            shuttleRimRef.current?.setMatrixAt(shuttleWheelIdx, worldMat);
            shuttleHubRef.current?.setMatrixAt(shuttleWheelIdx, worldMat);
            shuttleArchRef.current?.setMatrixAt(shuttleWheelIdx, localMat);
            shuttleWheelIdx += 1;
          } else {
            commuterTireRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
            commuterRimRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
            commuterHubRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
            commuterArchRef.current?.setMatrixAt(commuterWheelIdx, localMat);
            commuterWheelIdx += 1;
          }
        }
      }

      // Secondary access road bidirectional commuters (reusing exact instanced wheel & shadow pools)
      for (let i = 0; i < secStates.length; i += 1) {
        const s = secStates[i];
        const hidden = s.phase === 'OFFSCREEN_DWELL';
        const root = secRootRefs.current[i];
        if (root) {
          root.visible = !hidden;
          root.position.set(s.x, s.y, s.z);
          root.rotation.set(0, s.headingRad, 0);
        }
        const chassis = secChassisRefs.current[i];
        if (chassis) {
          chassis.rotation.x = s.pitchRad;
        }
        if (shadowInstRef.current) {
          if (hidden) {
            vehicleDummy.position.set(0, -100, 0);
            vehicleDummy.scale.set(0.001, 0.001, 0.001);
          } else {
            vehicleDummy.position.set(s.x, s.y + 0.008, s.z);
            vehicleDummy.rotation.set(0, s.headingRad, 0);
            vehicleDummy.scale.set(
              s.spec.wheelSpec.chassisWidth * 1.42,
              1,
              s.spec.wheelSpec.length * 1.14,
            );
          }
          vehicleDummy.updateMatrix();
          shadowInstRef.current.setMatrixAt(shadowIdx++, vehicleDummy.matrix);
        }

        vehicleDummy.position.set(s.x, hidden ? -100 : s.y, s.z);
        vehicleDummy.rotation.set(0, s.headingRad, 0);
        vehicleDummy.scale.set(1, 1, 1);
        vehicleDummy.updateMatrix();
        parentMat.copy(vehicleDummy.matrix);

        const coords = WHEEL_LOCAL_COORDS(s.spec.wheelSpec);
        const wRadius = s.spec.wheelSpec.wheelRadius;
        const sx = s.spec.wheelSpec.tireWidth / VEHICLE_WHEEL_SPECS.SEDAN.tireWidth;
        const syz = wRadius / VEHICLE_WHEEL_SPECS.SEDAN.wheelRadius;
        for (let w = 0; w < 4; w += 1) {
          const [wx, wz, isFront] = coords[w];
          const steer = isFront ? s.steerAngle : 0;
          wheelDummy.position.set(wx, wRadius, wz);
          wheelDummy.rotation.order = 'YXZ';
          wheelDummy.rotation.set(s.wheelAngle, steer, 0);
          wheelDummy.scale.set(hidden ? 0.001 : sx, hidden ? 0.001 : syz, hidden ? 0.001 : syz);
          wheelDummy.updateMatrix();
          worldMat.multiplyMatrices(parentMat, wheelDummy.matrix);

          archDummy.position.set(wx * 0.96, wRadius, wz);
          archDummy.rotation.order = 'YXZ';
          archDummy.rotation.set(s.pitchRad * 0.3, 0, 0);
          archDummy.scale.set(hidden ? 0.001 : sx, hidden ? 0.001 : syz, hidden ? 0.001 : syz);
          archDummy.updateMatrix();
          localMat.multiplyMatrices(parentMat, archDummy.matrix);

          commuterTireRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
          commuterRimRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
          commuterHubRef.current?.setMatrixAt(commuterWheelIdx, worldMat);
          commuterArchRef.current?.setMatrixAt(commuterWheelIdx, localMat);
          commuterWheelIdx += 1;
        }
      }

      if (shadowInstRef.current) shadowInstRef.current.instanceMatrix.needsUpdate = true;
      [
        commuterTireRef.current,
        commuterRimRef.current,
        commuterHubRef.current,
        commuterArchRef.current,
        shuttleTireRef.current,
        shuttleRimRef.current,
        shuttleHubRef.current,
        shuttleArchRef.current,
      ].forEach((mesh) => {
        if (mesh) mesh.instanceMatrix.needsUpdate = true;
      });
    },
    [vehicleDummy, wheelDummy, archDummy, parentMat, localMat, worldMat],
  );

  useEffect(() => {
    statesRef.current = initialStates;
    secondaryStatesRef.current = initialSecondaryStates;
    applyVisualTransforms();
    invalidate();
  }, [initialStates, initialSecondaryStates, applyVisualTransforms, invalidate]);

  useFrame((_, delta) => {
    if (reducedMotion) return;
    // Step smoothly every vsync under frameloop="demand" so animation never stalls at >=60 Hz.
    const stepDt = Math.min(Math.max(delta, 0.001), 0.08);

    // Build unified obstacle list (peer ambient vehicles + secondary road commuters + active authoritative EVs)
    const obstacles = obstaclesScratchRef.current;
    obstacles.length = 0;
    for (const s of statesRef.current) {
      obstacles.push({
        id: s.id,
        x: s.x,
        z: s.z,
        headingRad: s.headingRad,
        halfLength: s.spec.wheelSpec.halfLength,
      });
    }
    for (const s of secondaryStatesRef.current) {
      if (s.phase === 'OFFSCREEN_DWELL') continue;
      obstacles.push({
        id: s.id,
        x: s.x,
        z: s.z,
        headingRad: s.headingRad,
        halfLength: s.spec.wheelSpec.halfLength,
      });
    }
    for (const ev of evVehiclesRef.current) {
      if (ev.status === 'EXITED') continue;
      const wSpec = VEHICLE_WHEEL_SPECS[ev.category] ?? VEHICLE_WHEEL_SPECS.SEDAN;
      obstacles.push({
        id: ev.vehicleId,
        x: ev.positionX,
        z: ev.positionZ,
        headingRad: ev.headingRad,
        halfLength: wSpec.halfLength,
      });
    }

    for (const s of statesRef.current) {
      stepAmbientVehicle(s, loops[s.spec.direction], obstacles, getCampusSurfaceY, stepDt);
    }
    for (const s of secondaryStatesRef.current) {
      stepSecondaryCommuter(s, secondaryGraph, obstacles, stepDt);
    }

    // Expose live read-only decorative traffic telemetry for automated movement verification
    (window as unknown as { __ENERGYIQ_SECONDARY_TRAFFIC__?: unknown }).__ENERGYIQ_SECONDARY_TRAFFIC__ =
      secondaryStatesRef.current.map((s) => ({
        id: s.id,
        phase: s.phase,
        distM: Number(s.distM.toFixed(2)),
        x: Number(s.x.toFixed(2)),
        y: Number(s.y.toFixed(3)),
        z: Number(s.z.toFixed(2)),
        headingRad: Number(s.headingRad.toFixed(3)),
        speedMps: Number(s.speedMps.toFixed(2)),
        steerAngle: Number(s.steerAngle.toFixed(3)),
        wheelAngle: Number(s.wheelAngle.toFixed(3)),
        yieldActive: s.yieldActive,
      }));

    applyVisualTransforms();
    invalidate();
  });

  const headlightsActive = nightFactor > 0.35;
  const totalCommuterWheels = (3 + SECONDARY_TRAFFIC_SPECS.length) * 4;
  const totalShadows = AMBIENT_FLEET_SPECS.length + SECONDARY_TRAFFIC_SPECS.length;

  return (
    <group
      name="campus-ambient-traffic"
      userData={{ provenance: 'DECORATIVE_AMBIENT_NON_EV', countsAsEv: false }}
    >
      {/* Instanced ground contact shadows for all ambient + secondary road vehicles (1 draw call) */}
      <instancedMesh
        ref={shadowInstRef}
        args={[shadowPlaneGeo, undefined, totalShadows]}
        frustumCulled={false}
      >
        <meshBasicMaterial map={contactShadowTex} transparent opacity={0.78} depthWrite={false} />
      </instancedMesh>

      {/* Instanced upright wheels & arches for all commuter sedans/hatchbacks/compacts (4 draw calls) */}
      <instancedMesh
        ref={commuterTireRef}
        args={[commuterWheelGeos.tireGeo, wheelMats.tireMat, totalCommuterWheels]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={commuterRimRef}
        args={[commuterWheelGeos.rimGeo, wheelMats.rimMat, totalCommuterWheels]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={commuterHubRef}
        args={[commuterWheelGeos.hubGeo, wheelMats.hubMat, totalCommuterWheels]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={commuterArchRef}
        args={[commuterWheelGeos.wellArchGeo, wheelMats.wellMat, totalCommuterWheels]}
        frustumCulled={false}
      />

      {/* Instanced upright wheels & arches for 1 Campus Loop Shuttle (4 draw calls) */}
      <instancedMesh
        ref={shuttleTireRef}
        args={[shuttleWheelGeos.tireGeo, wheelMats.tireMat, 4]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={shuttleRimRef}
        args={[shuttleWheelGeos.rimGeo, wheelMats.rimMat, 4]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shuttleHubRef}
        args={[shuttleWheelGeos.hubGeo, wheelMats.hubMat, 4]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shuttleArchRef}
        args={[shuttleWheelGeos.wellArchGeo, wheelMats.wellMat, 4]}
        frustumCulled={false}
      />

      {AMBIENT_FLEET_SPECS.map((spec, idx) => {
        const init = initialStates[idx];
        const isShuttle = spec.kind === 'SHUTTLE';
        const cleaned = !isShuttle ? cleanTemplates[spec.bodyCategory as EvVehicleCategory] : undefined;

        return (
          <group
            key={spec.id}
            name={spec.id}
            ref={(el) => {
              rootRefs.current[idx] = el;
            }}
            position={[init.x, init.y, init.z]}
            rotation={[0, init.headingRad, 0]}
            userData={{ provenance: 'DECORATIVE_AMBIENT_NON_EV', countsAsEv: false }}
          >
            <group
              ref={(el) => {
                chassisRefs.current[idx] = el;
              }}
            >
              {isShuttle ? (
                <>
                  <mesh geometry={shuttleGeos.bodyIvoryGeo} material={shuttleMats.ivory} castShadow receiveShadow />
                  <mesh geometry={shuttleGeos.liverySageGeo} material={shuttleMats.sage} castShadow receiveShadow />
                  <mesh geometry={shuttleGeos.glassGeo} material={shuttleMats.glass} receiveShadow />
                  <mesh geometry={shuttleGeos.trimDarkGeo} material={shuttleMats.trim} castShadow />
                  <mesh geometry={shuttleGeos.headlightGeo} material={shuttleMats.headlight} />
                  <mesh geometry={shuttleGeos.taillightGeo} material={shuttleMats.taillight} />
                </>
              ) : cleaned ? (
                <AmbientCommuterBody
                  colorHex={spec.colorHex}
                  headlightsActive={headlightsActive}
                  brakeLit={headlightsActive}
                  cleanedTemplate={cleaned}
                  isHeroSliceVehicle={spec.id === 'ambient-commuter-01'}
                />
              ) : (
                <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
                  <boxGeometry args={[spec.wheelSpec.chassisWidth * 0.92, 0.54, spec.wheelSpec.length * 0.95]} />
                  <meshStandardMaterial color={spec.colorHex} roughness={0.32} metalness={0.25} />
                </mesh>
              )}
            </group>

            {headlightsActive && (
              <mesh
                geometry={headlightPoolGeo}
                position={[0, 0.02, spec.wheelSpec.halfLength + 2.1]}
              >
                <meshBasicMaterial
                  map={poolTex}
                  color="#fff2c2"
                  transparent
                  opacity={0.36}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}
      {SECONDARY_TRAFFIC_SPECS.map((spec, idx) => {
        const init = initialSecondaryStates[idx];
        const cleaned = cleanTemplates[spec.bodyCategory];

        return (
          <group
            key={spec.id}
            name={spec.id}
            ref={(el) => {
              secRootRefs.current[idx] = el;
            }}
            position={[init.x, init.y, init.z]}
            rotation={[0, init.headingRad, 0]}
            userData={{ provenance: 'DECORATIVE_SECONDARY_ACCESS_NON_EV', countsAsEv: false }}
          >
            <group
              ref={(el) => {
                secChassisRefs.current[idx] = el;
              }}
            >
              {cleaned ? (
                <AmbientCommuterBody
                  colorHex={spec.colorHex}
                  headlightsActive={headlightsActive}
                  brakeLit={headlightsActive}
                  cleanedTemplate={cleaned}
                />
              ) : (
                <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
                  <boxGeometry args={[spec.wheelSpec.chassisWidth * 0.92, 0.54, spec.wheelSpec.length * 0.95]} />
                  <meshStandardMaterial color={spec.colorHex} roughness={0.32} metalness={0.25} />
                </mesh>
              )}
            </group>

            {headlightsActive && (
              <mesh
                geometry={headlightPoolGeo}
                position={[0, 0.02, spec.wheelSpec.halfLength + 2.1]}
              >
                <meshBasicMaterial
                  map={poolTex}
                  color="#fff2c2"
                  transparent
                  opacity={0.36}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}
