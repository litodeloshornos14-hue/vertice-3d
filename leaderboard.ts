import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { GameMode, TrackId, VehicleId } from './types';

export interface LeaderboardEntry {
  id: string;
  pilot: string;
  score: number;
  kills: number;
  timeSec: number;
  mode: GameMode;
  trackId: TrackId;
  vehicleId: VehicleId;
  victory: boolean;
  createdAt: number;
}

export interface GlobalLeaderboardEntry {
  uid: string;
  pilot: string;
  bestScore: number;
  totalKills: number;
  wins: number;
  bestTimeSec: number;
  mode: GameMode;
  trackId: TrackId;
  vehicleId: VehicleId;
}

const LEADERBOARD_KEY = 'asfalto_rojo_leaderboard_v1';
const CALLSIGN_KEY = 'asfalto_rojo_pilot_name_v1';
const MAX_ENTRIES = 15;
const VALID_MODES: readonly GameMode[] = ['race', 'elimination', 'destruction', 'openworld'];
const VALID_TRACKS: readonly TrackId[] = ['canyon', 'night', 'coast'];
const VALID_VEHICLES: readonly VehicleId[] = ['interceptor', 'muscle', 'buggy', 'juggernaut', 'hypercar'];

function sanitizePilot(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length >= 1 ? cleaned : 'Piloto Rojo';
}

function sanitizeMode(m: GameMode): GameMode {
  return VALID_MODES.includes(m) ? m : 'race';
}

function sanitizeTrack(t: TrackId): TrackId {
  return VALID_TRACKS.includes(t) ? t : 'canyon';
}

function sanitizeVehicle(v: VehicleId): VehicleId {
  return VALID_VEHICLES.includes(v) ? v : 'muscle';
}

export function loadPilotCallsign(): string {
  try {
    const raw = localStorage.getItem(CALLSIGN_KEY);
    if (raw && raw.trim().length > 0) return raw.trim().slice(0, 18);
  } catch {
    // Ignore storage restriction
  }
  return 'Piloto Rojo';
}

export function savePilotCallsign(name: string): string {
  const clean = sanitizePilot(name);
  try {
    localStorage.setItem(CALLSIGN_KEY, clean);
  } catch {
    // Ignore storage restriction
  }
  return clean;
}

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LeaderboardEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.pilot === 'string' &&
          typeof item.score === 'number' &&
          Number.isFinite(item.score),
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function recordLeaderboardRun(
  entry: Omit<LeaderboardEntry, 'id' | 'createdAt'>,
): LeaderboardEntry[] {
  const current = loadLeaderboard();
  if (entry.score <= 0 && entry.kills <= 0 && !entry.victory) {
    return current;
  }
  const nextEntry: LeaderboardEntry = {
    ...entry,
    pilot: sanitizePilot(entry.pilot),
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const updated = [...current, nextEntry]
    .sort((a, b) => b.score - a.score || b.kills - a.kills || a.timeSec - b.timeSec)
    .slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage restriction
  }
  return updated;
}

export async function fetchGlobalLeaderboard(): Promise<GlobalLeaderboardEntry[]> {
  const colPath = 'leaderboard';
  try {
    const q = query(
      collection(db, colPath),
      where('bestScore', '>=', 0),
      orderBy('bestScore', 'desc'),
      limit(15),
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: typeof d.uid === 'string' ? d.uid : docSnap.id,
        pilot: typeof d.pilot === 'string' ? d.pilot : 'Piloto',
        bestScore: typeof d.bestScore === 'number' ? d.bestScore : 0,
        totalKills: typeof d.totalKills === 'number' ? d.totalKills : 0,
        wins: typeof d.wins === 'number' ? d.wins : 0,
        bestTimeSec: typeof d.bestTimeSec === 'number' ? d.bestTimeSec : 0,
        mode: sanitizeMode(d.mode as GameMode),
        trackId: sanitizeTrack(d.trackId as TrackId),
        vehicleId: sanitizeVehicle(d.vehicleId as VehicleId),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function syncGlobalScore(
  user: User,
  run: {
    pilot: string;
    score: number;
    kills: number;
    timeSec: number;
    mode: GameMode;
    trackId: TrackId;
    vehicleId: VehicleId;
    victory: boolean;
  },
): Promise<boolean> {
  if (!user.uid || !user.emailVerified) return false;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(user.uid)) return false;

  const cleanScore = Math.max(0, Math.min(99999999, Math.round(run.score)));
  const cleanKills = Math.max(0, Math.min(999999, Math.floor(run.kills)));
  const cleanWin = run.victory ? 1 : 0;
  if (cleanScore <= 0 && cleanKills <= 0 && cleanWin === 0) return false;

  const cleanPilot = sanitizePilot(run.pilot || user.displayName || 'Piloto Rojo');
  const cleanTime = Math.max(0, Math.min(86400, Number(run.timeSec.toFixed(2))));
  const cleanMode = sanitizeMode(run.mode);
  const cleanTrack = sanitizeTrack(run.trackId);
  const cleanVehicle = sanitizeVehicle(run.vehicleId);

  const docPath = `leaderboard/${user.uid}`;
  const docRef = doc(db, 'leaderboard', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(docRef, {
        uid: user.uid,
        pilot: cleanPilot,
        bestScore: cleanScore,
        totalKills: cleanKills,
        wins: cleanWin,
        bestTimeSec: cleanTime,
        mode: cleanMode,
        trackId: cleanTrack,
        vehicleId: cleanVehicle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  const prev = existingSnap.data();
  const prevScore = typeof prev.bestScore === 'number' ? prev.bestScore : 0;
  const prevKills = typeof prev.totalKills === 'number' ? Math.floor(prev.totalKills) : 0;
  const prevWins = typeof prev.wins === 'number' ? Math.floor(prev.wins) : 0;
  const prevTime = typeof prev.bestTimeSec === 'number' ? prev.bestTimeSec : 0;

  const nextBestScore = Math.max(prevScore, cleanScore);
  const nextKills = Math.min(999999, prevKills + cleanKills);
  const nextWins = Math.min(999999, prevWins + cleanWin);
  const beatScore = cleanScore > prevScore;

  // Skip no-op writes to preserve Firestore quota
  if (
    nextBestScore === prevScore &&
    nextKills === prevKills &&
    nextWins === prevWins &&
    cleanPilot === prev.pilot
  ) {
    return false;
  }

  try {
    await updateDoc(docRef, {
      pilot: cleanPilot,
      bestScore: nextBestScore,
      totalKills: nextKills,
      wins: nextWins,
      bestTimeSec: beatScore ? cleanTime : prevTime,
      mode: beatScore ? cleanMode : sanitizeMode(prev.mode as GameMode),
      trackId: beatScore ? cleanTrack : sanitizeTrack(prev.trackId as TrackId),
      vehicleId: beatScore ? cleanVehicle : sanitizeVehicle(prev.vehicleId as VehicleId),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
