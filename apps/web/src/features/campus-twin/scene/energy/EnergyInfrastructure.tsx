import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { EvHubStateDto, EvPortStatus } from '../../../../types/api';
import { loadCompressedGlb } from '../../lib/assetLoader';
import {
  ARCHITECTURAL_COLORS,
  createAsphaltPbrMaps,
  createContactShadowTexture,
  createLightPoolTexture,
  createSolarPanelPbrMaps,
} from '../materials';
import {
  InstancedGlbGroup,
  InstancedPrimitives,
  type InstancedPlacement,
} from '../lib/sceneInstancing';
import { EV_HUB_LAYOUTS, type EvHubLayoutSpec } from '../roadNetwork';
import type { CampusSelectionId } from '../CampusMasterplan';
import type { EvVehicleCategory } from '../../../../types/api';
import {
  buildVehicleWheelGeometries,
  createSharedWheelMaterials,
  getCleanedVehicleBodyTemplate,
  SURFACE_Y,
  VEHICLE_WHEEL_SPECS,
  type SharedWheelMaterials,
  type VehicleWheelGeometries,
} from '../vehicles/vehicleRig';

interface EnergyInfrastructureProps {
  parkingDimPct: number;
  snowCap: boolean;
  isRain?: boolean;
  anisotropy?: number;
  evHubs: EvHubStateDto[];
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId) => void;
}

const PORT_LED_COLOR: Record<EvPortStatus, string> = {
  AVAILABLE: '#94a3b8',
  RESERVED: '#f59e0b',
  CHARGING: '#10b981',
  COMPLETE: '#8b5cf6',
};

function SelectionPad({ w, d, visible }: { w: number; d: number; visible: boolean }) {
  if (!visible) return null;
  const r = Math.hypot(w, d) / 2 + 1.0;
  return (
    <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[r - 0.5, r, 4]} />
      <meshBasicMaterial color={ARCHITECTURAL_COLORS.selectionAccent} transparent opacity={0.88} />
    </mesh>
  );
}

function SculptedGlbClone({
  template,
  tintColor,
}: {
  template: THREE.Group;
  tintColor?: string;
}) {
  const { root, tintedMats } = useMemo(() => {
    const clone = template.clone(true);
    const mats: THREE.MeshStandardMaterial[] = [];
    clone.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      if (tintColor) {
        const swap = (mat: THREE.Material): THREE.Material => {
          if ((mat.name || '').toLowerCase().includes('car_paint')) {
            const c = mat.clone() as THREE.MeshStandardMaterial;
            c.color.set(tintColor);
            mats.push(c);
            return c;
          }
          return mat;
        };
        m.material = Array.isArray(m.material) ? m.material.map(swap) : m.material ? swap(m.material) : m.material;
      }
    });
    return { root: clone, tintedMats: mats };
  }, [template, tintColor]);

  useEffect(() => () => tintedMats.forEach((m) => m.dispose()), [tintedMats]);
  return <primitive object={root} />;
}

/**
 * Renders an EV charging hub directly from canonical EV_HUB_LAYOUTS (`campus-road-graph-v1.json`)
 * covering ALL 26 configured ports (16 EV Hub A + 10 EV Hub B) with sculpted GLB pedestals & PBR asphalt.
 */
function EvHubPlaza({
  layout,
  liveHub,
  snowCap,
  isRain,
  asphaltPbr,
  chargerTemplate,
  contactShadowTex,
  unitPlaneGeo,
  unitBoxGeo,
  selected,
  onSelect,
}: {
  layout: EvHubLayoutSpec;
  liveHub: EvHubStateDto | undefined;
  snowCap: boolean;
  isRain: boolean;
  asphaltPbr: ReturnType<typeof createAsphaltPbrMaps>;
  chargerTemplate: THREE.Group | null;
  contactShadowTex: THREE.CanvasTexture;
  unitPlaneGeo: THREE.PlaneGeometry;
  unitBoxGeo: THREE.BoxGeometry;
  selected: boolean;
  onSelect: () => void;
}) {
  const statusByPort = new Map((liveHub?.ports ?? []).map((p) => [p.portId, p.status]));
  const halfCols = layout.ports.length / 2;
  const northPorts = layout.ports.slice(0, halfCols);
  const southPorts = layout.ports.slice(halfCols);
  const canopyLen = layout.apronWidth - 1.2;

  const { stripePlacements, shadowPlacements, chargerPlacements, wheelStopPlacements, ledByStatus } = useMemo(() => {
    const stripes: InstancedPlacement[] = [];
    const shadows: InstancedPlacement[] = [];
    const chargers: InstancedPlacement[] = [];
    const stops: InstancedPlacement[] = [];
    const leds: Record<EvPortStatus, InstancedPlacement[]> = {
      AVAILABLE: [],
      RESERVED: [],
      CHARGING: [],
      COMPLETE: [],
    };

    northPorts.forEach((np, idx) => {
      const sp = southPorts[idx];
      const localX = np.bayX - layout.centerX;
      const northStatus: EvPortStatus = statusByPort.get(np.portId) ?? 'AVAILABLE';
      const southStatus: EvPortStatus = (sp && statusByPort.get(sp.portId)) ?? 'AVAILABLE';
      const isDc = np.chargerTier === 'DC_FAST' || sp?.chargerTier === 'DC_FAST';

      stripes.push(
        { position: [localX - 0.92, 0.085, -2.35], rotation: [-Math.PI / 2, 0, 0], scale: [0.08, 3.4, 1] },
        { position: [localX - 0.92, 0.085, 2.35], rotation: [-Math.PI / 2, 0, 0], scale: [0.08, 3.4, 1] },
      );
      if (idx === northPorts.length - 1) {
        stripes.push(
          { position: [localX + 0.92, 0.085, -2.35], rotation: [-Math.PI / 2, 0, 0], scale: [0.08, 3.4, 1] },
          { position: [localX + 0.92, 0.085, 2.35], rotation: [-Math.PI / 2, 0, 0], scale: [0.08, 3.4, 1] },
        );
      }

      // Low concrete parking wheel stops guarding the center charger island
      stops.push(
        { position: [localX, 0.125, -0.95], scale: [1.18, 0.09, 0.16] },
        { position: [localX, 0.125, 0.95], scale: [1.18, 0.09, 0.16] },
      );

      shadows.push({
        position: [localX, 0.184, 0],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [0.92, 0.84, 1],
      });
      chargers.push({
        position: [localX, 0.18, 0],
        scale: isDc ? [1.08, 1.06, 1.05] : [1.0, 0.96, 1.0],
      });
      leds[northStatus].push({ position: [localX, 1.44, -0.19], scale: [0.24, 0.09, 0.04] });
      leds[southStatus].push({ position: [localX, 1.44, 0.19], scale: [0.24, 0.09, 0.04] });
    });

    return { stripePlacements: stripes, shadowPlacements: shadows, chargerPlacements: chargers, wheelStopPlacements: stops, ledByStatus: leds };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, liveHub]);

  const sharedMats = useMemo(() => {
    return {
      stripe: new THREE.MeshBasicMaterial({ color: '#e6e8e3' }),
      curb: new THREE.MeshStandardMaterial({
        color: snowCap ? '#d2dce6' : ARCHITECTURAL_COLORS.limestoneDark,
        roughness: 0.82,
      }),
      wheelStop: new THREE.MeshStandardMaterial({
        color: snowCap ? '#c7d2dc' : '#c9c6be',
        roughness: 0.88,
      }),
      shadow: new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.62, depthWrite: false }),
      led: {
        AVAILABLE: new THREE.MeshStandardMaterial({ color: PORT_LED_COLOR.AVAILABLE, emissive: PORT_LED_COLOR.AVAILABLE, emissiveIntensity: 0.35 }),
        RESERVED: new THREE.MeshStandardMaterial({ color: PORT_LED_COLOR.RESERVED, emissive: PORT_LED_COLOR.RESERVED, emissiveIntensity: 2.15 }),
        CHARGING: new THREE.MeshStandardMaterial({ color: PORT_LED_COLOR.CHARGING, emissive: PORT_LED_COLOR.CHARGING, emissiveIntensity: 2.15 }),
        COMPLETE: new THREE.MeshStandardMaterial({ color: PORT_LED_COLOR.COMPLETE, emissive: PORT_LED_COLOR.COMPLETE, emissiveIntensity: 2.15 }),
      },
    };
  }, [contactShadowTex, snowCap]);

  useEffect(() => {
    return () => {
      sharedMats.stripe.dispose();
      sharedMats.curb.dispose();
      sharedMats.wheelStop.dispose();
      sharedMats.shadow.dispose();
      Object.values(sharedMats.led).forEach((m) => m.dispose());
    };
  }, [sharedMats]);

  const curbPlacements = useMemo<InstancedPlacement[]>(() => {
    const hw = layout.apronWidth / 2;
    const hd = layout.apronDepth / 2;
    const t = 0.22;
    const h = 0.14;
    // Leave entry opening on the south edge matching the driveway spur connection
    const southGap = layout.hubId === 'ev-west-hub' ? 4.4 : 4.2;
    const southSegW = Math.max(1.5, (layout.apronWidth - southGap) / 2);
    return [
      // North perimeter curb
      { position: [0, h / 2, -hd - t / 2], scale: [layout.apronWidth + t * 2, h, t] },
      // West perimeter curb
      { position: [-hw - t / 2, h / 2, 0], scale: [t, h, layout.apronDepth] },
      // East perimeter curb
      { position: [hw + t / 2, h / 2, 0], scale: [t, h, layout.apronDepth] },
      // Split south curbs flanking driveway entry
      { position: [-hw + southSegW / 2 - t / 2, h / 2, hd + t / 2], scale: [southSegW + t, h, t] },
      { position: [hw - southSegW / 2 + t / 2, h / 2, hd + t / 2], scale: [southSegW + t, h, t] },
    ];
  }, [layout]);

  return (
    <group
      name={`ev-hub-${layout.hubId}`}
      position={[layout.centerX, 0, layout.centerZ]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* PBR Textured Asphalt charging apron */}
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[layout.apronWidth, 0.08, layout.apronDepth]} />
        <meshStandardMaterial
          map={snowCap ? null : asphaltPbr.map}
          normalMap={snowCap ? null : asphaltPbr.normalMap}
          roughnessMap={snowCap ? null : asphaltPbr.roughnessMap}
          color={snowCap ? '#9ba6b0' : '#ffffff'}
          roughness={isRain ? 0.16 : 0.86}
          metalness={isRain ? 0.24 : 0.04}
        />
      </mesh>

      {/* Center concrete charger island */}
      <mesh position={[0, 0.11, 0]} receiveShadow>
        <boxGeometry args={[layout.apronWidth - 1.6, 0.14, 0.92]} />
        <meshStandardMaterial color={ARCHITECTURAL_COLORS.concrete} roughness={0.82} />
      </mesh>

      {/* Slim architectural canopy spanning center median */}
      {[-canopyLen * 0.36, 0, canopyLen * 0.36].map((cx) => (
        <mesh key={cx} position={[cx, 1.9, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.13, 3.8, 8]} />
          <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 3.82, 0]} castShadow receiveShadow>
        <boxGeometry args={[canopyLen, 0.2, 4.4]} />
        <meshStandardMaterial color={snowCap ? '#e4ecf2' : '#eef3f5'} roughness={0.52} />
      </mesh>
      <mesh position={[0, 3.94, 0]}>
        <boxGeometry args={[canopyLen - 0.6, 0.05, 0.22]} />
        <meshStandardMaterial color="#17a589" emissive="#17a589" emissiveIntensity={0.45} />
      </mesh>

      {/* Instanced perimeter curbs, bay stall stripes, wheel stops, pedestal contact shadows, GLB dual chargers, and status LEDs */}
      <InstancedPrimitives geometry={unitBoxGeo} material={sharedMats.curb} placements={curbPlacements} castShadow receiveShadow />
      <InstancedPrimitives geometry={unitPlaneGeo} material={sharedMats.stripe} placements={stripePlacements} />
      <InstancedPrimitives geometry={unitBoxGeo} material={sharedMats.wheelStop} placements={wheelStopPlacements} castShadow receiveShadow />
      <InstancedPrimitives geometry={unitPlaneGeo} material={sharedMats.shadow} placements={shadowPlacements} />
      {chargerTemplate ? (
        <InstancedGlbGroup template={chargerTemplate} placements={chargerPlacements} castShadow receiveShadow />
      ) : (
        northPorts.map((np, idx) => {
          const sp = southPorts[idx];
          const localX = np.bayX - layout.centerX;
          const isDc = np.chargerTier === 'DC_FAST' || sp?.chargerTier === 'DC_FAST';
          return (
            <mesh key={np.portId} position={[localX, 0.72, 0]} castShadow>
              <boxGeometry args={[isDc ? 0.44 : 0.34, isDc ? 1.56 : 1.38, 0.38]} />
              <meshStandardMaterial color={isDc ? '#dde7ee' : '#e6ecee'} roughness={0.44} />
            </mesh>
          );
        })
      )}
      {(['AVAILABLE', 'RESERVED', 'CHARGING', 'COMPLETE'] as const).map((status) => (
        <InstancedPrimitives
          key={status}
          geometry={unitBoxGeo}
          material={sharedMats.led[status]}
          placements={ledByStatus[status]}
        />
      ))}

      <SelectionPad w={layout.apronWidth + 0.4} d={layout.apronDepth + 0.4} visible={selected} />
    </group>
  );
}

/**
 * Authoritative masterplan energy infrastructure assets:
 * - solar-west-canopy (550 kW south-west solar parking canopy + general non-EV parking lot)
 * - ev-west-hub (EV Hub A: 16 ports / 350 kW — dynamic EVs rendered by EvVehiclesLayer)
 * - ev-south-hub (EV Hub B: 10 ports / 220 kW — dynamic EVs rendered by EvVehiclesLayer)
 * - bess-central-01 (fenced 4-container 2 MWh LFP battery bank, seeded stationary SoC)
 * - grid-main-substation (fenced utility substation yard, lower-left corner)
 */
export function EnergyInfrastructure({
  parkingDimPct,
  snowCap,
  isRain = false,
  anisotropy = 8,
  evHubs,
  selectedId,
  onSelect,
}: EnergyInfrastructureProps) {
  const { gl, invalidate } = useThree();
  const solarPbr = useMemo(() => createSolarPanelPbrMaps(anisotropy), [anisotropy]);
  const asphaltPbr = useMemo(() => createAsphaltPbrMaps(anisotropy), [anisotropy]);
  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  const parkFactor = Math.max(0, Math.min(1, parkingDimPct / 100));

  const [models, setModels] = useState<{
    charger: THREE.Group | null;
    canopy: THREE.Group | null;
    commuters: Array<{ cat: EvVehicleCategory; scene: THREE.Group }>;
  }>({ charger: null, canopy: null, commuters: [] });

  const wheelMats = useMemo<SharedWheelMaterials>(() => createSharedWheelMaterials(), []);
  const commuterWheelGeos = useMemo<Record<EvVehicleCategory, VehicleWheelGeometries>>(
    () => ({
      COMPACT_EV: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.COMPACT_EV),
      HATCHBACK: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.HATCHBACK),
      SEDAN: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.SEDAN),
      SUV: buildVehicleWheelGeometries(VEHICLE_WHEEL_SPECS.SUV),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      wheelMats.dispose();
      Object.values(commuterWheelGeos).forEach((bundle) => {
        bundle.tireGeo.dispose();
        bundle.rimGeo.dispose();
        bundle.hubGeo.dispose();
        bundle.wellArchGeo.dispose();
      });
    };
  }, [wheelMats, commuterWheelGeos]);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      loadCompressedGlb('/assets/models/ev-charger-dual.glb', gl),
      loadCompressedGlb('/assets/models/solar-canopy.glb', gl),
      loadCompressedGlb('/assets/models/sedan-ev.glb', gl),
      loadCompressedGlb('/assets/models/compact-ev.glb', gl),
      loadCompressedGlb('/assets/models/hatchback-ev.glb', gl),
    ]).then(([chg, can, sdn, cmp, hch]) => {
      if (cancelled) return;
      const commuters: Array<{ cat: EvVehicleCategory; scene: THREE.Group }> = [];
      if (sdn.status === 'fulfilled') commuters.push({ cat: 'SEDAN', scene: getCleanedVehicleBodyTemplate(sdn.value.scene, 'SEDAN') });
      if (cmp.status === 'fulfilled') commuters.push({ cat: 'COMPACT_EV', scene: getCleanedVehicleBodyTemplate(cmp.value.scene, 'COMPACT_EV') });
      if (hch.status === 'fulfilled') commuters.push({ cat: 'HATCHBACK', scene: getCleanedVehicleBodyTemplate(hch.value.scene, 'HATCHBACK') });
      setModels({
        charger: chg.status === 'fulfilled' ? chg.value.scene : null,
        canopy: can.status === 'fulfilled' ? can.value.scene : null,
        commuters,
      });
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [gl, invalidate]);

  useEffect(() => {
    return () => {
      solarPbr.dispose();
      asphaltPbr.dispose();
      poolTex.dispose();
      contactShadowTex.dispose();
    };
  }, [solarPbr, asphaltPbr, poolTex, contactShadowTex]);

  const sharedGeos = useMemo(() => {
    return {
      unitPlane: new THREE.PlaneGeometry(1, 1),
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      floodPole: new THREE.CylinderGeometry(0.09, 0.14, 7.6, 8),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(sharedGeos).forEach((g) => g.dispose());
    };
  }, [sharedGeos]);

  const sharedMaterials = useMemo(() => {
    return {
      canopyStripe: new THREE.MeshBasicMaterial({ color: '#e6e7e2' }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
      floodSteel: new THREE.MeshStandardMaterial({ color: ARCHITECTURAL_COLORS.darkSteel, roughness: 0.5, metalness: 0.5 }),
      floodHead: new THREE.MeshStandardMaterial({
        color: parkFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#555c63',
        emissive: ARCHITECTURAL_COLORS.warmLamp,
        emissiveIntensity: parkFactor * 2.8,
      }),
      floodPool: new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        opacity: parkFactor * 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      lotCurb: new THREE.MeshStandardMaterial({
        color: snowCap ? '#d2dce6' : ARCHITECTURAL_COLORS.limestoneDark,
        roughness: 0.82,
      }),
      walkwayPaver: new THREE.MeshStandardMaterial({
        color: snowCap ? '#d6e0ea' : isRain ? '#b7b3a8' : '#dbd0ba',
        roughness: isRain ? 0.48 : 0.84,
      }),
      wheelStop: new THREE.MeshStandardMaterial({
        color: snowCap ? '#c7d2dc' : '#c9c6be',
        roughness: 0.88,
      }),
    };
  }, [contactShadowTex, parkFactor, poolTex, snowCap, isRain]);

  useEffect(() => {
    return () => {
      Object.values(sharedMaterials).forEach((m) => m.dispose());
    };
  }, [sharedMaterials]);

  const canopyInstances = useMemo(() => {
    const xs = [-7.0, -4.2, -1.4, 1.4, 4.2, 7.0];
    const cats: EvVehicleCategory[] = ['SEDAN', 'COMPACT_EV', 'HATCHBACK'];
    const carTints = ['#cfd8df', '#4d5863', '#737d85'];
    const byModel: [InstancedPlacement[], InstancedPlacement[], InstancedPlacement[]] = [[], [], []];
    const wheelsByCat: Record<EvVehicleCategory, InstancedPlacement[]> = {
      COMPACT_EV: [],
      HATCHBACK: [],
      SEDAN: [],
      SUV: [],
    };
    const archesByCat: Record<EvVehicleCategory, InstancedPlacement[]> = {
      COMPACT_EV: [],
      HATCHBACK: [],
      SEDAN: [],
      SUV: [],
    };
    const carShadows: InstancedPlacement[] = [];
    const lotStops: InstancedPlacement[] = [];

    xs.forEach((x, idx) => {
      const cat = cats[idx % 3];
      const wSpec = VEHICLE_WHEEL_SPECS[cat];
      const yaw = idx % 2 === 0 ? 0 : Math.PI;
      const baseZ = -0.3;

      byModel[idx % 3].push({
        position: [x, SURFACE_Y.SOLAR_CANOPY_LOT, baseZ],
        rotation: [0, yaw, 0],
        color: carTints[idx % 3],
      });

      // Contact shadow sits 5 mm above canopy asphalt (0.066), strictly beneath tires
      carShadows.push({
        position: [x, SURFACE_Y.SOLAR_CANOPY_LOT + 0.006, baseZ],
        rotation: [-Math.PI / 2, 0, yaw],
        scale: [wSpec.chassisWidth * 1.45, wSpec.length * 1.15, 1],
      });

      // Low concrete wheel stop positioned near front/rear overhang
      lotStops.push({
        position: [x, SURFACE_Y.SOLAR_CANOPY_LOT + 0.045, baseZ - 1.95],
        scale: [1.3, 0.09, 0.16],
      });

      // 4 upright flush-fender wheel placements matching exact vehicle rotation
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          wheelsByCat[cat].push({
            position: [x + sx * wSpec.wheelOffsetX, SURFACE_Y.SOLAR_CANOPY_LOT + wSpec.wheelRadius, baseZ + sz * wSpec.wheelOffsetZ],
            rotation: [0, yaw, 0],
          });
          archesByCat[cat].push({
            position: [x + sx * wSpec.wheelOffsetX * 0.98, SURFACE_Y.SOLAR_CANOPY_LOT + wSpec.wheelRadius + 0.015, baseZ + sz * wSpec.wheelOffsetZ],
            rotation: [0, yaw, 0],
          });
        }
      }
    });

    const canopyStripes: InstancedPlacement[] = [-8.4, -5.6, -2.8, 0, 2.8, 5.6, 8.4].map((x) => ({
      position: [x, SURFACE_Y.SOLAR_CANOPY_LOT + 0.004, -0.4],
      rotation: [-Math.PI / 2, 0, 0],
      scale: [0.14, 4.4, 1],
    }));

    const lotCurbs: InstancedPlacement[] = [
      // North curb behind stalls
      { position: [0, 0.07, -4.3], scale: [22.9, 0.14, 0.22] },
      // West perimeter curb
      { position: [-11.36, 0.07, 1.4], scale: [0.22, 0.14, 11.4] },
      // East perimeter curb
      { position: [11.36, 0.07, 1.4], scale: [0.22, 0.14, 11.4] },
    ];

    const floodCoords: Array<[number, number]> = [[-10.4, -3.8], [10.4, -3.8], [-10.4, 5.2], [10.4, 5.2]];
    return {
      byModel,
      wheelsByCat,
      archesByCat,
      carShadows,
      lotStops,
      lotCurbs,
      canopyStripes,
      floodPoles: floodCoords.map<InstancedPlacement>(([px, pz]) => ({ position: [px, 3.8, pz] })),
      floodHeads: floodCoords.map<InstancedPlacement>(([px, pz]) => ({
        position: [px, 7.6, pz],
        scale: [1.05, 0.2, 0.5],
      })),
      floodPools: floodCoords.map<InstancedPlacement>(([px, pz]) => ({
        position: [px, 0.11, pz],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [13.5, 13.5, 1],
      })),
    };
  }, []);

  const hubById = new Map(evHubs.map((h) => [h.hubId, h]));

  return (
    <group name="campus-energy-infrastructure">
      {/* Solar Parking Canopy (solar-west-canopy) + parking lot (lzn-campus-parking) */}
      <group position={[-32.5, 0, 31.2]}>
        <mesh
          position={[0, 0.036, 1.4]}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onSelect('lzn-campus-parking');
          }}
        >
          <boxGeometry args={[22.5, 0.06, 11.2]} />
          <meshStandardMaterial
            map={snowCap ? null : asphaltPbr.map}
            normalMap={snowCap ? null : asphaltPbr.normalMap}
            roughnessMap={snowCap ? null : asphaltPbr.roughnessMap}
            color={snowCap ? '#9aa5af' : '#ffffff'}
            roughness={isRain ? 0.16 : 0.86}
            metalness={isRain ? 0.24 : 0.04}
          />
        </mesh>

        {/* Instanced parking bay stall stripes, perimeter curbs & wheel stops */}
        <InstancedPrimitives
          geometry={sharedGeos.unitPlane}
          material={sharedMaterials.canopyStripe}
          placements={canopyInstances.canopyStripes}
        />
        <InstancedPrimitives
          geometry={sharedGeos.unitBox}
          material={sharedMaterials.lotCurb}
          placements={canopyInstances.lotCurbs}
          castShadow
          receiveShadow
        />
        <InstancedPrimitives
          geometry={sharedGeos.unitBox}
          material={sharedMaterials.wheelStop}
          placements={canopyInstances.lotStops}
          castShadow
          receiveShadow
        />

        {/* Sculpted Cantilevered Steel & Glass Solar Carport Canopy */}
        <group
          onClick={(e) => {
            e.stopPropagation();
            onSelect('solar-west-canopy');
          }}
        >
          {models.canopy ? (
            <>
              <SculptedGlbClone template={models.canopy} />
              {snowCap && (
                <mesh position={[0, 4.56, -0.2]} rotation={[0.2, 0, 0]}>
                  <boxGeometry args={[21.2, 0.07, 6.6]} />
                  <meshStandardMaterial color="#dce6ef" roughness={0.9} transparent opacity={0.86} />
                </mesh>
              )}
            </>
          ) : (
            <>
              {[-8.2, -2.7, 2.7, 8.2].map((x) => (
                <mesh key={`col-${x}`} position={[x, 2.15, -0.6]} castShadow>
                  <cylinderGeometry args={[0.15, 0.17, 4.3, 8]} />
                  <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.5} />
                </mesh>
              ))}
              <mesh position={[0, 4.4, -0.2]} rotation={[0.2, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[21.4, 0.24, 6.8]} />
                <meshStandardMaterial
                  map={solarPbr.map}
                  normalMap={solarPbr.normalMap}
                  roughnessMap={solarPbr.roughnessMap}
                  color={snowCap ? '#cfdce8' : '#ffffff'}
                  roughness={0.22}
                  metalness={0.56}
                />
              </mesh>
            </>
          )}

          {/* Instanced contact shadows + non-EV parked commuter vehicles under the solar canopy */}
          <InstancedPrimitives
            geometry={sharedGeos.unitPlane}
            material={sharedMaterials.contactShadow}
            placements={canopyInstances.carShadows}
          />
          {models.commuters.length >= 3
            ? models.commuters.map((entry, mIdx) => {
                const wGeo = commuterWheelGeos[entry.cat];
                return (
                  <group key={`commuter-model-${entry.cat}`}>
                    <InstancedGlbGroup
                      template={entry.scene}
                      placements={canopyInstances.byModel[mIdx]}
                      castShadow
                      receiveShadow
                    />
                    <InstancedPrimitives
                      geometry={wGeo.wellArchGeo}
                      material={wheelMats.wellMat}
                      placements={canopyInstances.archesByCat[entry.cat]}
                    />
                    <InstancedPrimitives
                      geometry={wGeo.tireGeo}
                      material={wheelMats.tireMat}
                      placements={canopyInstances.wheelsByCat[entry.cat]}
                      castShadow
                    />
                    <InstancedPrimitives
                      geometry={wGeo.hubGeo}
                      material={wheelMats.hubMat}
                      placements={canopyInstances.wheelsByCat[entry.cat]}
                    />
                    <InstancedPrimitives
                      geometry={wGeo.rimGeo}
                      material={wheelMats.rimMat}
                      placements={canopyInstances.wheelsByCat[entry.cat]}
                    />
                  </group>
                );
              })
            : [-7.0, -4.2, -1.4, 1.4, 4.2, 7.0].map((x, idx) => (
                <mesh
                  key={`car-fb-${x}`}
                  position={[x, 0.45, -0.3]}
                  rotation={[0, idx % 2 === 0 ? 0 : Math.PI, 0]}
                  castShadow
                >
                  <boxGeometry args={[1.6, 0.85, 3.15]} />
                  <meshStandardMaterial color={idx % 3 === 0 ? '#cfd8df' : idx % 3 === 1 ? '#4d5863' : '#737d85'} roughness={0.34} metalness={0.3} />
                </mesh>
              ))}
          <SelectionPad w={22.5} d={10} visible={selectedId === 'solar-west-canopy'} />
        </group>

        {/* Instanced Parking Lot Floodlight Poles (lzn-campus-parking) */}
        <InstancedPrimitives
          geometry={sharedGeos.floodPole}
          material={sharedMaterials.floodSteel}
          placements={canopyInstances.floodPoles}
          castShadow
          onClick={() => onSelect('lzn-campus-parking')}
        />
        <InstancedPrimitives
          geometry={sharedGeos.unitBox}
          material={sharedMaterials.floodHead}
          placements={canopyInstances.floodHeads}
          onClick={() => onSelect('lzn-campus-parking')}
        />
        {parkFactor > 0.05 && (
          <InstancedPrimitives
            geometry={sharedGeos.unitPlane}
            material={sharedMaterials.floodPool}
            placements={canopyInstances.floodPools}
          />
        )}
      </group>

      {/* Pedestrian connector walkways linking EV Hub A & B aprons cleanly to the central quad promenade (z=2.9) */}
      <mesh position={[-19.2, 0.048, 6.2]} receiveShadow material={sharedMaterials.walkwayPaver}>
        <boxGeometry args={[2.0, 0.042, 7.2]} />
      </mesh>
      <mesh position={[-18.4, 0.048, 2.9]} receiveShadow material={sharedMaterials.walkwayPaver}>
        <boxGeometry args={[3.6, 0.042, 2.1]} />
      </mesh>
      <mesh position={[23.2, 0.048, 6.4]} receiveShadow material={sharedMaterials.walkwayPaver}>
        <boxGeometry args={[2.0, 0.042, 7.6]} />
      </mesh>
      <mesh position={[20.2, 0.048, 2.9]} receiveShadow material={sharedMaterials.walkwayPaver}>
        <boxGeometry args={[6.4, 0.042, 2.1]} />
      </mesh>

      {/* EV Hub A (16 ports) & EV Hub B (10 ports) — 26 total authoritative charging bays */}
      {EV_HUB_LAYOUTS.map((layout) => (
        <EvHubPlaza
          key={layout.hubId}
          layout={layout}
          liveHub={hubById.get(layout.hubId)}
          snowCap={snowCap}
          isRain={isRain}
          asphaltPbr={asphaltPbr}
          chargerTemplate={models.charger}
          contactShadowTex={contactShadowTex}
          unitPlaneGeo={sharedGeos.unitPlane}
          unitBoxGeo={sharedGeos.unitBox}
          selected={selectedId === layout.hubId}
          onSelect={() => onSelect(layout.hubId)}
        />
      ))}

      {/* bess-central-01 (Central Campus Battery Bank: 2 MWh, 4 LFP containers, stationary in Phase 3A) */}
      <group
        position={[-56.0, 0, 20.5]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect('bess-central-01');
        }}
      >
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <boxGeometry args={[13.4, 0.2, 9.8]} />
          <meshStandardMaterial color={ARCHITECTURAL_COLORS.concrete} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.85, 4.8]}>
          <boxGeometry args={[13.2, 0.08, 0.08]} />
          <meshStandardMaterial color="#707a82" metalness={0.6} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.85, -4.8]}>
          <boxGeometry args={[13.2, 0.08, 0.08]} />
          <meshStandardMaterial color="#707a82" metalness={0.6} roughness={0.5} />
        </mesh>
        {[-4.2, -1.4, 1.4, 4.2].map((x) => (
          <group key={x} position={[x, 1.42, 0]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[2.25, 2.5, 5.6]} />
              <meshStandardMaterial color="#eceff2" roughness={0.52} />
            </mesh>
            <mesh position={[0, 0.65, 2.82]}>
              <boxGeometry args={[2.0, 0.26, 0.06]} />
              <meshStandardMaterial color="#7c3aed" emissive="#8b5cf6" emissiveIntensity={0.4} />
            </mesh>
            <mesh position={[0, -0.35, 2.82]}>
              <boxGeometry args={[1.65, 0.9, 0.05]} />
              <meshStandardMaterial color="#46525c" roughness={0.6} />
            </mesh>
            {snowCap && (
              <mesh position={[0, 1.3, 0]}>
                <boxGeometry args={[2.2, 0.14, 5.5]} />
                <meshStandardMaterial color="#e2ebf2" roughness={0.9} />
              </mesh>
            )}
          </group>
        ))}
        <SelectionPad w={14} d={10.5} visible={selectedId === 'bess-central-01'} />
      </group>

      {/* grid-main-substation (Main Utility Substation, lower-left corner) */}
      <group
        position={[-57.5, 0, 34.5]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect('grid-main-substation');
        }}
      >
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[14.2, 0.16, 10.6]} />
          <meshStandardMaterial color={snowCap ? '#cbd6e0' : '#8e8c84'} roughness={0.96} />
        </mesh>
        <mesh position={[-3.8, 1.85, -1.8]} castShadow receiveShadow>
          <boxGeometry args={[4.2, 3.3, 4.4]} />
          <meshStandardMaterial color="#b4bcc2" roughness={0.78} />
        </mesh>
        {[1.2, 4.5].map((x) => (
          <group key={x} position={[x, 1.4, 1.0]}>
            <mesh castShadow>
              <boxGeometry args={[2.2, 2.4, 2.9]} />
              <meshStandardMaterial color="#58646e" roughness={0.6} metalness={0.45} />
            </mesh>
            {[-0.55, 0, 0.55].map((ix) => (
              <mesh key={ix} position={[ix, 1.65, 0]} castShadow>
                <cylinderGeometry args={[0.13, 0.17, 1.0, 8]} />
                <meshStandardMaterial color="#d8c8b0" roughness={0.45} />
              </mesh>
            ))}
          </group>
        ))}
        {[-1.8, 5.2].map((gx) => (
          <mesh key={gx} position={[gx, 3.8, -2.5]} castShadow>
            <boxGeometry args={[0.32, 7.6, 0.32]} />
            <meshStandardMaterial color="#67727a" roughness={0.5} metalness={0.6} />
          </mesh>
        ))}
        <mesh position={[1.7, 7.1, -2.5]} castShadow>
          <boxGeometry args={[7.8, 0.28, 0.28]} />
          <meshStandardMaterial color="#67727a" roughness={0.5} metalness={0.6} />
        </mesh>
        <SelectionPad w={14.8} d={11.2} visible={selectedId === 'grid-main-substation'} />
      </group>
    </group>
  );
}
