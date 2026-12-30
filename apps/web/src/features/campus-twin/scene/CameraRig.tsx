import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EvVehicleStateDto } from '../../../types/api';
import { CAMPUS_CAMERA_PRESETS, type CameraPreset, type CampusSelectionId } from './CampusMasterplan';

const DIAGNOSTIC_CAMERA_VIEWS: Record<string, CameraPreset> = {
  // Frames full Founders Admin Hall spire, front & quad lawns, flanking trees, T-junction road & concrete sidewalk cleanly
  demo: { pos: [10.5, 14.8, 55.5], target: [-0.5, 6.0, 23.6] },
  // Slightly lower cinematic aerial showing architectural elevations, landscape depth, and blue sky horizon
  aerial: { pos: [-26, 30, 98], target: [0, 6.0, 4] },
  admin: CAMPUS_CAMERA_PRESETS['bld-admin'],
  entrance: CAMPUS_CAMERA_PRESETS.entrance,
  overview: CAMPUS_CAMERA_PRESETS.overview,
};

export interface CameraGoal {
  id: CampusSelectionId;
  nonce: number;
}

export interface StageViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CameraRigProps {
  goal: CameraGoal | null;
  stageRect?: StageViewportRect | null;
  followedVehicle?: EvVehicleStateDto | null;
  followEvActive?: boolean;
  onUserInterrupt?: () => void;
  reducedMotion: boolean;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Interruptible cinematic OrbitControls rig for Gautam University.
 * - Opens cleanly on elevated campus overview (zero forced intro lock).
 * - Smooth cubic-eased transitions between campus landmarks and EV hubs.
 * - Optional Follow EV tracking mode with angled chase offset.
 * - Immediately yields to manual drag/zoom; snaps cleanly for reduced-motion.
 */
export function CameraRig({
  goal,
  stageRect = null,
  followedVehicle = null,
  followEvActive = false,
  onUserInterrupt,
  reducedMotion,
}: CameraRigProps) {
  const { camera, gl, size, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const transitionRef = useRef<{
    startPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endPos: THREE.Vector3;
    endTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null>(null);
  const handledNonceRef = useRef<number>(-1);
  const interruptRef = useRef(onUserInterrupt);
  interruptRef.current = onUserInterrupt;

  useEffect(() => {
    const rawCam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('cam')?.toLowerCase().trim()
        : undefined;
    const initial =
      (rawCam && DIAGNOSTIC_CAMERA_VIEWS[rawCam]) ||
      (rawCam && (CAMPUS_CAMERA_PRESETS as Record<string, CameraPreset | undefined>)[rawCam]) ||
      CAMPUS_CAMERA_PRESETS.overview;
    camera.position.set(...initial.pos);
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(...initial.target);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.08;
    controls.minDistance = 7;
    controls.maxDistance = 205;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minPolarAngle = 0.1;
    controls.panSpeed = 0.95;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.95;

    const handleChange = () => {
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -76, 76);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.35, 28);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -60, 64);
      invalidate();
    };
    const handleStart = () => {
      transitionRef.current = null;
      interruptRef.current?.();
    };

    controls.addEventListener('change', handleChange);
    controls.addEventListener('start', handleStart);
    controls.update();
    controlsRef.current = controls;
    invalidate();

    return () => {
      controls.removeEventListener('change', handleChange);
      controls.removeEventListener('start', handleStart);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, invalidate, reducedMotion]);

  // Preserve exact university screen position & apparent size across edge-to-edge full viewport
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    if (
      stageRect &&
      stageRect.width > 80 &&
      stageRect.height > 80 &&
      size.width > stageRect.width + 20
    ) {
      const baseFovRad = (40 * Math.PI) / 180;
      const fPx = (stageRect.height * 0.5) / Math.tan(baseFovRad * 0.5);
      const fullFovDeg = (2 * Math.atan((size.height * 0.5) / fPx) * 180) / Math.PI;
      const stageCx = stageRect.x + stageRect.width * 0.5;
      const stageCy = stageRect.y + stageRect.height * 0.5;
      const offsetX = size.width * 0.5 - stageCx;
      const offsetY = size.height * 0.5 - stageCy;
      camera.fov = fullFovDeg;
      camera.aspect = size.width / Math.max(1, size.height);
      camera.setViewOffset(size.width, size.height, offsetX, offsetY, size.width, size.height);
      camera.updateProjectionMatrix();
    } else {
      camera.clearViewOffset();
      camera.fov = 40;
      camera.aspect = size.width / Math.max(1, size.height);
      camera.updateProjectionMatrix();
    }
    invalidate();
  }, [camera, stageRect, size.width, size.height, invalidate]);

  useEffect(() => {
    if (!goal || goal.nonce === handledNonceRef.current) return;
    handledNonceRef.current = goal.nonce;
    const preset = CAMPUS_CAMERA_PRESETS[goal.id] ?? CAMPUS_CAMERA_PRESETS.overview;
    const controls = controlsRef.current;
    if (!controls) return;

    if (reducedMotion) {
      camera.position.set(...preset.pos);
      controls.target.set(...preset.target);
      controls.update();
      transitionRef.current = null;
      invalidate();
    } else {
      const dist = camera.position.distanceTo(new THREE.Vector3(...preset.pos));
      const duration = THREE.MathUtils.clamp(0.55 + dist / 145, 0.65, 1.35);
      transitionRef.current = {
        startPos: camera.position.clone(),
        startTarget: controls.target.clone(),
        endPos: new THREE.Vector3(...preset.pos),
        endTarget: new THREE.Vector3(...preset.target),
        elapsed: 0,
        duration,
      };
      invalidate();
    }
  }, [goal, camera, invalidate, reducedMotion]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (followEvActive && followedVehicle && followedVehicle.status !== 'EXITED') {
      const lookX = followedVehicle.positionX;
      const lookY = 0.85;
      const lookZ = followedVehicle.positionZ;
      const backX = Math.sin(followedVehicle.headingRad);
      const backZ = Math.cos(followedVehicle.headingRad);
      const desiredPos = new THREE.Vector3(lookX - backX * 10.5 + 3.8, 6.2, lookZ - backZ * 10.5 + 3.2);
      const desiredLook = new THREE.Vector3(lookX, lookY, lookZ);
      if (reducedMotion) {
        camera.position.copy(desiredPos);
        controls.target.copy(desiredLook);
      } else {
        const step = 1 - Math.exp(-Math.min(delta, 0.05) * 4.5);
        camera.position.lerp(desiredPos, step);
        controls.target.lerp(desiredLook, step);
      }
      controls.update();
      invalidate();
      return;
    }

    const anim = transitionRef.current;
    if (!anim) return;

    anim.elapsed += Math.min(delta, 0.05);
    const rawT = Math.min(1, anim.elapsed / anim.duration);
    const eased = easeInOutCubic(rawT);

    camera.position.lerpVectors(anim.startPos, anim.endPos, eased);
    controls.target.lerpVectors(anim.startTarget, anim.endTarget, eased);
    controls.update();

    if (rawT >= 1) {
      camera.position.copy(anim.endPos);
      controls.target.copy(anim.endTarget);
      controls.update();
      transitionRef.current = null;
    } else {
      invalidate();
    }
  });

  return null;
}
