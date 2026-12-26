import * as THREE from 'three';
import { SpoilerStyle, VehicleId } from './types';

export interface CombatCarRig {
  root: THREE.Group;
  chassis: THREE.Group;
  turret: THREE.Group;
  barrelCluster: THREE.Group;
  muzzlePoint: THREE.Object3D;
  wheelsFront: THREE.Group[];
  wheelsSpin: THREE.Mesh[];
  wheelPivots: THREE.Group[];
  wheelBaseY: number;
  nitroFlames: THREE.Mesh[];
  brakeLights: THREE.Mesh[];
  headlightBeams: THREE.Mesh[];
  underglowMesh: THREE.Mesh;
  shieldDome: THREE.Mesh;
  spoilerGroup: THREE.Group | null;
  bodyMaterials: THREE.MeshPhysicalMaterial[];
  baseColors: number[];
  shadowMesh: THREE.Mesh;
  dispose: () => void;
}

export interface CarLivery {
  primary: number;
  accent: number;
  trim: number;
  flame: number;
}

export interface CarDetailTextures {
  carbonAlbedo: THREE.Texture;
  carbonNormal: THREE.Texture;
  tireTreadNormal: THREE.Texture;
}

interface LoftStation {
  z: number;
  halfW: number;       // lower skirt/rocker width
  shoulderW: number;   // widest fender/beltline width
  deckW: number;       // top hood/roof/deck width (tumblehome)
  yBottom: number;     // ground clearance at center
  yBelt: number;       // beltline/fender shoulder height
  yTop: number;        // center crest height
  bulge?: number;      // outward side curvature
}

/**
 * Generates a smooth, watertight, wind-tunnel-sculpted car shell from cross-section stations.
 * Gives genuine tumblehome, flared haunches, coke-bottle waist, rounded nose, and continuous normals.
 */
function buildLoftedHull(stations: LoftStation[], ringVerts = 28): THREE.BufferGeometry {
  const nS = stations.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[nS - 1].z;
  const spanZ = Math.max(0.01, maxZ - minZ);

  // Build ring points clockwise starting at top center (angle 0), right side, bottom center, left side
  for (let s = 0; s < nS; s++) {
    const st = stations[s];
    const v = (st.z - minZ) / spanZ;
    const bulge = st.bulge ?? 0.08;

    for (let j = 0; j < ringVerts; j++) {
      const t = j / ringVerts; // 0..1 around perimeter
      const ang = t * Math.PI * 2;
      const sx = Math.sin(ang); // +1 right, -1 left
      const cy = Math.cos(ang); // +1 top, -1 bottom
      const absX = Math.abs(sx);
      const signX = sx < 0 ? -1 : 1;

      let x = 0;
      let y = 0;

      if (cy >= 0) {
        // Upper half: smoothly interpolate from top center (deck) down to beltline shoulder
        const u = Math.pow(absX, 0.85);
        const roofCurve = Math.pow(cy, 0.65);
        const w = THREE.MathUtils.lerp(st.shoulderW, st.deckW, Math.pow(cy, 1.35)) + bulge * Math.sin(cy * Math.PI);
        x = signX * Math.max(0, w) * Math.pow(absX, 0.72);
        y = THREE.MathUtils.lerp(st.yBelt, st.yTop, roofCurve) - u * 0.025 * (st.yTop - st.yBelt);
      } else {
        // Lower half: smoothly tuck from beltline shoulder down to curved rocker & flat undertray
        const down = -cy; // 0 at beltline, 1 at bottom center
        const w = THREE.MathUtils.lerp(st.shoulderW, st.halfW, Math.pow(down, 0.7)) + bulge * 0.45 * (1 - down);
        x = signX * Math.max(0, w) * Math.pow(absX, 0.62);
        y = THREE.MathUtils.lerp(st.yBelt, st.yBottom, Math.pow(down, 0.78));
      }

      positions.push(x, y, st.z);
      uvs.push(t * 2, v * 2);
    }
  }

  // Side quads
  for (let s = 0; s < nS - 1; s++) {
    const rowA = s * ringVerts;
    const rowB = (s + 1) * ringVerts;
    for (let j = 0; j < ringVerts; j++) {
      const jn = (j + 1) % ringVerts;
      const a = rowA + j;
      const b = rowA + jn;
      const c = rowB + j;
      const d = rowB + jn;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Front cap (fan to center)
  const frontCenterIdx = positions.length / 3;
  const stF = stations[0];
  positions.push(0, (stF.yBottom + stF.yTop) * 0.48, stF.z - 0.08);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringVerts; j++) {
    const jn = (j + 1) % ringVerts;
    indices.push(frontCenterIdx, j, jn);
  }

  // Rear cap (fan to center)
  const rearCenterIdx = positions.length / 3;
  const stR = stations[nS - 1];
  const lastRow = (nS - 1) * ringVerts;
  positions.push(0, (stR.yBottom + stR.yTop) * 0.5, stR.z + 0.04);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringVerts; j++) {
    const jn = (j + 1) % ringVerts;
    indices.push(rearCenterIdx, lastRow + jn, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a curved, rounded-shoulder performance tire using LatheGeometry (zero sharp cylinder edge). */
function buildRoundedTireGeometry(outerR: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const innerR = outerR * 0.64;
  const sh = outerR * 0.96;
  const pts = [
    new THREE.Vector2(innerR, -hw * 0.86),
    new THREE.Vector2(innerR * 1.18, -hw * 0.98),
    new THREE.Vector2(outerR * 0.84, -hw * 1.03), // subtle sidewall bulge
    new THREE.Vector2(sh, -hw * 0.9),
    new THREE.Vector2(outerR, -hw * 0.62),
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR, hw * 0.62),
    new THREE.Vector2(sh, hw * 0.9),
    new THREE.Vector2(outerR * 0.84, hw * 1.03),
    new THREE.Vector2(innerR * 1.18, hw * 0.98),
    new THREE.Vector2(innerR, hw * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2); // Align axle along X axis
  geo.computeVertexNormals();
  return geo;
}

/** Creates a curved swept airfoil rear wing blade. */
function buildAirfoilWingGeo(span: number, chord: number, thickness: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-chord * 0.5, 0);
  s.quadraticCurveTo(-chord * 0.15, thickness * 1.1, chord * 0.5, thickness * 0.45);
  s.lineTo(chord * 0.5, -thickness * 0.08);
  s.quadraticCurveTo(0, -thickness * 0.35, -chord * 0.5, -thickness * 0.25);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: span,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-span * 0.5, 0, 0);
  return geo;
}

/** Builds a smooth sculpted front splitter following the curved nose planform. */
function buildCurvedSplitterGeo(halfW: number, depth: number, thickness: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-halfW, 0);
  s.quadraticCurveTo(-halfW * 0.85, depth * 0.85, 0, depth);
  s.quadraticCurveTo(halfW * 0.85, depth * 0.85, halfW, 0);
  s.lineTo(halfW * 0.92, -0.18);
  s.lineTo(-halfW * 0.92, -0.18);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export interface CarCustomOptions {
  spoiler?: SpoilerStyle;
  neonColor?: number | null;
  weapon?: string;
}

export function buildCombatCar(
  livery: CarLivery,
  contactShadowTex: THREE.CanvasTexture,
  headlightBeamTex: THREE.CanvasTexture,
  vehicleId: VehicleId | 'convoy' = 'muscle',
  detailTex?: CarDetailTextures,
  custom?: CarCustomOptions,
): CombatCarRig {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);
  const disposables: Array<{ dispose: () => void }> = [];

  const isLight = vehicleId === 'interceptor';
  const isHyper = vehicleId === 'hypercar';
  const isBuggy = vehicleId === 'buggy';
  const isHeavy = vehicleId === 'juggernaut';
  const isConvoy = vehicleId === 'convoy';
  const spoilerStyle: SpoilerStyle = custom?.spoiler ?? 'gt';
  const neonHex = custom?.neonColor === undefined ? null : custom.neonColor;
  let spoilerGroup: THREE.Group | null = null;

  // High-gloss metallic clearcoat automotive paint
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: livery.primary,
    roughness: isConvoy ? 0.36 : 0.16,
    metalness: isConvoy ? 0.62 : 0.6,
    clearcoat: isConvoy ? 0.58 : 1.0,
    clearcoatRoughness: isConvoy ? 0.18 : 0.05,
    envMapIntensity: 1.65,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: livery.accent,
    roughness: 0.2,
    metalness: 0.62,
    clearcoat: 0.92,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.5,
  });
  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: detailTex ? 0xffffff : 0x16181e,
    map: detailTex?.carbonAlbedo ?? null,
    normalMap: detailTex?.carbonNormal ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.32,
    metalness: 0.4,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.4,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    roughness: 0.3,
    metalness: 0.88,
    envMapIntensity: 1.35,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x15161a,
    normalMap: detailTex?.tireTreadNormal ?? null,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.86,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: livery.trim,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.5,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xd92d20,
    roughness: 0.28,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x07101c,
    roughness: 0.03,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.75,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe4a8,
    emissiveIntensity: 3.1,
    toneMapped: false,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xe11d2e,
    emissiveIntensity: 1.65,
    toneMapped: false,
  });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xfff7d6,
    emissive: livery.flame,
    emissiveIntensity: 3.4,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    map: headlightBeamTex,
    color: 0xffeac0,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
  });
  const boreMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x8d95a3,
    roughness: 0.26,
    metalness: 0.92,
  });

  disposables.push(
    paintMat,
    accentMat,
    carbonMat,
    gunmetalMat,
    rubberMat,
    rimMat,
    caliperMat,
    glassMat,
    headlightMat,
    brakeMat,
    flameMat,
    beamMat,
    shieldMat,
    shadowMat,
    boreMat,
    discMat,
  );

  const width = isConvoy ? 3.5 : isHeavy ? 2.58 : isHyper ? 2.24 : isBuggy ? 2.1 : isLight ? 2.08 : 2.18;
  const length = isConvoy ? 9.9 : isHeavy ? 5.65 : isHyper ? 5.02 : isBuggy ? 4.38 : isLight ? 4.76 : 4.88;
  const hl = length * 0.5;

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(width * 1.88, length * 1.38);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.055;
  root.add(shadowMesh);

  // Colored Neon Underglow plane matching custom selection or livery flame
  const resolvedNeon = neonHex === null ? livery.flame : neonHex;
  const underglowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    color: resolvedNeon,
    transparent: true,
    opacity: resolvedNeon === 0x000000 ? 0 : isConvoy ? 0.42 : 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowGeo = new THREE.PlaneGeometry(width * 1.52, length * 1.15);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglowMesh = new THREE.Mesh(underglowGeo, underglowMat);
  underglowMesh.position.y = 0.07;
  root.add(underglowMesh);
  disposables.push(shadowGeo, underglowGeo, underglowMat);

  if (isConvoy) {
    // Sculpted aerodynamic war-rig armored chassis + rounded domed tanker
    const baseHullGeo = buildLoftedHull([
      { z: -4.95, halfW: 1.42, shoulderW: 1.56, deckW: 1.2, yBottom: 0.72, yBelt: 1.35, yTop: 1.65, bulge: 0.14 },
      { z: -4.2, halfW: 1.68, shoulderW: 1.82, deckW: 1.52, yBottom: 0.65, yBelt: 1.52, yTop: 1.85, bulge: 0.16 },
      { z: -1.8, halfW: 1.65, shoulderW: 1.78, deckW: 1.5, yBottom: 0.65, yBelt: 1.55, yTop: 1.82, bulge: 0.12 },
      { z: 4.5, halfW: 1.68, shoulderW: 1.8, deckW: 1.52, yBottom: 0.65, yBelt: 1.55, yTop: 1.76, bulge: 0.12 },
      { z: 4.95, halfW: 1.5, shoulderW: 1.62, deckW: 1.3, yBottom: 0.75, yBelt: 1.42, yTop: 1.62, bulge: 0.08 },
    ], 24);
    const hull = new THREE.Mesh(baseHullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    chassis.add(hull);

    // Curved armored cab
    const cabGeo = buildLoftedHull([
      { z: -4.55, halfW: 1.48, shoulderW: 1.56, deckW: 1.3, yBottom: 1.65, yBelt: 2.38, yTop: 3.15, bulge: 0.1 },
      { z: -3.5, halfW: 1.62, shoulderW: 1.68, deckW: 1.42, yBottom: 1.62, yBelt: 2.65, yTop: 3.68, bulge: 0.12 },
      { z: -1.6, halfW: 1.62, shoulderW: 1.68, deckW: 1.44, yBottom: 1.62, yBelt: 2.68, yTop: 3.65, bulge: 0.1 },
    ], 22);
    const cab = new THREE.Mesh(cabGeo, gunmetalMat);
    cab.castShadow = true;
    chassis.add(cab);

    const visorGeo = buildLoftedHull([
      { z: -4.52, halfW: 1.24, shoulderW: 1.36, deckW: 1.12, yBottom: 2.48, yBelt: 2.86, yTop: 3.12, bulge: 0.06 },
      { z: -3.72, halfW: 1.35, shoulderW: 1.42, deckW: 1.22, yBottom: 2.46, yBelt: 2.94, yTop: 3.22, bulge: 0.06 },
    ], 20);
    chassis.add(new THREE.Mesh(visorGeo, glassMat));

    // Rounded Capsule Tanker with hemisphere end-caps
    const tankGeo = new THREE.CapsuleGeometry(1.42, 3.6, 12, 28);
    tankGeo.rotateX(Math.PI / 2);
    const tank = new THREE.Mesh(tankGeo, accentMat);
    tank.position.set(0, 2.58, 1.85);
    tank.castShadow = true;
    chassis.add(tank);

    const ribGeo = new THREE.TorusGeometry(1.46, 0.095, 10, 30);
    [-0.2, 0.9, 1.85, 2.8, 3.9].forEach((tz, idx) => {
      const ring = new THREE.Mesh(ribGeo, idx % 2 === 0 ? gunmetalMat : brakeMat);
      ring.position.set(0, 2.58, tz);
      chassis.add(ring);
    });

    const stackGeo = new THREE.CylinderGeometry(0.18, 0.22, 3.0, 12);
    [-1.48, 1.48].forEach((sx) => {
      const st = new THREE.Mesh(stackGeo, rimMat);
      st.position.set(sx, 3.18, -1.22);
      st.castShadow = true;
      chassis.add(st);
    });
    disposables.push(baseHullGeo, cabGeo, visorGeo, tankGeo, ribGeo, stackGeo);
  } else if (isHeavy) {
    // Sculpted Armored Baja / Trophy SUV (sloped hood, flared curves, swept cabin!)
    const hullGeo = buildLoftedHull([
      { z: -2.85, halfW: 0.88, shoulderW: 1.06, deckW: 0.78, yBottom: 0.62, yBelt: 0.96, yTop: 1.18, bulge: 0.14 },
      { z: -2.35, halfW: 1.16, shoulderW: 1.32, deckW: 1.02, yBottom: 0.54, yBelt: 1.16, yTop: 1.38, bulge: 0.16 },
      { z: -1.7, halfW: 1.24, shoulderW: 1.42, deckW: 1.12, yBottom: 0.5, yBelt: 1.28, yTop: 1.5, bulge: 0.14 }, // front arch flare
      { z: -0.65, halfW: 1.16, shoulderW: 1.26, deckW: 1.06, yBottom: 0.48, yBelt: 1.26, yTop: 1.44, bulge: 0.12 },
      { z: 0.85, halfW: 1.22, shoulderW: 1.34, deckW: 1.1, yBottom: 0.48, yBelt: 1.32, yTop: 1.48, bulge: 0.14 },
      { z: 1.95, halfW: 1.28, shoulderW: 1.44, deckW: 1.14, yBottom: 0.52, yBelt: 1.36, yTop: 1.54, bulge: 0.15 }, // rear haunch flare
      { z: 2.65, halfW: 1.16, shoulderW: 1.28, deckW: 1.0, yBottom: 0.62, yBelt: 1.28, yTop: 1.44, bulge: 0.1 },
      { z: 2.86, halfW: 0.95, shoulderW: 1.06, deckW: 0.82, yBottom: 0.72, yBelt: 1.18, yTop: 1.34, bulge: 0.06 },
    ], 28);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    chassis.add(hull);

    // Swept rounded SUV greenhouse glass + armored roof halo
    const canopyGeo = buildLoftedHull([
      { z: -1.85, halfW: 0.92, shoulderW: 1.0, deckW: 0.82, yBottom: 1.42, yBelt: 1.48, yTop: 1.52, bulge: 0.06 },
      { z: -1.12, halfW: 1.02, shoulderW: 1.08, deckW: 0.86, yBottom: 1.38, yBelt: 1.84, yTop: 2.16, bulge: 0.09 },
      { z: 0.35, halfW: 1.02, shoulderW: 1.08, deckW: 0.86, yBottom: 1.38, yBelt: 1.88, yTop: 2.2, bulge: 0.09 },
      { z: 1.55, halfW: 0.96, shoulderW: 1.02, deckW: 0.78, yBottom: 1.42, yBelt: 1.72, yTop: 1.98, bulge: 0.07 },
      { z: 2.12, halfW: 0.84, shoulderW: 0.88, deckW: 0.66, yBottom: 1.44, yBelt: 1.52, yTop: 1.56, bulge: 0.04 },
    ], 24);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.castShadow = true;
    chassis.add(canopy);

    const roofCapGeo = buildLoftedHull([
      { z: -1.05, halfW: 0.88, shoulderW: 0.92, deckW: 0.72, yBottom: 2.02, yBelt: 2.18, yTop: 2.26, bulge: 0.04 },
      { z: 0.45, halfW: 0.88, shoulderW: 0.92, deckW: 0.74, yBottom: 2.04, yBelt: 2.2, yTop: 2.28, bulge: 0.04 },
      { z: 1.45, halfW: 0.8, shoulderW: 0.84, deckW: 0.66, yBottom: 1.88, yBelt: 2.02, yTop: 2.08, bulge: 0.04 },
    ], 20);
    chassis.add(new THREE.Mesh(roofCapGeo, carbonMat));

    const roofBarGeo = new THREE.CapsuleGeometry(0.06, 1.4, 6, 10);
    roofBarGeo.rotateZ(Math.PI / 2);
    const roofBar = new THREE.Mesh(roofBarGeo, headlightMat);
    roofBar.position.set(0, 2.26, -1.25);
    chassis.add(roofBar);

    disposables.push(hullGeo, canopyGeo, roofCapGeo, roofBarGeo);
  } else if (isBuggy) {
    // Open-frame Desert Assault Buggy with exposed tubular roll cage!
    const hullGeo = buildLoftedHull([
      { z: -2.18, halfW: 0.56, shoulderW: 0.68, deckW: 0.44, yBottom: 0.62, yBelt: 0.88, yTop: 1.0, bulge: 0.08 },
      { z: -1.52, halfW: 0.84, shoulderW: 0.96, deckW: 0.7, yBottom: 0.54, yBelt: 1.02, yTop: 1.14, bulge: 0.1 },
      { z: -0.4, halfW: 0.88, shoulderW: 0.98, deckW: 0.74, yBottom: 0.52, yBelt: 1.02, yTop: 1.1, bulge: 0.08 },
      { z: 0.95, halfW: 0.92, shoulderW: 1.04, deckW: 0.78, yBottom: 0.52, yBelt: 1.06, yTop: 1.16, bulge: 0.12 },
      { z: 1.98, halfW: 0.78, shoulderW: 0.88, deckW: 0.64, yBottom: 0.62, yBelt: 1.12, yTop: 1.24, bulge: 0.08 },
    ], 24);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    chassis.add(hull);

    // Exposed tubular roll cage bars
    const tubeGeo = new THREE.CapsuleGeometry(0.055, 1.85, 6, 10);
    [-0.68, 0.68].forEach((rx) => {
      const topRail = new THREE.Mesh(tubeGeo, accentMat);
      topRail.position.set(rx, 1.72, 0.08);
      topRail.rotation.x = Math.PI / 2;
      chassis.add(topRail);

      const frontStrut = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.95, 5, 8), gunmetalMat);
      frontStrut.position.set(rx, 1.38, -0.92);
      frontStrut.rotation.x = 0.58;
      chassis.add(frontStrut);

      const rearStrut = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 1.22, 5, 8), gunmetalMat);
      rearStrut.position.set(rx, 1.38, 1.2);
      rearStrut.rotation.x = -0.68;
      chassis.add(rearStrut);
    });
    const visorGeo = buildLoftedHull([
      { z: -0.96, halfW: 0.62, shoulderW: 0.66, deckW: 0.52, yBottom: 1.12, yBelt: 1.34, yTop: 1.48, bulge: 0.04 },
      { z: -0.45, halfW: 0.66, shoulderW: 0.7, deckW: 0.56, yBottom: 1.2, yBelt: 1.42, yTop: 1.56, bulge: 0.04 },
    ], 18);
    chassis.add(new THREE.Mesh(visorGeo, glassMat));

    const roofPlateGeo = new THREE.BoxGeometry(1.42, 0.08, 1.55);
    const roofPlate = new THREE.Mesh(roofPlateGeo, carbonMat);
    roofPlate.position.set(0, 1.74, 0.1);
    chassis.add(roofPlate);
    disposables.push(hullGeo, tubeGeo, visorGeo, roofPlateGeo);
  } else {
    // Wind-tunnel sculpted Interceptor, Hypercar (Valkiria GT), or Muscle (Fastback GT coupe)!
    const stations: LoftStation[] = isHyper
      ? [
          { z: -2.54, halfW: 0.62, shoulderW: 0.78, deckW: 0.4, yBottom: 0.36, yBelt: 0.5, yTop: 0.58, bulge: 0.1 },
          { z: -2.14, halfW: 0.94, shoulderW: 1.12, deckW: 0.74, yBottom: 0.32, yBelt: 0.7, yTop: 0.8, bulge: 0.15 },
          { z: -1.48, halfW: 1.04, shoulderW: 1.22, deckW: 0.84, yBottom: 0.3, yBelt: 0.82, yTop: 0.9, bulge: 0.16 },
          { z: -0.7, halfW: 0.92, shoulderW: 1.06, deckW: 0.8, yBottom: 0.3, yBelt: 0.76, yTop: 0.88, bulge: 0.1 },
          { z: 0.12, halfW: 0.84, shoulderW: 0.96, deckW: 0.74, yBottom: 0.3, yBelt: 0.74, yTop: 0.86, bulge: 0.08 }, // extreme coke-bottle pinch
          { z: 1.0, halfW: 1.06, shoulderW: 1.26, deckW: 0.86, yBottom: 0.3, yBelt: 0.9, yTop: 0.98, bulge: 0.18 }, // huge wide rear haunch
          { z: 1.72, halfW: 1.1, shoulderW: 1.28, deckW: 0.88, yBottom: 0.32, yBelt: 0.94, yTop: 1.0, bulge: 0.16 },
          { z: 2.34, halfW: 0.94, shoulderW: 1.08, deckW: 0.76, yBottom: 0.4, yBelt: 0.86, yTop: 0.94, bulge: 0.08 },
          { z: 2.52, halfW: 0.76, shoulderW: 0.86, deckW: 0.56, yBottom: 0.46, yBelt: 0.78, yTop: 0.86, bulge: 0.04 },
        ]
      : isLight
      ? [
          { z: -2.42, halfW: 0.56, shoulderW: 0.68, deckW: 0.36, yBottom: 0.42, yBelt: 0.56, yTop: 0.66, bulge: 0.1 },
          { z: -2.08, halfW: 0.86, shoulderW: 1.0, deckW: 0.68, yBottom: 0.36, yBelt: 0.74, yTop: 0.86, bulge: 0.12 },
          { z: -1.48, halfW: 0.96, shoulderW: 1.12, deckW: 0.82, yBottom: 0.34, yBelt: 0.88, yTop: 0.96, bulge: 0.14 }, // sculpted front fender crest
          { z: -0.78, halfW: 0.9, shoulderW: 1.02, deckW: 0.8, yBottom: 0.33, yBelt: 0.84, yTop: 0.96, bulge: 0.1 },
          { z: 0.05, halfW: 0.84, shoulderW: 0.95, deckW: 0.76, yBottom: 0.33, yBelt: 0.82, yTop: 0.94, bulge: 0.08 }, // coke-bottle pinched waist
          { z: 0.92, halfW: 0.96, shoulderW: 1.14, deckW: 0.82, yBottom: 0.34, yBelt: 0.94, yTop: 1.04, bulge: 0.16 }, // sweeping wide rear haunch
          { z: 1.56, halfW: 1.02, shoulderW: 1.18, deckW: 0.84, yBottom: 0.36, yBelt: 0.98, yTop: 1.06, bulge: 0.14 },
          { z: 2.15, halfW: 0.92, shoulderW: 1.04, deckW: 0.76, yBottom: 0.44, yBelt: 0.92, yTop: 1.02, bulge: 0.08 },
          { z: 2.4, halfW: 0.72, shoulderW: 0.82, deckW: 0.56, yBottom: 0.52, yBelt: 0.84, yTop: 0.94, bulge: 0.04 },
        ]
      : [
          { z: -2.48, halfW: 0.68, shoulderW: 0.82, deckW: 0.52, yBottom: 0.46, yBelt: 0.7, yTop: 0.82, bulge: 0.12 },
          { z: -2.14, halfW: 0.96, shoulderW: 1.1, deckW: 0.82, yBottom: 0.39, yBelt: 0.9, yTop: 1.04, bulge: 0.14 },
          { z: -1.52, halfW: 1.02, shoulderW: 1.18, deckW: 0.9, yBottom: 0.36, yBelt: 1.02, yTop: 1.14, bulge: 0.15 }, // muscular front arch
          { z: -0.7, halfW: 0.96, shoulderW: 1.08, deckW: 0.88, yBottom: 0.35, yBelt: 0.99, yTop: 1.12, bulge: 0.11 },
          { z: 0.1, halfW: 0.92, shoulderW: 1.02, deckW: 0.84, yBottom: 0.35, yBelt: 0.98, yTop: 1.1, bulge: 0.09 }, // sculpted door waist
          { z: 0.98, halfW: 1.02, shoulderW: 1.2, deckW: 0.88, yBottom: 0.36, yBelt: 1.08, yTop: 1.16, bulge: 0.16 }, // wide aggressive rear haunch
          { z: 1.62, halfW: 1.06, shoulderW: 1.22, deckW: 0.9, yBottom: 0.38, yBelt: 1.1, yTop: 1.16, bulge: 0.14 },
          { z: 2.22, halfW: 0.96, shoulderW: 1.08, deckW: 0.8, yBottom: 0.46, yBelt: 1.02, yTop: 1.12, bulge: 0.09 },
          { z: 2.46, halfW: 0.78, shoulderW: 0.88, deckW: 0.62, yBottom: 0.56, yBelt: 0.94, yTop: 1.04, bulge: 0.05 },
        ];

    const hullGeo = buildLoftedHull(stations, 30);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    chassis.add(hull);

    // Sculpted teardrop wrap-around glass canopy (smooth curved windshield + fastback glass!)
    const canopyGeo = buildLoftedHull(
      isLight
        ? [
            { z: -1.18, halfW: 0.66, shoulderW: 0.74, deckW: 0.54, yBottom: 0.9, yBelt: 0.96, yTop: 1.0, bulge: 0.05 },
            { z: -0.58, halfW: 0.74, shoulderW: 0.82, deckW: 0.58, yBottom: 0.88, yBelt: 1.24, yTop: 1.44, bulge: 0.08 },
            { z: 0.18, halfW: 0.76, shoulderW: 0.82, deckW: 0.56, yBottom: 0.88, yBelt: 1.26, yTop: 1.46, bulge: 0.08 },
            { z: 1.02, halfW: 0.66, shoulderW: 0.72, deckW: 0.46, yBottom: 0.92, yBelt: 1.14, yTop: 1.32, bulge: 0.06 },
            { z: 1.72, halfW: 0.46, shoulderW: 0.5, deckW: 0.3, yBottom: 0.96, yBelt: 1.02, yTop: 1.06, bulge: 0.03 },
          ]
        : [
            { z: -1.02, halfW: 0.72, shoulderW: 0.8, deckW: 0.58, yBottom: 1.06, yBelt: 1.12, yTop: 1.16, bulge: 0.05 },
            { z: -0.42, halfW: 0.8, shoulderW: 0.88, deckW: 0.62, yBottom: 1.04, yBelt: 1.4, yTop: 1.6, bulge: 0.08 },
            { z: 0.42, halfW: 0.8, shoulderW: 0.88, deckW: 0.62, yBottom: 1.04, yBelt: 1.4, yTop: 1.6, bulge: 0.08 },
            { z: 1.32, halfW: 0.72, shoulderW: 0.78, deckW: 0.52, yBottom: 1.08, yBelt: 1.26, yTop: 1.4, bulge: 0.05 },
            { z: 1.98, halfW: 0.56, shoulderW: 0.6, deckW: 0.36, yBottom: 1.08, yBelt: 1.13, yTop: 1.16, bulge: 0.03 },
          ],
      26,
    );
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.castShadow = true;
    chassis.add(canopy);

    // Sculpted carbon-fiber floating roof cap blending smoothly over the canopy
    const roofCapGeo = buildLoftedHull(
      isLight
        ? [
            { z: -0.46, halfW: 0.58, shoulderW: 0.64, deckW: 0.48, yBottom: 1.32, yBelt: 1.44, yTop: 1.49, bulge: 0.03 },
            { z: 0.25, halfW: 0.58, shoulderW: 0.62, deckW: 0.46, yBottom: 1.34, yBelt: 1.45, yTop: 1.5, bulge: 0.03 },
            { z: 0.92, halfW: 0.46, shoulderW: 0.52, deckW: 0.36, yBottom: 1.22, yBelt: 1.33, yTop: 1.38, bulge: 0.02 },
          ]
        : [
            { z: -0.34, halfW: 0.62, shoulderW: 0.68, deckW: 0.5, yBottom: 1.48, yBelt: 1.58, yTop: 1.63, bulge: 0.03 },
            { z: 0.48, halfW: 0.62, shoulderW: 0.66, deckW: 0.48, yBottom: 1.48, yBelt: 1.58, yTop: 1.63, bulge: 0.03 },
            { z: 1.22, halfW: 0.52, shoulderW: 0.58, deckW: 0.4, yBottom: 1.32, yBelt: 1.42, yTop: 1.46, bulge: 0.02 },
          ],
      20,
    );
    chassis.add(new THREE.Mesh(roofCapGeo, carbonMat));

    // Curved racing stripe hugging the center hood crest
    const stripeGeo = buildLoftedHull([
      { z: -2.25, halfW: 0.22, shoulderW: 0.25, deckW: 0.2, yBottom: isLight ? 0.62 : 0.78, yBelt: isLight ? 0.72 : 0.92, yTop: isLight ? 0.78 : 0.98 },
      { z: -1.45, halfW: 0.26, shoulderW: 0.28, deckW: 0.22, yBottom: isLight ? 0.88 : 1.04, yBelt: isLight ? 0.96 : 1.14, yTop: isLight ? 0.99 : 1.17 },
      { z: -1.0, halfW: 0.26, shoulderW: 0.28, deckW: 0.22, yBottom: isLight ? 0.88 : 1.04, yBelt: isLight ? 0.95 : 1.12, yTop: isLight ? 0.98 : 1.15 },
    ], 16);
    chassis.add(new THREE.Mesh(stripeGeo, accentMat));

    // Curved carbon front splitter matching tapered nose contour
    const splitterGeo = buildCurvedSplitterGeo(width * 0.5, 0.72, 0.065);
    const splitter = new THREE.Mesh(splitterGeo, carbonMat);
    splitter.position.set(0, 0.36, -(hl - 0.14));
    splitter.rotation.y = Math.PI;
    chassis.add(splitter);

    // Sculpted curved rear diffuser with 4 vertical aero strakes
    const diffGeo = new THREE.BoxGeometry(width * 0.76, 0.2, 0.3);
    const diff = new THREE.Mesh(diffGeo, carbonMat);
    diff.position.set(0, 0.42, hl - 0.06);
    chassis.add(diff);

    const finGeo = new THREE.BoxGeometry(0.045, 0.22, 0.34);
    [-0.54, -0.2, 0.2, 0.54].forEach((fx) => {
      const fin = new THREE.Mesh(finGeo, carbonMat);
      fin.position.set(fx, 0.39, hl + 0.02);
      chassis.add(fin);
    });

    // Rounded aerodynamic wing mirrors (teardrop shells on angled stalks)
    const mirrorGeo = new THREE.SphereGeometry(0.11, 10, 8);
    mirrorGeo.scale(1.45, 0.65, 1.05);
    [-1, 1].forEach((side) => {
      const mr = new THREE.Mesh(mirrorGeo, paintMat);
      mr.position.set(side * (width * 0.46), isLight ? 1.06 : 1.2, -0.45);
      chassis.add(mr);
    });

    // Curved hood power-dome scoop on Muscle
    if (!isLight) {
      const scoopGeo = buildLoftedHull([
        { z: -2.02, halfW: 0.32, shoulderW: 0.36, deckW: 0.26, yBottom: 1.02, yBelt: 1.14, yTop: 1.22, bulge: 0.04 },
        { z: -1.45, halfW: 0.4, shoulderW: 0.44, deckW: 0.32, yBottom: 1.08, yBelt: 1.2, yTop: 1.28, bulge: 0.05 },
        { z: -0.92, halfW: 0.38, shoulderW: 0.42, deckW: 0.3, yBottom: 1.08, yBelt: 1.18, yTop: 1.24, bulge: 0.04 },
      ], 16);
      chassis.add(new THREE.Mesh(scoopGeo, gunmetalMat));
      disposables.push(scoopGeo);
    }

    // Selectable Rear Spoiler Group (GT Wing / Ducktail / None) — detachable on heavy damage!
    if (spoilerStyle !== 'none') {
      spoilerGroup = new THREE.Group();
      if (spoilerStyle === 'ducktail') {
        const dtGeo = buildAirfoilWingGeo(width * 0.96, 0.36, 0.18);
        const dt = new THREE.Mesh(dtGeo, paintMat);
        dt.position.set(0, isLight || isHyper ? 1.06 : 1.18, hl * 0.92);
        dt.rotation.x = 0.58;
        dt.castShadow = true;
        spoilerGroup.add(dt);
        disposables.push(dtGeo);
      } else {
        const wingGeo = buildAirfoilWingGeo(width + (isHyper ? 0.42 : 0.26), isHyper ? 0.54 : 0.48, 0.09);
        const wing = new THREE.Mesh(wingGeo, carbonMat);
        wing.position.set(0, isHyper ? 1.28 : isLight ? 1.32 : 1.48, hl * 0.88);
        wing.rotation.x = 0.14;
        wing.castShadow = true;
        spoilerGroup.add(wing);

        const endGeo = new THREE.BoxGeometry(0.045, 0.26, 0.56);
        [-1, 1].forEach((side) => {
          const ep = new THREE.Mesh(endGeo, accentMat);
          ep.position.set(side * (width * 0.5 + (isHyper ? 0.22 : 0.14)), isHyper ? 1.3 : isLight ? 1.34 : 1.5, hl * 0.88);
          spoilerGroup!.add(ep);
        });

        const strutGeo = new THREE.BoxGeometry(0.065, 0.44, 0.24);
        [-width * 0.32, width * 0.32].forEach((sx) => {
          const st = new THREE.Mesh(strutGeo, gunmetalMat);
          st.position.set(sx, isHyper ? 1.06 : isLight ? 1.1 : 1.24, hl * 0.86);
          st.rotation.x = -0.22;
          spoilerGroup!.add(st);
        });
        disposables.push(wingGeo, endGeo, strutGeo);
      }
      chassis.add(spoilerGroup);
    }

    disposables.push(
      hullGeo,
      canopyGeo,
      roofCapGeo,
      stripeGeo,
      splitterGeo,
      diffGeo,
      finGeo,
      mirrorGeo,
    );
  }

  // Sculpted curved widebody fender wheel-arch lips hugging every wheel top
  if (!isConvoy) {
    const archR = isHeavy ? 0.72 : 0.56;
    const archGeo = new THREE.TorusGeometry(archR, isHeavy ? 0.11 : 0.085, 10, 20, Math.PI * 1.05);
    archGeo.rotateY(Math.PI / 2);
    const zPos = isHeavy ? [-(length * 0.34), length * 0.06, length * 0.36] : [-(length * 0.32), length * 0.31];
    zPos.forEach((az) => {
      [-1, 1].forEach((side) => {
        const arch = new THREE.Mesh(archGeo, carbonMat);
        arch.position.set(side * (width * 0.5 + 0.06), isHeavy ? 0.66 : 0.5, az);
        arch.rotation.z = -0.04;
        chassis.add(arch);
      });
    });
    disposables.push(archGeo);
  }

  // Sleek tapered front armored ram / chin guard with spikes
  const ramGeo = isConvoy
    ? new THREE.CylinderGeometry(0.42, 0.46, width + 0.3, 12)
    : new THREE.CapsuleGeometry(isHeavy ? 0.24 : 0.13, width - 0.1, 8, 12);
  ramGeo.rotateZ(Math.PI / 2);
  const ram = new THREE.Mesh(ramGeo, gunmetalMat);
  ram.position.set(0, isConvoy ? 0.92 : 0.5, -(hl + (isConvoy ? 0.16 : 0.06)));
  ram.castShadow = true;
  chassis.add(ram);

  const spikeCount = isConvoy ? 7 : 5;
  const spikeGeo = new THREE.ConeGeometry(isConvoy ? 0.14 : 0.075, isConvoy ? 0.8 : 0.42, 6);
  spikeGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < spikeCount; i++) {
    const t = i / (spikeCount - 1) - 0.5;
    const sp = new THREE.Mesh(spikeGeo, rimMat);
    sp.position.set(t * (width * 0.88), ram.position.y, -(hl + (isConvoy ? 0.72 : 0.36)));
    chassis.add(sp);
  }
  disposables.push(ramGeo, spikeGeo);

  // Curved multi-element Projector Headlights + DRL Blade + Beams
  const hlLensGeo = new THREE.SphereGeometry(0.085, 10, 8);
  hlLensGeo.scale(1.2, 0.85, 0.65);
  const hlDrlGeo = new THREE.CapsuleGeometry(0.025, 0.42, 4, 8);
  hlDrlGeo.rotateZ(Math.PI / 2);
  const beamGeo = new THREE.PlaneGeometry(3.8, 13.5);
  beamGeo.rotateX(-Math.PI / 2);
  const headlightBeams: THREE.Mesh[] = [];
  [-width * 0.31, width * 0.31].forEach((hx) => {
    const yaw = hx > 0 ? -0.32 : 0.32;
    [-0.12, 0.12].forEach((ox) => {
      const lens = new THREE.Mesh(hlLensGeo, headlightMat);
      lens.position.set(hx + ox, isConvoy ? 1.5 : 0.76, -(hl - 0.24));
      chassis.add(lens);
    });
    const drl = new THREE.Mesh(hlDrlGeo, headlightMat);
    drl.position.set(hx, isConvoy ? 1.4 : 0.68, -(hl - 0.2));
    drl.rotation.y = yaw;
    chassis.add(drl);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(hx * 1.1, 0.18, -(hl + 6.4));
    chassis.add(beam);
    headlightBeams.push(beam);
  });

  // Curved LED Strip Brake Lights wrapping rear haunches
  const tlGeo = new THREE.CapsuleGeometry(0.048, 0.56, 6, 10);
  tlGeo.rotateZ(Math.PI / 2);
  const tlL = new THREE.Mesh(tlGeo, brakeMat);
  tlL.position.set(-width * 0.29, isConvoy ? 1.48 : 0.84, hl - 0.08);
  tlL.rotation.y = 0.2;
  chassis.add(tlL);
  const tlR = tlL.clone();
  tlR.position.x = width * 0.29;
  tlR.rotation.y = -0.2;
  chassis.add(tlR);
  const tlCenterGeo = new THREE.CapsuleGeometry(0.024, width * 0.28, 4, 8);
  tlCenterGeo.rotateZ(Math.PI / 2);
  const tlCenter = new THREE.Mesh(tlCenterGeo, brakeMat);
  tlCenter.position.set(0, isConvoy ? 3.6 : isHeavy ? 2.2 : isLight ? 1.38 : 1.55, hl * 0.64);
  chassis.add(tlCenter);
  disposables.push(hlLensGeo, hlDrlGeo, beamGeo, tlGeo, tlCenterGeo);

  // Dual Rear Exhaust Pipes + Nitro Additive Flame Cones
  const pipeGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.54, 14);
  pipeGeo.rotateX(Math.PI / 2);
  const boreGeo = new THREE.CircleGeometry(0.11, 12);
  const flameGeo = new THREE.ConeGeometry(isConvoy ? 0.3 : 0.2, 1.65, 12);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.82);
  const nitroFlames: THREE.Mesh[] = [];
  [-width * 0.25, width * 0.25].forEach((ex) => {
    const pipe = new THREE.Mesh(pipeGeo, rimMat);
    pipe.position.set(ex, 0.46, hl + 0.02);
    chassis.add(pipe);
    const bore = new THREE.Mesh(boreGeo, boreMat);
    bore.position.set(ex, 0.46, hl + 0.3);
    chassis.add(bore);
    const fl = new THREE.Mesh(flameGeo, flameMat);
    fl.position.set(ex, 0.46, hl + 0.28);
    fl.scale.set(0.55, 0.55, 0.35);
    chassis.add(fl);
    nitroFlames.push(fl);
  });
  disposables.push(pipeGeo, boreGeo, flameGeo);

  // Sleek Roof-Mounted Turret (Rounded dome base + Twin Gatling + Rounded Missile Pods)
  const turret = new THREE.Group();
  turret.position.set(
    0,
    isConvoy ? 3.85 : isHeavy ? 2.22 : isBuggy ? 1.78 : isHyper ? 1.4 : isLight ? 1.46 : 1.6,
    isConvoy ? -2.75 : isHeavy ? -0.3 : 0.2,
  );
  chassis.add(turret);

  const tScale = isConvoy ? 1.5 : isHeavy ? 1.2 : 0.95;
  const tBaseGeo = new THREE.CylinderGeometry(0.36 * tScale, 0.46 * tScale, 0.18 * tScale, 16);
  turret.add(new THREE.Mesh(tBaseGeo, gunmetalMat));
  const tDomeGeo = new THREE.SphereGeometry(0.36 * tScale, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  tDomeGeo.scale(1.05, 0.72, 1.25);
  const tDome = new THREE.Mesh(tDomeGeo, accentMat);
  tDome.position.y = 0.08 * tScale;
  turret.add(tDome);

  const barrelCluster = new THREE.Group();
  barrelCluster.position.set(0, 0.2 * tScale, -0.42 * tScale);
  turret.add(barrelCluster);

  const weapon = custom?.weapon ?? 'minigun';
  const tube = (mat: THREE.Material, radius: number, len: number, x: number, y: number, z: number) => {
    const geo = new THREE.CylinderGeometry(radius * tScale, radius * tScale, len * tScale, 12);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x * tScale, y * tScale, z * tScale);
    barrelCluster.add(mesh);
    disposables.push(geo);
  };
  if (weapon === 'shotgun') {
    // Tres bocas gruesas y cortas
    [-0.22, 0, 0.22].forEach((x) => tube(gunmetalMat, 0.11, 0.75, x, 0, -0.3));
    [-0.22, 0, 0.22].forEach((x) => tube(accentMat, 0.13, 0.12, x, 0, -0.68));
  } else if (weapon === 'laser') {
    // Cañón largo con anillos luminosos
    const glow = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
    disposables.push(glow);
    tube(gunmetalMat, 0.09, 1.5, 0, 0, -0.65);
    [-0.35, -0.65, -0.95].forEach((z) => tube(glow, 0.16, 0.08, 0, 0, z));
    tube(glow, 0.06, 0.12, 0, 0, -1.45);
  } else {
    // Ametralladora rotativa de seis cañones
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      tube(rimMat, 0.035, 1.25, Math.cos(a) * 0.12, Math.sin(a) * 0.12, -0.55);
    }
    tube(gunmetalMat, 0.18, 0.12, 0, 0, -0.2);
    tube(gunmetalMat, 0.18, 0.1, 0, 0, -1.05);
  }

  const podGeo = new THREE.CapsuleGeometry(0.12 * tScale, 0.42 * tScale, 6, 10);
  podGeo.rotateX(Math.PI / 2);
  [-0.44, 0.44].forEach((px) => {
    const pod = new THREE.Mesh(podGeo, gunmetalMat);
    pod.position.set(px * tScale, 0.18 * tScale, -0.05);
    turret.add(pod);
  });

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.2 * tScale, -1.62 * tScale);
  turret.add(muzzlePoint);
  disposables.push(tBaseGeo, tDomeGeo, podGeo);

  // Equipamiento estilo rally Dakar: carrocería elevada, rueda de auxilio, faros de techo y snorkel
  if (!isConvoy) {
    const raised = new THREE.Group();
    raised.position.y = 0.22;
    [...chassis.children].forEach((child) => raised.add(child));
    chassis.add(raised);
    const roofY = isHeavy ? 2.05 : isHyper ? 1.25 : 1.45;
    const rallyBox = new THREE.BoxGeometry(1, 1, 1);
    const spareGeo = new THREE.TorusGeometry(0.42, 0.18, 10, 20);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4 });
    disposables.push(rallyBox, spareGeo, lampMat);
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, w = 1, h = 1, d = 1) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.castShadow = true;
      raised.add(mesh);
      return mesh;
    };
    [-1, 1].forEach((side) => {
      part(rallyBox, gunmetalMat, side * width * 0.3, roofY, 0.45, 0.08, 0.08, 1.7);
      part(rallyBox, rubberMat, side * width * 0.46, 0.42, length * 0.45, 0.4, 0.5, 0.06);
    });
    [-0.45, -0.15, 0.15, 0.45].forEach((x) => part(rallyBox, lampMat, x, roofY + 0.14, -0.38, 0.2, 0.13, 0.08));
    part(rallyBox, gunmetalMat, width * 0.46, roofY - 0.3, -0.55, 0.14, 0.75, 0.14);
    part(spareGeo, rubberMat, 0, roofY - 0.25, length * 0.33).rotation.x = -1.1;
  }

  // Energy Shield Dome
  const shieldGeo = new THREE.IcosahedronGeometry(Math.max(width, length * 0.56) * 0.94, 2);
  shieldGeo.scale(0.84, 0.64, 1.16);
  const shieldDome = new THREE.Mesh(shieldGeo, shieldMat);
  shieldDome.position.y = 1.02;
  shieldDome.visible = false;
  chassis.add(shieldDome);
  disposables.push(shieldGeo);

  // Rounded-shoulder LatheGeometry Tires + Slotted Brake Discs + 10-Spoke Forged Rims + Brembo Calipers
  const wheelR = isConvoy ? 0.86 : isHeavy ? 0.74 : isBuggy ? 0.68 : 0.62;
  const wheelW = isConvoy ? 0.56 : isBuggy ? 0.48 : 0.44;
  const tireGeo = buildRoundedTireGeometry(wheelR, wheelW);
  const rimBarrelGeo = new THREE.CylinderGeometry(wheelR * 0.66, wheelR * 0.66, wheelW * 0.88, 22);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, wheelW * 0.54, 18);
  discGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelW * 0.96, wheelR * 1.24, wheelR * 0.1);
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.18, wheelR * 0.18, wheelW * 1.02, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(wheelW * 0.72, wheelR * 0.36, wheelR * 0.32);
  disposables.push(tireGeo, rimBarrelGeo, discGeo, spokeGeo, hubGeo, caliperGeo);

  const zRows = isConvoy || isHeavy
    ? [
        { z: -(length * 0.34), front: true },
        { z: length * 0.06, front: false },
        { z: length * 0.36, front: false },
      ]
    : [
        { z: -(length * 0.32), front: true },
        { z: length * 0.31, front: false },
      ];

  const wheelsFront: THREE.Group[] = [];
  const wheelsSpin: THREE.Mesh[] = [];
  const wheelPivots: THREE.Group[] = [];
  zRows.forEach((row) => {
    [-1, 1].forEach((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (width * 0.5 + 0.18), wheelR, row.z);

      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.castShadow = true;
      tire.add(new THREE.Mesh(rimBarrelGeo, gunmetalMat));
      tire.add(new THREE.Mesh(discGeo, discMat));
      for (let sp = 0; sp < 5; sp++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = (sp * Math.PI) / 5;
        tire.add(spoke);
      }
      tire.add(new THREE.Mesh(hubGeo, rimMat));
      pivot.add(tire);

      if (!isConvoy) {
        const cal = new THREE.Mesh(caliperGeo, caliperMat);
        cal.position.set(side * -0.04, 0, row.front ? wheelR * 0.36 : -wheelR * 0.36);
        pivot.add(cal);
      }

      root.add(pivot);
      if (row.front) wheelsFront.push(pivot);
      wheelsSpin.push(tire);
      wheelPivots.push(pivot);
    });
  });

  return {
    root,
    chassis,
    turret,
    barrelCluster,
    muzzlePoint,
    wheelsFront,
    wheelsSpin,
    wheelPivots,
    wheelBaseY: wheelR,
    nitroFlames,
    brakeLights: [tlL, tlR],
    headlightBeams,
    underglowMesh,
    shieldDome,
    spoilerGroup,
    bodyMaterials: [paintMat, accentMat],
    baseColors: [livery.primary, livery.accent],
    shadowMesh,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
