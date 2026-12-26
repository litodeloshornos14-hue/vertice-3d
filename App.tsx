import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { AsfaltoRojoEngine } from './game/engine';
import { DEFAULT_KEY_BINDINGS, DEFAULT_STATS } from './game/garage';
import {
  Difficulty,
  GameMode,
  HudSnapshot,
  KeyAction,
  NeonColorId,
  QualityLevel,
  SpoilerStyle,
  TrackId,
  UpgradeKey,
  VehicleId,
  WeaponType,
  WeatherId,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  mode: 'race',
  trackId: 'canyon',
  weather: 'clear',
  difficulty: 'normal',
  cameraMode: 'chase',
  muted: false,
  musicMuted: false,
  voiceMuted: false,
  quality: 'high',
  photoMode: false,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  nemesisName: null,
  eventLabel: null,
  stats: DEFAULT_STATS,
  autoFire: false,
  webglError: null,
  credits: 1000,
  earnedCredits: 0,
  unlockedVehicles: ['interceptor', 'muscle'],
  selectedVehicle: 'muscle',
  selectedPaint: 'solar',
  selectedSpoiler: 'gt',
  selectedNeon: 'auto',
  selectedWeapon: 'minigun',
  radioTrack: 0,
  radioName: 'Asfalto Brutal',
  upgrades: { engine: 0, armor: 0, weapons: 0, recharge: 0 },
  speedKmh: 0,
  gear: 1,
  rpm: 0.14,
  hp: 240,
  maxHp: 240,
  nitro: 100,
  rockets: 4,
  maxRockets: 6,
  mines: 3,
  maxMines: 5,
  oilSlicks: 3,
  maxOilSlicks: 5,
  flares: 3,
  maxFlares: 5,
  airstrikeReady: 1,
  empReady: 1,
  shieldReady: 1,
  overdrive: 0,
  overdriveActive: false,
  droneActive: false,
  shieldActive: false,
  empStunned: false,
  oilSpinning: false,
  airborne: false,
  drifting: false,
  lives: 5,
  aliveCount: 12,
  outsideZone: false,
  boosting: false,
  respawning: false,
  wrongWay: false,
  incomingMissile: false,
  hitmarker: 0,
  hitmarkerCrit: false,
  damageFlash: 0,
  damageAngle: null,
  lockedTargetName: null,
  position: 1,
  totalRacers: 6,
  lap: 1,
  totalLaps: 4,
  raceTime: 0,
  elimTimer: 22,
  kills: 0,
  streak: 0,
  combo: 1,
  score: 0,
  highScore: 0,
  bestTime: null,
  isNewRecord: false,
  victory: false,
  bossHp: 0,
  bossMaxHp: 0,
  bossName: null,
  bossWave: 1,
  isOpenWorld: false,
  worldRadius: 600,
  countdownValue: 3,
  banner: null,
  killFeed: null,
  trackOutline: [],
  minimapBounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  racers: [],
  standings: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AsfaltoRojoEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new AsfaltoRojoEngine(container, (snapshot) => setHud(snapshot));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0e1015]">
      <div ref={mountRef} className="h-full w-full" />
      <GameHud
        hud={hud}
        onStart={() => engineRef.current?.startGame()}
        onOpenGarage={() => engineRef.current?.openGarage()}
        onCloseGarage={() => engineRef.current?.closeGarage()}
        onResume={() => engineRef.current?.togglePause()}
        onReturnTitle={() => engineRef.current?.returnToTitle()}
        onSelectMode={(m: GameMode) => engineRef.current?.setMode(m)}
        onSelectTrack={(t: TrackId) => engineRef.current?.setTrack(t)}
        onSelectWeather={(w: WeatherId) => engineRef.current?.setWeather(w)}
        onSelectDifficulty={(d: Difficulty) => engineRef.current?.setDifficulty(d)}
        onSelectVehicle={(v: VehicleId) => engineRef.current?.selectOrBuyVehicle(v)}
        onSelectPaint={(p: string) => engineRef.current?.selectPaint(p)}
        onSelectSpoiler={(s: SpoilerStyle) => engineRef.current?.selectSpoiler(s)}
        onSelectNeon={(n: NeonColorId) => engineRef.current?.selectNeon(n)}
        onSelectWeapon={(w: WeaponType) => engineRef.current?.selectWeapon(w)}
        onNextRadio={() => engineRef.current?.nextRadioTrack()}
        onBuyUpgrade={(k: UpgradeKey) => engineRef.current?.buyUpgrade(k)}
        onToggleCamera={() => engineRef.current?.toggleCameraMode()}
        onToggleAutoFire={() => engineRef.current?.toggleAutoFire()}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onToggleMusic={() => engineRef.current?.toggleMusic()}
        onToggleVoice={() => engineRef.current?.toggleVoice()}
        onTogglePhotoMode={() => engineRef.current?.togglePhotoMode()}
        onSetQuality={(q: QualityLevel) => engineRef.current?.setQuality(q)}
        onSetKeyBinding={(action: KeyAction, code: string) => engineRef.current?.setKeyBinding(action, code)}
        onResetKeyBindings={() => engineRef.current?.resetKeyBindings()}
        onTogglePause={() => engineRef.current?.togglePause()}
        onRocket={() => engineRef.current?.triggerRocket()}
        onMine={() => engineRef.current?.triggerMine()}
        onEmp={() => engineRef.current?.triggerEmpAction()}
        onShield={() => engineRef.current?.triggerShieldAction()}
        onOil={() => engineRef.current?.triggerOil()}
        onAirstrike={() => engineRef.current?.triggerAirstrike()}
        onFlares={() => engineRef.current?.triggerFlares()}
        onTouchControl={(c: {
          accel?: boolean;
          brake?: boolean;
          steer?: number;
          boost?: boolean;
          drift?: boolean;
          fire?: boolean;
        }) => engineRef.current?.setTouchControls(c)}
      />
    </main>
  );
}
