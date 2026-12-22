import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMPUS_CAMERA_PRESETS, type CampusSelectionId } from './CampusMasterplan';

export interface CameraGoal {
  id: CampusSelectionId;
  nonce: number;
}

interface CameraRigProps {
  goal: CameraGoal | null;
  reducedMotion: boolean;
}

/**
 * Direct Three.js OrbitControls rig for the full 14-asset Gautam University campus.
 * Opens immediately on the elevated campus overview (no forced intro animation).
 * Cancels programmatic focus lerp on manual drag/zoom; snaps instantly for reduced-motion.
 */
export function CameraRig({ goal, reducedMotion }: CameraRigProps) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const targetPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookRef = useRef<THREE.Vector3 | null>(null);
  const handledNonceRef = useRef<number>(-1);

  useEffect(() => {
    const initial = CAMPUS_CAMERA_PRESETS.overview;
    camera.position.set(...initial.pos);
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(...initial.target);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.08;
    controls.minDistance = 14;
    controls.maxDistance = 200;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = 0.12;
    controls.panSpeed = 0.95;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.95;

    const handleChange = () => {
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -74, 74);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.5, 28);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -58, 62);
      invalidate();
    };
    const handleStart = () => {
      targetPosRef.current = null;
      targetLookRef.current = null;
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
      targetPosRef.current = null;
      targetLookRef.current = null;
      invalidate();
    } else {
      targetPosRef.current = new THREE.Vector3(...preset.pos);
      targetLookRef.current = new THREE.Vector3(...preset.target);
      invalidate();
    }
  }, [goal, camera, invalidate, reducedMotion]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const goalPos = targetPosRef.current;
    const goalLook = targetLookRef.current;
    if (!goalPos || !goalLook) return;

    const step = 1 - Math.exp(-Math.min(delta, 0.05) * 6.5);
    camera.position.lerp(goalPos, step);
    controls.target.lerp(goalLook, step);
    controls.update();

    if (camera.position.distanceTo(goalPos) < 0.1 && controls.target.distanceTo(goalLook) < 0.1) {
      camera.position.copy(goalPos);
      controls.target.copy(goalLook);
      controls.update();
      targetPosRef.current = null;
      targetLookRef.current = null;
    } else {
      invalidate();
    }
  });

  return null;
}
