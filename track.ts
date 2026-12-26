import * as THREE from 'three';
import { createRampTexture, RacingTextures } from './textures';
import { MinimapPoint, TrackId, WeatherId } from './types';

export const ROAD_HALF_WIDTH = 11.5;
export const WALL_OFFSET = ROAD_HALF_WIDTH + 0.9;
export const OPEN_WORLD_RADIUS = 600;

export interface TrackSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  s: number;
}

export interface BoostPad {
  x: number;
  z: number;
  tx: number;
  tz: number;
  radius: number;
  mesh: THREE.Mesh;
}

export interface JumpRamp {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  power: number;
}

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface ExplosiveBarrel {
  id: number;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  alive: boolean;
  respawnTimer: number;
}

export interface TrackPickup {
  id: number;
  kind: 'rocket' | 'nitro' | 'repair';
  mesh: THREE.Group;
  x: number;
  z: number;
  alive: boolean;
  respawnTimer: number;
}

export interface SkyEnvColors {
  zenith: number;
  mid: number;
  horizon: number;
  sunColor: number;
  ground: number;
  isNight: boolean;
}

export interface RacingTrack {
  group: THREE.Group;
  isOpenWorld: boolean;
  samples: TrackSample[];
  totalLength: number;
  boostPads: BoostPad[];
  ramps: JumpRamp[];
  obstacles: WorldObstacle[];
  barrels: ExplosiveBarrel[];
  pickups: TrackPickup[];
  gantryLightMats: THREE.MeshStandardMaterial[];
  minimapOutline: MinimapPoint[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  sunDirection: THREE.Vector3;
  keyLightColor: number;
  keyLightIntensity: number;
  hemiSky: number;
  hemiGround: number;
  skyEnv: SkyEnvColors;
  update: (time: number) => void;
  findClosestSample: (
    x: number,
    z: number,
    hintIndex?: number,
  ) => { index: number; sample: TrackSample; lateral: number; distSq: number };
  getPointAtS: (s: number, lateralOffset?: number) => {
    x: number;
    z: number;
    tx: number;
    tz: number;
    yaw: number;
  };
  dispose: () => void;
}

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getTrackControlPoints(trackId: TrackId): THREE.Vector3[] {
  if (trackId === 'night') {
    return [
      new THREE.Vector3(0, 0, 180),
      new THREE.Vector3(0, 0, -140),
      new THREE.Vector3(95, 0, -295),
      new THREE.Vector3(280, 0, -320),
      new THREE.Vector3(445, 0, -225),
      new THREE.Vector3(465, 0, -60),
      new THREE.Vector3(310, 0, 15),
      new THREE.Vector3(245, 0, 95),
      new THREE.Vector3(375, 0, 210),
      new THREE.Vector3(335, 0, 365),
      new THREE.Vector3(165, 0, 395),
      new THREE.Vector3(32, 0, 325),
    ];
  }
  if (trackId === 'coast') {
    return [
      new THREE.Vector3(0, 0, 190),
      new THREE.Vector3(0, 0, -165),
      new THREE.Vector3(88, 0, -325),
      new THREE.Vector3(260, 0, -355),
      new THREE.Vector3(425, 0, -260),
      new THREE.Vector3(485, 0, -90),
      new THREE.Vector3(435, 0, 115),
      new THREE.Vector3(335, 0, 265),
      new THREE.Vector3(185, 0, 365),
      new THREE.Vector3(42, 0, 340),
    ];
  }
  return [
    new THREE.Vector3(0, 0, 165),
    new THREE.Vector3(0, 0, -120),
    new THREE.Vector3(55, 0, -285),
    new THREE.Vector3(215, 0, -355),
    new THREE.Vector3(395, 0, -270),
    new THREE.Vector3(440, 0, -95),
    new THREE.Vector3(315, 0, 5),
    new THREE.Vector3(220, 0, 65),
    new THREE.Vector3(265, 0, 205),
    new THREE.Vector3(385, 0, 315),
    new THREE.Vector3(255, 0, 425),
    new THREE.Vector3(75, 0, 395),
    new THREE.Vector3(15, 0, 285),
  ];
}

export type TimeOfDay = 'dawn' | 'day' | 'sunset' | 'night';
let timeOfDay: TimeOfDay = 'sunset';
export function setTimeOfDay(t: TimeOfDay) { timeOfDay = t; }

function getThemePalette(trackId: TrackId, weather: WeatherId) {
  const base = getBasePalette(trackId, weather);
  const t = {
    dawn: { bg: 0x2a2f55, fog: 0x5a5478, zenith: 0x1b2352, mid: 0x6a5a8c, horizon: 0xf0a3a0, sun: 0xffd9c9, key: 0xffc4b0, power: 1.9, y: 0.12 },
    day: { bg: 0x87b9e8, fog: 0xb7cfe4, zenith: 0x2f72c9, mid: 0x6fa8e0, horizon: 0xd5e6f2, sun: 0xfffbe8, key: 0xfff4e0, power: 2.1, y: 0.75 },
    sunset: { bg: 0x3a1c1c, fog: 0x7a3f2c, zenith: 0x24213f, mid: 0x7a3b3a, horizon: 0xe8864a, sun: 0xffe2a2, key: 0xffcc8c, power: 2.3, y: 0.17 },
    night: { bg: 0x090d1a, fog: 0x10182b, zenith: 0x040712, mid: 0x12203e, horizon: 0x2c2952, sun: 0x8ad8ff, key: 0xaad6ff, power: 1.7, y: 0.45 },
  }[timeOfDay];
  return {
    ...base,
    isNight: timeOfDay === 'night',
    bg: t.bg, fogColor: t.fog, zenith: t.zenith, mid: t.mid, horizon: t.horizon,
    sunColor: t.sun, keyColor: t.key, keyIntensity: t.power,
    sunDir: new THREE.Vector3(-0.68, t.y, -0.71).normalize(),
    fogDensity: weather === 'clear' ? 0.0013 : base.fogDensity,
  };
}

function getBasePalette(trackId: TrackId, weather: WeatherId) {
  if (trackId === 'night') {
    return {
      isNight: true,
      bg: 0x090d1a,
      fogColor: weather === 'rain' ? 0x0e182a : 0x10182b,
      fogDensity: weather === 'rain' ? 0.0028 : 0.002,
      zenith: 0x040712,
      mid: 0x12203e,
      horizon: 0x2c2952,
      sunColor: 0x8ad8ff,
      sunDir: new THREE.Vector3(0.45, 0.44, -0.77).normalize(),
      keyColor: 0xaad6ff,
      keyIntensity: 1.7,
      hemiSky: 0x5282c8,
      hemiGround: 0x1a1e30,
      groundColor: 0x191e28,
      rockColor: 0x202736,
      roadRoughness: weather === 'rain' ? 0.24 : 0.56,
      roadMetalness: weather === 'rain' ? 0.4 : 0.16,
      lampColor: 0x38bdf8,
    };
  }
  if (trackId === 'coast') {
    return {
      isNight: false,
      bg: 0x3884b5,
      fogColor: weather === 'sandstorm' ? 0xc09b72 : weather === 'rain' ? 0x58728a : 0x88c2de,
      fogDensity: weather === 'sandstorm' ? 0.0046 : weather === 'rain' ? 0.0024 : 0.0013,
      zenith: 0x16529c,
      mid: 0x4b99d1,
      horizon: 0xdcebf2,
      sunColor: 0xfff5d4,
      sunDir: new THREE.Vector3(-0.5, 0.45, -0.74).normalize(),
      keyColor: 0xfff1cc,
      keyIntensity: 2.95,
      hemiSky: 0x9fd4f5,
      hemiGround: 0x3c6969,
      groundColor: 0xc2ab82,
      rockColor: 0x8f7d68,
      roadRoughness: weather === 'rain' ? 0.28 : 0.78,
      roadMetalness: weather === 'rain' ? 0.32 : 0.08,
      lampColor: 0xfde047,
    };
  }
  return {
    isNight: false,
    bg: 0x261a21,
    fogColor: weather === 'sandstorm' ? 0xab6438 : weather === 'rain' ? 0x36394a : 0x824a36,
    fogDensity: weather === 'sandstorm' ? 0.0048 : weather === 'rain' ? 0.0025 : 0.0019,
    zenith: 0x14203d,
    mid: weather === 'sandstorm' ? 0x8c5132 : 0x6f383a,
    horizon: weather === 'sandstorm' ? 0xdd9252 : 0xe08246,
    sunColor: 0xffe2a2,
    sunDir: new THREE.Vector3(-0.68, 0.17, -0.71).normalize(),
    keyColor: 0xffcc8c,
    keyIntensity: weather === 'sandstorm' ? 2.15 : 2.9,
    hemiSky: 0xa4bde6,
    hemiGround: 0x6d3b22,
    groundColor: 0x8d4f32,
    rockColor: 0x8c442c,
    roadRoughness: weather === 'rain' ? 0.28 : 0.82,
    roadMetalness: weather === 'rain' ? 0.32 : 0.08,
    lampColor: 0xffb347,
  };
}

function addSkyDome(
  scene: THREE.Scene,
  palette: ReturnType<typeof getThemePalette>,
  weather: WeatherId,
  disposables: Array<{ dispose: () => void }>,
) {
  const skyGeo = new THREE.SphereGeometry(1100, 40, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: palette.sunDir },
      uZenith: { value: new THREE.Color(palette.zenith) },
      uMid: { value: new THREE.Color(palette.mid) },
      uHorizon: { value: new THREE.Color(palette.horizon) },
      uSunColor: { value: new THREE.Color(palette.sunColor) },
      uNight: { value: palette.isNight ? 1.0 : 0.0 },
      uCloudCover: { value: weather === 'rain' ? 0.72 : weather === 'sandstorm' ? 0.58 : 0.44 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform float uNight;
      uniform float uCloudCover;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
          mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, y));
        col = mix(col, uZenith, smoothstep(0.18, 0.72, y));

        // Layered drifting clouds
        if (d.y > 0.02) {
          vec2 cuv = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.009, uTime * 0.004);
          float cl = fbm(cuv);
          float mask = smoothstep(0.95 - uCloudCover, 0.98 - uCloudCover * 0.28, cl) * smoothstep(0.02, 0.24, d.y);
          float sunEdge = max(dot(d, uSunDir), 0.0);
          vec3 cloudLit = mix(uMid * 1.15, uSunColor * 1.25, pow(sunEdge, 3.0) * 0.75 + 0.2);
          col = mix(col, mix(uHorizon * 0.65, cloudLit, 0.65), mask * (uNight > 0.5 ? 0.35 : 0.72));
        }

        // Stars at night
        if (uNight > 0.5 && d.y > 0.06) {
          float st = hash(floor(d.xz / (d.y + 0.15) * 180.0));
          float starGlow = step(0.994, st) * smoothstep(0.06, 0.35, d.y);
          col += vec3(0.85, 0.92, 1.0) * starGlow * (0.65 + 0.35 * sin(uTime * 2.5 + st * 90.0));
        }

        // Atmospheric sun / moon glow & crisp disc
        float sunAmt = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 9.0) * 0.44;
        col += vec3(1.0, 0.95, 0.85) * pow(sunAmt, 280.0) * 1.6;
        col = mix(uHorizon * 0.48, col, smoothstep(-0.18, 0.01, d.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(mesh);
  disposables.push(skyGeo, skyMat);
  return { mesh, skyMat };
}

/** Deterministic 2D value noise + FBM for genuine terrain ridges and terraced cliffs. */
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm2(x: number, z: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, z * freq);
    freq *= 2.07;
    amp *= 0.48;
  }
  return v;
}

/** Smoothly terraces canyon elevations to resemble real sedimentary mesa rock strata. */
function terrace(h: number, step = 6.5): number {
  const k = Math.floor(h / step);
  const f = (h / step) - k;
  const s = f < 0.25 ? f * 0.4 : f > 0.75 ? 0.6 + (f - 0.75) * 1.6 : 0.1 + (f - 0.25) * 1.0;
  return (k + Math.min(1, s)) * step;
}

/** Builds a high-res sculpted terrain mesh with real terraced mesas, cliffs, and slope-based vertex colors. */
function buildSculptedGround(
  palette: ReturnType<typeof getThemePalette>,
  textures: RacingTextures,
  trackId: TrackId,
  openWorld: boolean,
  samples: TrackSample[],
  disposables: Array<{ dispose: () => void }>,
  segs = 168,
): THREE.Mesh {
  const size = 2000;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const baseCol = new THREE.Color(palette.groundColor);
  const floorCol = baseCol.clone().multiplyScalar(trackId === 'night' ? 0.66 : 0.68);
  const slopeCol = new THREE.Color(
    trackId === 'coast' ? 0x8b8170 : trackId === 'night' ? 0x2a3345 : 0x7a3421,
  );
  const peakCol = new THREE.Color(
    trackId === 'coast' ? 0x5c7641 : trackId === 'night' ? 0x3b4860 : 0xc67848,
  );
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let h = 0;

    if (openWorld) {
      const dist = Math.hypot(x, z);
      const outside = Math.max(0, dist - (OPEN_WORLD_RADIUS + 2));
      if (outside > 0) {
        const n = fbm2(x * 0.014, z * 0.014, 4);
        const ridge = Math.pow(n, 1.25) * 44;
        const rim = THREE.MathUtils.smoothstep(outside, 0, 52);
        const farPeak = Math.max(0, dist - (OPEN_WORLD_RADIUS + 95)) * 0.22;
        h = terrace(rim * (12 + ridge) + farPeak * n, 7.5);
      } else {
        // Subtle natural desert micro-undulation outside central plaza
        const micro = (fbm2(x * 0.04, z * 0.04, 2) - 0.5) * 0.35;
        h = dist > 48 ? micro * THREE.MathUtils.smoothstep(dist, 48, 90) : 0;
      }
    } else if (trackId === 'coast') {
      let minDSq = Infinity;
      for (let s = 0; s < samples.length; s += 5) {
        const dSq = (x - samples[s].x) ** 2 + (z - samples[s].z) ** 2;
        if (dSq < minDSq) minDSq = dSq;
      }
      const d = Math.sqrt(minDSq);
      const n = fbm2(x * 0.014 + 3.1, z * 0.014 - 1.4, 4);
      if (d < ROAD_HALF_WIDTH + 6.5) {
        h = -0.14;
      } else if (d < ROAD_HALF_WIDTH + 28) {
        const t = (d - (ROAD_HALF_WIDTH + 6.5)) / 21.5;
        // Dramatic craggy coastal drop into turquoise ocean + slight inland headland bump
        h = -0.14 - t * t * 4.4 + (n - 0.52) * 2.2 * t;
      } else {
        // Sea stacks & distant coastal cliffs rising off the headland
        const stack = n > 0.68 ? Math.pow((n - 0.68) / 0.32, 1.6) * 34 : 0;
        h = -4.2 + stack;
      }
    } else {
      let minDSq = Infinity;
      for (let s = 0; s < samples.length; s += 5) {
        const dSq = (x - samples[s].x) ** 2 + (z - samples[s].z) ** 2;
        if (dSq < minDSq) minDSq = dSq;
      }
      const d = Math.sqrt(minDSq);
      const factor = THREE.MathUtils.smoothstep(d, ROAD_HALF_WIDTH + 6, ROAD_HALF_WIDTH + 48);
      const n = fbm2(x * 0.0085 + 7.2, z * 0.0085 - 2.9, 4);
      const detail = (fbm2(x * 0.038, z * 0.038, 2) - 0.5) * 4.5;
      if (trackId === 'night') {
        // Urban raised highway embankments & outer city hills
        h = factor * (2.5 + n * 16 + detail * 0.35);
      } else {
        // Stepped red-rock mesas & eroded canyon spires
        const raw = factor * (6 + Math.pow(n, 1.15) * 46) + factor * detail;
        h = factor > 0.15 ? terrace(raw, 6.2) : raw;
      }
    }

    pos.setY(i, trackId === 'coast' && !openWorld ? h : h - 0.08);
  }

  geo.computeVertexNormals();
  const nAttr = geo.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i);
    const ny = Math.max(0, Math.min(1, nAttr.getY(i)));
    const cliffFactor = THREE.MathUtils.clamp((0.86 - ny) / 0.36, 0, 1);
    const elevT = THREE.MathUtils.clamp((h + 1.0) / 34, 0, 1);
    tmpCol.copy(floorCol).lerp(peakCol, elevT);
    tmpCol.lerp(slopeCol, cliffFactor * 0.85);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mapTex =
    trackId === 'coast' && !openWorld
      ? textures.coastAlbedo
      : trackId === 'night' && !openWorld
        ? textures.concreteAlbedo
        : textures.sandAlbedo;
  const normTex =
    trackId === 'coast' && !openWorld
      ? textures.coastNormal
      : trackId === 'night' && !openWorld
        ? textures.concreteNormal
        : textures.sandNormal;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: mapTex,
    normalMap: normTex,
    normalScale: new THREE.Vector2(trackId === 'night' ? 0.65 : 1.05, trackId === 'night' ? 0.65 : 1.05),
    roughness: trackId === 'night' ? 0.68 : 0.9,
    metalness: trackId === 'night' ? 0.14 : 0.03,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  disposables.push(geo, mat);
  return mesh;
}

/** Adds subtle drifting volumetric sun/moon light shafts in the sky. */
function addGodRays(
  group: THREE.Group,
  palette: ReturnType<typeof getThemePalette>,
  disposables: Array<{ dispose: () => void }>,
): (time: number) => void {
  const rayGroup = new THREE.Group();
  const rayGeo = new THREE.PlaneGeometry(44, 280);
  const rayMat = new THREE.MeshBasicMaterial({
    color: palette.isNight ? 0x5ca8ff : palette.sunColor,
    transparent: true,
    opacity: palette.isNight ? 0.045 : 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(rayGeo, rayMat);

  const rays: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(rayGeo, rayMat);
    const angle = (i / 6) * Math.PI * 2;
    const dist = 240 + (i % 2) * 90;
    r.position.set(
      palette.sunDir.x * 360 + Math.cos(angle) * dist * 0.45 + 160,
      105,
      palette.sunDir.z * 360 + Math.sin(angle) * dist * 0.45 + 40,
    );
    r.rotation.z = -0.34 + (i % 3) * 0.12;
    r.rotation.y = Math.atan2(palette.sunDir.x, palette.sunDir.z) + (i - 2.5) * 0.18;
    rayGroup.add(r);
    rays.push(r);
  }
  group.add(rayGroup);
  return (time: number) => {
    rays.forEach((r, idx) => {
      r.position.y = 105 + Math.sin(time * 0.28 + idx * 1.4) * 6.5;
    });
  };
}

/** Populates realistic biome flora, coastal palms, desert saguaro cacti, and rocky outcrops. */
function addBiomeProps(
  group: THREE.Group,
  textures: RacingTextures,
  trackId: TrackId,
  openWorld: boolean,
  samples: TrackSample[],
  rng: () => number,
  disposables: Array<{ dispose: () => void }>,
): (time: number) => void {
  const dummy = new THREE.Object3D();

  const tooCloseToRoad = (x: number, z: number, minDist: number) => {
    if (openWorld) {
      const dist = Math.hypot(x, z);
      return dist < 44 || Math.abs(x) < 16 || Math.abs(z) < 16 || dist > OPEN_WORLD_RADIUS - 6;
    }
    for (let i = 0; i < samples.length; i += 2) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
  };

  if (trackId === 'coast' && !openWorld) {
    // Realistic curved palm trees along coastal headlands + rotating lighthouse
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 8.2, 7);
    const frondGeo = new THREE.BoxGeometry(0.65, 0.08, 4.4);
    frondGeo.translate(0, 0, 2.0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.92 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x2e6f35, roughness: 0.72, side: THREE.DoubleSide });
    disposables.push(trunkGeo, frondGeo, trunkMat, frondMat);

    const palmCoords: Array<{ x: number; z: number; rot: number; scale: number }> = [];
    for (let i = 0; i < samples.length; i += 11) {
      const s = samples[i];
      const side = i % 22 === 0 ? 1 : -1;
      const px = s.x + s.rx * side * (ROAD_HALF_WIDTH + 5.8 + rng() * 4.5);
      const pz = s.z + s.rz * side * (ROAD_HALF_WIDTH + 5.8 + rng() * 4.5);
      if (!tooCloseToRoad(px, pz, ROAD_HALF_WIDTH + 4.2)) {
        palmCoords.push({ x: px, z: pz, rot: rng() * Math.PI * 2, scale: 0.9 + rng() * 0.55 });
      }
    }
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, palmCoords.length));
    const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, Math.max(1, palmCoords.length * 6));
    let fIdx = 0;
    palmCoords.forEach((p, i) => {
      dummy.position.set(p.x, 3.8 * p.scale, p.z);
      dummy.rotation.set(0.08 * Math.sin(p.rot), p.rot, 0.1 * Math.cos(p.rot));
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < 6; f++) {
        const fa = (f / 6) * Math.PI * 2 + p.rot;
        dummy.position.set(p.x, 7.6 * p.scale, p.z);
        dummy.rotation.set(0.32 + (f % 2) * 0.14, fa, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        frondInst.setMatrixAt(fIdx++, dummy.matrix);
      }
    });
    trunkInst.castShadow = true;
    frondInst.castShadow = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    frondInst.instanceMatrix.needsUpdate = true;
    group.add(trunkInst, frondInst);

    // Coastal Lighthouse Landmark with rotating light beam
    const lh = new THREE.Group();
    lh.position.set(225, -0.5, 45);
    lh.scale.setScalar(1.35);
    const baseGeo = new THREE.CylinderGeometry(3.2, 4.4, 24, 16);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: 0.72 });
    const redBandGeo = new THREE.CylinderGeometry(3.55, 3.85, 5.2, 16);
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc03227, roughness: 0.65 });
    const capGeo = new THREE.ConeGeometry(3.4, 4.2, 12);
    const lanternGeo = new THREE.CylinderGeometry(2.4, 2.4, 3.0, 12);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffd56a,
      emissiveIntensity: 3.2,
      toneMapped: false,
    });
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 25.5;
    const beamGeo = new THREE.ConeGeometry(10, 80, 16, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 40);
    const lhBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2b2,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    beamPivot.add(new THREE.Mesh(beamGeo, lhBeamMat));

    const tower = new THREE.Mesh(baseGeo, whiteMat);
    tower.position.y = 12;
    tower.castShadow = true;
    const band = new THREE.Mesh(redBandGeo, redMat);
    band.position.y = 11.5;
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.y = 25.5;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 29;
    lh.add(tower, band, lantern, cap, beamPivot);
    group.add(lh);
    disposables.push(baseGeo, whiteMat, redBandGeo, redMat, capGeo, lanternGeo, lanternMat, beamGeo, lhBeamMat);
    return (time: number) => {
      beamPivot.rotation.y = time * 0.68;
    };
  }

  if (trackId === 'canyon' && !openWorld) {
    // Saguaro cacti & clustered eroded red-rock boulders
    const cactusStemGeo = new THREE.CylinderGeometry(0.32, 0.36, 4.6, 8);
    const cactusArmGeo = new THREE.CylinderGeometry(0.22, 0.24, 1.8, 7);
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x436238, roughness: 0.88 });
    const boulderGeo = new THREE.DodecahedronGeometry(1.4, 1);
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0x8d452c,
      map: textures.rockAlbedo,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.92,
    });
    disposables.push(cactusStemGeo, cactusArmGeo, cactusMat, boulderGeo, boulderMat);

    const cacti: Array<{ x: number; z: number; s: number; rot: number }> = [];
    const rocks: Array<{ x: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
    for (let i = 0; i < 280; i++) {
      const a = rng() * Math.PI * 2;
      const r = 42 + rng() * (openWorld ? OPEN_WORLD_RADIUS - 48 : 480);
      const x = Math.cos(a) * r + (openWorld ? 0 : 215);
      const z = Math.sin(a) * r + (openWorld ? 0 : 40);
      if (tooCloseToRoad(x, z, ROAD_HALF_WIDTH + 7)) continue;
      if (i % 3 === 0) {
        cacti.push({ x, z, s: 0.78 + rng() * 0.7, rot: rng() * Math.PI * 2 });
      } else {
        const sc = 0.8 + rng() * 2.2;
        rocks.push({ x, z, sx: sc * (0.9 + rng() * 0.5), sy: sc * (0.5 + rng() * 0.6), sz: sc, rot: rng() * 6 });
      }
    }
    if (cacti.length > 0) {
      const stemInst = new THREE.InstancedMesh(cactusStemGeo, cactusMat, cacti.length);
      const armInst = new THREE.InstancedMesh(cactusArmGeo, cactusMat, cacti.length);
      cacti.forEach((c, idx) => {
        dummy.position.set(c.x, 2.2 * c.s, c.z);
        dummy.rotation.set(0, c.rot, 0);
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        stemInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(c.x + Math.cos(c.rot) * 0.62 * c.s, 2.5 * c.s, c.z + Math.sin(c.rot) * 0.62 * c.s);
        dummy.rotation.set(0, c.rot, 0.55);
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        armInst.setMatrixAt(idx, dummy.matrix);
      });
      stemInst.castShadow = true;
      stemInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      group.add(stemInst, armInst);
    }
    if (rocks.length > 0) {
      const rockInst = new THREE.InstancedMesh(boulderGeo, boulderMat, rocks.length);
      rocks.forEach((rk, idx) => {
        dummy.position.set(rk.x, rk.sy * 0.45, rk.z);
        dummy.rotation.set(rk.rot * 0.3, rk.rot, rk.rot * 0.2);
        dummy.scale.set(rk.sx, rk.sy, rk.sz);
        dummy.updateMatrix();
        rockInst.setMatrixAt(idx, dummy.matrix);
      });
      rockInst.receiveShadow = true;
      rockInst.instanceMatrix.needsUpdate = true;
      group.add(rockInst);
    }
  }

  return () => {};
}

function addRampMesh(
  group: THREE.Group,
  r: JumpRamp,
  rampMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>,
) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(r.length, 0);
  shape.lineTo(r.length, 2.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-r.width * 0.5, 0, r.length * 0.5);
  const mesh = new THREE.Mesh(geo, rampMat);
  mesh.position.set(r.x, 0.02, r.z);
  mesh.rotation.y = r.yaw;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  disposables.push(geo);
}

function addBarrelsAndPickups(
  group: THREE.Group,
  textures: RacingTextures,
  barrelCoords: Array<{ x: number; z: number }>,
  pickupCoords: Array<{ x: number; z: number; kind: 'rocket' | 'nitro' | 'repair' }>,
  disposables: Array<{ dispose: () => void }>,
) {
  const barrels: ExplosiveBarrel[] = [];
  const barrelGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.45, 14);
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.barrelAlbedo,
    roughness: 0.36,
    metalness: 0.62,
  });
  disposables.push(barrelGeo, barrelMat);
  barrelCoords.forEach((c, i) => {
    const mesh = new THREE.Mesh(barrelGeo, barrelMat);
    mesh.position.set(c.x, 0.72, c.z);
    mesh.castShadow = true;
    group.add(mesh);
    barrels.push({ id: i + 1, mesh, x: c.x, z: c.z, alive: true, respawnTimer: 0 });
  });

  const pickups: TrackPickup[] = [];
  const pRocketGeo = new THREE.OctahedronGeometry(0.88, 0);
  const pNitroGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.4, 8);
  const pRepairGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
  const pRocketMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 2.1,
    toneMapped: false,
  });
  const pNitroMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.2,
    toneMapped: false,
  });
  const pRepairMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 2.1,
    toneMapped: false,
  });
  disposables.push(pRocketGeo, pNitroGeo, pRepairGeo, pRocketMat, pNitroMat, pRepairMat);

  pickupCoords.forEach((c, i) => {
    const pg = new THREE.Group();
    const core =
      c.kind === 'rocket'
        ? new THREE.Mesh(pRocketGeo, pRocketMat)
        : c.kind === 'nitro'
          ? new THREE.Mesh(pNitroGeo, pNitroMat)
          : new THREE.Mesh(pRepairGeo, pRepairMat);
    pg.add(core);
    pg.position.set(c.x, 1.25, c.z);
    group.add(pg);
    pickups.push({ id: i + 1, kind: c.kind, mesh: pg, x: c.x, z: c.z, alive: true, respawnTimer: 0 });
  });

  return { barrels, pickups };
}

function addSkyActors(
  group: THREE.Group,
  lampColor: number,
  disposables: Array<{ dispose: () => void }>,
): (time: number) => void {
  // Circling broadcast blimp overhead
  const blimp = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(6.5, 20, 14);
  bodyGeo.scale(1, 0.72, 2.35);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e2430,
    roughness: 0.36,
    metalness: 0.62,
  });
  const hull = new THREE.Mesh(bodyGeo, bodyMat);
  blimp.add(hull);

  const bandGeo = new THREE.TorusGeometry(4.9, 0.38, 8, 28);
  const bandMat = new THREE.MeshStandardMaterial({
    color: lampColor,
    emissive: lampColor,
    emissiveIntensity: 2.2,
    toneMapped: false,
  });
  const band1 = new THREE.Mesh(bandGeo, bandMat);
  band1.position.z = -3.8;
  blimp.add(band1);
  const band2 = band1.clone();
  band2.position.z = 3.8;
  blimp.add(band2);

  const gondolaGeo = new THREE.BoxGeometry(2.6, 1.8, 5.2);
  const gondola = new THREE.Mesh(gondolaGeo, bodyMat);
  gondola.position.y = -5.1;
  blimp.add(gondola);
  group.add(blimp);

  // Twin camera drones with glowing lenses
  const droneGeo = new THREE.OctahedronGeometry(1.15, 0);
  const drones: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const d = new THREE.Mesh(droneGeo, bandMat);
    group.add(d);
    drones.push(d);
  }
  disposables.push(bodyGeo, bodyMat, bandGeo, bandMat, gondolaGeo, droneGeo);

  return (time: number) => {
    const ba = time * 0.06;
    blimp.position.set(Math.cos(ba) * 240 + 180, 92 + Math.sin(time * 0.5) * 4, Math.sin(ba) * 240 + 40);
    blimp.rotation.y = -ba;

    drones.forEach((d, idx) => {
      const da = time * 0.34 + idx * Math.PI;
      d.position.set(Math.cos(da) * 145 + 180, 38 + Math.sin(time * 1.4 + idx) * 3.5, Math.sin(da) * 145 + 40);
      d.rotation.y = time * 2.1;
    });
  };
}

export function buildWorldTrack(
  scene: THREE.Scene,
  textures: RacingTextures,
  trackId: TrackId,
  weather: WeatherId,
  openWorld: boolean,
  forExport = false,
): RacingTrack {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const palette = getThemePalette(trackId, weather);
  const rng = mulberry32(openWorld ? 5501 : trackId === 'night' ? 8812 : trackId === 'coast' ? 3319 : 7712);

  scene.background = new THREE.Color(palette.bg);
  scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
  const { mesh: skyMesh, skyMat } = forExport
    ? { mesh: new THREE.Mesh(), skyMat: { uniforms: { uTime: { value: 0 } } } as unknown as THREE.ShaderMaterial }
    : addSkyDome(scene, palette, weather, disposables);
  let oceanMat: THREE.ShaderMaterial | null = null;

  const rampTex = createRampTexture();
  const rampMat = new THREE.MeshStandardMaterial({
    map: rampTex,
    roughness: 0.48,
    metalness: 0.42,
  });
  disposables.push(rampTex, rampMat);

  const skyEnv: SkyEnvColors = {
    zenith: palette.zenith,
    mid: palette.mid,
    horizon: palette.horizon,
    sunColor: palette.sunColor,
    ground: palette.groundColor,
    isNight: palette.isNight,
  };

  if (openWorld) {
    const groundMesh = buildSculptedGround(palette, textures, trackId, true, [], disposables, forExport ? 90 : 168);
    groundMesh.name = 'Terreno_MundoAbierto';
    group.add(groundMesh);

    const obstacles: WorldObstacle[] = [];
    const ramps: JumpRamp[] = [];
    const boostPads: BoostPad[] = [];

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x262930,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: palette.roadRoughness,
      metalness: palette.roadMetalness,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const hwGeo1 = new THREE.PlaneGeometry(24, OPEN_WORLD_RADIUS * 1.98);
    hwGeo1.rotateX(-Math.PI / 2);
    const hw1 = new THREE.Mesh(hwGeo1, roadMat);
    hw1.position.y = 0.02;
    hw1.receiveShadow = true;
    group.add(hw1);

    const hwGeo2 = new THREE.PlaneGeometry(OPEN_WORLD_RADIUS * 1.98, 24);
    hwGeo2.rotateX(-Math.PI / 2);
    const hw2 = new THREE.Mesh(hwGeo2, roadMat);
    hw2.position.y = 0.03;
    hw2.receiveShadow = true;
    group.add(hw2);

    const plazaGeo = new THREE.CylinderGeometry(64, 64, 0.08, 48);
    const plaza = new THREE.Mesh(plazaGeo, roadMat);
    plaza.position.y = 0.0;
    plaza.receiveShadow = true;
    group.add(plaza);
    disposables.push(roadMat, hwGeo1, hwGeo2, plazaGeo);

    // Perimeter stepped canyon mesas
    const rockMat = new THREE.MeshStandardMaterial({
      color: palette.rockColor,
      map: trackId === 'canyon' ? textures.rockAlbedo : null,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.88,
    });
    const wallMesaGeo = new THREE.CylinderGeometry(18, 30, 44, 8);
    disposables.push(rockMat, wallMesaGeo);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const dist = OPEN_WORLD_RADIUS + 26 + (i % 3) * 10;
      const m = new THREE.Mesh(wallMesaGeo, rockMat);
      m.position.set(Math.cos(a) * dist, 20, Math.sin(a) * dist);
      m.scale.set(1.4 + rng() * 0.6, 0.9 + rng() * 0.85, 1.4);
      m.rotation.y = a;
      m.receiveShadow = true;
      group.add(m);
    }

    // Perimeter beacon pillars
    const beaconGeo = new THREE.CylinderGeometry(0.75, 1.05, 8, 8);
    const beaconTopGeo = new THREE.OctahedronGeometry(0.95, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: palette.lampColor,
      emissive: palette.lampColor,
      emissiveIntensity: 2.2,
      toneMapped: false,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x39404b,
      bumpMap: textures.metalBump,
      bumpScale: 0.08,
      roughness: 0.42,
      metalness: 0.82,
    });
    disposables.push(beaconGeo, beaconTopGeo, beaconMat, steelMat);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const bx = Math.cos(a) * OPEN_WORLD_RADIUS;
      const bz = Math.sin(a) * OPEN_WORLD_RADIUS;
      const b = new THREE.Mesh(beaconGeo, steelMat);
      b.position.set(bx, 4, bz);
      group.add(b);
      const top = new THREE.Mesh(beaconTopGeo, beaconMat);
      top.position.set(bx, 8.8, bz);
      group.add(top);
    }

    // Refinery tanks with metallic trim bands
    const tankGeo = new THREE.CylinderGeometry(7.2, 7.2, 12, 20);
    const tankCoords = [
      { x: -92, z: -92 },
      { x: 92, z: -92 },
      { x: -92, z: 92 },
      { x: 92, z: 92 },
      { x: -210, z: -140 },
      { x: 210, z: -140 },
      { x: -210, z: 140 },
      { x: 210, z: 140 },
    ];
    tankCoords.forEach((tc) => {
      const t = new THREE.Mesh(tankGeo, steelMat);
      t.position.set(tc.x, 6, tc.z);
      t.castShadow = true;
      t.receiveShadow = true;
      group.add(t);
      obstacles.push({ x: tc.x, z: tc.z, radius: 7.5 });
    });

    // Corrugated steel shipping containers
    const contGeo = new THREE.BoxGeometry(5.6, 3.8, 13.2);
    const contColors = [0xb9382c, 0x1e40af, 0xd97706, 0x2f5e4e, 0x4b5563];
    const contMats = contColors.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          map: textures.metalAlbedo,
          bumpMap: textures.metalBump,
          bumpScale: 0.14,
          roughness: 0.56,
          metalness: 0.45,
        }),
    );
    disposables.push(tankGeo, contGeo, ...contMats);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + 0.14;
      const r = 128 + (i % 3) * 62;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const mesh = new THREE.Mesh(contGeo, contMats[i % contMats.length]);
      mesh.position.set(cx, 1.9, cz);
      mesh.rotation.y = a + (i % 2 === 0 ? 0.5 : 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      obstacles.push({ x: cx, z: cz, radius: 4.8 });
    }

    // Instanced scattered desert boulders for natural micro-detail
    const boulderGeo = new THREE.DodecahedronGeometry(1.2, 0);
    const boulderInst = new THREE.InstancedMesh(boulderGeo, rockMat, 160);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 160; i++) {
      const a = rng() * Math.PI * 2;
      const r = 68 + rng() * (OPEN_WORLD_RADIUS - 78);
      dummy.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      const sc = 0.7 + rng() * 1.4;
      dummy.scale.set(sc * 1.2, sc * 0.7, sc);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(i, dummy.matrix);
      obstacles.push({ x: dummy.position.x, z: dummy.position.z, radius: sc * 1.25 });
    }
    boulderInst.computeBoundingSphere();
    group.add(boulderInst);
    disposables.push(boulderGeo);

    // Cuatro zonas del Battle Royale (todo lo visible tiene colisión)
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const pillarGeo = new THREE.CylinderGeometry(0.7, 1, 1, 7);
    const mat = (color: number, glow = 0) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, emissive: color, emissiveIntensity: glow });
      disposables.push(m);
      return m;
    };
    const houses = [mat(0xb08a62), mat(0x7d8b99), mat(0x9a5b45)];
    const wrecks = [mat(0x8a3b24), mat(0x3f4a3c), mat(0x565656)];
    const windowMat = mat(0xffd27a, palette.isNight ? 1.8 : 0.15);
    disposables.push(boxGeo, pillarGeo);
    const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        const ox = ix * 36;
        const oz = iz * 36;
        // Noreste: pueblo fantasma, con calles entre las casas
        const h = 8 + rng() * 14;
        put(boxGeo, houses[(ix + iz + 4) % 3], 260 + ox, h / 2, -260 + oz, 14, h, 14);
        put(boxGeo, windowMat, 260 + ox, h * 0.65, -260 + oz, 14.2, 1.4, 9);
        obstacles.push({ x: 260 + ox, z: -260 + oz, radius: 8.6 });
        // Noroeste: bosque de columnas de roca
        const rx = -260 + ox + (rng() - 0.5) * 14;
        const rz = -260 + oz + (rng() - 0.5) * 14;
        const rr = 3 + rng() * 4;
        put(pillarGeo, rockMat, rx, 11, rz, rr, 14 + rng() * 16, rr);
        obstacles.push({ x: rx, z: rz, radius: rr * 0.95 });
        // Sureste: laberinto de contenedores
        if ((ix + iz) % 2 === 0 || ix === 0) {
          const along = (ix * iz) % 2 === 0;
          put(boxGeo, contMats[Math.abs(ix * 3 + iz) % contMats.length], 260 + ox, 2.5, 260 + oz, along ? 20 : 5, 5, along ? 5 : 20);
          [-7, 0, 7].forEach((o) => obstacles.push({ x: 260 + ox + (along ? o : 0), z: 260 + oz + (along ? 0 : o), radius: 3.4 }));
        }
        // Suroeste: desguace de autos apilados
        const wx = -260 + ox + (rng() - 0.5) * 18;
        const wz = 260 + oz + (rng() - 0.5) * 18;
        const stack = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < stack; k++) put(boxGeo, wrecks[(k + ix + 2) % 3], wx, 1.2 + k * 2.3, wz, 8, 2.2, 4.4);
        obstacles.push({ x: wx, z: wz, radius: 4.4 });
      }
    }
    // Torre central, punto de referencia visible desde todo el mapa
    put(pillarGeo, steelMat, 62, 30, -62, 9, 60, 9);
    put(boxGeo, windowMat, 62, 62, -62, 9, 5, 9);
    obstacles.push({ x: 62, z: -62, radius: 9 });

    // 10 Jump Ramps across the expanded open world
    const rampSpecs: JumpRamp[] = [
      { x: 0, z: -42, yaw: 0, length: 9.5, width: 7.2, power: 21 },
      { x: 0, z: 42, yaw: Math.PI, length: 9.5, width: 7.2, power: 21 },
      { x: -42, z: 0, yaw: -Math.PI / 2, length: 9.5, width: 7.2, power: 21 },
      { x: 42, z: 0, yaw: Math.PI / 2, length: 9.5, width: 7.2, power: 21 },
      { x: -165, z: -44, yaw: 0.4, length: 10.5, width: 7.6, power: 23 },
      { x: 165, z: 44, yaw: -2.7, length: 10.5, width: 7.6, power: 23 },
      { x: 0, z: -225, yaw: 0, length: 10.5, width: 7.8, power: 24 },
      { x: 0, z: 225, yaw: Math.PI, length: 10.5, width: 7.8, power: 24 },
      { x: -225, z: 0, yaw: -Math.PI / 2, length: 10.5, width: 7.8, power: 24 },
      { x: 225, z: 0, yaw: Math.PI / 2, length: 10.5, width: 7.8, power: 24 },
    ];
    rampSpecs.forEach((rm) => {
      addRampMesh(group, rm, rampMat, disposables);
      ramps.push(rm);
    });

    const padGeo = new THREE.PlaneGeometry(5.8, 8.6);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({
      map: textures.boostPadAlbedo,
      emissiveMap: textures.boostPadAlbedo,
      emissive: 0xffb020,
      emissiveIntensity: 1.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    disposables.push(padGeo, padMat);
    [
      { x: 0, z: -120, tx: 0, tz: -1 },
      { x: 0, z: 120, tx: 0, tz: 1 },
      { x: -120, z: 0, tx: -1, tz: 0 },
      { x: 120, z: 0, tx: 1, tz: 0 },
      { x: 0, z: -285, tx: 0, tz: -1 },
      { x: 0, z: 285, tx: 0, tz: 1 },
      { x: -285, z: 0, tx: -1, tz: 0 },
      { x: 285, z: 0, tx: 1, tz: 0 },
    ].forEach((bp) => {
      const m = new THREE.Mesh(padGeo, padMat);
      m.position.set(bp.x, 0.08, bp.z);
      m.rotation.y = Math.atan2(bp.tx, bp.tz) + Math.PI;
      group.add(m);
      boostPads.push({ ...bp, radius: 3.8, mesh: m });
    });

    const barrelCoords: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r = 56 + (i % 4) * 68;
      barrelCoords.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    const kinds: Array<'rocket' | 'nitro' | 'repair'> = ['rocket', 'nitro', 'repair'];
    const pickupCoords: Array<{ x: number; z: number; kind: 'rocket' | 'nitro' | 'repair' }> = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + 0.12;
      const r = 34 + (i % 4) * 72;
      pickupCoords.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, kind: kinds[i % 3] });
    }
    const { barrels, pickups } = addBarrelsAndPickups(group, textures, barrelCoords, pickupCoords, disposables);
    const updateSkyActors = addSkyActors(group, palette.lampColor, disposables);
    const updateGodRays = addGodRays(group, palette, disposables);
    const updateBiomeProps = addBiomeProps(group, textures, trackId, true, [], rng, disposables);
    scene.add(group);

    const dummySamples: TrackSample[] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      dummySamples.push({
        x: Math.cos(a) * 145,
        z: Math.sin(a) * 145,
        tx: -Math.sin(a),
        tz: Math.cos(a),
        rx: Math.cos(a),
        rz: Math.sin(a),
        s: (i / 36) * 900,
      });
    }

    return {
      group,
      isOpenWorld: true,
      samples: dummySamples,
      totalLength: 900,
      boostPads,
      ramps,
      obstacles,
      barrels,
      pickups,
      gantryLightMats: [],
      minimapOutline: [],
      minimapBounds: {
        minX: -OPEN_WORLD_RADIUS,
        maxX: OPEN_WORLD_RADIUS,
        minZ: -OPEN_WORLD_RADIUS,
        maxZ: OPEN_WORLD_RADIUS,
      },
      sunDirection: palette.sunDir,
      keyLightColor: palette.keyColor,
      keyLightIntensity: palette.keyIntensity,
      hemiSky: palette.hemiSky,
      hemiGround: palette.hemiGround,
      skyEnv,
      update: (time: number) => {
        skyMat.uniforms.uTime.value = time;
        updateSkyActors(time);
        updateGodRays(time);
        updateBiomeProps(time);
      },
      findClosestSample: (x: number, z: number) => ({
        index: 0,
        sample: { ...dummySamples[0], x, z },
        lateral: 0,
        distSq: 0,
      }),
      getPointAtS: (s: number, lateral = 0) => {
        const a = (s / 900) * Math.PI * 2;
        return {
          x: Math.cos(a) * (88 + lateral),
          z: Math.sin(a) * (88 + lateral),
          tx: -Math.sin(a),
          tz: Math.cos(a),
          yaw: Math.atan2(Math.sin(a), -Math.cos(a)),
        };
      },
      dispose: () => {
        scene.remove(skyMesh);
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // ===== CIRCUIT MODE =====
  const controlPoints = getTrackControlPoints(trackId);
  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
  const sampleCount = 520;
  const totalLength = curve.getLength();
  const samples: TrackSample[] = [];
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan);
    tan.y = 0;
    tan.normalize();
    samples.push({
      x: pt.x,
      z: pt.z,
      tx: tan.x,
      tz: tan.z,
      rx: -tan.z,
      rz: tan.x,
      s: u * totalLength,
    });
  }

  // Sculpted terrain beneath & around circuit
  const groundMesh = buildSculptedGround(palette, textures, trackId, false, samples, disposables, forExport ? 90 : 168);
  groundMesh.name = `Terreno_${trackId}`;
  group.add(groundMesh);

  // Sparkling animated coastal ocean shader on Coast track
  if (trackId === 'coast') {
    const waterGeo = new THREE.PlaneGeometry(1950, 1950, forExport ? 16 : 40, forExport ? 16 : 40);
    waterGeo.rotateX(-Math.PI / 2);
    if (forExport) {
      const exportWaterMat = new THREE.MeshStandardMaterial({
        color: 0x0f7fa3,
        roughness: 0.16,
        metalness: 0.22,
      });
      const water = new THREE.Mesh(waterGeo, exportWaterMat);
      water.name = 'Oceano_Costa';
      water.position.y = -1.65;
      group.add(water);
      disposables.push(waterGeo, exportWaterMat);
    } else {
      oceanMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color(0x064a6e) },
          uShallow: { value: new THREE.Color(0x16a3b8) },
          uSunDir: { value: palette.sunDir },
        },
        vertexShader: `
          uniform float uTime;
          varying vec3 vWorld;
          varying float vWave;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float w = sin(wp.x * 0.08 + uTime * 1.4) * 0.25 + cos(wp.z * 0.07 + uTime * 1.1) * 0.22;
            wp.y += w;
            vWave = w;
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uDeep;
          uniform vec3 uShallow;
          uniform vec3 uSunDir;
          varying vec3 vWorld;
          varying float vWave;
          void main() {
            vec3 V = normalize(cameraPosition - vWorld);
            vec3 N = normalize(vec3(vWave * 0.14, 1.0, -vWave * 0.12));
            vec3 H = normalize(V + uSunDir);
            float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
            float spec = pow(max(dot(N, H), 0.0), 90.0);
            vec3 col = mix(uDeep, uShallow, fres * 0.8 + smoothstep(-0.3, 0.35, vWave) * 0.25);
            col += vec3(1.0, 0.96, 0.86) * spec * 1.25;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const water = new THREE.Mesh(waterGeo, oceanMat);
      water.position.y = -1.65;
      group.add(water);
      disposables.push(waterGeo, oceanMat);
    }
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const minimapOutline: MinimapPoint[] = [];
  for (let i = 0; i < sampleCount; i += 5) {
    const s = samples[i];
    minimapOutline.push({ x: s.x, z: s.z });
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }

  // Asphalt Ribbon with high-res PBR albedo, Sobel normal map, and wet sheen in rain/night
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const s = samples[i % sampleCount];
    const vCoord = (i / sampleCount) * 3.0;
    positions.push(
      s.x - s.rx * ROAD_HALF_WIDTH, 0.04, s.z - s.rz * ROAD_HALF_WIDTH,
      s.x + s.rx * ROAD_HALF_WIDTH, 0.04, s.z + s.rz * ROAD_HALF_WIDTH,
    );
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, 1, vCoord);
    if (i < sampleCount) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  const roadMat = new THREE.MeshPhysicalMaterial({
    map: textures.asphaltAlbedo,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(weather === 'rain' ? 0.45 : 0.9, weather === 'rain' ? 0.45 : 0.9),
    roughnessMap: textures.asphaltRoughness,
    roughness: palette.roadRoughness,
    metalness: palette.roadMetalness,
    clearcoat: weather === 'rain' ? 0.85 : trackId === 'night' ? 0.25 : 0.0,
    clearcoatRoughness: weather === 'rain' ? 0.14 : 0.38,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // Guardrails
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5c626d, roughness: 0.42, metalness: 0.82 });
  const railSegMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0.4 });
  const postGeo = new THREE.BoxGeometry(0.28, 1.35, 0.28);
  const railSegGeo = new THREE.BoxGeometry(0.22, 0.48, 1.0);
  const postInst = new THREE.InstancedMesh(postGeo, railMat, sampleCount * 2);
  const railInst = new THREE.InstancedMesh(railSegGeo, railSegMat, sampleCount * 2);
  disposables.push(railMat, railSegMat, postGeo, railSegGeo);

  const dummy = new THREE.Object3D();
  let instIdx = 0;
  for (let i = 0; i < sampleCount; i++) {
    const s = samples[i];
    const sn = samples[(i + 1) % sampleCount];
    const segLen = Math.hypot(sn.x - s.x, sn.z - s.z);
    const yaw = Math.atan2(s.tx, s.tz);
    [-1, 1].forEach((side) => {
      dummy.position.set(s.x + s.rx * side * (ROAD_HALF_WIDTH + 0.85), 0.65, s.z + s.rz * side * (ROAD_HALF_WIDTH + 0.85));
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(instIdx, dummy.matrix);

      dummy.position.set(
        (s.x + sn.x) * 0.5 + ((s.rx + sn.rx) * 0.5) * side * (ROAD_HALF_WIDTH + 0.85),
        0.96,
        (s.z + sn.z) * 0.5 + ((s.rz + sn.rz) * 0.5) * side * (ROAD_HALF_WIDTH + 0.85),
      );
      dummy.rotation.set(0, Math.atan2(sn.x - s.x, sn.z - s.z), 0);
      dummy.scale.set(1, 1, segLen * 1.06);
      dummy.updateMatrix();
      railInst.setMatrixAt(instIdx, dummy.matrix);
      railInst.setColorAt(
        instIdx,
        new THREE.Color(
          trackId === 'night'
            ? i % 2 === 0 ? 0x0ea5e9 : 0x263145
            : i % 2 === 0 ? 0xbd3a2c : 0xe4dcd0,
        ),
      );
      instIdx++;
    });
  }
  postInst.instanceMatrix.needsUpdate = true;
  railInst.instanceMatrix.needsUpdate = true;
  if (railInst.instanceColor) railInst.instanceColor.needsUpdate = true;
  postInst.computeBoundingSphere();
  railInst.computeBoundingSphere();
  group.add(postInst, railInst);

  // Reflective cat-eye road studs along both edges for realistic highway depth
  const studGeo = new THREE.BoxGeometry(0.24, 0.09, 0.36);
  const studMat = new THREE.MeshStandardMaterial({
    color: palette.lampColor,
    emissive: palette.lampColor,
    emissiveIntensity: trackId === 'night' ? 2.6 : 1.1,
    toneMapped: false,
  });
  const studCount = Math.floor(sampleCount / 3) * 2;
  const studInst = new THREE.InstancedMesh(studGeo, studMat, studCount);
  let sIdx = 0;
  for (let i = 0; i < sampleCount; i += 3) {
    const s = samples[i];
    const yaw = Math.atan2(s.tx, s.tz);
    [-1, 1].forEach((side) => {
      if (sIdx >= studCount) return;
      dummy.position.set(s.x + s.rx * side * (ROAD_HALF_WIDTH - 0.55), 0.075, s.z + s.rz * side * (ROAD_HALF_WIDTH - 0.55));
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(sIdx++, dummy.matrix);
    });
  }
  studInst.instanceMatrix.needsUpdate = true;
  group.add(studInst);
  disposables.push(studGeo, studMat);

  // Start / Finish Gantry Arch + Signals
  const s0 = samples[0];
  const gantry = new THREE.Group();
  gantry.position.set(s0.x, 0, s0.z);
  gantry.rotation.y = Math.atan2(-s0.tx, -s0.tz);

  const lineCanvas = document.createElement('canvas');
  lineCanvas.width = 512;
  lineCanvas.height = 64;
  const lc = lineCanvas.getContext('2d')!;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 16; c++) {
      lc.fillStyle = (r + c) % 2 === 0 ? '#f4efe6' : '#121418';
      lc.fillRect(c * 32, r * 32, 32, 32);
    }
  }
  const lineTex = new THREE.CanvasTexture(lineCanvas);
  lineTex.colorSpace = THREE.SRGBColorSpace;
  const lineGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 1.92, 2.8);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshStandardMaterial({ map: lineTex, roughness: 0.72 });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.y = 0.08;
  gantry.add(lineMesh);

  const gPillarGeo = new THREE.BoxGeometry(1.15, 10.6, 1.35);
  const gLeft = new THREE.Mesh(gPillarGeo, railMat);
  gLeft.position.set(-(ROAD_HALF_WIDTH + 1.2), 5.3, 0);
  gLeft.castShadow = true;
  gantry.add(gLeft);
  const gRight = gLeft.clone();
  gRight.position.x = ROAD_HALF_WIDTH + 1.2;
  gantry.add(gRight);

  const gBeamGeo = new THREE.BoxGeometry((ROAD_HALF_WIDTH + 1.8) * 2, 2.4, 1.2);
  const gBeamMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.44, metalness: 0.76 });
  const gBeam = new THREE.Mesh(gBeamGeo, gBeamMat);
  gBeam.position.set(0, 9.6, 0);
  gantry.add(gBeam);

  const bannerGeo = new THREE.PlaneGeometry(17.5, 2.1);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.bannerAlbedo,
    roughness: 0.4,
    emissive: 0x38200d,
    emissiveIntensity: 0.85,
  });
  const bannerF = new THREE.Mesh(bannerGeo, bannerMat);
  bannerF.position.set(0, 9.6, 0.64);
  gantry.add(bannerF);
  const bannerB = bannerF.clone();
  bannerB.position.z = -0.64;
  bannerB.rotation.y = Math.PI;
  gantry.add(bannerB);

  const gantryLightMats: THREE.MeshStandardMaterial[] = [];
  const gLightGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.2, 14);
  gLightGeo.rotateX(Math.PI / 2);
  [-2.2, 0, 2.2].forEach((lx) => {
    const lm = new THREE.MeshStandardMaterial({
      color: 0x2a1414,
      emissive: 0xe63535,
      emissiveIntensity: 0.2,
      toneMapped: false,
    });
    const bulb = new THREE.Mesh(gLightGeo, lm);
    bulb.position.set(lx, 7.9, 0.62);
    gantry.add(bulb);
    gantryLightMats.push(lm);
  });
  disposables.push(lineTex, lineGeo, lineMat, gPillarGeo, gBeamGeo, gBeamMat, bannerGeo, bannerMat, gLightGeo, ...gantryLightMats);
  group.add(gantry);

  // Scenery Landmarks (Lit Skyscrapers for Night / Stratified Mesas for Canyon / Cliffs for Coast)
  const propMat = trackId === 'night'
    ? new THREE.MeshStandardMaterial({
        color: 0x181f2c,
        emissive: 0xffffff,
        emissiveMap: textures.windowEmissive,
        emissiveIntensity: 1.5,
        roughness: 0.35,
        metalness: 0.68,
      })
    : new THREE.MeshStandardMaterial({
        color: palette.rockColor,
        map: trackId === 'canyon' ? textures.rockAlbedo : null,
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(1.3, 1.3),
        roughness: 0.9,
        metalness: 0.04,
      });
  const propGeo = trackId === 'night'
    ? new THREE.BoxGeometry(19, 48, 19)
    : new THREE.CylinderGeometry(11, 19, 30, 8);
  const beaconRedGeo = new THREE.SphereGeometry(0.9, 8, 8);
  const beaconRedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2222,
    emissiveIntensity: 3.0,
    toneMapped: false,
  });
  disposables.push(propMat, propGeo, beaconRedGeo, beaconRedMat);

  const towerLocations = [
    { x: -110, z: 45, s: 1.9, h: 1.65 },
    { x: -115, z: -140, s: 2.2, h: 1.9 },
    { x: -45, z: -380, s: 2.4, h: 2.0 },
    { x: 145, z: -435, s: 2.5, h: 2.1 },
    { x: 380, z: -410, s: 2.3, h: 1.85 },
    { x: 545, z: -260, s: 2.4, h: 2.0 },
    { x: 575, z: -40, s: 2.2, h: 1.75 },
    { x: 535, z: 190, s: 2.3, h: 1.95 },
    { x: 475, z: 390, s: 2.4, h: 2.0 },
    { x: 310, z: 505, s: 2.5, h: 1.85 },
    { x: 95, z: 500, s: 2.3, h: 1.8 },
    { x: -95, z: 390, s: 2.2, h: 1.7 },
    { x: 145, z: -140, s: 1.9, h: 1.75 },
    { x: 140, z: 185, s: 1.85, h: 1.6 },
    { x: 205, z: -185, s: 1.7, h: 1.5 },
  ];
  towerLocations.forEach((m) => {
    const mesh = new THREE.Mesh(propGeo, propMat);
    const heightCenter = trackId === 'night' ? 24 * m.h : 14 * m.h;
    mesh.position.set(m.x, heightCenter, m.z);
    mesh.scale.set(m.s, m.h, m.s);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (trackId === 'night') {
      // Stepped skyscraper crown, rooftop HVAC units, spire & glowing neon rim
      const crownGeo = new THREE.BoxGeometry(13 * m.s, 7.5 * m.h, 13 * m.s);
      const crown = new THREE.Mesh(crownGeo, propMat);
      crown.position.set(m.x, heightCenter * 2 + 3.6 * m.h, m.z);
      crown.castShadow = true;
      group.add(crown);

      const neonRimGeo = new THREE.BoxGeometry(19.6 * m.s, 0.85, 19.6 * m.s);
      const neonRimMat = new THREE.MeshStandardMaterial({
        color: palette.lampColor,
        emissive: m.h > 1.7 ? 0xf43f5e : 0x38bdf8,
        emissiveIntensity: 2.5,
        toneMapped: false,
      });
      const neonRim = new THREE.Mesh(neonRimGeo, neonRimMat);
      neonRim.position.set(m.x, heightCenter * 2 - 0.2, m.z);
      group.add(neonRim);

      const spireGeo = new THREE.CylinderGeometry(0.18, 0.55, 14, 6);
      const spire = new THREE.Mesh(spireGeo, railMat);
      spire.position.set(m.x, heightCenter * 2 + 7.2 * m.h + 7, m.z);
      group.add(spire);

      const av = new THREE.Mesh(beaconRedGeo, beaconRedMat);
      av.position.set(m.x, heightCenter * 2 + 7.2 * m.h + 14.3, m.z);
      group.add(av);
      disposables.push(crownGeo, neonRimGeo, neonRimMat, spireGeo);
    } else {
      // Flat sandstone caprock ledge on mesas so they read like real Monument Valley buttes
      const capGeo = new THREE.CylinderGeometry(9.8 * m.s, 11.4 * m.s, 3.2, 8);
      const cap = new THREE.Mesh(capGeo, propMat);
      cap.position.set(m.x, heightCenter * 2 + 0.8, m.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
      disposables.push(capGeo);
    }
  });

  // Trackside Light Poles + Soft Additive Pools on Asphalt
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 9.5, 8);
  const armGeo = new THREE.BoxGeometry(3.2, 0.22, 0.28);
  const lampGeo = new THREE.BoxGeometry(1.2, 0.16, 0.55);
  const poolGeo = new THREE.PlaneGeometry(16, 16);
  poolGeo.rotateX(-Math.PI / 2);
  const lampMat = new THREE.MeshStandardMaterial({
    color: palette.lampColor,
    emissive: palette.lampColor,
    emissiveIntensity: trackId === 'night' ? 3.2 : 2.3,
    toneMapped: false,
  });
  const poolMat = new THREE.MeshBasicMaterial({
    map: textures.lightPool,
    color: palette.lampColor,
    transparent: true,
    opacity: trackId === 'night' ? 0.28 : 0.1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(poleGeo, armGeo, lampGeo, poolGeo, lampMat, poolMat);
  for (let i = 16; i < sampleCount; i += 26) {
    const s = samples[i];
    const side = (Math.floor(i / 26)) % 2 === 0 ? 1 : -1;
    const pg = new THREE.Group();
    pg.position.set(s.x + s.rx * side * (ROAD_HALF_WIDTH + 3.2), 0, s.z + s.rz * side * (ROAD_HALF_WIDTH + 3.2));
    pg.rotation.y = Math.atan2(-s.rx * side, -s.rz * side) + Math.PI / 2;
    const pole = new THREE.Mesh(poleGeo, railMat);
    pole.position.y = 4.75;
    pg.add(pole);
    const arm = new THREE.Mesh(armGeo, railMat);
    arm.position.set(1.4, 9.3, 0);
    pg.add(arm);
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(2.4, 9.15, 0);
    pg.add(lamp);
    group.add(pg);

    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(s.x + s.rx * side * (ROAD_HALF_WIDTH * 0.45), 0.08, s.z + s.rz * side * (ROAD_HALF_WIDTH * 0.45));
    group.add(pool);
  }

  // Boost Pads
  const boostPads: BoostPad[] = [];
  const padGeo = new THREE.PlaneGeometry(5.6, 8.2);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    map: textures.boostPadAlbedo,
    emissiveMap: textures.boostPadAlbedo,
    emissive: trackId === 'night' ? 0x38bdf8 : 0xffb020,
    emissiveIntensity: 1.9,
    roughness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposables.push(padGeo, padMat);
  [28, 78, 128, 180, 232, 286, 338, 392, 444, 492].forEach((idx, k) => {
    const s = samples[idx % sampleCount];
    const lat = k % 2 === 0 ? -3.4 : 3.4;
    const bx = s.x + s.rx * lat;
    const bz = s.z + s.rz * lat;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(bx, 0.08, bz);
    pad.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI;
    group.add(pad);
    boostPads.push({ x: bx, z: bz, tx: s.tx, tz: s.tz, radius: 3.6, mesh: pad });
  });

  // 5 Jump Ramps
  const ramps: JumpRamp[] = [];
  [58, 152, 260, 362, 464].forEach((idx) => {
    const s = samples[idx % sampleCount];
    const rm: JumpRamp = {
      x: s.x,
      z: s.z,
      yaw: Math.atan2(-s.tx, -s.tz),
      length: 9.5,
      width: 7.2,
      power: 21,
    };
    addRampMesh(group, rm, rampMat, disposables);
    ramps.push(rm);
  });

  const barrelCoords: Array<{ x: number; z: number }> = [];
  for (let i = 14; i < sampleCount; i += 18) {
    const s = samples[i];
    const side = Math.floor(i / 18) % 2 === 0 ? 1 : -1;
    barrelCoords.push({
      x: s.x + s.rx * side * (ROAD_HALF_WIDTH - 2.6),
      z: s.z + s.rz * side * (ROAD_HALF_WIDTH - 2.6),
    });
  }
  const kinds: Array<'rocket' | 'nitro' | 'repair'> = ['rocket', 'nitro', 'repair'];
  const pickupCoords: Array<{ x: number; z: number; kind: 'rocket' | 'nitro' | 'repair' }> = [];
  for (let i = 26; i < sampleCount; i += 26) {
    const s = samples[i];
    const lat = (Math.floor(i / 26) % 2 === 0 ? 1 : -1) * 4.2;
    pickupCoords.push({
      x: s.x + s.rx * lat,
      z: s.z + s.rz * lat,
      kind: kinds[Math.floor(i / 26) % 3],
    });
  }
  // Holographic turn warning chevrons on sharp corners
  const chevGeo = new THREE.ConeGeometry(0.95, 2.4, 4);
  chevGeo.rotateX(Math.PI / 2);
  const chevMat = new THREE.MeshBasicMaterial({
    color: palette.lampColor,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(chevGeo, chevMat);
  for (let i = 0; i < sampleCount; i += 12) {
    const a = samples[i];
    const b = samples[(i + 12) % sampleCount];
    const cross = a.tx * b.tz - a.tz * b.tx;
    if (Math.abs(cross) > 0.24) {
      const side = cross > 0 ? -1 : 1;
      const m = new THREE.Mesh(chevGeo, chevMat);
      m.position.set(
        a.x + a.rx * side * (ROAD_HALF_WIDTH + 2.2),
        3.6,
        a.z + a.rz * side * (ROAD_HALF_WIDTH + 2.2),
      );
      m.rotation.y = Math.atan2(a.tx, a.tz);
      group.add(m);
    }
  }

  const updateSkyActors = addSkyActors(group, palette.lampColor, disposables);
  const updateGodRays = addGodRays(group, palette, disposables);
  const updateBiomeProps = addBiomeProps(group, textures, trackId, false, samples, rng, disposables);
  const { barrels, pickups } = addBarrelsAndPickups(group, textures, barrelCoords, pickupCoords, disposables);
  scene.add(group);

  const findClosestSample = (x: number, z: number, hintIndex?: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < sampleCount) {
      for (let off = -32; off <= 32; off++) {
        const idx = (hintIndex + off + sampleCount) % sampleCount;
        const s = samples[idx];
        const dSq = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }
    if (bestDistSq > 1600) {
      for (let i = 0; i < sampleCount; i++) {
        const s = samples[i];
        const dSq = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }
    const sample = samples[bestIdx];
    const lateral = (x - sample.x) * sample.rx + (z - sample.z) * sample.rz;
    return { index: bestIdx, sample, lateral, distSq: bestDistSq };
  };

  const getPointAtS = (sVal: number, lateralOffset = 0) => {
    const wrapped = ((sVal % totalLength) + totalLength) % totalLength;
    const idx = Math.floor((wrapped / totalLength) * sampleCount) % sampleCount;
    const samp = samples[idx];
    return {
      x: samp.x + samp.rx * lateralOffset,
      z: samp.z + samp.rz * lateralOffset,
      tx: samp.tx,
      tz: samp.tz,
      yaw: Math.atan2(-samp.tx, -samp.tz),
    };
  };

  return {
    group,
    isOpenWorld: false,
    samples,
    totalLength,
    boostPads,
    ramps,
    obstacles: [],
    barrels,
    pickups,
    gantryLightMats,
    minimapOutline,
    minimapBounds: { minX, maxX, minZ, maxZ },
    sunDirection: palette.sunDir,
    keyLightColor: palette.keyColor,
    keyLightIntensity: palette.keyIntensity,
    hemiSky: palette.hemiSky,
    hemiGround: palette.hemiGround,
    skyEnv,
    update: (time: number) => {
      skyMat.uniforms.uTime.value = time;
      if (oceanMat) oceanMat.uniforms.uTime.value = time;
      updateSkyActors(time);
      updateGodRays(time);
      updateBiomeProps(time);
    },
    findClosestSample,
    getPointAtS,
    dispose: () => {
      scene.remove(skyMesh);
      disposables.forEach((d) => d.dispose());
    },
  };
}
