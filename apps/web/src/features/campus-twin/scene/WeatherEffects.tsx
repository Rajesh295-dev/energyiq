import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { WeatherCondition } from '../../../types/api';

interface WeatherEffectsProps {
  weather: WeatherCondition;
  nightFactor: number;
  reducedMotion: boolean;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
}

/**
 * Distinct procedural 3D weather visuals operating cleanly at both Day and Night:
 * - Sunny/Clear: zero clouds.
 * - Partly Cloudy / Overcast: layered puffy multi-sphere cloud clusters drifting softly.
 * - Rain: darker storm cloud deck + 650 angled rain streaks.
 * - Snow: pale overcast cloud deck + 800 drifting snowflakes.
 * - Fog: low hovering misty translucent fog wisps across quad & forest edges.
 * All motion pauses cleanly when prefers-reduced-motion: reduce is active.
 */
export function WeatherEffects({ weather, nightFactor, reducedMotion }: WeatherEffectsProps) {
  const { invalidate } = useThree();
  const rainRef = useRef<THREE.LineSegments>(null);
  const snowRef = useRef<THREE.Points>(null);
  const cloudsRef = useRef<THREE.Group>(null);
  const frameAccumRef = useRef(0);

  const rainGeo = useMemo(() => {
    const count = 650;
    const positions = new Float32Array(count * 6);
    let seed = 3371;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i += 1) {
      const x = (rand() - 0.5) * 165;
      const y = rand() * 52 + 1;
      const z = (rand() - 0.5) * 145;
      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x + 0.45;
      positions[idx + 4] = y - 3.1;
      positions[idx + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  const snowGeo = useMemo(() => {
    const count = 820;
    const positions = new Float32Array(count * 3);
    let seed = 6619;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 165;
      positions[i * 3 + 1] = rand() * 50 + 1;
      positions[i * 3 + 2] = (rand() - 0.5) * 145;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      rainGeo.dispose();
      snowGeo.dispose();
    };
  }, [rainGeo, snowGeo]);

  const clouds = useMemo<CloudCluster[]>(() => {
    const base: CloudCluster[] = [
      { x: -58, y: 42, z: -48, scale: 1.35, speed: 0.9 },
      { x: -18, y: 46, z: -60, scale: 1.65, speed: 0.7 },
      { x: 26, y: 43, z: -52, scale: 1.4, speed: 0.85 },
      { x: 66, y: 45, z: -34, scale: 1.25, speed: 0.75 },
      { x: -38, y: 48, z: -8, scale: 1.15, speed: 0.8 },
      { x: 14, y: 49, z: -16, scale: 1.2, speed: 0.65 },
      { x: 48, y: 47, z: 16, scale: 1.1, speed: 0.72 },
      { x: -64, y: 44, z: 18, scale: 1.25, speed: 0.88 },
    ];
    return weather === 'PARTLY_CLOUDY' ? base.slice(0, 4) : base;
  }, [weather]);

  useFrame((_, delta) => {
    if (reducedMotion) return;
    frameAccumRef.current += delta;
    if (frameAccumRef.current < 0.04) return;
    const dt = Math.min(frameAccumRef.current, 0.08);
    frameAccumRef.current = 0;

    let animated = false;
    if (weather === 'RAIN' && rainRef.current) {
      const attr = rainRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i += 2) {
        let y0 = attr.getY(i) - dt * 38;
        if (y0 < 0) y0 += 52;
        attr.setY(i, y0);
        attr.setY(i + 1, y0 - 3.1);
      }
      attr.needsUpdate = true;
      animated = true;
    } else if (weather === 'SNOW' && snowRef.current) {
      const attr = snowRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i += 1) {
        let y = attr.getY(i) - dt * 4.2;
        if (y < 0.2) y += 50;
        const x = attr.getX(i) + Math.sin(y * 0.15 + i) * dt * 0.45;
        attr.setY(i, y);
        attr.setX(i, x);
      }
      attr.needsUpdate = true;
      animated = true;
    }

    if (weather !== 'CLEAR' && weather !== 'FOG' && cloudsRef.current) {
      cloudsRef.current.children.forEach((child, idx) => {
        const sp = clouds[idx]?.speed ?? 0.7;
        child.position.x += dt * sp;
        if (child.position.x > 105) child.position.x = -105;
      });
      animated = true;
    }

    if (animated) invalidate();
  });

  const showClouds = weather === 'PARTLY_CLOUDY' || weather === 'OVERCAST' || weather === 'RAIN' || weather === 'SNOW';
  const dayCloudColor =
    weather === 'RAIN' ? '#637180' : weather === 'OVERCAST' ? '#9ba7b4' : weather === 'SNOW' ? '#cfd8e3' : '#f4f7fb';
  const cloudColor = nightFactor > 0.35 ? (weather === 'RAIN' ? '#253240' : '#354556') : dayCloudColor;
  const cloudOpacity = weather === 'PARTLY_CLOUDY' ? 0.72 : weather === 'OVERCAST' ? 0.86 : 0.9;

  return (
    <group name="weather-effects">
      {showClouds && (
        <group ref={cloudsRef}>
          {clouds.map((c, i) => (
            <group key={i} position={[c.x, c.y, c.z]} scale={[c.scale, c.scale * 0.52, c.scale * 0.85]}>
              <mesh position={[0, 0, 0]}>
                <sphereGeometry args={[7.2, 12, 10]} />
                <meshBasicMaterial color={cloudColor} transparent opacity={cloudOpacity} depthWrite={false} />
              </mesh>
              <mesh position={[-5.4, -0.8, 0.8]}>
                <sphereGeometry args={[5.4, 10, 8]} />
                <meshBasicMaterial color={cloudColor} transparent opacity={cloudOpacity} depthWrite={false} />
              </mesh>
              <mesh position={[5.6, -0.7, -0.5]}>
                <sphereGeometry args={[5.8, 10, 8]} />
                <meshBasicMaterial color={cloudColor} transparent opacity={cloudOpacity} depthWrite={false} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {weather === 'FOG' && (
        <group name="fog-mist-banks">
          {[
            [-32, 6, -34, 48],
            [26, 7, -30, 44],
            [-14, 5, 16, 40],
            [28, 6, 20, 38],
            [0, 11, -18, 62],
          ].map(([fx, fy, fz, rad], idx) => (
            <mesh key={idx} position={[fx, fy, fz]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[rad, 20]} />
              <meshBasicMaterial
                color={nightFactor > 0.35 ? '#3b4a59' : '#dce4ea'}
                transparent
                opacity={nightFactor > 0.35 ? 0.24 : 0.30}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {weather === 'RAIN' && (
        <lineSegments ref={rainRef} geometry={rainGeo}>
          <lineBasicMaterial
            color={nightFactor > 0.35 ? '#a9c7e8' : '#7ba0c4'}
            transparent
            opacity={nightFactor > 0.35 ? 0.62 : 0.54}
          />
        </lineSegments>
      )}

      {weather === 'SNOW' && (
        <points ref={snowRef} geometry={snowGeo}>
          <pointsMaterial color="#f5f8fc" size={3.2} sizeAttenuation={false} transparent opacity={0.92} />
        </points>
      )}
    </group>
  );
}
