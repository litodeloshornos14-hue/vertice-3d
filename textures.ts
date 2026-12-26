import * as THREE from 'three';

export interface RacingTextures {
  asphaltAlbedo: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sandAlbedo: THREE.CanvasTexture;
  sandNormal: THREE.DataTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.DataTexture;
  metalAlbedo: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  windowEmissive: THREE.CanvasTexture;
  bannerAlbedo: THREE.CanvasTexture;
  barrelAlbedo: THREE.CanvasTexture;
  boostPadAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  fireSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  headlightBeam: THREE.CanvasTexture;
  lightPool: THREE.CanvasTexture;
  carbonAlbedo: THREE.CanvasTexture;
  carbonNormal: THREE.DataTexture;
  tireTreadNormal: THREE.DataTexture;
  coastAlbedo: THREE.CanvasTexture;
  coastNormal: THREE.DataTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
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

function makeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/** Converts a grayscale height canvas into a linear tangent-space normal map via Sobel filter. */
function heightCanvasToNormal(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX: number,
  repeatY: number,
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createSoftSmokeSprite(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);
  const lobes = [
    { x: 64, y: 64, r: 44, a: 0.55 },
    { x: 46, y: 58, r: 32, a: 0.42 },
    { x: 82, y: 56, r: 30, a: 0.38 },
    { x: 58, y: 44, r: 28, a: 0.35 },
    { x: 74, y: 78, r: 30, a: 0.32 },
  ];
  lobes.forEach((l) => {
    const g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(255,255,255,${l.a})`);
    g.addColorStop(0.5, `rgba(235,235,235,${l.a * 0.5})`);
    g.addColorStop(1, 'rgba(220,220,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFireSprite(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.22, 'rgba(255,220,110,0.96)');
  g.addColorStop(0.5, 'rgba(255,115,30,0.72)');
  g.addColorStop(0.78, 'rgba(180,35,10,0.28)');
  g.addColorStop(1, 'rgba(40,5,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkSprite(): THREE.CanvasTexture {
  const w = 128;
  const h = 32;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 1, w * 0.5, h * 0.5, w * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,215,120,0.85)');
  g.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.save();
  ctx.translate(0, h * 0.35);
  ctx.scale(1, 0.3);
  ctx.fillStyle = g;
  ctx.fillRect(0, -h * 1.2, w, h * 3.4);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(255,244,210,0.52)');
  grad.addColorStop(0.42, 'rgba(255,232,180,0.22)');
  grad.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h);
  ctx.lineTo(w * 0.58, h);
  ctx.lineTo(w * 0.98, 0);
  ctx.lineTo(w * 0.02, 0);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLightPoolTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRacingTextures(maxAnisotropy: number): RacingTextures {
  const rng = mulberry32(9021);

  // 1. High-Res Scorched Asphalt Track (1024x1024) with Albedo, Normal & Roughness puddles
  const aw = 1024;
  const ah = 1024;
  const aAlb = document.createElement('canvas');
  const aHgt = document.createElement('canvas');
  const aRgh = document.createElement('canvas');
  aAlb.width = aHgt.width = aRgh.width = aw;
  aAlb.height = aHgt.height = aRgh.height = ah;
  const ac = aAlb.getContext('2d')!;
  const ahc = aHgt.getContext('2d')!;
  const ar = aRgh.getContext('2d')!;

  ac.fillStyle = '#23252b';
  ac.fillRect(0, 0, aw, ah);
  ahc.fillStyle = '#808080';
  ahc.fillRect(0, 0, aw, ah);
  ar.fillStyle = '#c4c4c4';
  ar.fillRect(0, 0, aw, ah);

  // Subtle asphalt patching / variation bands
  for (let i = 0; i < 16; i++) {
    const py = rng() * ah;
    const ph = 40 + rng() * 140;
    const px = 80 + rng() * (aw - 260);
    const pw = 60 + rng() * 200;
    ac.fillStyle = rng() > 0.5 ? 'rgba(54,58,66,0.22)' : 'rgba(18,20,24,0.25)';
    ac.fillRect(px, py, pw, ph);
    ar.fillStyle = rng() > 0.5 ? 'rgba(155,155,155,0.25)' : 'rgba(215,215,215,0.22)';
    ar.fillRect(px, py, pw, ph);
  }

  // Realistic organic rainwater puddles (very dark roughness = glossy mirror patches)
  for (let i = 0; i < 14; i++) {
    const px = 150 + rng() * (aw - 300);
    const py = rng() * ah;
    const rx = 55 + rng() * 95;
    const ry = 85 + rng() * 145;
    const pg = ar.createRadialGradient(px, py, rx * 0.15, px, py, Math.max(rx, ry));
    pg.addColorStop(0, 'rgba(18,18,18,0.88)');
    pg.addColorStop(0.6, 'rgba(34,34,34,0.55)');
    pg.addColorStop(1, 'rgba(180,180,180,0)');
    ar.save();
    ar.translate(px, py);
    ar.scale(1, ry / rx);
    ar.fillStyle = pg;
    ar.beginPath();
    ar.arc(0, 0, rx, 0, Math.PI * 2);
    ar.fill();
    ar.restore();
    // Slight darkening of wet asphalt albedo
    ac.save();
    ac.translate(px, py);
    ac.scale(1, ry / rx);
    const ag = ac.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    ag.addColorStop(0, 'rgba(6,8,12,0.26)');
    ag.addColorStop(1, 'rgba(6,8,12,0)');
    ac.fillStyle = ag;
    ac.beginPath();
    ac.arc(0, 0, rx, 0, Math.PI * 2);
    ac.fill();
    ac.restore();
  }

  // Tar cracks
  ac.strokeStyle = 'rgba(10,11,14,0.65)';
  ahc.strokeStyle = 'rgba(30,30,30,0.8)';
  for (let i = 0; i < 18; i++) {
    let cx = 120 + rng() * (aw - 240);
    let cy = rng() * ah;
    ac.lineWidth = 1.5 + rng() * 2;
    ahc.lineWidth = 2;
    ac.beginPath();
    ahc.beginPath();
    ac.moveTo(cx, cy);
    ahc.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rng() - 0.5) * 44;
      cy += 18 + rng() * 32;
      ac.lineTo(cx, cy);
      ahc.lineTo(cx, cy);
    }
    ac.stroke();
    ahc.stroke();
  }

  // Dusty shoulders blending into the asphalt
  const shoulderL = ac.createLinearGradient(0, 0, 148, 0);
  shoulderL.addColorStop(0, '#855136');
  shoulderL.addColorStop(0.5, '#47362e');
  shoulderL.addColorStop(1, 'rgba(35,37,43,0)');
  ac.fillStyle = shoulderL;
  ac.fillRect(0, 0, 148, ah);

  const shoulderR = ac.createLinearGradient(aw, 0, aw - 148, 0);
  shoulderR.addColorStop(0, '#855136');
  shoulderR.addColorStop(0.5, '#47362e');
  shoulderR.addColorStop(1, 'rgba(35,37,43,0)');
  ac.fillStyle = shoulderR;
  ac.fillRect(aw - 148, 0, 148, ah);

  // Dark tire racing grooves + smoother rubber specular
  [290, 400, 624, 734].forEach((x) => {
    const lg = ac.createLinearGradient(x - 46, 0, x + 46, 0);
    lg.addColorStop(0, 'rgba(10,11,14,0)');
    lg.addColorStop(0.5, 'rgba(10,11,14,0.42)');
    lg.addColorStop(1, 'rgba(10,11,14,0)');
    ac.fillStyle = lg;
    ac.fillRect(x - 46, 0, 92, ah);

    const rg = ar.createLinearGradient(x - 42, 0, x + 42, 0);
    rg.addColorStop(0, 'rgba(100,100,100,0)');
    rg.addColorStop(0.5, 'rgba(92,92,92,0.55)');
    rg.addColorStop(1, 'rgba(100,100,100,0)');
    ar.fillStyle = rg;
    ar.fillRect(x - 42, 0, 84, ah);
  });

  // High-frequency aggregate grit
  for (let i = 0; i < 24000; i++) {
    const x = rng() * aw;
    const y = rng() * ah;
    const sz = 1 + rng() * 2.5;
    const bright = rng() > 0.5;
    ac.fillStyle = bright
      ? `rgba(218,204,188,${0.04 + rng() * 0.05})`
      : `rgba(8,9,12,${0.08 + rng() * 0.11})`;
    ac.fillRect(x, y, sz, sz);
    ahc.fillStyle = bright ? 'rgba(205,205,205,0.28)' : 'rgba(55,55,55,0.28)';
    ahc.fillRect(x, y, sz, sz);
  }

  // Painted red/ivory rumble curbs with height relief
  const curbBlocks = 8;
  const bh = ah / curbBlocks;
  for (let i = 0; i < curbBlocks; i++) {
    ac.fillStyle = i % 2 === 0 ? '#c43a2b' : '#ebe2d5';
    ac.fillRect(20, i * bh, 42, bh);
    ac.fillRect(aw - 62, i * bh, 42, bh);
    ahc.fillStyle = i % 2 === 0 ? '#b8b8b8' : '#ededed';
    ahc.fillRect(20, i * bh, 42, bh);
    ahc.fillRect(aw - 62, i * bh, 42, bh);
  }
  // Scuff noise on curbs
  for (let i = 0; i < 650; i++) {
    const side = rng() > 0.5 ? 20 : aw - 62;
    ac.fillStyle = 'rgba(24,22,20,0.32)';
    ac.fillRect(side + rng() * 42, rng() * ah, 4 + rng() * 14, 1.5 + rng() * 2);
  }

  // Edge lines + dashed amber centerline
  ac.fillStyle = 'rgba(240, 234, 222, 0.85)';
  ac.fillRect(82, 0, 12, ah);
  ac.fillRect(aw - 94, 0, 12, ah);
  ac.fillStyle = '#f0a22e';
  for (let i = 0; i < 4; i++) {
    ac.fillRect(aw / 2 - 9, i * 256 + 34, 18, 148);
  }

  // 2. Sculpted Desert Sand Ground (1024x1024)
  const sAlb = document.createElement('canvas');
  const sHgt = document.createElement('canvas');
  sAlb.width = sHgt.width = 1024;
  sAlb.height = sHgt.height = 1024;
  const sc = sAlb.getContext('2d')!;
  const shc = sHgt.getContext('2d')!;
  sc.fillStyle = '#925435';
  sc.fillRect(0, 0, 1024, 1024);
  shc.fillStyle = '#808080';
  shc.fillRect(0, 0, 1024, 1024);

  for (let y = 0; y < 1024; y += 6) {
    const wv = Math.sin((y / 1024) * Math.PI * 24) * 0.5 + 0.5;
    sc.fillStyle = `rgba(212,138,86,${0.05 + wv * 0.1})`;
    sc.fillRect(0, y, 1024, 4);
    shc.fillStyle = `rgba(${Math.round(90 + wv * 110)},${Math.round(90 + wv * 110)},${Math.round(90 + wv * 110)},0.45)`;
    shc.fillRect(0, y, 1024, 4);
  }
  for (let i = 0; i < 16000; i++) {
    const x = rng() * 1024;
    const y = rng() * 1024;
    const r = 1 + rng() * 3.2;
    const hi = rng() > 0.5;
    sc.fillStyle = hi ? 'rgba(232,168,118,0.08)' : 'rgba(58,26,14,0.12)';
    sc.fillRect(x, y, r, r);
    shc.fillStyle = hi ? 'rgba(180,180,180,0.22)' : 'rgba(75,75,75,0.22)';
    shc.fillRect(x, y, r, r);
  }

  // 3. Stratified Canyon Sandstone (1024x1024)
  const rAlb = document.createElement('canvas');
  const rHgt = document.createElement('canvas');
  rAlb.width = rHgt.width = 1024;
  rAlb.height = rHgt.height = 1024;
  const rc = rAlb.getContext('2d')!;
  const rhc = rHgt.getContext('2d')!;
  const strata = ['#683120', '#8d432b', '#b0613d', '#4f2418', '#7b3c27', '#c2744a'];
  let sy = 0;
  while (sy < 1024) {
    const h = 18 + Math.floor(rng() * 48);
    rc.fillStyle = strata[Math.floor(rng() * strata.length)];
    rc.fillRect(0, sy, 1024, h);
    const v = 70 + Math.floor(rng() * 125);
    rhc.fillStyle = `rgb(${v},${v},${v})`;
    rhc.fillRect(0, sy, 1024, h);
    sy += h;
  }
  for (let i = 0; i < 4500; i++) {
    const rx = rng() * 1024;
    const ry = rng() * 1024;
    const rw = 4 + rng() * 28;
    const rh = 1 + rng() * 4;
    rc.fillStyle = rng() > 0.5 ? 'rgba(255,218,176,0.08)' : 'rgba(22,8,4,0.16)';
    rc.fillRect(rx, ry, rw, rh);
    rhc.fillStyle = rng() > 0.5 ? 'rgba(215,215,215,0.28)' : 'rgba(40,40,40,0.32)';
    rhc.fillRect(rx, ry, rw, rh);
  }

  // 4. Corrugated Shipping Container / Industrial Metal
  const mAlb = document.createElement('canvas');
  const mBmp = document.createElement('canvas');
  mAlb.width = mBmp.width = 256;
  mAlb.height = mBmp.height = 256;
  const mc = mAlb.getContext('2d')!;
  const mb = mBmp.getContext('2d')!;
  mc.fillStyle = '#d8dce2';
  mc.fillRect(0, 0, 256, 256);
  mb.fillStyle = '#808080';
  mb.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    mc.fillStyle = 'rgba(255,255,255,0.12)';
    mc.fillRect(x, 0, 6, 256);
    mc.fillStyle = 'rgba(0,0,0,0.18)';
    mc.fillRect(x + 8, 0, 6, 256);
    mb.fillStyle = '#d0d0d0';
    mb.fillRect(x, 0, 7, 256);
    mb.fillStyle = '#383838';
    mb.fillRect(x + 8, 0, 7, 256);
  }
  mc.strokeStyle = 'rgba(0,0,0,0.3)';
  mc.lineWidth = 6;
  mc.strokeRect(3, 3, 250, 250);

  // 5. Night Skyscraper Lit Windows Emissive Grid
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 256;
  wCanvas.height = 512;
  const wc = wCanvas.getContext('2d')!;
  wc.fillStyle = '#070a12';
  wc.fillRect(0, 0, 256, 512);
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 12; col++) {
      const lit = rng();
      if (lit > 0.34) {
        const hue = lit > 0.86 ? '#38bdf8' : lit > 0.72 ? '#ffaa44' : '#f4ecd8';
        wc.fillStyle = hue;
        wc.fillRect(10 + col * 20, 8 + row * 16, 13, 9);
      }
    }
  }

  // 6. Start / Finish Checkered Banner
  const bnCanvas = document.createElement('canvas');
  bnCanvas.width = 1024;
  bnCanvas.height = 256;
  const bn = bnCanvas.getContext('2d')!;
  bn.fillStyle = '#12151b';
  bn.fillRect(0, 0, 1024, 256);
  const sq = 48;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 22; c++) {
      if ((r + c) % 2 === 0 && (c < 4 || c > 17)) {
        bn.fillStyle = '#f4efe6';
        bn.fillRect(c * sq, r * sq, sq, sq);
      }
    }
  }
  bn.fillStyle = '#f59e0b';
  bn.fillRect(180, 20, 664, 10);
  bn.fillRect(180, 226, 664, 10);
  bn.fillStyle = '#f4efe6';
  bn.font = '800 108px "Barlow Condensed", sans-serif';
  bn.textAlign = 'center';
  bn.textBaseline = 'middle';
  bn.fillText('ASFALTO ROJO', 512, 132);

  // 7. Explosive Hazard Barrel
  const brCanvas = document.createElement('canvas');
  brCanvas.width = 256;
  brCanvas.height = 512;
  const br = brCanvas.getContext('2d')!;
  br.fillStyle = '#ba251d';
  br.fillRect(0, 0, 256, 512);
  br.fillStyle = '#f59e0b';
  br.fillRect(0, 192, 256, 128);
  br.fillStyle = '#18100e';
  for (let x = -128; x < 384; x += 64) {
    br.beginPath();
    br.moveTo(x, 192);
    br.lineTo(x + 32, 192);
    br.lineTo(x + 96, 320);
    br.lineTo(x + 64, 320);
    br.closePath();
    br.fill();
  }
  br.fillStyle = '#331210';
  br.fillRect(0, 104, 256, 20);
  br.fillRect(0, 388, 256, 20);

  // 8. Boost Pad Chevron Texture
  const bpCanvas = document.createElement('canvas');
  bpCanvas.width = 256;
  bpCanvas.height = 256;
  const bp = bpCanvas.getContext('2d')!;
  bp.fillStyle = '#09131e';
  bp.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3; i++) {
    const oy = 26 + i * 74;
    bp.strokeStyle = i === 0 ? '#fef08a' : '#f59e0b';
    bp.lineWidth = 24;
    bp.lineCap = 'round';
    bp.lineJoin = 'round';
    bp.beginPath();
    bp.moveTo(34, oy + 54);
    bp.lineTo(128, oy);
    bp.lineTo(222, oy + 54);
    bp.stroke();
  }

  // 9. Ground Contact Shadow
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 256;
  csCanvas.height = 256;
  const cs = csCanvas.getContext('2d')!;
  const cg = cs.createRadialGradient(128, 128, 16, 128, 128, 118);
  cg.addColorStop(0, 'rgba(4, 3, 2, 0.88)');
  cg.addColorStop(0.55, 'rgba(4, 3, 2, 0.45)');
  cg.addColorStop(1, 'rgba(4, 3, 2, 0)');
  cs.fillStyle = cg;
  cs.fillRect(0, 0, 256, 256);

  // 10. Diagonal Twill Carbon Fiber Weave (256x256)
  const cfAlb = document.createElement('canvas');
  const cfHgt = document.createElement('canvas');
  cfAlb.width = cfHgt.width = 256;
  cfAlb.height = cfHgt.height = 256;
  const cfc = cfAlb.getContext('2d')!;
  const cfh = cfHgt.getContext('2d')!;
  cfc.fillStyle = '#14171d';
  cfc.fillRect(0, 0, 256, 256);
  cfh.fillStyle = '#707070';
  cfh.fillRect(0, 0, 256, 256);
  const cell = 8;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 4;
      const lit = phase < 2;
      const grad = cfc.createLinearGradient(x, y, x + cell, y + cell);
      grad.addColorStop(0, lit ? '#2b303a' : '#111419');
      grad.addColorStop(0.5, lit ? '#3d4452' : '#1c2028');
      grad.addColorStop(1, lit ? '#1a1e25' : '#0f1217');
      cfc.fillStyle = grad;
      cfc.fillRect(x, y, cell, cell);
      cfh.fillStyle = lit ? '#d2d2d2' : '#4a4a4a';
      cfh.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }

  // 11. Directional V-Groove Performance Tire Tread Height (256x256)
  const ttHgt = document.createElement('canvas');
  ttHgt.width = 256;
  ttHgt.height = 256;
  const tth = ttHgt.getContext('2d')!;
  tth.fillStyle = '#e0e0e0';
  tth.fillRect(0, 0, 256, 256);
  // Central circumferential channels
  tth.fillStyle = '#202020';
  [54, 118, 138, 202].forEach((gx) => tth.fillRect(gx, 0, 12, 256));
  // Angled water-evacuation sipes
  tth.strokeStyle = '#282828';
  tth.lineWidth = 10;
  for (let y = -64; y < 320; y += 32) {
    tth.beginPath();
    tth.moveTo(0, y + 26);
    tth.lineTo(120, y);
    tth.lineTo(256, y + 26);
    tth.stroke();
  }

  // 12. Coastal Limestone & Mediterranean Grass Ground (512x512)
  const coAlb = document.createElement('canvas');
  const coHgt = document.createElement('canvas');
  coAlb.width = coHgt.width = 512;
  coAlb.height = coHgt.height = 512;
  const coc = coAlb.getContext('2d')!;
  const coh = coHgt.getContext('2d')!;
  coc.fillStyle = '#9c9273';
  coc.fillRect(0, 0, 512, 512);
  coh.fillStyle = '#808080';
  coh.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 65; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const rad = 18 + rng() * 58;
    const isGrass = rng() > 0.38;
    const g = coc.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, isGrass ? 'rgba(84,108,58,0.55)' : 'rgba(186,168,132,0.5)');
    g.addColorStop(1, 'rgba(120,115,90,0)');
    coc.fillStyle = g;
    coc.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 12000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const sz = 1 + rng() * 2.5;
    coc.fillStyle = rng() > 0.5 ? 'rgba(218,210,180,0.09)' : 'rgba(42,56,30,0.12)';
    coc.fillRect(x, y, sz, sz);
    coh.fillStyle = rng() > 0.5 ? 'rgba(195,195,195,0.28)' : 'rgba(55,55,55,0.28)';
    coh.fillRect(x, y, sz, sz);
  }

  // 13. Weathered Architectural Concrete (256x256)
  const cnAlb = document.createElement('canvas');
  const cnHgt = document.createElement('canvas');
  cnAlb.width = cnHgt.width = 256;
  cnAlb.height = cnHgt.height = 256;
  const cnc = cnAlb.getContext('2d')!;
  const cnh = cnHgt.getContext('2d')!;
  cnc.fillStyle = '#737880';
  cnc.fillRect(0, 0, 256, 256);
  cnh.fillStyle = '#828282';
  cnh.fillRect(0, 0, 256, 256);
  // Formwork panel seams
  cnc.strokeStyle = 'rgba(28,32,38,0.45)';
  cnc.lineWidth = 3;
  cnh.strokeStyle = '#383838';
  cnh.lineWidth = 3;
  for (let p = 0; p < 256; p += 64) {
    cnc.beginPath(); cnc.moveTo(p, 0); cnc.lineTo(p, 256); cnc.stroke();
    cnc.beginPath(); cnc.moveTo(0, p); cnc.lineTo(256, p); cnc.stroke();
    cnh.beginPath(); cnh.moveTo(p, 0); cnh.lineTo(p, 256); cnh.stroke();
    cnh.beginPath(); cnh.moveTo(0, p); cnh.lineTo(256, p); cnh.stroke();
  }
  for (let i = 0; i < 4200; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    cnc.fillStyle = rng() > 0.5 ? 'rgba(235,235,230,0.06)' : 'rgba(20,22,26,0.08)';
    cnc.fillRect(x, y, 2, 2);
    cnh.fillStyle = rng() > 0.5 ? 'rgba(180,180,180,0.22)' : 'rgba(70,70,70,0.22)';
    cnh.fillRect(x, y, 2, 2);
  }

  const asphaltAlbedo = makeTex(aAlb, true, maxAnisotropy, 1, 24);
  const asphaltNormal = heightCanvasToNormal(aHgt, 2.2, maxAnisotropy, 1, 24);
  const asphaltRoughness = makeTex(aRgh, false, maxAnisotropy, 1, 24);
  const sandAlbedo = makeTex(sAlb, true, maxAnisotropy, 28, 28);
  const sandNormal = heightCanvasToNormal(sHgt, 1.8, maxAnisotropy, 28, 28);
  const rockAlbedo = makeTex(rAlb, true, maxAnisotropy, 2, 1);
  const rockNormal = heightCanvasToNormal(rHgt, 2.6, maxAnisotropy, 2, 1);
  const metalAlbedo = makeTex(mAlb, true, maxAnisotropy, 1, 1);
  const metalBump = makeTex(mBmp, false, maxAnisotropy, 1, 1);
  const windowEmissive = makeTex(wCanvas, true, maxAnisotropy, 1, 1);
  const bannerAlbedo = makeTex(bnCanvas, true, maxAnisotropy, 1, 1, true);
  const barrelAlbedo = makeTex(brCanvas, true, maxAnisotropy, 1, 1);
  const boostPadAlbedo = makeTex(bpCanvas, true, maxAnisotropy, 1, 1, true);
  const contactShadow = makeTex(csCanvas, true, maxAnisotropy, 1, 1, true);
  const smokeSprite = createSoftSmokeSprite();
  const fireSprite = createFireSprite();
  const sparkSprite = createSparkSprite();
  const headlightBeam = createHeadlightBeamTexture();
  const lightPool = createLightPoolTexture();
  const carbonAlbedo = makeTex(cfAlb, true, maxAnisotropy, 3, 3);
  const carbonNormal = heightCanvasToNormal(cfHgt, 1.9, maxAnisotropy, 3, 3);
  const tireTreadNormal = heightCanvasToNormal(ttHgt, 2.4, maxAnisotropy, 1, 3);
  const coastAlbedo = makeTex(coAlb, true, maxAnisotropy, 26, 26);
  const coastNormal = heightCanvasToNormal(coHgt, 2.1, maxAnisotropy, 26, 26);
  const concreteAlbedo = makeTex(cnAlb, true, maxAnisotropy, 2, 1);
  const concreteNormal = heightCanvasToNormal(cnHgt, 1.6, maxAnisotropy, 2, 1);

  return {
    asphaltAlbedo,
    asphaltNormal,
    asphaltRoughness,
    sandAlbedo,
    sandNormal,
    rockAlbedo,
    rockNormal,
    metalAlbedo,
    metalBump,
    windowEmissive,
    bannerAlbedo,
    barrelAlbedo,
    boostPadAlbedo,
    contactShadow,
    smokeSprite,
    fireSprite,
    sparkSprite,
    headlightBeam,
    lightPool,
    carbonAlbedo,
    carbonNormal,
    tireTreadNormal,
    coastAlbedo,
    coastNormal,
    concreteAlbedo,
    concreteNormal,
    dispose: () => {
      asphaltAlbedo.dispose();
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      sandAlbedo.dispose();
      sandNormal.dispose();
      rockAlbedo.dispose();
      rockNormal.dispose();
      metalAlbedo.dispose();
      metalBump.dispose();
      windowEmissive.dispose();
      bannerAlbedo.dispose();
      barrelAlbedo.dispose();
      boostPadAlbedo.dispose();
      contactShadow.dispose();
      smokeSprite.dispose();
      fireSprite.dispose();
      sparkSprite.dispose();
      headlightBeam.dispose();
      lightPool.dispose();
      carbonAlbedo.dispose();
      carbonNormal.dispose();
      tireTreadNormal.dispose();
      coastAlbedo.dispose();
      coastNormal.dispose();
      concreteAlbedo.dispose();
      concreteNormal.dispose();
    },
  };
}

export function createRampTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#24272e';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#f59e0b';
  for (let i = -512; i < 1024; i += 96) {
    ctx.beginPath();
    ctx.moveTo(i, 512);
    ctx.lineTo(i + 44, 512);
    ctx.lineTo(i + 280, 0);
    ctx.lineTo(i + 236, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
