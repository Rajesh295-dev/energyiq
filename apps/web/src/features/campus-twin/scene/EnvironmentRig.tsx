import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { AtmospherePalette } from '../environment/types';
import type { WeatherCondition } from '../../../types/api';

interface EnvironmentRigProps {
  palette: AtmospherePalette;
  sunPosition: [number, number, number];
  weather: WeatherCondition;
}

const WEATHER_ENV_INTENSITY: Record<WeatherCondition, number> = {
  CLEAR: 0.25,
  PARTLY_CLOUDY: 0.28,
  OVERCAST: 0.30,
  FOG: 0.28,
  RAIN: 0.35,
  SNOW: 0.29,
};

const WEATHER_HALO_GAIN: Record<WeatherCondition, number> = {
  CLEAR: 0.26,
  PARTLY_CLOUDY: 0.14,
  OVERCAST: 0.04,
  FOG: 0.05,
  RAIN: 0.03,
  SNOW: 0.06,
};

/**
 * Calibrated atmospheric sky dome + normalized PMREMGenerator environment cubemap (IBL)
 * coupled strictly to backend simulation solar position, AtmospherePalette, and WeatherCondition.
 * Produces crisp clearcoat/glass/wet-asphalt reflections without washing out diffuse surfaces.
 */
export function EnvironmentRig({
  palette,
  sunPosition,
  weather,
}: EnvironmentRigProps) {
  const { gl, scene, invalidate } = useThree();
  const pmremRef = useRef<THREE.PMREMGenerator | null>(null);
  const envTargetRef = useRef<THREE.WebGLRenderTarget | null>(null);

  const skyUniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(palette.skyTop) },
      horizonColor: { value: new THREE.Color(palette.skyHorizon) },
      sunDir: { value: new THREE.Vector3(...sunPosition).normalize() },
      sunGlowColor: { value: new THREE.Color(palette.sunColor) },
      haloStrength: { value: WEATHER_HALO_GAIN[weather] * (1 - palette.nightFactor * 0.85) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const quantKey = useMemo(() => {
    const nightQ = Math.round(palette.nightFactor * 12);
    const sx = Math.round(sunPosition[0] / 8);
    const sy = Math.round(sunPosition[1] / 6);
    const sz = Math.round(sunPosition[2] / 8);
    return `${weather}:${nightQ}:${sx},${sy},${sz}:${palette.skyTop}:${palette.skyHorizon}`;
  }, [palette.nightFactor, palette.skyTop, palette.skyHorizon, sunPosition, weather]);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    pmremRef.current = pmrem;

    return () => {
      envTargetRef.current?.dispose();
      envTargetRef.current = null;
      pmrem.dispose();
      pmremRef.current = null;
      scene.environment = null;
    };
  }, [gl, scene]);

  useEffect(() => {
    const sunDir = new THREE.Vector3(...sunPosition).normalize();
    skyUniforms.topColor.value.set(palette.skyTop);
    skyUniforms.horizonColor.value.set(palette.skyHorizon);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.sunGlowColor.value.set(palette.sunColor);
    skyUniforms.haloStrength.value = (WEATHER_HALO_GAIN[weather] ?? 0.2) * (1 - palette.nightFactor * 0.88);

    const pmrem = pmremRef.current;
    if (!pmrem) return;

    // Build a normalized HDR-safe reflection probe scene (sky gradient + sun lobe + ground bounce)
    const envScene = new THREE.Scene();

    const domeGeo = new THREE.SphereGeometry(60, 20, 14);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(palette.skyTop) },
        horizonColor: { value: new THREE.Color(palette.skyHorizon) },
        groundColor: { value: new THREE.Color(palette.hemiGroundColor) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 groundColor;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(y, 0.0, 1.0), 0.65))
            : mix(horizonColor * 0.55, groundColor * 0.65, clamp(-y * 2.2, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);

    // Controlled solar specular highlight for car clearcoat, glazing & solar panels
    const sunScalar = palette.isNight ? 0.55 : weather === 'CLEAR' ? 1.85 : 1.05;
    const sunOrbGeo = new THREE.SphereGeometry(5.5, 12, 12);
    const sunOrbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.sunColor).multiplyScalar(sunScalar),
    });
    const sunOrb = new THREE.Mesh(sunOrbGeo, sunOrbMat);
    sunOrb.position.copy(sunDir).multiplyScalar(42);
    envScene.add(sunOrb);

    const prevTarget = envTargetRef.current;
    try {
      const nextTarget = pmrem.fromScene(envScene, 0.04, 0.1, 150);
      envTargetRef.current = nextTarget;
      scene.environment = nextTarget.texture;
      const nightScale = 1 - palette.nightFactor * 0.45;
      scene.environmentIntensity = (WEATHER_ENV_INTENSITY[weather] ?? 0.26) * nightScale;
      prevTarget?.dispose();
    } catch {
      // Headless or context-limited fallback keeps direct + hemi rig intact
    } finally {
      domeGeo.dispose();
      domeMat.dispose();
      sunOrbGeo.dispose();
      sunOrbMat.dispose();
    }

    invalidate();
  }, [quantKey, palette, sunPosition, weather, skyUniforms, invalidate, scene]);

  return (
    <mesh name="sky-dome" scale={[-1, 1, 1]}>
      <sphereGeometry args={[280, 28, 18]} />
      <shaderMaterial
        side={THREE.FrontSide}
        depthWrite={false}
        fog={false}
        uniforms={skyUniforms}
        vertexShader={`
          varying vec3 vWorldDir;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `}
        fragmentShader={`
          uniform vec3 topColor;
          uniform vec3 horizonColor;
          uniform vec3 sunDir;
          uniform vec3 sunGlowColor;
          uniform float haloStrength;
          varying vec3 vWorldDir;
          void main() {
            float h = clamp(vWorldDir.y * 1.65, 0.0, 1.0);
            vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
            float sunCos = max(dot(normalize(vWorldDir), normalize(sunDir)), 0.0);
            float halo = pow(sunCos, 14.0) * haloStrength + pow(sunCos, 220.0) * (haloStrength * 1.4);
            col += sunGlowColor * halo;
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}
