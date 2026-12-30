import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Season } from '../../../types/api';
import type { AtmospherePalette } from '../environment/types';
import type { SeasonVisualPalette } from '../environment/seasons';
import { loadDemoFoliageBundle, type FoliageAtlasBundle } from '../lib/pbrAssets';
import {
  buildDistantWoodland,
  buildLakeShorelineDetails,
  buildSuburbanHouses,
  ENTRANCE_EXT_END_Z,
  ENTRANCE_EXT_START_Z,
  ENTRANCE_EXT_WIDTH,
  LAKE_CENTER,
  LAKE_WATER_Y,
  lakeShoreRadius,
  NEIGHBORHOOD_CURVED_STREETS,
  PUBLIC_ROAD_HALF_X,
  PUBLIC_ROAD_WIDTH,
  PUBLIC_ROAD_Z,
  WORLD_BASE_Y,
} from './surroundingWorldData';
import { buildRibbonGeometry } from './roadNetwork';
import { mergeStaticGeometries } from './lib/geometryMerge';

function makeGableRoofGeometry(): THREE.BufferGeometry {
  const hw = 0.56;
  const hd = 0.58;
  const shape = new THREE.Shape();
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(0, 1);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: hw * 2, bevelEnabled: false });
  g.translate(0, 0, -hw);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function makeHipRoofGeometry(): THREE.BufferGeometry {
  const hw = 0.56;
  const hd = 0.58;
  const rw = 0.22;
  const positions = new Float32Array([
    -hw, 0, hd, hw, 0, hd, rw, 1, 0,
    -hw, 0, hd, rw, 1, 0, -rw, 1, 0,
    hw, 0, -hd, -hw, 0, -hd, -rw, 1, 0,
    hw, 0, -hd, -rw, 1, 0, rw, 1, 0,
    hw, 0, hd, hw, 0, -hd, rw, 1, 0,
    -hw, 0, -hd, -hw, 0, hd, -rw, 1, 0,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function makeDistantBroadleafCardGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const count = 7;
  for (let i = 0; i < count; i += 1) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
    const theta = i * 2.399963;
    const w = 4.6 + (i % 2) * 0.7;
    const g = new THREE.PlaneGeometry(w, w * 0.90, 1, 1);
    const dx = Math.sin(phi) * Math.cos(theta) * 1.18;
    const dy = Math.cos(phi) * 0.95;
    const dz = Math.sin(phi) * Math.sin(theta) * 1.18;
    g.rotateX(Math.cos(phi) * 0.55 + (i % 2 === 0 ? 0.16 : -0.16));
    g.rotateY(theta + Math.PI * 0.5);
    g.translate(dx, 5.15 + dy, dz);
    g.computeVertexNormals();
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const tmp = new THREE.Vector3();
    const nVec = new THREE.Vector3();
    for (let v = 0; v < norm.count; v += 1) {
      tmp.fromBufferAttribute(pos, v).sub(new THREE.Vector3(0, 4.4, 0)).normalize();
      nVec.fromBufferAttribute(norm, v).lerp(tmp, 0.72).normalize();
      norm.setXYZ(v, nVec.x, nVec.y, nVec.z);
    }
    parts.push(g);
  }
  return mergeStaticGeometries(parts);
}

function makeDistantConiferCardGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number]> = [
    [2.1, 2.9, 5],
    [3.8, 2.4, 5],
    [5.4, 1.9, 4],
    [6.8, 1.3, 4],
  ];
  for (let t = 0; t < tiers.length; t += 1) {
    const [cy, span, cards] = tiers[t];
    for (let c = 0; c < cards; c += 1) {
      const ang = (c / cards) * Math.PI * 2 + t * 0.68;
      const g = new THREE.PlaneGeometry(span * 0.92, span * 1.15, 1, 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v += 1) {
        const frac = (pos.getY(v) + span * 0.575) / (span * 1.15);
        pos.setZ(v, -frac * frac * 0.48);
      }
      g.translate(0, span * 0.44, 0);
      g.rotateX(-Math.PI * 0.5 + 0.36);
      g.rotateY(ang);
      g.translate(0, cy + (c % 2) * 0.22, 0);
      g.computeVertexNormals();
      parts.push(g);
    }
  }
  return mergeStaticGeometries(parts);
}

function makeLakeWaterGeometry(): THREE.BufferGeometry {
  const segs = 96;
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i += 1) {
    const ang = (i / segs) * Math.PI * 2;
    const r = lakeShoreRadius(ang) * 1.07;
    const lx = Math.cos(ang) * (r / 1.12);
    const lz = Math.sin(ang) * (r / 0.72);
    if (i === 0) shape.moveTo(lx, -lz);
    else shape.lineTo(lx, -lz);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(LAKE_CENTER.x, LAKE_WATER_Y, LAKE_CENTER.z);
  geo.computeVertexNormals();
  return geo;
}

function makeRectGeo(x: number, z: number, w: number, l: number, y: number, rotY = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, l);
  g.rotateX(-Math.PI / 2);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function makeDiscGeo(x: number, z: number, r: number, y: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, 24);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

interface SurroundingLandscapeProps {
  season: Season;
  palette: AtmospherePalette;
  seasonPalette: SeasonVisualPalette;
  isRain: boolean;
  reducedMotion: boolean;
}

/**
 * Decorative distant surrounding landscape beyond the operational Gautam University campus:
 * - Substantial woodland buffers & rolling meadow terrain between campus and distant features
 * - Distant East natural irregular lake (muted realistic olive-teal/slate water, reeds, boulders)
 * - Distant West suburban neighborhood along curving streets (4 varied archetypes, porches,
 *   chimneys, cross-gables, pitched garage roofs, yard trees, muted residential palettes)
 * - Preserved South extended entrance boulevard connecting to the East–West public arterial road
 *
 * Zero labels, zero click handlers, zero energy/asset/AI participation.
 */
export function SurroundingLandscape({
  season,
  palette,
  seasonPalette,
  isRain,
  reducedMotion,
}: SurroundingLandscapeProps) {
  const { invalidate } = useThree();
  const [foliage, setFoliage] = useState<{
    broadleaf: FoliageAtlasBundle | null;
    conifer: FoliageAtlasBundle | null;
  }>({ broadleaf: null, conifer: null });

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      loadDemoFoliageBundle('broadleaf', 2),
      loadDemoFoliageBundle('conifer', 2),
    ]).then(([b, c]) => {
      if (cancelled) return;
      setFoliage({
        broadleaf: b.status === 'fulfilled' ? b.value : null,
        conifer: c.status === 'fulfilled' ? c.value : null,
      });
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [invalidate]);

  const houses = useMemo(() => buildSuburbanHouses(), []);
  const distantTrees = useMemo(() => buildDistantWoodland(houses), [houses]);
  const shoreline = useMemo(() => buildLakeShorelineDetails(), []);

  // Build merged decorative road surfaces (South extension + Public arterial + curving West streets & driveways)
  const roads = useMemo(() => {
    const asphaltParts: THREE.BufferGeometry[] = [];
    const sidewalkParts: THREE.BufferGeometry[] = [];
    const whiteParts: THREE.BufferGeometry[] = [];
    const yellowParts: THREE.BufferGeometry[] = [];

    // 1. Extended South University Entrance Boulevard (z=59.5 -> 123)
    const extLen = ENTRANCE_EXT_END_Z - ENTRANCE_EXT_START_Z;
    const extMidZ = (ENTRANCE_EXT_START_Z + ENTRANCE_EXT_END_Z) * 0.5;
    asphaltParts.push(makeRectGeo(0, extMidZ, ENTRANCE_EXT_WIDTH, extLen, 0.058));
    sidewalkParts.push(makeRectGeo(-ENTRANCE_EXT_WIDTH / 2 - 1.18, extMidZ - 2.6, 1.9, extLen - 5.2, 0.095));
    sidewalkParts.push(makeRectGeo(ENTRANCE_EXT_WIDTH / 2 + 1.18, extMidZ - 2.6, 1.9, extLen - 5.2, 0.095));
    yellowParts.push(makeRectGeo(-0.16, extMidZ - 3.6, 0.13, extLen - 7.4, 0.068));
    yellowParts.push(makeRectGeo(0.16, extMidZ - 3.6, 0.13, extLen - 7.4, 0.068));
    whiteParts.push(makeRectGeo(-ENTRANCE_EXT_WIDTH / 2 + 0.34, extMidZ - 3.4, 0.12, extLen - 6.8, 0.068));
    whiteParts.push(makeRectGeo(ENTRANCE_EXT_WIDTH / 2 - 0.34, extMidZ - 3.4, 0.12, extLen - 6.8, 0.068));
    whiteParts.push(makeRectGeo(1.95, PUBLIC_ROAD_Z - 7.4, 3.6, 0.36, 0.070));
    for (const cx of [-2.8, -1.7, -0.6, 0.6, 1.7, 2.8]) {
      whiteParts.push(makeRectGeo(cx, PUBLIC_ROAD_Z - 9.2, 0.56, 2.2, 0.070));
    }

    // 2. East–West Public Arterial Roadway (`z = 123`, `x in [-680, 680]`)
    const pubLen = PUBLIC_ROAD_HALF_X * 2;
    asphaltParts.push(makeRectGeo(0, PUBLIC_ROAD_Z, pubLen, PUBLIC_ROAD_WIDTH, 0.054));
    sidewalkParts.push(makeRectGeo(-140, PUBLIC_ROAD_Z - PUBLIC_ROAD_WIDTH / 2 - 1.05, 420, 1.8, 0.088));
    sidewalkParts.push(makeRectGeo(110, PUBLIC_ROAD_Z - PUBLIC_ROAD_WIDTH / 2 - 1.05, 160, 1.8, 0.088));
    yellowParts.push(makeRectGeo(0, PUBLIC_ROAD_Z - 0.16, pubLen - 8, 0.14, 0.066));
    yellowParts.push(makeRectGeo(0, PUBLIC_ROAD_Z + 0.16, pubLen - 8, 0.14, 0.066));
    whiteParts.push(makeRectGeo(0, PUBLIC_ROAD_Z - PUBLIC_ROAD_WIDTH / 2 + 0.42, pubLen - 8, 0.14, 0.066));
    whiteParts.push(makeRectGeo(0, PUBLIC_ROAD_Z + PUBLIC_ROAD_WIDTH / 2 - 0.42, pubLen - 8, 0.14, 0.066));

    // 3. Curving Distant West Suburban Streets, Sidewalks & Cul-de-Sacs
    for (const st of NEIGHBORHOOD_CURVED_STREETS) {
      const curve = new THREE.CatmullRomCurve3(
        st.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
        false,
        'catmullrom',
        0.5,
      );
      const hw = st.width * 0.5;
      asphaltParts.push(buildRibbonGeometry(curve, 32, -hw, hw, 0.052, 0.08));
      sidewalkParts.push(buildRibbonGeometry(curve, 32, -hw - 1.35, -hw - 0.18, 0.072, 0.08));
      sidewalkParts.push(buildRibbonGeometry(curve, 32, hw + 0.18, hw + 1.35, 0.072, 0.08));
      if (st.culDeSac) {
        asphaltParts.push(makeDiscGeo(st.culDeSac.x, st.culDeSac.z, st.culDeSac.radius, 0.052));
      }
    }

    // 4. Oriented suburban driveways connecting each house cleanly to its curved street edge
    for (const h of houses) {
      sidewalkParts.push(makeRectGeo(h.drivewayX, h.drivewayZ, h.drivewayW, h.drivewayL, 0.062, h.drivewayRotY));
    }

    const asphaltGeo = mergeStaticGeometries(asphaltParts);
    const sidewalkGeo = mergeStaticGeometries(sidewalkParts);
    const whiteGeo = mergeStaticGeometries(whiteParts);
    const yellowGeo = mergeStaticGeometries(yellowParts);
    [...asphaltParts, ...sidewalkParts, ...whiteParts, ...yellowParts].forEach((g) => g.dispose());
    return { asphaltGeo, sidewalkGeo, whiteGeo, yellowGeo };
  }, [houses]);

  useEffect(() => {
    return () => {
      roads.asphaltGeo.dispose();
      roads.sidewalkGeo.dispose();
      roads.whiteGeo.dispose();
      roads.yellowGeo.dispose();
    };
  }, [roads]);

  const geos = useMemo(() => {
    const lakeWater = makeLakeWaterGeometry();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const gableRoof = makeGableRoofGeometry();
    const hipRoof = makeHipRoofGeometry();
    const reedGeo = new THREE.ConeGeometry(0.18, 1.5, 4);
    reedGeo.translate(0, 0.68, 0);
    const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 5);
    trunkGeo.translate(0, 2.0, 0);
    const broadleafCrown = makeDistantBroadleafCardGeo();
    const coniferCrown = makeDistantConiferCardGeo();
    return { lakeWater, box, gableRoof, hipRoof, reedGeo, rockGeo, trunkGeo, broadleafCrown, coniferCrown };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  // Lightweight natural freshwater shader (restrained slate-olive-teal tones, zero artificial blue pond glare)
  const waterUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSkyTop: { value: new THREE.Color(palette.skyTop) },
      uSkyHorizon: { value: new THREE.Color(palette.skyHorizon) },
      uSunDir: { value: new THREE.Vector3(...palette.sunPosition).normalize() },
      uSunColor: { value: new THREE.Color(palette.sunColor) },
      uNightFactor: { value: palette.nightFactor },
      uIsSnow: { value: seasonPalette.snowCap ? 1.0 : 0.0 },
      uIsWinter: { value: season === 'WINTER' ? 1.0 : 0.0 },
      uIsRain: { value: isRain ? 1.0 : 0.0 },
      uLakeCenter: { value: new THREE.Vector2(LAKE_CENTER.x, LAKE_CENTER.z) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    waterUniforms.uSkyTop.value.set(palette.skyTop);
    waterUniforms.uSkyHorizon.value.set(palette.skyHorizon);
    waterUniforms.uSunDir.value.set(...palette.sunPosition).normalize();
    waterUniforms.uSunColor.value.set(palette.sunColor);
    waterUniforms.uNightFactor.value = palette.nightFactor;
    waterUniforms.uIsSnow.value = seasonPalette.snowCap ? 1.0 : 0.0;
    waterUniforms.uIsWinter.value = season === 'WINTER' ? 1.0 : 0.0;
    waterUniforms.uIsRain.value = isRain ? 1.0 : 0.0;
  }, [waterUniforms, palette, season, seasonPalette.snowCap, isRain]);

  useFrame((_, delta) => {
    if (reducedMotion || season === 'WINTER') return;
    waterUniforms.uTime.value += Math.min(delta, 0.05);
  });

  // Architectural house archetype subsets
  const gableHouses = useMemo(() => houses.filter((h) => h.roofKind === 'gable'), [houses]);
  const hipHouses = useMemo(() => houses.filter((h) => h.roofKind === 'hip'), [houses]);
  const garageHouses = useMemo(() => houses.filter((h) => h.hasGarageWing), [houses]);
  const wingHouses = useMemo(() => houses.filter((h) => h.archetype === 'cross_gable' || h.archetype === 'cottage'), [houses]);
  const porchHouses = useMemo(() => houses.filter((h) => h.hasPorch), [houses]);
  const chimneyHouses = useMemo(() => houses.filter((h) => h.hasChimney), [houses]);

  const wallRef = useRef<THREE.InstancedMesh>(null);
  const garageRef = useRef<THREE.InstancedMesh>(null);
  const garageRoofRef = useRef<THREE.InstancedMesh>(null);
  const wingRef = useRef<THREE.InstancedMesh>(null);
  const wingRoofRef = useRef<THREE.InstancedMesh>(null);
  const porchRef = useRef<THREE.InstancedMesh>(null);
  const chimneyRef = useRef<THREE.InstancedMesh>(null);
  const gableRef = useRef<THREE.InstancedMesh>(null);
  const hipRef = useRef<THREE.InstancedMesh>(null);
  const winRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const localToWorld = (h: (typeof houses)[number], lx: number, lz: number): [number, number] => {
      const cosR = Math.cos(h.rotY);
      const sinR = Math.sin(h.rotY);
      return [h.x + lx * cosR + lz * sinR, h.z - lx * sinR + lz * cosR];
    };

    if (wallRef.current) {
      houses.forEach((h, i) => {
        dummy.position.set(h.x, WORLD_BASE_Y + h.height * 0.5, h.z);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(h.width, h.height, h.depth);
        dummy.updateMatrix();
        wallRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(h.wallColor);
        wallRef.current!.setColorAt(i, color);
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
      if (wallRef.current.instanceColor) wallRef.current.instanceColor.needsUpdate = true;
    }

    if (garageRef.current && garageRoofRef.current) {
      garageHouses.forEach((h, i) => {
        const [gx, gz] = localToWorld(h, h.sideWingOffset * (h.width * 0.48), h.depth * 0.14);
        dummy.position.set(gx, WORLD_BASE_Y + 1.45, gz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(4.5, 2.9, 5.4);
        dummy.updateMatrix();
        garageRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(h.wallColor).offsetHSL(0, 0, -0.045);
        garageRef.current!.setColorAt(i, color);

        dummy.position.set(gx, WORLD_BASE_Y + 2.9, gz);
        dummy.scale.set(4.5, 1.4, 5.4);
        dummy.updateMatrix();
        garageRoofRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.snowCap ? '#dce6f0' : h.roofColor);
        garageRoofRef.current!.setColorAt(i, color);
      });
      garageRef.current.instanceMatrix.needsUpdate = true;
      if (garageRef.current.instanceColor) garageRef.current.instanceColor.needsUpdate = true;
      garageRoofRef.current.instanceMatrix.needsUpdate = true;
      if (garageRoofRef.current.instanceColor) garageRoofRef.current.instanceColor.needsUpdate = true;
    }

    // Perpendicular front cross-gable wing on cross_gable & cottage homes (breaks box silhouette!)
    if (wingRef.current && wingRoofRef.current) {
      wingHouses.forEach((h, i) => {
        const ww = h.width * 0.46;
        const wd = h.depth * 0.46;
        const wh = h.height * (h.archetype === 'cottage' ? 0.92 : 0.98);
        const [wx, wz] = localToWorld(h, -h.sideWingOffset * h.width * 0.20, h.depth * 0.36);
        dummy.position.set(wx, WORLD_BASE_Y + wh * 0.5, wz);
        dummy.rotation.set(0, h.rotY + Math.PI * 0.5, 0);
        dummy.scale.set(wd, wh, ww);
        dummy.updateMatrix();
        wingRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(h.wallColor).offsetHSL(0, 0, 0.02);
        wingRef.current!.setColorAt(i, color);

        dummy.position.set(wx, WORLD_BASE_Y + wh, wz);
        dummy.scale.set(wd, h.roofHeight * 0.88, ww);
        dummy.updateMatrix();
        wingRoofRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.snowCap ? '#dce6f0' : h.roofColor);
        wingRoofRef.current!.setColorAt(i, color);
      });
      wingRef.current.instanceMatrix.needsUpdate = true;
      if (wingRef.current.instanceColor) wingRef.current.instanceColor.needsUpdate = true;
      wingRoofRef.current.instanceMatrix.needsUpdate = true;
      if (wingRoofRef.current.instanceColor) wingRoofRef.current.instanceColor.needsUpdate = true;
    }

    if (porchRef.current) {
      porchHouses.forEach((h, i) => {
        const [px, pz] = localToWorld(h, 0, h.depth * 0.5 + 0.95);
        dummy.position.set(px, WORLD_BASE_Y + 2.35, pz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(h.width * 0.42, 0.22, 1.9);
        dummy.updateMatrix();
        porchRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.snowCap ? '#dce6f0' : h.trimColor);
        porchRef.current!.setColorAt(i, color);
      });
      porchRef.current.instanceMatrix.needsUpdate = true;
      if (porchRef.current.instanceColor) porchRef.current.instanceColor.needsUpdate = true;
    }

    if (chimneyRef.current) {
      chimneyHouses.forEach((h, i) => {
        const [cx, cz] = localToWorld(h, -h.sideWingOffset * (h.width * 0.28), -h.depth * 0.16);
        const ch = h.height + h.roofHeight + 0.95;
        dummy.position.set(cx, WORLD_BASE_Y + ch * 0.5, cz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(0.72, ch, 0.72);
        dummy.updateMatrix();
        chimneyRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(i % 2 === 0 ? '#7f5e52' : '#7b7872');
        chimneyRef.current!.setColorAt(i, color);
      });
      chimneyRef.current.instanceMatrix.needsUpdate = true;
      if (chimneyRef.current.instanceColor) chimneyRef.current.instanceColor.needsUpdate = true;
    }

    const applyRoofs = (mesh: THREE.InstancedMesh | null, list: typeof houses) => {
      if (!mesh) return;
      list.forEach((h, i) => {
        dummy.position.set(h.x, WORLD_BASE_Y + h.height, h.z);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(h.width, h.roofHeight, h.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.snowCap ? '#dce6f0' : h.roofColor);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    applyRoofs(gableRef.current, gableHouses);
    applyRoofs(hipRef.current, hipHouses);

    if (winRef.current) {
      let wi = 0;
      houses.forEach((h) => {
        for (const side of [-1, 1]) {
          for (const dx of [-0.26, 0.26]) {
            const [wx, wz] = localToWorld(h, dx * h.width, side * (h.depth * 0.5 + 0.05));
            dummy.position.set(wx, WORLD_BASE_Y + h.height * 0.54, wz);
            dummy.rotation.set(0, h.rotY, 0);
            dummy.scale.set(1.22, Math.min(1.25, h.height * 0.28), 0.08);
            dummy.updateMatrix();
            winRef.current!.setMatrixAt(wi, dummy.matrix);
            const lit = palette.nightFactor > 0.35 && wi % 3 !== 0;
            color.set(lit ? '#deb876' : '#2d3f4f');
            winRef.current!.setColorAt(wi, color);
            wi += 1;
          }
        }
      });
      winRef.current.count = wi;
      winRef.current.instanceMatrix.needsUpdate = true;
      if (winRef.current.instanceColor) winRef.current.instanceColor.needsUpdate = true;
    }
  }, [houses, gableHouses, hipHouses, garageHouses, wingHouses, porchHouses, chimneyHouses, seasonPalette.snowCap, palette.nightFactor]);

  // Distant woodland & lake shoreline instanced meshes
  const distTrunkRef = useRef<THREE.InstancedMesh>(null);
  const distBroadRef = useRef<THREE.InstancedMesh>(null);
  const distConifRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);

  const broadTrees = useMemo(() => distantTrees.filter((t) => t.kind === 'broadleaf'), [distantTrees]);
  const conifTrees = useMemo(() => distantTrees.filter((t) => t.kind === 'conifer'), [distantTrees]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (distTrunkRef.current) {
      distantTrees.forEach((t, i) => {
        dummy.position.set(t.x, t.y - 0.15, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(t.scaleXZ, t.scaleY, t.scaleXZ);
        dummy.updateMatrix();
        distTrunkRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.barkColor).offsetHSL(0, -0.05, ((i % 5) - 2) * 0.025);
        distTrunkRef.current!.setColorAt(i, color);
      });
      distTrunkRef.current.instanceMatrix.needsUpdate = true;
      if (distTrunkRef.current.instanceColor) distTrunkRef.current.instanceColor.needsUpdate = true;
    }

    if (distBroadRef.current) {
      if (season === 'WINTER') {
        distBroadRef.current.count = 0;
      } else {
        const pal =
          season === 'FALL'
            ? ['#9a5b32', '#ab7034', '#6d7840', '#8d4c2c', '#b68a3c']
            : season === 'SUMMER'
              ? ['#3e6835', '#49743c', '#365b2f', '#527c44', '#436d37']
              : ['#567d43', '#61884b', '#4b703c', '#6a9053', '#527740'];
        broadTrees.forEach((t, i) => {
          dummy.position.set(t.x, t.y - 0.15, t.z);
          dummy.rotation.set(0, t.rotY, 0);
          dummy.scale.set(t.scaleXZ, t.scaleY, t.scaleXZ);
          dummy.updateMatrix();
          distBroadRef.current!.setMatrixAt(i, dummy.matrix);
          color.set(pal[t.toneIdx % pal.length]).offsetHSL(((i % 7) - 3) * 0.008, -0.06, ((i % 5) - 2) * 0.02);
          distBroadRef.current!.setColorAt(i, color);
        });
        distBroadRef.current.count = broadTrees.length;
        distBroadRef.current.instanceMatrix.needsUpdate = true;
        if (distBroadRef.current.instanceColor) distBroadRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (distConifRef.current) {
      conifTrees.forEach((t, i) => {
        dummy.position.set(t.x, t.y - 0.15, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(t.scaleXZ, t.scaleY, t.scaleXZ);
        dummy.updateMatrix();
        distConifRef.current!.setMatrixAt(i, dummy.matrix);
        const base = seasonPalette.snowCap ? '#8da3a0' : season === 'SUMMER' ? '#355c32' : '#3d663a';
        color.set(base).offsetHSL(((i % 5) - 2) * 0.008, -0.05, ((i % 4) - 1.5) * 0.025);
        distConifRef.current!.setColorAt(i, color);
      });
      distConifRef.current.count = conifTrees.length;
      distConifRef.current.instanceMatrix.needsUpdate = true;
      if (distConifRef.current.instanceColor) distConifRef.current.instanceColor.needsUpdate = true;
    }

    if (reedRef.current) {
      shoreline.reeds.forEach((r, i) => {
        dummy.position.set(r.x, r.y - 0.08, r.z);
        dummy.rotation.set(((i % 5) - 2) * 0.08, r.rotY, ((i % 3) - 1) * 0.07);
        dummy.scale.set(r.scaleXZ, r.scaleY, r.scaleXZ);
        dummy.updateMatrix();
        reedRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(season === 'WINTER' ? '#8f8464' : season === 'FALL' ? '#8a7e4a' : '#53733e');
        reedRef.current!.setColorAt(i, color);
      });
      reedRef.current.instanceMatrix.needsUpdate = true;
      if (reedRef.current.instanceColor) reedRef.current.instanceColor.needsUpdate = true;
    }

    if (rockRef.current) {
      shoreline.rocks.forEach((rk, i) => {
        dummy.position.set(rk.x, rk.y, rk.z);
        dummy.rotation.set(0.15 * (i % 3), rk.rotY, 0.1 * (i % 4));
        dummy.scale.set(rk.scaleXZ, rk.scaleY, rk.scaleXZ * 0.85);
        dummy.updateMatrix();
        rockRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.snowCap ? '#b8c3ce' : '#74766e').offsetHSL(0, 0, ((i % 5) - 2) * 0.03);
        rockRef.current!.setColorAt(i, color);
      });
      rockRef.current.instanceMatrix.needsUpdate = true;
      if (rockRef.current.instanceColor) rockRef.current.instanceColor.needsUpdate = true;
    }
  }, [distantTrees, broadTrees, conifTrees, shoreline, season, seasonPalette.barkColor, seasonPalette.snowCap]);

  const asphaltColor = seasonPalette.snowCap ? '#646e78' : isRain ? '#2a323b' : '#4a5058';
  const sidewalkColor = seasonPalette.snowCap ? '#d2dce6' : isRain ? '#a9a69d' : '#d6d1c4';

  return (
    <group name="surrounding-decorative-environment">
      {/* South Extended Boulevard, Public Arterial Roadway & Curving Distant West Streets */}
      <mesh geometry={roads.asphaltGeo} receiveShadow={false}>
        <meshStandardMaterial color={asphaltColor} roughness={isRain ? 0.28 : 0.90} metalness={isRain ? 0.2 : 0.03} />
      </mesh>
      <mesh geometry={roads.sidewalkGeo} receiveShadow={false}>
        <meshStandardMaterial color={sidewalkColor} roughness={0.88} />
      </mesh>
      <mesh geometry={roads.whiteGeo}>
        <meshBasicMaterial color={seasonPalette.snowCap ? '#c4cdd6' : '#dedcd3'} />
      </mesh>
      <mesh geometry={roads.yellowGeo}>
        <meshBasicMaterial color={seasonPalette.snowCap ? '#bfb088' : '#c9a44a'} />
      </mesh>

      {/* Distant East Natural Lake — muted olive-teal/slate freshwater shader (zero real-time reflections) */}
      <mesh geometry={geos.lakeWater} name="east-natural-lake">
        <shaderMaterial
          uniforms={waterUniforms}
          vertexShader={`
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform vec3 uSkyTop;
            uniform vec3 uSkyHorizon;
            uniform vec3 uSunDir;
            uniform vec3 uSunColor;
            uniform float uNightFactor;
            uniform float uIsSnow;
            uniform float uIsWinter;
            uniform float uIsRain;
            uniform vec2 uLakeCenter;
            varying vec3 vWorldPos;

            void main() {
              vec2 p = vWorldPos.xz;
              float freq = mix(0.24, 0.52, uIsRain);
              float t = uTime * mix(0.55, 1.35, uIsRain);
              float nx =
                sin(p.x * freq + t * 1.0) * cos(p.y * freq * 0.85 - t * 0.8) * 0.042 +
                sin(p.x * 0.62 - p.y * 0.51 + t * 1.6) * 0.020;
              float nz =
                cos(p.x * freq * 0.9 - t * 0.9) * sin(p.y * freq * 1.1 + t * 1.15) * 0.042 +
                cos(p.y * 0.68 + p.x * 0.39 - t * 1.5) * 0.020;

              vec3 N = normalize(vec3(nx, 1.0, nz));
              vec3 V = normalize(cameraPosition - vWorldPos);
              vec3 L = normalize(uSunDir);
              vec3 H = normalize(L + V);

              float distNorm = clamp(length((p - uLakeCenter) * vec2(1.12, 0.72)) / 58.0, 0.0, 1.0);
              vec3 shallowCol = mix(vec3(0.18, 0.24, 0.20), vec3(0.08, 0.12, 0.14), uNightFactor);
              vec3 deepCol = mix(vec3(0.08, 0.15, 0.19), vec3(0.03, 0.06, 0.10), uNightFactor);
              vec3 waterBase = mix(shallowCol, deepCol, smoothstep(0.12, 0.88, distNorm));
              // Subtle darker reed-bank ambient shadow right against shore
              waterBase *= mix(1.0, 0.72, smoothstep(0.80, 1.0, distNorm));
              waterBase = mix(waterBase, vec3(0.14, 0.18, 0.21), uIsRain * 0.45);

              float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.8);
              vec3 skyRaw = mix(uSkyHorizon, uSkyTop, clamp(V.y * 1.1, 0.0, 1.0));
              vec3 skyRefl = mix(skyRaw, vec3(0.28, 0.34, 0.38), 0.36); // restrain sky saturation so lake reads natural
              vec3 col = mix(waterBase, skyRefl, clamp(0.10 + fresnel * 0.46, 0.0, 0.58));

              float specPow = mix(110.0, 42.0, uIsRain);
              float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.55, 0.24, uNightFactor) * (1.0 - uIsRain * 0.55);
              col += uSunColor * spec;

              if (uIsWinter > 0.5) {
                float iceMask = mix(0.74, 0.92, uIsSnow);
                vec3 iceCol = mix(vec3(0.54, 0.65, 0.74), vec3(0.82, 0.88, 0.94), uIsSnow * 0.65 + (1.0 - distNorm) * 0.22);
                float iceGlint = pow(max(dot(normalize(vec3(nx * 0.28, 1.0, nz * 0.28)), H), 0.0), 44.0) * 0.22;
                col = mix(col, iceCol * mix(1.0, 0.26, uNightFactor) + uSunColor * iceGlint, iceMask);
              }
              gl_FragColor = vec4(col, 1.0);
            }
          `}
        />
      </mesh>

      {/* Shoreline Reeds & Stones */}
      <instancedMesh ref={reedRef} args={[geos.reedGeo, undefined, shoreline.reeds.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.90} />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[geos.rockGeo, undefined, shoreline.rocks.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.86} />
      </instancedMesh>

      {/* Distant West Decorative Suburban Neighborhood (excluded from campus energy, assets & AI) */}
      <instancedMesh ref={wallRef} args={[geos.box, undefined, houses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={garageRef} args={[geos.box, undefined, garageHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={garageRoofRef} args={[geos.gableRoof, undefined, garageHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={wingRef} args={[geos.box, undefined, wingHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={wingRoofRef} args={[geos.gableRoof, undefined, wingHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={porchRef} args={[geos.box, undefined, porchHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={chimneyRef} args={[geos.box, undefined, chimneyHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={gableRef} args={[geos.gableRoof, undefined, gableHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={hipRef} args={[geos.hipRoof, undefined, hipHouses.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={winRef} args={[geos.box, undefined, houses.length * 4]}>
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>

      {/* Distant Woodland Buffers & Scenic Clustered Groves */}
      <instancedMesh ref={distTrunkRef} args={[geos.trunkGeo, undefined, distantTrees.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={distBroadRef} args={[geos.broadleafCrown, undefined, broadTrees.length]} visible={Boolean(foliage.broadleaf)}>
        <meshStandardMaterial
          key={foliage.broadleaf ? 'dist-broad-atlas' : 'dist-broad-empty'}
          color="#ffffff"
          map={foliage.broadleaf?.map ?? null}
          normalMap={foliage.broadleaf?.normalMap ?? null}
          alphaTest={0.38}
          side={THREE.DoubleSide}
          roughness={0.88}
        />
      </instancedMesh>
      <instancedMesh ref={distConifRef} args={[geos.coniferCrown, undefined, conifTrees.length]} visible={Boolean(foliage.conifer)}>
        <meshStandardMaterial
          key={foliage.conifer ? 'dist-conif-atlas' : 'dist-conif-empty'}
          color="#ffffff"
          map={foliage.conifer?.map ?? null}
          normalMap={foliage.conifer?.normalMap ?? null}
          alphaTest={0.34}
          side={THREE.DoubleSide}
          roughness={0.88}
        />
      </instancedMesh>
    </group>
  );
}
