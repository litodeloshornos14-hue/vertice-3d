import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CINEMATIC_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uStrength: { value: 1.0 },
    uBoost: { value: 0 },
    uShake: { value: 0 },
    uRain: { value: 0 },
    uTint: { value: new THREE.Color(1.0, 0.96, 0.92) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uStrength;
    uniform float uBoost;
    uniform float uShake;
    uniform float uRain;
    uniform vec3 uTint;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 fromCenter = uv - 0.5;
      float dist = length(fromCenter);

      // Dynamic chromatic aberration + subtle radial speed pull
      float ca = (0.0012 + uBoost * 0.0045 + uShake * 0.0055) * uStrength * dist;
      vec2 dir = fromCenter * ca;
      float r = texture2D(tDiffuse, uv + dir).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dir).b;
      vec3 col = vec3(r, g, b);

      // Radial speed blur during nitro boost
      if (uBoost > 0.05 && uStrength > 0.1) {
        vec2 stepV = fromCenter * uBoost * 0.014 * uStrength;
        vec3 acc = col * 0.4;
        acc += texture2D(tDiffuse, uv - stepV).rgb * 0.25;
        acc += texture2D(tDiffuse, uv - stepV * 2.0).rgb * 0.2;
        acc += texture2D(tDiffuse, uv - stepV * 3.0).rgb * 0.15;
        col = mix(col, acc, smoothstep(0.18, 0.72, dist));
      }

      // Subtle screen-edge rain streaks in rain weather
      if (uRain > 0.05 && uStrength > 0.1) {
        float colNoise = hash(vec2(floor(uv.x * 90.0), floor((uv.y + uTime * 0.85) * 18.0)));
        float streak = smoothstep(0.96, 1.0, colNoise) * smoothstep(0.28, 0.68, dist);
        col += vec3(0.45, 0.62, 0.85) * streak * uRain * 0.22;
      }

      // Per-biome cinematic color tint & safe contrast curve on [0..1] range (preserves HDR bloom!)
      col *= mix(vec3(1.0), uTint, 0.55 * uStrength);
      vec3 c01 = clamp(col, 0.0, 1.0);
      vec3 sCurve = c01 * c01 * (3.0 - 2.0 * c01);
      col = mix(col, sCurve + max(col - 1.0, 0.0), 0.16 * uStrength);

      // Soft optical vignette + subtle photographic grain
      float vig = 1.0 - smoothstep(0.46, 0.92, dist) * 0.26 * uStrength;
      col *= vig;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
import {
  CameraMode,
  Difficulty,
  GameMode,
  GameState,
  HudSnapshot,
  KeyAction,
  KeyBindings,
  NeonColorId,
  QualityLevel,
  SaveData,
  SpoilerStyle,
  StandingEntry,
  TrackId,
  UpgradeKey,
  VehicleId,
  WeaponType,
  WeatherId,
} from './types';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_STATS,
  getPaintById,
  loadSave,
  NEON_OPTIONS,
  normalizeKeyBindings,
  RADIO_TRACKS,
  upgradeCost,
  VEHICLE_SPECS,
  writeSave,
} from './garage';
import { soundEngine } from './audio';
import { createRacingTextures, RacingTextures } from './textures';
import { buildCombatCar, CarLivery, CombatCarRig } from './carModels';
import {
  buildWorldTrack,
  OPEN_WORLD_RADIUS,
  setTimeOfDay,
  RacingTrack,
  SkyEnvColors,
  WALL_OFFSET,
} from './track';

const TOTAL_LAPS = 4;
const ELIM_INTERVAL = 26;

interface Racer {
  id: string;
  name: string;
  colorHex: string;
  isPlayer: boolean;
  isBoss: boolean;
  vehicleId: VehicleId | 'convoy';
  rig: CombatCarRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  angularVel: number;
  speed: number;
  steerInput: number;
  steerAngle: number;
  wheelSpin: number;
  hp: number;
  maxHp: number;
  nitro: number;
  rockets: number;
  maxRockets: number;
  mines: number;
  maxMines: number;
  oilSlicks: number;
  maxOilSlicks: number;
  flares: number;
  maxFlares: number;
  rocketCooldown: number;
  gunCooldown: number;
  mineCooldown: number;
  oilCooldown: number;
  flareCooldown: number;
  airstrikeCooldown: number;
  empCooldown: number;
  shieldCooldown: number;
  shieldTimer: number;
  empStunTimer: number;
  oilSpinTimer: number;
  hitFlash: number;
  alive: boolean;
  eliminated: boolean;
  respawnTimer: number;
  lives?: number;
  stuck?: { t: number; x: number; z: number; reverse: number; fails: number };
  invulnTimer: number;
  kills: number;
  finished: boolean;
  finishTime: number;
  airborne: boolean;
  sampleIndex: number;
  lap: number;
  prevS: number;
  totalProgress: number;
  wrongWay: boolean;
  boostTimer: number;
  smokeTimer: number;
  skidTimer: number;
  drifting: boolean;
  boosting: boolean;
  suspensionDip: number;
  trailTimer: number;
  lastAttackerId: string | null;
  aiLaneOffset: number;
  aiLaneTimer: number;
  aiSkill: number;
  aiFireTimer: number;
  aiRocketTimer: number;
  aiMineTimer: number;
  aiTargetId: string | null;
  aiWanderX: number;
  aiWanderZ: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  kind: 'bullet' | 'rocket';
  ownerId: string;
  targetId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  life: number;
}

interface ProximityMine {
  mesh: THREE.Mesh;
  ownerId: string;
  x: number;
  z: number;
  armTimer: number;
  life: number;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
  grow: number;
  bounce: boolean;
}

interface SpriteVfx {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startSize: number;
  endSize: number;
  gravity: number;
  startOpacity: number;
  spin: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

const RIVAL_SPECS: Array<{
  name: string;
  colorHex: string;
  vehicle: VehicleId;
  livery: CarLivery;
  skill: number;
}> = [
  { name: 'Víbora', colorHex: '#0ea5e9', vehicle: 'interceptor', livery: { primary: 0x1e40af, accent: 0x38bdf8, trim: 0xdbeafe, flame: 0x38bdf8 }, skill: 0.96 },
  { name: 'Chacal', colorHex: '#f59e0b', vehicle: 'muscle', livery: { primary: 0x92400e, accent: 0xfbbf24, trim: 0xfef3c7, flame: 0xffa726 }, skill: 0.92 },
  { name: 'Buitre', colorHex: '#10b981', vehicle: 'interceptor', livery: { primary: 0x065f46, accent: 0x34d399, trim: 0xd1fae5, flame: 0x34d399 }, skill: 0.89 },
  { name: 'Escorpión', colorHex: '#e11d48', vehicle: 'muscle', livery: { primary: 0x4c1d24, accent: 0xf43f5e, trim: 0xfecdd3, flame: 0xfb7185 }, skill: 0.87 },
  { name: 'Titán', colorHex: '#a3a3a3', vehicle: 'juggernaut', livery: { primary: 0x262930, accent: 0xe5c158, trim: 0xe5e7eb, flame: 0xf97316 }, skill: 0.84 },
  { name: 'Cuervo', colorHex: '#a855f7', vehicle: 'hypercar', livery: { primary: 0x2e1065, accent: 0xc084fc, trim: 0xf3e8ff, flame: 0xc084fc }, skill: 0.88 },
  { name: 'Puma', colorHex: '#22d3ee', vehicle: 'interceptor', livery: { primary: 0x155e75, accent: 0x22d3ee, trim: 0xcffafe, flame: 0x22d3ee }, skill: 0.9 },
  { name: 'Coyote', colorHex: '#f97316', vehicle: 'muscle', livery: { primary: 0x7c2d12, accent: 0xfb923c, trim: 0xffedd5, flame: 0xf97316 }, skill: 0.86 },
  { name: 'Lince', colorHex: '#84cc16', vehicle: 'hypercar', livery: { primary: 0x365314, accent: 0xa3e635, trim: 0xecfccb, flame: 0x84cc16 }, skill: 0.91 },
  { name: 'Hiena', colorHex: '#84cc16', vehicle: 'buggy', livery: { primary: 0x365314, accent: 0xa3e635, trim: 0xecfccb, flame: 0xa3e635 }, skill: 0.85 },
  { name: 'Kodiak', colorHex: '#fb7185', vehicle: 'juggernaut', livery: { primary: 0x3f2326, accent: 0xfb923c, trim: 0xfde68a, flame: 0xfb923c }, skill: 0.82 },
];

const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _white = new THREE.Color(0xffffff);
const _sootColor = new THREE.Color(0x1b1918);
const _tmpColor = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class AsfaltoRojoEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderScale = 1;
  private perfTime = 0;
  private perfFrames = 0;
  private bloomPass: UnrealBloomPass | null = null;
  private cinematicPass: ShaderPass | null = null;
  private cubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private cubeFrameCounter = 0;

  private textures!: RacingTextures;
  private track!: RacingTrack;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private weatherPoints: THREE.Points | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  // Shared geometries & materials
  private bulletGeo!: THREE.CapsuleGeometry;
  private bulletMat!: THREE.MeshStandardMaterial;
  private laserMat!: THREE.MeshStandardMaterial;
  private rocketGeo!: THREE.ConeGeometry;
  private rocketMat!: THREE.MeshStandardMaterial;
  private mineGeo!: THREE.CylinderGeometry;
  private mineMat!: THREE.MeshStandardMaterial;
  private particleGeo!: THREE.BoxGeometry;
  private chunkGeo!: THREE.BoxGeometry;
  private skidGeo!: THREE.PlaneGeometry;
  private skidMat!: THREE.MeshBasicMaterial;
  private scorchGeo!: THREE.PlaneGeometry;
  private scorchMat!: THREE.MeshBasicMaterial;
  private trailGeo!: THREE.PlaneGeometry;
  private ringGeo!: THREE.TorusGeometry;
  private muzzleLight!: THREE.PointLight;
  private muzzleSprite!: THREE.Sprite;
  private explosionLight!: THREE.PointLight;
  private lockReticle!: THREE.Mesh;
  private lockLaser!: THREE.Line;
  private oilGeo!: THREE.CircleGeometry;
  private oilMat!: THREE.MeshBasicMaterial;
  private bombGeo!: THREE.SphereGeometry;
  private bombMat!: THREE.MeshStandardMaterial;
  private escortDrone!: THREE.Group;

  // Entities
  private racers: Racer[] = [];
  private player!: Racer;
  private boss: Racer | null = null;
  private projectiles: Projectile[] = [];
  private mines: ProximityMine[] = [];
  private oilPuddles: Array<{ mesh: THREE.Mesh; ownerId: string; x: number; z: number; life: number }> = [];
  private airstrikes: Array<{ x: number; z: number; ownerId: string; timer: number; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; bombsDropped: number }> = [];
  private fallingBombs: Array<{ mesh: THREE.Mesh; ownerId: string; x: number; y: number; z: number; vy: number }> = [];
  private particles: DebrisParticle[] = [];
  private sprites: SpriteVfx[] = [];
  private skidMarks: THREE.Mesh[] = [];
  private scorchMarks: THREE.Mesh[] = [];
  private lightTrails: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; maxLife: number }> = [];
  private rings: ShockRing[] = [];

  // State
  private save: SaveData = loadSave();
  private state: GameState = 'TITLE_MENU';
  private mode: GameMode = this.save.mode;
  private trackId: TrackId = this.save.trackId;
  private weather: WeatherId = this.save.weather;
  private difficulty: Difficulty = this.save.difficulty;
  private cameraMode: CameraMode = 'chase';
  private autoFire = false;
  private webglError: string | null = null;

  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private raceTime = 0;
  private elimTimer = ELIM_INTERVAL;
  private convoySpawnTimer = 28;
  private score = 0;
  private earnedCredits = 0;
  private isNewRecord = false;
  private victory = false;
  private banner: string | null = null;
  private bannerTimer = 0;
  private killFeed: string | null = null;
  private killFeedTimer = 0;
  private damageFlash = 0;
  private damageAngle: number | null = null;
  private lockedTargetName: string | null = null;
  private lockedTarget: Racer | null = null;
  private manualTargetId: string | null = null;
  private zoneRadius = OPEN_WORLD_RADIUS;
  private zoneMesh: THREE.Mesh | null = null;
  private incomingMissile = false;
  private lightningTimer = 7;
  private lightningFlash = 0;
  private overdrive = 0;
  private overdriveTimer = 0;
  private droneTimer = 0;
  private droneFireTimer = 0;
  private combo = 1;
  private comboTimer = 0;
  private streak = 0;
  private hitmarker = 0;
  private hitmarkerCrit = false;
  private bossWave = 1;
  private quality: QualityLevel = this.save.quality ?? 'high';
  private photoMode = false;
  private nemesisId: string | null = null;
  private eventTimer = 18;
  private activeEvent: { mesh: THREE.Group; x: number; z: number; label: string; life: number } | null = null;

  // Juice
  private elapsedTime = 0;
  private slowMoTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private muzzleLightTimer = 0;
  private explosionLightTimer = 0;
  private hudAccum = 0;
  private lastTimestamp = 0;
  private frameId = 0;
  private disposed = false;

  // Input
  private keys = new Set<string>();
  private keyBindings: KeyBindings = normalizeKeyBindings(this.save.keyBindings);
  private pointerFiring = false;
  private touchAccel = false;
  private touchBrake = false;
  private touchSteer = 0;
  private touchBoost = false;
  private touchDrift = false;
  private touchFire = false;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    soundEngine.setMuted(this.save.muted);
    soundEngine.setMusicMuted(Boolean(this.save.musicMuted));
    soundEngine.setVoiceMuted(Boolean(this.save.voiceMuted));
    soundEngine.setRadioTrack(this.save.radioTrack ?? 0);

    try {
      this.initThree();
      this.applyQuality(this.quality);
      this.rebuildWorld(true);
      this.bindEvents();
      this.emitHud();
      this.lastTimestamp = performance.now();
      this.tick(this.lastTimestamp);
    } catch (err) {
      this.webglError =
        err instanceof Error
          ? err.message
          : 'No se pudo inicializar el motor gráfico 3D.';
      this.emitHud();
    }
  }

  private initThree() {
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.4, 1450);

    this.hemiLight = new THREE.HemisphereLight(0x9fb8e0, 0x6b3b24, 1.15);
    this.hemiLight.position.set(0, 90, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffcb8c, 2.9);
    this.keyLight.position.set(-70, 58, -55);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.radius = 2.6;
    const sd = 52;
    this.keyLight.shadow.camera.left = -sd;
    this.keyLight.shadow.camera.right = sd;
    this.keyLight.shadow.camera.top = sd;
    this.keyLight.shadow.camera.bottom = -sd;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 200;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.035;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rim = new THREE.DirectionalLight(0x6c9be8, 0.9);
    rim.position.set(80, 35, 90);
    this.scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createRacingTextures(maxAniso);

    this.bulletGeo = new THREE.CapsuleGeometry(0.11, 0.95, 3, 6);
    this.bulletGeo.rotateX(Math.PI / 2);
    this.bulletMat = new THREE.MeshStandardMaterial({
      color: 0xffeba8,
      emissive: 0xffa629,
      emissiveIntensity: 3.0,
      toneMapped: false,
    });
    this.laserMat = new THREE.MeshStandardMaterial({
      color: 0x93e5ff,
      emissive: 0x22d3ee,
      emissiveIntensity: 3.8,
      toneMapped: false,
    });
    this.rocketGeo = new THREE.ConeGeometry(0.26, 1.5, 8);
    this.rocketGeo.rotateX(-Math.PI / 2);
    this.rocketMat = new THREE.MeshStandardMaterial({
      color: 0xff7043,
      emissive: 0xff4518,
      emissiveIntensity: 3.1,
      toneMapped: false,
    });
    this.mineGeo = new THREE.CylinderGeometry(0.75, 0.85, 0.36, 10);
    this.mineMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 2.2,
      toneMapped: false,
    });
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.chunkGeo = new THREE.BoxGeometry(0.95, 0.25, 1.15);
    this.skidGeo = new THREE.PlaneGeometry(0.42, 1.35);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({
      color: 0x0c0d10,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.scorchGeo = new THREE.PlaneGeometry(6.4, 6.4);
    this.scorchGeo.rotateX(-Math.PI / 2);
    this.scorchMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      color: 0x070709,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.trailGeo = new THREE.PlaneGeometry(0.18, 1.65);
    this.trailGeo.rotateX(-Math.PI / 2);
    this.ringGeo = new THREE.TorusGeometry(1, 0.09, 8, 36);
    this.ringGeo.rotateX(Math.PI / 2);

    this.lockReticle = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.14, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.lockReticle.rotation.x = Math.PI / 2;
    this.lockReticle.visible = false;
    this.scene.add(this.lockReticle);

    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.lockLaser = new THREE.Line(
      laserGeo,
      new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.lockLaser.visible = false;
    this.lockLaser.frustumCulled = false;
    this.scene.add(this.lockLaser);

    this.oilGeo = new THREE.CircleGeometry(2.8, 18);
    this.oilGeo.rotateX(-Math.PI / 2);
    this.oilMat = new THREE.MeshBasicMaterial({
      color: 0x0b0f17,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.bombGeo = new THREE.SphereGeometry(0.65, 10, 8);
    this.bombMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xff5a1f,
      emissiveIntensity: 2.2,
      toneMapped: false,
    });

    this.escortDrone = new THREE.Group();
    const dHull = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.34, 1.35),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.32,
      }),
    );
    const dCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x38bdf8,
        emissiveIntensity: 2.0,
        toneMapped: false,
      }),
    );
    dCore.position.set(0, 0.08, 0.15);
    const dGun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.25 }),
    );
    dGun.rotation.x = Math.PI / 2;
    dGun.position.set(0, -0.22, -0.45);
    const rotorMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.7 });
    const rotorGeo = new THREE.BoxGeometry(0.85, 0.04, 0.12);
    const podGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.18, 8);
    [-0.78, 0.78].forEach((sideX, idx) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.1, 0.14), dHull.material);
      arm.position.set(sideX * 0.6, 0.05, 0);
      const pod = new THREE.Mesh(podGeo, dHull.material);
      pod.position.set(sideX, 0.08, 0);
      const blade = new THREE.Mesh(rotorGeo, rotorMat);
      blade.position.set(sideX, 0.22, 0);
      blade.name = `droneRotor${idx}`;
      this.escortDrone.add(arm, pod, blade);
    });
    this.escortDrone.add(dHull, dCore, dGun);
    this.escortDrone.visible = false;
    this.scene.add(this.escortDrone);

    this.muzzleLight = new THREE.PointLight(0xffcb66, 0, 16, 2);
    this.scene.add(this.muzzleLight);
    this.muzzleSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.fireSprite,
        color: 0xffe49e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.muzzleSprite.scale.set(2.2, 2.2, 1);
    this.scene.add(this.muzzleSprite);
    this.explosionLight = new THREE.PointLight(0xff7722, 0, 54, 1.35);
    this.scene.add(this.explosionLight);

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.3, 0.97);
      this.composer.addPass(this.bloomPass);
      this.cinematicPass = new ShaderPass(CINEMATIC_SHADER);
      this.composer.addPass(this.cinematicPass);
      this.composer.addPass(new OutputPass());

      this.cubeRT = new THREE.WebGLCubeRenderTarget(128, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      this.cubeCamera = new THREE.CubeCamera(0.6, 360, this.cubeRT);
      this.scene.add(this.cubeCamera);
    }
  }

  private bakeSkyEnvironment(skyEnv: SkyEnvColors) {
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(20, 16, 12);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(skyEnv.zenith).multiplyScalar(skyEnv.isNight ? 1.8 : 1.35) },
        uMid: { value: new THREE.Color(skyEnv.mid).multiplyScalar(skyEnv.isNight ? 1.6 : 1.25) },
        uHorizon: { value: new THREE.Color(skyEnv.horizon).multiplyScalar(skyEnv.isNight ? 1.5 : 1.4) },
        uGround: { value: new THREE.Color(skyEnv.ground).multiplyScalar(0.65) },
      },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uZenith, uMid, uHorizon, uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y > 0.0
            ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.35, y)), uZenith, smoothstep(0.3, 0.9, y))
            : mix(uHorizon, uGround, smoothstep(0.0, -0.45, y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // Bright overhead sun/city softbox strip for crisp metallic clearcoat reflections
    const sunPanelGeo = new THREE.PlaneGeometry(14, 5);
    const sunPanelMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(skyEnv.sunColor).multiplyScalar(skyEnv.isNight ? 2.4 : 3.2),
      side: THREE.DoubleSide,
    });
    const sunPanel = new THREE.Mesh(sunPanelGeo, sunPanelMat);
    sunPanel.position.set(-8, 10, -8);
    sunPanel.lookAt(0, 0, 0);
    envScene.add(sunPanel);

    const rimPanel = new THREE.Mesh(
      sunPanelGeo,
      new THREE.MeshBasicMaterial({
        color: skyEnv.isNight ? 0x38bdf8 : 0xffffff,
        side: THREE.DoubleSide,
      }),
    );
    rimPanel.position.set(10, 6, 8);
    rimPanel.lookAt(0, 0, 0);
    envScene.add(rimPanel);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const nextRT = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    if (this.envRT) this.envRT.dispose();
    this.envRT = nextRT;
    this.scene.environment = nextRT.texture;

    domeGeo.dispose();
    domeMat.dispose();
    sunPanelGeo.dispose();
    sunPanelMat.dispose();
    (rimPanel.material as THREE.Material).dispose();
  }

  private rebuildWorld(isDemo: boolean) {
    this.clearEffects();
    if (this.track) {
      this.scene.remove(this.track.group);
      this.track.dispose();
    }
    this.rebuildWeather(null);

    const openWorld = this.mode === 'openworld';
    this.track = buildWorldTrack(this.scene, this.textures, this.trackId, this.weather, openWorld);
    this.bakeSkyEnvironment(this.track.skyEnv);
    this.keyLight.color.setHex(this.track.keyLightColor);
    this.keyLight.intensity = this.track.keyLightIntensity;
    this.hemiLight.color.setHex(this.track.hemiSky);
    this.hemiLight.groundColor.setHex(this.track.hemiGround);

    this.rebuildWeather(this.weather === 'clear' ? null : this.weather);
    soundEngine.setEnvironment(this.trackId, this.weather);
    soundEngine.setVehicleProfile(this.save.selectedVehicle);
    this.spawnGridRacers(isDemo);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private rebuildWeather(kind: WeatherId | null) {
    if (this.weatherPoints) {
      this.scene.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
    }
    if (!kind || kind === 'clear') return;

    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 28;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: kind === 'rain' ? 0xc0e4ff : 0xe5aa70,
      size: kind === 'rain' ? 0.32 : 0.65,
      transparent: true,
      opacity: kind === 'rain' ? 0.58 : 0.42,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherPoints.frustumCulled = false;
    this.scene.add(this.weatherPoints);
  }

  private spawnGridRacers(isDemo: boolean) {
    this.racers.forEach((r) => {
      this.scene.remove(r.rig.root);
      r.rig.dispose();
    });
    this.racers = [];
    this.boss = null;

    const pSpec = VEHICLE_SPECS[this.save.selectedVehicle];
    const pPaint = getPaintById(this.save.selectedPaint);
    const pMaxHp = pSpec.maxHp + this.save.upgrades.armor * 28;
    const diffMult = this.difficulty === 'chaos' ? 1.25 : this.difficulty === 'hard' ? 1.12 : 1.0;

    const aiCount = this.mode === 'openworld' ? 11 : 5;
    const specs: Array<{
      id: string;
      name: string;
      colorHex: string;
      isPlayer: boolean;
      vehicle: VehicleId;
      livery: CarLivery;
      skill: number;
    }> = [
      {
        id: 'player',
        name: 'Tú',
        colorHex: pPaint.swatchHex,
        isPlayer: true,
        vehicle: this.save.selectedVehicle,
        livery: { primary: pPaint.primary, accent: pPaint.accent, trim: pPaint.trim, flame: pPaint.flame },
        skill: 1,
      },
      ...RIVAL_SPECS.slice(0, aiCount).map((s, idx) => ({
        id: `ai_${idx}`,
        name: s.name,
        colorHex: s.colorHex,
        isPlayer: false,
        vehicle: s.vehicle,
        livery: s.livery,
        skill: s.skill * (this.difficulty === 'chaos' ? 1.07 : this.difficulty === 'hard' ? 1.03 : 0.98),
      })),
    ];

    specs.forEach((sp, i) => {
      const neonOpt = sp.isPlayer
        ? NEON_OPTIONS.find((n) => n.id === (this.save.selectedNeon ?? 'auto'))
        : undefined;
      const rig = buildCombatCar(
        sp.livery,
        this.textures.contactShadow,
        this.textures.headlightBeam,
        sp.vehicle,
        {
          carbonAlbedo: this.textures.carbonAlbedo,
          carbonNormal: this.textures.carbonNormal,
          tireTreadNormal: this.textures.tireTreadNormal,
        },
        sp.isPlayer
          ? {
              spoiler: this.save.selectedSpoiler ?? 'gt',
              neonColor: neonOpt ? neonOpt.color : null,
              weapon: this.save.selectedWeapon,
            }
          : undefined,
      );
      const beamOpacity = this.trackId === 'night' ? 0.38 : this.weather !== 'clear' ? 0.28 : 0.12;
      rig.headlightBeams.forEach((b) => {
        (b.material as THREE.MeshBasicMaterial).opacity = beamOpacity;
      });
      let x = 0;
      let z = 0;
      let yaw = 0;
      let sampleIdx = 0;
      let prevS = 0;
      let totalProg = 0;

      if (this.track.isOpenWorld) {
        const ang = (i / specs.length) * Math.PI * 2;
        const rad = i === 0 ? 0 : 72 + (i % 2) * 58;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
        yaw = ang + Math.PI / 2;
      } else {
        const row = Math.floor((specs.length - 1 - i) / 2);
        const col = (i % 2 === 0 ? -1 : 1) * 3.4;
        const startS = this.track.totalLength - 8 - row * 9.5;
        const p = this.track.getPointAtS(startS, col);
        const closest = this.track.findClosestSample(p.x, p.z);
        x = p.x;
        z = p.z;
        yaw = p.yaw;
        sampleIdx = closest.index;
        prevS = closest.sample.s;
        totalProg = -row * 9.5 - 8;
      }

      rig.root.position.set(x, 0, z);
      rig.root.rotation.y = yaw;
      (rig.underglowMesh.material as THREE.MeshBasicMaterial).opacity =
        this.trackId === 'night' ? 0.56 : this.weather === 'rain' ? 0.4 : 0.2;
      this.scene.add(rig.root);

      const baseHp = sp.isPlayer ? pMaxHp : VEHICLE_SPECS[sp.vehicle].maxHp * 0.95 * diffMult;
      const r: Racer = {
        id: sp.id,
        name: sp.name,
        colorHex: sp.colorHex,
        isPlayer: sp.isPlayer,
        isBoss: false,
        vehicleId: sp.vehicle,
        rig,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw,
        angularVel: 0,
        speed: isDemo ? 24 + Math.random() * 6 : 0,
        steerInput: 0,
        steerAngle: 0,
        wheelSpin: 0,
        hp: baseHp,
        maxHp: baseHp,
        nitro: 100,
        rockets: 4,
        maxRockets: 6,
        mines: 3,
        maxMines: 5,
        oilSlicks: 3,
        maxOilSlicks: 5,
        flares: 3,
        maxFlares: 5,
        rocketCooldown: 0,
        gunCooldown: 0,
        mineCooldown: 0,
        oilCooldown: 0,
        flareCooldown: 0,
        airstrikeCooldown: 0,
        empCooldown: 0,
        shieldCooldown: 0,
        shieldTimer: 0,
        empStunTimer: 0,
        oilSpinTimer: 0,
        hitFlash: 0,
        alive: true,
        eliminated: false,
        respawnTimer: 0,
        invulnTimer: 0,
        kills: 0,
        finished: false,
        finishTime: 0,
        airborne: false,
        sampleIndex: sampleIdx,
        lap: this.track.isOpenWorld ? 0 : -1,
        prevS,
        totalProgress: totalProg,
        wrongWay: false,
        boostTimer: 0,
        smokeTimer: 0,
        skidTimer: 0,
        drifting: false,
        boosting: false,
        suspensionDip: 0,
        trailTimer: 0,
        lastAttackerId: null,
        aiLaneOffset: (Math.random() - 0.5) * 8,
        aiLaneTimer: 2 + Math.random() * 3,
        aiSkill: sp.skill,
        aiFireTimer: 0.7 + Math.random() * 1.2,
        aiRocketTimer: 4 + Math.random() * 5,
        aiMineTimer: 6 + Math.random() * 6,
        aiTargetId: null,
        aiWanderX: (Math.random() - 0.5) * (OPEN_WORLD_RADIUS * 1.4),
        aiWanderZ: (Math.random() - 0.5) * (OPEN_WORLD_RADIUS * 1.4),
      };
      this.racers.push(r);
      if (sp.isPlayer) this.player = r;
    });
  }

  private spawnConvoyBoss() {
    if (this.boss && this.boss.alive) return;
    const bossLivery: CarLivery = {
      primary: 0x1c1917,
      accent: 0xb91c1c,
      trim: 0xf59e0b,
      flame: 0xff5a1f,
    };
    const rig = buildCombatCar(
      bossLivery,
      this.textures.contactShadow,
      this.textures.headlightBeam,
      'convoy',
      {
        carbonAlbedo: this.textures.carbonAlbedo,
        carbonNormal: this.textures.carbonNormal,
        tireTreadNormal: this.textures.tireTreadNormal,
      },
    );
    const a = Math.random() * Math.PI * 2;
    const bx = Math.cos(a) * 92;
    const bz = Math.sin(a) * 92;
    const yaw = a + Math.PI / 2;
    rig.root.position.set(bx, 0, bz);
    rig.root.rotation.y = yaw;
    this.scene.add(rig.root);

    const bossHp = 760 * (this.difficulty === 'chaos' ? 1.35 : this.difficulty === 'hard' ? 1.18 : 1);
    const bossRacer: Racer = {
      id: 'boss_convoy',
      name: 'Convoy Acorazado',
      colorHex: '#ef4444',
      isPlayer: false,
      isBoss: true,
      vehicleId: 'convoy',
      rig,
      x: bx,
      y: 0,
      z: bz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw,
      angularVel: 0,
      speed: 18,
      steerInput: 0,
      steerAngle: 0,
      wheelSpin: 0,
      hp: bossHp,
      maxHp: bossHp,
      nitro: 100,
      rockets: 99,
      maxRockets: 99,
      mines: 0,
      maxMines: 0,
      oilSlicks: 0,
      maxOilSlicks: 0,
      flares: 0,
      maxFlares: 0,
      rocketCooldown: 0,
      gunCooldown: 0,
      mineCooldown: 0,
      oilCooldown: 0,
      flareCooldown: 0,
      airstrikeCooldown: 0,
      empCooldown: 0,
      shieldCooldown: 0,
      shieldTimer: 0,
      empStunTimer: 0,
      oilSpinTimer: 0,
      hitFlash: 0,
      alive: true,
      eliminated: false,
      respawnTimer: 0,
      invulnTimer: 0,
      kills: 0,
      finished: false,
      finishTime: 0,
      airborne: false,
      sampleIndex: 0,
      lap: 0,
      prevS: 0,
      totalProgress: 0,
      wrongWay: false,
      boostTimer: 0,
      smokeTimer: 0,
      skidTimer: 0,
      drifting: false,
      boosting: false,
      suspensionDip: 0,
      trailTimer: 0,
      lastAttackerId: null,
      aiLaneOffset: 0,
      aiLaneTimer: 4,
      aiSkill: 0.78,
      aiFireTimer: 0.5,
      aiRocketTimer: 3.5,
      aiMineTimer: 99,
      aiTargetId: null,
      aiWanderX: 0,
      aiWanderZ: 0,
    };
    const waveMult = 1 + (this.bossWave - 1) * 0.28;
    bossRacer.maxHp = Math.round(bossHp * waveMult);
    bossRacer.hp = bossRacer.maxHp;
    bossRacer.name = this.bossWave > 1 ? `Convoy Mk.${this.bossWave}` : 'Convoy Acorazado';
    (rig.underglowMesh.material as THREE.MeshBasicMaterial).opacity =
      this.trackId === 'night' ? 0.6 : 0.26;
    this.racers.push(bossRacer);
    this.boss = bossRacer;
    soundEngine.playAlarm();
    soundEngine.speak(this.bossWave > 1 ? `Convoy nivel ${this.bossWave} detectado` : 'Convoy acorazado detectado');
    this.showBanner(`¡${bossRacer.name} en la zona!`, 3.0);
  }

  // ===== Event Listeners =====
  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.resolution.set(w, h);
  };

  private isArrowBoundElsewhere(arrowCode: string): boolean {
    return (Object.values(this.keyBindings) as string[]).includes(arrowCode);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return;
    }
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);

    const kb = this.keyBindings;
    if (this.state === 'PLAYING') {
      if (code === kb.rocket || (kb.rocket === 'KeyE' && code === 'KeyX')) this.fireRocket(this.player);
      else if (code === kb.mine || (kb.mine === 'KeyQ' && code === 'Digit1')) this.dropMine(this.player);
      else if (code === kb.emp || (kb.emp === 'KeyV' && code === 'Digit2')) this.triggerEmp(this.player);
      else if (code === kb.shield || (kb.shield === 'KeyB' && code === 'Digit3')) this.activateShield(this.player);
      else if (code === kb.oil || (kb.oil === 'KeyG' && code === 'Digit4')) this.dropOil(this.player);
      else if (code === kb.airstrike || (kb.airstrike === 'KeyT' && code === 'Digit5')) this.callAirstrike(this.player);
      else if (code === kb.flares || (kb.flares === 'KeyU' && code === 'Digit7')) this.popFlares(this.player);
      else if (code === kb.camera) this.toggleCameraMode();
      else if (code === 'Tab') this.toggleAutoFire();
      else if (code === 'KeyM') this.toggleMute();
      else if (code === 'KeyN') this.toggleMusic();
      else if (code === 'KeyJ') this.nextRadioTrack();
      else if (code === 'KeyK') this.togglePhotoMode();
      else if (code === 'KeyL') this.toggleVoice();
      else if (code === kb.pause || code === 'Escape') this.togglePause();
      else if (code === kb.target) this.cycleTarget();
    } else if (this.state === 'PAUSED') {
      if (code === kb.pause || code === 'Escape') this.togglePause();
      else if (code === 'KeyJ') this.nextRadioTrack();
    } else if (this.state === 'TITLE_MENU') {
      if (code === 'Enter') this.startGame();
      else if (code === 'KeyJ') this.nextRadioTrack();
    } else if (this.state === 'GAME_OVER') {
      if (code === 'Enter') this.startGame();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private handlePointerDown = (e: PointerEvent) => {
    soundEngine.unlock();
    if (this.state !== 'PLAYING') return;
    if (e.button === 2) this.fireRocket(this.player);
    else if (e.button === 0) this.pointerFiring = true;
  };
  private handlePointerUp = () => { this.pointerFiring = false; };
  private handleContextMenu = (e: MouseEvent) => e.preventDefault();
  private handleBlur = () => {
    this.keys.clear();
    this.pointerFiring = false;
    if (this.state === 'PLAYING') this.togglePause();
  };

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointerup', this.handlePointerUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  // ===== Public Control API =====
  public setMode(mode: GameMode) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.mode = mode;
    this.save.mode = mode;
    writeSave(this.save);
    if (this.state === 'TITLE_MENU') this.rebuildWorld(true);
    this.emitHud();
  }

  public setTrack(trackId: TrackId) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.trackId = trackId;
    this.save.trackId = trackId;
    writeSave(this.save);
    if (this.state === 'TITLE_MENU' || this.state === 'GARAGE') this.rebuildWorld(true);
    this.emitHud();
  }

  public setWeather(weather: WeatherId) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.weather = weather;
    this.save.weather = weather;
    writeSave(this.save);
    if (this.state === 'TITLE_MENU' || this.state === 'GARAGE') this.rebuildWorld(true);
    this.emitHud();
  }

  public setDifficulty(diff: Difficulty) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.difficulty = diff;
    this.save.difficulty = diff;
    writeSave(this.save);
    this.emitHud();
  }

  public openGarage() {
    soundEngine.unlock();
    soundEngine.playUi();
    this.state = 'GARAGE';
    this.emitHud();
  }

  public closeGarage() {
    soundEngine.unlock();
    soundEngine.playUi();
    this.state = 'TITLE_MENU';
    this.emitHud();
  }

  public selectOrBuyVehicle(id: VehicleId) {
    soundEngine.unlock();
    const spec = VEHICLE_SPECS[id];
    if (this.save.unlockedVehicles.includes(id)) {
      this.save.selectedVehicle = id;
      soundEngine.playUi();
    } else if (this.save.credits >= spec.cost) {
      this.save.credits -= spec.cost;
      this.save.unlockedVehicles.push(id);
      this.save.selectedVehicle = id;
      soundEngine.playPickup();
    } else {
      soundEngine.playImpact(0.4);
      return;
    }
    writeSave(this.save);
    this.spawnGridRacers(true);
    this.emitHud();
  }

  public selectPaint(paintId: string) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.save.selectedPaint = paintId;
    writeSave(this.save);
    this.spawnGridRacers(true);
    this.emitHud();
  }

  public selectSpoiler(style: SpoilerStyle) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.save.selectedSpoiler = style;
    writeSave(this.save);
    if (this.state === 'GARAGE' || this.state === 'TITLE_MENU') {
      this.spawnGridRacers(true);
    }
    this.emitHud();
  }

  public selectNeon(neon: NeonColorId) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.save.selectedNeon = neon;
    writeSave(this.save);
    if (this.state === 'GARAGE' || this.state === 'TITLE_MENU') {
      this.spawnGridRacers(true);
    }
    this.emitHud();
  }

  public selectWeapon(weapon: WeaponType) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.save.selectedWeapon = weapon;
    writeSave(this.save);
    if (this.state === 'GARAGE' || this.state === 'TITLE_MENU') this.spawnGridRacers(true);
    this.emitHud();
  }

  public nextRadioTrack() {
    soundEngine.unlock();
    const idx = soundEngine.nextRadioTrack();
    this.save.radioTrack = idx;
    writeSave(this.save);
    if (this.state === 'PLAYING') {
      this.showKillFeed(`Radio: ${RADIO_TRACKS[idx] ?? RADIO_TRACKS[0]}`);
    }
    this.emitHud();
  }

  public buyUpgrade(key: UpgradeKey) {
    soundEngine.unlock();
    const lvl = this.save.upgrades[key];
    if (lvl >= 5) return;
    const cost = upgradeCost(key, lvl);
    if (this.save.credits < cost) {
      soundEngine.playImpact(0.4);
      return;
    }
    this.save.credits -= cost;
    this.save.upgrades[key] = lvl + 1;
    writeSave(this.save);
    soundEngine.playPickup();
    this.emitHud();
  }

  public startGame() {
    this.manualTargetId = null;
    soundEngine.unlock();
    soundEngine.playUi();
    const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
    this.weather = pick(['clear', 'clear', 'rain', 'sandstorm'] as const);
    setTimeOfDay(pick(['dawn', 'day', 'sunset', 'night'] as const));
    this.zoneRadius = OPEN_WORLD_RADIUS;
    this.rebuildWorld(false);
    this.raceTime = 0;
    this.elimTimer = ELIM_INTERVAL;
    this.convoySpawnTimer = 0;
    this.score = 0;
    this.earnedCredits = 0;
    this.isNewRecord = false;
    this.victory = false;
    this.banner = null;
    this.bannerTimer = 0;
    this.killFeed = null;
    this.killFeedTimer = 0;
    this.damageFlash = 0;
    this.damageAngle = null;
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;

    soundEngine.setVehicleProfile(this.save.selectedVehicle);
    soundEngine.setEnvironment(this.trackId, this.weather);
    soundEngine.setMusicActive(true);
    soundEngine.setCinematicFilter(false);
    this.incomingMissile = false;
    this.lockedTarget = null;
    this.lightningTimer = 6 + Math.random() * 6;
    this.lightningFlash = 0;
    this.overdrive = 0;
    this.overdriveTimer = 0;
    this.droneTimer = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.streak = 0;
    this.hitmarker = 0;
    this.hitmarkerCrit = false;
    this.bossWave = 1;
    this.photoMode = false;
    this.nemesisId = null;
    this.eventTimer = 18;
    this.clearActiveEvent();

    this.countdownTimer = 3.0;
    this.lastCountdownInt = 4;
    this.state = 'COUNTDOWN';
    this.setGantryColor(0xe63535, 2.2);
    this.emitHud();
  }

  public returnToTitle() {
    soundEngine.unlock();
    soundEngine.playUi();
    soundEngine.setEngineState(0, false, false);
    soundEngine.setMusicActive(false);
    soundEngine.setCinematicFilter(false);
    this.incomingMissile = false;
    this.lockedTarget = null;
    this.state = 'TITLE_MENU';
    this.rebuildWorld(true);
    this.emitHud();
  }

  public togglePause() {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.keys.clear();
      this.pointerFiring = false;
      soundEngine.setEngineState(0, false, false);
      soundEngine.setCinematicFilter(true);
      this.emitHud();
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      soundEngine.setCinematicFilter(false);
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public toggleCameraMode() {
    soundEngine.unlock();
    soundEngine.playUi();
    this.cameraMode = this.cameraMode === 'chase' ? 'low' : this.cameraMode === 'low' ? 'wide' : 'chase';
    this.emitHud();
  }

  public toggleAutoFire() {
    soundEngine.unlock();
    soundEngine.playUi();
    this.autoFire = !this.autoFire;
    this.emitHud();
  }

  public toggleMute() {
    soundEngine.unlock();
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    this.save.muted = next;
    writeSave(this.save);
    this.emitHud();
  }

  public toggleMusic() {
    soundEngine.unlock();
    const next = !soundEngine.isMusicMuted();
    soundEngine.setMusicMuted(next);
    this.save.musicMuted = next;
    writeSave(this.save);
    this.emitHud();
  }

  public toggleVoice() {
    soundEngine.unlock();
    const next = !soundEngine.isVoiceMuted();
    soundEngine.setVoiceMuted(next);
    this.save.voiceMuted = next;
    writeSave(this.save);
    this.emitHud();
  }

  public togglePhotoMode() {
    if (this.state !== 'PLAYING') return;
    soundEngine.unlock();
    soundEngine.playUi();
    this.photoMode = !this.photoMode;
    this.emitHud();
  }

  public setQuality(q: QualityLevel) {
    soundEngine.unlock();
    soundEngine.playUi();
    this.quality = q;
    this.save.quality = q;
    writeSave(this.save);
    this.applyQuality(q);
    this.emitHud();
  }

  public setKeyBinding(action: KeyAction, code: string) {
    soundEngine.unlock();
    soundEngine.playUi();
    const prevCode = this.keyBindings[action];
    if (prevCode === code) return;
    const conflict = (Object.keys(this.keyBindings) as KeyAction[]).find(
      (k) => k !== action && this.keyBindings[k] === code,
    );
    if (conflict) {
      this.keyBindings[conflict] = prevCode;
    }
    this.keyBindings[action] = code;
    this.save.keyBindings = { ...this.keyBindings };
    writeSave(this.save);
    this.emitHud();
  }

  public resetKeyBindings() {
    soundEngine.unlock();
    soundEngine.playUi();
    this.keyBindings = { ...DEFAULT_KEY_BINDINGS };
    this.save.keyBindings = { ...this.keyBindings };
    writeSave(this.save);
    this.emitHud();
  }

  private applyResolution() {
    const cap = this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.35 : 2;
    const ratio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cap) * this.renderScale;
    this.renderer.setPixelRatio(ratio);
    this.composer?.setPixelRatio(ratio);
  }

  private trackPerformance(rawDt: number) {
    if (this.isSoftwareGl || this.photoMode || this.state !== 'PLAYING') return;
    this.perfTime += rawDt;
    this.perfFrames++;
    if (this.perfTime < 3) return;
    if (this.perfFrames / this.perfTime < 42 && this.renderScale > 0.7) {
      this.renderScale = Math.max(0.7, this.renderScale - 0.15);
      this.applyResolution();
    }
    this.perfTime = 0;
    this.perfFrames = 0;
  }

  private applyQuality(q: QualityLevel) {
    if (!this.renderer) return;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const targetShadowSize = q === 'high' ? 4096 : 2048;
    if (this.keyLight && this.keyLight.shadow.mapSize.x !== targetShadowSize) {
      this.keyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    if (q === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      if (this.bloomPass) this.bloomPass.strength = 0;
      if (this.cinematicPass) this.cinematicPass.uniforms.uStrength.value = 0;
    } else if (q === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.35));
      this.renderer.shadowMap.enabled = true;
      if (this.bloomPass) this.bloomPass.strength = 0.12;
      if (this.cinematicPass) this.cinematicPass.uniforms.uStrength.value = 0.45;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      if (this.bloomPass) this.bloomPass.strength = 0.18;
      if (this.cinematicPass) this.cinematicPass.uniforms.uStrength.value = 1.0;
    }
    if (this.player) {
      const liveEnv = q === 'high' && this.cubeRT ? this.cubeRT.texture : null;
      this.player.rig.bodyMaterials.forEach((m) => {
        m.envMap = liveEnv;
        m.needsUpdate = true;
      });
    }
    this.renderScale = 1;
    this.applyResolution();
    this.renderer.shadowMap.needsUpdate = true;
  }

  public triggerRocket() { soundEngine.unlock(); if (this.state === 'PLAYING') this.fireRocket(this.player); }
  public triggerMine() { soundEngine.unlock(); if (this.state === 'PLAYING') this.dropMine(this.player); }
  public triggerEmpAction() { soundEngine.unlock(); if (this.state === 'PLAYING') this.triggerEmp(this.player); }
  public triggerShieldAction() { soundEngine.unlock(); if (this.state === 'PLAYING') this.activateShield(this.player); }
  public triggerOil() { soundEngine.unlock(); if (this.state === 'PLAYING') this.dropOil(this.player); }
  public triggerAirstrike() { soundEngine.unlock(); if (this.state === 'PLAYING') this.callAirstrike(this.player); }
  public triggerFlares() { soundEngine.unlock(); if (this.state === 'PLAYING') this.popFlares(this.player); }
  public setTouchControls(ctrl: {
    accel?: boolean;
    brake?: boolean;
    steer?: number;
    boost?: boolean;
    drift?: boolean;
    fire?: boolean;
  }) {
    if (ctrl.accel !== undefined) this.touchAccel = ctrl.accel;
    if (ctrl.brake !== undefined) this.touchBrake = ctrl.brake;
    if (ctrl.steer !== undefined) this.touchSteer = ctrl.steer;
    if (ctrl.boost !== undefined) this.touchBoost = ctrl.boost;
    if (ctrl.drift !== undefined) this.touchDrift = ctrl.drift;
    if (ctrl.fire !== undefined) this.touchFire = ctrl.fire;
  }

  private setGantryColor(hex: number, intensity: number) {
    this.track.gantryLightMats.forEach((m) => {
      m.emissive.setHex(hex);
      m.emissiveIntensity = intensity;
    });
  }

  private showBanner(text: string, dur = 2.0) { this.banner = text; this.bannerTimer = dur; }
  private showKillFeed(text: string) { this.killFeed = text; this.killFeedTimer = 2.6; }

  private clearEffects() {
    this.projectiles.forEach((p) => this.scene.remove(p.mesh));
    this.projectiles = [];
    this.mines.forEach((m) => this.scene.remove(m.mesh));
    this.mines = [];
    this.oilPuddles.forEach((o) => this.scene.remove(o.mesh));
    this.oilPuddles = [];
    this.airstrikes.forEach((a) => { this.scene.remove(a.ring); a.ringMat.dispose(); });
    this.airstrikes = [];
    this.fallingBombs.forEach((b) => this.scene.remove(b.mesh));
    this.fallingBombs = [];
    this.particles.forEach((pt) => { this.scene.remove(pt.mesh); pt.mat.dispose(); });
    this.particles = [];
    this.sprites.forEach((s) => { this.scene.remove(s.sprite); s.mat.dispose(); });
    this.sprites = [];
    this.skidMarks.forEach((sk) => this.scene.remove(sk));
    this.skidMarks = [];
    this.scorchMarks.forEach((sc) => this.scene.remove(sc));
    this.scorchMarks = [];
    this.lightTrails.forEach((lt) => { this.scene.remove(lt.mesh); lt.mat.dispose(); });
    this.lightTrails = [];
    this.rings.forEach((r) => { this.scene.remove(r.mesh); r.mat.dispose(); });
    this.rings = [];
    if (this.lockReticle) this.lockReticle.visible = false;
    if (this.lockLaser) this.lockLaser.visible = false;
    if (this.escortDrone) this.escortDrone.visible = false;
    this.clearActiveEvent();
  }

  private clearActiveEvent() {
    if (!this.activeEvent) return;
    this.scene.remove(this.activeEvent.mesh);
    this.activeEvent.mesh.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material.dispose();
      }
    });
    this.activeEvent = null;
  }

  private spawnDynamicEvent() {
    this.clearActiveEvent();
    let x = 0;
    let z = 0;
    if (this.track.isOpenWorld) {
      const a = Math.random() * Math.PI * 2;
      const rad = 72 + Math.random() * (OPEN_WORLD_RADIUS - 115);
      x = Math.cos(a) * rad;
      z = Math.sin(a) * rad;
    } else {
      const offset = 65 + Math.random() * Math.max(90, this.track.totalLength * 0.45);
      const s = (this.player.prevS + offset) % this.track.totalLength;
      const lane = (Math.random() - 0.5) * 6.5;
      const pt = this.track.getPointAtS(s, lane);
      x = pt.x;
      z = pt.z;
    }

    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const beamGeo = new THREE.CylinderGeometry(1.15, 2.1, 34, 14, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 17;
    group.add(beam);

    const ringGeo = new THREE.TorusGeometry(3.2, 0.16, 8, 28);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    group.add(ring);

    const crateGeo = new THREE.BoxGeometry(1.65, 1.3, 1.65);
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.75,
      metalness: 0.35,
      roughness: 0.3,
    });
    const crate = new THREE.Mesh(crateGeo, crateMat);
    crate.position.y = 1.6;
    crate.name = 'eventCrate';
    group.add(crate);

    this.scene.add(group);
    this.activeEvent = { mesh: group, x, z, label: 'Suministro táctico activo', life: 28 };
    this.showBanner('¡Suministro táctico en pista!', 2.2);
    soundEngine.speak('Suministro táctico en pista');
  }

  private updateZone(dt: number) {
    const active = this.mode === 'openworld' && (this.state === 'PLAYING' || this.state === 'COUNTDOWN');
    if (!this.zoneMesh) {
      this.zoneMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 90, 96, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x4cc9ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      );
      this.zoneMesh.position.y = 40;
      this.scene.add(this.zoneMesh);
    }
    this.zoneMesh.visible = active;
    if (!active) return;
    // Se cierra desde el segundo 40 hasta desaparecer cerca del minuto 7
    this.zoneRadius = Math.max(0, OPEN_WORLD_RADIUS - Math.max(0, this.raceTime - 40) * 1.6);
    this.zoneMesh.scale.set(Math.max(1, this.zoneRadius), 1, Math.max(1, this.zoneRadius));
    if (this.state !== 'PLAYING') return;
    this.racers.forEach((r) => {
      if (r.alive && !r.eliminated && Math.hypot(r.x, r.z) > this.zoneRadius) this.damageRacer(r, 16 * dt, null);
    });
    if (this.state === 'PLAYING' && !this.player.eliminated && this.racers.every((r) => r.isPlayer || r.eliminated)) this.finishGame(true);
  }

  private respawnOnTrack(r: Racer) {
    if (r.eliminated) return;
    if (this.track.isOpenWorld) {
      const a = Math.random() * Math.PI * 2;
      const rad = this.zoneRadius * (0.25 + Math.random() * 0.6);
      r.x = Math.cos(a) * rad;
      r.z = Math.sin(a) * rad;
      r.yaw = Math.atan2(r.x, r.z);
    } else {
      const samp = this.track.samples[r.sampleIndex];
      r.x = samp.x;
      r.z = samp.z;
      r.yaw = Math.atan2(-samp.tx, -samp.tz);
    }
    r.y = 0;
    r.vy = 0;
    r.airborne = false;
    r.empStunTimer = 0;
    r.oilSpinTimer = 0;
    r.shieldTimer = 0;
    r.rig.shieldDome.visible = false;
    if (r.isPlayer) {
      this.streak = 0;
      this.combo = 1;
      this.comboTimer = 0;
    }
    r.speed = 30;
    r.vx = -Math.sin(r.yaw) * 30;
    r.vz = -Math.cos(r.yaw) * 30;
    r.hp = r.maxHp;
    r.alive = true;
    r.invulnTimer = 2.0;
    r.rig.root.visible = true;
    if (r.rig.spoilerGroup) r.rig.spoilerGroup.visible = true;
    for (let mi = 0; mi < r.rig.bodyMaterials.length; mi++) {
      const baseHex = r.rig.baseColors[mi];
      if (baseHex !== undefined) r.rig.bodyMaterials[mi].color.setHex(baseHex);
    }
    this.spawnRing(r.x, r.z, 0.4, 0xfbbf24, 0.8, 5.2, 0.45);
  }

  // ===== Arsenal =====
  private cycleTarget() {
    const p = this.player;
    const dist = (o: Racer) => Math.hypot(o.x - p.x, o.z - p.z);
    const rivals = this.racers
      .filter((o) => o.id !== p.id && o.alive && !o.eliminated && dist(o) <= 150)
      .sort((a, b) => dist(a) - dist(b));
    if (!rivals.length) return;
    const current = this.manualTargetId ?? this.lockedTarget?.id;
    const next = rivals[(rivals.findIndex((o) => o.id === current) + 1) % rivals.length];
    this.manualTargetId = next.id;
    this.showKillFeed(`Objetivo: ${next.name}`);
  }

  private findBestTarget(shooter: Racer, maxRange = 90, omni = false): Racer | null {
    if (shooter.isPlayer && this.manualTargetId !== null) {
      const chosen = this.racers.find((o) => o.id === this.manualTargetId);
      if (chosen && chosen.alive && !chosen.eliminated && Math.hypot(chosen.x - shooter.x, chosen.z - shooter.z) <= 150) return chosen;
      this.manualTargetId = null;
    }
    const fx = -Math.sin(shooter.yaw);
    const fz = -Math.cos(shooter.yaw);
    let best: Racer | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.racers.length; i++) {
      const other = this.racers[i];
      if (other.id === shooter.id || !other.alive || other.eliminated) continue;
      const dx = other.x - shooter.x;
      const dz = other.z - shooter.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxRange || dist < 1.5) continue;
      const dot = (dx / dist) * fx + (dz / dist) * fz;
      if (!omni && dot < 0.28) continue;
      const s = dist * (other.isBoss ? 0.72 : 1) * (omni ? 1 : 1.5 - dot * 0.65);
      if (s < bestScore) {
        bestScore = s;
        best = other;
      }
    }
    return best;
  }

  private fireMinigun(shooter: Racer) {
    if (!shooter.alive || shooter.gunCooldown > 0 || shooter.empStunTimer > 0) return;
    const weapon: WeaponType = shooter.isPlayer ? (this.save.selectedWeapon ?? 'minigun') : 'minigun';
    const odFast = shooter.isPlayer && this.overdriveTimer > 0 ? 0.52 : 1;
    const baseCd = !shooter.isPlayer
      ? (shooter.isBoss ? 0.14 : 0.2)
      : weapon === 'shotgun'
        ? 0.52
        : weapon === 'laser'
          ? 0.24
          : 0.082;
    shooter.gunCooldown = baseCd * odFast;
    shooter.rig.barrelCluster.rotation.z += weapon === 'shotgun' ? 1.5 : 0.9;

    const target = this.findBestTarget(shooter, shooter.isBoss ? 105 : weapon === 'laser' ? 110 : 80, shooter.isBoss || this.mode === 'openworld');
    const aimYaw = target ? Math.atan2(shooter.x - target.x, shooter.z - target.z) : shooter.yaw;
    shooter.rig.turret.rotation.y = normAngle(aimYaw - shooter.yaw);
    shooter.rig.muzzlePoint.getWorldPosition(_muzzlePos);

    const dmgMult = shooter.isPlayer ? VEHICLE_SPECS[this.save.selectedVehicle].damageMult * (1 + this.save.upgrades.weapons * 0.12) : 1;

    if (shooter.isPlayer && weapon === 'shotgun') {
      const pelletOffsets = [-0.14, -0.07, 0, 0.07, 0.14];
      for (let i = 0; i < pelletOffsets.length; i++) {
        const finalYaw = aimYaw + pelletOffsets[i] + (Math.random() - 0.5) * 0.025;
        const dirX = -Math.sin(finalYaw);
        const dirZ = -Math.cos(finalYaw);
        const spd = Math.max(shooter.speed + 74, 96);
        const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
        mesh.scale.set(0.85, 0.85, 0.75);
        mesh.position.copy(_muzzlePos);
        mesh.rotation.y = finalYaw;
        this.scene.add(mesh);
        this.projectiles.push({
          mesh,
          kind: 'bullet',
          ownerId: shooter.id,
          targetId: null,
          x: _muzzlePos.x,
          y: _muzzlePos.y,
          z: _muzzlePos.z,
          vx: dirX * spd,
          vz: dirZ * spd,
          damage: 6.2 * dmgMult,
          life: 0.48,
        });
      }
      this.muzzleLight.position.copy(_muzzlePos);
      this.muzzleSprite.position.copy(_muzzlePos);
      this.muzzleLightTimer = 0.095;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
      soundEngine.playShotgun();
      this.spawnSprite(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, this.textures.fireSprite, 0xffd066, 1.35, 2.5, 0.1, 0, 0, 0, 0, true, 0.98);
      return;
    }

    if (shooter.isPlayer && weapon === 'laser') {
      const finalYaw = aimYaw + (Math.random() - 0.5) * 0.008;
      const dirX = -Math.sin(finalYaw);
      const dirZ = -Math.cos(finalYaw);
      const spd = Math.max(shooter.speed + 145, 172);
      const mesh = new THREE.Mesh(this.bulletGeo, this.laserMat);
      mesh.scale.set(0.75, 0.75, 2.6);
      mesh.position.copy(_muzzlePos);
      mesh.rotation.y = finalYaw;
      this.scene.add(mesh);
      this.projectiles.push({
        mesh,
        kind: 'bullet',
        ownerId: shooter.id,
        targetId: null,
        x: _muzzlePos.x,
        y: _muzzlePos.y,
        z: _muzzlePos.z,
        vx: dirX * spd,
        vz: dirZ * spd,
        damage: 17.5 * dmgMult,
        life: 0.95,
      });
      this.muzzleLight.position.copy(_muzzlePos);
      this.muzzleSprite.position.copy(_muzzlePos);
      this.muzzleLightTimer = 0.07;
      soundEngine.playLaser();
      this.spawnSprite(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, this.textures.fireSprite, 0x67e8f9, 0.95, 1.9, 0.08, 0, 0, 0, 0, true, 0.95);
      return;
    }

    const spread = (Math.random() - 0.5) * 0.045;
    const finalYaw = aimYaw + spread;
    const dirX = -Math.sin(finalYaw);
    const dirZ = -Math.cos(finalYaw);
    const spd = Math.max(shooter.speed + 82, 104);

    const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    mesh.position.copy(_muzzlePos);
    mesh.rotation.y = finalYaw;
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      kind: 'bullet',
      ownerId: shooter.id,
      targetId: null,
      x: _muzzlePos.x,
      y: _muzzlePos.y,
      z: _muzzlePos.z,
      vx: dirX * spd,
      vz: dirZ * spd,
      damage: (shooter.isPlayer ? 9.5 : shooter.isBoss ? 6.5 : 3.8) * dmgMult,
      life: 1.15,
    });

    if (shooter.isPlayer) {
      this.muzzleLight.position.copy(_muzzlePos);
      this.muzzleSprite.position.copy(_muzzlePos);
      this.muzzleLightTimer = 0.065;
      soundEngine.playMinigun();
    }
    this.spawnSprite(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, this.textures.fireSprite, 0xffdf80, 0.9, 1.8, 0.08, 0, 0, 0, 0, true, 0.95);
  }

  private fireRocket(shooter: Racer) {
    if (!shooter.alive || shooter.rockets <= 0 || shooter.rocketCooldown > 0 || shooter.empStunTimer > 0) return;
    shooter.rockets -= 1;
    shooter.rocketCooldown = 0.6;

    const target = this.findBestTarget(shooter, 130, this.mode === 'openworld');
    const aimYaw = target ? Math.atan2(shooter.x - target.x, shooter.z - target.z) : shooter.yaw;
    shooter.rig.muzzlePoint.getWorldPosition(_muzzlePos);
    const dirX = -Math.sin(aimYaw);
    const dirZ = -Math.cos(aimYaw);
    const spd = Math.max(shooter.speed + 58, 76);
    const dmgMult = shooter.isPlayer ? VEHICLE_SPECS[this.save.selectedVehicle].damageMult * (1 + this.save.upgrades.weapons * 0.12) : 1;

    const mesh = new THREE.Mesh(this.rocketGeo, this.rocketMat);
    mesh.position.set(_muzzlePos.x, _muzzlePos.y + 0.15, _muzzlePos.z);
    mesh.rotation.y = aimYaw;
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      kind: 'rocket',
      ownerId: shooter.id,
      targetId: target ? target.id : null,
      x: _muzzlePos.x,
      y: _muzzlePos.y + 0.15,
      z: _muzzlePos.z,
      vx: dirX * spd,
      vz: dirZ * spd,
      damage: (shooter.isPlayer ? 52 : 20) * dmgMult,
      life: 3.4,
    });

    if (shooter.isPlayer) {
      soundEngine.playRocketLaunch();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
      if (target) this.showKillFeed(`Misil fijado en ${target.name}`);
    }
    this.spawnParticles(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, 0xffa726, 8, 9, 0.28);
  }

  private dropMine(r: Racer) {
    if (!r.alive || r.mines <= 0 || r.mineCooldown > 0) return;
    r.mines -= 1;
    r.mineCooldown = 0.7;
    const mx = r.x + Math.sin(r.yaw) * 3.8;
    const mz = r.z + Math.cos(r.yaw) * 3.8;
    const mesh = new THREE.Mesh(this.mineGeo, this.mineMat);
    mesh.position.set(mx, 0.24, mz);
    this.scene.add(mesh);
    this.mines.push({ mesh, ownerId: r.id, x: mx, z: mz, armTimer: 0.45, life: 26 });
    if (r.isPlayer) {
      soundEngine.playMineDrop();
      this.showKillFeed('Mina desplegada');
    }
  }

  private triggerEmp(r: Racer) {
    if (!r.alive || r.empCooldown > 0) return;
    const cdMult = r.isPlayer ? Math.pow(0.88, this.save.upgrades.recharge) : 1;
    r.empCooldown = 10 * cdMult;
    if (r.isPlayer) {
      soundEngine.playEmp();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.4);
      this.showKillFeed('Pulso EMP liberado');
    }
    this.spawnRing(r.x, r.z, 0.9, 0x38bdf8, 1.0, 24, 0.58);
    this.spawnRing(r.x, r.z, 1.6, 0xe0f2fe, 0.5, 18, 0.4);

    // Clear enemy projectiles nearby
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.ownerId !== r.id && Math.hypot(p.x - r.x, p.z - r.z) < 26) {
        this.spawnParticles(p.x, p.y, p.z, 0x38bdf8, 4, 6, 0.2);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Stun & slow nearby rivals
    this.racers.forEach((other) => {
      if (other.id === r.id || !other.alive) return;
      if (Math.hypot(other.x - r.x, other.z - r.z) < 26) {
        other.empStunTimer = 3.2;
        other.speed *= 0.35;
        this.damageRacer(other, 18, r.id);
      }
    });
  }

  private activateShield(r: Racer) {
    if (!r.alive || r.shieldCooldown > 0) return;
    const cdMult = r.isPlayer ? Math.pow(0.88, this.save.upgrades.recharge) : 1;
    r.shieldCooldown = 12 * cdMult;
    r.shieldTimer = 4.6;
    r.rig.shieldDome.visible = true;
    if (r.isPlayer) {
      soundEngine.playShield();
      this.showKillFeed('Escudo activo');
    }
  }

  private dropOil(r: Racer) {
    if (!r.alive || r.oilSlicks <= 0 || r.oilCooldown > 0) return;
    r.oilSlicks -= 1;
    r.oilCooldown = 0.9;
    const ox = r.x + Math.sin(r.yaw) * 4.1;
    const oz = r.z + Math.cos(r.yaw) * 4.1;
    const mesh = new THREE.Mesh(this.oilGeo, this.oilMat);
    mesh.position.set(ox, 0.09, oz);
    this.scene.add(mesh);
    this.oilPuddles.push({ mesh, ownerId: r.id, x: ox, z: oz, life: 18 });
    if (r.isPlayer) {
      soundEngine.playOilDrop();
      this.showKillFeed('Mancha de aceite desplegada');
    }
  }

  private popFlares(r: Racer) {
    if (!r.alive || r.flares <= 0 || r.flareCooldown > 0) return;
    r.flares -= 1;
    r.flareCooldown = 1.6;
    let deflected = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.kind === 'rocket' && p.ownerId !== r.id) {
        if (p.targetId === r.id || Math.hypot(p.x - r.x, p.z - r.z) < 48) {
          this.createExplosion(p.x, p.z, 0.6, 0xfde047, false);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          deflected++;
        }
      }
    }
    for (let k = 0; k < 10; k++) {
      const a = r.yaw + (Math.random() - 0.5) * 1.8;
      this.spawnSprite(
        r.x + Math.sin(a) * 2.5, r.y + 1.4, r.z + Math.cos(a) * 2.5,
        this.textures.fireSprite, 0xfef08a, 1.4, 0.35, 0.72,
        Math.sin(a) * 14 + (Math.random() - 0.5) * 6, 6 + Math.random() * 6,
        Math.cos(a) * 14 + (Math.random() - 0.5) * 6, 12, true, 0.96,
      );
    }
    if (r.isPlayer) {
      soundEngine.playFlarePop();
      this.showKillFeed(deflected > 0 ? `¡${deflected} misil(es) neutralizado(s)!` : 'Bengalas lanzadas');
    }
  }

  private callAirstrike(r: Racer) {
    if (!r.alive || r.airstrikeCooldown > 0) return;
    const cdMult = r.isPlayer ? Math.pow(0.88, this.save.upgrades.recharge) : 1;
    r.airstrikeCooldown = 18 * cdMult;
    const tgt = this.lockedTarget && this.lockedTarget.alive ? this.lockedTarget : null;
    const tx = tgt ? tgt.x : r.x - Math.sin(r.yaw) * 44;
    const tz = tgt ? tgt.z : r.z - Math.cos(r.yaw) * 44;
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(tx, 0.35, tz);
    ring.scale.setScalar(10);
    this.scene.add(ring);
    this.airstrikes.push({ x: tx, z: tz, ownerId: r.id, timer: 1.25, ring, ringMat, bombsDropped: 0 });
    if (r.isPlayer) {
      soundEngine.playAirstrikeCall();
      soundEngine.speak('Ataque aéreo en camino');
      this.showBanner('Ataque aéreo solicitado', 1.8);
    }
  }

  private damageRacer(victim: Racer, amount: number, attackerId: string | null) {
    if (!victim.alive || victim.invulnTimer > 0 || victim.eliminated) return;
    if (victim.shieldTimer > 0) {
      this.spawnRing(victim.x, victim.z, 1.2, 0x38bdf8, 1.2, 3.8, 0.22);
      return;
    }

    // Backstab critical hit (+45% damage when hit from behind)
    let isCrit = false;
    const atk = attackerId ? this.racers.find((r) => r.id === attackerId) : null;
    if (atk && atk.id !== victim.id) {
      const toAtkX = atk.x - victim.x;
      const toAtkZ = atk.z - victim.z;
      const d = Math.hypot(toAtkX, toAtkZ) || 1;
      const victimFwdX = -Math.sin(victim.yaw);
      const victimFwdZ = -Math.cos(victim.yaw);
      if ((toAtkX / d) * victimFwdX + (toAtkZ / d) * victimFwdZ < -0.35) {
        amount *= 1.32;
        isCrit = true;
      }
    }

    victim.hp -= amount;
    victim.hitFlash = 0.11;
    if (attackerId && attackerId !== victim.id) victim.lastAttackerId = attackerId;

    if (atk && atk.isPlayer && victim.id !== 'player' && this.state === 'PLAYING') {
      this.hitmarker = 1;
      this.hitmarkerCrit = isCrit;
      soundEngine.playHitmarker(isCrit);
      this.overdrive = Math.min(100, this.overdrive + (isCrit ? 4.2 : 2.2));
      this.comboTimer = 4.2;
    }

    if (victim.isPlayer && this.state === 'PLAYING') {
      this.damageFlash = Math.min(1, this.damageFlash + 0.45);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
      if (atk) {
        this.damageAngle = normAngle(Math.atan2(victim.x - atk.x, victim.z - atk.z) - victim.yaw);
        if (!atk.isBoss && this.nemesisId !== atk.id && amount >= 18) {
          this.nemesisId = atk.id;
          this.showKillFeed(`Nuevo Némesis: ${atk.name}`);
          soundEngine.speak('Nuevo rival marcado');
        }
      }
    }

    if (
      victim.hp > 0 &&
      victim.hp / Math.max(1, victim.maxHp) < 0.35 &&
      victim.rig.spoilerGroup &&
      victim.rig.spoilerGroup.visible
    ) {
      victim.rig.spoilerGroup.visible = false;
      this.spawnParticles(victim.x, victim.y + 1.15, victim.z, 0xfbbf24, 10, 11, 0.45, 16, 0.85);
      this.spawnCarChunks(victim.x, victim.z, 2);
      if (victim.isPlayer && this.state === 'PLAYING') {
        this.showKillFeed('¡Alerón desprendido!');
      }
    }

    if (victim.hp <= 0) this.explodeRacer(victim, attackerId || victim.lastAttackerId);
  }

  private explodeRacer(victim: Racer, killerId: string | null) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.hp = 0;
    if (this.mode === 'openworld') {
      victim.lives = (victim.lives ?? 5) - 1;
      if (victim.lives <= 0) victim.eliminated = true;
    }
    victim.respawnTimer = 1.0;
    victim.rig.root.visible = false;

    this.createExplosion(victim.x, victim.z, victim.isBoss ? 2.1 : 1.35, 0xff7722, true);

    const killer = killerId ? this.racers.find((r) => r.id === killerId) : null;
    if (killer && killer.id !== victim.id) {
      killer.kills += 1;
      if (killer.isPlayer) {
        this.streak += 1;
        this.combo = Math.min(5, this.comboTimer > 0 ? this.combo + 1 : 1);
        this.comboTimer = 5.5;
        const baseReward = victim.isBoss ? 2000 * this.bossWave : 500;
        const reward = baseReward * this.combo;
        const cred = victim.isBoss ? 850 * this.bossWave : 180;
        this.score += reward;
        this.earnedCredits += cred;
        this.save.credits += cred;
        if (!this.save.stats) this.save.stats = { ...DEFAULT_STATS };
        this.save.stats.totalKills += 1;
        this.save.stats.bestCombo = Math.max(this.save.stats.bestCombo, this.combo);
        killer.nitro = Math.min(100, killer.nitro + 45);
        killer.rockets = Math.min(killer.maxRockets, killer.rockets + 1);
        killer.flares = Math.min(killer.maxFlares, killer.flares + 1);
        this.overdrive = Math.min(100, this.overdrive + 25);

        const wasNemesis = Boolean(this.nemesisId && victim.id === this.nemesisId);
        if (wasNemesis) {
          this.nemesisId = null;
          const revScore = 600 * this.combo;
          this.score += revScore;
          this.earnedCredits += 400;
          this.save.credits += 400;
          this.save.stats.nemesisRevenges += 1;
          this.showKillFeed('¡Venganza completada! +400 CR');
          soundEngine.speak('Venganza completada');
        } else {
          const streakLabel =
            this.streak === 2 ? ' · Doble baja' : this.streak === 3 ? ' · Triple baja + Dron' : this.streak >= 4 ? ' · ¡Imparable!' : '';
          this.showKillFeed(
            victim.isBoss
              ? `¡CONVOY DESTRUIDO! +${reward} pts`
              : `¡Eliminaste a ${victim.name}! +${reward}${streakLabel}`,
          );
          if (this.streak === 3 && this.droneTimer <= 0) {
            this.droneTimer = 14;
            soundEngine.speak('Dron de apoyo desplegado');
            this.showBanner('¡Dron de apoyo activo!', 2.0);
          } else if (this.streak === 2) {
            soundEngine.speak('Doble baja');
          } else if (this.streak >= 4) {
            soundEngine.speak('Imparable');
          }
        }
        this.updateBestScore();
      }
    }

    if (victim.isBoss) {
      this.scene.remove(victim.rig.root);
      victim.rig.dispose();
      this.racers = this.racers.filter((r) => r.id !== victim.id);
      this.boss = null;
      this.bossWave += 1;
      this.convoySpawnTimer = 34;
      return;
    }

    if (victim.isPlayer && this.state === 'PLAYING') {
      if (killer && !killer.isBoss) {
        this.nemesisId = killer.id;
        this.showKillFeed(`Némesis marcado: ${killer.name}`);
      }
      this.shakeIntensity = Math.max(this.shakeIntensity, 1.15);
      if (this.mode === 'destruction' || victim.eliminated) {
        this.finishGame(false);
      } else {
        this.showBanner('Vehículo destruido — reapareciendo', 1.0);
      }
    }
  }

  private createExplosion(x: number, z: number, scale: number, colorHex: number, chunks = false) {
    const dist = Math.hypot(x - this.player.x, z - this.player.z);
    if (dist < 110) {
      soundEngine.playExplosion(scale * (1 - dist / 150));
      this.shakeIntensity = Math.max(this.shakeIntensity, Math.max(0.15, (1 - dist / 100) * 0.9 * scale));
      if (dist < 36) soundEngine.vibrate(110);
    }
    this.spawnScorchMark(x, z, scale);
    this.explosionLight.position.set(x, 3.6, z);
    this.explosionLightTimer = 0.5;
    this.spawnRing(x, z, 0.4, colorHex, 0.8, 10.5 * scale, 0.48);
    this.spawnRing(x, z, 1.15, 0xfff3c4, 0.4, 7.2 * scale, 0.34);

    // Core fiery blast sprites
    for (let i = 0; i < 6; i++) {
      const ox = (Math.random() - 0.5) * 2.6 * scale;
      const oz = (Math.random() - 0.5) * 2.6 * scale;
      this.spawnSprite(
        x + ox, 1.4 + Math.random() * 1.4 * scale, z + oz,
        this.textures.fireSprite,
        i % 2 === 0 ? 0xffbb44 : 0xff5a1f,
        2.6 * scale, 7.8 * scale,
        0.38 + Math.random() * 0.25,
        (Math.random() - 0.5) * 6, 4 + Math.random() * 5, (Math.random() - 0.5) * 6,
        -2, true, 0.95,
      );
    }
    // Billowing volumetric-style dark smoke clouds
    for (let i = 0; i < 8; i++) {
      const ox = (Math.random() - 0.5) * 3.8 * scale;
      const oz = (Math.random() - 0.5) * 3.8 * scale;
      this.spawnSprite(
        x + ox, 1.6 + Math.random() * 1.5, z + oz,
        this.textures.smokeSprite,
        0x262930,
        2.4 * scale, 9.5 * scale,
        1.15 + Math.random() * 0.55,
        (Math.random() - 0.5) * 5, 5 + Math.random() * 5, (Math.random() - 0.5) * 5,
        -2.5, false, 0.68,
      );
    }
    // Hot glowing flying sparks
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (12 + Math.random() * 14) * scale;
      this.spawnSprite(
        x, 1.2, z,
        this.textures.sparkSprite,
        0xffdf80,
        1.3, 0.4,
        0.45 + Math.random() * 0.25,
        Math.cos(a) * sp, 6 + Math.random() * 12, Math.sin(a) * sp,
        22, true, 0.95,
      );
    }
    if (chunks) {
      this.spawnCarChunks(x, z, Math.round(8 * scale));
    }
  }

  private spawnCarChunks(x: number, z: number, count: number) {
    const chunkColors = [0x262930, 0xc82b23, 0xd4aa5f, 0x4b5563];
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 290) break;
      const mat = new THREE.MeshBasicMaterial({
        color: chunkColors[i % chunkColors.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.chunkGeo, mat);
      mesh.position.set(x, 1.2, z);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 12 + Math.random() * 14;
      this.particles.push({
        mesh,
        mat,
        x,
        y: 1.2,
        z,
        vx: Math.cos(a) * spd,
        vy: 9 + Math.random() * 11,
        vz: Math.sin(a) * spd,
        rotVx: (Math.random() - 0.5) * 14,
        rotVz: (Math.random() - 0.5) * 14,
        life: 1.5,
        maxLife: 1.5,
        scale: 0.75 + Math.random() * 0.6,
        gravity: 26,
        grow: 0,
        bounce: true,
      });
    }
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count: number, speed: number, lifeBase = 0.45, gravity = 14, scaleBase = 0.9) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 280) break;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, z);
      const sc = scaleBase * (0.55 + Math.random() * 0.85);
      mesh.scale.setScalar(sc);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        mesh,
        mat,
        x,
        y,
        z,
        vx: Math.cos(a) * spd,
        vy: 2 + Math.random() * spd * 0.48,
        vz: Math.sin(a) * spd,
        rotVx: 6,
        rotVz: 4,
        life: lifeBase * (0.65 + Math.random() * 0.6),
        maxLife: lifeBase * 1.1,
        scale: sc,
        gravity,
        grow: colorHex === 0x262930 ? 1.8 : 0,
        bounce: false,
      });
    }
  }

  private spawnSprite(
    x: number,
    y: number,
    z: number,
    map: THREE.CanvasTexture,
    colorHex: number,
    startSize: number,
    endSize: number,
    duration: number,
    vx: number,
    vy: number,
    vz: number,
    gravity: number,
    additive: boolean,
    startOpacity = 0.85,
  ) {
    if (this.sprites.length > 150) {
      const old = this.sprites.shift();
      if (old) { this.scene.remove(old.sprite); old.mat.dispose(); }
    }
    const mat = new THREE.SpriteMaterial({
      map,
      color: colorHex,
      transparent: true,
      opacity: startOpacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(startSize);
    this.scene.add(sprite);
    this.sprites.push({
      sprite,
      mat,
      x, y, z, vx, vy, vz,
      life: duration,
      maxLife: duration,
      startSize,
      endSize,
      gravity,
      startOpacity,
      spin: (Math.random() - 0.5) * 2.2,
    });
  }

  private spawnSkidMark(x: number, z: number, yaw: number) {
    const offsets = [-0.92, 0.92];
    offsets.forEach((off) => {
      const m = new THREE.Mesh(this.skidGeo, this.skidMat);
      m.position.set(x + Math.cos(yaw) * off, 0.06, z - Math.sin(yaw) * off);
      m.rotation.y = yaw;
      this.scene.add(m);
      this.skidMarks.push(m);
    });
    while (this.skidMarks.length > 160) {
      const old = this.skidMarks.shift();
      if (old) this.scene.remove(old);
    }
  }

  private spawnScorchMark(x: number, z: number, scale: number) {
    const m = new THREE.Mesh(this.scorchGeo, this.scorchMat);
    m.position.set(x, 0.08, z);
    m.rotation.y = Math.random() * Math.PI * 2;
    m.scale.setScalar(0.85 + scale * 0.5);
    this.scene.add(m);
    this.scorchMarks.push(m);
    while (this.scorchMarks.length > 38) {
      const old = this.scorchMarks.shift();
      if (old) this.scene.remove(old);
    }
  }

  private spawnLightTrail(x: number, z: number, yaw: number, colorHex: number) {
    if (this.lightTrails.length > 140) {
      const old = this.lightTrails.shift();
      if (old) { this.scene.remove(old.mesh); old.mat.dispose(); }
    }
    const backX = Math.sin(yaw) * 2.15;
    const backZ = Math.cos(yaw) * 2.15;
    const offsets = [-0.88, 0.88];
    offsets.forEach((off) => {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.trailGeo, mat);
      mesh.position.set(
        x + backX + Math.cos(yaw) * off,
        0.58,
        z + backZ - Math.sin(yaw) * off,
      );
      mesh.rotation.y = yaw;
      this.scene.add(mesh);
      this.lightTrails.push({ mesh, mat, life: 0.24, maxLife: 0.24 });
    });
  }

  private spawnRing(x: number, z: number, y: number, colorHex: number, startScale: number, endScale: number, duration: number) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, life: duration, maxLife: duration, startScale, endScale });
  }

  private updateBestScore() {
    if (this.score > this.save.highScore) {
      this.save.highScore = Math.floor(this.score);
      this.isNewRecord = true;
    }
    writeSave(this.save);
  }

  private finishGame(playerWon: boolean) {
    this.victory = playerWon;
    this.state = 'GAME_OVER';
    soundEngine.setEngineState(0, false, false);
    soundEngine.setMusicActive(false);
    soundEngine.setCinematicFilter(false);
    this.incomingMissile = false;
    this.lockedTarget = null;
    const bonusCred = playerWon ? 650 : 120;
    this.earnedCredits += bonusCred;
    this.save.credits += bonusCred;
    if (!this.save.stats) this.save.stats = { ...DEFAULT_STATS };
    this.save.stats.racesPlayed += 1;
    if (playerWon) this.save.stats.wins += 1;
    this.save.stats.totalCreditsEarned += this.earnedCredits;
    this.save.stats.bestCombo = Math.max(this.save.stats.bestCombo, this.combo);
    if (playerWon) {
      this.score += 1200;
      if (this.mode === 'race' && (this.save.bestTime === null || this.raceTime < this.save.bestTime)) {
        this.save.bestTime = this.raceTime;
        this.isNewRecord = true;
      }
      soundEngine.playLapChime(true);
      soundEngine.speak('Victoria');
    }
    this.photoMode = false;
    this.updateBestScore();
    this.emitHud();
  }

  private getSortedStandings(): StandingEntry[] {
    return [...this.racers]
      .filter((r) => !r.isBoss)
      .sort((a, b) => {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        if (this.mode === 'destruction' || this.mode === 'openworld') {
          if (b.kills !== a.kills) return b.kills - a.kills;
        }
        return b.totalProgress - a.totalProgress;
      })
      .map((r) => ({
        name: r.name,
        color: r.colorHex,
        isPlayer: r.isPlayer,
        kills: r.kills,
        finished: r.finished,
        eliminated: r.eliminated,
        lap: Math.min(TOTAL_LAPS, Math.max(1, r.lap + 1)),
        progress: r.totalProgress,
      }));
  }

  private updateRacerPhysics(r: Racer, dt: number, isDemo: boolean) {
    if (r.eliminated) return;
    if (!r.alive) {
      r.respawnTimer -= dt;
      if (r.respawnTimer <= 0 && !(r.isPlayer && this.mode === 'destruction' && this.state === 'PLAYING')) {
        this.respawnOnTrack(r);
      }
      return;
    }

    r.invulnTimer = Math.max(0, r.invulnTimer - dt);
    r.gunCooldown = Math.max(0, r.gunCooldown - dt);
    r.rocketCooldown = Math.max(0, r.rocketCooldown - dt);
    r.mineCooldown = Math.max(0, r.mineCooldown - dt);
    r.oilCooldown = Math.max(0, r.oilCooldown - dt);
    r.flareCooldown = Math.max(0, r.flareCooldown - dt);
    r.airstrikeCooldown = Math.max(0, r.airstrikeCooldown - dt);
    r.empCooldown = Math.max(0, r.empCooldown - dt);
    r.shieldCooldown = Math.max(0, r.shieldCooldown - dt);
    r.boostTimer = Math.max(0, r.boostTimer - dt);
    r.empStunTimer = Math.max(0, r.empStunTimer - dt);
    r.oilSpinTimer = Math.max(0, r.oilSpinTimer - dt);
    if (r.shieldTimer > 0) {
      r.shieldTimer -= dt;
      r.rig.shieldDome.rotation.y += dt * 2.5;
      if (r.shieldTimer <= 0) r.rig.shieldDome.visible = false;
    }
    if (r.hitFlash > 0) {
      r.hitFlash -= dt;
      r.rig.bodyMaterials.forEach((m) => {
        m.emissive.copy(_white);
        m.emissiveIntensity = r.hitFlash > 0 ? 1.1 : 0;
      });
    }
    const dmgRatio = Math.max(0, 1 - r.hp / Math.max(1, r.maxHp));
    const sootAmt = dmgRatio > 0.4 ? Math.min(0.68, (dmgRatio - 0.4) * 1.15) : 0;
    for (let mi = 0; mi < r.rig.bodyMaterials.length; mi++) {
      const baseHex = r.rig.baseColors[mi];
      if (baseHex === undefined) continue;
      _tmpColor.setHex(baseHex);
      if (sootAmt > 0) _tmpColor.lerp(_sootColor, sootAmt);
      r.rig.bodyMaterials[mi].color.copy(_tmpColor);
    }

    let throttle = 0;
    let steer = 0;
    let drift = false;
    let wantBoost = false;
    let wantShoot = false;
    let wantRocket = false;
    let wantMine = false;

    if (r.isPlayer && !isDemo && this.state === 'PLAYING') {
      const kb = this.keyBindings;
      const upFallback = !this.isArrowBoundElsewhere('ArrowUp') && this.keys.has('ArrowUp');
      const downFallback = !this.isArrowBoundElsewhere('ArrowDown') && this.keys.has('ArrowDown');
      const leftFallback = !this.isArrowBoundElsewhere('ArrowLeft') && this.keys.has('ArrowLeft');
      const rightFallback = !this.isArrowBoundElsewhere('ArrowRight') && this.keys.has('ArrowRight');
      if (this.keys.has(kb.accel) || upFallback || this.touchAccel) throttle += 1;
      if (this.keys.has(kb.brake) || downFallback || this.touchBrake) throttle -= 1;
      if (this.keys.has(kb.left) || leftFallback) steer += 1;
      if (this.keys.has(kb.right) || rightFallback) steer -= 1;
      if (Math.abs(this.touchSteer) > 0.05) steer = -this.touchSteer;
      drift = this.keys.has(kb.drift) || this.touchDrift;
      wantBoost =
        this.keys.has(kb.boost) ||
        (kb.boost === 'ShiftLeft' && this.keys.has('ShiftRight')) ||
        this.touchBoost;
      wantShoot =
        this.pointerFiring ||
        this.touchFire ||
        this.autoFire ||
        this.keys.has(kb.fire) ||
        (kb.fire === 'KeyF' && (this.keys.has('KeyZ') || this.keys.has('ControlLeft')));
    } else if (this.state !== 'COUNTDOWN') {
      if (this.track.isOpenWorld) {
        // Free-for-all hunting AI!
        r.aiLaneTimer -= dt;
        const target = this.findBestTarget(r, 150, true);
        if (target && !r.isBoss) {
          const d = Math.hypot(target.x - r.x, target.z - r.z);
          const ang = Math.atan2(r.x - target.x, r.z - target.z);
          const err = normAngle(ang - r.yaw);
          steer = THREE.MathUtils.clamp(err * 2.1, -1, 1);
          throttle = d < 18 ? 0.45 : 0.96;
          drift = Math.abs(err) > 0.72 && r.speed > 20;
          wantBoost = d > 48 && Math.abs(err) < 0.25 && r.nitro > 40 && !isDemo;
        } else {
          if (r.aiLaneTimer <= 0 || Math.hypot(r.aiWanderX - r.x, r.aiWanderZ - r.z) < 16) {
            r.aiLaneTimer = 4 + Math.random() * 4;
            const wa = Math.random() * Math.PI * 2;
            const wr = 65 + Math.random() * (OPEN_WORLD_RADIUS - 105);
            r.aiWanderX = Math.cos(wa) * wr;
            r.aiWanderZ = Math.sin(wa) * wr;
          }
          const ang = Math.atan2(r.x - r.aiWanderX, r.z - r.aiWanderZ);
          steer = THREE.MathUtils.clamp(normAngle(ang - r.yaw) * 2.0, -1, 1);
          throttle = r.isBoss ? 0.75 : 0.9;
        }
        if (target) {
          r.aiFireTimer -= dt;
          if (r.aiFireTimer <= 0 && Math.hypot(target.x - r.x, target.z - r.z) < 92) {
            wantShoot = true;
            r.aiFireTimer = 0.05;
          }
          r.aiRocketTimer -= dt;
          if (r.aiRocketTimer <= 0 && r.rockets > 0 && !isDemo) {
            wantRocket = true;
            r.aiRocketTimer = r.isBoss ? 3.2 : 6.5 + Math.random() * 5;
          }
        }
      } else {
        // Circuit racing + combat AI
        r.aiLaneTimer -= dt;
        if (r.aiLaneTimer <= 0) {
          r.aiLaneTimer = 2.2 + Math.random() * 2.8;
          r.aiLaneOffset = (Math.random() - 0.5) * 10.5;
        }
        const ls = this.track.samples[(r.sampleIndex + 9) % this.track.samples.length];
        const angErr = normAngle(Math.atan2(r.x - (ls.x + ls.rx * r.aiLaneOffset), r.z - (ls.z + ls.rz * r.aiLaneOffset)) - r.yaw);
        steer = THREE.MathUtils.clamp(angErr * 2.2, -1, 1);
        throttle = Math.abs(angErr) > 0.7 ? 0.62 : 1.0;
        drift = Math.abs(angErr) > 0.65 && r.speed > 26;
        wantBoost = Math.abs(angErr) < 0.22 && r.nitro > 45 && !isDemo;

        const aiTgt = this.findBestTarget(r, 64);
        if (aiTgt) {
          r.aiFireTimer -= dt;
          if (r.aiFireTimer <= 0) { wantShoot = true; r.aiFireTimer = 0.05; }
          r.aiRocketTimer -= dt;
          if (r.aiRocketTimer <= 0 && r.rockets > 0 && !isDemo) { wantRocket = true; r.aiRocketTimer = 7 + Math.random() * 5; }
        }
        r.aiMineTimer -= dt;
        if (r.aiMineTimer <= 0 && r.mines > 0 && !isDemo) { wantMine = true; r.aiMineTimer = 9 + Math.random() * 8; }
      }
    }

    const pSpec = r.isPlayer ? VEHICLE_SPECS[this.save.selectedVehicle] : VEHICLE_SPECS[r.vehicleId === 'convoy' ? 'juggernaut' : r.vehicleId];
    const engineBoost = r.isPlayer ? 1 + this.save.upgrades.engine * 0.06 : 1;
    const stunFactor = r.empStunTimer > 0 ? 0.42 : 1;
    const padBoost = r.boostTimer > 0;
    const isBoosting = ((wantBoost && r.nitro > 1 && throttle >= 0) || padBoost) && r.empStunTimer <= 0;
    r.boosting = isBoosting;
    r.drifting = drift && r.speed > 12 && !r.airborne;


    if (wantBoost && r.nitro > 0 && !padBoost) r.nitro = Math.max(0, r.nitro - 26 * dt);
    else if (!isBoosting) r.nitro = Math.min(100, r.nitro + (r.drifting ? 22 : 5.5) * dt);

    const odBoost = r.isPlayer && this.overdriveTimer > 0 ? 1.32 : 1;
    const skillMult = r.isPlayer ? pSpec.speedMult * engineBoost * odBoost : (r.isBoss ? 0.62 : (0.86 + (r.aiSkill - 0.8) * 0.6) * pSpec.speedMult * 0.96);
    const maxSpeed = (isBoosting ? 67 : 48) * skillMult * stunFactor;
    const accel = (isBoosting ? 42 : 17) * pSpec.accelMult * engineBoost * stunFactor * odBoost;

    if (throttle > 0) {
      // La aceleración se reduce al acercarse a la velocidad máxima
      const ratio = Math.min(1, Math.max(0, r.speed) / Math.max(1, maxSpeed));
      r.speed += accel * (1 - 0.75 * ratio * ratio) * throttle * dt;
    }
    else if (throttle < 0) r.speed += (r.speed > 0 ? 48 : 22) * throttle * dt;
    else r.speed = THREE.MathUtils.damp(r.speed, 0, 1.8, dt);
    if (padBoost) r.speed = Math.max(r.speed, 62);
    r.speed = THREE.MathUtils.clamp(r.speed, -16, maxSpeed);

    const steerSmoothRate = Math.abs(steer) > 0.05 ? (r.isPlayer ? 8.5 : 9.5) : (r.isPlayer ? 12.0 : 12.0);
    if (!r.isPlayer && this.mode === 'openworld' && Math.hypot(r.x, r.z) > this.zoneRadius * 0.85) {
      const diff = Math.atan2(r.x, r.z) - r.yaw;
      steer = THREE.MathUtils.clamp(Math.atan2(Math.sin(diff), Math.cos(diff)) * 2, -1, 1);
    }
    if (!r.isPlayer && this.state === 'PLAYING') {
      // Esquivar lo que tiene delante
      if (this.track.isOpenWorld) {
        for (const ob of this.track.obstacles) {
          const dx = ob.x - r.x;
          const dz = ob.z - r.z;
          const ahead = -Math.sin(r.yaw) * dx - Math.cos(r.yaw) * dz;
          const side = -Math.cos(r.yaw) * dx + Math.sin(r.yaw) * dz;
          if (ahead > 0 && ahead < 10 + Math.abs(r.speed) * 0.5 && Math.abs(side) < ob.radius + 3) {
            steer = side > 0 ? 1 : -1;
            break;
          }
        }
      }
      // Si casi no avanzó en un segundo, retrocede; si insiste, se recoloca
      const k = (r.stuck ??= { t: 0, x: r.x, z: r.z, reverse: 0, fails: 0 });
      k.t += dt;
      if (k.t >= 1) {
        if (Math.hypot(r.x - k.x, r.z - k.z) < 3 && r.empStunTimer <= 0) {
          k.fails++;
          k.reverse = 1;
          if (k.fails >= 3) {
            const s = this.track.samples[r.sampleIndex];
            if (this.track.isOpenWorld) {
              const d = Math.hypot(r.x, r.z) || 1;
              r.x -= (r.x / d) * 18;
              r.z -= (r.z / d) * 18;
            } else {
              r.x = s.x;
              r.z = s.z;
              r.yaw = Math.atan2(-s.tx, -s.tz);
            }
            k.fails = 0;
            k.reverse = 0;
          }
        } else k.fails = 0;
        k.t = 0;
        k.x = r.x;
        k.z = r.z;
      }
      if (k.reverse > 0) {
        k.reverse -= dt;
        throttle = -1;
        steer = k.fails % 2 ? 1 : -1;
      }
    }
    r.steerInput = THREE.MathUtils.damp(r.steerInput, steer, steerSmoothRate, dt);

    const absSpd = Math.abs(r.speed);
    const speedTurn = THREE.MathUtils.smoothstep(absSpd, 1.2, 13.5);
    const highSpeedTaper = 1 / (1 + Math.pow(absSpd / 58, 2) * 0.45);
    const turnRate = (r.drifting ? 2.18 : r.isPlayer ? 1.85 : 1.66) * pSpec.handlingMult * highSpeedTaper * (r.speed >= 0 ? 1 : -1);
    const oilWobble = r.oilSpinTimer > 0 ? Math.sin(this.elapsedTime * 16) * 5.2 : 0;
    r.angularVel = THREE.MathUtils.damp(
      r.angularVel,
      r.steerInput * turnRate * speedTurn + oilWobble,
      r.drifting || r.oilSpinTimer > 0 ? 5.2 : r.isPlayer ? 9.0 : 7.8,
      dt,
    );
    r.yaw += r.angularVel * dt;

    const fwdX = -Math.sin(r.yaw);
    const fwdZ = -Math.cos(r.yaw);
    const grip = r.airborne ? 0.55 : r.drifting ? 3.2 : 7.4;
    r.vx = THREE.MathUtils.damp(r.vx, fwdX * r.speed, grip, dt);
    r.vz = THREE.MathUtils.damp(r.vz, fwdZ * r.speed, grip, dt);

    r.x += r.vx * dt;
    r.z += r.vz * dt;

    // Vertical Jump Physics & Gravity
    if (r.y > 0 || r.vy > 0) {
      r.vy -= 30 * dt;
      r.y += r.vy * dt;
      if (r.y <= 0) {
        r.y = 0;
        if (r.airborne) {
          r.airborne = false;
          r.suspensionDip = Math.min(0.32, Math.abs(r.vy) * 0.018);
          if (r.isPlayer && Math.abs(r.vy) > 6) {
            soundEngine.playJumpLand();
            soundEngine.vibrate(55);
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
            this.score += 120;
            r.nitro = Math.min(100, r.nitro + 18);
          }
          this.spawnParticles(r.x, 0.2, r.z, 0xd4aa5f, 6, 8, 0.3);
        }
        r.vy = 0;
      }
    }

    // Stunt Jump Ramps detection
    if (!r.airborne && Math.abs(r.speed) > 16) {
      for (let i = 0; i < this.track.ramps.length; i++) {
        const rm = this.track.ramps[i];
        const dx = r.x - rm.x;
        const dz = r.z - rm.z;
        const localLen = Math.hypot(dx, dz);
        if (localLen < rm.length * 0.62) {
          r.airborne = true;
          r.vy = Math.min(rm.power, Math.abs(r.speed) * 0.44);
          if (r.isPlayer) {
            soundEngine.playBoostPad();
            this.showKillFeed('¡Salto aéreo! +120');
          }
          break;
        }
      }
    }

    // Boundary & Obstacles
    if (this.track.isOpenWorld) {
      const dist = Math.hypot(r.x, r.z);
      if (dist > OPEN_WORLD_RADIUS - 3) {
        const nx = r.x / dist;
        const nz = r.z / dist;
        r.x = nx * (OPEN_WORLD_RADIUS - 3);
        r.z = nz * (OPEN_WORLD_RADIUS - 3);
        r.vx *= -0.4;
        r.vz *= -0.4;
      }
      for (let i = 0; i < this.track.obstacles.length; i++) {
        const ob = this.track.obstacles[i];
        const dx = r.x - ob.x;
        const dz = r.z - ob.z;
        const d = Math.hypot(dx, dz) || 1;
        const minD = ob.radius + (r.isBoss ? 3.5 : 2.1);
        if (d < minD) {
          r.x = ob.x + (dx / d) * minD;
          r.z = ob.z + (dz / d) * minD;
          r.speed *= 0.72;
          if (r.isPlayer) soundEngine.playImpact(0.7);
        }
      }
      r.wrongWay = false;
    } else {
      const closest = this.track.findClosestSample(r.x, r.z, r.sampleIndex);
      r.sampleIndex = closest.index;
      const samp = closest.sample;
      if (Math.abs(closest.lateral) > WALL_OFFSET - 1.35) {
        const sign = closest.lateral > 0 ? 1 : -1;
        r.x = samp.x + samp.rx * sign * (WALL_OFFSET - 1.35);
        r.z = samp.z + samp.rz * sign * (WALL_OFFSET - 1.35);
        const vDotT = r.vx * samp.tx + r.vz * samp.tz;
        r.vx = samp.tx * vDotT * 0.92 - samp.rx * sign * 3.5;
        r.vz = samp.tz * vDotT * 0.92 - samp.rz * sign * 3.5;
        r.speed *= 0.94;
        if (r.isPlayer && Math.abs(vDotT) > 12) {
          soundEngine.playImpact(0.55);
          soundEngine.vibrate(32);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
        }
        const sx = r.x + samp.rx * sign * 1.1;
        const sz = r.z + samp.rz * sign * 1.1;
        for (let k = 0; k < 2; k++) {
          this.spawnSprite(
            sx, 0.72, sz,
            this.textures.sparkSprite,
            0xffe082,
            0.95, 0.2,
            0.2 + Math.random() * 0.12,
            -samp.tx * 8 + (Math.random() - 0.5) * 6,
            2.5 + Math.random() * 4.5,
            -samp.tz * 8 + (Math.random() - 0.5) * 6,
            18, true, 0.95,
          );
        }
      }
      r.wrongWay = fwdX * samp.tx + fwdZ * samp.tz < -0.35 && Math.abs(r.speed) > 6;

      // Lap tracking
      const curS = samp.s;
      if (r.prevS > this.track.totalLength * 0.78 && curS < this.track.totalLength * 0.22 && (r.lap < 0 || r.totalProgress > this.track.totalLength * 0.5)) {
        r.lap += 1;
        if (r.isPlayer && !isDemo && this.state === 'PLAYING' && this.mode === 'race' && r.lap > 0) {
          this.score += 300;
          if (r.lap >= TOTAL_LAPS) {
            r.finished = true;
            r.finishTime = this.raceTime;
            this.finishGame(true);
          } else if (r.lap === TOTAL_LAPS - 1) {
            soundEngine.playLapChime(false);
            soundEngine.speak('Última vuelta');
            this.showBanner('¡Última vuelta!', 2.4);
          } else {
            soundEngine.playLapChime(false);
            this.showBanner(`Vuelta ${r.lap + 1}/${TOTAL_LAPS}`, 1.8);
          }
        }
      } else if (r.prevS < this.track.totalLength * 0.22 && curS > this.track.totalLength * 0.78 && r.lap > 0) {
        r.lap -= 1;
      }
      r.prevS = curS;
      r.totalProgress = r.lap * this.track.totalLength + curS;
    }

    if (wantShoot) this.fireMinigun(r);
    if (wantRocket) this.fireRocket(r);
    if (wantMine) this.dropMine(r);

    const tgt = this.findBestTarget(r, 105, this.mode === 'openworld');
    if (r.isPlayer) {
      this.lockedTarget = tgt;
      this.lockedTargetName = tgt ? tgt.name : null;
    }
    if (!wantShoot && tgt) {
      r.rig.turret.rotation.y = THREE.MathUtils.damp(
        r.rig.turret.rotation.y,
        normAngle(Math.atan2(r.x - tgt.x, r.z - tgt.z) - r.yaw),
        10,
        dt,
      );
    } else if (!wantShoot) {
      r.rig.turret.rotation.y = THREE.MathUtils.damp(r.rig.turret.rotation.y, 0, 6, dt);
    }

    // Skid marks, soft tire smoke/dust & rain spray
    if (r.drifting) {
      r.skidTimer -= dt;
      if (r.skidTimer <= 0) {
        r.skidTimer = 0.045;
        this.spawnSkidMark(r.x, r.z, r.yaw);
        const dustCol = this.weather === 'rain' ? 0xb8d4e8 : this.trackId === 'canyon' ? 0xc4926c : 0xcbd0d8;
        this.spawnSprite(
          r.x + (Math.random() - 0.5) * 1.4, 0.45, r.z + (Math.random() - 0.5) * 1.4,
          this.textures.smokeSprite, dustCol, 1.3, 3.8, 0.52,
          (Math.random() - 0.5) * 2, 1.8, (Math.random() - 0.5) * 2, -0.5, false, 0.36,
        );
      }
    }
    // Progressive damage VFX: dark smoke (<50%), electric sparks (<50%), rising hood fire (<25%)
    const hpRatio = r.hp / Math.max(1, r.maxHp);
    if (hpRatio < 0.5) {
      r.smokeTimer -= dt;
      if (r.smokeTimer <= 0) {
        r.smokeTimer = hpRatio < 0.25 ? 0.07 : 0.1;
        this.spawnSprite(
          r.x, r.y + 1.35, r.z,
          this.textures.smokeSprite, 0x262930, 1.2, 4.2, 0.88,
          (Math.random() - 0.5) * 1.6, 3.2, (Math.random() - 0.5) * 1.6, -1.2, false, 0.58,
        );
        if (Math.random() < (hpRatio < 0.25 ? 0.65 : 0.3)) {
          this.spawnSprite(
            r.x + (Math.random() - 0.5) * 0.9, r.y + 1.15, r.z + (Math.random() - 0.5) * 0.9,
            this.textures.sparkSprite,
            Math.random() < 0.5 ? 0x7dd3fc : 0xfbbf24,
            0.8, 0.2, 0.26,
            (Math.random() - 0.5) * 7, 3.5 + Math.random() * 4, (Math.random() - 0.5) * 7,
            18, true, 0.9,
          );
        }
        if (hpRatio < 0.25) {
          this.spawnSprite(
            r.x + (Math.random() - 0.5) * 0.6, r.y + 1.2, r.z + (Math.random() - 0.5) * 0.6,
            this.textures.fireSprite,
            Math.random() < 0.5 ? 0xff7722 : 0xffbb33,
            1.25, 0.35, 0.34,
            (Math.random() - 0.5) * 1.5, 4.2 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5,
            -2, true, 0.92,
          );
        }
      }
    }

    // Brake / nitro / night tail-light trails
    if ((throttle < 0 || drift || isBoosting || this.trackId === 'night') && Math.abs(r.speed) > 10 && !r.airborne) {
      r.trailTimer -= dt;
      if (r.trailTimer <= 0) {
        r.trailTimer = 0.036;
        const trailCol = isBoosting ? 0x38bdf8 : throttle < 0 || drift ? 0xff2b2b : 0xdc2626;
        this.spawnLightTrail(r.x, r.z, r.yaw, trailCol);
      }
    }

    // 3D Rig Kinematics + suspension dip on landing
    r.suspensionDip = THREE.MathUtils.damp(r.suspensionDip, 0, 11, dt);
    r.steerAngle = THREE.MathUtils.damp(r.steerAngle, r.steerInput * 0.42, 12, dt);
    r.wheelSpin += r.speed * dt * 1.9;
    r.rig.root.position.set(r.x, r.y, r.z);
    r.rig.root.rotation.y = r.yaw;
    r.rig.root.visible = r.invulnTimer <= 0 || Math.floor(r.invulnTimer * 16) % 2 === 0;
    r.rig.chassis.position.y = -r.suspensionDip;
    r.rig.wheelsFront.forEach((wf) => (wf.rotation.y = r.steerAngle));
    r.rig.wheelsSpin.forEach((ws) => (ws.rotation.x = r.wheelSpin));
    r.rig.chassis.rotation.z = THREE.MathUtils.damp(r.rig.chassis.rotation.z, -r.steerInput * (r.speed / 52) * 0.085, 8.5, dt);
    r.rig.chassis.rotation.x = THREE.MathUtils.damp(
      r.rig.chassis.rotation.x,
      r.airborne ? THREE.MathUtils.clamp(r.vy * 0.025, -0.25, 0.28) : isBoosting ? 0.045 : throttle < 0 ? -0.05 : 0,
      8,
      dt,
    );
    const flLen = isBoosting ? 1.55 + Math.random() * 0.55 : throttle > 0 ? 0.35 + Math.random() * 0.14 : 0.08;
    r.rig.nitroFlames.forEach((fl) => fl.scale.set(isBoosting ? 1.1 : 0.55, isBoosting ? 1.1 : 0.55, flLen));
    r.rig.brakeLights.forEach((bl) => {
      (bl.material as THREE.MeshStandardMaterial).emissiveIntensity = throttle < 0 || drift ? 3.8 : 1.3;
    });
  }

  private handleWorldInteractions(dt: number) {
    // Car-to-car ramming
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (!b.alive) continue;
        if (Math.abs(a.y - b.y) > 3.2) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const minDist = (a.isBoss || b.isBoss ? 5.1 : 3.3);
        if (dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const ov = (minDist - dist) * 0.5;
          if (!a.isBoss) { a.x -= nx * ov; a.z -= nz * ov; }
          if (!b.isBoss) { b.x += nx * ov; b.z += nz * ov; }
          const rel = Math.hypot(a.vx - b.vx, a.vz - b.vz);
          if (rel > 10) {
            const pPush = Math.max(8, rel * 0.55);
            if (!a.isBoss) { a.vx -= nx * pPush * 0.55; a.vz -= nz * pPush * 0.55; }
            if (!b.isBoss) { b.vx += nx * pPush * 0.55; b.vz += nz * pPush * 0.55; }
            this.damageRacer(a, (b.boosting ? 22 : 8) * (rel / 30), b.id);
            this.damageRacer(b, (a.boosting ? 24 : 9) * (rel / 30), a.id);
            this.spawnParticles((a.x + b.x) * 0.5, 0.9, (a.z + b.z) * 0.5, 0xffd275, 8, 12, 0.25);
            if (a.isPlayer || b.isPlayer) {
              soundEngine.playImpact(rel / 22);
              this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.55, rel / 48));
            }
          }
        }
      }
    }

    // Proximity Mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.life -= dt;
      m.armTimer = Math.max(0, m.armTimer - dt);
      m.mesh.rotation.y += dt * 4;
      if (m.life <= 0) {
        this.scene.remove(m.mesh);
        this.mines.splice(i, 1);
        continue;
      }
      if (m.armTimer > 0) continue;
      for (let j = 0; j < this.racers.length; j++) {
        const r = this.racers[j];
        if (!r.alive || r.id === m.ownerId) continue;
        if (Math.hypot(r.x - m.x, r.z - m.z) < 3.4) {
          this.createExplosion(m.x, m.z, 1.25, 0xff3b2f, false);
          this.damageRacer(r, 44, m.ownerId);
          r.vy = 11;
          r.airborne = true;
          this.scene.remove(m.mesh);
          this.mines.splice(i, 1);
          break;
        }
      }
    }

    // Boost Pads
    for (let i = 0; i < this.track.boostPads.length; i++) {
      const pad = this.track.boostPads[i];
      for (let j = 0; j < this.racers.length; j++) {
        const r = this.racers[j];
        if (!r.alive || r.y > 1.8) continue;
        if (Math.hypot(r.x - pad.x, r.z - pad.z) < pad.radius + 1.2 && r.boostTimer <= 0.1) {
          r.boostTimer = 0.85;
          r.nitro = Math.min(100, r.nitro + 20);
          r.speed = Math.max(r.speed, 64);
          if (r.isPlayer && this.state === 'PLAYING') {
            soundEngine.playBoostPad();
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          }
        }
      }
    }

    // Explosive Barrels
    for (let i = 0; i < this.track.barrels.length; i++) {
      const br = this.track.barrels[i];
      if (!br.alive) {
        br.respawnTimer -= dt;
        if (br.respawnTimer <= 0) { br.alive = true; br.mesh.visible = true; }
        continue;
      }
      for (let j = 0; j < this.racers.length; j++) {
        const r = this.racers[j];
        if (!r.alive || r.y > 2.2) continue;
        if (Math.hypot(r.x - br.x, r.z - br.z) < 2.4) {
          this.detonateBarrel(br, r.id);
          break;
        }
      }
    }

    // Pickups
    for (let i = 0; i < this.track.pickups.length; i++) {
      const pk = this.track.pickups[i];
      if (!pk.alive) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) { pk.alive = true; pk.mesh.visible = true; }
        continue;
      }
      pk.mesh.rotation.y += dt * 2.4;
      pk.mesh.position.y = 1.25 + Math.sin(this.elapsedTime * 3.8 + pk.id) * 0.25;
      for (let j = 0; j < this.racers.length; j++) {
        const r = this.racers[j];
        if (!r.alive) continue;
        if (Math.hypot(r.x - pk.x, r.z - pk.z) < 3.0) {
          pk.alive = false;
          pk.mesh.visible = false;
          pk.respawnTimer = 10;
          if (pk.kind === 'rocket') {
            r.rockets = Math.min(r.maxRockets, r.rockets + 2);
            r.mines = Math.min(r.maxMines, r.mines + 1);
            r.oilSlicks = Math.min(r.maxOilSlicks, r.oilSlicks + 1);
            r.flares = Math.min(r.maxFlares, r.flares + 1);
          } else if (pk.kind === 'nitro') {
            r.nitro = Math.min(100, r.nitro + 55);
            if (r.isPlayer) this.overdrive = Math.min(100, this.overdrive + 15);
          } else {
            r.hp = Math.min(r.maxHp, r.hp + 70);
          }
          if (r.isPlayer && this.state === 'PLAYING') {
            soundEngine.playPickup();
            this.score += 100 * this.combo;
            this.showKillFeed(
              pk.kind === 'rocket' ? '+2 Misiles · +1 Mina/Aceite/Bengala' : pk.kind === 'nitro' ? 'Nitro + Furia' : 'Blindaje reparado',
            );
          }
          break;
        }
      }
    }

    // Oil Slick Puddles
    for (let i = this.oilPuddles.length - 1; i >= 0; i--) {
      const o = this.oilPuddles[i];
      o.life -= dt;
      if (o.life <= 0) {
        this.scene.remove(o.mesh);
        this.oilPuddles.splice(i, 1);
        continue;
      }
      for (let j = 0; j < this.racers.length; j++) {
        const r = this.racers[j];
        if (!r.alive || r.y > 1.2 || r.id === o.ownerId || r.oilSpinTimer > 0.3) continue;
        if (Math.hypot(r.x - o.x, r.z - o.z) < 3.4) {
          r.oilSpinTimer = 2.2;
          r.speed *= 0.72;
          if (r.isPlayer) this.showKillFeed('¡Resbalón de aceite!');
        }
      }
    }

    // Active Airstrikes & Falling Bombs
    for (let i = this.airstrikes.length - 1; i >= 0; i--) {
      const a = this.airstrikes[i];
      a.timer -= dt;
      a.ring.scale.setScalar(8.5 + Math.sin(this.elapsedTime * 18) * 1.4);
      if (a.timer <= 0) {
        if (a.bombsDropped < 3) {
          const ox = (Math.random() - 0.5) * 9;
          const oz = (Math.random() - 0.5) * 9;
          const mesh = new THREE.Mesh(this.bombGeo, this.bombMat);
          mesh.position.set(a.x + ox, 34, a.z + oz);
          this.scene.add(mesh);
          this.fallingBombs.push({ mesh, ownerId: a.ownerId, x: a.x + ox, y: 34, z: a.z + oz, vy: -22 });
          a.bombsDropped++;
          a.timer = 0.22;
        } else {
          this.scene.remove(a.ring);
          a.ringMat.dispose();
          this.airstrikes.splice(i, 1);
        }
      }
    }
    for (let i = this.fallingBombs.length - 1; i >= 0; i--) {
      const b = this.fallingBombs[i];
      b.vy -= 48 * dt;
      b.y += b.vy * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      if (b.y <= 0.4) {
        this.createExplosion(b.x, b.z, 1.55, 0xff4518, false);
        this.racers.forEach((r) => {
          if (!r.alive) return;
          const d = Math.hypot(r.x - b.x, r.z - b.z);
          if (d < 14) {
            this.damageRacer(r, (1 - d / 14) * 58, b.ownerId);
            r.vy = 10; r.airborne = true;
          }
        });
        this.scene.remove(b.mesh);
        this.fallingBombs.splice(i, 1);
      }
    }

    // Escort Support Drone (unlocked at 3+ kill streak — hovers above & beside player car)
    if (this.droneTimer > 0 && this.player.alive && this.state === 'PLAYING') {
      this.droneTimer -= dt;
      this.escortDrone.visible = true;
      const rightX = Math.cos(this.player.yaw);
      const rightZ = -Math.sin(this.player.yaw);
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      const sway = Math.sin(this.elapsedTime * 2.4) * 0.65;
      const dx = this.player.x + rightX * (2.6 + sway) - fwdX * 1.4;
      const dz = this.player.z + rightZ * (2.6 + sway) - fwdZ * 1.4;
      this.escortDrone.position.set(dx, this.player.y + 3.45 + Math.sin(this.elapsedTime * 4.5) * 0.22, dz);
      this.escortDrone.rotation.y = this.player.yaw;
      const r0 = this.escortDrone.getObjectByName('droneRotor0');
      const r1 = this.escortDrone.getObjectByName('droneRotor1');
      if (r0) r0.rotation.y += dt * 28;
      if (r1) r1.rotation.y -= dt * 28;
      this.droneFireTimer -= dt;
      if (this.droneFireTimer <= 0) {
        const tgt = this.findBestTarget(this.player, 75, true);
        if (tgt) {
          this.droneFireTimer = 0.26;
          const yaw = Math.atan2(dx - tgt.x, dz - tgt.z);
          this.escortDrone.rotation.y = yaw;
          const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
          mesh.position.set(dx, this.escortDrone.position.y, dz);
          mesh.rotation.y = yaw;
          this.scene.add(mesh);
          this.projectiles.push({
            mesh, kind: 'bullet', ownerId: this.player.id, targetId: null,
            x: dx, y: this.escortDrone.position.y, z: dz,
            vx: -Math.sin(yaw) * 102, vz: -Math.cos(yaw) * 102,
            damage: 10, life: 1.0,
          });
        }
      }
    } else {
      this.escortDrone.visible = false;
    }
  }

  private detonateBarrel(br: { x: number; z: number; alive: boolean; mesh: THREE.Mesh; respawnTimer: number }, attackerId: string | null) {
    if (!br.alive) return;
    br.alive = false;
    br.mesh.visible = false;
    br.respawnTimer = 14;
    this.createExplosion(br.x, br.z, 1.15, 0xff5a1f, false);
    if (attackerId === 'player') this.score += 75 * this.combo;
    this.racers.forEach((r) => {
      if (!r.alive) return;
      const d = Math.hypot(r.x - br.x, r.z - br.z);
      if (d < 11) {
        this.damageRacer(r, (1 - d / 11) * 40, attackerId);
        r.vx += ((r.x - br.x) / (d || 1)) * 18;
        r.vz += ((r.z - br.z) / (d || 1)) * 18;
      }
    });
    // Chain reaction to nearby explosive barrels
    this.track.barrels.forEach((other) => {
      if (other.alive && Math.hypot(other.x - br.x, other.z - br.z) < 14) {
        this.detonateBarrel(other, attackerId);
      }
    });
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.mesh); this.projectiles.splice(i, 1); continue; }

      if (p.kind === 'rocket') {
        if (p.targetId) {
          const tgt = this.racers.find((r) => r.id === p.targetId && r.alive);
          if (tgt) {
            const desired = Math.atan2(p.x - tgt.x, p.z - tgt.z);
            const cur = Math.atan2(-p.vx, -p.vz);
            const next = cur + normAngle(desired - cur) * Math.min(1, dt * 7.2);
            const spd = Math.hypot(p.vx, p.vz);
            p.vx = -Math.sin(next) * spd;
            p.vz = -Math.cos(next) * spd;
            p.mesh.rotation.y = next;
          }
        }
        if (Math.random() < 0.72) {
          this.spawnSprite(
            p.x, p.y, p.z,
            this.textures.smokeSprite, 0xe8d9c8, 0.9, 2.8, 0.42,
            (Math.random() - 0.5) * 1.2, 1.2, (Math.random() - 0.5) * 1.2, -0.8, false, 0.44,
          );
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let hit = false;
      for (let b = 0; b < this.track.barrels.length; b++) {
        const br = this.track.barrels[b];
        if (!br.alive) continue;
        if (Math.hypot(p.x - br.x, p.z - br.z) < 1.55) {
          this.detonateBarrel(br, p.ownerId);
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (let r = 0; r < this.racers.length; r++) {
          const rc = this.racers[r];
          if (!rc.alive || rc.id === p.ownerId) continue;
          const rad = (rc.isBoss ? 4.4 : 2.3) + (p.kind === 'rocket' ? 0.65 : 0);
          if (Math.hypot(p.x - rc.x, p.z - rc.z) < rad) {
            // Shield Parry / Rocket Deflection!
            if (rc.shieldTimer > 0 && p.kind === 'rocket') {
              p.vx = -p.vx * 1.15;
              p.vz = -p.vz * 1.15;
              p.targetId = p.ownerId;
              p.ownerId = rc.id;
              p.life = 2.6;
              this.spawnRing(rc.x, rc.z, 1.2, 0x38bdf8, 1.2, 4.4, 0.28);
              if (rc.isPlayer) {
                soundEngine.playRicochet();
                this.showKillFeed('¡Misil devuelto!');
              }
              break;
            }
            this.damageRacer(rc, p.damage, p.ownerId);
            if (p.kind === 'rocket') this.createExplosion(p.x, p.z, 1.05, 0xff5a1f, false);
            else this.spawnParticles(p.x, p.y, p.z, 0xffd275, 4, 10, 0.22);
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateEffects(dt: number) {
    // Weather Particles follow camera smoothly
    if (this.weatherPoints) {
      const posAttr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const isRain = this.weather === 'rain';
      for (let i = 0; i < arr.length; i += 3) {
        if (isRain) {
          arr[i + 1] -= 42 * dt;
          arr[i] += 6 * dt;
        } else {
          arr[i] += 28 * dt;
          arr[i + 2] += 10 * dt;
          arr[i + 1] -= 2.5 * dt;
        }
        if (arr[i + 1] < 0) arr[i + 1] = 28;
        if (arr[i] > 45) arr[i] = -45;
        if (arr[i + 2] > 45) arr[i + 2] = -45;
      }
      posAttr.needsUpdate = true;
      this.weatherPoints.position.set(this.player.x, 0, this.player.z);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        pt.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      if (pt.y < 0.12) {
        pt.y = 0.12;
        if (pt.bounce) {
          pt.vy = Math.abs(pt.vy) * 0.45;
          pt.vx *= 0.72;
          pt.vz *= 0.72;
        }
      }
      pt.mesh.position.set(pt.x, pt.y, pt.z);
      pt.mesh.rotation.x += dt * pt.rotVx;
      pt.mesh.rotation.z += dt * pt.rotVz;
      const ratio = Math.max(0, pt.life / pt.maxLife);
      pt.mat.opacity = ratio;
      pt.mesh.scale.setScalar(pt.scale * (pt.grow > 0 ? 1 + (1 - ratio) * pt.grow : pt.bounce ? 1 : ratio));
    }

    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.sprite);
        s.mat.dispose();
        this.sprites.splice(i, 1);
        continue;
      }
      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.sprite.position.set(s.x, s.y, s.z);
      const t = 1 - s.life / s.maxLife;
      s.sprite.scale.setScalar(THREE.MathUtils.lerp(s.startSize, s.endSize, 1 - Math.pow(1 - t, 2)));
      s.mat.opacity = s.startOpacity * (1 - t);
      s.mat.rotation += s.spin * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) { this.scene.remove(r.mesh); r.mat.dispose(); this.rings.splice(i, 1); continue; }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, 1 - Math.pow(1 - t, 3)));
      r.mat.opacity = (1 - t) * 0.88;
    }

    for (let i = this.lightTrails.length - 1; i >= 0; i--) {
      const lt = this.lightTrails[i];
      lt.life -= dt;
      if (lt.life <= 0) { this.scene.remove(lt.mesh); lt.mat.dispose(); this.lightTrails.splice(i, 1); continue; }
      lt.mat.opacity = (lt.life / lt.maxLife) * 0.62;
    }

    // 3D lock-on reticle & laser beam
    const showLock = this.state === 'PLAYING' && this.player.alive && this.lockedTarget && this.lockedTarget.alive;
    if (showLock && this.lockedTarget) {
      this.lockReticle.visible = true;
      this.lockReticle.position.set(this.lockedTarget.x, this.lockedTarget.y + 0.45, this.lockedTarget.z);
      this.lockReticle.rotation.z = this.elapsedTime * 3.4;
      const pulse = 1 + Math.sin(this.elapsedTime * 11) * 0.08;
      this.lockReticle.scale.setScalar(pulse * (this.lockedTarget.isBoss ? 1.65 : 1));

      this.lockLaser.visible = true;
      const posAttr = this.lockLaser.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, this.player.x, this.player.y + 1.55, this.player.z);
      posAttr.setXYZ(1, this.lockedTarget.x, this.lockedTarget.y + 1.25, this.lockedTarget.z);
      posAttr.needsUpdate = true;
    } else {
      this.lockReticle.visible = false;
      this.lockLaser.visible = false;
    }

    // Incoming missile warning
    const wasIncoming = this.incomingMissile;
    this.incomingMissile =
      this.state === 'PLAYING' &&
      this.player.alive &&
      this.projectiles.some((p) => p.kind === 'rocket' && p.targetId === 'player' && p.ownerId !== 'player');
    if (this.incomingMissile) {
      soundEngine.playMissileWarning();
      if (!wasIncoming) soundEngine.speak('Misil entrante');
    }

    // Lightning flashes synced with thunder in rain weather
    if (this.weather === 'rain' && (this.state === 'PLAYING' || this.state === 'TITLE_MENU')) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 6 + Math.random() * 8;
        this.lightningFlash = 1.0;
        if (this.state === 'PLAYING') soundEngine.playThunder();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
        this.hemiLight.intensity = 1.15 + this.lightningFlash * 3.6;
        this.keyLight.intensity = this.track.keyLightIntensity + this.lightningFlash * 4.5;
      } else {
        this.hemiLight.intensity = 1.15;
        this.keyLight.intensity = this.track.keyLightIntensity;
      }
    }

    this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
    const mzRatio = this.muzzleLightTimer / 0.065;
    this.muzzleLight.intensity = mzRatio * 18;
    (this.muzzleSprite.material as THREE.SpriteMaterial).opacity = mzRatio;
    this.explosionLightTimer = Math.max(0, this.explosionLightTimer - dt);
    this.explosionLight.intensity = (this.explosionLightTimer / 0.5) * 42;
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9, dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    if (this.damageFlash <= 0.02) this.damageAngle = null;
    this.hitmarker = Math.max(0, this.hitmarker - dt * 7.2);
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 6 * dt);
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    if (this.state === 'PLAYING') {
      if (this.activeEvent) {
        this.activeEvent.life -= dt;
        const crate = this.activeEvent.mesh.getObjectByName('eventCrate');
        if (crate) {
          crate.rotation.y += dt * 1.9;
          crate.position.y = 1.6 + Math.sin(this.elapsedTime * 3.2) * 0.28;
        }
        const dx = this.player.x - this.activeEvent.x;
        const dz = this.player.z - this.activeEvent.z;
        if (this.player.alive && dx * dx + dz * dz < 4.8 * 4.8) {
          this.earnedCredits += 250;
          this.save.credits += 250;
          this.score += 350 * this.combo;
          this.player.rockets = Math.min(this.player.maxRockets, this.player.rockets + 2);
          this.player.flares = Math.min(this.player.maxFlares, this.player.flares + 1);
          this.player.nitro = Math.min(100, this.player.nitro + 40);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 65);
          if (!this.save.stats) this.save.stats = { ...DEFAULT_STATS };
          this.save.stats.eventsCompleted += 1;
          writeSave(this.save);
          this.spawnRing(this.activeEvent.x, this.activeEvent.z, 0.35, 0xfbbf24, 0.8, 5.2, 0.45);
          soundEngine.playPickup();
          soundEngine.speak('Suministro asegurado');
          this.showKillFeed('¡Suministro táctico! +250 CR');
          this.clearActiveEvent();
          this.eventTimer = 26;
        } else if (this.activeEvent.life <= 0) {
          this.clearActiveEvent();
          this.eventTimer = 22;
        }
      } else {
        this.eventTimer -= dt;
        if (this.eventTimer <= 0) this.spawnDynamicEvent();
      }
    }
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);

    if (this.state === 'GARAGE') {
      const orbitA = this.elapsedTime * 0.42;
      _camPosTarget.set(p.x + Math.cos(orbitA) * 9.5, 3.6, p.z + Math.sin(orbitA) * 9.5);
      _camLookTarget.set(p.x, 1.35, p.z);
      this.camera.position.lerp(_camPosTarget, Math.min(1, dt * 6));
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 5, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.state === 'TITLE_MENU' || this.state === 'GAME_OVER') {
      const orbitA = this.elapsedTime * 0.25;
      _camPosTarget.set(p.x + Math.cos(orbitA) * 19, 8.8 + Math.sin(orbitA * 0.6) * 2.2, p.z + Math.sin(orbitA) * 19);
      _camLookTarget.set(p.x + fx * 3, 1.3, p.z + fz * 3);
      this.camera.position.lerp(_camPosTarget, Math.min(1, dt * 3.5));
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 5, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.photoMode && this.state === 'PLAYING') {
      const orbitA = this.elapsedTime * 0.65;
      _camPosTarget.set(p.x + Math.cos(orbitA) * 10.5, p.y + 3.6, p.z + Math.sin(orbitA) * 10.5);
      _camLookTarget.set(p.x, p.y + 1.25, p.z);
      this.camera.position.lerp(_camPosTarget, Math.min(1, dt * 7));
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 6, dt);
      this.camera.updateProjectionMatrix();
    } else {
      const rush = Math.min(1, Math.abs(p.speed) / 48);
      const dist = (this.cameraMode === 'low' ? 9.6 : this.cameraMode === 'wide' ? 19.2 : 13.6) - rush * 1.6;
      const height = this.cameraMode === 'low' ? 3.8 : this.cameraMode === 'wide' ? 9.6 : 6.2 - rush * 0.9;
      const boostPull = p.boosting ? 2.2 : 0;
      _camPosTarget.set(p.x - fx * (dist + boostPull), p.y + height, p.z - fz * (dist + boostPull));
      _camLookTarget.set(p.x + fx * 7.5, p.y + 1.4, p.z + fz * 7.5);
      const k = this.state === 'COUNTDOWN' ? 5 : 8.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, k, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, k, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, k, dt);
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 0.9;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.camera.lookAt(_camLookTarget.x + sx, _camLookTarget.y + sy, _camLookTarget.z);
      const targetFov = p.boosting ? 84 : 56 + rush * rush * 18;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    this.keyLight.position.set(p.x - 52, 48, p.z - 42);
    this.keyLight.target.position.set(p.x, 0, p.z);
  }

  private emitHud() {
    const standings = this.getSortedStandings();
    const posIdx = standings.findIndex((s) => s.isPlayer);
    const cdMult = Math.pow(0.88, this.save.upgrades.recharge);
    this.onHudUpdate({
      state: this.state,
      mode: this.mode,
      trackId: this.trackId,
      weather: this.weather,
      difficulty: this.difficulty,
      cameraMode: this.cameraMode,
      muted: soundEngine.isMuted(),
      musicMuted: soundEngine.isMusicMuted(),
      voiceMuted: soundEngine.isVoiceMuted(),
      quality: this.quality,
      photoMode: this.photoMode,
      keyBindings: { ...this.keyBindings },
      nemesisName: this.nemesisId ? (this.racers.find((r) => r.id === this.nemesisId && !r.eliminated)?.name ?? null) : null,
      eventLabel: this.activeEvent ? this.activeEvent.label : null,
      stats: { ...(this.save.stats ?? DEFAULT_STATS) },
      autoFire: this.autoFire,
      webglError: this.webglError,
      credits: this.save.credits,
      earnedCredits: this.earnedCredits,
      unlockedVehicles: [...this.save.unlockedVehicles],
      selectedVehicle: this.save.selectedVehicle,
      selectedPaint: this.save.selectedPaint,
      selectedSpoiler: this.save.selectedSpoiler ?? 'gt',
      selectedNeon: this.save.selectedNeon ?? 'auto',
      selectedWeapon: this.save.selectedWeapon ?? 'minigun',
      radioTrack: soundEngine.getRadioTrack(),
      radioName: RADIO_TRACKS[soundEngine.getRadioTrack()] ?? RADIO_TRACKS[0],
      upgrades: { ...this.save.upgrades },
      speedKmh: Math.round(Math.abs(this.player.speed) * 3.6),
      gear: soundEngine.getGear(),
      rpm: soundEngine.getRpm(),
      hp: Math.ceil(Math.max(0, this.player.hp)),
      maxHp: Math.ceil(this.player.maxHp),
      nitro: Math.floor(this.player.nitro),
      rockets: this.player.rockets,
      maxRockets: this.player.maxRockets,
      mines: this.player.mines,
      maxMines: this.player.maxMines,
      oilSlicks: this.player.oilSlicks,
      maxOilSlicks: this.player.maxOilSlicks,
      flares: this.player.flares,
      maxFlares: this.player.maxFlares,
      airstrikeReady: Math.max(0, Math.min(1, 1 - this.player.airstrikeCooldown / (18 * cdMult))),
      empReady: Math.max(0, Math.min(1, 1 - this.player.empCooldown / (10 * cdMult))),
      shieldReady: Math.max(0, Math.min(1, 1 - this.player.shieldCooldown / (12 * cdMult))),
      lives: this.player?.lives ?? 5,
      aliveCount: this.racers.filter((r) => !r.eliminated).length,
      outsideZone: this.mode === 'openworld' && !!this.player && Math.hypot(this.player.x, this.player.z) > this.zoneRadius,
      overdrive: Math.floor(this.overdrive),
      overdriveActive: this.overdriveTimer > 0,
      droneActive: this.droneTimer > 0,
      shieldActive: this.player.shieldTimer > 0,
      empStunned: this.player.empStunTimer > 0,
      oilSpinning: this.player.oilSpinTimer > 0,
      airborne: this.player.airborne,
      drifting: this.player.drifting,
      boosting: this.player.boosting,
      respawning: !this.player.alive,
      wrongWay: this.player.wrongWay,
      incomingMissile: this.incomingMissile,
      hitmarker: this.hitmarker,
      hitmarkerCrit: this.hitmarkerCrit,
      damageFlash: this.damageFlash,
      damageAngle: this.damageAngle,
      lockedTargetName: this.lockedTargetName,
      position: posIdx >= 0 ? posIdx + 1 : 1,
      totalRacers: standings.length,
      lap: Math.min(TOTAL_LAPS, Math.max(1, this.player.lap + 1)),
      totalLaps: TOTAL_LAPS,
      raceTime: this.raceTime,
      elimTimer: Math.max(0, Math.ceil(this.elimTimer)),
      kills: this.player.kills,
      streak: this.streak,
      combo: this.combo,
      score: Math.floor(this.score),
      highScore: this.save.highScore,
      bestTime: this.save.bestTime,
      isNewRecord: this.isNewRecord,
      victory: this.victory,
      bossHp: this.boss ? Math.ceil(Math.max(0, this.boss.hp)) : 0,
      bossMaxHp: this.boss ? Math.ceil(this.boss.maxHp) : 0,
      bossName: this.boss ? this.boss.name : null,
      bossWave: this.bossWave,
      isOpenWorld: this.track.isOpenWorld,
      worldRadius: OPEN_WORLD_RADIUS,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      banner: this.banner,
      killFeed: this.killFeed,
      trackOutline: this.track.minimapOutline,
      minimapBounds: this.track.minimapBounds,
      racers: this.racers.filter((r) => !r.eliminated).map((r) => ({
        id: r.id,
        x: r.x,
        z: r.z,
        color: r.colorHex,
        isPlayer: r.isPlayer,
        isBoss: r.isBoss,
        alive: r.alive,
      })),
      standings,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) { this.frameId = window.setTimeout(cb, 80); return; }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) { if (sync) gl.deleteSync(sync); return; }
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
      else { if (sync) gl.deleteSync(sync); this.frameId = window.setTimeout(cb, 80); }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    const rawDt = Math.min(Math.max((now - this.lastTimestamp) / 1000, 0.001), 0.05);
    this.lastTimestamp = now;

    if (this.slowMoTimer > 0) this.slowMoTimer -= rawDt;
    soundEngine.setCinematicFilter(this.slowMoTimer > 0 || this.photoMode || this.state === 'PAUSED');
    const dt =
      this.photoMode && this.state === 'PLAYING'
        ? rawDt * 0.12
        : this.slowMoTimer > 0
          ? rawDt * 0.4
          : rawDt;
    this.elapsedTime += this.photoMode ? rawDt * 0.5 : dt;
    this.track?.update(this.elapsedTime);

    if (this.bannerTimer > 0) { this.bannerTimer -= rawDt; if (this.bannerTimer <= 0) this.banner = null; }
    if (this.killFeedTimer > 0) { this.killFeedTimer -= rawDt; if (this.killFeedTimer <= 0) this.killFeed = null; }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
    } else if (this.state === 'TITLE_MENU') {
      this.racers.forEach((r) => this.updateRacerPhysics(r, dt, true));
      this.handleWorldInteractions(dt);
      this.updateProjectiles(dt);
      this.updateEffects(dt);
      soundEngine.setEngineState(0, false, false);
    } else if (this.state === 'GARAGE') {
      this.updateEffects(dt);
      soundEngine.setEngineState(0, false, false);
    } else if (this.state === 'COUNTDOWN') {
      this.countdownTimer -= rawDt;
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt && cInt >= 1) {
        this.lastCountdownInt = cInt;
        soundEngine.playCountdown(false);
        this.setGantryColor(cInt === 1 ? 0xfbbf24 : 0xe63535, 2.5);
        this.emitHud();
      }
      this.racers.forEach((r) => this.updateRacerPhysics(r, dt, false));
      this.updateEffects(dt);
      soundEngine.setEngineState(0.18, false, false);
      if (this.countdownTimer <= 0) {
        this.state = 'PLAYING';
        soundEngine.playCountdown(true);
        this.setGantryColor(0x10b981, 2.8);
        this.showBanner(this.mode === 'openworld' ? '¡Último en pie gana!' : '¡YA!', 1.5);
        this.emitHud();
      }
    } else if (this.state === 'PLAYING') {
      this.raceTime += dt;
      this.racers.forEach((r) => this.updateRacerPhysics(r, dt, false));
      this.handleWorldInteractions(dt);
      this.updateProjectiles(dt);
      this.updateEffects(dt);

      // Elimination Mode timer
      if (this.mode === 'elimination') {
        this.elimTimer -= dt;
        if (this.elimTimer <= 0) {
          this.elimTimer = ELIM_INTERVAL;
          const active = this.racers.filter((r) => !r.eliminated && !r.isBoss);
          if (active.length > 1) {
            active.sort((a, b) => a.totalProgress - b.totalProgress);
            const last = active[0];
            last.eliminated = true;
            this.explodeRacer(last, null);
            soundEngine.playAlarm();
            if (last.isPlayer) {
              if (this.state === 'PLAYING') this.finishGame(false);
            } else {
              this.showBanner(`Eliminado: ${last.name}`, 2.5);
              if (active.length - 1 === 1) this.finishGame(true);
            }
          }
        }
      }

      // Open World Convoy Boss spawn
      if (this.mode === 'openworld' && !this.boss && this.convoySpawnTimer < 0) {
        this.convoySpawnTimer -= dt;
        if (this.convoySpawnTimer <= 0) this.spawnConvoyBoss();
      }

      soundEngine.setEngineState(Math.abs(this.player.speed) / 48, this.player.boosting, this.player.drifting);
    } else if (this.state === 'GAME_OVER') {
      this.updateEffects(dt);
      soundEngine.setEngineState(0, false, false);
    }

    this.updateZone(dt);
    this.updateCamera(rawDt);
    this.trackPerformance(rawDt);

    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.06 && (this.state === 'PLAYING' || this.state === 'COUNTDOWN')) {
      this.hudAccum = 0;
      this.emitHud();
    }

    if (this.cinematicPass) {
      const u = this.cinematicPass.uniforms;
      u.uTime.value = this.elapsedTime;
      u.uBoost.value = this.player?.boosting ? 1.0 : Math.min(1.0, Math.abs(this.player?.speed ?? 0) / 55) * 0.5;
      u.uShake.value = Math.min(1.0, this.shakeIntensity);
      u.uRain.value = this.weather === 'rain' ? 1.0 : 0.0;
      if (this.trackId === 'night') u.uTint.value.setRGB(0.92, 0.96, 1.08);
      else if (this.trackId === 'coast') u.uTint.value.setRGB(0.95, 1.01, 1.05);
      else u.uTint.value.setRGB(1.06, 0.96, 0.89);
    }

    if (
      !this.isSoftwareGl &&
      this.quality === 'high' &&
      this.cubeCamera &&
      this.cubeRT &&
      this.player &&
      ++this.cubeFrameCounter % 12 === 0
    ) {
      this.cubeCamera.position.set(this.player.x, this.player.y + 1.35, this.player.z);
      const prevVis = this.player.rig.root.visible;
      this.player.rig.root.visible = false;
      this.cubeCamera.update(this.renderer, this.scene);
      this.player.rig.root.visible = prevVis;
      this.player.rig.bodyMaterials.forEach((m) => {
        if (m.envMap !== this.cubeRT!.texture) {
          m.envMap = this.cubeRT!.texture;
          m.needsUpdate = true;
        }
      });
    }

    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.composer.render();
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    soundEngine.setEngineState(0, false, false);
    soundEngine.setMusicActive(false);
    soundEngine.setCinematicFilter(false);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointerup', this.handlePointerUp);
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
      this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    }
    this.clearEffects();
    this.rebuildWeather(null);
    this.racers.forEach((r) => r.rig.dispose());
    this.track?.dispose();
    this.envRT?.dispose();
    this.cubeRT?.dispose();
    this.textures?.dispose();
    if (this.muzzleSprite) (this.muzzleSprite.material as THREE.Material).dispose();
    this.lockReticle?.geometry.dispose();
    (this.lockReticle?.material as THREE.Material | undefined)?.dispose();
    this.lockLaser?.geometry.dispose();
    (this.lockLaser?.material as THREE.Material | undefined)?.dispose();
    this.bulletGeo?.dispose(); this.bulletMat?.dispose(); this.laserMat?.dispose();
    this.rocketGeo?.dispose(); this.rocketMat?.dispose();
    this.mineGeo?.dispose(); this.mineMat?.dispose();
    this.particleGeo?.dispose(); this.chunkGeo?.dispose();
    this.skidGeo?.dispose(); this.skidMat?.dispose();
    this.scorchGeo?.dispose(); this.scorchMat?.dispose();
    this.trailGeo?.dispose();
    this.oilGeo?.dispose(); this.oilMat?.dispose();
    this.bombGeo?.dispose(); this.bombMat?.dispose();
    if (this.escortDrone) {
      this.escortDrone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    }
    this.ringGeo?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
