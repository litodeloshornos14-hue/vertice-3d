export type GameState =
  | 'TITLE_MENU'
  | 'GARAGE'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAME_OVER';

export type GameMode = 'race' | 'elimination' | 'destruction' | 'openworld';

export type TrackId = 'canyon' | 'night' | 'coast';

export type WeatherId = 'clear' | 'sandstorm' | 'rain';

export type Difficulty = 'normal' | 'hard' | 'chaos';

export type VehicleId = 'interceptor' | 'muscle' | 'juggernaut' | 'hypercar' | 'buggy';

export type SpoilerStyle = 'gt' | 'ducktail' | 'none';

export type WeaponType = 'minigun' | 'shotgun' | 'laser';

export type NeonColorId = 'auto' | 'amber' | 'cyan' | 'crimson' | 'lime' | 'violet' | 'off';

export type CameraMode = 'chase' | 'low' | 'wide';

export type UpgradeKey = 'engine' | 'armor' | 'weapons' | 'recharge';

export type QualityLevel = 'high' | 'medium' | 'low';

export type KeyAction =
  | 'accel'
  | 'brake'
  | 'left'
  | 'right'
  | 'drift'
  | 'boost'
  | 'fire'
  | 'rocket'
  | 'mine'
  | 'emp'
  | 'shield'
  | 'oil'
  | 'airstrike'
  | 'flares'
  | 'camera'
  | 'target'
  | 'pause';

export type KeyBindings = Record<KeyAction, string>;

export interface CareerStats {
  racesPlayed: number;
  wins: number;
  totalKills: number;
  nemesisRevenges: number;
  bestCombo: number;
  totalCreditsEarned: number;
  eventsCompleted: number;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  role: string;
  speedRating: number; // 1..10
  armorRating: number; // 1..10
  handlingRating: number; // 1..10
  maxHp: number;
  speedMult: number;
  accelMult: number;
  handlingMult: number;
  damageMult: number;
  cost: number; // 0 = unlocked by default
}

export interface PaintSwatch {
  id: string;
  name: string;
  primary: number;
  accent: number;
  trim: number;
  flame: number;
  swatchHex: string;
}

export interface MinimapPoint {
  x: number;
  z: number;
}

export interface MinimapRacer {
  id: string;
  x: number;
  z: number;
  color: string;
  isPlayer: boolean;
  isBoss?: boolean;
  alive: boolean;
}

export interface StandingEntry {
  name: string;
  color: string;
  isPlayer: boolean;
  kills: number;
  finished: boolean;
  eliminated: boolean;
  lap: number;
  progress: number;
}

export interface HudSnapshot {
  state: GameState;
  mode: GameMode;
  trackId: TrackId;
  weather: WeatherId;
  difficulty: Difficulty;
  cameraMode: CameraMode;
  muted: boolean;
  musicMuted: boolean;
  voiceMuted: boolean;
  quality: QualityLevel;
  photoMode: boolean;
  autoFire: boolean;
  keyBindings: KeyBindings;
  webglError: string | null;

  // Garage & progression
  credits: number;
  earnedCredits: number;
  unlockedVehicles: VehicleId[];
  selectedVehicle: VehicleId;
  selectedPaint: string;
  selectedSpoiler: SpoilerStyle;
  selectedNeon: NeonColorId;
  selectedWeapon: WeaponType;
  radioTrack: number;
  radioName: string;
  upgrades: Record<UpgradeKey, number>;

  // Player telemetry
  speedKmh: number;
  gear: number; // 1..5
  rpm: number; // 0..1
  hp: number;
  maxHp: number;
  nitro: number; // 0..100
  rockets: number;
  maxRockets: number;
  mines: number;
  maxMines: number;
  oilSlicks: number;
  maxOilSlicks: number;
  flares: number;
  maxFlares: number;
  airstrikeReady: number; // 0..1
  empReady: number; // 0..1
  shieldReady: number; // 0..1
  overdrive: number; // 0..100
  overdriveActive: boolean;
  droneActive: boolean;
  shieldActive: boolean;
  empStunned: boolean;
  oilSpinning: boolean;
  airborne: boolean;
  drifting: boolean;
  lives: number;
  aliveCount: number;
  outsideZone: boolean;
  boosting: boolean;
  respawning: boolean;
  wrongWay: boolean;
  incomingMissile: boolean;
  hitmarker: number; // 0..1 flash
  hitmarkerCrit: boolean;
  damageFlash: number;
  damageAngle: number | null; // radians relative to player heading
  lockedTargetName: string | null;

  // Race / Open World stats
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  elimTimer: number;
  kills: number;
  streak: number;
  combo: number;
  score: number;
  highScore: number;
  bestTime: number | null;
  isNewRecord: boolean;
  victory: boolean;
  bossHp: number;
  bossMaxHp: number;
  bossName: string | null;
  bossWave: number;
  nemesisName: string | null;
  eventLabel: string | null;
  isOpenWorld: boolean;
  worldRadius: number;

  // Career stats
  stats: CareerStats;

  // Announcements
  countdownValue: number;
  banner: string | null;
  killFeed: string | null;

  // Minimap & Standings
  trackOutline: MinimapPoint[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  racers: MinimapRacer[];
  standings: StandingEntry[];
}

export interface SaveData {
  highScore: number;
  bestTime: number | null;
  muted: boolean;
  musicMuted?: boolean;
  voiceMuted?: boolean;
  quality?: QualityLevel;
  stats?: CareerStats;
  mode: GameMode;
  trackId: TrackId;
  weather: WeatherId;
  difficulty: Difficulty;
  credits: number;
  unlockedVehicles: VehicleId[];
  selectedVehicle: VehicleId;
  selectedPaint: string;
  selectedSpoiler?: SpoilerStyle;
  selectedNeon?: NeonColorId;
  selectedWeapon?: WeaponType;
  radioTrack?: number;
  upgrades: Record<UpgradeKey, number>;
  keyBindings?: Partial<KeyBindings>;
}
