import {
  CareerStats,
  KeyAction,
  KeyBindings,
  NeonColorId,
  PaintSwatch,
  QualityLevel,
  SaveData,
  SpoilerStyle,
  UpgradeKey,
  VehicleId,
  VehicleSpec,
  WeaponType,
} from './types';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  accel: 'KeyW',
  brake: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  drift: 'Space',
  boost: 'ShiftLeft',
  fire: 'KeyF',
  rocket: 'KeyE',
  mine: 'KeyQ',
  emp: 'KeyV',
  shield: 'KeyB',
  oil: 'KeyG',
  airstrike: 'KeyT',
  flares: 'KeyU',
  camera: 'KeyC',
  target: 'KeyR',
  pause: 'KeyP',
};

export const KEY_ACTION_META: Array<{ action: KeyAction; label: string; group: 'drive' | 'combat' | 'util' }> = [
  { action: 'accel', label: 'Acelerar', group: 'drive' },
  { action: 'brake', label: 'Frenar / Reversa', group: 'drive' },
  { action: 'left', label: 'Girar izquierda', group: 'drive' },
  { action: 'right', label: 'Girar derecha', group: 'drive' },
  { action: 'drift', label: 'Derrape', group: 'drive' },
  { action: 'boost', label: 'Nitro', group: 'drive' },
  { action: 'fire', label: 'Disparar arma', group: 'combat' },
  { action: 'rocket', label: 'Lanzar misil', group: 'combat' },
  { action: 'mine', label: 'Soltar mina', group: 'combat' },
  { action: 'emp', label: 'Pulso EMP', group: 'combat' },
  { action: 'shield', label: 'Escudo', group: 'combat' },
  { action: 'oil', label: 'Aceite', group: 'combat' },
  { action: 'airstrike', label: 'Ataque aéreo', group: 'combat' },
  { action: 'flares', label: 'Bengalas', group: 'combat' },
  { action: 'camera', label: 'Cambiar cámara', group: 'util' },
  { action: 'target', label: 'Cambiar objetivo', group: 'util' },
  { action: 'pause', label: 'Pausar', group: 'util' },
];

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const map: Record<string, string> = {
    Space: 'Espacio',
    ShiftLeft: 'Shift Izq',
    ShiftRight: 'Shift Der',
    ControlLeft: 'Ctrl Izq',
    ControlRight: 'Ctrl Der',
    AltLeft: 'Alt Izq',
    AltRight: 'Alt Der',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'Enter',
    Backspace: 'Retroceso',
    Tab: 'Tab',
  };
  return map[code] ?? code;
}

export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  interceptor: {
    id: 'interceptor',
    name: 'Vértigo RS',
    role: 'Interceptor ligero',
    speedRating: 10,
    armorRating: 5,
    handlingRating: 9,
    maxHp: 190,
    speedMult: 1.12,
    accelMult: 1.15,
    handlingMult: 1.14,
    damageMult: 0.95,
    cost: 0,
  },
  muscle: {
    id: 'muscle',
    name: 'Forajido V8',
    role: 'Muscle de combate',
    speedRating: 8,
    armorRating: 7,
    handlingRating: 8,
    maxHp: 240,
    speedMult: 1.0,
    accelMult: 1.0,
    handlingMult: 1.0,
    damageMult: 1.06,
    cost: 0,
  },
  buggy: {
    id: 'buggy',
    name: 'Nómada X',
    role: 'Buggy de asalto',
    speedRating: 9,
    armorRating: 6,
    handlingRating: 10,
    maxHp: 215,
    speedMult: 1.06,
    accelMult: 1.22,
    handlingMult: 1.2,
    damageMult: 1.0,
    cost: 1600,
  },
  juggernaut: {
    id: 'juggernaut',
    name: 'Coloso Mk4',
    role: 'Blindado de asalto',
    speedRating: 6,
    armorRating: 10,
    handlingRating: 6,
    maxHp: 340,
    speedMult: 0.89,
    accelMult: 0.86,
    handlingMult: 0.82,
    damageMult: 1.24,
    cost: 2500,
  },
  hypercar: {
    id: 'hypercar',
    name: 'Valkiria GT',
    role: 'Hipercoche de pista',
    speedRating: 10,
    armorRating: 6,
    handlingRating: 10,
    maxHp: 225,
    speedMult: 1.18,
    accelMult: 1.24,
    handlingMult: 1.18,
    damageMult: 1.12,
    cost: 4200,
  },
};

export const SPOILER_OPTIONS: Array<{ id: SpoilerStyle; label: string }> = [
  { id: 'gt', label: 'Ala GT' },
  { id: 'ducktail', label: 'Cola de pato' },
  { id: 'none', label: 'Limpio' },
];

export const NEON_OPTIONS: Array<{ id: NeonColorId; label: string; hex: string; color: number | null }> = [
  { id: 'auto', label: 'Auto', hex: '#f59e0b', color: null },
  { id: 'amber', label: 'Ámbar', hex: '#f59e0b', color: 0xf59e0b },
  { id: 'cyan', label: 'Cian', hex: '#38bdf8', color: 0x38bdf8 },
  { id: 'crimson', label: 'Rojo', hex: '#ef4444', color: 0xef4444 },
  { id: 'lime', label: 'Lima', hex: '#84cc16', color: 0x84cc16 },
  { id: 'violet', label: 'Violeta', hex: '#a855f7', color: 0xa855f7 },
  { id: 'off', label: 'Off', hex: '#374151', color: 0x000000 },
];

export const WEAPON_OPTIONS: Array<{ id: WeaponType; label: string; desc: string }> = [
  { id: 'minigun', label: 'Ametralladora', desc: 'Ráfaga continua rápida' },
  { id: 'shotgun', label: 'Escopeta', desc: '5 perdigones letales de cerca' },
  { id: 'laser', label: 'Láser', desc: 'Disparo veloz de alta precisión' },
];

export const RADIO_TRACKS: string[] = [
  'Asfalto Brutal',
  'Turbo Nocturno',
  'Cañón de Fuego',
];

export const PAINT_SWATCHES: PaintSwatch[] = [
  {
    id: 'solar',
    name: 'Marfil Solar',
    primary: 0xefe9dd,
    accent: 0xc82b23,
    trim: 0xf59e0b,
    flame: 0x38bdf8,
    swatchHex: '#c82b23',
  },
  {
    id: 'cobalt',
    name: 'Cobalto',
    primary: 0x163366,
    accent: 0x38bdf8,
    trim: 0xe2e8f0,
    flame: 0x38bdf8,
    swatchHex: '#2563eb',
  },
  {
    id: 'ochre',
    name: 'Oro Desierto',
    primary: 0x1f2228,
    accent: 0xf59e0b,
    trim: 0xfde68a,
    flame: 0xffa726,
    swatchHex: '#f59e0b',
  },
  {
    id: 'emerald',
    name: 'Esmeralda',
    primary: 0x0c4a38,
    accent: 0x34d399,
    trim: 0xd1fae5,
    flame: 0x34d399,
    swatchHex: '#10b981',
  },
  {
    id: 'crimson',
    name: 'Carmesí',
    primary: 0x5c1118,
    accent: 0xf43f5e,
    trim: 0xfecdd3,
    flame: 0xfb7185,
    swatchHex: '#e11d48',
  },
  {
    id: 'stealth',
    name: 'Obsidiana',
    primary: 0x191c22,
    accent: 0xd97706,
    trim: 0x9ca3af,
    flame: 0xf97316,
    swatchHex: '#374151',
  },
];

export const UPGRADE_INFO: Array<{
  key: UpgradeKey;
  label: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
}> = [
  {
    key: 'engine',
    label: 'Motor y Nitro',
    desc: '+6% velocidad y aceleración',
    maxLevel: 5,
    baseCost: 450,
  },
  {
    key: 'armor',
    label: 'Blindaje',
    desc: '+18 puntos de casco',
    maxLevel: 5,
    baseCost: 400,
  },
  {
    key: 'weapons',
    label: 'Armamento',
    desc: '+12% daño en balas y misiles',
    maxLevel: 5,
    baseCost: 500,
  },
  {
    key: 'recharge',
    label: 'Recarga Táctica',
    desc: '-12% enfriamiento de EMP y escudo',
    maxLevel: 5,
    baseCost: 450,
  },
];

export function upgradeCost(key: UpgradeKey, currentLevel: number): number {
  const info = UPGRADE_INFO.find((u) => u.key === key)!;
  return Math.round(info.baseCost * Math.pow(1.55, currentLevel));
}

export function getPaintById(id: string): PaintSwatch {
  return PAINT_SWATCHES.find((p) => p.id === id) || PAINT_SWATCHES[0];
}

export const DEFAULT_STATS: CareerStats = {
  racesPlayed: 0,
  wins: 0,
  totalKills: 0,
  nemesisRevenges: 0,
  bestCombo: 1,
  totalCreditsEarned: 0,
  eventsCompleted: 0,
};

export const DEFAULT_SAVE: SaveData = {
  highScore: 0,
  bestTime: null,
  muted: false,
  musicMuted: false,
  voiceMuted: false,
  quality: 'high',
  stats: { ...DEFAULT_STATS },
  mode: 'race',
  trackId: 'canyon',
  weather: 'clear',
  difficulty: 'normal',
  credits: 1000,
  unlockedVehicles: ['interceptor', 'muscle'],
  selectedVehicle: 'muscle',
  selectedPaint: 'solar',
  selectedSpoiler: 'gt',
  selectedNeon: 'auto',
  selectedWeapon: 'minigun',
  radioTrack: 0,
  upgrades: { engine: 0, armor: 0, weapons: 0, recharge: 0 },
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

const SAVE_KEY = 'asfalto_rojo_complete_v1';

export function normalizeKeyBindings(raw?: Partial<KeyBindings> | null): KeyBindings {
  const out: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (!raw) return out;
  (Object.keys(DEFAULT_KEY_BINDINGS) as KeyAction[]).forEach((k) => {
    const val = raw[k];
    if (typeof val === 'string' && val.length > 0) out[k] = val;
  });
  return out;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        stats: { ...DEFAULT_STATS },
        upgrades: { ...DEFAULT_SAVE.upgrades },
        unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles],
        keyBindings: { ...DEFAULT_KEY_BINDINGS },
      };
    }
    const p = JSON.parse(raw) as Partial<SaveData>;
    const q: QualityLevel =
      p.quality === 'low' || p.quality === 'medium' ? p.quality : 'high';
    return {
      highScore: typeof p.highScore === 'number' ? p.highScore : 0,
      bestTime: typeof p.bestTime === 'number' ? p.bestTime : null,
      muted: Boolean(p.muted),
      musicMuted: Boolean(p.musicMuted),
      voiceMuted: Boolean(p.voiceMuted),
      quality: q,
      stats: {
        racesPlayed: p.stats?.racesPlayed ?? 0,
        wins: p.stats?.wins ?? 0,
        totalKills: p.stats?.totalKills ?? 0,
        nemesisRevenges: p.stats?.nemesisRevenges ?? 0,
        bestCombo: Math.max(1, p.stats?.bestCombo ?? 1),
        totalCreditsEarned: p.stats?.totalCreditsEarned ?? 0,
        eventsCompleted: p.stats?.eventsCompleted ?? 0,
      },
      mode:
        p.mode === 'destruction' || p.mode === 'elimination' || p.mode === 'openworld'
          ? p.mode
          : 'race',
      trackId:
        p.trackId === 'night' || p.trackId === 'coast' ? p.trackId : 'canyon',
      weather:
        p.weather === 'sandstorm' || p.weather === 'rain' ? p.weather : 'clear',
      difficulty:
        p.difficulty === 'hard' || p.difficulty === 'chaos' ? p.difficulty : 'normal',
      credits: typeof p.credits === 'number' ? p.credits : 1000,
      unlockedVehicles: Array.isArray(p.unlockedVehicles) && p.unlockedVehicles.length > 0
        ? p.unlockedVehicles
        : ['interceptor', 'muscle'],
      selectedVehicle:
        p.selectedVehicle === 'interceptor' ||
        p.selectedVehicle === 'juggernaut' ||
        p.selectedVehicle === 'hypercar' ||
        p.selectedVehicle === 'buggy'
          ? p.selectedVehicle
          : 'muscle',
      selectedPaint: typeof p.selectedPaint === 'string' ? p.selectedPaint : 'solar',
      selectedSpoiler:
        p.selectedSpoiler === 'ducktail' || p.selectedSpoiler === 'none'
          ? p.selectedSpoiler
          : 'gt',
      selectedNeon:
        p.selectedNeon === 'amber' ||
        p.selectedNeon === 'cyan' ||
        p.selectedNeon === 'crimson' ||
        p.selectedNeon === 'lime' ||
        p.selectedNeon === 'violet' ||
        p.selectedNeon === 'off'
          ? p.selectedNeon
          : 'auto',
      selectedWeapon:
        p.selectedWeapon === 'shotgun' || p.selectedWeapon === 'laser'
          ? p.selectedWeapon
          : 'minigun',
      radioTrack: typeof p.radioTrack === 'number' ? ((p.radioTrack % 3) + 3) % 3 : 0,
      upgrades: {
        engine: p.upgrades?.engine ?? 0,
        armor: p.upgrades?.armor ?? 0,
        weapons: p.upgrades?.weapons ?? 0,
        recharge: p.upgrades?.recharge ?? 0,
      },
      keyBindings: normalizeKeyBindings(p.keyBindings),
    };
  } catch {
    return {
      ...DEFAULT_SAVE,
      stats: { ...DEFAULT_STATS },
      upgrades: { ...DEFAULT_SAVE.upgrades },
      unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles],
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
    };
  }
}

export function writeSave(save: SaveData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}
