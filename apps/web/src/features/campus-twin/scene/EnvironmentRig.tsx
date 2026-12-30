import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { AtmospherePalette } from '../environment/types';
import type { WeatherCondition } from '../../../types/api';
import { resolveRenderDiagnosticSpec } from '../lib/renderingConfig';

interface EnvironmentRigProps {
  palette: AtmospherePalette;
  sunPosition: [number, number, number];
  weather: WeatherCondition;
  isSnow?: boolean;
}

type HdriKey = 'clear_day' | 'golden_hour' | 'overcast_rain' | 'winter_snow' | 'night_clear';

const HDRI_PATHS: Record<HdriKey, string> = {
  clear_day: '/assets/hdri/clear_day.hdr',
  golden_hour: '/assets/hdri/golden_hour.hdr',
  overcast_rain: '/assets/hdri/overcast_rain.hdr',
  winter_snow: '/assets/hdri/winter_snow.hdr',
  night_clear: '/assets/hdri/night_clear.hdr',
};

const HDRI_ENV_INTENSITY: Record<HdriKey, number> = {
  clear_day: 0.62,
  golden_hour: 0.68,
  overcast_rain: 0.66,
  winter_snow: 0.68,
  night_clear: 0.48,
};

function selectHdriKey(
  palette: AtmospherePalette,
  weather: WeatherCondition,
  isSnow: boolean,
): HdriKey {
  if (palette.nightFactor >= 0.72) return 'night_clear';
  if (isSnow || weather === 'SNOW') return 'winter_snow';
  if (weather === 'RAIN' || weather === 'OVERCAST' || weather === 'FOG') return 'overcast_rain';
  if (palette.nightFactor >= 0.14 || palette.uiChromeTone === 'dark') return 'golden_hour';
  // Detect golden-hour low sun even before twilight uiChromeTone flips
  const [sx, sy, sz] = palette.sunPosition;
  const elevDeg = Math.asin(Math.max(-1, Math.min(1, sy / (Math.hypot(sx, sy, sz) || 1)))) * (180 / Math.PI);
  if (elevDeg < 14) return 'golden_hour';
  return 'clear_day';
}

const WEATHER_HALO_GAIN: Record<WeatherCondition, number> = {
  CLEAR: 0.30,
  PARTLY_CLOUDY: 0.16,
  OVERCAST: 0.05,
  FOG: 0.06,
  RAIN: 0.04,
  SNOW: 0.08,
};

/**
 * Phase A calibrated architectural-visualization environment rig:
 * - Loads locally bundled, license-verified CC0 1.0 Poly Haven HDRIs (512×256 soft-knee normalized
 *   RGBE; zero external CDNs) and caches PMREM reflections per lighting state.
 * - Aligns `scene.environmentRotation` to backend solar azimuth so specular highlights match shadows.
 * - Retains procedural fallback probe if HDRI decoding fails in headless/restricted contexts.
 * - Renders an atmospheric sky dome with subtle drifting-free FBM cloud veils synchronized strictly
 *   to backend solar position, AtmospherePalette, and WeatherCondition.
 */
export function EnvironmentRig({
  palette,
  sunPosition,
  weather,
  isSnow = false,
}: EnvironmentRigProps) {
  const { gl, scene, invalidate } = useThree();
  const pmremRef = useRef<THREE.PMREMGenerator | null>(null);
  const envCacheRef = useRef<Map<string, THREE.WebGLRenderTarget>>(new Map());
  const fallbackTargetRef = useRef<THREE.WebGLRenderTarget | null>(null);
  const [activeHdriReady, setActiveHdriReady] = useState<HdriKey | null>(null);

  const hdriKey = selectHdriKey(palette, weather, isSnow);
  const cloudAmount =
    weather === 'OVERCAST' || weather === 'RAIN'
      ? 0.65
      : weather === 'PARTLY_CLOUDY' || weather === 'SNOW'
        ? 0.38
        : weather === 'FOG'
          ? 0.52
          : 0.14;

  const skyUniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(palette.skyTop) },
      horizonColor: { value: new THREE.Color(palette.skyHorizon) },
      sunDir: { value: new THREE.Vector3(...sunPosition).normalize() },
      sunGlowColor: { value: new THREE.Color(palette.sunColor) },
      haloStrength: { value: WEATHER_HALO_GAIN[weather] * (1 - palette.nightFactor * 0.85) },
      cloudAmount: { value: cloudAmount },
      cloudTint: { value: new THREE.Color('#f4f7fb') },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Initialize shared PMREMGenerator once
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    pmremRef.current = pmrem;
    const cache = envCacheRef.current;

    return () => {
      cache.forEach((rt) => rt.dispose());
      cache.clear();
      fallbackTargetRef.current?.dispose();
      fallbackTargetRef.current = null;
      pmrem.dispose();
      pmremRef.current = null;
      scene.environment = null;
    };
  }, [gl, scene]);

  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);

  // Load and PMREM-bake the active CC0 HDRI on demand (cached per key)
  useEffect(() => {
    let cancelled = false;
    const pmrem = pmremRef.current;
    if (!pmrem) return;

    const applyEnv = (target: THREE.WebGLRenderTarget, key: HdriKey) => {
      scene.environment = target.texture;
      const baseInt = key === 'clear_day' ? diagSpec.daylight.hdriClearDayIntensity : HDRI_ENV_INTENSITY[key];
      const weatherMod =
        weather === 'RAIN' ? 0.94 : weather === 'OVERCAST' ? 0.98 : weather === 'PARTLY_CLOUDY' ? 0.90 : 1.0;
      scene.environmentIntensity = baseInt * weatherMod;
      // Align warm solar specular lobe in clear_day/golden_hour HDRIs (native peak at phi0=+0.614)
      // directly with authoritative directional sun azimuth so warm specular highlights match shadows.
      if ('environmentRotation' in scene && scene.environmentRotation instanceof THREE.Euler) {
        if (key === 'clear_day' || key === 'golden_hour') {
          const targetPhi = Math.atan2(sunPosition[2], sunPosition[0]);
          scene.environmentRotation.set(0, -(targetPhi - 0.614), 0);
        } else {
          const azim = Math.atan2(sunPosition[0], -sunPosition[2]);
          scene.environmentRotation.set(0, -azim, 0);
        }
      }
      invalidate();
    };

    const cacheKey = `${hdriKey}:${diagSpec.mode}`;
    const cached = envCacheRef.current.get(cacheKey);
    if (cached) {
      applyEnv(cached, hdriKey);
      setActiveHdriReady(hdriKey);
      return;
    }

    const hdriUrl =
      hdriKey === 'clear_day' && diagSpec.mode !== 'legacy'
        ? '/assets/demo_archviz/hdri/daylight_archviz.hdr'
        : HDRI_PATHS[hdriKey];

    const loader = new RGBELoader();
    loader.load(
      hdriUrl,
      (equirect) => {
        if (cancelled || !pmremRef.current) {
          equirect.dispose();
          return;
        }
        try {
          equirect.mapping = THREE.EquirectangularReflectionMapping;
          const pmremTarget = pmremRef.current.fromEquirectangular(equirect);
          envCacheRef.current.set(cacheKey, pmremTarget);
          applyEnv(pmremTarget, hdriKey);
          setActiveHdriReady(hdriKey);
        } catch {
          // Leave procedural fallback active if GPU refuses half-float PMREM
        } finally {
          equirect.dispose();
        }
      },
      undefined,
      () => {
        // Silent graceful fallback to procedural probe below
      },
    );

    return () => {
      cancelled = true;
    };
  }, [hdriKey, weather, sunPosition, scene, invalidate, diagSpec]);

  // Keep sky dome uniforms & fallback probe synchronized to authoritative sun/weather state
  useEffect(() => {
    const sunDir = new THREE.Vector3(...sunPosition).normalize();
    skyUniforms.topColor.value.set(palette.skyTop);
    skyUniforms.horizonColor.value.set(palette.skyHorizon);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.sunGlowColor.value.set(palette.sunColor);
    skyUniforms.haloStrength.value =
      (WEATHER_HALO_GAIN[weather] ?? 0.22) * (1 - palette.nightFactor * 0.88);
    skyUniforms.cloudAmount.value = cloudAmount * (1 - palette.nightFactor * 0.72);
    skyUniforms.cloudTint.value.set(
      palette.nightFactor > 0.5
        ? '#263348'
        : weather === 'RAIN'
          ? '#6f7e8e'
          : hdriKey === 'golden_hour'
            ? '#ffd0a6'
            : '#f3f7fb',
    );

    // Build fallback probe ONLY if no CC0 HDRI has finished loading yet
    if (activeHdriReady !== hdriKey && pmremRef.current) {
      const envScene = new THREE.Scene();
      const domeGeo = new THREE.SphereGeometry(60, 16, 12);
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
          void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor; varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 col = y >= 0.0
              ? mix(horizonColor, topColor, pow(clamp(y, 0.0, 1.0), 0.65))
              : mix(horizonColor * 0.55, groundColor * 0.65, clamp(-y * 2.2, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      envScene.add(new THREE.Mesh(domeGeo, domeMat));
      const prev = fallbackTargetRef.current;
      try {
        const next = pmremRef.current.fromScene(envScene, 0.04, 0.1, 150);
        fallbackTargetRef.current = next;
        if (!envCacheRef.current.has(hdriKey)) {
          scene.environment = next.texture;
          scene.environmentIntensity = 0.34;
        }
        prev?.dispose();
      } catch {
        // Headless fallback
      } finally {
        domeGeo.dispose();
        domeMat.dispose();
      }
    }

    invalidate();
  }, [palette, sunPosition, weather, cloudAmount, hdriKey, activeHdriReady, skyUniforms, scene, invalidate]);

  return (
    <mesh name="sky-dome" scale={[-1, 1, 1]}>
      <sphereGeometry args={[1250, 32, 20]} />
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
          uniform float cloudAmount;
          uniform vec3 cloudTint;
          varying vec3 vWorldDir;

          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.5);
            return fract(p.x * p.y);
          }
          float noise2(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          float fbm(vec2 p) {
            float v = 0.0; float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise2(p);
              p *= 2.07; a *= 0.5;
            }
            return v;
          }

          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = clamp(dir.y * 1.55, 0.0, 1.0);
            vec3 col = mix(horizonColor, topColor, pow(h, 0.68));
            float sunCos = max(dot(dir, normalize(sunDir)), 0.0);
            float mie = pow(sunCos, 10.0) * haloStrength * 0.85;
            float disk = pow(sunCos, 280.0) * (haloStrength * 1.65);
            col += sunGlowColor * (mie + disk);

            if (dir.y > 0.04 && cloudAmount > 0.02) {
              vec2 uv = dir.xz / (dir.y + 0.22) * 1.15;
              float c = smoothstep(0.52 - cloudAmount * 0.28, 0.92 - cloudAmount * 0.08, fbm(uv + vec2(1.4, -0.7)));
              float fade = smoothstep(0.04, 0.28, dir.y);
              vec3 litCloud = mix(cloudTint * 0.96, sunGlowColor * 1.06, pow(sunCos, 4.0) * 0.38);
              col = mix(col, litCloud, c * fade * (0.28 + cloudAmount * 0.28));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}
