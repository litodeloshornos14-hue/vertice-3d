import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildCombatCar, CarLivery } from './carModels';
import { getPaintById, NEON_OPTIONS, RADIO_TRACKS, SPOILER_OPTIONS, VEHICLE_SPECS, WEAPON_OPTIONS } from './garage';
import { createRacingTextures, createRampTexture } from './textures';
import { buildWorldTrack } from './track';
import { TrackId, VehicleId } from './types';

export interface ExportProgress {
  percent: number;
  label: string;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

// ===== Lightweight Zero-Dependency CRC32 + Store ZIP Builder =====
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: ZipEntry[]): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // store (uncompressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    const localBytes = new Uint8Array(localHeader);
    localParts.push(localBytes, data);

    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += localBytes.length + data.length;
  }

  let centralSize = 0;
  for (const c of centralParts) centralSize += c.length;

  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, new Uint8Array(eocd)];
  const totalBytes = allParts.reduce((sum, part) => sum + part.byteLength, 0);
  const zipBuffer = new ArrayBuffer(totalBytes);
  const zipView = new Uint8Array(zipBuffer);
  let writeOffset = 0;
  for (const part of allParts) {
    zipView.set(part, writeOffset);
    writeOffset += part.byteLength;
  }

  return new Blob([zipBuffer], {
    type: 'application/zip',
  });
}

// ===== Texture -> PNG Helpers =====
async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo convertir textura a PNG'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function dataTextureToPngBytes(tex: THREE.DataTexture): Promise<Uint8Array> {
  const img = tex.image as { data: Uint8Array; width: number; height: number };
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  const id = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  ctx.putImageData(id, 0, 0);
  return canvasToPngBytes(c);
}

// ===== Offline Audio -> 16-bit PCM WAV Encoder =====
function audioBufferToWavBytes(buf: AudioBuffer): Uint8Array {
  const numCh = buf.numberOfChannels;
  const sr = buf.sampleRate;
  const len = buf.length;
  const dataBytes = len * numCh * 2;
  const ab = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(ab);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, numCh, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * numCh * 2, true);
  v.setUint16(32, numCh * 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, dataBytes, true);

  let pos = 44;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) channels.push(buf.getChannelData(c));
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(pos, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      pos += 2;
    }
  }
  return new Uint8Array(ab);
}

function makeOfflineNoise(ctx: OfflineAudioContext, sec: number, color: 'white' | 'pink' | 'brown'): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * sec);
  const b = ctx.createBuffer(1, len, sr);
  const d = b.getChannelData(0);
  if (color === 'white') {
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } else if (color === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      b3 = 0.1848 * w;
      d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3) * 0.16));
    }
  } else {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      d[i] = Math.max(-1, Math.min(1, last * 3.4));
    }
  }
  return b;
}

function makeWarmCurve(drive = 2.6): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}

async function renderSoundWavs(onStep: (label: string) => void): Promise<ZipEntry[]> {
  const sr = 44100;
  const out: ZipEntry[] = [];

  const renderOne = async (filename: string, duration: number, build: (ctx: OfflineAudioContext, master: AudioNode) => void) => {
    const ctx = new OfflineAudioContext(1, Math.ceil(sr * duration), sr);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    build(ctx, comp);
    const rendered = await ctx.startRendering();
    out.push({ name: `sonidos/${filename}`, data: audioBufferToWavBytes(rendered) });
  };

  onStep('Generando efectos de armas...');
  // 1. Minigun
  await renderOne('sfx_ametralladora.wav', 0.12, (ctx, dst) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(185, 0);
    o.frequency.exponentialRampToValueAtTime(48, 0.06);
    g.gain.setValueAtTime(0.45, 0);
    g.gain.exponentialRampToValueAtTime(0.001, 0.075);
    o.connect(g); g.connect(dst);
    o.start(0); o.stop(0.08);

    const n = ctx.createBufferSource();
    n.buffer = makeOfflineNoise(ctx, 0.08, 'white');
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 1.6;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35, 0); ng.gain.exponentialRampToValueAtTime(0.001, 0.055);
    n.connect(f); f.connect(ng); ng.connect(dst);
    n.start(0); n.stop(0.06);
  });

  // 2. Shotgun
  await renderOne('sfx_escopeta.wav', 0.3, (ctx, dst) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(140, 0); o.frequency.exponentialRampToValueAtTime(34, 0.14);
    g.gain.setValueAtTime(0.65, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.16);
    o.connect(g); g.connect(dst); o.start(0); o.stop(0.18);

    const n = ctx.createBufferSource(); n.buffer = makeOfflineNoise(ctx, 0.25, 'pink');
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2800, 0); f.frequency.exponentialRampToValueAtTime(320, 0.22);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.55, 0); ng.gain.exponentialRampToValueAtTime(0.001, 0.23);
    n.connect(f); f.connect(ng); ng.connect(dst); n.start(0); n.stop(0.24);
  });

  // 3. Laser
  await renderOne('sfx_laser.wav', 0.18, (ctx, dst) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(1280, 0); o.frequency.exponentialRampToValueAtTime(210, 0.12);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.45, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.13);
    o.connect(f); f.connect(g); g.connect(dst); o.start(0); o.stop(0.15);
  });

  // 4. Rocket launch
  await renderOne('sfx_lanzamisil.wav', 1.2, (ctx, dst) => {
    const p = ctx.createOscillator();
    p.type = 'sine'; p.frequency.setValueAtTime(145, 0); p.frequency.exponentialRampToValueAtTime(34, 0.16);
    const pg = ctx.createGain(); pg.gain.setValueAtTime(0.55, 0); pg.gain.exponentialRampToValueAtTime(0.001, 0.19);
    p.connect(pg); pg.connect(dst); p.start(0); p.stop(0.2);

    const body = ctx.createBufferSource(); body.buffer = makeOfflineNoise(ctx, 1.18, 'brown');
    const sat = ctx.createWaveShaper(); sat.curve = makeWarmCurve(3.0);
    const bf = ctx.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.setValueAtTime(640, 0); bf.frequency.exponentialRampToValueAtTime(190, 1.05);
    const bg = ctx.createGain(); bg.gain.setValueAtTime(0.01, 0); bg.gain.linearRampToValueAtTime(0.6, 0.05); bg.gain.exponentialRampToValueAtTime(0.001, 1.15);
    body.connect(sat); sat.connect(bf); bf.connect(bg); bg.connect(dst); body.start(0); body.stop(1.16);
  });

  // 5. Explosion
  await renderOne('sfx_explosion.wav', 0.85, (ctx, dst) => {
    const sub = ctx.createOscillator();
    sub.type = 'sine'; sub.frequency.setValueAtTime(118, 0); sub.frequency.exponentialRampToValueAtTime(24, 0.52);
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0.6, 0); sg.gain.exponentialRampToValueAtTime(0.001, 0.56);
    sub.connect(sg); sg.connect(dst); sub.start(0); sub.stop(0.6);

    const n = ctx.createBufferSource(); n.buffer = makeOfflineNoise(ctx, 0.8, 'pink');
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1850, 0); f.frequency.exponentialRampToValueAtTime(95, 0.65);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.55, 0); ng.gain.exponentialRampToValueAtTime(0.001, 0.72);
    n.connect(f); f.connect(ng); ng.connect(dst); n.start(0); n.stop(0.75);
  });

  // 6. Impact, Boost, Countdown, EMP, Shield, Motor loop
  await renderOne('sfx_impacto.wav', 0.22, (ctx, dst) => {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(118, 0); o.frequency.exponentialRampToValueAtTime(36, 0.14);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.42, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.16);
    o.connect(f); f.connect(g); g.connect(dst); o.start(0); o.stop(0.18);
  });

  await renderOne('sfx_nitro_pad.wav', 0.36, (ctx, dst) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(180, 0); o.frequency.exponentialRampToValueAtTime(720, 0.26);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 920;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.38, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.3);
    o.connect(f); f.connect(g); g.connect(dst); o.start(0); o.stop(0.32);
  });

  await renderOne('sfx_semaforo_beep.wav', 0.3, (ctx, dst) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(440, 0);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.42, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.24);
    o.connect(g); g.connect(dst); o.start(0); o.stop(0.26);
  });

  await renderOne('sfx_semaforo_ya.wav', 0.5, (ctx, dst) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(784, 0); o.frequency.exponentialRampToValueAtTime(1046.5, 0.28);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.48, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.44);
    o.connect(g); g.connect(dst); o.start(0); o.stop(0.46);
  });

  await renderOne('sfx_emp.wav', 0.65, (ctx, dst) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(960, 0); o.frequency.exponentialRampToValueAtTime(42, 0.58);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(1600, 0); f.frequency.exponentialRampToValueAtTime(160, 0.58); f.Q.value = 3.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.6);
    o.connect(f); f.connect(g); g.connect(dst); o.start(0); o.stop(0.62);
  });

  await renderOne('sfx_escudo.wav', 0.45, (ctx, dst) => {
    [330, 495, 660].forEach((hz, i) => {
      const t = i * 0.04;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 1.15, t + 0.25);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      o.connect(g); g.connect(dst); o.start(t); o.stop(t + 0.36);
    });
  });

  await renderOne('sfx_motor_loop.wav', 2.0, (ctx, dst) => {
    const real = new Float32Array([0, 0.72, 0.54, 0.38, 0.26, 0.16, 0.1, 0.05]);
    const imag = new Float32Array(real.length);
    const wave = ctx.createPeriodicWave(real, imag);
    const o1 = ctx.createOscillator(); o1.setPeriodicWave(wave); o1.frequency.value = 64;
    const o2 = ctx.createOscillator(); o2.setPeriodicWave(wave); o2.frequency.value = 128;
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 32;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 18;
    const lg = ctx.createGain(); lg.gain.value = 0.18;
    const chug = ctx.createGain(); chug.gain.value = 0.55;
    lfo.connect(lg); lg.connect(chug.gain);
    const sh = ctx.createWaveShaper(); sh.curve = makeWarmCurve(2.4);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360;
    o1.connect(chug); o2.connect(chug); chug.connect(sh); sub.connect(sh); sh.connect(lp); lp.connect(dst);
    o1.start(0); o2.start(0); sub.start(0); lfo.start(0);
    o1.stop(2.0); o2.stop(2.0); sub.stop(2.0); lfo.stop(2.0);
  });

  // 7. 3 Rock Radio Loops (8 bars each)
  const radioTracks = [
    {
      file: 'radio_01_asfalto_brutal.wav',
      label: 'Asfalto Brutal',
      stepSec: 0.11,
      barRoots: [82.41, 82.41, 98.0, 110.0, 82.41, 82.41, 116.54, 110.0],
      riff: [1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1, 2, 1, 0],
      solo: [329.63, 0, 392.0, 440.0, 493.88, 0, 392.0, 329.63],
      kicks: [0, 6, 8, 14],
    },
    {
      file: 'radio_02_turbo_nocturno.wav',
      label: 'Turbo Nocturno',
      stepSec: 0.101,
      barRoots: [110.0, 110.0, 130.81, 146.83, 110.0, 98.0, 87.31, 98.0],
      riff: [1, 2, 2, 1, 2, 2, 1, 2, 1, 2, 2, 1, 1, 2, 1, 2],
      solo: [440.0, 523.25, 0, 587.33, 659.25, 587.33, 523.25, 440.0],
      kicks: [0, 2, 6, 8, 10, 14],
    },
    {
      file: 'radio_03_canon_de_fuego.wav',
      label: 'Cañón de Fuego',
      stepSec: 0.123,
      barRoots: [73.42, 73.42, 73.42, 87.31, 98.0, 87.31, 65.41, 73.42],
      riff: [1, 0, 1, 2, 0, 1, 0, 2, 1, 0, 2, 1, 0, 1, 2, 0],
      solo: [293.66, 0, 349.23, 392.0, 440.0, 0, 349.23, 293.66],
      kicks: [0, 3, 8, 11],
    },
  ];

  for (const rt of radioTracks) {
    onStep(`Grabando pista rock: ${rt.label}...`);
    const totalSteps = rt.barRoots.length * 16;
    const totalSec = totalSteps * rt.stepSec + 0.3;
    await renderOne(rt.file, totalSec, (ctx, dst) => {
      const noiseBuf = makeOfflineNoise(ctx, 0.55, 'white');
      const gtrCurve = makeWarmCurve(4.2);

      for (let sIdx = 0; sIdx < totalSteps; sIdx++) {
        const now = sIdx * rt.stepSec;
        const step = sIdx % 16;
        const bar = Math.floor(sIdx / 16) % rt.barRoots.length;
        const root = rt.barRoots[bar];

        if (rt.kicks.includes(step)) {
          const k = ctx.createOscillator();
          const kg = ctx.createGain();
          k.type = 'sine'; k.frequency.setValueAtTime(145, now); k.frequency.exponentialRampToValueAtTime(42, now + 0.095);
          kg.gain.setValueAtTime(0.45, now); kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          k.connect(kg); kg.connect(dst); k.start(now); k.stop(now + 0.13);
        }

        if (step === 4 || step === 12) {
          const sn = ctx.createBufferSource(); sn.buffer = noiseBuf;
          const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1850; sf.Q.value = 0.9;
          const sg = ctx.createGain(); sg.gain.setValueAtTime(0.28, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          sn.connect(sf); sf.connect(sg); sg.connect(dst); sn.start(now); sn.stop(now + 0.15);
        }

        if (step % 2 === 0) {
          const hh = ctx.createBufferSource(); hh.buffer = noiseBuf;
          const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = step === 0 && (bar === 0 || bar === 4) ? 4200 : 6400;
          const hg = ctx.createGain(); hg.gain.setValueAtTime(0.09, now); hg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
          hh.connect(hf); hf.connect(hg); hg.connect(dst); hh.start(now); hh.stop(now + 0.07);
        }

        const hit = rt.riff[step];
        if (hit > 0) {
          const dur = hit === 1 ? 0.2 : 0.09;
          const o1 = ctx.createOscillator(); const o2 = ctx.createOscillator();
          o1.type = 'sawtooth'; o2.type = 'sawtooth';
          o1.frequency.setValueAtTime(root, now); o2.frequency.setValueAtTime(root * 1.498, now);
          const sh = ctx.createWaveShaper(); sh.curve = gtrCurve;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = hit === 2 ? 1250 : 2100;
          const gg = ctx.createGain(); gg.gain.setValueAtTime(0.18, now); gg.gain.exponentialRampToValueAtTime(0.001, now + dur);
          o1.connect(sh); o2.connect(sh); sh.connect(lp); lp.connect(gg); gg.connect(dst);
          o1.start(now); o2.start(now); o1.stop(now + dur + 0.01); o2.stop(now + dur + 0.01);
        }

        if (step % 2 === 0) {
          const b = ctx.createOscillator(); b.type = 'sawtooth'; b.frequency.setValueAtTime(root * 0.5, now);
          const bf = ctx.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 380;
          const bg = ctx.createGain(); bg.gain.setValueAtTime(0.22, now); bg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          b.connect(bf); bf.connect(bg); bg.connect(dst); b.start(now); b.stop(now + 0.15);
        }

        if (step % 2 === 0 && bar % 2 === 1) {
          const ln = rt.solo[(step / 2) % rt.solo.length];
          if (ln > 0) {
            const lo = ctx.createOscillator(); lo.type = 'sawtooth'; lo.frequency.setValueAtTime(ln, now);
            const lsh = ctx.createWaveShaper(); lsh.curve = gtrCurve;
            const llp = ctx.createBiquadFilter(); llp.type = 'lowpass'; llp.frequency.value = 2400;
            const lg = ctx.createGain(); lg.gain.setValueAtTime(0.09, now); lg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            lo.connect(lsh); lsh.connect(llp); llp.connect(lg); lg.connect(dst);
            lo.start(now); lo.stop(now + 0.16);
          }
        }
      }
    });
  }

  return out;
}

// ===== GLTF / GLB Helper: Expand InstancedMesh & Strip Additive Billboards for Roblox =====
function expandGroupForRoblox(sourceGroup: THREE.Group): THREE.Group {
  const exportRoot = new THREE.Group();
  exportRoot.name = sourceGroup.name || 'Mapa_AsfaltoRojo';

  const colorMatCache = new Map<string, THREE.Material>();
  const dummyMat4 = new THREE.Matrix4();
  const tmpColor = new THREE.Color();

  const walk = (obj: THREE.Object3D, parentOut: THREE.Group) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const inst = obj as THREE.InstancedMesh;
      const baseMat = Array.isArray(inst.material) ? inst.material[0] : inst.material;
      if (!baseMat || (baseMat as THREE.ShaderMaterial).isShaderMaterial) return;
      if (baseMat.blending === THREE.AdditiveBlending) return;

      const instGroup = new THREE.Group();
      instGroup.name = inst.name || 'Instancias';
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, dummyMat4);
        let matToUse = baseMat;
        if (inst.instanceColor) {
          inst.getColorAt(i, tmpColor);
          const hex = tmpColor.getHexString();
          const key = `${baseMat.uuid}_${hex}`;
          let cached = colorMatCache.get(key);
          if (!cached) {
            cached = baseMat.clone();
            if ('color' in cached && (cached as THREE.MeshStandardMaterial).color) {
              (cached as THREE.MeshStandardMaterial).color.copy(tmpColor);
            }
            colorMatCache.set(key, cached);
          }
          matToUse = cached;
        }
        const m = new THREE.Mesh(inst.geometry, matToUse);
        m.name = `${instGroup.name}_${i}`;
        m.applyMatrix4(dummyMat4);
        instGroup.add(m);
      }
      parentOut.add(instGroup);
      return;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat || (mat as THREE.ShaderMaterial).isShaderMaterial) return;
      if (mat.blending === THREE.AdditiveBlending) return;
      const clone = new THREE.Mesh(mesh.geometry, mesh.material);
      clone.name = mesh.name || 'Parte';
      clone.position.copy(mesh.position);
      clone.rotation.copy(mesh.rotation);
      clone.scale.copy(mesh.scale);
      parentOut.add(clone);
      return;
    }

    const nextGroup = obj === sourceGroup ? parentOut : new THREE.Group();
    if (obj !== sourceGroup) {
      nextGroup.name = obj.name || 'Grupo';
      nextGroup.position.copy(obj.position);
      nextGroup.rotation.copy(obj.rotation);
      nextGroup.scale.copy(obj.scale);
      parentOut.add(nextGroup);
    }
    for (const child of obj.children) {
      walk(child, nextGroup);
    }
  };

  walk(sourceGroup, exportRoot);
  return exportRoot;
}

// ===== Luau Scripts & Guide Generators =====
function buildLuauScripts(waypointsByTrack: Record<string, Array<{ x: number; z: number }>>): ZipEntry[] {
  const enc = new TextEncoder();
  const str = (name: string, content: string): ZipEntry => ({ name, data: enc.encode(content) });

  const cfgLines = Object.values(VEHICLE_SPECS)
    .map(
      (v) => `\t${v.id} = {
\t\tNombre = "${v.name}",
\t\tRol = "${v.role}",
\t\tMaxHP = ${v.maxHp},
\t\tVelMult = ${v.speedMult},
\t\tAcelMult = ${v.accelMult},
\t\tManejoMult = ${v.handlingMult},
\t\tDanoMult = ${v.damageMult},
\t\tCosto = ${v.cost},
\t},`,
    )
    .join('\n');

  const configLuau = `-- Colocar en ReplicatedStorage como ModuleScript llamado "AsfaltoConfig"
local AsfaltoConfig = {}

AsfaltoConfig.Vehiculos = {
${cfgLines}
}

AsfaltoConfig.Armas = {
${WEAPON_OPTIONS.map((w) => `\t${w.id} = { Nombre = "${w.label}", Descripcion = "${w.desc}" },`).join('\n')}
}

AsfaltoConfig.Alerones = {
${SPOILER_OPTIONS.map((s) => `\t${s.id} = "${s.label}",`).join('\n')}
}

AsfaltoConfig.Neones = {
${NEON_OPTIONS.map((n) => `\t${n.id} = Color3.fromHex("${n.hex}"),`).join('\n')}
}

AsfaltoConfig.Radio = {
${RADIO_TRACKS.map((r) => `\t"${r}",`).join('\n')}
}

AsfaltoConfig.Carrera = {
\tVueltasTotales = 4,
\tIntervaloEliminacion = 26,
\tSegundosSemaforo = 3,
}

return AsfaltoConfig
`;

  const lightingLuau = `-- Colocar en ServerScriptService como Script llamado "SetupIluminacion"
local Lighting = game:GetService("Lighting")
local TweenService = game:GetService("TweenService")

-- Activar iluminación PBR realista estilo Asfalto Rojo con transiciones suaves vía TweenService
Lighting.Technology = Enum.Technology.Future
Lighting.GlobalShadows = true
Lighting.EnvironmentDiffuseScale = 0.85
Lighting.EnvironmentSpecularScale = 1.0
Lighting.ExposureCompensation = 0.15

local function obtenerOcrear(clase: string, nombre: string): Instance
	local existente = Lighting:FindFirstChild(nombre)
	if existente and existente:IsA(clase) then return existente end
	local nuevo = Instance.new(clase)
	nuevo.Name = nombre
	nuevo.Parent = Lighting
	return nuevo
end

local function aplicarBioma(bioma: string)
	local atmo = obtenerOcrear("Atmosphere", "AsfaltoAtmo") :: Atmosphere
	local bloom = obtenerOcrear("BloomEffect", "AsfaltoBloom") :: BloomEffect
	local sunRays = obtenerOcrear("SunRaysEffect", "AsfaltoSunRays") :: SunRaysEffect
	local cc = obtenerOcrear("ColorCorrectionEffect", "AsfaltoCC") :: ColorCorrectionEffect

	bloom.Intensity = 0.55
	bloom.Size = 24
	bloom.Threshold = 1.05

	local ti = TweenInfo.new(1.6, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut)
	if bioma == "Nocturno" then
		TweenService:Create(Lighting, ti, { ClockTime = 22.5, Ambient = Color3.fromRGB(22, 30, 52), OutdoorAmbient = Color3.fromRGB(36, 48, 82) }):Play()
		TweenService:Create(atmo, ti, { Density = 0.28, Color = Color3.fromRGB(26, 38, 72), Decay = Color3.fromRGB(16, 20, 42) }):Play()
		TweenService:Create(sunRays, ti, { Intensity = 0.05 }):Play()
		TweenService:Create(cc, ti, { Contrast = 0.14, Saturation = 0.18 }):Play()
	elseif bioma == "Costa" then
		TweenService:Create(Lighting, ti, { ClockTime = 16.2, Ambient = Color3.fromRGB(70, 96, 120), OutdoorAmbient = Color3.fromRGB(128, 165, 192) }):Play()
		TweenService:Create(atmo, ti, { Density = 0.22, Color = Color3.fromRGB(152, 205, 232), Decay = Color3.fromRGB(220, 238, 245) }):Play()
		TweenService:Create(sunRays, ti, { Intensity = 0.14 }):Play()
		TweenService:Create(cc, ti, { Contrast = 0.1, Saturation = 0.15 }):Play()
	else -- Cañón / Mundo Abierto
		TweenService:Create(Lighting, ti, { ClockTime = 17.6, Ambient = Color3.fromRGB(85, 48, 35), OutdoorAmbient = Color3.fromRGB(132, 82, 58) }):Play()
		TweenService:Create(atmo, ti, { Density = 0.26, Color = Color3.fromRGB(224, 132, 74), Decay = Color3.fromRGB(164, 88, 52) }):Play()
		TweenService:Create(sunRays, ti, { Intensity = 0.18 }):Play()
		TweenService:Create(cc, ti, { Contrast = 0.14, Saturation = 0.14 }):Play()
	end
end

_G.AsfaltoBioma = aplicarBioma
aplicarBioma("Canon")
`;

  const chassisLuau = `-- Colocar en StarterPlayerScripts como LocalScript llamado "ControlAutoRaycast"
-- Suspensión arcade por Raycast + Dirección suave + Teclas configurables PC + Derrape + Nitro + Disparo (PC y Móvil)
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera
local RAY_DIST = 3.2
local SUSPENSION_STIFFNESS = 180
local DAMPING = 24

local DEFAULTS_KEY: { [string]: string } = {
\tAcelerar = "W",
\tFrenar = "S",
\tIzquierda = "A",
\tDerecha = "D",
\tDerrape = "Space",
\tNitro = "LeftShift",
\tDisparar = "F",
\tCamara = "C",
}

local function obtenerKeyCode(accion: string): Enum.KeyCode?
\tlocal raw = (player:GetAttribute("Key_" .. accion) :: string?) or DEFAULTS_KEY[accion]
\tif not raw or raw == "" then return nil end
\tlocal ok, kc = pcall(function() return (Enum.KeyCode :: any)[raw] end)
\tif ok and typeof(kc) == "EnumItem" then
\t\treturn kc :: Enum.KeyCode
\tend
\treturn nil
end

local function teclaEstaAsignada(kc: Enum.KeyCode): boolean
\tfor accion, _ in pairs(DEFAULTS_KEY) do
\t\tif obtenerKeyCode(accion) == kc then
\t\t\treturn true
\t\tend
\tend
\treturn false
end

local function accionActiva(accion: string, flechaAlt: Enum.KeyCode?): boolean
\tlocal kc = obtenerKeyCode(accion)
\tif kc and UserInputService:IsKeyDown(kc) then return true end
\tif flechaAlt and not teclaEstaAsignada(flechaAlt) and UserInputService:IsKeyDown(flechaAlt) then
\t\treturn true
\tend
\treturn false
end

local nitro = 100
local boostActivo = false
local prevBoostFov = false
local fireTimer = 0
local steerSuave = 0
local throttleSuave = 0
local angVelSuave = 0
local ultimoAereoStamp = 0
local camMode = 1
local camOffsets = {
\tCFrame.new(0, 6.2, 16.5), -- Persecución
\tCFrame.new(0, 3.6, 2.2),  -- Capó
\tCFrame.new(0, 9.4, 24.0), -- Lejana
}

UserInputService.InputBegan:Connect(function(input, gp)
\tif gp or player:GetAttribute("ReasignandoTecla") == true then return end
\tlocal camKey = obtenerKeyCode("Camara")
\tif camKey and input.KeyCode == camKey then
\t\tcamMode = (camMode % #camOffsets) + 1
\t\tplayer:SetAttribute("CamaraModo", camMode)
\tend
end)

local function actualizarChasis(carModel: Model, dt: number)
\tlocal chasis = carModel.PrimaryPart
\tif not chasis then return end

\tplayer:SetAttribute("NitroActual", math.floor(nitro))
\tlocal carreraActiva = workspace:GetAttribute("CarreraActiva")
\tif not carreraActiva then return end -- Bloqueado durante el semáforo 3..2..1

\t-- Entrada híbrida: Teclas PC configurables + Botones táctiles móviles
\tlocal throttleTarget = (player:GetAttribute("TouchThrottle") :: number?) or 0
\tif accionActiva("Acelerar", Enum.KeyCode.Up) then throttleTarget += 1 end
\tif accionActiva("Frenar", Enum.KeyCode.Down) then throttleTarget -= 1 end
\tthrottleTarget = math.clamp(throttleTarget, -1, 1)

\tlocal steerTarget = (player:GetAttribute("TouchSteer") :: number?) or 0
\tif accionActiva("Izquierda", Enum.KeyCode.Left) then steerTarget += 1 end
\tif accionActiva("Derecha", Enum.KeyCode.Right) then steerTarget -= 1 end
\tsteerTarget = math.clamp(steerTarget, -1, 1)

\t-- Suavizado progresivo para evitar giros bruscos o toscos
\tlocal steerRate = math.abs(steerTarget) > 0.05 and 8.2 or 11.5
\tsteerSuave += (steerTarget - steerSuave) * (1 - math.exp(-steerRate * dt))
\tthrottleSuave += (throttleTarget - throttleSuave) * (1 - math.exp(-10.5 * dt))

\tlocal derrapando = accionActiva("Derrape", nil) or (player:GetAttribute("TouchDrift") == true)
\tlocal quiereNitro = accionActiva("Nitro", nil) or (player:GetAttribute("TouchBoost") == true)
\tboostActivo = quiereNitro and nitro > 1 and throttleTarget >= 0

\tif boostActivo then
\t\tnitro = math.max(0, nitro - 26 * dt)
\telse
\t\tnitro = math.min(100, nitro + (derrapando and 22 or 6) * dt)
\tend

\t-- Únicas alteraciones externas de movimiento: Aceite y Ataque Aéreo (NUNCA por impactos de misil)
\tlocal ahora = os.clock()
\tlocal enAceite = ((carModel:GetAttribute("AceiteFin") :: number?) or 0) > ahora
\tlocal aereoStamp = (carModel:GetAttribute("AereoGolpe") :: number?) or 0
\tlocal saltoAereo = 0
\tif aereoStamp > ultimoAereoStamp and (ahora - aereoStamp) < 1.2 then
\t\tultimoAereoStamp = aereoStamp
\t\tsaltoAereo = 34
\tend

\t-- Raycast hacia el suelo para mantener el auto pegado sin rebotes
\tlocal params = RaycastParams.new()
\tparams.FilterDescendantsInstances = { carModel }
\tparams.FilterType = Enum.RaycastFilterType.Exclude
\tlocal hit = workspace:Raycast(chasis.Position, Vector3.new(0, -RAY_DIST, 0), params)

\tif hit then
\t\tlocal vel = chasis.AssemblyLinearVelocity
\t\tlocal fwd = chasis.CFrame.LookVector
\t\tlocal right = chasis.CFrame.RightVector
\t\tlocal speedFwd = vel:Dot(fwd)
\t\tlocal speedLat = vel:Dot(right)

\t\tlocal maxVel = boostActivo and 195 or 140
\t\tlocal targetAccel = boostActivo and 145 or 85
\t\tlocal newFwd = math.clamp(speedFwd + throttleSuave * targetAccel * dt, -45, maxVel)
\t\tlocal grip = enAceite and 0.985 or (derrapando and 0.93 or 0.78)
\t\tlocal newLat = speedLat * grip

\t\tlocal compresion = math.clamp(RAY_DIST - hit.Distance, 0, RAY_DIST)
\t\tlocal liftY = (compresion * SUSPENSION_STIFFNESS - vel.Y * DAMPING) * dt + saltoAereo
\t\tchasis.AssemblyLinearVelocity = fwd * newFwd + right * newLat + Vector3.new(0, vel.Y + liftY, 0)

\t\t-- Giro calibrado por velocidad: suave a baja velocidad y estable a alta velocidad
\t\tlocal absFwd = math.abs(newFwd)
\t\tlocal speedResponse = math.clamp((absFwd - 2) / 34, 0.14, 1) * (newFwd >= 0 and 1 or -1)
\t\tlocal highSpeedTaper = 1 / (1 + ((absFwd / 145) ^ 2) * 0.45)
\t\tlocal targetYaw = steerSuave * 1.72 * speedResponse * highSpeedTaper * (derrapando and 1.24 or 1)
\t\tif enAceite then
\t\t\ttargetYaw += math.sin(ahora * 14) * 2.35
\t\tend
\t\tangVelSuave += (targetYaw - angVelSuave) * (1 - math.exp(-8.8 * dt))
\t\tchasis.AssemblyAngularVelocity = Vector3.new(0, angVelSuave, 0)
\tend

\t-- Disparo continuo (Clic izquierdo / tecla configurable en PC o botón FUEGO en móvil)
\tfireTimer = math.max(0, fireTimer - dt)
\tlocal quiereDisparar = accionActiva("Disparar", nil)
\t\tor UserInputService:IsMouseButtonPressed(Enum.UserInputType.MouseButton1)
\t\tor (player:GetAttribute("TouchFire") == true)
\tif quiereDisparar and fireTimer <= 0 then
\t\tlocal arma = (carModel:GetAttribute("Arma") :: string?) or "minigun"
\t\tfireTimer = arma == "shotgun" and 0.42 or (arma == "laser" and 0.36 or 0.11)
\t\tlocal remDisparo = ReplicatedStorage:FindFirstChild("AsfaltoDisparo") :: RemoteEvent?
\t\tif remDisparo then
\t\t\tremDisparo:FireServer(carModel, arma, chasis.CFrame.LookVector)
\t\tend
\tend
end

RunService.RenderStepped:Connect(function(dt)
\tlocal char = player.Character
\tif not char then return end
\tlocal seat = char:FindFirstChildOfClass("Humanoid") and char.Humanoid.SeatPart
\tif seat and seat.Parent and seat.Parent:IsA("Model") then
\t\tactualizarChasis(seat.Parent, math.min(dt, 0.05))
\t\tlocal chasis = seat.Parent.PrimaryPart
\t\tif chasis then
\t\t\tlocal idx = (player:GetAttribute("CamaraModo") :: number?) or camMode
\t\t\tcamMode = ((idx - 1) % #camOffsets) + 1
\t\t\tlocal targetCF = chasis.CFrame * camOffsets[camMode]
\t\t\tcamera.CFrame = camera.CFrame:Lerp(CFrame.lookAt(targetCF.Position, chasis.Position + chasis.CFrame.LookVector * 14), math.clamp(dt * 8.5, 0, 1))
\t\t\tif boostActivo ~= prevBoostFov then
\t\t\t\tprevBoostFov = boostActivo
\t\t\t\tTweenService:Create(camera, TweenInfo.new(0.28, Enum.EasingStyle.Cubic, Enum.EasingDirection.Out), {
\t\t\t\t\tFieldOfView = boostActivo and 76 or 64,
\t\t\t\t}):Play()
\t\t\tend
\t\tend
\tend
end)
`;

  const combatLuau = `-- Colocar en ServerScriptService como Script llamado "CombateYArmas"
-- Maneja disparo autorizado por servidor, hollín por daño y desprendimiento de alerón (< 35% HP)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Debris = game:GetService("Debris")

local remotoDisparo = Instance.new("RemoteEvent")
remotoDisparo.Name = "AsfaltoDisparo"
remotoDisparo.Parent = ReplicatedStorage

local function aplicarDanioVisual(auto: Model, hp: number, maxHp: number)
\tlocal ratio = math.clamp(hp / math.max(1, maxHp), 0, 1)
\tlocal hollín = ratio < 0.6 and math.clamp((0.6 - ratio) * 1.4, 0, 0.65) or 0

\tfor _, part in ipairs(auto:GetDescendants()) do
\t\tif part:IsA("BasePart") and part.Name == "Chasis" then
\t\t\tlocal baseColor = part:GetAttribute("ColorBase")
\t\t\tif not baseColor then
\t\t\t\tpart:SetAttribute("ColorBase", part.Color)
\t\t\t\tbaseColor = part.Color
\t\t\tend
\t\t\tpart.Color = (baseColor :: Color3):Lerp(Color3.fromRGB(27, 25, 24), hollín)
\t\tend
\tend

\tif ratio < 0.35 then
\t\tlocal aleron = auto:FindFirstChild("Aleron", true)
\t\tif aleron and aleron:IsA("BasePart") and not aleron:GetAttribute("Desprendido") then
\t\t\taleron:SetAttribute("Desprendido", true)
\t\t\taleron:BreakJoints()
\t\t\taleron.CanCollide = true
\t\t\taleron.AssemblyLinearVelocity = Vector3.new(math.random(-15, 15), 28, math.random(-15, 15))
\t\t\tDebris:AddItem(aleron, 5)
\t\tend
\tend
end

remotoDisparo.OnServerEvent:Connect(function(player, auto: Model, arma: string, dir: Vector3)
\tif not auto or not auto.PrimaryPart then return end
\tlocal origen = auto.PrimaryPart.Position + Vector3.new(0, 2.2, 0) + dir.Unit * 6
\tlocal rayos = arma == "shotgun" and 5 or 1
\tlocal danioBase = arma == "shotgun" and 6.2 or (arma == "laser" and 17.5 or 9.5)

\tlocal params = RaycastParams.new()
\tparams.FilterDescendantsInstances = { auto }
\tparams.FilterType = Enum.RaycastFilterType.Exclude

\tfor i = 1, rayos do
\t\tlocal spread = arma == "shotgun" and ((i - 3) * 0.07) or (arma == "minigun" and (math.random() - 0.5) * 0.04 or 0)
\t\tlocal rayDir = (CFrame.Angles(0, spread, 0) * dir.Unit) * (arma == "laser" and 260 or 180)
\t\tlocal hit = workspace:Raycast(origen, rayDir, params)
\t\tif hit and hit.Instance then
\t\t\tlocal targetModel = hit.Instance:FindFirstAncestorOfClass("Model")
\t\t\tif targetModel and targetModel:GetAttribute("MaxHP") then
\t\t\t\tlocal hp = (targetModel:GetAttribute("HP") or 240) - danioBase
\t\t\t\ttargetModel:SetAttribute("HP", math.max(0, hp))
\t\t\t\taplicarDanioVisual(targetModel, hp, targetModel:GetAttribute("MaxHP"))
				if hp <= 0 and not targetModel:GetAttribute("Destruido") then
					targetModel:SetAttribute("Destruido", true)
					if _G.AsfaltoRegistrarBaja then
						_G.AsfaltoRegistrarBaja(player, targetModel)
					end
				end
\t\t\tend
\t\tend
\tend
end)
`;

  const semaforoLuau = `-- Colocar en ServerScriptService como Script llamado "SemaforoYCarrera"
-- Contador tipo semáforo 3 -> 2 -> 1 -> ¡YA! para TODOS los modos (Circuito y Mundo Abierto)
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remotoSemaforo = Instance.new("RemoteEvent")
remotoSemaforo.Name = "AsfaltoSemaforo"
remotoSemaforo.Parent = ReplicatedStorage

local remotoIniciar = Instance.new("RemoteEvent")
remotoIniciar.Name = "AsfaltoIniciar"
remotoIniciar.Parent = ReplicatedStorage

local enCuenta = false

local function iniciarConSemaforo(modo: string, bioma: string?, clima: string?)
\tif enCuenta then return end
\tenCuenta = true
\tworkspace:SetAttribute("CarreraActiva", false)
\tworkspace:SetAttribute("ModoActual", modo)
	workspace:SetAttribute("BiomaActual", bioma or "Canon")
\tif bioma and _G.AsfaltoBioma then _G.AsfaltoBioma(bioma) end
\tif clima and _G.AsfaltoClima then _G.AsfaltoClima(clima) end

\tfor paso = 3, 1, -1 do
\t\tremotoSemaforo:FireAllClients("CUENTA", paso, modo)
\t\ttask.wait(1)
\tend

\tworkspace:SetAttribute("CarreraActiva", true)
\tremotoSemaforo:FireAllClients("YA", 0, modo)
\tenCuenta = false
end

remotoIniciar.OnServerEvent:Connect(function(_, modo: string, bioma: string?, clima: string?)
	iniciarConSemaforo(modo or "race", bioma or "Canon", clima or "Despejado")
end)

-- Meta opcional de carrera: si existe una Part llamada "MetaCarrera" en Workspace, registra vueltas y victoria
local Players = game:GetService("Players")
local metaPart = workspace:FindFirstChild("MetaCarrera", true)
if metaPart and metaPart:IsA("BasePart") then
	local ultimoCruce: { [number]: number } = {}
	local vueltas: { [number]: number } = {}
	metaPart.Touched:Connect(function(hit)
		if workspace:GetAttribute("CarreraActiva") ~= true then return end
		local model = hit:FindFirstAncestorOfClass("Model")
		local hum = model and model:FindFirstChildOfClass("Humanoid")
		local player = hum and Players:GetPlayerFromCharacter(model)
		if not player then return end
		local ahora = os.clock()
		if (ultimoCruce[player.UserId] or 0) + 12 > ahora then return end
		ultimoCruce[player.UserId] = ahora
		vueltas[player.UserId] = (vueltas[player.UserId] or 0) + 1
		if vueltas[player.UserId] >= 3 then
			vueltas[player.UserId] = 0
			if _G.AsfaltoRegistrarVictoria then
				_G.AsfaltoRegistrarVictoria(player)
			end
		end
	end)
end
`;

  const wpEntries = Object.entries(waypointsByTrack)
    .map(([tid, pts]) => {
      const list = pts.map((p) => `\t\tVector3.new(${p.x.toFixed(1)}, 0, ${p.z.toFixed(1)})`).join(',\n');
      return `\t${tid} = {\n${list}\n\t},`;
    })
    .join('\n');

  const waypointsLuau = `-- Colocar en ReplicatedStorage como ModuleScript llamado "PuntosDePista"
-- Coordenadas reales (en unidades de escena, escala sugerida 3x en Roblox Studs) para checkpoints e IA
local PuntosDePista = {
${wpEntries}
}

return PuntosDePista
`;

  const hudLuau = `-- Colocar en StarterPlayerScripts como LocalScript llamado "HudYSemaforo"
-- HUD Completo Multiplataforma (PC y Móvil): Menú Principal, Garaje, Pausa, Semáforo, Arsenal y Botones Táctiles
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local SoundService = game:GetService("SoundService")
local StarterGui = game:GetService("StarterGui")
local TweenService = game:GetService("TweenService")

local AsfaltoConfig = require(ReplicatedStorage:WaitForChild("AsfaltoConfig"))
local player = Players.LocalPlayer
local gui = Instance.new("ScreenGui")
gui.Name = "AsfaltoRojoHUD"
gui.ResetOnSpawn = false
gui.IgnoreGuiInset = true
gui.Parent = player:WaitForChild("PlayerGui")

-- Detectar dispositivo táctil (móvil/tablet) y permitir cambiarlo con un botón
local esMovil = UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled
local modoTactil = UserInputService.TouchEnabled or esMovil

local function tweenUI(inst: Instance, dur: number, props: { [string]: any }, style: Enum.EasingStyle?, dir: Enum.EasingDirection?)
	local t = TweenService:Create(inst, TweenInfo.new(dur, style or Enum.EasingStyle.Quad, dir or Enum.EasingDirection.Out), props)
	t:Play()
	return t
end

local function asegurarEscala(frame: GuiObject): UIScale
	local s = frame:FindFirstChild("AnimScale") :: UIScale? or Instance.new("UIScale")
	s.Name = "AnimScale"
	s.Parent = frame
	return s
end

local function abrirPanel(panel: Frame)
	local s = asegurarEscala(panel)
	s.Scale = 0.92
	panel.Visible = true
	tweenUI(s, 0.22, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
end

local function cerrarPanel(panel: Frame)
	local s = asegurarEscala(panel)
	local tw = tweenUI(s, 0.14, { Scale = 0.92 }, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
	tw.Completed:Once(function(state)
		if state == Enum.PlaybackState.Completed then
			panel.Visible = false
			s.Scale = 1
		end
	end)
end

local function alternarPanel(panel: Frame)
	if panel.Visible then
		cerrarPanel(panel)
	else
		abrirPanel(panel)
	end
end

local function crearBoton(parent: Instance, texto: string, size: UDim2, pos: UDim2, bg: Color3, fg: Color3, borde: Color3?): TextButton
	local b = Instance.new("TextButton")
	b.Size = size
	b.Position = pos
	b.BackgroundColor3 = bg
	b.BorderColor3 = borde or Color3.fromRGB(72, 76, 86)
	b.BorderSizePixel = 1
	b.Font = Enum.Font.GothamBold
	b.Text = texto
	b.TextColor3 = fg
	b.TextScaled = true
	b.AutoButtonColor = false
	local scale = Instance.new("UIScale")
	scale.Scale = 1
	scale.Parent = b
	b.MouseEnter:Connect(function()
		tweenUI(scale, 0.1, { Scale = 1.04 })
	end)
	b.MouseLeave:Connect(function()
		tweenUI(scale, 0.1, { Scale = 1 })
	end)
	b.MouseButton1Down:Connect(function()
		tweenUI(scale, 0.08, { Scale = 0.93 })
	end)
	b.MouseButton1Up:Connect(function()
		tweenUI(scale, 0.12, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
	end)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 6)
	pad.PaddingRight = UDim.new(0, 6)
	pad.PaddingTop = UDim.new(0, 4)
	pad.PaddingBottom = UDim.new(0, 4)
	pad.Parent = b
	b.Parent = parent
	return b
end

-- ==================== 1. MENÚ PRINCIPAL ====================
local menuFrame = Instance.new("Frame")
menuFrame.Size = UDim2.fromScale(1, 1)
menuFrame.BackgroundColor3 = Color3.fromRGB(10, 12, 16)
menuFrame.BackgroundTransparency = 0.25
menuFrame.Parent = gui

local menuPanel = Instance.new("Frame")
menuPanel.Size = UDim2.new(0.88, 0, 0.84, 0)
menuPanel.Position = UDim2.fromScale(0.06, 0.08)
menuPanel.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
menuPanel.BackgroundTransparency = 0.08
menuPanel.BorderColor3 = Color3.fromRGB(245, 158, 11)
menuPanel.Parent = menuFrame

local titleLbl = Instance.new("TextLabel")
titleLbl.Size = UDim2.fromScale(0.9, 0.16)
titleLbl.Position = UDim2.fromScale(0.05, 0.04)
titleLbl.BackgroundTransparency = 1
titleLbl.Font = Enum.Font.GothamBlack
titleLbl.Text = "ASFALTO ROJO"
titleLbl.TextColor3 = Color3.fromRGB(247, 242, 232)
titleLbl.TextXAlignment = Enum.TextXAlignment.Left
titleLbl.TextScaled = true
titleLbl.Parent = menuPanel

local modoSel, biomaSel, climaSel = "race", "Canon", "Despejado"

local modos = { { "race", "CARRERA" }, { "elimination", "ELIMINACIÓN" }, { "destruction", "DESTRUCCIÓN" }, { "openworld", "MUNDO ABIERTO" } }
local modoBtns: { [string]: TextButton } = {}
for i, m in ipairs(modos) do
	local btn = crearBoton(menuPanel, m[2], UDim2.fromScale(0.21, 0.11), UDim2.fromScale(0.05 + (i - 1) * 0.225, 0.25), Color3.fromRGB(26, 29, 36), Color3.fromRGB(220, 214, 204))
	modoBtns[m[1]] = btn
	btn.Activated:Connect(function()
		modoSel = m[1]
		for k, b in pairs(modoBtns) do
			tweenUI(b, 0.16, {
				BackgroundColor3 = k == modoSel and Color3.fromRGB(245, 158, 11) or Color3.fromRGB(26, 29, 36),
				TextColor3 = k == modoSel and Color3.fromRGB(17, 19, 23) or Color3.fromRGB(220, 214, 204),
			})
		end
	end)
end
modoBtns["race"].BackgroundColor3 = Color3.fromRGB(245, 158, 11)
modoBtns["race"].TextColor3 = Color3.fromRGB(17, 19, 23)

local biomas = { "Canon", "Nocturno", "Costa" }
local biomaBtns: { [string]: TextButton } = {}
for i, bName in ipairs(biomas) do
	local btn = crearBoton(menuPanel, string.upper(bName), UDim2.fromScale(0.28, 0.1), UDim2.fromScale(0.05 + (i - 1) * 0.3, 0.41), Color3.fromRGB(26, 29, 36), Color3.fromRGB(220, 214, 204))
	biomaBtns[bName] = btn
	btn.Activated:Connect(function()
		biomaSel = bName
		for k, b in pairs(biomaBtns) do
			tweenUI(b, 0.16, {
				BackgroundColor3 = k == biomaSel and Color3.fromRGB(56, 189, 248) or Color3.fromRGB(26, 29, 36),
				TextColor3 = k == biomaSel and Color3.fromRGB(17, 19, 23) or Color3.fromRGB(220, 214, 204),
			})
		end
	end)
end
biomaBtns["Canon"].BackgroundColor3 = Color3.fromRGB(56, 189, 248)
biomaBtns["Canon"].TextColor3 = Color3.fromRGB(17, 19, 23)

local climas = { "Despejado", "Tormenta", "Lluvia" }
local climaBtns: { [string]: TextButton } = {}
for i, cName in ipairs(climas) do
	local btn = crearBoton(menuPanel, string.upper(cName), UDim2.fromScale(0.28, 0.1), UDim2.fromScale(0.05 + (i - 1) * 0.3, 0.56), Color3.fromRGB(26, 29, 36), Color3.fromRGB(220, 214, 204))
	climaBtns[cName] = btn
	btn.Activated:Connect(function()
		climaSel = cName
		for k, b in pairs(climaBtns) do
			tweenUI(b, 0.16, {
				BackgroundColor3 = k == climaSel and Color3.fromRGB(251, 191, 36) or Color3.fromRGB(26, 29, 36),
				TextColor3 = k == climaSel and Color3.fromRGB(17, 19, 23) or Color3.fromRGB(220, 214, 204),
			})
		end
	end)
end
climaBtns["Despejado"].BackgroundColor3 = Color3.fromRGB(251, 191, 36)
climaBtns["Despejado"].TextColor3 = Color3.fromRGB(17, 19, 23)

local btnArrancar = crearBoton(menuPanel, "ARRANCAR CARRERA", UDim2.fromScale(0.31, 0.14), UDim2.fromScale(0.05, 0.76), Color3.fromRGB(245, 158, 11), Color3.fromRGB(17, 19, 23), Color3.fromRGB(251, 191, 36))
local btnAbrirGaraje = crearBoton(menuPanel, "GARAJE Y ARMAS", UDim2.fromScale(0.23, 0.14), UDim2.fromScale(0.38, 0.76), Color3.fromRGB(24, 27, 34), Color3.fromRGB(244, 239, 230), Color3.fromRGB(120, 125, 138))
local btnAbrirTeclas = crearBoton(menuPanel, "TECLAS PC", UDim2.fromScale(0.18, 0.14), UDim2.fromScale(0.63, 0.76), Color3.fromRGB(24, 27, 34), Color3.fromRGB(253, 230, 138), Color3.fromRGB(245, 158, 11))
local btnAbrirTopMenu = crearBoton(menuPanel, "TOP GLOBAL", UDim2.fromScale(0.14, 0.14), UDim2.fromScale(0.83, 0.76), Color3.fromRGB(14, 52, 74), Color3.fromRGB(186, 230, 253), Color3.fromRGB(56, 189, 248))

-- ==================== 2. MENÚ GARAJE (MÓVIL + PC) ====================
local garajeFrame = Instance.new("Frame")
garajeFrame.Size = UDim2.fromScale(0.84, 0.8)
garajeFrame.Position = UDim2.fromScale(0.08, 0.1)
garajeFrame.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
garajeFrame.BorderColor3 = Color3.fromRGB(245, 158, 11)
garajeFrame.Visible = false
garajeFrame.Parent = gui

local gTitle = Instance.new("TextLabel")
gTitle.Size = UDim2.fromScale(0.6, 0.12)
gTitle.Position = UDim2.fromScale(0.05, 0.04)
gTitle.BackgroundTransparency = 1
gTitle.Font = Enum.Font.GothamBlack
gTitle.Text = "GARAJE PERSONALIZADO"
gTitle.TextColor3 = Color3.fromRGB(251, 191, 36)
gTitle.TextXAlignment = Enum.TextXAlignment.Left
gTitle.TextScaled = true
gTitle.Parent = garajeFrame

local btnCerrarGaraje = crearBoton(garajeFrame, "VOLVER", UDim2.fromScale(0.24, 0.1), UDim2.fromScale(0.71, 0.05), Color3.fromRGB(245, 158, 11), Color3.fromRGB(17, 19, 23))
btnCerrarGaraje.Activated:Connect(function()
	cerrarPanel(garajeFrame)
end)

local pinturaSel = Color3.fromRGB(220, 38, 38)
local neonSel = "cyan"
local armaSel = "minigun"
local function enviarGaraje()
	local rem = ReplicatedStorage:FindFirstChild("AsfaltoGaraje") :: RemoteEvent?
	if rem then rem:FireServer(pinturaSel, neonSel, armaSel) end
end

local pinturas = {
	{ "ROJO SOLAR", Color3.fromRGB(220, 38, 38) },
	{ "AZUL NITRO", Color3.fromRGB(37, 99, 235) },
	{ "NEGRO CARBÓN", Color3.fromRGB(32, 34, 40) },
	{ "ORO FÉNIX", Color3.fromRGB(234, 179, 8) },
}
for i, p in ipairs(pinturas) do
	local b = crearBoton(garajeFrame, p[1], UDim2.fromScale(0.21, 0.11), UDim2.fromScale(0.05 + (i - 1) * 0.225, 0.24), p[2], Color3.fromRGB(255, 255, 255))
	b.Activated:Connect(function() pinturaSel = p[2]; enviarGaraje() end)
end

local neones = { "cyan", "amber", "crimson", "lime" }
for i, nId in ipairs(neones) do
	local b = crearBoton(garajeFrame, "NEÓN " .. string.upper(nId), UDim2.fromScale(0.21, 0.1), UDim2.fromScale(0.05 + (i - 1) * 0.225, 0.42), Color3.fromRGB(26, 29, 36), AsfaltoConfig.Neones[nId] or Color3.new(1, 1, 1))
	b.Activated:Connect(function() neonSel = nId; enviarGaraje() end)
end

local armasLista = { { "minigun", "AMETRALLADORA" }, { "shotgun", "ESCOPETA" }, { "laser", "CAÑÓN LÁSER" } }
for i, a in ipairs(armasLista) do
	local b = crearBoton(garajeFrame, a[2], UDim2.fromScale(0.28, 0.12), UDim2.fromScale(0.05 + (i - 1) * 0.3, 0.62), Color3.fromRGB(30, 34, 42), Color3.fromRGB(253, 230, 138))
	b.Activated:Connect(function() armaSel = a[1]; enviarGaraje() end)
end

-- ==================== 3. HUD IN-GAME (PC + MÓVIL) ====================
local hudFrame = Instance.new("Frame")
hudFrame.Size = UDim2.fromScale(1, 1)
hudFrame.BackgroundTransparency = 1
hudFrame.Visible = false
hudFrame.Parent = gui

-- Semáforo central
local semaforoFrame = Instance.new("Frame")
semaforoFrame.Size = UDim2.fromOffset(170, 44)
semaforoFrame.Position = UDim2.new(0.5, -85, 0, 16)
semaforoFrame.BackgroundColor3 = Color3.fromRGB(11, 13, 18)
semaforoFrame.BorderColor3 = Color3.fromRGB(48, 52, 62)
semaforoFrame.Visible = false
semaforoFrame.Parent = hudFrame

local layout = Instance.new("UIListLayout")
layout.FillDirection = Enum.FillDirection.Horizontal
layout.HorizontalAlignment = Enum.HorizontalAlignment.Center
layout.VerticalAlignment = Enum.VerticalAlignment.Center
layout.Padding = UDim.new(0, 10)
layout.Parent = semaforoFrame

local luces: { Frame } = {}
for i = 1, 4 do
	local f = Instance.new("Frame")
	f.Size = UDim2.fromOffset(22, 22)
	f.BackgroundColor3 = Color3.fromRGB(30, 34, 43)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(1, 0)
	c.Parent = f
	f.Parent = semaforoFrame
	table.insert(luces, f)
end

local cuentaTxt = Instance.new("TextLabel")
cuentaTxt.Size = UDim2.fromOffset(240, 80)
cuentaTxt.Position = UDim2.new(0.5, -120, 0, 66)
cuentaTxt.BackgroundTransparency = 1
cuentaTxt.Font = Enum.Font.GothamBlack
cuentaTxt.TextSize = 54
cuentaTxt.TextColor3 = Color3.fromRGB(251, 191, 36)
cuentaTxt.Text = ""
cuentaTxt.Parent = hudFrame

-- Top-Left: Velocímetro circular de carreras con Nitro integrado + Blindaje/Radio al lado
local velCirculo = Instance.new("Frame")
velCirculo.Size = UDim2.fromOffset(144, 144)
velCirculo.Position = UDim2.fromOffset(14, 14)
velCirculo.BackgroundColor3 = Color3.fromRGB(11, 13, 18)
velCirculo.BackgroundTransparency = 0.08
velCirculo.BorderSizePixel = 0
velCirculo.Parent = hudFrame

local velCorner = Instance.new("UICorner")
velCorner.CornerRadius = UDim.new(1, 0)
velCorner.Parent = velCirculo

local velStroke = Instance.new("UIStroke")
velStroke.Thickness = 3
velStroke.Color = Color3.fromRGB(245, 158, 11)
velStroke.Parent = velCirculo

local velInner = Instance.new("Frame")
velInner.Size = UDim2.fromOffset(124, 124)
velInner.Position = UDim2.fromOffset(10, 10)
velInner.BackgroundColor3 = Color3.fromRGB(17, 20, 28)
velInner.BorderSizePixel = 0
velInner.Parent = velCirculo

local velInnerCorner = Instance.new("UICorner")
velInnerCorner.CornerRadius = UDim.new(1, 0)
velInnerCorner.Parent = velInner

-- Marcas radiales de tacómetro (-125° a +125°)
for i = 0, 12 do
	local ratio = i / 12
	local angDeg = -125 + ratio * 250
	local rad = math.rad(angDeg - 90)
	local tick = Instance.new("Frame")
	tick.Size = UDim2.fromOffset(3, i % 3 == 0 and 9 or 5)
	tick.AnchorPoint = Vector2.new(0.5, 0.5)
	tick.Position = UDim2.new(0.5, math.cos(rad) * 53, 0.5, math.sin(rad) * 53)
	tick.Rotation = angDeg
	tick.BorderSizePixel = 0
	tick.BackgroundColor3 = ratio >= 0.78 and Color3.fromRGB(239, 68, 68) or (ratio >= 0.5 and Color3.fromRGB(251, 191, 36) or Color3.fromRGB(148, 163, 184))
	tick.Parent = velInner
end

local agujaPivot = Instance.new("Frame")
agujaPivot.Size = UDim2.fromOffset(10, 10)
agujaPivot.AnchorPoint = Vector2.new(0.5, 0.5)
agujaPivot.Position = UDim2.fromScale(0.5, 0.5)
agujaPivot.BackgroundColor3 = Color3.fromRGB(239, 68, 68)
agujaPivot.BorderSizePixel = 0
agujaPivot.Rotation = -125
agujaPivot.ZIndex = 4
agujaPivot.Parent = velInner

local agujaPivotCorner = Instance.new("UICorner")
agujaPivotCorner.CornerRadius = UDim.new(1, 0)
agujaPivotCorner.Parent = agujaPivot

local aguja = Instance.new("Frame")
aguja.Size = UDim2.fromOffset(3, 46)
aguja.Position = UDim2.fromOffset(3, -42)
aguja.BackgroundColor3 = Color3.fromRGB(248, 113, 113)
aguja.BorderSizePixel = 0
aguja.ZIndex = 4
aguja.Parent = agujaPivot

local gearLabel = Instance.new("TextLabel")
gearLabel.Size = UDim2.fromOffset(42, 16)
gearLabel.Position = UDim2.new(0.5, -21, 0, 18)
gearLabel.BackgroundTransparency = 1
gearLabel.Font = Enum.Font.Code
gearLabel.TextSize = 11
gearLabel.TextColor3 = Color3.fromRGB(251, 191, 36)
gearLabel.Text = "M1"
gearLabel.ZIndex = 5
gearLabel.Parent = velInner

local speedNumLabel = Instance.new("TextLabel")
speedNumLabel.Size = UDim2.fromOffset(88, 34)
speedNumLabel.Position = UDim2.new(0.5, -44, 0.5, -14)
speedNumLabel.BackgroundTransparency = 1
speedNumLabel.Font = Enum.Font.GothamBlack
speedNumLabel.TextSize = 28
speedNumLabel.TextColor3 = Color3.fromRGB(247, 242, 232)
speedNumLabel.Text = "0"
speedNumLabel.ZIndex = 5
speedNumLabel.Parent = velInner

local kmhSubLabel = Instance.new("TextLabel")
kmhSubLabel.Size = UDim2.fromOffset(60, 14)
kmhSubLabel.Position = UDim2.new(0.5, -30, 0.5, 16)
kmhSubLabel.BackgroundTransparency = 1
kmhSubLabel.Font = Enum.Font.Code
kmhSubLabel.TextSize = 10
kmhSubLabel.TextColor3 = Color3.fromRGB(160, 168, 180)
kmhSubLabel.Text = "KM/H"
kmhSubLabel.ZIndex = 5
kmhSubLabel.Parent = velInner

-- Barra de Nitro integrada dentro del dial circular
local nitroBarBg = Instance.new("Frame")
nitroBarBg.Size = UDim2.fromOffset(74, 7)
nitroBarBg.Position = UDim2.new(0.5, -37, 1, -24)
nitroBarBg.BackgroundColor3 = Color3.fromRGB(30, 34, 43)
nitroBarBg.BorderSizePixel = 0
nitroBarBg.ZIndex = 5
nitroBarBg.Parent = velInner

local nitroCorner = Instance.new("UICorner")
nitroCorner.CornerRadius = UDim.new(1, 0)
nitroCorner.Parent = nitroBarBg

local nitroBarFill = Instance.new("Frame")
nitroBarFill.Size = UDim2.fromScale(1, 1)
nitroBarFill.BackgroundColor3 = Color3.fromRGB(56, 189, 248)
nitroBarFill.BorderSizePixel = 0
nitroBarFill.ZIndex = 6
nitroBarFill.Parent = nitroBarBg

local nitroFillCorner = Instance.new("UICorner")
nitroFillCorner.CornerRadius = UDim.new(1, 0)
nitroFillCorner.Parent = nitroBarFill

local nitroLabel = Instance.new("TextLabel")
nitroLabel.Size = UDim2.fromOffset(74, 13)
nitroLabel.Position = UDim2.new(0.5, -37, 1, -16)
nitroLabel.BackgroundTransparency = 1
nitroLabel.Font = Enum.Font.Code
nitroLabel.TextSize = 10
nitroLabel.TextColor3 = Color3.fromRGB(125, 211, 252)
nitroLabel.Text = "NITRO 100%"
nitroLabel.ZIndex = 5
nitroLabel.Parent = velInner

-- Caja lateral junto al velocímetro circular: Blindaje + Radio
local infoBox = Instance.new("Frame")
infoBox.Size = UDim2.fromOffset(182, 62)
infoBox.Position = UDim2.fromOffset(168, 14)
infoBox.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
infoBox.BackgroundTransparency = 0.14
infoBox.BorderColor3 = Color3.fromRGB(55, 58, 66)
infoBox.Parent = hudFrame

local hpLabel = Instance.new("TextLabel")
hpLabel.Size = UDim2.new(1, -12, 0, 18)
hpLabel.Position = UDim2.fromOffset(6, 6)
hpLabel.BackgroundTransparency = 1
hpLabel.Font = Enum.Font.Code
hpLabel.TextXAlignment = Enum.TextXAlignment.Left
hpLabel.TextSize = 12
hpLabel.TextColor3 = Color3.fromRGB(52, 211, 153)
hpLabel.Text = "BLINDAJE: 240/240"
hpLabel.Parent = infoBox

local hpBarBg = Instance.new("Frame")
hpBarBg.Size = UDim2.new(1, -12, 0, 5)
hpBarBg.Position = UDim2.fromOffset(6, 27)
hpBarBg.BackgroundColor3 = Color3.fromRGB(30, 34, 43)
hpBarBg.BorderSizePixel = 0
hpBarBg.Parent = infoBox

local hpBarFill = Instance.new("Frame")
hpBarFill.Size = UDim2.fromScale(1, 1)
hpBarFill.BackgroundColor3 = Color3.fromRGB(52, 211, 153)
hpBarFill.BorderSizePixel = 0
hpBarFill.Parent = hpBarBg

local radioLabel = Instance.new("TextLabel")
radioLabel.Size = UDim2.new(1, -12, 0, 18)
radioLabel.Position = UDim2.fromOffset(6, 38)
radioLabel.BackgroundTransparency = 1
radioLabel.Font = Enum.Font.Code
radioLabel.TextXAlignment = Enum.TextXAlignment.Left
radioLabel.TextSize = 11
radioLabel.TextColor3 = Color3.fromRGB(253, 230, 138)
radioLabel.Text = "Radio: " .. (AsfaltoConfig.Radio[1] or "Asfalto Brutal")
radioLabel.Parent = infoBox

-- Top-Right: Botones rápidos (Táctil, Cámara, Radio, Teclas PC, Top Global, Menú)
local topRight = Instance.new("Frame")
topRight.Size = UDim2.fromOffset(378, 38)
topRight.Position = UDim2.new(1, -392, 0, 14)
topRight.BackgroundTransparency = 1
topRight.Parent = hudFrame

local trLayout = Instance.new("UIListLayout")
trLayout.FillDirection = Enum.FillDirection.Horizontal
trLayout.HorizontalAlignment = Enum.HorizontalAlignment.Right
trLayout.Padding = UDim.new(0, 6)
trLayout.Parent = topRight

local btnTactil = crearBoton(topRight, "MÓVIL", UDim2.fromOffset(56, 36), UDim2.new(), Color3.fromRGB(24, 27, 34), Color3.fromRGB(251, 191, 36))
local btnCam = crearBoton(topRight, "CAM", UDim2.fromOffset(48, 36), UDim2.new(), Color3.fromRGB(24, 27, 34), Color3.fromRGB(244, 239, 230))
local btnRadio = crearBoton(topRight, "RADIO", UDim2.fromOffset(56, 36), UDim2.new(), Color3.fromRGB(24, 27, 34), Color3.fromRGB(253, 230, 138))
local btnTeclasHud = crearBoton(topRight, "TECLAS", UDim2.fromOffset(58, 36), UDim2.new(), Color3.fromRGB(24, 27, 34), Color3.fromRGB(253, 230, 138), Color3.fromRGB(245, 158, 11))
local btnTopHud = crearBoton(topRight, "TOP", UDim2.fromOffset(48, 36), UDim2.new(), Color3.fromRGB(14, 52, 74), Color3.fromRGB(186, 230, 253), Color3.fromRGB(56, 189, 248))
local btnMenu = crearBoton(topRight, "MENÚ", UDim2.fromOffset(56, 36), UDim2.new(), Color3.fromRGB(24, 27, 34), Color3.fromRGB(244, 239, 230))

-- ==================== 3B. LEADERBOARD GLOBAL TOP 10 ====================
local topFrame = Instance.new("Frame")
topFrame.Size = UDim2.fromScale(0.74, 0.72)
topFrame.Position = UDim2.fromScale(0.13, 0.14)
topFrame.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
topFrame.BorderColor3 = Color3.fromRGB(56, 189, 248)
topFrame.Visible = false
topFrame.ZIndex = 12
topFrame.Parent = gui

local topTitle = Instance.new("TextLabel")
topTitle.Size = UDim2.fromScale(0.68, 0.12)
topTitle.Position = UDim2.fromScale(0.05, 0.04)
topTitle.BackgroundTransparency = 1
topTitle.Font = Enum.Font.GothamBlack
topTitle.Text = "TOP 10 GLOBAL · ASFALTO ROJO"
topTitle.TextColor3 = Color3.fromRGB(186, 230, 253)
topTitle.TextXAlignment = Enum.TextXAlignment.Left
topTitle.TextScaled = true
topTitle.ZIndex = 13
topTitle.Parent = topFrame

local btnCerrarTop = crearBoton(topFrame, "CERRAR", UDim2.fromScale(0.22, 0.1), UDim2.fromScale(0.74, 0.05), Color3.fromRGB(245, 158, 11), Color3.fromRGB(17, 19, 23))
btnCerrarTop.ZIndex = 13
btnCerrarTop.Activated:Connect(function() cerrarPanel(topFrame) end)

local topLista = Instance.new("ScrollingFrame")
topLista.Size = UDim2.fromScale(0.9, 0.74)
topLista.Position = UDim2.fromScale(0.05, 0.2)
topLista.BackgroundColor3 = Color3.fromRGB(19, 22, 29)
topLista.BorderColor3 = Color3.fromRGB(45, 49, 58)
topLista.CanvasSize = UDim2.fromScale(0, 1.3)
topLista.ScrollBarThickness = 5
topLista.ZIndex = 13
topLista.Parent = topFrame

local topLayout = Instance.new("UIListLayout")
topLayout.Padding = UDim.new(0, 6)
topLayout.Parent = topLista

local function renderTopGlobal(filas: { { nombre: string, puntos: number } })
	for _, ch in ipairs(topLista:GetChildren()) do
		if ch:IsA("TextLabel") then ch:Destroy() end
	end
	if #filas == 0 then
		local vacio = Instance.new("TextLabel")
		vacio.Size = UDim2.new(1, -12, 0, 36)
		vacio.BackgroundTransparency = 1
		vacio.Font = Enum.Font.Code
		vacio.TextSize = 14
		vacio.TextColor3 = Color3.fromRGB(170, 174, 184)
		vacio.Text = "Aún no hay récords en el Top Global. ¡Gana una carrera o suma bajas!"
		vacio.ZIndex = 14
		vacio.Parent = topLista
		return
	end
	for idx, entry in ipairs(filas) do
		local fila = Instance.new("TextLabel")
		fila.Size = UDim2.new(1, -12, 0, 34)
		fila.BackgroundColor3 = idx == 1 and Color3.fromRGB(46, 34, 14) or Color3.fromRGB(26, 30, 38)
		fila.BackgroundTransparency = 1
		fila.BorderSizePixel = 0
		fila.Font = Enum.Font.GothamBold
		fila.TextSize = 15
		fila.TextXAlignment = Enum.TextXAlignment.Left
		fila.TextColor3 = idx == 1 and Color3.fromRGB(253, 230, 138) or Color3.fromRGB(244, 239, 230)
		fila.TextTransparency = 1
		fila.Text = string.format("  #%d   %-18s   %d PTS", idx, entry.nombre, entry.puntos)
		fila.ZIndex = 14
		fila.Parent = topLista
		task.delay((idx - 1) * 0.03, function()
			tweenUI(fila, 0.18, { BackgroundTransparency = 0, TextTransparency = 0 })
		end)
	end
end

local remTop = ReplicatedStorage:WaitForChild("AsfaltoTopGlobal", 10) :: RemoteEvent?
if remTop then
	remTop.OnClientEvent:Connect(function(filas)
		renderTopGlobal(filas)
	end)
end

local function abrirTopGlobal()
	alternarPanel(topFrame)
	if topFrame.Visible and remTop then
		remTop:FireServer()
	end
end
btnAbrirTopMenu.Activated:Connect(abrirTopGlobal)
btnTopHud.Activated:Connect(abrirTopGlobal)

-- ==================== 4. BOTONES DE CONDUCCIÓN Y ARSENAL PARA MÓVIL Y PC ====================
local tactilLayer = Instance.new("Frame")
tactilLayer.Size = UDim2.fromScale(1, 1)
tactilLayer.BackgroundTransparency = 1
tactilLayer.Visible = modoTactil
tactilLayer.Parent = hudFrame

-- Arsenal de 8 botones arriba del bloque derecho de aceleración y habilidades
local arsenalBox = Instance.new("Frame")
arsenalBox.Size = UDim2.fromOffset(236, 86)
arsenalBox.Position = UDim2.new(1, -250, 1, -244)
arsenalBox.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
arsenalBox.BackgroundTransparency = 0.16
arsenalBox.BorderColor3 = Color3.fromRGB(60, 64, 74)
arsenalBox.Parent = hudFrame

local arGrid = Instance.new("UIGridLayout")
arGrid.CellSize = UDim2.fromOffset(55, 38)
arGrid.CellPadding = UDim2.fromOffset(4, 4)
arGrid.Parent = arsenalBox

local habilidades = {
	{ "Misil", "Misil", "E" }, { "Mina", "Mina", "Q" }, { "EMP", "EMP", "V" }, { "Escudo", "Esc", "B" },
	{ "Aceite", "Aceit", "G" }, { "Aereo", "Aér", "T" }, { "Bengala", "Beng", "U" }, { "Furia", "Fur", "H" },
}
local arsenalBotones: { { id: string, corto: string, defKey: string, btn: TextButton } } = {}
for _, h in ipairs(habilidades) do
	local hb = crearBoton(arsenalBox, h[2] .. " " .. h[3], UDim2.new(), UDim2.new(), Color3.fromRGB(28, 32, 40), Color3.fromRGB(251, 191, 36))
	table.insert(arsenalBotones, { id = h[1], corto = h[2], defKey = h[3], btn = hb })
	hb.Activated:Connect(function()
		local remH = ReplicatedStorage:FindFirstChild("AsfaltoHabilidad") :: RemoteEvent?
		if remH then remH:FireServer(h[1]) end
	end)
end

-- ==================== 3C. CONFIGURADOR DE TECLAS PC ====================
local keyDefaults: { { accion: string, etiqueta: string, def: string } } = {
	{ accion = "Acelerar", etiqueta = "Acelerar", def = "W" },
	{ accion = "Frenar", etiqueta = "Frenar / Reversa", def = "S" },
	{ accion = "Izquierda", etiqueta = "Girar Izquierda", def = "A" },
	{ accion = "Derecha", etiqueta = "Girar Derecha", def = "D" },
	{ accion = "Derrape", etiqueta = "Derrape", def = "Space" },
	{ accion = "Nitro", etiqueta = "Turbo Nitro", def = "LeftShift" },
	{ accion = "Disparar", etiqueta = "Disparar Arma", def = "F" },
	{ accion = "Misil", etiqueta = "Lanzar Misil", def = "E" },
	{ accion = "Mina", etiqueta = "Soltar Mina", def = "Q" },
	{ accion = "EMP", etiqueta = "Pulso EMP", def = "V" },
	{ accion = "Escudo", etiqueta = "Escudo Activo", def = "B" },
	{ accion = "Aceite", etiqueta = "Soltar Aceite", def = "G" },
	{ accion = "Aereo", etiqueta = "Ataque Aéreo", def = "T" },
	{ accion = "Bengala", etiqueta = "Bengalas", def = "U" },
	{ accion = "Furia", etiqueta = "Modo Furia", def = "H" },
	{ accion = "Camara", etiqueta = "Cambiar Cámara", def = "C" },
	{ accion = "Radio", etiqueta = "Cambiar Radio", def = "J" },
}
for _, item in ipairs(keyDefaults) do
	if player:GetAttribute("Key_" .. item.accion) == nil then
		player:SetAttribute("Key_" .. item.accion, item.def)
	end
end

local teclasFrame = Instance.new("Frame")
teclasFrame.Size = UDim2.fromScale(0.78, 0.78)
teclasFrame.Position = UDim2.fromScale(0.11, 0.11)
teclasFrame.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
teclasFrame.BorderColor3 = Color3.fromRGB(245, 158, 11)
teclasFrame.Visible = false
teclasFrame.ZIndex = 14
teclasFrame.Parent = gui

local teclasTitle = Instance.new("TextLabel")
teclasTitle.Size = UDim2.fromScale(0.55, 0.1)
teclasTitle.Position = UDim2.fromScale(0.04, 0.04)
teclasTitle.BackgroundTransparency = 1
teclasTitle.Font = Enum.Font.GothamBlack
teclasTitle.Text = "CONTROLES PC CONFIGURABLES"
teclasTitle.TextColor3 = Color3.fromRGB(251, 191, 36)
teclasTitle.TextXAlignment = Enum.TextXAlignment.Left
teclasTitle.TextScaled = true
teclasTitle.ZIndex = 15
teclasTitle.Parent = teclasFrame

local escuchandoAccion: string? = nil
local teclaBotones: { [string]: TextButton } = {}

local function actualizarTextoTeclas()
	for _, item in ipairs(keyDefaults) do
		local b = teclaBotones[item.accion]
		if b then
			local val = (player:GetAttribute("Key_" .. item.accion) :: string?) or item.def
			b.Text = escuchandoAccion == item.accion and "PULSA TECLA..." or string.upper(val)
			b.BackgroundColor3 = escuchandoAccion == item.accion and Color3.fromRGB(245, 158, 11) or Color3.fromRGB(28, 32, 40)
			b.TextColor3 = escuchandoAccion == item.accion and Color3.fromRGB(17, 19, 23) or Color3.fromRGB(253, 230, 138)
		end
	end
	for _, ab in ipairs(arsenalBotones) do
		local k = (player:GetAttribute("Key_" .. ab.id) :: string?) or ab.defKey
		ab.btn.Text = ab.corto .. " " .. string.upper(string.sub(k, 1, 3))
	end
end

local btnResetTeclas = crearBoton(teclasFrame, "RESTABLECER", UDim2.fromScale(0.2, 0.09), UDim2.fromScale(0.57, 0.045), Color3.fromRGB(30, 34, 42), Color3.fromRGB(244, 239, 230))
btnResetTeclas.ZIndex = 15
btnResetTeclas.Activated:Connect(function()
	escuchandoAccion = nil
	player:SetAttribute("ReasignandoTecla", false)
	for _, item in ipairs(keyDefaults) do
		player:SetAttribute("Key_" .. item.accion, item.def)
	end
	actualizarTextoTeclas()
end)

local btnCerrarTeclas = crearBoton(teclasFrame, "CERRAR", UDim2.fromScale(0.17, 0.09), UDim2.fromScale(0.79, 0.045), Color3.fromRGB(245, 158, 11), Color3.fromRGB(17, 19, 23))
btnCerrarTeclas.ZIndex = 15
btnCerrarTeclas.Activated:Connect(function()
	escuchandoAccion = nil
	player:SetAttribute("ReasignandoTecla", false)
	actualizarTextoTeclas()
	cerrarPanel(teclasFrame)
end)

local teclasLista = Instance.new("ScrollingFrame")
teclasLista.Size = UDim2.fromScale(0.92, 0.78)
teclasLista.Position = UDim2.fromScale(0.04, 0.17)
teclasLista.BackgroundColor3 = Color3.fromRGB(19, 22, 29)
teclasLista.BorderColor3 = Color3.fromRGB(45, 49, 58)
teclasLista.CanvasSize = UDim2.fromScale(0, 1.8)
teclasLista.ScrollBarThickness = 5
teclasLista.ZIndex = 15
teclasLista.Parent = teclasFrame

local teclasLayout = Instance.new("UIGridLayout")
teclasLayout.CellSize = UDim2.new(0.48, -6, 0, 38)
teclasLayout.CellPadding = UDim2.fromOffset(8, 6)
teclasLayout.Parent = teclasLista

for _, item in ipairs(keyDefaults) do
	local fila = Instance.new("Frame")
	fila.BackgroundColor3 = Color3.fromRGB(24, 28, 36)
	fila.BorderColor3 = Color3.fromRGB(48, 52, 62)
	fila.ZIndex = 16
	fila.Parent = teclasLista

	local lbl = Instance.new("TextLabel")
	lbl.Size = UDim2.fromScale(0.56, 1)
	lbl.Position = UDim2.fromOffset(8, 0)
	lbl.BackgroundTransparency = 1
	lbl.Font = Enum.Font.GothamBold
	lbl.TextSize = 13
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	lbl.TextColor3 = Color3.fromRGB(235, 232, 226)
	lbl.Text = item.etiqueta
	lbl.ZIndex = 17
	lbl.Parent = fila

	local kb = crearBoton(fila, item.def, UDim2.fromScale(0.38, 0.76), UDim2.fromScale(0.59, 0.12), Color3.fromRGB(28, 32, 40), Color3.fromRGB(253, 230, 138))
	kb.ZIndex = 17
	teclaBotones[item.accion] = kb
	kb.Activated:Connect(function()
		escuchandoAccion = item.accion
		player:SetAttribute("ReasignandoTecla", true)
		actualizarTextoTeclas()
	end)
end
actualizarTextoTeclas()

local function abrirTeclasPanel()
	escuchandoAccion = nil
	player:SetAttribute("ReasignandoTecla", false)
	actualizarTextoTeclas()
	alternarPanel(teclasFrame)
end
btnAbrirTeclas.Activated:Connect(abrirTeclasPanel)
btnTeclasHud.Activated:Connect(abrirTeclasPanel)

-- Controles táctiles intuitivos de pulgar:
-- Izquierda EXCLUSIVO dirección (◀ | ▶) · Derecha acción y pedales (FUEGO | DERRAPE | NITRO encima de FRENO | GAS)
local function enlazarHold(btn: TextButton, onPress: () -> (), onRelease: () -> ())
	btn.MouseButton1Down:Connect(onPress)
	btn.MouseButton1Up:Connect(onRelease)
	btn.MouseLeave:Connect(onRelease)
	btn.TouchLongPress:Connect(onPress)
end

local btnIzq = crearBoton(tactilLayer, "◀", UDim2.fromOffset(82, 76), UDim2.new(0, 16, 1, -92), Color3.fromRGB(14, 16, 21), Color3.new(1, 1, 1))
local btnDer = crearBoton(tactilLayer, "▶", UDim2.fromOffset(82, 76), UDim2.new(0, 106, 1, -92), Color3.fromRGB(14, 16, 21), Color3.new(1, 1, 1))

local btnFuego = crearBoton(tactilLayer, "FUEGO", UDim2.fromOffset(74, 54), UDim2.new(1, -244, 1, -150), Color3.fromRGB(153, 27, 27), Color3.new(1, 1, 1), Color3.fromRGB(244, 63, 94))
local btnDerrape = crearBoton(tactilLayer, "DERRAPE", UDim2.fromOffset(76, 54), UDim2.new(1, -164, 1, -150), Color3.fromRGB(28, 24, 16), Color3.fromRGB(253, 230, 138), Color3.fromRGB(245, 158, 11))
local btnNitro = crearBoton(tactilLayer, "NITRO", UDim2.fromOffset(70, 54), UDim2.new(1, -84, 1, -150), Color3.fromRGB(14, 68, 98), Color3.fromRGB(224, 242, 254), Color3.fromRGB(56, 189, 248))

local btnFreno = crearBoton(tactilLayer, "FRENO", UDim2.fromOffset(92, 68), UDim2.new(1, -196, 1, -84), Color3.fromRGB(45, 16, 16), Color3.fromRGB(252, 165, 165), Color3.fromRGB(239, 68, 68))
local btnGas = crearBoton(tactilLayer, "GAS", UDim2.fromOffset(86, 68), UDim2.new(1, -98, 1, -84), Color3.fromRGB(245, 158, 11), Color3.fromRGB(17, 19, 23), Color3.fromRGB(251, 191, 36))

enlazarHold(btnIzq, function() player:SetAttribute("TouchSteer", 1) end, function() player:SetAttribute("TouchSteer", 0) end)
enlazarHold(btnDer, function() player:SetAttribute("TouchSteer", -1) end, function() player:SetAttribute("TouchSteer", 0) end)
enlazarHold(btnFuego, function() player:SetAttribute("TouchFire", true) end, function() player:SetAttribute("TouchFire", false) end)
enlazarHold(btnDerrape, function() player:SetAttribute("TouchDrift", true) end, function() player:SetAttribute("TouchDrift", false) end)
enlazarHold(btnNitro, function() player:SetAttribute("TouchBoost", true); player:SetAttribute("TouchThrottle", 1) end, function() player:SetAttribute("TouchBoost", false); player:SetAttribute("TouchThrottle", 0) end)
enlazarHold(btnFreno, function() player:SetAttribute("TouchThrottle", -1) end, function() player:SetAttribute("TouchThrottle", 0) end)
enlazarHold(btnGas, function() player:SetAttribute("TouchThrottle", 1) end, function() player:SetAttribute("TouchThrottle", 0) end)

-- ==================== CONEXIONES DE MENÚ, RADIO Y SEMÁFORO ====================
btnArrancar.Activated:Connect(function()
	menuFrame.Visible = false
	garajeFrame.Visible = false
	topFrame.Visible = false
	hudFrame.Visible = true
	pcall(function()
		if modoTactil then StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.All, false) end
	end)
	local remInit = ReplicatedStorage:FindFirstChild("AsfaltoIniciar") :: RemoteEvent?
	if remInit then remInit:FireServer(modoSel, biomaSel, climaSel) end
end)

btnAbrirGaraje.Activated:Connect(function()
	alternarPanel(garajeFrame)
end)

btnMenu.Activated:Connect(function()
	menuFrame.Visible = not menuFrame.Visible
	if menuFrame.Visible then abrirPanel(menuPanel) end
end)

btnTactil.Activated:Connect(function()
	modoTactil = not modoTactil
	tactilLayer.Visible = modoTactil
end)

btnCam.Activated:Connect(function()
	local actual = (player:GetAttribute("CamaraModo") :: number?) or 1
	player:SetAttribute("CamaraModo", (actual % 3) + 1)
end)

local radioIdx = 1
local function cambiarRadio()
	radioIdx = (radioIdx % #AsfaltoConfig.Radio) + 1
	radioLabel.Text = "Radio: " .. AsfaltoConfig.Radio[radioIdx]
	for _, s in ipairs(SoundService:GetChildren()) do
		if s:IsA("Sound") and s.Name:sub(1, 5) == "Radio" then
			s.Playing = (s.Name == ("Radio" .. tostring(radioIdx)))
		end
	end
end
btnRadio.Activated:Connect(cambiarRadio)

local remSemaforo = ReplicatedStorage:WaitForChild("AsfaltoSemaforo") :: RemoteEvent
remSemaforo.OnClientEvent:Connect(function(tipo: string, paso: number)
	menuFrame.Visible = false
	hudFrame.Visible = true
	if not semaforoFrame.Visible then
		abrirPanel(semaforoFrame)
	end
	local cuentaScale = asegurarEscala(cuentaTxt)
	if tipo == "CUENTA" then
		cuentaTxt.TextTransparency = 0
		cuentaTxt.Text = tostring(paso)
		cuentaScale.Scale = 1.45
		tweenUI(cuentaScale, 0.28, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
		for i = 1, 3 do
			local encendido = paso <= (4 - i)
			local targetColor = encendido
				and (i == 3 and Color3.fromRGB(251, 191, 36) or Color3.fromRGB(239, 68, 68))
				or Color3.fromRGB(30, 34, 43)
			tweenUI(luces[i], 0.16, { BackgroundColor3 = targetColor })
		end
		tweenUI(luces[4], 0.14, { BackgroundColor3 = Color3.fromRGB(30, 34, 43) })
	elseif tipo == "YA" then
		for i = 1, 3 do tweenUI(luces[i], 0.15, { BackgroundColor3 = Color3.fromRGB(30, 34, 43) }) end
		tweenUI(luces[4], 0.18, { BackgroundColor3 = Color3.fromRGB(16, 185, 129) })
		cuentaTxt.TextTransparency = 0
		cuentaTxt.Text = "¡YA!"
		cuentaScale.Scale = 1.55
		tweenUI(cuentaScale, 0.28, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
		task.delay(0.85, function()
			tweenUI(cuentaTxt, 0.25, { TextTransparency = 1 })
			cerrarPanel(semaforoFrame)
			task.delay(0.25, function()
				cuentaTxt.Text = ""
				cuentaTxt.TextTransparency = 0
			end)
		end)
	end
end)

UserInputService.InputBegan:Connect(function(input, gp)
	if escuchandoAccion and input.UserInputType == Enum.UserInputType.Keyboard then
		if input.KeyCode ~= Enum.KeyCode.Escape and input.KeyCode ~= Enum.KeyCode.Unknown then
			local nuevaTecla = input.KeyCode.Name
			local anterior = (player:GetAttribute("Key_" .. escuchandoAccion) :: string?) or "W"
			for _, item in ipairs(keyDefaults) do
				if item.accion ~= escuchandoAccion and player:GetAttribute("Key_" .. item.accion) == nuevaTecla then
					player:SetAttribute("Key_" .. item.accion, anterior)
				end
			end
			player:SetAttribute("Key_" .. escuchandoAccion, nuevaTecla)
		end
		escuchandoAccion = nil
		player:SetAttribute("ReasignandoTecla", false)
		actualizarTextoTeclas()
		return
	end
	if gp then return end

	local keyName = input.KeyCode.Name
	if keyName == ((player:GetAttribute("Key_Radio") :: string?) or "J") then
		cambiarRadio()
		return
	elseif input.KeyCode == Enum.KeyCode.P then
		menuFrame.Visible = not menuFrame.Visible
		if menuFrame.Visible then abrirPanel(menuPanel) end
		return
	end

	for _, ab in ipairs(arsenalBotones) do
		local asignada = (player:GetAttribute("Key_" .. ab.id) :: string?) or ab.defKey
		if keyName == asignada then
			local remH = ReplicatedStorage:FindFirstChild("AsfaltoHabilidad") :: RemoteEvent?
			if remH then remH:FireServer(ab.id) end
			break
		end
	end
end)

local ultimoHpRatio = 1
local ultimoNitroRatio = 1
local agujaAngleSuave = -125
RunService.RenderStepped:Connect(function(dt)
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = hum and hum.SeatPart
	local car = seat and seat.Parent
	local chasis = car and car:IsA("Model") and car.PrimaryPart
	local nPct = (player:GetAttribute("NitroActual") :: number?) or 100
	local nRatio = math.clamp(nPct / 100, 0, 1)
	nitroLabel.Text = string.format("NITRO %d%%", math.floor(nPct))
	if math.abs(nRatio - ultimoNitroRatio) > 0.01 then
		ultimoNitroRatio = nRatio
		tweenUI(nitroBarFill, 0.12, { Size = UDim2.fromScale(nRatio, 1) })
	end
	if chasis then
		local kmh = math.floor(chasis.AssemblyLinearVelocity.Magnitude * 2.15)
		speedNumLabel.Text = tostring(kmh)
		local marcha = math.clamp(math.floor(kmh / 52) + 1, 1, 5)
		gearLabel.Text = "M" .. tostring(marcha)
		local ratioVel = math.clamp(kmh / 260, 0, 1)
		local targetAngle = -125 + ratioVel * 250
		agujaAngleSuave += (targetAngle - agujaAngleSuave) * math.clamp(dt * 12, 0, 1)
		agujaPivot.Rotation = agujaAngleSuave

		local hp = (car:GetAttribute("HP") :: number?) or 240
		local maxHp = (car:GetAttribute("MaxHP") :: number?) or 240
		hpLabel.Text = string.format("BLINDAJE: %d/%d", math.floor(hp), math.floor(maxHp))
		local hpRatio = math.clamp(hp / math.max(1, maxHp), 0, 1)
		if math.abs(hpRatio - ultimoHpRatio) > 0.01 then
			ultimoHpRatio = hpRatio
			local hpColor = hpRatio > 0.45 and Color3.fromRGB(52, 211, 153) or (hpRatio > 0.25 and Color3.fromRGB(251, 191, 36) or Color3.fromRGB(239, 68, 68))
			tweenUI(hpBarFill, 0.15, { Size = UDim2.fromScale(hpRatio, 1), BackgroundColor3 = hpColor })
		end
	end
end)
`;

  const abilitiesWeatherLuau = `-- Colocar en ServerScriptService como Script llamado "HabilidadesClimaYGaraje"
-- Arsenal completo (Misil, Mina, EMP, Escudo, Aceite, Aéreo, Bengala, Furia), Clima dinámico y Garaje con TweenService
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Lighting = game:GetService("Lighting")
local TweenService = game:GetService("TweenService")
local Debris = game:GetService("Debris")

local AsfaltoConfig = require(ReplicatedStorage:WaitForChild("AsfaltoConfig"))
local remHabilidad = Instance.new("RemoteEvent")
remHabilidad.Name = "AsfaltoHabilidad"
remHabilidad.Parent = ReplicatedStorage

local remGaraje = Instance.new("RemoteEvent")
remGaraje.Name = "AsfaltoGaraje"
remGaraje.Parent = ReplicatedStorage

local function obtenerAutoJugador(player: Player): Model?
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = hum and hum.SeatPart
	return (seat and seat.Parent and seat.Parent:IsA("Model")) and seat.Parent or nil
end

-- Aplicar Neón inferior, Pintura y Arma del Garaje con transición suave vía TweenService
local function personalizarAuto(auto: Model, colorPintura: Color3, idNeon: string?, arma: string?)
	local tiColor = TweenInfo.new(0.35, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
	for _, p in ipairs(auto:GetDescendants()) do
		if p:IsA("BasePart") and p.Name == "Chasis" then
			p:SetAttribute("ColorBase", colorPintura)
			TweenService:Create(p, tiColor, { Color = colorPintura }):Play()
		end
	end
	if arma then
		auto:SetAttribute("Arma", arma)
	end
	if idNeon and AsfaltoConfig.Neones[idNeon] and auto.PrimaryPart then
		local light = auto.PrimaryPart:FindFirstChild("AsfaltoNeon") :: PointLight? or Instance.new("PointLight")
		light.Name = "AsfaltoNeon"
		light.Range = 20
		light.Brightness = 2.6
		light.Parent = auto.PrimaryPart
		TweenService:Create(light, tiColor, { Color = AsfaltoConfig.Neones[idNeon] }):Play()
	end
end

remGaraje.OnServerEvent:Connect(function(player, colorPintura: Color3, idNeon: string, arma: string)
	local auto = obtenerAutoJugador(player)
	if auto then
		personalizarAuto(auto, colorPintura, idNeon, arma)
	end
end)

remHabilidad.OnServerEvent:Connect(function(player, accion: string)
	local auto = obtenerAutoJugador(player)
	if not auto or not auto.PrimaryPart then return end
	local chasis = auto.PrimaryPart

	if accion == "Escudo" then
		auto:SetAttribute("EscudoActivo", true)
		local domo = Instance.new("Part")
		domo.Shape = Enum.PartType.Ball
		domo.Size = Vector3.new(2, 2, 2)
		domo.Color = Color3.fromRGB(56, 189, 248)
		domo.Material = Enum.Material.ForceField
		domo.Transparency = 0.25
		domo.CanCollide = false
		domo.Anchored = false
		domo.CFrame = chasis.CFrame
		domo.Parent = auto
		local weld = Instance.new("WeldConstraint")
		weld.Part0 = chasis
		weld.Part1 = domo
		weld.Parent = domo
		TweenService:Create(domo, TweenInfo.new(0.28, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
			Size = Vector3.new(18, 12, 22),
		}):Play()
		task.delay(4.2, function()
			if domo.Parent then
				local fin = TweenService:Create(domo, TweenInfo.new(0.3, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
					Size = Vector3.new(2, 2, 2),
					Transparency = 1,
				})
				fin:Play()
				fin.Completed:Once(function()
					auto:SetAttribute("EscudoActivo", false)
					if domo.Parent then domo:Destroy() end
				end)
			else
				auto:SetAttribute("EscudoActivo", false)
			end
		end)
	elseif accion == "Mina" or accion == "Aceite" then
		local trampa = Instance.new("Part")
		trampa.Size = accion == "Mina" and Vector3.new(3, 1, 3) or Vector3.new(1, 0.25, 1)
		trampa.Color = accion == "Mina" and Color3.fromRGB(239, 68, 68) or Color3.fromRGB(15, 15, 18)
		trampa.Material = accion == "Mina" and Enum.Material.Neon or Enum.Material.SmoothPlastic
		trampa.Anchored = true
		trampa.CanCollide = false
		trampa.Position = chasis.Position - chasis.CFrame.LookVector * 12 - Vector3.new(0, 1.5, 0)
		trampa.Parent = workspace
		if accion == "Aceite" then
			TweenService:Create(trampa, TweenInfo.new(0.35, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Size = Vector3.new(10, 0.25, 10),
			}):Play()
		end
		local lanzadaEn = os.clock()
		trampa.Touched:Connect(function(hitPart)
			local victim = hitPart:FindFirstAncestorOfClass("Model")
			if not victim or victim == auto or not victim:GetAttribute("MaxHP") then return end
			if os.clock() - lanzadaEn < 0.25 then return end
			if accion == "Aceite" then
				victim:SetAttribute("AceiteFin", os.clock() + 2.2)
			elseif not trampa:GetAttribute("Detonada") then
				trampa:SetAttribute("Detonada", true)
				local exp = Instance.new("Explosion")
				exp.BlastRadius = 12
				exp.BlastPressure = 0
				exp.DestroyJointRadiusPercent = 0
				exp.Position = trampa.Position
				exp.Parent = workspace
				if victim:GetAttribute("EscudoActivo") ~= true then
					local hp = (victim:GetAttribute("HP") or 240) - 70
					victim:SetAttribute("HP", math.max(0, hp))
					if hp <= 0 and not victim:GetAttribute("Destruido") then
						victim:SetAttribute("Destruido", true)
						if _G.AsfaltoRegistrarBaja then _G.AsfaltoRegistrarBaja(player, victim) end
					end
				end
				trampa:Destroy()
			end
		end)
		Debris:AddItem(trampa, 18)
	elseif accion == "EMP" then
		local onda = Instance.new("Part")
		onda.Shape = Enum.PartType.Ball
		onda.Size = Vector3.new(4, 4, 4)
		onda.Color = Color3.fromRGB(56, 189, 248)
		onda.Material = Enum.Material.Neon
		onda.Transparency = 0.2
		onda.Anchored = true
		onda.CanCollide = false
		onda.Position = chasis.Position
		onda.Parent = workspace
		local tw = TweenService:Create(onda, TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size = Vector3.new(52, 52, 52),
			Transparency = 1,
		})
		tw:Play()
		Debris:AddItem(onda, 0.5)
	elseif accion == "Misil" or accion == "Aereo" then
		local impactoPos = chasis.Position + chasis.CFrame.LookVector * (accion == "Aereo" and 75 or 55)
		local radio = accion == "Aereo" and 32 or 22
		local danio = accion == "Aereo" and 82 or 68
		local exp = Instance.new("Explosion")
		exp.BlastRadius = radio
		exp.BlastPressure = 0
		exp.DestroyJointRadiusPercent = 0 -- Nunca romper soldaduras ni frenar autos por misil
		exp.Position = impactoPos
		exp.Parent = workspace

		for _, obj in ipairs(workspace:GetDescendants()) do
			if obj:IsA("Model") and obj ~= auto and obj.PrimaryPart and obj:GetAttribute("MaxHP") then
				if (obj.PrimaryPart.Position - impactoPos).Magnitude <= radio then
					if accion == "Aereo" then
						-- Solo el Ataque Aéreo altera el movimiento con un bote vertical
						obj:SetAttribute("AereoGolpe", os.clock())
					end
					if obj:GetAttribute("EscudoActivo") ~= true then
						local hp = (obj:GetAttribute("HP") or 240) - danio
						obj:SetAttribute("HP", math.max(0, hp))
						if hp <= 0 and not obj:GetAttribute("Destruido") then
							obj:SetAttribute("Destruido", true)
							if _G.AsfaltoRegistrarBaja then _G.AsfaltoRegistrarBaja(player, obj) end
						end
					end
				end
			end
		end
	elseif accion == "Furia" then
		auto:SetAttribute("FuriaActiva", true)
		task.delay(6, function()
			auto:SetAttribute("FuriaActiva", false)
		end)
	end
end)

-- Cambiar clima dinámico suavemente vía TweenService ("Despejado", "Tormenta", "Lluvia")
local function aplicarClima(clima: string)
	local atmo = Lighting:FindFirstChildOfClass("Atmosphere")
	if not atmo then return end
	local ti = TweenInfo.new(2.0, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut)
	if clima == "Tormenta" then
		TweenService:Create(atmo, ti, { Density = 0.56, Color = Color3.fromRGB(205, 138, 72) }):Play()
	elseif clima == "Lluvia" then
		TweenService:Create(atmo, ti, { Density = 0.46, Color = Color3.fromRGB(82, 112, 148) }):Play()
	else
		TweenService:Create(atmo, ti, { Density = 0.25 }):Play()
	end
end

_G.AsfaltoPersonalizar = personalizarAuto
_G.AsfaltoClima = aplicarClima
`;

  const aiBackfillLuau = `-- Colocar en ServerScriptService como Script llamado "RellenoIA_Server"
-- Relleno dinámico de parrilla (MAX 6 corredores):
-- Cuando entran jugadores reales, la IA se retira 1 por 1 para cederles el lugar; si salen, la IA vuelve a completar.
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PuntosDePista = require(ReplicatedStorage:WaitForChild("PuntosDePista"))

local MAX_CORREDORES = 6
local NOMBRES_IA = { "Viper-IA", "Kaos-IA", "Centella-IA", "Toro-IA", "Espectro-IA", "Apex-IA" }
local COLORES_IA = {
	Color3.fromRGB(220, 38, 38),
	Color3.fromRGB(37, 99, 235),
	Color3.fromRGB(234, 179, 8),
	Color3.fromRGB(16, 185, 129),
	Color3.fromRGB(168, 85, 247),
	Color3.fromRGB(249, 115, 22),
}

local carpetaBots = workspace:FindFirstChild("BotsAsfalto") or Instance.new("Folder")
carpetaBots.Name = "BotsAsfalto"
carpetaBots.Parent = workspace

type BotInfo = {
	modelo: Model,
	wpIndex: number,
	velocidad: number,
}
local botsActivos: { BotInfo } = {}
local siguienteId = 1

local function crearModeloBot(idx: number, posInicial: Vector3): Model
	local modelo = Instance.new("Model")
	modelo.Name = "Bot_" .. tostring(idx)
	modelo:SetAttribute("EsIA", true)
	modelo:SetAttribute("NombrePiloto", NOMBRES_IA[((idx - 1) % #NOMBRES_IA) + 1])
	modelo:SetAttribute("MaxHP", 240)
	modelo:SetAttribute("HP", 240)

	local chasis = Instance.new("Part")
	chasis.Name = "Chasis"
	chasis.Size = Vector3.new(6.8, 2.2, 13.5)
	chasis.Color = COLORES_IA[((idx - 1) % #COLORES_IA) + 1]
	chasis.Material = Enum.Material.SmoothPlastic
	chasis.Reflectance = 0.2
	chasis.Anchored = true
	chasis.CanCollide = true
	chasis.Position = posInicial
	chasis.Parent = modelo
	chasis:SetAttribute("ColorBase", chasis.Color)

	local cabina = Instance.new("Part")
	cabina.Name = "Cabina"
	cabina.Size = Vector3.new(5.2, 1.8, 6.2)
	cabina.Color = Color3.fromRGB(20, 24, 32)
	cabina.Material = Enum.Material.Glass
	cabina.Anchored = true
	cabina.CanCollide = false
	cabina.CFrame = chasis.CFrame * CFrame.new(0, 1.7, 0.4)
	cabina.Parent = modelo

	local aleron = Instance.new("Part")
	aleron.Name = "Aleron"
	aleron.Size = Vector3.new(6.4, 0.4, 1.8)
	aleron.Color = Color3.fromRGB(17, 19, 23)
	aleron.Material = Enum.Material.Metal
	aleron.Anchored = true
	aleron.CanCollide = false
	aleron.CFrame = chasis.CFrame * CFrame.new(0, 1.8, 5.8)
	aleron.Parent = modelo

	modelo.PrimaryPart = chasis
	modelo.Parent = carpetaBots
	return modelo
end

local function obtenerRutaActual(): { Vector3 }
	local bioma = (workspace:GetAttribute("BiomaActual") :: string?) or "Canon"
	local mapa = string.lower(bioma)
	local pts = PuntosDePista[mapa] or PuntosDePista.canon
	return pts or { Vector3.new(0, 4, -80), Vector3.new(120, 4, -180), Vector3.new(0, 4, -280), Vector3.new(-120, 4, -180) }
end

local function sincronizarCuposIA()
	local humanos = #Players:GetPlayers()
	local botsObjetivo = math.max(0, MAX_CORREDORES - humanos)

	-- Si entraron jugadores reales, eliminar bots sobrantes uno por uno para ceder el lugar
	while #botsActivos > botsObjetivo do
		local ultimo = table.remove(botsActivos)
		if ultimo and ultimo.modelo and ultimo.modelo.Parent then
			ultimo.modelo:Destroy()
		end
	end

	-- Si faltan corredores humanos, rellenar cupos con IA hasta MAX_CORREDORES
	local ruta = obtenerRutaActual()
	while #botsActivos < botsObjetivo do
		local wp = ((siguienteId - 1) % #ruta) + 1
		local spawnPos = ruta[wp] + Vector3.new((siguienteId % 2 == 0) and 8 or -8, 3.2, 0)
		local mod = crearModeloBot(siguienteId, spawnPos)
		siguienteId += 1
		table.insert(botsActivos, {
			modelo = mod,
			wpIndex = (wp % #ruta) + 1,
			velocidad = 68 + math.random(0, 16),
		})
	end
end

Players.PlayerAdded:Connect(function()
	task.defer(sincronizarCuposIA)
end)

Players.PlayerRemoving:Connect(function()
	task.delay(0.2, sincronizarCuposIA)
end)

RunService.Heartbeat:Connect(function(dt)
	if workspace:GetAttribute("CarreraActiva") ~= true then return end
	local ruta = obtenerRutaActual()
	if #ruta == 0 then return end

	for i = #botsActivos, 1, -1 do
		local bot = botsActivos[i]
		local chasis = bot.modelo and bot.modelo.PrimaryPart
		if not bot.modelo.Parent or not chasis then
			table.remove(botsActivos, i)
			task.delay(4, sincronizarCuposIA)
			continue
		end

		if bot.modelo:GetAttribute("Destruido") == true then
			bot.modelo:Destroy()
			table.remove(botsActivos, i)
			task.delay(5, sincronizarCuposIA)
			continue
		end

		local objetivo = ruta[bot.wpIndex] + Vector3.new(0, 3.2, 0)
		local diff = objetivo - chasis.Position
		if diff.Magnitude < 14 then
			bot.wpIndex = (bot.wpIndex % #ruta) + 1
			objetivo = ruta[bot.wpIndex] + Vector3.new(0, 3.2, 0)
			diff = objetivo - chasis.Position
		end

		if diff.Magnitude > 0.1 then
			local dir = diff.Unit
			local ahora = os.clock()
			local enAceite = ((bot.modelo:GetAttribute("AceiteFin") :: number?) or 0) > ahora
			local aereoReciente = (ahora - ((bot.modelo:GetAttribute("AereoGolpe") :: number?) or 0)) < 0.45
			local offsetY = aereoReciente and 4.5 or 0
			local nuevaPos = chasis.Position + dir * (bot.velocidad * dt) + Vector3.new(0, offsetY, 0)
			local objetivoCF = CFrame.lookAt(nuevaPos, nuevaPos + dir) * CFrame.Angles(0, enAceite and math.sin(ahora * 14) * 0.45 or 0, 0)
			local suaveCF = CFrame.new(nuevaPos) * (chasis.CFrame.Rotation:Lerp(objetivoCF.Rotation, math.clamp(dt * 8, 0, 1)))
			chasis.CFrame = suaveCF
			local cab = bot.modelo:FindFirstChild("Cabina") :: BasePart?
			local aler = bot.modelo:FindFirstChild("Aleron") :: BasePart?
			if cab then cab.CFrame = suaveCF * CFrame.new(0, 1.7, 0.4) end
			if aler then aler.CFrame = suaveCF * CFrame.new(0, 1.8, 5.8) end
		end
	end
end)

sincronizarCuposIA()
`;

  const leaderboardLuau = `-- Colocar en ServerScriptService como Script llamado "LeaderboardGlobal_Server"
-- Leaderboard Global Top 10 persistente con OrderedDataStore + DataStore stats + leaderstats + Tablero 3D opcional
-- IMPORTANTE: En Roblox Studio activa Home -> Game Settings -> Security -> Enable Studio Access to API Services
local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remTopGlobal = Instance.new("RemoteEvent")
remTopGlobal.Name = "AsfaltoTopGlobal"
remTopGlobal.Parent = ReplicatedStorage

local okStore, globalStore = pcall(function()
	return DataStoreService:GetOrderedDataStore("AsfaltoRojo_GlobalTop_v1")
end)
local okStats, statsStore = pcall(function()
	return DataStoreService:GetDataStore("AsfaltoRojo_Stats_v1")
end)

local cacheNombres: { [number]: string } = {}
local topCache: { { nombre: string, puntos: number } } = {}

local function actualizarTablero3D(filas: { { nombre: string, puntos: number } })
	local tablero = workspace:FindFirstChild("TableroGlobal", true)
	if not tablero or not tablero:IsA("BasePart") then return end
	local gui = tablero:FindFirstChild("AsfaltoBoardGui") :: SurfaceGui? or Instance.new("SurfaceGui")
	gui.Name = "AsfaltoBoardGui"
	gui.Face = Enum.NormalId.Front
	gui.CanvasSize = Vector2.new(600, 460)
	gui.Parent = tablero

	local label = gui:FindFirstChild("Lista") :: TextLabel? or Instance.new("TextLabel")
	label.Name = "Lista"
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundColor3 = Color3.fromRGB(14, 16, 21)
	label.TextColor3 = Color3.fromRGB(253, 230, 138)
	label.Font = Enum.Font.Code
	label.TextSize = 24
	label.TextYAlignment = Enum.TextYAlignment.Top
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Parent = gui

	local lineas = { "  TOP 10 GLOBAL · ASFALTO ROJO", "  ----------------------------------" }
	for i, row in ipairs(filas) do
		table.insert(lineas, string.format("  #%d  %-16s  %d PTS", i, row.nombre, row.puntos))
	end
	label.Text = table.concat(lineas, "\n")
end

local function actualizarYEnviarTop(targetPlayer: Player?)
	local filas: { { nombre: string, puntos: number } } = {}
	if okStore and globalStore then
		local okPages, pages = pcall(function()
			return globalStore:GetSortedAsync(false, 10)
		end)
		if okPages and pages then
			for _, item in ipairs(pages:GetCurrentPage()) do
				local uid = tonumber(item.key)
				local nombre = (uid and cacheNombres[uid]) or ("Piloto_" .. tostring(item.key))
				if uid and not cacheNombres[uid] then
					local okN, resN = pcall(function()
						return Players:GetNameFromUserIdAsync(uid)
					end)
					if okN and resN then
						nombre = resN
						cacheNombres[uid] = resN
					end
				end
				table.insert(filas, { nombre = nombre, puntos = tonumber(item.value) or 0 })
			end
		end
	end

	-- Fallback inmediato con jugadores conectados si API Services está desactivado en Studio local
	if #filas == 0 then
		for _, p in ipairs(Players:GetPlayers()) do
			local ls = p:FindFirstChild("leaderstats")
			local pts = ls and ls:FindFirstChild("Puntos") :: IntValue?
			table.insert(filas, { nombre = p.DisplayName, puntos = pts and pts.Value or 0 })
		end
		table.sort(filas, function(a, b) return a.puntos > b.puntos end)
	end

	topCache = filas
	actualizarTablero3D(topCache)
	if targetPlayer then
		remTopGlobal:FireClient(targetPlayer, topCache)
	else
		remTopGlobal:FireAllClients(topCache)
	end
end

local function guardarRecordJugador(player: Player)
	if player.UserId <= 0 then return end
	local ls = player:FindFirstChild("leaderstats")
	if not ls then return end
	local pts = ls:FindFirstChild("Puntos") :: IntValue?
	local bajas = ls:FindFirstChild("Bajas") :: IntValue?
	local vics = ls:FindFirstChild("Victorias") :: IntValue?
	if okStore and globalStore and pts and pts.Value > 0 then
		pcall(function()
			globalStore:UpdateAsync(tostring(player.UserId), function(oldVal)
				local prev = tonumber(oldVal) or 0
				return math.max(prev, pts.Value)
			end)
		end)
	end
	if okStats and statsStore then
		pcall(function()
			statsStore:SetAsync(tostring(player.UserId), {
				bajas = bajas and bajas.Value or 0,
				victorias = vics and vics.Value or 0,
			})
		end)
	end
end

Players.PlayerAdded:Connect(function(player)
	cacheNombres[player.UserId] = player.DisplayName
	local ls = Instance.new("Folder")
	ls.Name = "leaderstats"
	ls.Parent = player

	local puntos = Instance.new("IntValue")
	puntos.Name = "Puntos"
	puntos.Value = 0
	puntos.Parent = ls

	local bajas = Instance.new("IntValue")
	bajas.Name = "Bajas"
	bajas.Value = 0
	bajas.Parent = ls

	local victorias = Instance.new("IntValue")
	victorias.Name = "Victorias"
	victorias.Value = 0
	victorias.Parent = ls

	if okStore and globalStore and player.UserId > 0 then
		local okGet, saved = pcall(function()
			return globalStore:GetAsync(tostring(player.UserId))
		end)
		if okGet and type(saved) == "number" then
			puntos.Value = saved
		end
	end
	if okStats and statsStore and player.UserId > 0 then
		local okS, savedS = pcall(function()
			return statsStore:GetAsync(tostring(player.UserId))
		end)
		if okS and type(savedS) == "table" then
			bajas.Value = tonumber(savedS.bajas) or 0
			victorias.Value = tonumber(savedS.victorias) or 0
		end
	end

	task.delay(1, function()
		actualizarYEnviarTop(player)
	end)
end)

Players.PlayerRemoving:Connect(guardarRecordJugador)

game:BindToClose(function()
	for _, p in ipairs(Players:GetPlayers()) do
		guardarRecordJugador(p)
	end
end)

remTopGlobal.OnServerEvent:Connect(function(player)
	actualizarYEnviarTop(player)
end)

-- Sumar puntos periódicos de conducción mientras la carrera esté activa
task.spawn(function()
	while true do
		task.wait(10)
		if workspace:GetAttribute("CarreraActiva") == true then
			local huboCambio = false
			for _, p in ipairs(Players:GetPlayers()) do
				local char = p.Character
				local hum = char and char:FindFirstChildOfClass("Humanoid")
				if hum and hum.SeatPart then
					local ls = p:FindFirstChild("leaderstats")
					local pts = ls and ls:FindFirstChild("Puntos") :: IntValue?
					if pts then
						pts.Value += 25
						huboCambio = true
					end
				end
			end
			if huboCambio then
				for _, p in ipairs(Players:GetPlayers()) do
					guardarRecordJugador(p)
				end
				actualizarYEnviarTop(nil)
			end
		end
	end
end)

_G.AsfaltoRegistrarBaja = function(player: Player)
	if not player then return end
	local ls = player:FindFirstChild("leaderstats")
	local pts = ls and ls:FindFirstChild("Puntos") :: IntValue?
	local bajas = ls and ls:FindFirstChild("Bajas") :: IntValue?
	if bajas then bajas.Value += 1 end
	if pts then pts.Value += 150 end
	guardarRecordJugador(player)
	actualizarYEnviarTop(nil)
end

_G.AsfaltoRegistrarVictoria = function(player: Player)
	if not player then return end
	local ls = player:FindFirstChild("leaderstats")
	local pts = ls and ls:FindFirstChild("Puntos") :: IntValue?
	local vics = ls and ls:FindFirstChild("Victorias") :: IntValue?
	if vics then vics.Value += 1 end
	if pts then pts.Value += 500 end
	guardarRecordJugador(player)
	actualizarYEnviarTop(nil)
end
`;

  const readme = `================================================================
ASFALTO ROJO - GUÍA COMPLETA PASO A PASO PARA ROBLOX STUDIO
================================================================

Este paquete contiene TODOS los modelos 3D, mapas, texturas PBR,
sonidos, emisoras de rock y scripts Luau listos para montar el juego
en Roblox Studio con la misma calidad visual, IA dinámica, controles
móviles intuitivos y Leaderboard Global persistente.

----------------------------------------------------------------
ARCHIVOS INCLUIDOS:
----------------------------------------------------------------
1) autos/*.glb
   - interceptor_vertigo.glb  (Vértigo RS)
   - muscle_forajido.glb      (Forajido V8)
   - buggy_nomada.glb         (Nómada X)
   - juggernaut_coloso.glb    (Coloso Mk4)
   - hypercar_valkiria.glb    (Valkiria GT)
   - boss_convoy.glb          (Convoy Acorazado)

2) mapas/*.glb
   - canon.glb                (Circuito Cañón + mesas + cactus)
   - nocturno.glb             (Circuito Nocturno + rascacielos neón)
   - costa.glb                (Circuito Costa + palmeras + faro + mar)
   - mundo_abierto.glb        (Arena abierta radio 360m + rampas)

3) texturas/*.png (25 archivos PBR y sprites)
   - Asfalto: asfalto_color.png, asfalto_normal.png, asfalto_roughness.png
   - Carbono: fibra_carbono_color.png, fibra_carbono_normal.png
   - Llantas: llanta_normal.png
   - Biomas:  arena_color/normal, roca_color/normal, costa_color/normal,
              concreto_color/normal, metal_color/bump, ventanas_emisivo
   - Pista:   rampa_color, boost_pad, banner_meta, barril_color
   - Efectos: fuego_particula, humo_particula, chispa_particula, haz_faro

4) sonidos/*.wav (15 archivos)
   - 12 SFX: sfx_ametralladora, sfx_escopeta, sfx_laser, sfx_lanzamisil,
             sfx_explosion, sfx_impacto, sfx_nitro_pad, sfx_semaforo_beep,
             sfx_semaforo_ya, sfx_emp, sfx_escudo, sfx_motor_loop
   - 3 Emisoras Rock: radio_01_asfalto_brutal, radio_02_turbo_nocturno,
                      radio_03_canon_de_fuego

5) scripts_luau/*.luau (10 scripts listos)
   - 01_ConfigVehiculosYArmas.luau    (Stats, armas, neones y emisoras)
   - 02_IluminacionPBR_Server.luau    (Atmósfera y Skybox por bioma)
   - 03_ControlAutoRaycast_Client.luau(Suspensión, nitro, derrape, disparo)
   - 04_CombateYArmas_Server.luau     (Balística servidor y suma de bajas)
   - 05_SemaforoYCarrera_Server.luau  (Semáforo 3-2-1-YA y meta de vueltas)
   - 06_PuntosDePista.luau            (Waypoints reales de todos los mapas)
   - 07_HudYSemaforo_Client.luau      (Menús, Garaje, Top Global, Táctil)
   - 08_HabilidadesYClima_Server.luau (8 habilidades, garaje y clima)
   - 09_RellenoIA_Server.luau         (Cupos dinámicos: IA cede paso a personas)
   - 10_LeaderboardGlobal_Server.luau (Top 10 Global OrderedDataStore + 3D)

================================================================
TUTORIAL DETALLADO PASO A PASO EN ROBLOX STUDIO
================================================================

PASO 1 - PREPARAR EL PROYECTO Y LA CARPETA DEL KIT
1. Abre Roblox Studio y crea una experiencia nueva usando la plantilla
   "Baseplate" (luego borras el Baseplate cuando importes tu mapa).
2. Descomprime AsfaltoRojo_Roblox_Kit.zip en una carpeta de tu PC.
3. En la barra superior ve a "View" y abre:
   - Explorer
   - Properties
   - Asset Manager

PASO 2 - IMPORTAR LOS MAPAS 3D Y ACTIVAR COLISIONES DE CONDUCCIÓN
1. Ve a "Home -> Import 3D" (o "Avatar -> Import 3D").
2. Selecciona un archivo de /mapas/ (ejemplo: canon.glb).
3. En la ventana de importación:
   - Marca "Import as single model" o deja la jerarquía por partes.
   - Cambia "Rig / Scale Unit" a Scale = 3 o 4 (para pasar de metros a
     Studs de Roblox con el ancho exacto para carreras).
   - Marca "Upload to Roblox" y pulsa "Import".
4. Cuando aparezca en Workspace:
   - Selecciona todo el modelo del mapa en Explorer, busca sus MeshPart
     y marca "Anchored = true" en Properties (para que no caiga al vacío).
   - Selecciona las piezas de carretera, suelo esculpido y rampas, y en
     Properties cambia "CollisionFidelity" a "PreciseConvexDecomposition".
     (Esto evita cajas invisibles y deja que el auto tome rampas y curvas
     suavemente).
   - Borra el Baseplate original de la plantilla.

PASO 3 - IMPORTAR Y ARMAR LOS AUTOS CON SUSPENSIÓN RAYCAST
1. Ve a "Home -> Import 3D" y elige un modelo de /autos/ (ej. buggy_nomada.glb).
2. Usa la misma escala que el mapa (Scale = 3 o 4) e impórtalo.
3. Selecciona el Model del auto y en Properties:
   - Asegúrate de que TODAS las piezas del auto tengan "Anchored = false".
   - Selecciona la pieza llamada "Chasis" y asígnala como
     "Model.PrimaryPart".
   - Crea un "VehicleSeat" (o "Seat") dentro del modelo del auto, colócalo
     en el centro de la cabina con orientación mirando al frente del auto
     y asegúrate de soldarlo al Chasis con un "WeldConstraint".
   - Une "Torreta", "Aleron", "Rueda_1..4" y el Seat al "Chasis" usando
     "WeldConstraint" (en Properties del WeldConstraint: Part0 = Chasis,
     Part1 = cada pieza hija).
   - En "Rueda_1..4" pon "CanCollide = false" para que la suspensión por
     Raycast del script no se trabe con el suelo.
   - Agrega los atributos en el Model del auto (Properties -> Add Attribute):
     * "MaxHP" (Number, ejemplo 240)
     * "HP" (Number, ejemplo 240)
     * "Arma" (String: "minigun", "shotgun" o "laser")

PASO 4 - SUBIR Y APLICAR TEXTURAS PBR REALISTAS (MISMO LOOK)
1. En Asset Manager abre "Images" y haz clic en "Bulk Import".
2. Selecciona los 25 archivos de /texturas/*.png y súbelos.
3. Para dar el acabado realista PBR en Roblox:
   - Haz clic derecho sobre un MeshPart (por ejemplo la carretera o el
     Chasis) -> Insert Object -> "SurfaceAppearance".
   - En "SurfaceAppearance" asigna los IDs copiados desde Asset Manager:
     * Carretera: ColorMap = asfalto_color, NormalMap = asfalto_normal,
                  RoughnessMap = asfalto_roughness
     * Carbono / Alerón: ColorMap = fibra_carbono_color,
                         NormalMap = fibra_carbono_normal
     * Llantas: NormalMap = llanta_normal
     * Terreno Cañón: arena_color + arena_normal / roca_color + roca_normal
     * Terreno Costa: costa_color + costa_normal
     * Rascacielos Nocturno: concreto_color + concreto_normal
   - En el Chasis del auto puedes cambiar "Material = SmoothPlastic" o
     "Metal" con "Reflectance = 0.25" para reflejos de carrocería pintada.

PASO 5 - SUBIR SONIDOS Y CONFIGURAR LA RADIO ROCK
1. En Asset Manager abre "Audio -> Bulk Import" y sube los 15 archivos
   de /sonidos/*.wav.
2. En Explorer, ve a "SoundService" e inserta objetos "Sound":
   - Crea 3 sonidos llamados exactamente:
     * "Radio1" -> pega el ID de radio_01_asfalto_brutal.wav (Looped = true, Playing = true)
     * "Radio2" -> pega el ID de radio_02_turbo_nocturno.wav (Looped = true)
     * "Radio3" -> pega el ID de radio_03_canon_de_fuego.wav (Looped = true)
   - Así el jugador podrá cambiar de emisora en vivo presionando "J" o el botón RADIO.
3. Crea también objetos Sound en SoundService o en el Chasis para motor
   (sfx_motor_loop con Looped = true), disparo, misil y semáforo.

PASO 6 - INSTALAR LOS 10 SCRIPTS DE LUAU EN SUS CARPETAS EXACTAS
En Explorer, crea cada script con clic derecho -> Insert Object y pega el
código de /scripts_luau/:

1) En ReplicatedStorage:
   - ModuleScript llamado "AsfaltoConfig"     <- 01_ConfigVehiculosYArmas.luau
   - ModuleScript llamado "PuntosDePista"     <- 06_PuntosDePista.luau

2) En ServerScriptService:
   - Script llamado "SetupIluminacion"        <- 02_IluminacionPBR_Server.luau
   - Script llamado "CombateYArmas"           <- 04_CombateYArmas_Server.luau
   - Script llamado "SemaforoYCarrera"        <- 05_SemaforoYCarrera_Server.luau
   - Script llamado "HabilidadesClimaYGaraje" <- 08_HabilidadesYClima_Server.luau
   - Script llamado "RellenoIA_Server"        <- 09_RellenoIA_Server.luau
   - Script llamado "LeaderboardGlobal_Server"<- 10_LeaderboardGlobal_Server.luau

3) En StarterPlayer -> StarterPlayerScripts:
   - LocalScript llamado "ControlAutoRaycast" <- 03_ControlAutoRaycast_Client.luau
   - LocalScript llamado "HudYSemaforo"       <- 07_HudYSemaforo_Client.luau

PASO 7 - CONFIGURAR LEADERBOARD GLOBAL, META, TABLERO 3D Y BOTONES MÓVILES
1. Activar persistencia Global en Roblox Studio (OBLIGATORIO):
   - Primero guarda o publica tu juego una vez ("File -> Publish to Roblox...").
   - Ve a "Home -> Game Settings -> Security".
   - Activa "Enable Studio Access to API Services" y pulsa "Save".
   - Con esto, el script "LeaderboardGlobal_Server" guardará mundialmente
     el Top 10 de Puntos, Bajas y Victorias de todos los jugadores.
2. Cómo ven el Leaderboard los jugadores:
   - Tabla de Roblox (Tab / esquina superior derecha): muestra Puntos, Bajas
     y Victorias en tiempo real vía leaderstats.
   - Botón TOP GLOBAL en el Menú Principal y botón TOP en el HUD in-game:
     abre la ventana con el Top 10 Global actualizado desde OrderedDataStore.
   - (Opcional) Tablero 3D físico en el mapa: crea una Part anclada en
     Workspace llamada exactamente "TableroGlobal" (CanCollide = false o
     lejos de la pista) y el servidor dibujará automáticamente el Top 10
     en su cara frontal.
   - (Opcional) Línea de Meta para sumar Victorias (+500 PTS): coloca una
     Part invisible (Transparency = 1, CanCollide = false, Anchored = true)
     cruzando la meta llamada "MetaCarrera". Al completar 3 vueltas suma
     automáticamente +500 PTS y +1 Victoria al Leaderboard Global.
   - Velocímetro circular de carreras con barra de Nitro integrada en el
     HUD tanto en PC como en dispositivos móviles.
   - Botón TECLAS PC (Menú Principal y barra superior del HUD) para que
     los jugadores de PC personalicen cualquier tecla de conducción, combate,
     cámara y radio.
   - Controles táctiles para Móviles (pulgar izquierdo libre para girar):
     * Pulgar IZQUIERDO exclusivo dirección: ◀  y  ▶
     * Pulgar DERECHO pedales y combate: FUEGO · DERRAPE · NITRO encima
       de FRENO y GAS, más la cuadrícula de 8 habilidades arriba.
   - Conducción suave y progresiva; los misiles nunca frenan ni traban el
     movimiento del auto (solo el Aceite y el Ataque Aéreo alteran la marcha).
4. Relleno Dinámico IA -> Jugadores Reales (09_RellenoIA_Server):
   - La partida mantiene hasta 6 corredores. Al entrar tú solo habrá 5 bots
     IA compitiendo; por cada jugador real que entre al servidor, un bot IA
     se retira automáticamente para dejarle su cupo.

PASO 8 - PROBAR EN CELULAR, PC, MULTIJUGADOR Y PUBLICAR
1. En Roblox Studio ve a "Test -> Device" y elige un teléfono (ej. iPhone o
   Android) para probar los controles de pulgar y el botón TOP GLOBAL.
2. Para probar que la IA cede su lugar cuando entran personas reales, ve a
   "Test -> Clients and Servers -> Start" con 2 o 3 Players y observa cómo
   desaparecen los Bots en Workspace/BotsAsfalto.
3. Ve a "File -> Publish to Roblox As..." en modo Public para jugar desde
   PC, móviles y consolas con Leaderboard Global compartido.
`;

  return [
    str('LEEME_ROBLOX.txt', readme),
    str('scripts_luau/01_ConfigVehiculosYArmas.luau', configLuau),
    str('scripts_luau/02_IluminacionPBR_Server.luau', lightingLuau),
    str('scripts_luau/03_ControlAutoRaycast_Client.luau', chassisLuau),
    str('scripts_luau/04_CombateYArmas_Server.luau', combatLuau),
    str('scripts_luau/05_SemaforoYCarrera_Server.luau', semaforoLuau),
    str('scripts_luau/06_PuntosDePista.luau', waypointsLuau),
    str('scripts_luau/07_HudYSemaforo_Client.luau', hudLuau),
    str('scripts_luau/08_HabilidadesYClima_Server.luau', abilitiesWeatherLuau),
    str('scripts_luau/09_RellenoIA_Server.luau', aiBackfillLuau),
    str('scripts_luau/10_LeaderboardGlobal_Server.luau', leaderboardLuau),
  ];
}

// ===== Main Export Pipeline =====
export async function exportRobloxKitZip(onProgress: (p: ExportProgress) => void): Promise<void> {
  const entries: ZipEntry[] = [];
  const exporter = new GLTFExporter();
  const textures = createRacingTextures(4);
  const rampTex = createRampTexture();

  try {
    // 1. Vehicles (.glb)
    const vehicles: Array<{ id: VehicleId | 'convoy'; file: string; label: string }> = [
      { id: 'interceptor', file: 'interceptor_vertigo.glb', label: 'Vértigo RS' },
      { id: 'muscle', file: 'muscle_forajido.glb', label: 'Forajido V8' },
      { id: 'buggy', file: 'buggy_nomada.glb', label: 'Nómada X' },
      { id: 'juggernaut', file: 'juggernaut_coloso.glb', label: 'Coloso Mk4' },
      { id: 'hypercar', file: 'hypercar_valkiria.glb', label: 'Valkiria GT' },
      { id: 'convoy', file: 'boss_convoy.glb', label: 'Convoy Acorazado' },
    ];

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      onProgress({ percent: Math.round(5 + (i / vehicles.length) * 25), label: `Exportando auto 3D: ${v.label}...` });
      const paint = getPaintById('solar');
      const livery: CarLivery =
        v.id === 'convoy'
          ? { primary: 0x1c1917, accent: 0xb91c1c, trim: 0xf59e0b, flame: 0xff5a1f }
          : { primary: paint.primary, accent: paint.accent, trim: paint.trim, flame: paint.flame };

      const rig = buildCombatCar(
        livery,
        textures.contactShadow,
        textures.headlightBeam,
        v.id,
        {
          carbonAlbedo: textures.carbonAlbedo,
          carbonNormal: textures.carbonNormal,
          tireTreadNormal: textures.tireTreadNormal,
        },
        { spoiler: 'gt', neonColor: null },
      );

      // Strip additive/billboard helper quads so Roblox imports pure solid geometry
      rig.shadowMesh.removeFromParent();
      rig.underglowMesh.removeFromParent();
      rig.shieldDome.removeFromParent();
      rig.headlightBeams.forEach((b) => b.removeFromParent());
      rig.nitroFlames.forEach((n) => n.removeFromParent());

      rig.root.name = `Auto_${v.id}`;
      rig.chassis.name = 'Chasis';
      rig.turret.name = 'Torreta';
      if (rig.spoilerGroup) rig.spoilerGroup.name = 'Aleron';
      rig.wheelPivots.forEach((wp, idx) => {
        wp.name = `Rueda_${idx + 1}`;
      });

      const glbBuffer = (await exporter.parseAsync(rig.root, { binary: true })) as ArrayBuffer;
      entries.push({ name: `autos/${v.file}`, data: new Uint8Array(glbBuffer) });
      rig.dispose();
    }

    // 2. Tracks / Maps (.glb)
    const mapConfigs: Array<{ trackId: TrackId; openWorld: boolean; file: string; label: string }> = [
      { trackId: 'canyon', openWorld: false, file: 'canon.glb', label: 'Mapa Cañón' },
      { trackId: 'night', openWorld: false, file: 'nocturno.glb', label: 'Mapa Nocturno' },
      { trackId: 'coast', openWorld: false, file: 'costa.glb', label: 'Mapa Costa' },
      { trackId: 'canyon', openWorld: true, file: 'mundo_abierto.glb', label: 'Mundo Abierto' },
    ];
    const waypointsByTrack: Record<string, Array<{ x: number; z: number }>> = {};

    for (let i = 0; i < mapConfigs.length; i++) {
      const mc = mapConfigs[i];
      onProgress({ percent: Math.round(32 + (i / mapConfigs.length) * 28), label: `Exportando ${mc.label} (.glb)...` });
      const tempScene = new THREE.Scene();
      const built = buildWorldTrack(tempScene, textures, mc.trackId, 'clear', mc.openWorld, true);

      if (!mc.openWorld) {
        const pts: Array<{ x: number; z: number }> = [];
        for (let s = 0; s < built.samples.length; s += 16) {
          pts.push({ x: built.samples[s].x, z: built.samples[s].z });
        }
        waypointsByTrack[mc.trackId] = pts;
      }

      const exportGroup = expandGroupForRoblox(built.group);
      exportGroup.name = mc.file.replace('.glb', '');
      const glbBuffer = (await exporter.parseAsync(exportGroup, { binary: true })) as ArrayBuffer;
      entries.push({ name: `mapas/${mc.file}`, data: new Uint8Array(glbBuffer) });
      built.dispose();
    }

    // 3. PBR Textures (.png)
    onProgress({ percent: 64, label: 'Extrayendo texturas PBR (.png)...' });
    const canvasTexs: Array<[string, THREE.CanvasTexture]> = [
      ['asfalto_color.png', textures.asphaltAlbedo],
      ['asfalto_roughness.png', textures.asphaltRoughness],
      ['fibra_carbono_color.png', textures.carbonAlbedo],
      ['arena_color.png', textures.sandAlbedo],
      ['roca_color.png', textures.rockAlbedo],
      ['costa_color.png', textures.coastAlbedo],
      ['concreto_color.png', textures.concreteAlbedo],
      ['metal_color.png', textures.metalAlbedo],
      ['metal_bump.png', textures.metalBump],
      ['barril_color.png', textures.barrelAlbedo],
      ['boost_pad.png', textures.boostPadAlbedo],
      ['rampa_color.png', rampTex],
      ['ventanas_emisivo.png', textures.windowEmissive],
      ['banner_meta.png', textures.bannerAlbedo],
      ['humo_particula.png', textures.smokeSprite],
      ['fuego_particula.png', textures.fireSprite],
      ['chispa_particula.png', textures.sparkSprite],
      ['haz_faro.png', textures.headlightBeam],
    ];
    for (const [name, tex] of canvasTexs) {
      if (tex.image instanceof HTMLCanvasElement) {
        entries.push({ name: `texturas/${name}`, data: await canvasToPngBytes(tex.image) });
      }
    }

    const normalTexs: Array<[string, THREE.DataTexture]> = [
      ['asfalto_normal.png', textures.asphaltNormal],
      ['fibra_carbono_normal.png', textures.carbonNormal],
      ['llanta_normal.png', textures.tireTreadNormal],
      ['arena_normal.png', textures.sandNormal],
      ['roca_normal.png', textures.rockNormal],
      ['costa_normal.png', textures.coastNormal],
      ['concreto_normal.png', textures.concreteNormal],
    ];
    for (const [name, tex] of normalTexs) {
      entries.push({ name: `texturas/${name}`, data: await dataTextureToPngBytes(tex) });
    }

    // 4. Sounds & Rock Radio (.wav)
    const wavEntries = await renderSoundWavs((label) => onProgress({ percent: 78, label }));
    entries.push(...wavEntries);

    // 5. Luau Scripts & Guide
    onProgress({ percent: 94, label: 'Empaquetando scripts Luau y guía...' });
    entries.push(...buildLuauScripts(waypointsByTrack));

    // 6. Build ZIP & Download
    onProgress({ percent: 98, label: 'Comprimiendo AsfaltoRojo_Roblox_Kit.zip...' });
    const zipBlob = buildZip(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'AsfaltoRojo_Roblox_Kit.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    onProgress({ percent: 100, label: '¡Paquete Roblox descargado!' });
  } finally {
    rampTex.dispose();
    textures.dispose();
  }
}
