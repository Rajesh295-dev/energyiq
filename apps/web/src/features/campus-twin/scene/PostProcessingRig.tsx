import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { resolveDayNightVisualMix, resolveRenderDiagnosticSpec } from '../lib/renderingConfig';

interface PostProcessingRigProps {
  nightFactor: number;
  msaaSamples: number;
}

/**
 * Single continuous post-processing pipeline that stays mounted without teardown across
 * Sunrise -> Day -> Sunset -> Night transitions (eliminating rebuild flashes).
 * - Daytime (nightFactor <= 0.12): UnrealBloomPass is bypassed (`enabled = false`) and exposure is 1.00
 *   to preserve natural Balanced daytime contrast and edge sharpness via hardware MSAA.
 * - Nighttime (nightFactor >= 0.8): Real HDR UnrealBloomPass + exposure (1.08) produce warm
 *   emissive streetlight, window, charger, and EV light bloom.
 */
export function PostProcessingRig({ nightFactor, msaaSamples }: PostProcessingRigProps) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const composerRef = useRef<EffectComposer | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);

  useEffect(() => {
    const dpr = gl.getPixelRatio();
    const renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(size.width * dpr)),
      Math.max(1, Math.floor(size.height * dpr)),
      {
        type: THREE.HalfFloatType,
        samples: Math.min(msaaSamples, gl.capabilities.maxSamples || 0),
      },
    );

    const composer = new EffectComposer(gl, renderTarget);
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      0.0,
      0.22,
      1.85,
    );
    bloomPass.enabled = false;
    composer.addPass(bloomPass);
    bloomPassRef.current = bloomPass;

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    composerRef.current = composer;
    invalidate();

    return () => {
      composer.dispose();
      renderTarget.dispose();
      composerRef.current = null;
      bloomPassRef.current = null;
      invalidate();
    };
  }, [gl, scene, camera, size.width, size.height, msaaSamples, invalidate]);

  useEffect(() => {
    const diagSpec = resolveRenderDiagnosticSpec();
    const mix = resolveDayNightVisualMix(nightFactor, diagSpec.daylight.dayExposure);
    gl.toneMappingExposure = mix.toneMappingExposure;

    const bloomPass = bloomPassRef.current;
    if (bloomPass) {
      bloomPass.enabled = mix.bloomEnabled;
      bloomPass.strength = mix.bloomStrength;
      bloomPass.threshold = mix.bloomThreshold;
      bloomPass.radius = mix.bloomRadius;
    }
    invalidate();
  }, [gl, nightFactor, invalidate]);

  useFrame(() => {
    composerRef.current?.render();
  }, 1);

  return null;
}
