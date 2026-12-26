import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Download,
  Droplet,
  Flame,
  Gamepad2,
  Globe,
  Keyboard,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Music,
  Pause,
  Plane,
  Play,
  RotateCcw,
  Settings2,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Video,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  fetchGlobalLeaderboard,
  loadLeaderboard,
  loadPilotCallsign,
  recordLeaderboardRun,
  savePilotCallsign,
  syncGlobalScore,
  type GlobalLeaderboardEntry,
  type LeaderboardEntry,
} from '../game/leaderboard';
import type { ExportProgress } from '../game/robloxExport';
import {
  formatKeyCode,
  KEY_ACTION_META,
  NEON_OPTIONS,
  PAINT_SWATCHES,
  SPOILER_OPTIONS,
  UPGRADE_INFO,
  upgradeCost,
  VEHICLE_SPECS,
  WEAPON_OPTIONS,
} from '../game/garage';
import {
  Difficulty,
  GameMode,
  HudSnapshot,
  KeyAction,
  KeyBindings,
  NeonColorId,
  QualityLevel,
  SpoilerStyle,
  TrackId,
  UpgradeKey,
  VehicleId,
  WeaponType,
  WeatherId,
} from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onStart: () => void;
  onOpenGarage: () => void;
  onCloseGarage: () => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onSelectMode: (m: GameMode) => void;
  onSelectTrack: (t: TrackId) => void;
  onSelectWeather: (w: WeatherId) => void;
  onSelectDifficulty: (d: Difficulty) => void;
  onSelectVehicle: (v: VehicleId) => void;
  onSelectPaint: (p: string) => void;
  onSelectSpoiler: (s: SpoilerStyle) => void;
  onSelectNeon: (n: NeonColorId) => void;
  onSelectWeapon: (w: WeaponType) => void;
  onNextRadio: () => void;
  onBuyUpgrade: (k: UpgradeKey) => void;
  onToggleCamera: () => void;
  onToggleAutoFire: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleVoice: () => void;
  onTogglePhotoMode: () => void;
  onSetQuality: (q: QualityLevel) => void;
  onSetKeyBinding: (action: KeyAction, code: string) => void;
  onResetKeyBindings: () => void;
  onTogglePause: () => void;
  onRocket: () => void;
  onMine: () => void;
  onEmp: () => void;
  onShield: () => void;
  onOil: () => void;
  onAirstrike: () => void;
  onFlares: () => void;
  onTouchControl: (c: {
    accel?: boolean;
    brake?: boolean;
    steer?: number;
    boost?: boolean;
    drift?: boolean;
    fire?: boolean;
  }) => void;
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function Minimap({ hud }: { hud: HudSnapshot }) {
  const w = 140;
  const h = 140;
  const pad = 14;
  const { minimapBounds, trackOutline, racers, isOpenWorld } = hud;
  const spanX = Math.max(1, minimapBounds.maxX - minimapBounds.minX);
  const spanZ = Math.max(1, minimapBounds.maxZ - minimapBounds.minZ);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const ox = (w - spanX * scale) * 0.5 - minimapBounds.minX * scale;
  const oz = (h - spanZ * scale) * 0.5 - minimapBounds.minZ * scale;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-label="Minimapa táctico"
      className="rounded-2xl border-2 border-white/20 bg-slate-950/80"
    >
      {isOpenWorld ? (
        <>
          <circle cx={w / 2} cy={h / 2} r={54} fill="rgba(245,158,11,0.06)" stroke="rgba(255,255,255,0.22)" strokeWidth={1.5} />
          <line x1={w / 2} y1={16} x2={w / 2} y2={h - 16} stroke="rgba(255,255,255,0.16)" strokeWidth={4} />
          <line x1={16} y1={h / 2} x2={w - 16} y2={h / 2} stroke="rgba(255,255,255,0.16)" strokeWidth={4} />
          <circle cx={w / 2} cy={h / 2} r={14} fill="rgba(255,255,255,0.12)" />
        </>
      ) : (
        trackOutline.length > 1 && (
          <>
            <polygon
              points={trackOutline.map((p) => `${(p.x * scale + ox).toFixed(1)},${(p.z * scale + oz).toFixed(1)}`).join(' ')}
              fill="none"
              stroke="rgba(255,255,255,0.2)"
              strokeWidth={6}
              strokeLinejoin="round"
            />
            <polygon
              points={trackOutline.map((p) => `${(p.x * scale + ox).toFixed(1)},${(p.z * scale + oz).toFixed(1)}`).join(' ')}
              fill="none"
              stroke="rgba(244,239,230,0.7)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </>
        )
      )}

      {racers.map((r) => {
        if (!r.alive) return null;
        const cx = r.x * scale + ox;
        const cy = r.z * scale + oz;
        if (r.isBoss) {
          return (
            <rect
              key={r.id}
              x={cx - 4.5}
              y={cy - 4.5}
              width={9}
              height={9}
              transform={`rotate(45 ${cx} ${cy})`}
              fill="#ef4444"
              stroke="#fde047"
              strokeWidth={1.5}
            />
          );
        }
        return (
          <circle
            key={r.id}
            cx={cx}
            cy={cy}
            r={r.isPlayer ? 4.8 : 3}
            fill={r.color}
            stroke={r.isPlayer ? '#ffffff' : '#0e1015'}
            strokeWidth={r.isPlayer ? 1.8 : 1}
          />
        );
      })}
    </svg>
  );
}

function CircularSpeedometer({ speedKmh, nitro, boosting, compact = false }: {
  speedKmh: number; gear: number; rpm: number; nitro: number; boosting: boolean; compact?: boolean;
}) {
  const lit = Math.round(Math.min(1, speedKmh / 240) * 16);
  return (
    <div className={`rounded-2xl border-2 border-white/20 bg-slate-950/80 shadow-xl ${compact ? 'w-32 p-2' : 'w-60 p-4'}`}>
      <div className="flex items-baseline justify-end gap-1.5">
        <span className={`font-display font-extrabold italic leading-none tabular-nums ${boosting ? 'text-cyan-300' : 'text-white'} ${compact ? 'text-4xl' : 'text-7xl'}`}>{speedKmh}</span>
        <span className="text-xs font-semibold text-slate-400">km/h</span>
      </div>
      <div className="mt-2 flex h-3 -skew-x-12 gap-0.5">
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className={`flex-1 rounded-sm ${i >= lit ? 'bg-white/12' : i > 12 ? 'bg-rose-500' : i > 8 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
        ))}
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/12">
        <div className="h-full rounded-full bg-cyan-400" style={{ width: `${nitro}%` }} />
      </div>
    </div>
  );
}

export function GameHud({
  hud,
  onStart,
  onOpenGarage,
  onCloseGarage,
  onResume,
  onReturnTitle,
  onSelectMode,
  onSelectTrack,
  onSelectWeather,
  onSelectDifficulty,
  onSelectVehicle,
  onSelectPaint,
  onSelectSpoiler,
  onSelectNeon,
  onSelectWeapon,
  onNextRadio,
  onBuyUpgrade,
  onToggleCamera,
  onToggleAutoFire,
  onToggleMute,
  onToggleMusic,
  onToggleVoice,
  onTogglePhotoMode,
  onSetQuality,
  onSetKeyBinding,
  onResetKeyBindings,
  onTogglePause,
  onRocket,
  onMine,
  onEmp,
  onShield,
  onOil,
  onAirstrike,
  onFlares,
  onTouchControl,
}: GameHudProps) {
  const [showSettings, setShowSettings] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [listeningAction, setListeningAction] = useState<KeyAction | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [boardScope, setBoardScope] = useState<'global' | 'local'>('global');
  const [resultsTab, setResultsTab] = useState<'standings' | 'leaderboard'>('standings');
  const [pilotName, setPilotName] = useState<string>(() => loadPilotCallsign());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [globalBoard, setGlobalBoard] = useState<GlobalLeaderboardEntry[]>([]);
  const [loadingGlobal, setLoadingGlobal] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const recordedRunRef = useRef<string | null>(null);
  const syncedCloudRunRef = useRef<string | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [touchUi, setTouchUi] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
  });

  useEffect(() => {
    if (!listeningAction) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningAction(null);
        return;
      }
      onSetKeyBinding(listeningAction, e.code);
      setListeningAction(null);
    };
    window.addEventListener('keydown', onCapture, true);
    return () => window.removeEventListener('keydown', onCapture, true);
  }, [listeningAction, onSetKeyBinding]);

  const refreshGlobalBoard = async () => {
    setLoadingGlobal(true);
    setCloudError(null);
    try {
      const rows = await fetchGlobalLeaderboard();
      setGlobalBoard(rows);
    } catch {
      setCloudError('No se pudo cargar el Top Global ahora mismo.');
    } finally {
      setLoadingGlobal(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user?.displayName) {
        setPilotName((prev) => (prev === 'Piloto Rojo' ? savePilotCallsign(user.displayName ?? prev) : prev));
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (showLeaderboard && boardScope === 'global') {
      void refreshGlobalBoard();
    }
  }, [showLeaderboard, boardScope]);

  useEffect(() => {
    if (hud.state !== 'GAME_OVER') {
      recordedRunRef.current = null;
      syncedCloudRunRef.current = null;
      return;
    }
    const runSignature = `${hud.mode}_${hud.trackId}_${hud.score}_${hud.kills}_${hud.raceTime.toFixed(1)}`;
    if (recordedRunRef.current !== runSignature) {
      recordedRunRef.current = runSignature;
      const next = recordLeaderboardRun({
        pilot: pilotName,
        score: hud.score,
        kills: hud.kills,
        timeSec: hud.raceTime,
        mode: hud.mode,
        trackId: hud.trackId,
        vehicleId: hud.selectedVehicle,
        victory: hud.victory,
      });
      setLeaderboard(next);
    }

    if (authReady && authUser && authUser.emailVerified) {
      if (syncedCloudRunRef.current !== runSignature) {
        syncedCloudRunRef.current = runSignature;
        void (async () => {
          try {
            await syncGlobalScore(authUser, {
              pilot: pilotName,
              score: hud.score,
              kills: hud.kills,
              timeSec: hud.raceTime,
              mode: hud.mode,
              trackId: hud.trackId,
              vehicleId: hud.selectedVehicle,
              victory: hud.victory,
            });
            await refreshGlobalBoard();
          } catch {
            setCloudError('No se pudo sincronizar tu marca con el Top Global.');
          }
        })();
      }
    } else if (resultsTab === 'leaderboard') {
      void refreshGlobalBoard();
    }
  }, [hud.state, hud.mode, hud.trackId, hud.score, hud.kills, hud.raceTime, hud.selectedVehicle, hud.victory, pilotName, authReady, authUser, resultsTab]);

  const handleGoogleSignIn = async () => {
    setCloudError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      await refreshGlobalBoard();
    } catch {
      setCloudError('Inicio de sesión cancelado o bloqueado por el navegador.');
    }
  };

  const handleGoogleSignOut = async () => {
    await signOut(auth);
  };

  useEffect(() => {
    const onResize = () => {
      if (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768) {
        setTouchUi(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isExporting = exportProgress !== null && exportProgress.percent < 100;

  const handleExportRoblox = async () => {
    if (isExporting) return;
    setExportError(null);
    setExportProgress({ label: 'Preparando kit de Roblox Studio…', percent: 2 });
    try {
      const { exportRobloxKitZip } = await import('../game/robloxExport');
      await exportRobloxKitZip((progress) => {
        setExportProgress(progress);
      });
      window.setTimeout(() => {
        setExportProgress(null);
      }, 3200);
    } catch (err) {
      setExportProgress(null);
      setExportError(err instanceof Error ? err.message : 'No se pudo generar el archivo ZIP de Roblox.');
    }
  };

  if (hud.webglError) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#0e1015] p-6 text-center">
        <div className="max-w-md border border-[#f59e0b]/30 bg-[#17191f] p-8">
          <h1 className="font-display text-4xl font-bold text-[#f4efe6]">Asfalto Rojo</h1>
          <p className="mt-3 text-sm text-[#b9c1ce]">{hud.webglError}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-6 bg-[#f59e0b] px-6 py-2.5 text-sm font-semibold text-[#111317]">
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Radial + directional damage indicator */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: hud.damageFlash * 0.65,
          background: 'radial-gradient(circle at center, transparent 48%, rgba(220,38,38,0.72) 100%)',
        }}
      />
      {hud.damageAngle !== null && hud.damageFlash > 0.1 && (
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2"
          style={{ transform: `translate(-50%, -50%) rotate(${(-hud.damageAngle * 180) / Math.PI}deg)` }}
        >
          <div className="mx-auto h-3 w-16 bg-red-500/85" />
        </div>
      )}

      {/* Nitro speed-lines vignette */}
      {hud.state === 'PLAYING' && hud.boosting && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-150"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,248,214,0.14) 0deg 1.1deg, transparent 1.1deg 11deg)',
            WebkitMaskImage:
              'radial-gradient(circle at center, transparent 42%, rgba(0,0,0,0.88) 100%)',
            maskImage:
              'radial-gradient(circle at center, transparent 42%, rgba(0,0,0,0.88) 100%)',
          }}
        />
      )}

      {/* Subtle weather lens edge overlay (rain / sandstorm) */}
      {(hud.state === 'PLAYING' || hud.state === 'COUNTDOWN') && hud.weather !== 'clear' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              hud.weather === 'rain'
                ? 'radial-gradient(circle at center, transparent 58%, rgba(110,165,215,0.22) 100%)'
                : 'radial-gradient(circle at center, transparent 54%, rgba(214,158,92,0.28) 100%)',
          }}
        />
      )}

      {/* Overdrive Fury golden vignette */}
      {hud.state === 'PLAYING' && hud.overdriveActive && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 50%, rgba(245,158,11,0.34) 100%)',
          }}
        />
      )}

      {/* Center hitmarker flash on hits (gold on backstab crit) */}
      {/* Líneas de velocidad en los bordes */}
      {hud.state === 'PLAYING' && !hud.photoMode && hud.speedKmh > 100 && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: Math.min(0.55, (hud.speedKmh - 100) / 180),
            background: 'repeating-conic-gradient(from 0deg at 50% 45%, transparent 0deg 5deg, rgba(255,255,255,0.5) 5.3deg, transparent 5.8deg 11deg)',
            maskImage: 'radial-gradient(ellipse at 50% 45%, transparent 42%, black 85%)',
          }}
        />
      )}

      {hud.mode === 'openworld' && hud.state === 'PLAYING' && (
        <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-2xl border-2 border-white/20 bg-slate-950/80 px-4 py-1.5 text-center text-sm font-bold text-white">
          Vidas {hud.lives} de 5 <span className="ml-4">Quedan {hud.aliveCount} autos</span>
          {hud.outsideZone && <div className="text-rose-400">Estás fuera de la zona</div>}
        </div>
      )}

      {hud.state === 'PLAYING' && hud.hitmarker > 0.05 && (
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ opacity: hud.hitmarker }}
        >
          <div className="relative h-8 w-8">
            <span
              className="absolute top-0 left-0 h-2.5 w-0.5 origin-bottom-right rotate-[-45deg]"
              style={{ backgroundColor: hud.hitmarkerCrit ? '#fbbf24' : '#ffffff' }}
            />
            <span
              className="absolute top-0 right-0 h-2.5 w-0.5 origin-bottom-left rotate-[45deg]"
              style={{ backgroundColor: hud.hitmarkerCrit ? '#fbbf24' : '#ffffff' }}
            />
            <span
              className="absolute bottom-0 left-0 h-2.5 w-0.5 origin-top-right rotate-[45deg]"
              style={{ backgroundColor: hud.hitmarkerCrit ? '#fbbf24' : '#ffffff' }}
            />
            <span
              className="absolute right-0 bottom-0 h-2.5 w-0.5 origin-top-left rotate-[-45deg]"
              style={{ backgroundColor: hud.hitmarkerCrit ? '#fbbf24' : '#ffffff' }}
            />
          </div>
        </div>
      )}

      {/* ===== TITLE MENU ===== */}
      {hud.state === 'TITLE_MENU' && (
        <div className="pointer-events-none flex h-full w-full flex-col justify-between overflow-y-auto p-4 sm:p-6 md:p-12">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-2xl font-bold tracking-tight text-[#f4efe6]">
              Asfalto Rojo
            </span>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="font-mono text-xs font-semibold text-[#fbbf24] tabular-nums">
                {hud.credits.toLocaleString('es-ES')} CR
              </span>
              <button
                type="button"
                onClick={handleExportRoblox}
                disabled={isExporting}
                title="Descargar modelos 3D (.glb), texturas, sonidos (.wav) y scripts Luau para Roblox Studio"
                className="flex items-center gap-1.5 border border-[#f59e0b]/45 bg-[#0e1015]/88 px-3.5 py-2 text-xs font-semibold text-[#fbbf24] transition-colors hover:border-[#f59e0b] hover:bg-[#f59e0b]/15 disabled:opacity-55 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                {isExporting ? `${exportProgress?.percent ?? 0}%` : 'Roblox Kit'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLeaderboard((prev) => !prev);
                  setShowSettings(false);
                  setShowControls(false);
                }}
                className={`flex items-center gap-1.5 border bg-[#0e1015]/84 px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  showLeaderboard
                    ? 'border-[#38bdf8] text-[#bae6fd]'
                    : 'border-white/18 text-[#f4efe6] hover:border-[#38bdf8]/70 hover:text-[#bae6fd]'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 text-[#fbbf24]" />
                Ranking
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowControls((prev) => !prev);
                  setShowSettings(false);
                  setShowLeaderboard(false);
                  setListeningAction(null);
                }}
                className={`flex items-center gap-1.5 border bg-[#0e1015]/84 px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  showControls
                    ? 'border-[#f59e0b] text-[#fbbf24]'
                    : 'border-white/18 text-[#f4efe6] hover:border-[#f59e0b]/70 hover:text-[#fbbf24]'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                Teclas PC
              </button>
              <button
                type="button"
                onClick={onOpenGarage}
                className="flex items-center gap-1.5 rounded-2xl border-2 border-white/20 bg-slate-950/80 px-4 py-2 text-xs font-semibold text-[#f4efe6] transition-colors hover:border-[#f59e0b]/70 hover:text-[#fbbf24] whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5" />
                Garaje
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettings((prev) => !prev);
                  setShowLeaderboard(false);
                  setShowControls(false);
                }}
                className={`flex items-center gap-1.5 border bg-[#0e1015]/84 px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  showSettings
                    ? 'border-[#f59e0b] text-[#fbbf24]'
                    : 'border-white/18 text-[#f4efe6] hover:border-[#f59e0b]/70 hover:text-[#fbbf24]'
                }`}
              >
                <Settings2 className="h-3.5 w-3.5" />
                Ajustes
              </button>
              <button
                type="button"
                onClick={onToggleMusic}
                title="Música Rock (N)"
                aria-label={hud.musicMuted ? 'Activar música' : 'Silenciar música'}
                className={`relative flex h-9 w-9 items-center justify-center border bg-[#0e1015]/84 transition-colors hover:border-[#f59e0b]/70 ${
                  hud.musicMuted ? 'border-white/10 text-[#6e7480]' : 'border-white/15 text-[#fbbf24]'
                }`}
              >
                <Music className="h-4 w-4" />
                {hud.musicMuted && <span className="pointer-events-none absolute h-px w-6 -rotate-45 bg-[#6e7480]" />}
              </button>
              <button
                type="button"
                onClick={onToggleVoice}
                title="Voz femenina (L)"
                aria-label={hud.voiceMuted ? 'Activar voz' : 'Silenciar voz'}
                className={`flex h-9 w-9 items-center justify-center border bg-[#0e1015]/84 transition-colors hover:border-[#f59e0b]/70 ${
                  hud.voiceMuted ? 'border-white/10 text-[#6e7480]' : 'border-white/15 text-[#38bdf8]'
                }`}
              >
                {hud.voiceMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={hud.muted ? 'Activar sonido' : 'Silenciar'}
                className="flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 text-[#f4efe6] hover:border-[#f59e0b]/70"
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {showLeaderboard && (
            <div className="pointer-events-auto absolute top-20 right-4 z-30 w-[min(23rem,calc(100vw-2rem))] animate-hud-pop border border-[#38bdf8]/40 bg-[#0e1015]/96 p-4 md:right-12">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h3 className="font-display flex items-center gap-2 text-lg font-bold text-[#f7f2e8]">
                  <Trophy className="h-4 w-4 text-[#fbbf24]" />
                  Ranking Global
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(false)}
                  aria-label="Cerrar ranking"
                  className="text-[#aeb6c4] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border border-white/10 bg-[#171b24]/80 px-2.5 py-2 text-xs">
                {authUser ? (
                  <>
                    <span className="truncate font-semibold text-emerald-300">
                      Conectado: {pilotName}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignOut()}
                      className="flex shrink-0 items-center gap-1 border border-white/15 px-2 py-1 text-[11px] font-semibold text-[#d6cec3] hover:border-red-400/60 hover:text-red-300"
                    >
                      <LogOut className="h-3 w-3" />
                      Salir
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-[#c7bfb4]">Inicia sesión para subir tu récord</span>
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignIn()}
                      className="flex shrink-0 items-center gap-1 bg-[#38bdf8] px-2.5 py-1 text-[11px] font-bold text-[#111317] hover:bg-[#7dd3fc]"
                    >
                      <LogIn className="h-3 w-3" />
                      Google
                    </button>
                  </>
                )}
              </div>

              <div className="mt-2.5">
                <label className="block text-[11px] font-semibold tracking-wider text-[#bae6fd]">
                  Apodo en el Ranking
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={pilotName}
                  onChange={(e) => setPilotName(e.target.value)}
                  onBlur={() => setPilotName(savePilotCallsign(pilotName))}
                  placeholder="Piloto Rojo"
                  className="mt-1 w-full border border-white/16 bg-[#171b24] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-[#38bdf8]"
                />
              </div>

              <div className="mt-2.5 flex gap-1 border border-white/10 bg-[#141821] p-1 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBoardScope('global')}
                  className={`flex flex-1 items-center justify-center gap-1 py-1 ${
                    boardScope === 'global' ? 'bg-[#38bdf8] text-[#111317]' : 'text-[#c7bfb4] hover:text-white'
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  Top Global
                </button>
                <button
                  type="button"
                  onClick={() => setBoardScope('local')}
                  className={`flex-1 py-1 ${
                    boardScope === 'local' ? 'bg-[#f59e0b] text-[#111317]' : 'text-[#c7bfb4] hover:text-white'
                  }`}
                >
                  Mi Dispositivo
                </button>
              </div>

              {cloudError && boardScope === 'global' && (
                <p className="mt-2 border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {cloudError}
                </p>
              )}

              <div className="mt-2.5 max-h-56 space-y-1 overflow-y-auto pr-0.5">
                {boardScope === 'global' ? (
                  loadingGlobal ? (
                    <p className="p-3 text-center text-xs text-[#aeb6c4]">Cargando Top Global…</p>
                  ) : globalBoard.length === 0 ? (
                    <p className="border border-white/10 bg-white/[0.02] p-3 text-center text-xs text-[#aeb6c4]">
                      Aún no hay récords globales. ¡Conecta Google, corre una partida y sé el #1!
                    </p>
                  ) : (
                    globalBoard.map((entry, idx) => (
                      <div
                        key={entry.uid}
                        className={`flex items-center justify-between border px-2.5 py-1.5 text-xs tabular-nums ${
                          entry.uid === authUser?.uid
                            ? 'border-[#38bdf8]/55 bg-[#38bdf8]/14 text-[#e0f2fe]'
                            : idx === 0
                              ? 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fde68a]'
                              : 'border-white/8 bg-white/[0.02] text-[#e2dcd2]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono w-5 font-bold text-[#fbbf24]">#{idx + 1}</span>
                          <span className="truncate font-semibold">{entry.pilot}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                          <span className="text-[#34d399]">{entry.wins}V</span>
                          <span className="text-[#fb923c]">{entry.totalKills}B</span>
                          <span className="font-bold text-white">{entry.bestScore.toLocaleString('es-ES')}</span>
                        </div>
                      </div>
                    ))
                  )
                ) : leaderboard.length === 0 ? (
                  <p className="border border-white/10 bg-white/[0.02] p-3 text-center text-xs text-[#aeb6c4]">
                    Completa una carrera para guardar tu historial en este dispositivo.
                  </p>
                ) : (
                  leaderboard.slice(0, 10).map((entry, idx) => (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between border px-2.5 py-1.5 text-xs tabular-nums ${
                        idx === 0
                          ? 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fde68a]'
                          : 'border-white/8 bg-white/[0.02] text-[#e2dcd2]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono w-5 font-bold text-[#fbbf24]">#{idx + 1}</span>
                        <span className="truncate font-semibold">{entry.pilot}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                        <span className="text-[#fb923c]">{entry.kills}B</span>
                        <span className="font-bold text-white">{entry.score.toLocaleString('es-ES')}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {showSettings && (
            <div className="pointer-events-auto absolute top-20 right-6 z-30 w-80 animate-hud-pop rounded-2xl border-2 border-white/20 bg-slate-950/80 p-4 md:right-12">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h3 className="font-display text-lg font-bold text-[#f7f2e8]">Ajustes y Carrera</h3>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  aria-label="Cerrar ajustes"
                  className="text-[#aeb6c4] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3">
                <p className="text-[11px] font-semibold tracking-wider text-[#e8b663]">Calidad gráfica</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {([
                    ['high', 'Alta'],
                    ['medium', 'Media'],
                    ['low', 'Baja'],
                  ] as Array<[QualityLevel, string]>).map(([q, label]) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSetQuality(q)}
                      className={`border py-1.5 text-xs font-semibold transition-colors ${
                        hud.quality === q
                          ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                          : 'border-white/14 bg-white/[0.03] text-[#d6cec3] hover:border-white/30'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3">
                <p className="text-[11px] font-semibold tracking-wider text-[#e8b663]">Controles en pantalla</p>
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setTouchUi(false)}
                    className={`border py-1.5 text-xs font-semibold transition-colors ${
                      !touchUi
                        ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                        : 'border-white/14 bg-white/[0.03] text-[#d6cec3] hover:border-white/30'
                    }`}
                  >
                    Teclado / PC
                  </button>
                  <button
                    type="button"
                    onClick={() => setTouchUi(true)}
                    className={`border py-1.5 text-xs font-semibold transition-colors ${
                      touchUi
                        ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                        : 'border-white/14 bg-white/[0.03] text-[#d6cec3] hover:border-white/30'
                    }`}
                  >
                    Botones Móvil
                  </button>
                </div>
              </div>

              <div className="mt-3.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#e8b663]">Audio y voz</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    className={`border py-1.5 text-[11px] font-semibold ${
                      hud.musicMuted
                        ? 'border-white/10 bg-white/[0.02] text-[#7c8491]'
                        : 'border-[#fbbf24]/60 bg-[#fbbf24]/15 text-[#fde68a]'
                    }`}
                  >
                    Rock {hud.musicMuted ? 'Off' : 'On'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleVoice}
                    className={`border py-1.5 text-[11px] font-semibold ${
                      hud.voiceMuted
                        ? 'border-white/10 bg-white/[0.02] text-[#7c8491]'
                        : 'border-[#38bdf8]/60 bg-[#38bdf8]/15 text-[#bae6fd]'
                    }`}
                  >
                    Voz {hud.voiceMuted ? 'Off' : 'On'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className={`border py-1.5 text-[11px] font-semibold ${
                      hud.muted
                        ? 'border-white/10 bg-white/[0.02] text-[#7c8491]'
                        : 'border-emerald-400/60 bg-emerald-400/15 text-emerald-200'
                    }`}
                  >
                    SFX {hud.muted ? 'Off' : 'On'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onNextRadio}
                  className="mt-1.5 flex w-full items-center justify-between border border-white/14 bg-white/[0.03] px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#fde68a] transition-colors hover:border-[#f59e0b]/70"
                >
                  <span className="flex items-center gap-1.5">
                    <Music className="h-3.5 w-3.5 text-[#fbbf24]" />
                    Radio: {hud.radioName}
                  </span>
                  <span className="font-mono text-[10px] text-[#aeb6c4]">J ▸</span>
                </button>
              </div>

              <div className="mt-4 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold tracking-wider text-[#e8b663]">Estadísticas</p>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs tabular-nums">
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-white">{hud.stats.racesPlayed}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Carreras</div>
                  </div>
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-[#34d399]">{hud.stats.wins}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Victorias</div>
                  </div>
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-[#fb923c]">{hud.stats.totalKills}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Bajas</div>
                  </div>
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-rose-400">{hud.stats.nemesisRevenges}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Venganzas</div>
                  </div>
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-[#fbbf24]">×{Math.max(1, hud.stats.bestCombo)}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Mejor combo</div>
                  </div>
                  <div className="border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="font-mono font-bold text-[#38bdf8]">{hud.stats.eventsCompleted}</div>
                    <div className="text-[10px] text-[#aeb6c4]">Suministros</div>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between border border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-xs tabular-nums">
                  <span className="text-[#aeb6c4]">CR ganados en total</span>
                  <span className="font-mono font-bold text-[#fbbf24]">
                    {hud.stats.totalCreditsEarned.toLocaleString('es-ES')}
                  </span>
                </div>
              </div>

              <div className="mt-3.5 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold tracking-wider text-[#e8b663]">Roblox Studio</p>
                <button
                  type="button"
                  onClick={handleExportRoblox}
                  disabled={isExporting}
                  className="mt-1.5 flex w-full items-center justify-between border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2 text-left text-xs font-semibold text-[#fde68a] transition-colors hover:border-[#f59e0b] hover:bg-[#f59e0b]/20 disabled:opacity-55"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-3.5 w-3.5 text-[#fbbf24]" />
                    {isExporting ? 'Empaquetando recursos…' : 'Exportar Kit completo (.zip)'}
                  </span>
                  <span className="font-mono text-[10px] text-[#fbbf24]">
                    {isExporting ? `${exportProgress?.percent ?? 0}%` : '.GLB + .WAV + Luau'}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="pointer-events-auto max-w-2xl animate-hud-pop">
            <p className="text-xs font-semibold tracking-[0.15em] text-[#f4a450]">
              Carreras · Combate · Battle Royale
            </p>
            <h1
              className="font-display mt-1.5 font-extrabold leading-[0.94] tracking-tight text-[#f7f2e8]"
              style={{
                fontSize: 'clamp(3.2rem, 6.8vw, 5.8rem)',
                textWrap: 'balance',
                textShadow: '0 10px 36px rgba(8,6,6,0.85)',
              }}
            >
              Asfalto Rojo
            </h1>

            {/* Compact setup rows */}
            <div className="mt-5 flex flex-col gap-2.5">
              <div className="inline-flex w-fit flex-wrap gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-1">
                {(
                  [
                    ['race', 'Carrera'],
                    ['elimination', 'Eliminación'],
                    ['destruction', 'Destrucción'],
                    ['openworld', 'Battle Royale'],
                  ] as Array<[GameMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectMode(id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      hud.mode === id ? 'bg-[#f59e0b] text-[#111317]' : 'text-[#d0c8be] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hud.mode !== 'openworld' && (
                  <div className="inline-flex gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-1">
                    {(
                      [
                        ['canyon', 'Cañón'],
                        ['night', 'Ciudad'],
                        ['coast', 'Costa'],
                      ] as Array<[TrackId, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSelectTrack(id)}
                        className={`px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                          hud.trackId === id ? 'bg-white/20 text-white' : 'text-[#c2bab0] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                

                <div className="inline-flex gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-1">
                  {(
                    [
                      ['normal', 'Normal'],
                      ['hard', 'Difícil'],
                      ['chaos', 'Caos'],
                    ] as Array<[Difficulty, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectDifficulty(id)}
                      className={`px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                        hud.difficulty === id ? 'bg-white/20 text-white' : 'text-[#c2bab0] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={onStart}
                className="flex items-center gap-2.5 bg-[#f59e0b] px-9 py-3.5 text-sm font-bold text-[#111317] shadow-[0_10px_30px_rgba(245,158,11,0.35)] transition-transform duration-150 hover:bg-[#fbbf24] active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" />
                Arrancar
              </button>
              <span className="text-xs text-[#e0d8cc]">
                {VEHICLE_SPECS[hud.selectedVehicle].name}
                {hud.highScore > 0 && ` · Récord ${hud.highScore.toLocaleString('es-ES')}`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#d6cbbe]">
            <span>{formatKeyCode(hud.keyBindings.accel)}/{formatKeyCode(hud.keyBindings.brake)}/{formatKeyCode(hud.keyBindings.left)}/{formatKeyCode(hud.keyBindings.right)} conducir</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.drift)} derrape</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.boost)} nitro</span>
            <span aria-hidden="true">·</span>
            <span>Clic/{formatKeyCode(hud.keyBindings.fire)} disparar</span>
            <span aria-hidden="true">·</span>
            <span>Der/{formatKeyCode(hud.keyBindings.rocket)} misil</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.mine)} mina</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.emp)} EMP</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.shield)} escudo</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.oil)} aceite</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.airstrike)} aéreo</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.flares)} bengala</span>
            <span aria-hidden="true">·</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.camera)} cámara</span>
            <span aria-hidden="true">·</span>
            <span>{formatKeyCode(hud.keyBindings.pause)} pausa</span>
          </div>
        </div>
      )}

      {/* ===== GARAGE ===== */}
      {hud.state === 'GARAGE' && (
        <div className="pointer-events-none flex h-full w-full flex-col justify-between gap-4 overflow-y-auto p-4 sm:p-6 md:flex-row md:p-10">
          <div className="pointer-events-auto flex flex-row flex-wrap items-end justify-between gap-3 md:flex-col md:items-start md:justify-between">
            <div>
              <button
                type="button"
                onClick={onCloseGarage}
                className="rounded-2xl border-2 border-white/20 bg-slate-950/80 px-4 py-2 text-xs font-semibold text-[#f4efe6] hover:border-[#f59e0b]"
              >
                ← Volver
              </button>
              <h2 className="font-display mt-4 text-4xl font-bold text-[#f7f2e8]">
                Garaje
              </h2>
              <p className="font-mono mt-1 text-sm font-semibold text-[#fbbf24] tabular-nums">
                {hud.credits.toLocaleString('es-ES')} créditos
              </p>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleExportRoblox}
                disabled={isExporting}
                className="flex w-fit items-center gap-2 border border-[#f59e0b]/45 bg-[#0e1015]/88 px-4 py-2 text-xs font-semibold text-[#fde68a] transition-colors hover:border-[#f59e0b] disabled:opacity-55"
              >
                <Download className="h-3.5 w-3.5 text-[#fbbf24]" />
                {isExporting ? `Exportando ${exportProgress?.percent ?? 0}%` : 'Exportar Kit Roblox (.zip)'}
              </button>
              <button
                type="button"
                onClick={onStart}
                className="flex w-fit items-center gap-2 bg-[#f59e0b] px-7 py-3 text-sm font-bold text-[#111317] hover:bg-[#fbbf24]"
              >
                <Play className="h-4 w-4 fill-current" />
                Salir a pista
              </button>
            </div>
          </div>

          <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-5 overflow-y-auto rounded-2xl border-2 border-white/20 bg-slate-950/80 p-5">
            {/* Vehicles */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Vehículos</h3>
              <div className="mt-2.5 flex flex-col gap-2">
                {(['interceptor', 'muscle', 'buggy', 'juggernaut', 'hypercar'] as VehicleId[]).map((vid) => {
                  const spec = VEHICLE_SPECS[vid];
                  const unlocked = hud.unlockedVehicles.includes(vid);
                  const active = hud.selectedVehicle === vid;
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => onSelectVehicle(vid)}
                      className={`border p-3 text-left transition-colors ${
                        active
                          ? 'border-[#f59e0b] bg-[#f59e0b]/14'
                          : 'border-white/12 bg-white/[0.02] hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-[#f7f2e8]">{spec.name}</span>
                        <span className="font-mono text-xs text-[#fbbf24]">
                          {unlocked ? (active ? 'Equipado' : 'Listo') : `${spec.cost} CR`}
                        </span>
                      </div>
                      <div className="mt-1 flex gap-3 text-[11px] text-[#c7bfb4] tabular-nums">
                        <span>Vel {spec.speedRating}/10</span>
                        <span>Bli {spec.armorRating}/10</span>
                        <span>Man {spec.handlingRating}/10</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paint Swatches */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Pintura</h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {PAINT_SWATCHES.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => onSelectPaint(sw.id)}
                    title={sw.name}
                    className={`h-8 w-8 border-2 transition-transform ${
                      hud.selectedPaint === sw.id ? 'scale-110 border-white' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: sw.swatchHex }}
                  />
                ))}
              </div>
            </div>

            {/* Spoiler */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Alerón</h3>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {SPOILER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectSpoiler(opt.id)}
                    className={`border py-1.5 text-xs font-semibold transition-colors ${
                      hud.selectedSpoiler === opt.id
                        ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                        : 'border-white/14 bg-white/[0.03] text-[#d6cec3] hover:border-white/30'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Neon underglow */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Neón inferior</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NEON_OPTIONS.map((opt) => {
                  const active = hud.selectedNeon === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectNeon(opt.id)}
                      title={opt.label}
                      className={`flex items-center gap-1.5 border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-white bg-white/15 text-white'
                          : 'border-white/14 bg-white/[0.02] text-[#c7bfb4] hover:border-white/30'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 border border-white/30"
                        style={{ backgroundColor: opt.hex }}
                      />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Weapon */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Arma principal</h3>
              <div className="mt-2 flex flex-col gap-1.5">
                {WEAPON_OPTIONS.map((w) => {
                  const active = hud.selectedWeapon === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSelectWeapon(w.id)}
                      className={`flex items-center justify-between border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#f59e0b] bg-[#f59e0b]/14'
                          : 'border-white/12 bg-white/[0.02] hover:border-white/30'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#f4efe6]">{w.label}</div>
                        <div className="text-[11px] text-[#aeb6c4]">{w.desc}</div>
                      </div>
                      {active && <span className="font-mono text-[10px] font-bold text-[#fbbf24]">Equipada</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Upgrades */}
            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#e8b663]">Mejoras</h3>
              <div className="mt-2.5 flex flex-col gap-2">
                {UPGRADE_INFO.map((u) => {
                  const lvl = hud.upgrades[u.key];
                  const maxed = lvl >= u.maxLevel;
                  const cost = upgradeCost(u.key, lvl);
                  return (
                    <button
                      key={u.key}
                      type="button"
                      disabled={maxed || hud.credits < cost}
                      onClick={() => onBuyUpgrade(u.key)}
                      className="flex items-center justify-between border border-white/12 bg-white/[0.02] p-2.5 text-left transition-colors hover:border-[#f59e0b]/60 disabled:opacity-50"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#f4efe6]">
                          {u.label} <span className="font-mono text-[#c2bab0]">({lvl}/{u.maxLevel})</span>
                        </div>
                        <div className="text-[11px] text-[#aeb6c4]">{u.desc}</div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#fbbf24]">
                        {maxed ? 'Máx' : `${cost}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== PLAYING / COUNTDOWN HUD ===== */}
      {(hud.state === 'PLAYING' || hud.state === 'COUNTDOWN') && hud.photoMode && (
        <div className="pointer-events-auto absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 border border-white/20 bg-[#0e1015]/88 px-5 py-2.5 text-xs font-semibold text-[#f7f2e8]">
          <Camera className="h-4 w-4 text-[#fbbf24]" />
          <span>Modo foto activo</span>
          <button
            type="button"
            onClick={onTogglePhotoMode}
            className="bg-[#f59e0b] px-3 py-1 text-xs font-bold text-[#111317] hover:bg-[#fbbf24]"
          >
            Salir (K)
          </button>
        </div>
      )}
      {(hud.state === 'PLAYING' || hud.state === 'COUNTDOWN') && !hud.photoMode && (
        <>
          {/* Top-Left */}
          <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5 sm:top-4 sm:left-4">
            <div className="flex items-stretch gap-1.5 sm:gap-2">
              <div className="flex flex-col justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 px-2.5 py-1.5 sm:px-3.5 sm:py-2">
                <span className="font-display text-2xl font-extrabold leading-none text-[#fbbf24] tabular-nums sm:text-4xl">
                  {hud.position}°<span className="text-sm font-semibold text-[#c9c1b5] sm:text-lg">/{hud.totalRacers}</span>
                </span>
                <span className="mt-0.5 text-[10px] text-[#b8b0a5] sm:text-[11px]">Posición</span>
              </div>
              <div className="flex flex-col justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 px-2.5 py-1.5 tabular-nums sm:px-3.5 sm:py-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f4efe6] sm:gap-2.5 sm:text-sm">
                  {hud.mode === 'race' && <span>Vuelta <span className="font-mono">{hud.lap}/{hud.totalLaps}</span></span>}
                  {hud.mode === 'elimination' && <span className="text-red-400">Elim: {hud.elimTimer}s</span>}
                  {hud.mode === 'destruction' && <span className="text-[#f97316]">Destrucción</span>}
                  {hud.mode === 'openworld' && <span className="text-[#38bdf8]">Battle Royale</span>}
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="font-mono">{fmtTime(hud.raceTime)}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#c7bfb4] sm:mt-1 sm:gap-2.5 sm:text-xs">
                  <span>Bajas <strong className="font-mono text-white">{hud.kills}</strong></span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span>Pts <strong className="font-mono text-[#fbbf24]">{hud.score.toLocaleString('es-ES')}</strong></span>
                  {hud.combo > 1 && (
                    <>
                      <span aria-hidden="true" className="text-white/25">·</span>
                      <span className="font-mono font-bold text-[#fb923c]">×{hud.combo}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Compact circular speedometer + armor strip on mobile so lower corners stay free for touch pads */}
            {touchUi && (
              <div className="flex items-center gap-2 sm:hidden">
                <CircularSpeedometer
                  speedKmh={hud.speedKmh}
                  gear={hud.gear}
                  rpm={hud.rpm}
                  nitro={hud.nitro}
                  boosting={hud.boosting}
                  compact
                />
                <div className="flex w-32 flex-col gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 px-2.5 py-2">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-[#dfd7cc]">HP</span>
                    <strong className="font-mono text-white">{hud.hp}/{hud.maxHp}</strong>
                  </div>
                  <div className="h-1.5 w-full bg-white/12">
                    <div
                      className="h-full origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)))})`,
                        backgroundColor: hud.shieldActive ? '#38bdf8' : hud.hp / Math.max(1, hud.maxHp) < 0.3 ? '#ef4444' : '#10b981',
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Convoy Boss / Countdown / Alerts */}
          <div className="pointer-events-none absolute top-4 left-1/2 flex w-[min(390px,52vw)] -translate-x-1/2 flex-col items-center gap-2 text-center">
            {hud.bossName && (
              <div className="w-full border border-red-500/50 bg-[#0e1015]/88 px-3.5 py-2">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span className="text-red-300">{hud.bossName}</span>
                  <span className="font-mono text-white tabular-nums">{hud.bossHp}/{hud.bossMaxHp}</span>
                </div>
                <div className="h-2 w-full bg-white/12">
                  <div className="h-full origin-left bg-red-500" style={{ transform: `scaleX(${Math.max(0, hud.bossHp / Math.max(1, hud.bossMaxHp))})` }} />
                </div>
              </div>
            )}
            {(hud.state === 'COUNTDOWN' || (hud.banner && hud.banner.includes('¡YA!'))) && (
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-2.5 border border-white/18 bg-[#0b0d12]/92 px-4 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.7)]">
                  {[3, 2, 1].map((step) => {
                    const isRedOn = hud.state === 'COUNTDOWN' && hud.countdownValue <= step;
                    const isAmber = step === 1;
                    return (
                      <span
                        key={step}
                        className="h-5 w-5 rounded-full border border-white/20 transition-all duration-150"
                        style={{
                          backgroundColor: isRedOn
                            ? isAmber
                              ? '#fbbf24'
                              : '#ef4444'
                            : '#1e222b',
                          boxShadow: isRedOn
                            ? isAmber
                              ? '0 0 18px rgba(251,191,36,0.9)'
                              : '0 0 18px rgba(239,68,68,0.95)'
                            : 'none',
                        }}
                      />
                    );
                  })}
                  <span
                    className="h-5 w-5 rounded-full border border-white/20 transition-all duration-150"
                    style={{
                      backgroundColor: hud.state === 'PLAYING' ? '#10b981' : '#1e222b',
                      boxShadow: hud.state === 'PLAYING' ? '0 0 22px rgba(16,185,129,0.95)' : 'none',
                    }}
                  />
                </div>
                {hud.state === 'COUNTDOWN' && hud.countdownValue > 0 && (
                  <div
                    className="font-display font-extrabold leading-none text-[#fbbf24]"
                    style={{ fontSize: 'clamp(4.2rem, 10vw, 6.5rem)', textShadow: '0 8px 32px rgba(0,0,0,0.85)' }}
                  >
                    {hud.countdownValue}
                  </div>
                )}
              </div>
            )}
            {hud.banner && (
              <div className="animate-hud-pop border border-[#f59e0b]/45 bg-[#0e1015]/88 px-5 py-1.5">
                <span className="font-display text-xl font-bold text-[#f7f2e8]">{hud.banner}</span>
              </div>
            )}
            {hud.incomingMissile && hud.state === 'PLAYING' && (
              <div className="animate-hud-pop border border-red-500/80 bg-red-950/92 px-4 py-1 text-xs font-bold tracking-wide text-red-200">
                ¡Misil entrante!
              </div>
            )}
            {hud.wrongWay && hud.state === 'PLAYING' && (
              <div className="border border-red-500/60 bg-red-950/90 px-4 py-1 text-xs font-bold text-red-200">Dirección contraria</div>
            )}
            {hud.empStunned && (
              <div className="border border-sky-400/60 bg-sky-950/88 px-4 py-1 text-xs font-bold text-sky-200">EMP activo — velocidad reducida</div>
            )}
            {hud.oilSpinning && (
              <div className="border border-amber-400/60 bg-amber-950/88 px-4 py-1 text-xs font-bold text-amber-200">¡Patina sobre aceite!</div>
            )}
            {hud.killFeed && (
              <div className="animate-hud-pop border border-[#f59e0b]/35 bg-[#0e1015]/86 px-3.5 py-1 text-xs font-semibold text-[#ffd580]">
                {hud.killFeed}
              </div>
            )}
            {hud.droneActive && hud.state === 'PLAYING' && (
              <div className="border border-sky-400/55 bg-sky-950/82 px-3.5 py-0.5 text-[11px] font-semibold text-sky-200">
                Dron de apoyo aliado disparando
              </div>
            )}
            {hud.nemesisName && hud.state === 'PLAYING' && (
              <div className="border border-rose-500/60 bg-rose-950/88 px-3.5 py-0.5 text-[11px] font-bold text-rose-200">
                Némesis: {hud.nemesisName}
              </div>
            )}
            {hud.eventLabel && hud.state === 'PLAYING' && (
              <div className="border border-amber-400/55 bg-[#0e1015]/84 px-3.5 py-0.5 text-[11px] font-semibold text-[#fcd34d]">
                {hud.eventLabel}
              </div>
            )}
            {hud.lockedTargetName && hud.rockets > 0 && !hud.banner && hud.state === 'PLAYING' && (
              <div className="flex items-center gap-1.5 rounded-2xl border-2 border-white/20 bg-slate-950/80 px-3 py-1 text-xs text-[#fcd34d]">
                <Target className="h-3.5 w-3.5" />
                <span>{hud.lockedTargetName} · Misil ({formatKeyCode(hud.keyBindings.rocket)})</span>
              </div>
            )}
          </div>

          {/* Top-Right */}
          <div className="pointer-events-auto absolute top-3 right-3 flex flex-col items-end gap-2 sm:top-4 sm:right-4">
            <div className="flex flex-wrap justify-end gap-1 sm:gap-1.5">
              <button type="button" onClick={() => setTouchUi((v) => !v)} title="Botones táctiles móvil" aria-label="Botones táctiles" className={`flex h-9 w-9 items-center justify-center border ${touchUi ? 'border-[#f59e0b] bg-[#f59e0b]/25 text-[#fbbf24]' : 'border-white/14 bg-[#0e1015]/84 text-[#d6cec3]'}`}>
                <Gamepad2 className="h-4 w-4" />
              </button>
              <button type="button" onClick={onToggleAutoFire} title="Autodisparo (Tab)" aria-label="Autodisparo" className={`flex h-9 w-9 items-center justify-center border ${hud.autoFire ? 'border-[#f59e0b] bg-[#f59e0b]/25 text-[#fbbf24]' : 'border-white/14 bg-[#0e1015]/84 text-[#d6cec3]'}`}>
                <Crosshair className="h-4 w-4" />
              </button>
              <button type="button" onClick={onToggleCamera} title="Cámara (C)" aria-label="Cambiar cámara" className="flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 text-[#d6cec3] hover:text-white">
                <Video className="h-4 w-4" />
              </button>
              <button type="button" onClick={onTogglePhotoMode} title="Modo foto (K)" aria-label="Modo foto" className="hidden h-9 w-9 items-center justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 text-[#d6cec3] hover:border-[#f59e0b] hover:text-[#fbbf24] sm:flex">
                <Camera className="h-4 w-4" />
              </button>
              <button type="button" onClick={onToggleMusic} title="Música Rock (N)" aria-label="Música" className={`relative flex h-9 w-9 items-center justify-center border bg-[#0e1015]/84 hover:text-white ${hud.musicMuted ? 'border-white/10 text-[#6e7480]' : 'border-white/14 text-[#fbbf24]'}`}>
                <Music className="h-4 w-4" />
                {hud.musicMuted && <span className="pointer-events-none absolute h-px w-6 -rotate-45 bg-[#6e7480]" />}
              </button>
              <button type="button" onClick={onNextRadio} title={`Radio: ${hud.radioName} (J)`} aria-label="Cambiar emisora de radio" className="flex h-9 items-center rounded-2xl border-2 border-white/20 bg-slate-950/80 px-2 font-mono text-[10px] font-semibold text-[#fde68a] hover:border-[#f59e0b] whitespace-nowrap shrink-0">
                J·{hud.radioTrack + 1}
              </button>
              <button type="button" onClick={onToggleVoice} title="Voz femenina (L)" aria-label="Voz" className={`hidden h-9 w-9 items-center justify-center border bg-[#0e1015]/84 hover:text-white sm:flex ${hud.voiceMuted ? 'border-white/10 text-[#6e7480]' : 'border-white/14 text-[#38bdf8]'}`}>
                {hud.voiceMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button type="button" onClick={onToggleMute} title="Sonido (M)" aria-label="Sonido" className="flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 text-[#d6cec3] hover:text-white">
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button type="button" onClick={onTogglePause} title="Pausa (P)" aria-label="Pausar" className="flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-white/20 bg-slate-950/80 text-[#d6cec3] hover:text-white">
                <Pause className="h-4 w-4" />
              </button>
            </div>
            <div className="hidden sm:block">
              <Minimap hud={hud} />
            </div>
          </div>

          {/* Bottom-Left: Armor + Full Arsenal Strip (PC / hidden on compact mobile touch mode to prevent overlap) */}
          <div className={`pointer-events-auto absolute bottom-4 left-4 w-72 flex-col gap-2 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-3 ${touchUi ? 'hidden md:flex' : 'flex'}`}>
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-[#dfd7cc]">Blindaje</span>
                <span className="font-mono font-semibold text-white tabular-nums">{hud.hp}/{hud.maxHp}</span>
              </div>
              <div className="h-2 w-full bg-white/12">
                <div
                  className="h-full origin-left transition-transform duration-150"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)))})`,
                    backgroundColor: hud.shieldActive ? '#38bdf8' : hud.hp / Math.max(1, hud.maxHp) < 0.3 ? '#ef4444' : '#10b981',
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 border-t border-white/10 pt-2 text-center text-[11px]">
              <button type="button" onClick={onRocket} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-[#f97316]">
                <div className="font-mono font-bold text-[#fb923c] tabular-nums">{hud.rockets}</div>
                <div className="truncate text-[#c7bfb4]">Misil {formatKeyCode(hud.keyBindings.rocket)}</div>
              </button>
              <button type="button" onClick={onMine} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-red-400">
                <div className="font-mono font-bold text-red-400 tabular-nums">{hud.mines}</div>
                <div className="truncate text-[#c7bfb4]">Mina {formatKeyCode(hud.keyBindings.mine)}</div>
              </button>
              <button type="button" onClick={onEmp} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-sky-400">
                <div className="flex items-center justify-center font-mono font-bold text-sky-400 tabular-nums">
                  <Zap className="h-3 w-3" />{Math.round(hud.empReady * 100)}%
                </div>
                <div className="truncate text-[#c7bfb4]">EMP {formatKeyCode(hud.keyBindings.emp)}</div>
              </button>
              <button type="button" onClick={onShield} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-emerald-400">
                <div className="flex items-center justify-center font-mono font-bold text-emerald-400 tabular-nums">
                  <Shield className="h-3 w-3" />{Math.round(hud.shieldReady * 100)}%
                </div>
                <div className="truncate text-[#c7bfb4]">Esc {formatKeyCode(hud.keyBindings.shield)}</div>
              </button>
              <button type="button" onClick={onOil} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-amber-400">
                <div className="flex items-center justify-center gap-0.5 font-mono font-bold text-amber-300 tabular-nums">
                  <Droplet className="h-3 w-3" />{hud.oilSlicks}
                </div>
                <div className="truncate text-[#c7bfb4]">Aceite {formatKeyCode(hud.keyBindings.oil)}</div>
              </button>
              <button type="button" onClick={onAirstrike} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-rose-400">
                <div className="flex items-center justify-center gap-0.5 font-mono font-bold text-rose-400 tabular-nums">
                  <Plane className="h-3 w-3" />{Math.round(hud.airstrikeReady * 100)}%
                </div>
                <div className="truncate text-[#c7bfb4]">Aéreo {formatKeyCode(hud.keyBindings.airstrike)}</div>
              </button>
              <button type="button" onClick={onFlares} className="rounded-xl border-2 border-white/15 bg-slate-800/80 px-1 py-1 hover:border-yellow-300">
                <div className="flex items-center justify-center gap-0.5 font-mono font-bold text-yellow-300 tabular-nums">
                  <Sparkles className="h-3 w-3" />{hud.flares}
                </div>
                <div className="truncate text-[#c7bfb4]">Beng {formatKeyCode(hud.keyBindings.flares)}</div>
              </button>
            </div>
          </div>

          {/* Bottom-Right: Circular Racing Speedometer + Integrated Nitro Bar (PC) */}
          <div className={`pointer-events-none absolute right-5 bottom-5 ${touchUi ? 'hidden md:block' : 'block'}`}>
            <CircularSpeedometer
              speedKmh={hud.speedKmh}
              gear={hud.gear}
              rpm={hud.rpm}
              nitro={hud.nitro}
              boosting={hud.boosting}
            />
          </div>

          {/* Complete Mobile Touch Controls Layer: Left = Steering Only | Right = Pedals (Gas, Brake, Drift, Nitro, Fire) + Arsenal */}
          {touchUi && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 select-none touch-none sm:inset-x-5 sm:bottom-5">
              {/* Left Thumb Cluster: Dedicated Steering Only */}
              <div className="pointer-events-auto flex items-end gap-2.5">
                <button
                  type="button"
                  aria-label="Girar izquierda"
                  onPointerDown={() => onTouchControl({ steer: -1 })}
                  onPointerUp={() => onTouchControl({ steer: 0 })}
                  onPointerCancel={() => onTouchControl({ steer: 0 })}
                  onPointerLeave={() => onTouchControl({ steer: 0 })}
                  className="flex min-h-[66px] min-w-[72px] items-center justify-center border border-white/25 bg-[#0e1015]/88 text-2xl font-bold text-white active:border-[#f59e0b] active:bg-[#f59e0b]/25"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Girar derecha"
                  onPointerDown={() => onTouchControl({ steer: 1 })}
                  onPointerUp={() => onTouchControl({ steer: 0 })}
                  onPointerCancel={() => onTouchControl({ steer: 0 })}
                  onPointerLeave={() => onTouchControl({ steer: 0 })}
                  className="flex min-h-[66px] min-w-[72px] items-center justify-center border border-white/25 bg-[#0e1015]/88 text-2xl font-bold text-white active:border-[#f59e0b] active:bg-[#f59e0b]/25"
                >
                  →
                </button>
              </div>

              {/* Right Thumb Cluster: Compact Arsenal + Fire/Drift/Nitro + Brake/Gas Pedals */}
              <div className="pointer-events-auto flex flex-col items-end gap-1.5">
                <div className="grid grid-cols-4 gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-1 text-center text-[10px]">
                  <button type="button" onClick={onRocket} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-[#fb923c] active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{hud.rockets}</div>
                    <div>Misil</div>
                  </button>
                  <button type="button" onClick={onMine} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-red-400 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{hud.mines}</div>
                    <div>Mina</div>
                  </button>
                  <button type="button" onClick={onEmp} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-sky-400 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{Math.round(hud.empReady * 100)}%</div>
                    <div>EMP</div>
                  </button>
                  <button type="button" onClick={onShield} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-emerald-400 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{Math.round(hud.shieldReady * 100)}%</div>
                    <div>Escudo</div>
                  </button>
                  <button type="button" onClick={onOil} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-amber-300 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{hud.oilSlicks}</div>
                    <div>Aceite</div>
                  </button>
                  <button type="button" onClick={onAirstrike} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-rose-400 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{Math.round(hud.airstrikeReady * 100)}%</div>
                    <div>Aéreo</div>
                  </button>
                  <button type="button" onClick={onFlares} className="min-h-[32px] min-w-[44px] border border-white/12 bg-white/[0.04] px-1 text-yellow-300 active:bg-white/15">
                    <div className="font-mono font-bold tabular-nums">{hud.flares}</div>
                    <div>Beng</div>
                  </button>
                </div>

                {/* Action row above pedals: Fire, Drift, Nitro */}
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onPointerDown={() => onTouchControl({ fire: true })}
                    onPointerUp={() => onTouchControl({ fire: false })}
                    onPointerCancel={() => onTouchControl({ fire: false })}
                    onPointerLeave={() => onTouchControl({ fire: false })}
                    className="flex min-h-[44px] min-w-[60px] items-center justify-center border border-rose-500/70 bg-rose-600/30 px-2.5 text-[11px] font-extrabold text-rose-100 active:bg-rose-500/60"
                  >
                    FUEGO
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onTouchControl({ drift: true })}
                    onPointerUp={() => onTouchControl({ drift: false })}
                    onPointerCancel={() => onTouchControl({ drift: false })}
                    onPointerLeave={() => onTouchControl({ drift: false })}
                    className="flex min-h-[44px] min-w-[64px] items-center justify-center border border-amber-400/60 bg-[#0e1015]/88 px-2.5 text-[11px] font-extrabold text-[#fde68a] active:bg-amber-500/30"
                  >
                    DERRAPE
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onTouchControl({ boost: true, accel: true })}
                    onPointerUp={() => onTouchControl({ boost: false, accel: false })}
                    onPointerCancel={() => onTouchControl({ boost: false, accel: false })}
                    onPointerLeave={() => onTouchControl({ boost: false, accel: false })}
                    className="flex min-h-[44px] min-w-[58px] items-center justify-center border border-[#38bdf8]/70 bg-[#38bdf8]/25 px-2.5 text-[11px] font-extrabold text-[#e0f2fe] active:bg-[#38bdf8]/55"
                  >
                    NITRO
                  </button>
                </div>

                {/* Natural Bottom Pedals: Brake + Gas */}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={() => onTouchControl({ brake: true })}
                    onPointerUp={() => onTouchControl({ brake: false })}
                    onPointerCancel={() => onTouchControl({ brake: false })}
                    onPointerLeave={() => onTouchControl({ brake: false })}
                    className="flex min-h-[58px] min-w-[74px] items-center justify-center border border-red-400/60 bg-red-950/75 px-3 text-xs font-extrabold text-red-200 active:bg-red-500/45"
                  >
                    FRENO
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onTouchControl({ accel: true })}
                    onPointerUp={() => onTouchControl({ accel: false })}
                    onPointerCancel={() => onTouchControl({ accel: false })}
                    onPointerLeave={() => onTouchControl({ accel: false })}
                    className="flex min-h-[58px] min-w-[114px] items-center justify-center bg-[#f59e0b] px-4 text-sm font-extrabold text-[#111317] active:bg-[#fbbf24]"
                  >
                    GAS
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===== PAUSE ===== */}
      {hud.state === 'PAUSED' && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-[#08090d]/74 p-6">
          <div className="w-full max-w-sm animate-hud-pop border border-white/14 bg-[#14171d]/96 p-8 text-center">
            <h2 className="font-display text-4xl font-bold text-[#f7f2e8]">Pausa</h2>
            <p className="mt-2 text-sm text-[#c7bfb4] tabular-nums">{hud.position}° lugar · {hud.kills} bajas · {fmtTime(hud.raceTime)}</p>
            <div className="mt-7 flex flex-col gap-3">
              <button type="button" onClick={onResume} className="flex w-full items-center justify-center gap-2 bg-[#f59e0b] px-6 py-3 text-sm font-bold text-[#111317] hover:bg-[#fbbf24]">
                <Play className="h-4 w-4 fill-current" />Continuar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowControls(true);
                  setListeningAction(null);
                }}
                className="flex w-full items-center justify-center gap-2 border border-white/18 px-6 py-2.5 text-sm font-semibold text-[#f4efe6] hover:border-[#f59e0b]/70 hover:text-[#fbbf24]"
              >
                <Keyboard className="h-4 w-4" />Configurar teclas PC
              </button>
              <button type="button" onClick={onStart} className="flex w-full items-center justify-center gap-2 border border-white/18 px-6 py-3 text-sm font-semibold text-[#f4efe6] hover:border-white/40">
                <RotateCcw className="h-4 w-4" />Reiniciar
              </button>
              <button type="button" onClick={onReturnTitle} className="px-6 py-2 text-sm font-medium text-[#c0b8ad] hover:text-white">
                Volver al menú
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== PC KEYBINDING CONFIGURATOR MODAL (Title + Pause) ===== */}
      {showControls && (hud.state === 'TITLE_MENU' || hud.state === 'PAUSED') && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#08090d]/75 p-4">
          <div className="w-full max-w-xl animate-hud-pop border border-[#f59e0b]/40 bg-[#0e1015]/98 p-5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="font-display flex items-center gap-2 text-xl font-bold text-[#f7f2e8]">
                  <Keyboard className="h-5 w-5 text-[#fbbf24]" />
                  Configurar Teclas de PC
                </h3>
                <p className="mt-0.5 text-xs text-[#aeb6c4]">
                  Haz clic en cualquier botón y pulsa la nueva tecla para asignarla (Esc cancela).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowControls(false);
                  setListeningAction(null);
                }}
                aria-label="Cerrar teclas PC"
                className="text-[#aeb6c4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 max-h-[58vh] space-y-4 overflow-y-auto pr-1">
              {([
                ['drive', 'Conducción'],
                ['combat', 'Disparo y Arsenal'],
                ['util', 'Cámara y Carrera'],
              ] as const).map(([grp, title]) => (
                <div key={grp}>
                  <h4 className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#e8b663]">{title}</h4>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {KEY_ACTION_META.filter((m) => m.group === grp).map((meta) => {
                      const listening = listeningAction === meta.action;
                      const currentCode = hud.keyBindings[meta.action];
                      return (
                        <div
                          key={meta.action}
                          className="flex items-center justify-between border border-white/10 bg-[#151820]/80 px-3 py-1.5 text-xs"
                        >
                          <span className="font-medium text-[#e2dcd2]">{meta.label}</span>
                          <button
                            type="button"
                            onClick={() => setListeningAction(listening ? null : meta.action)}
                            className={`min-w-[84px] border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                              listening
                                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                                : 'border-white/18 bg-[#0e1015] text-[#fbbf24] hover:border-[#f59e0b]'
                            }`}
                          >
                            {listening ? 'Pulsa tecla…' : formatKeyCode(currentCode)}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => {
                  setListeningAction(null);
                  onResetKeyBindings();
                }}
                className="flex items-center gap-1.5 border border-white/18 px-3.5 py-1.5 text-xs font-semibold text-[#d6cec3] hover:border-[#f59e0b] hover:text-[#fbbf24]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restablecer predeterminadas
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowControls(false);
                  setListeningAction(null);
                }}
                className="bg-[#f59e0b] px-5 py-1.5 text-xs font-bold text-[#111317] hover:bg-[#fbbf24]"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== GAME OVER / RESULTS ===== */}
      {hud.state === 'GAME_OVER' && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-[#08090d]/78 p-6">
          <div className="w-full max-w-lg animate-hud-pop border border-white/14 bg-[#14171d]/96 p-7">
            <div className="text-center">
              <p className="text-xs font-semibold tracking-[0.15em] text-[#fbbf24]">
                {hud.isNewRecord ? 'Nuevo récord' : hud.victory ? 'Carrera completada' : 'Fin de la sesión'}
              </p>
              <h2 className="font-display mt-1 text-4xl font-extrabold text-[#f7f2e8]">
                {hud.victory ? '¡Victoria!' : 'Resultados'}
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-4 border-y border-white/10 py-3.5 text-center tabular-nums">
              <div><div className="font-mono text-xl font-bold text-[#fbbf24]">{hud.score.toLocaleString('es-ES')}</div><div className="text-[11px] text-[#b5ada2]">Puntos</div></div>
              <div className="border-x border-white/10"><div className="font-mono text-xl font-bold text-[#34d399]">+{hud.earnedCredits}</div><div className="text-[11px] text-[#b5ada2]">Créditos</div></div>
              <div className="border-r border-white/10"><div className="font-mono text-xl font-bold text-white">{hud.kills}</div><div className="text-[11px] text-[#b5ada2]">Bajas</div></div>
              <div><div className="font-mono text-xl font-bold text-white">{fmtTime(hud.raceTime)}</div><div className="text-[11px] text-[#b5ada2]">Tiempo</div></div>
            </div>

            <div className="mt-4 flex gap-1 rounded-2xl border-2 border-white/20 bg-slate-950/80 p-1">
              <button
                type="button"
                onClick={() => setResultsTab('standings')}
                className={`flex-1 py-1.5 text-xs font-semibold transition-colors ${
                  resultsTab === 'standings' ? 'bg-[#f59e0b] text-[#111317]' : 'text-[#c7bfb4] hover:text-white'
                }`}
              >
                Posiciones
              </button>
              <button
                type="button"
                onClick={() => {
                  setResultsTab('leaderboard');
                  void refreshGlobalBoard();
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 py-1.5 text-xs font-semibold transition-colors ${
                  resultsTab === 'leaderboard' ? 'bg-[#38bdf8] text-[#111317]' : 'text-[#c7bfb4] hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                Top Global
              </button>
            </div>

            {resultsTab === 'standings' ? (
              <div className="mt-3 max-h-44 space-y-1 overflow-y-auto">
                {hud.standings.map((st, idx) => (
                  <div key={st.name} className={`flex items-center justify-between px-3 py-1.5 text-sm tabular-nums ${st.isPlayer ? 'bg-[#f59e0b]/18 font-semibold text-[#fde68a]' : 'text-[#d8d0c5]'}`}>
                    <div className="flex items-center gap-3">
                      <span className="font-mono w-5 text-xs text-[#b5ada2]">{idx + 1}°</span>
                      <span className="h-2.5 w-2.5" style={{ backgroundColor: st.color }} />
                      <span>{st.name}</span>
                    </div>
                    <span className="font-mono text-xs text-[#c7bfb4]">
                      {st.eliminated ? 'Eliminado' : `${st.kills} bajas`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {!authUser && (
                  <div className="flex items-center justify-between border border-[#38bdf8]/35 bg-[#38bdf8]/10 px-3 py-2 text-xs">
                    <span className="text-[#bae6fd]">Conecta Google para subir esta marca</span>
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignIn()}
                      className="flex items-center gap-1 bg-[#38bdf8] px-2.5 py-1 font-bold text-[#111317] hover:bg-[#7dd3fc]"
                    >
                      <LogIn className="h-3 w-3" />
                      Entrar
                    </button>
                  </div>
                )}
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {loadingGlobal ? (
                    <p className="py-3 text-center text-xs text-[#aeb6c4]">Cargando Top Global…</p>
                  ) : globalBoard.length > 0 ? (
                    globalBoard.slice(0, 10).map((entry, idx) => (
                      <div key={entry.uid} className={`flex items-center justify-between px-3 py-1.5 text-xs tabular-nums ${entry.uid === authUser?.uid ? 'bg-[#38bdf8]/18 font-semibold text-[#e0f2fe]' : idx === 0 ? 'bg-[#f59e0b]/16 font-semibold text-[#fde68a]' : 'text-[#d8d0c5]'}`}>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono w-5 text-[#fbbf24]">#{idx + 1}</span>
                          <span>{entry.pilot}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-[#34d399]">{entry.wins}V</span>
                          <span className="text-[#fb923c]">{entry.totalKills}B</span>
                          <span className="font-bold text-white">{entry.bestScore.toLocaleString('es-ES')}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    leaderboard.slice(0, 10).map((entry, idx) => (
                      <div key={entry.id} className={`flex items-center justify-between px-3 py-1.5 text-xs tabular-nums ${idx === 0 ? 'bg-[#f59e0b]/16 font-semibold text-[#fde68a]' : 'text-[#d8d0c5]'}`}>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono w-5 text-[#fbbf24]">#{idx + 1}</span>
                          <span>{entry.pilot}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-[#fb923c]">{entry.kills}B</span>
                          <span className="font-bold text-white">{entry.score.toLocaleString('es-ES')}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" onClick={onStart} className="flex items-center justify-center gap-2 bg-[#f59e0b] px-5 py-3 text-sm font-bold text-[#111317] hover:bg-[#fbbf24]">
                <RotateCcw className="h-4 w-4" />Volver a correr
              </button>
              <button type="button" onClick={onOpenGarage} className="flex items-center justify-center gap-2 border border-white/18 px-5 py-3 text-sm font-semibold text-[#f4efe6] hover:border-[#f59e0b]">
                <Wrench className="h-4 w-4" />Garaje
              </button>
            </div>
            <button type="button" onClick={onReturnTitle} className="mt-2.5 w-full py-1.5 text-sm font-medium text-[#c0b8ad] hover:text-white">
              Volver al menú
            </button>
          </div>
        </div>
      )}

      {/* ===== ROBLOX EXPORT PROGRESS / ERROR TOAST ===== */}
      {(exportProgress || exportError) && (
        <div className="pointer-events-auto fixed right-6 bottom-6 z-40 w-80 animate-hud-pop border border-[#f59e0b]/45 bg-[#0e1015]/96 p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.75)]">
          {exportError ? (
            <div className="flex items-start justify-between gap-2 text-xs text-red-300">
              <span>{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                aria-label="Cerrar error"
                className="text-[#aeb6c4] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            exportProgress && (
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#f7f2e8]">
                  <span className="truncate pr-2">{exportProgress.label}</span>
                  <span className="font-mono text-[#fbbf24] tabular-nums">{exportProgress.percent}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full bg-white/12">
                  <div
                    className="h-full origin-left bg-[#f59e0b] transition-transform duration-150"
                    style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, exportProgress.percent / 100))})` }}
                  />
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
