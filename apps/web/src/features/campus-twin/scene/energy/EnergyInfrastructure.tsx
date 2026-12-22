import { useEffect, useMemo } from 'react';
import { ARCHITECTURAL_COLORS, createLightPoolTexture, createSolarPanelTexture } from '../materials';
import type { CampusSelectionId } from '../CampusMasterplan';

interface EnergyInfrastructureProps {
  parkingDimPct: number;
  snowCap: boolean;
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId) => void;
}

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

/**
 * Authoritative masterplan energy infrastructure assets:
 * - solar-west-canopy (550 kW south-west solar parking canopy + parked cars + parking floodlights)
 * - ev-west-hub (EV Hub A, north of canopy, linked via spur_ev_hub_a)
 * - ev-south-hub (EV Hub B, south of Sports Center inside East Boulevard curve, linked via spur_ev_hub_b)
 * - bess-central-01 (fenced 4-container 2 MWh LFP battery bank, far west)
 * - grid-main-substation (fenced utility substation yard, lower-left corner)
 */
export function EnergyInfrastructure({
  parkingDimPct,
  snowCap,
  selectedId,
  onSelect,
}: EnergyInfrastructureProps) {
  const solarTex = useMemo(() => createSolarPanelTexture(), []);
  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const parkFactor = Math.max(0, Math.min(1, parkingDimPct / 100));

  useEffect(() => {
    return () => {
      solarTex.dispose();
      poolTex.dispose();
    };
  }, [solarTex, poolTex]);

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
          <meshStandardMaterial color={snowCap ? '#9aa5af' : ARCHITECTURAL_COLORS.asphalt} roughness={0.9} />
        </mesh>

        {/* White parking bay stall stripes */}
        {[-8.4, -5.6, -2.8, 0, 2.8, 5.6, 8.4].map((x) => (
          <mesh key={`stall-${x}`} position={[x, 0.07, -0.4]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.14, 4.4]} />
            <meshBasicMaterial color="#e6e7e2" />
          </mesh>
        ))}

        {/* Wide angled Solar Carport Canopy covering parked cars */}
        <group
          onClick={(e) => {
            e.stopPropagation();
            onSelect('solar-west-canopy');
          }}
        >
          {[-8.2, -2.7, 2.7, 8.2].map((x) => (
            <mesh key={`col-${x}`} position={[x, 2.15, -0.6]} castShadow>
              <cylinderGeometry args={[0.15, 0.17, 4.3, 8]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
          <mesh position={[0, 4.4, -0.2]} rotation={[0.2, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[21.4, 0.24, 6.8]} />
            <meshStandardMaterial
              map={solarTex}
              color={snowCap ? '#cfdce8' : '#ffffff'}
              roughness={0.28}
              metalness={0.52}
            />
          </mesh>
          {/* Parked cars under canopy */}
          {[-7.0, -4.2, -1.4, 1.4, 4.2, 7.0].map((x, idx) => (
            <mesh key={`car-${x}`} position={[x, 0.52, -0.3]} castShadow>
              <boxGeometry args={[1.65, 0.88, 3.15]} />
              <meshStandardMaterial
                color={idx % 3 === 0 ? '#d8e0e6' : idx % 3 === 1 ? '#365269' : '#6c7a86'}
                roughness={0.4}
                metalness={0.35}
              />
            </mesh>
          ))}
          <SelectionPad w={22.5} d={10} visible={selectedId === 'solar-west-canopy'} />
        </group>

        {/* Parking Lot Floodlight Poles (lzn-campus-parking) */}
        {[[-10.4, -3.8], [10.4, -3.8], [-10.4, 5.2], [10.4, 5.2]].map(([px, pz], i) => (
          <group
            key={i}
            position={[px, 0, pz]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect('lzn-campus-parking');
            }}
          >
            <mesh position={[0, 3.8, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.14, 7.6, 8]} />
              <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.5} metalness={0.5} />
            </mesh>
            <mesh position={[0, 7.6, 0]}>
              <boxGeometry args={[1.05, 0.2, 0.5]} />
              <meshStandardMaterial
                color={parkFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#555c63'}
                emissive={ARCHITECTURAL_COLORS.warmLamp}
                emissiveIntensity={parkFactor * 2.8}
              />
            </mesh>
            {parkFactor > 0.05 && (
              <mesh position={[0, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[13.5, 13.5]} />
                <meshBasicMaterial map={poolTex} transparent opacity={parkFactor * 0.45} depthWrite={false} />
              </mesh>
            )}
          </group>
        ))}
      </group>

      {/* EV Hub A (ev-west-hub): covered charging plaza north of Solar Parking Canopy */}
      <group
        position={[-24.5, 0, 16.5]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect('ev-west-hub');
        }}
      >
        <mesh position={[0, 0.04, 0]} receiveShadow>
          <boxGeometry args={[12.8, 0.08, 7.6]} />
          <meshStandardMaterial color={snowCap ? '#9ba6b0' : ARCHITECTURAL_COLORS.asphalt} roughness={0.9} />
        </mesh>
        {/* Minimal modern white charging canopy */}
        {[-5.0, 0, 5.0].map((x) => (
          <mesh key={x} position={[x, 1.85, -1.5]} castShadow>
            <cylinderGeometry args={[0.12, 0.14, 3.7, 8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 3.75, -0.8]} castShadow>
          <boxGeometry args={[11.8, 0.22, 4.4]} />
          <meshStandardMaterial color="#e8eef2" roughness={0.52} />
        </mesh>
        {[-4.2, -2.1, 0, 2.1, 4.2].map((x, idx) => (
          <group key={x} position={[x, 0, -2.0]}>
            <mesh position={[0, 0.72, 0]} castShadow>
              <boxGeometry args={[0.36, 1.44, 0.28]} />
              <meshStandardMaterial color="#e4ecef" roughness={0.45} />
            </mesh>
            <mesh position={[0, 1.15, 0.16]}>
              <boxGeometry args={[0.22, 0.22, 0.04]} />
              <meshStandardMaterial color="#17a589" emissive="#17a589" emissiveIntensity={0.65} />
            </mesh>
            {idx < 3 && (
              <mesh position={[0, 0.52, 2.1]} castShadow>
                <boxGeometry args={[1.6, 0.86, 3.0]} />
                <meshStandardMaterial color={idx % 2 === 0 ? '#cad5dd' : '#2e5166'} roughness={0.42} metalness={0.3} />
              </mesh>
            )}
          </group>
        ))}
        <SelectionPad w={13.2} d={8.2} visible={selectedId === 'ev-west-hub'} />
      </group>

      {/* EV Hub B (ev-south-hub): covered charging plaza inside East Boulevard curve */}
      <group
        position={[29.0, 0, 14.5]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect('ev-south-hub');
        }}
      >
        <mesh position={[0, 0.04, 0]} receiveShadow>
          <boxGeometry args={[12.4, 0.08, 7.6]} />
          <meshStandardMaterial color={snowCap ? '#9ba6b0' : ARCHITECTURAL_COLORS.asphalt} roughness={0.9} />
        </mesh>
        {[-4.8, 0, 4.8].map((x) => (
          <mesh key={x} position={[x, 1.85, -1.5]} castShadow>
            <cylinderGeometry args={[0.12, 0.14, 3.7, 8]} />
            <meshStandardMaterial color={ARCHITECTURAL_COLORS.darkSteel} roughness={0.48} metalness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 3.75, -0.8]} castShadow>
          <boxGeometry args={[11.4, 0.22, 4.4]} />
          <meshStandardMaterial color="#e8eef2" roughness={0.52} />
        </mesh>
        {[-4.0, -2.0, 0, 2.0, 4.0].map((x, idx) => (
          <group key={x} position={[x, 0, -2.0]}>
            <mesh position={[0, 0.72, 0]} castShadow>
              <boxGeometry args={[0.36, 1.44, 0.28]} />
              <meshStandardMaterial color="#e4ecef" roughness={0.45} />
            </mesh>
            <mesh position={[0, 1.15, 0.16]}>
              <boxGeometry args={[0.22, 0.22, 0.04]} />
              <meshStandardMaterial color="#17a589" emissive="#17a589" emissiveIntensity={0.65} />
            </mesh>
            {idx === 1 && (
              <mesh position={[0, 0.52, 2.1]} castShadow>
                <boxGeometry args={[1.6, 0.86, 3.0]} />
                <meshStandardMaterial color="#dce4ea" roughness={0.42} metalness={0.3} />
              </mesh>
            )}
          </group>
        ))}
        <SelectionPad w={12.8} d={8.2} visible={selectedId === 'ev-south-hub'} />
      </group>

      {/* bess-central-01 (Central Campus Battery Bank: 2 MWh, 4 LFP containers, fenced pad) */}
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
        {/* Subtle perimeter security rail */}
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
