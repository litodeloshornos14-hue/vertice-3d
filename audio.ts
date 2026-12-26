// Enhanced Procedural Web Audio API Engine:
// - Master DynamicsCompressor + slow-mo/pause Low-Pass filter
// - Vehicle-specific engines (turbo inline, rumbling V8, heavy diesel) with 5-speed gears & backfire pops
// - Surface-aware drift audio (asphalt screech / sand gravel / wet rain hiss)
// - Dynamic weather/track ambient bed (rain, sandstorm wind, coastal surf) + thunder
// - Short synthesized impulse reverb for canyon/city spatial punch
// - Layered weapon, lock-on warning, and explosion synthesis
// - Reactive procedural synthwave/rock sequencer with independent mute
// - Optional throttled Spanish voice callouts via Web Speech API

import { TrackId, VehicleId, WeatherId } from './types';

class RacingSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;

  private muted = false;
  private musicMuted = false;
  private voiceMuted = false;
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private voiceHooked = false;

  // Realistic layered combustion engine voice
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineHarm: OscillatorNode | null = null;
  private enginePulseLfo: OscillatorNode | null = null;
  private enginePulseDepth: GainNode | null = null;
  private engineChugGain: GainNode | null = null;
  private engineAirSrc: AudioBufferSourceNode | null = null;
  private engineAirFilter: BiquadFilterNode | null = null;
  private engineAirGain: GainNode | null = null;
  private engineToneFilter: BiquadFilterNode | null = null;
  private engineBodyEq: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboNoiseSrc: AudioBufferSourceNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;
  private currentVehicle: VehicleId = 'muscle';
  private lastGear = 1;
  private lastBoost = false;
  private currentGear = 1;
  private currentRpm = 0.2;
  private smoothedRpm = 0.2;

  // Drift loop
  private driftSrc: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Ambient weather/track loop
  private ambSrc: AudioBufferSourceNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambGain: GainNode | null = null;
  private currentTrack: TrackId = 'canyon';
  private currentWeather: WeatherId = 'clear';

  // Reactive music sequencer
  private musicTimer: number | null = null;
  private musicStep = 0;
  private radioTrack = 0;
  private musicIntensity = 0;
  private musicActive = false;

  // Throttles
  private lastGunAt = 0;
  private lastBumpAt = 0;
  private lastWarnAt = 0;
  private lastBackfireAt = 0;
  private lastSpokenAt = 0;

  public getGear(): number {
    return this.currentGear;
  }

  public getRpm(): number {
    return this.currentRpm;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.88, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.setEngineState(0, false, false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicMuted(muted: boolean) {
    this.musicMuted = muted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setVoiceMuted(muted: boolean) {
    this.voiceMuted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public isVoiceMuted(): boolean {
    return this.voiceMuted;
  }

  public setVehicleProfile(vehicle: VehicleId) {
    this.currentVehicle = vehicle;
    if (!this.ctx || !this.engineBodyEq || !this.enginePulseDepth) return;
    const now = this.ctx.currentTime;
    if (vehicle === 'interceptor') {
      // Smooth sporty turbo inline/V6 tone
      this.engineBodyEq.frequency.setTargetAtTime(190, now, 0.12);
      this.engineBodyEq.gain.setTargetAtTime(4.5, now, 0.12);
      this.enginePulseDepth.gain.setTargetAtTime(0.16, now, 0.12);
    } else if (vehicle === 'juggernaut') {
      // Deep heavy diesel V10 chug
      this.engineBodyEq.frequency.setTargetAtTime(92, now, 0.12);
      this.engineBodyEq.gain.setTargetAtTime(7.0, now, 0.12);
      this.enginePulseDepth.gain.setTargetAtTime(0.32, now, 0.12);
    } else {
      // Chesty American V8 rumble
      this.engineBodyEq.frequency.setTargetAtTime(128, now, 0.12);
      this.engineBodyEq.gain.setTargetAtTime(6.0, now, 0.12);
      this.enginePulseDepth.gain.setTargetAtTime(0.24, now, 0.12);
    }
  }

  public setEnvironment(trackId: TrackId, weather: WeatherId) {
    this.currentTrack = trackId;
    this.currentWeather = weather;
    if (!this.ctx || !this.reverbGain || !this.ambFilter || !this.ambGain) return;
    const now = this.ctx.currentTime;
    // Stronger echo among night skyscrapers, tighter in open desert
    this.reverbGain.gain.setTargetAtTime(trackId === 'night' ? 0.24 : trackId === 'coast' ? 0.12 : 0.16, now, 0.2);

    if (weather === 'rain') {
      this.ambFilter.type = 'bandpass';
      this.ambFilter.frequency.setTargetAtTime(1900, now, 0.3);
      this.ambFilter.Q.value = 0.7;
      this.ambGain.gain.setTargetAtTime(0.052, now, 0.4);
    } else if (weather === 'sandstorm') {
      this.ambFilter.type = 'bandpass';
      this.ambFilter.frequency.setTargetAtTime(420, now, 0.3);
      this.ambFilter.Q.value = 1.6;
      this.ambGain.gain.setTargetAtTime(0.068, now, 0.4);
    } else if (trackId === 'coast') {
      this.ambFilter.type = 'lowpass';
      this.ambFilter.frequency.setTargetAtTime(340, now, 0.3);
      this.ambGain.gain.setTargetAtTime(0.032, now, 0.4);
    } else {
      this.ambGain.gain.setTargetAtTime(0.008, now, 0.4);
    }
  }

  /** Smoothly muffles audio during pause or slow-motion takedowns. */
  public setCinematicFilter(muffled: boolean) {
    if (!this.ctx || !this.masterFilter) return;
    this.masterFilter.frequency.setTargetAtTime(muffled ? 620 : 18500, this.ctx.currentTime, 0.08);
  }

  public setMusicActive(active: boolean) {
    this.musicActive = active;
    if (active && this.ctx && this.musicTimer === null) {
      this.startMusicSequencer();
    } else if (!active && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildMasterBus();
      this.createNoiseBuffers();
      this.initLoops();
      this.setVehicleProfile(this.currentVehicle);
      this.setEnvironment(this.currentTrack, this.currentWeather);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicActive && this.musicTimer === null) {
      this.startMusicSequencer();
    }
  }

  private buildMasterBus() {
    if (!this.ctx) return;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.006;
    comp.release.value = 0.14;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 18500;
    filter.Q.value = 0.6;

    const master = this.ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.88;

    // Synthesized short impulse response reverb
    const irLen = Math.floor(this.ctx.sampleRate * 0.65);
    const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = irBuf.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.1);
      }
    }
    const rev = this.ctx.createConvolver();
    rev.buffer = irBuf;
    const revGain = this.ctx.createGain();
    revGain.gain.value = 0.16;

    filter.connect(comp);
    comp.connect(master);
    rev.connect(revGain);
    revGain.connect(master);
    master.connect(this.ctx.destination);

    this.masterFilter = filter;
    this.masterGain = master;
    this.reverbNode = rev;
    this.reverbGain = revGain;
  }

  private createWarmCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric soft saturation mimics real exhaust pressure waves
      curve[i] = Math.tanh(x * amount + 0.12 * x * x) / Math.tanh(amount);
    }
    return curve;
  }

  private createNoiseBuffers() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 2.0);
    const wBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const wd = wBuf.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this.noiseBuffer = wBuf;

    // Pink-ish noise for warmer wind, rain & exhaust air
    const pBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const pd = pBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      pd[i] = (b0 + b1 + b2 + white * 0.12) * 0.8;
    }
    this.pinkNoiseBuffer = pBuf;

    // Deep brown noise for rocket roar, diesel rumble & thunder body
    const brBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const brd = brBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.032 * white) / 1.032;
      brd[i] = Math.max(-1, Math.min(1, lastOut * 3.1));
    }
    this.brownNoiseBuffer = brBuf;
  }

  private initLoops() {
    if (!this.ctx || !this.masterFilter) return;

    // Custom organic combustion PeriodicWave (strong fundamental + warm low harmonics, zero digital fizz)
    const real = new Float32Array([0, 0.9, 0.58, 0.34, 0.22, 0.14, 0.09, 0.05, 0.03, 0.02]);
    const imag = new Float32Array([0, 0.0, 0.18, -0.08, 0.12, -0.05, 0.06, -0.03, 0.02, 0]);
    const engineWave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();

    osc1.setPeriodicWave(engineWave);
    osc2.setPeriodicWave(engineWave);
    harm.type = 'triangle';
    sub.type = 'sine';

    osc1.frequency.value = 48;
    osc2.frequency.value = 96;
    harm.frequency.value = 72;
    sub.frequency.value = 24;

    const g1 = this.ctx.createGain(); g1.gain.value = 0.52;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.26;
    const gh = this.ctx.createGain(); gh.gain.value = 0.18;
    const gs = this.ctx.createGain(); gs.gain.value = 0.44;

    // Amplitude-modulated cylinder firing chug (NO siren pitch wobble!)
    const chugGain = this.ctx.createGain();
    chugGain.gain.value = 0.78;
    const pulseLfo = this.ctx.createOscillator();
    pulseLfo.type = 'sine';
    pulseLfo.frequency.value = 18;
    const pulseDepth = this.ctx.createGain();
    pulseDepth.gain.value = 0.24;
    pulseLfo.connect(pulseDepth);
    pulseDepth.connect(chugGain.gain);

    // Exhaust manifold soft-clip saturation
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.createWarmCurve(2.4);
    shaper.oversample = '2x';

    // Muffler body EQ + smooth rolloff filter
    const bodyEq = this.ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.value = 128;
    bodyEq.Q.value = 1.1;
    bodyEq.gain.value = 6.0;

    const toneFilter = this.ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 340;
    toneFilter.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;

    osc1.connect(g1); g1.connect(chugGain);
    osc2.connect(g2); g2.connect(chugGain);
    harm.connect(gh); gh.connect(chugGain);
    sub.connect(gs); gs.connect(shaper);

    // Filtered exhaust/intake air turbulence noise (essential for realism!)
    if (this.brownNoiseBuffer) {
      const airSrc = this.ctx.createBufferSource();
      airSrc.buffer = this.brownNoiseBuffer;
      airSrc.loop = true;
      const airFilter = this.ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 240;
      airFilter.Q.value = 0.75;
      const airGain = this.ctx.createGain();
      airGain.gain.value = 0.42;
      airSrc.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(chugGain);
      airSrc.start();
      this.engineAirSrc = airSrc;
      this.engineAirFilter = airFilter;
      this.engineAirGain = airGain;
    }

    chugGain.connect(shaper);
    shaper.connect(bodyEq);
    bodyEq.connect(toneFilter);
    toneFilter.connect(gain);
    gain.connect(this.masterFilter);
    // Tiny spatial send so engine sits naturally inside canyon/city acoustics
    if (this.reverbNode) {
      const eRev = this.ctx.createGain();
      eRev.gain.value = 0.25;
      gain.connect(eRev);
      eRev.connect(this.reverbNode);
    }

    osc1.start();
    osc2.start();
    harm.start();
    sub.start();
    pulseLfo.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineHarm = harm;
    this.engineSub = sub;
    this.enginePulseLfo = pulseLfo;
    this.enginePulseDepth = pulseDepth;
    this.engineChugGain = chugGain;
    this.engineBodyEq = bodyEq;
    this.engineToneFilter = toneFilter;
    this.engineGain = gain;

    // Realistic soft air-intake turbo whoosh (pink noise, zero mosquito sine whine)
    if (this.pinkNoiseBuffer) {
      const tSrc = this.ctx.createBufferSource();
      tSrc.buffer = this.pinkNoiseBuffer;
      tSrc.loop = true;
      const tFilter = this.ctx.createBiquadFilter();
      tFilter.type = 'bandpass';
      tFilter.frequency.value = 1800;
      tFilter.Q.value = 1.9;
      const tGain = this.ctx.createGain();
      tGain.gain.value = 0.0001;
      tSrc.connect(tFilter);
      tFilter.connect(tGain);
      tGain.connect(this.masterFilter);
      tSrc.start();
      this.turboNoiseSrc = tSrc;
      this.turboFilter = tFilter;
      this.turboGain = tGain;
    }

    if (this.noiseBuffer) {
      const driftSrc = this.ctx.createBufferSource();
      driftSrc.buffer = this.noiseBuffer;
      driftSrc.loop = true;
      const dFilter = this.ctx.createBiquadFilter();
      dFilter.type = 'bandpass';
      dFilter.frequency.value = 1400;
      dFilter.Q.value = 3.0;
      const dGain = this.ctx.createGain();
      dGain.gain.value = 0.0001;
      driftSrc.connect(dFilter);
      dFilter.connect(dGain);
      dGain.connect(this.masterFilter);
      driftSrc.start();
      this.driftSrc = driftSrc;
      this.driftFilter = dFilter;
      this.driftGain = dGain;
    }

    if (this.pinkNoiseBuffer) {
      const ambSrc = this.ctx.createBufferSource();
      ambSrc.buffer = this.pinkNoiseBuffer;
      ambSrc.loop = true;
      const aFilter = this.ctx.createBiquadFilter();
      aFilter.type = 'lowpass';
      aFilter.frequency.value = 420;
      const aGain = this.ctx.createGain();
      aGain.gain.value = 0.008;
      ambSrc.connect(aFilter);
      aFilter.connect(aGain);
      aGain.connect(this.masterFilter);
      ambSrc.start();
      this.ambSrc = ambSrc;
      this.ambFilter = aFilter;
      this.ambGain = aGain;
    }
  }

  public setEngineState(speedRatio: number, boosting: boolean, drifting: boolean) {
    if (
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineHarm ||
      !this.engineSub ||
      !this.enginePulseLfo ||
      !this.engineToneFilter ||
      !this.engineGain
    ) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    this.musicIntensity = clamped;

    if (this.muted || this.ctx.state !== 'running' || speedRatio <= 0.001) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.09);
      if (this.turboGain) this.turboGain.gain.setTargetAtTime(0.0001, now, 0.08);
      if (this.driftGain) this.driftGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.currentGear = 1;
      this.currentRpm = 0.14;
      this.smoothedRpm = 0.14;
      this.lastBoost = false;
      return;
    }

    // 5-speed automatic transmission curve
    const thresholds = [0, 0.24, 0.48, 0.72, 0.96, 1.6];
    let gear = 1;
    for (let g = 1; g <= 5; g++) {
      if (clamped >= thresholds[g - 1]) gear = g;
    }
    const gStart = thresholds[gear - 1];
    const gEnd = thresholds[gear];
    const gearPos = Math.max(0, Math.min(1, (clamped - gStart) / (gEnd - gStart)));
    const targetRpm = Math.min(1, 0.22 + gearPos * 0.72 + (boosting ? 0.12 : 0));
    this.smoothedRpm += (targetRpm - this.smoothedRpm) * 0.22;
    const rpm = this.smoothedRpm;

    // Realistic gear-change exhaust burble + turbo blow-off valve hiss
    if (gear > this.lastGear && clamped > 0.25) {
      this.playBackfire(0.7);
      if (this.currentVehicle === 'interceptor' || boosting) this.playBlowOff();
    } else if (boosting && !this.lastBoost) {
      this.playBackfire(1.0);
    } else if (!boosting && this.lastBoost) {
      this.playBlowOff();
    }
    this.lastGear = gear;
    this.lastBoost = boosting;
    this.currentGear = gear;
    this.currentRpm = targetRpm;

    // Vehicle-specific firing frequencies (deep and grounded, never buzzy)
    let base: number;
    let harmRatio: number;
    let chugHz: number;
    if (this.currentVehicle === 'interceptor') {
      base = 52 + rpm * 98 + (boosting ? 22 : 0);
      harmRatio = 1.5; // sporty V6 fifth
      chugHz = 18 + rpm * 34;
    } else if (this.currentVehicle === 'juggernaut') {
      base = 26 + rpm * 46 + (boosting ? 10 : 0);
      harmRatio = 1.33; // heavy diesel growl
      chugHz = 9 + rpm * 20;
    } else {
      base = 34 + rpm * 72 + (boosting ? 16 : 0);
      harmRatio = 1.498; // V8 exhaust harmonic
      chugHz = 12 + rpm * 28;
    }

    this.engineOsc1.frequency.setTargetAtTime(base, now, 0.045);
    this.engineOsc2.frequency.setTargetAtTime(base * 2.008, now, 0.045);
    this.engineHarm.frequency.setTargetAtTime(base * harmRatio, now, 0.045);
    this.engineSub.frequency.setTargetAtTime(Math.max(22, base * 0.5), now, 0.045);
    this.enginePulseLfo.frequency.setTargetAtTime(chugHz, now, 0.05);

    if (this.engineAirFilter && this.engineAirGain) {
      this.engineAirFilter.frequency.setTargetAtTime(190 + rpm * 740 + (boosting ? 320 : 0), now, 0.06);
      this.engineAirGain.gain.setTargetAtTime(boosting ? 0.58 : 0.28 + rpm * 0.26, now, 0.06);
    }

    // Keep lowpass warm so zero harsh digital upper harmonics escape
    this.engineToneFilter.frequency.setTargetAtTime(
      (this.currentVehicle === 'juggernaut' ? 210 : 280) + rpm * 640 + (boosting ? 360 : 0),
      now,
      0.06,
    );
    this.engineGain.gain.setTargetAtTime(boosting ? 0.145 : 0.072 + rpm * 0.058, now, 0.065);

    if (this.turboFilter && this.turboGain) {
      const airOn = boosting || (this.currentVehicle === 'interceptor' && rpm > 0.55);
      this.turboFilter.frequency.setTargetAtTime(1400 + rpm * 1650 + (boosting ? 450 : 0), now, 0.07);
      this.turboGain.gain.setTargetAtTime(airOn ? (boosting ? 0.036 : 0.012) : 0.0001, now, 0.08);
    }

    if (this.driftGain && this.driftFilter) {
      if (this.currentWeather === 'rain') {
        this.driftFilter.frequency.value = 2100;
        this.driftFilter.Q.value = 1.4;
      } else if (this.currentTrack === 'canyon') {
        this.driftFilter.frequency.value = 980;
        this.driftFilter.Q.value = 1.8;
      } else {
        this.driftFilter.frequency.value = 1550;
        this.driftFilter.Q.value = 3.2;
      }
      this.driftGain.gain.setTargetAtTime(drifting && clamped > 0.22 ? 0.044 : 0.0001, now, 0.05);
    }
  }

  private playBackfire(intensity = 1) {
    const ctx = this.ready();
    if (!ctx || !this.brownNoiseBuffer || !this.masterFilter) return;
    const now = ctx.currentTime;
    if (now - this.lastBackfireAt < 0.38) return;
    this.lastBackfireAt = now;

    // Warm muffled exhaust pop (double micro-burble like a real sports exhaust)
    [0, 0.055].forEach((offset, idx) => {
      const t = now + offset;
      const n = ctx.createBufferSource();
      n.buffer = this.brownNoiseBuffer!;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(idx === 0 ? 480 : 340, t);
      f.frequency.exponentialRampToValueAtTime(110, t + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime((idx === 0 ? 0.14 : 0.08) * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      n.connect(f);
      f.connect(g);
      g.connect(this.masterFilter!);
      n.start(t);
      n.stop(t + 0.11);
    });
  }

  private playBlowOff() {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoiseBuffer || !this.masterFilter) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.pinkNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(3200, now);
    f.frequency.exponentialRampToValueAtTime(1400, now + 0.22);
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.042, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterFilter);
    n.start(now);
    n.stop(now + 0.26);
  }

  private playGuitarPowerChord(rootHz: number, dur: number, palmMute: boolean, gainLevel: number) {
    if (!this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;

    // Electric power chord: root + fifth + octave slightly detuned for wide rock wall-of-sound
    const freqs = [rootHz, rootHz * 1.498, rootHz * 2.005];
    const mix = this.ctx.createGain();
    mix.gain.value = 0.42;

    freqs.forEach((hz, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = i === 1 ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(hz, now);
      osc.detune.value = (i - 1) * 5;
      const g = this.ctx!.createGain();
      g.gain.value = i === 0 ? 0.52 : i === 1 ? 0.36 : 0.24;
      osc.connect(g);
      g.connect(mix);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    });

    // Overdrive pedal / guitar amp distortion
    const drive = this.ctx.createWaveShaper();
    drive.curve = this.createWarmCurve(palmMute ? 4.8 : 6.2);
    drive.oversample = '2x';

    // Guitar speaker cabinet EQ (cuts fizz >2.6kHz and mud <115Hz)
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 120;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(palmMute ? 1350 : 2550, now);
    lp.frequency.exponentialRampToValueAtTime(palmMute ? 520 : 1450, now + dur);
    const mid = this.ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1080;
    mid.Q.value = 1.0;
    mid.gain.value = palmMute ? 2.5 : 4.2;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.001, now);
    out.gain.linearRampToValueAtTime(gainLevel, now + 0.009);
    out.gain.exponentialRampToValueAtTime(0.001, now + dur);

    mix.connect(drive);
    drive.connect(hp);
    hp.connect(mid);
    mid.connect(lp);
    lp.connect(out);
    out.connect(this.masterFilter);
    if (this.reverbNode && !palmMute) {
      const rSend = this.ctx.createGain();
      rSend.gain.value = 0.22;
      out.connect(rSend);
      rSend.connect(this.reverbNode);
    }
  }

  private playRockSnare(gainLevel: number) {
    if (!this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    // Snare shell body
    const body = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, now);
    body.frequency.exponentialRampToValueAtTime(118, now + 0.08);
    bg.gain.setValueAtTime(gainLevel * 0.72, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    body.connect(bg);
    bg.connect(this.masterFilter);
    body.start(now);
    body.stop(now + 0.12);

    // Snappy snare wires
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2100;
      f.Q.value = 0.7;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(gainLevel * 0.9, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      n.connect(f);
      f.connect(ng);
      ng.connect(this.masterFilter);
      if (this.reverbNode) ng.connect(this.reverbNode);
      n.start(now);
      n.stop(now + 0.17);
    }
  }

  public getRadioTrack(): number {
    return this.radioTrack;
  }

  public setRadioTrack(idx: number) {
    this.radioTrack = ((idx % 3) + 3) % 3;
    this.musicStep = 0;
    if (this.musicActive) {
      if (this.musicTimer !== null) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      this.startMusicSequencer();
    }
  }

  public nextRadioTrack(): number {
    this.setRadioTrack(this.radioTrack + 1);
    return this.radioTrack;
  }

  private startMusicSequencer() {
    const tracks = [
      {
        // Track 0: Asfalto Brutal (136 BPM hard rock E minor)
        stepMs: 110,
        barRoots: [82.41, 82.41, 98.0, 110.0, 82.41, 82.41, 116.54, 110.0],
        riffPattern: [1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1, 2, 1, 0],
        soloNotes: [329.63, 0, 392.0, 440.0, 493.88, 0, 392.0, 329.63],
        kicks: [0, 6, 8],
      },
      {
        // Track 1: Turbo Nocturno (148 BPM speed metal A minor)
        stepMs: 101,
        barRoots: [110.0, 110.0, 130.81, 146.83, 110.0, 98.0, 87.31, 98.0],
        riffPattern: [1, 2, 2, 1, 2, 2, 1, 2, 1, 2, 2, 1, 1, 2, 1, 2],
        soloNotes: [440.0, 523.25, 0, 587.33, 659.25, 587.33, 523.25, 440.0],
        kicks: [0, 2, 6, 8, 10, 14],
      },
      {
        // Track 2: Cañón de Fuego (122 BPM heavy groove stoner rock D minor)
        stepMs: 123,
        barRoots: [73.42, 73.42, 73.42, 87.31, 98.0, 87.31, 65.41, 73.42],
        riffPattern: [1, 0, 1, 2, 0, 1, 0, 2, 1, 0, 2, 1, 0, 1, 2, 0],
        soloNotes: [293.66, 0, 349.23, 392.0, 440.0, 0, 349.23, 293.66],
        kicks: [0, 3, 8, 11],
      },
    ];
    const t = tracks[this.radioTrack % tracks.length];

    this.musicTimer = window.setInterval(() => {
      if (!this.musicActive || this.muted || this.musicMuted || !this.ctx || this.ctx.state !== 'running' || !this.masterFilter) return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;
      const bar = Math.floor(this.musicStep / 16) % t.barRoots.length;
      const root = t.barRoots[bar];
      const intensity = Math.min(1, 0.5 + this.musicIntensity * 0.55);

      // Rock Drum Kit: Kick (double-kick burst when racing hard)
      if (t.kicks.includes(step) || (intensity > 0.78 && step === 14)) {
        const k = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(145, now);
        k.frequency.exponentialRampToValueAtTime(42, now + 0.095);
        kg.gain.setValueAtTime(0.16 * intensity, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        k.connect(kg);
        kg.connect(this.masterFilter);
        k.start(now);
        k.stop(now + 0.13);
      }

      // Rock Snare on backbeats 4 and 12
      if (step === 4 || step === 12) {
        this.playRockSnare(0.095 * intensity);
      }

      // Driving Hi-Hat / Crash Cymbal on every 8th note
      if (this.noiseBuffer && step % 2 === 0) {
        const isCrash = step === 0 && (bar === 0 || bar === 4);
        const h = this.ctx.createBufferSource();
        h.buffer = this.noiseBuffer;
        const hf = this.ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.value = isCrash ? 4200 : 6400;
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime((isCrash ? 0.048 : 0.022) * intensity, now);
        hg.gain.exponentialRampToValueAtTime(0.001, now + (isCrash ? 0.48 : 0.055));
        h.connect(hf);
        hf.connect(hg);
        hg.connect(this.masterFilter);
        h.start(now);
        h.stop(now + (isCrash ? 0.5 : 0.06));
      }

      // Overdriven Electric Rhythm Guitar Riff
      const hit = t.riffPattern[step];
      if (hit === 1) {
        this.playGuitarPowerChord(root, 0.21, false, 0.062 * intensity);
      } else if (hit === 2 && intensity > 0.56) {
        this.playGuitarPowerChord(root, 0.095, true, 0.042 * intensity);
      }

      // Picked Rock Bass Guitar locking tightly on 8ths
      if (step % 2 === 0) {
        const b = this.ctx.createOscillator();
        const bf = this.ctx.createBiquadFilter();
        const bg = this.ctx.createGain();
        b.type = 'sawtooth';
        b.frequency.setValueAtTime(root * 0.5, now);
        bf.type = 'lowpass';
        bf.frequency.value = this.radioTrack === 2 ? 320 : 390;
        bg.gain.setValueAtTime(0.068 * intensity, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        b.connect(bf);
        bf.connect(bg);
        bg.connect(this.masterFilter);
        b.start(now);
        b.stop(now + 0.15);
      }

      // High-gain lead guitar licks when driving fast
      if (intensity > 0.7 && step % 2 === 0 && (bar % 2 === 1)) {
        const ln = t.soloNotes[(step / 2) % t.soloNotes.length];
        if (ln > 0) {
          this.playGuitarPowerChord(ln, 0.16, false, 0.026 * intensity);
        }
      }

      this.musicStep++;
    }, t.stepMs);
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private connectFx(node: AudioNode, sendReverb = false) {
    if (this.masterFilter) node.connect(this.masterFilter);
    if (sendReverb && this.reverbNode) node.connect(this.reverbNode);
  }

  public playShotgun() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(140, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    tg.gain.setValueAtTime(0.28, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    thump.connect(tg);
    this.connectFx(tg, true);
    thump.start(now);
    thump.stop(now + 0.22);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(2800, now);
      f.frequency.exponentialRampToValueAtTime(420, now + 0.19);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      n.connect(f);
      f.connect(ng);
      this.connectFx(ng, true);
      n.start(now);
      n.stop(now + 0.24);
    }
  }

  public playLaser() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1280, now);
    o.frequency.exponentialRampToValueAtTime(210, now + 0.11);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 2.0;
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.connect(f);
    f.connect(g);
    this.connectFx(g, true);
    o.start(now);
    o.stop(now + 0.13);
  }

  public playMinigun() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastGunAt < 0.062) return;
    this.lastGunAt = now;

    // Punchy low thump
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175 + Math.random() * 28, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.055);
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.065);

    // Metallic breech crack
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1850 + Math.random() * 400;
      f.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.065, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      n.connect(f);
      f.connect(ng);
      this.connectFx(ng, true);
      n.start(now);
      n.stop(now + 0.05);
    }
  }

  public playRocketLaunch() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Metallic rail release clank
    if (this.noiseBuffer) {
      const clank = ctx.createBufferSource();
      clank.buffer = this.noiseBuffer;
      const cf = ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(2400, now);
      cf.Q.value = 4.2;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.08, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      clank.connect(cf);
      cf.connect(cg);
      this.connectFx(cg, false);
      clank.start(now);
      clank.stop(now + 0.06);
    }

    // 2. Heavy pneumatic ignition "THOOMP"
    const punch = ctx.createOscillator();
    const pg = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(145, now);
    punch.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    pg.gain.setValueAtTime(0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    punch.connect(pg);
    this.connectFx(pg, true);
    punch.start(now);
    punch.stop(now + 0.2);

    // 3. Sustained saturated solid-fuel rocket roar (low body + sizzling tail)
    if (this.brownNoiseBuffer) {
      const body = ctx.createBufferSource();
      body.buffer = this.brownNoiseBuffer;
      const sat = ctx.createWaveShaper();
      sat.curve = this.createWarmCurve(3.0);
      const bf = ctx.createBiquadFilter();
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(640, now);
      bf.frequency.exponentialRampToValueAtTime(190, now + 1.05);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.001, now);
      bg.gain.linearRampToValueAtTime(0.32, now + 0.045);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      body.connect(sat);
      sat.connect(bf);
      bf.connect(bg);
      this.connectFx(bg, true);
      body.start(now);
      body.stop(now + 1.18);
    }

    if (this.pinkNoiseBuffer) {
      const jet = ctx.createBufferSource();
      jet.buffer = this.pinkNoiseBuffer;
      const jf = ctx.createBiquadFilter();
      jf.type = 'bandpass';
      jf.frequency.setValueAtTime(860, now);
      jf.frequency.exponentialRampToValueAtTime(1850, now + 0.14);
      jf.frequency.exponentialRampToValueAtTime(520, now + 0.92);
      jf.Q.value = 0.85;
      const jg = ctx.createGain();
      jg.gain.setValueAtTime(0.001, now);
      jg.gain.linearRampToValueAtTime(0.18, now + 0.05);
      jg.gain.exponentialRampToValueAtTime(0.001, now + 0.96);
      jet.connect(jf);
      jf.connect(jg);
      this.connectFx(jg, true);
      jet.start(now);
      jet.stop(now + 1.0);
    }
  }

  public playMissileWarning() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastWarnAt < 0.42) return;
    this.lastWarnAt = now;
    // Clean aviation cockpit radar lock chirp (dual soft sine/triangle, no grating square buzz)
    const freqs = [980, 1240];
    freqs.forEach((hz, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.052, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(g);
      this.connectFx(g, false);
      osc.start(t);
      osc.stop(t + 0.085);
    });
  }

  public playThunder() {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.pinkNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(620, now);
    f.frequency.exponentialRampToValueAtTime(95, now + 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    n.connect(f);
    f.connect(g);
    this.connectFx(g, true);
    n.start(now);
    n.stop(now + 1.9);
  }

  public playMineDrop() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.setValueAtTime(440, now + 0.06);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playEmp() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(960, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.58);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1600, now);
    f.frequency.exponentialRampToValueAtTime(160, now + 0.58);
    f.Q.value = 3.2;
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(f);
    f.connect(g);
    this.connectFx(g, true);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playShield() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 495, 660].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.04;
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(hz * 1.15, t + 0.25);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      this.connectFx(g, true);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playJumpLand() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(102, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.18);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playExplosion(scale = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118 / Math.sqrt(scale), now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.48 * scale);
    sg.gain.setValueAtTime(Math.min(0.32, 0.2 * scale), now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.52 * scale);
    sub.connect(sg);
    this.connectFx(sg, true);
    sub.start(now);
    sub.stop(now + 0.55 * scale);

    if (this.pinkNoiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.pinkNoiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1850, now);
      f.frequency.exponentialRampToValueAtTime(95, now + 0.55 * scale);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(Math.min(0.28, 0.18 * scale), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.62 * scale);
      n.connect(f);
      f.connect(ng);
      this.connectFx(ng, true);
      n.start(now);
      n.stop(now + 0.65 * scale);
    }
  }

  public playImpact(strength = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastBumpAt < 0.08) return;
    this.lastBumpAt = now;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.13);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 520;
    g.gain.setValueAtTime(Math.min(0.15, 0.065 * strength), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(f);
    f.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playPickup() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      this.connectFx(g, false);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playBoostPad() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.24);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 920;
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(f);
    f.connect(g);
    this.connectFx(g, true);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playCountdown(go: boolean) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = go ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(go ? 784 : 440, now);
    if (go) osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.28);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.22));
    osc.connect(g);
    this.connectFx(g, true);
    osc.start(now);
    osc.stop(now + (go ? 0.44 : 0.24));
  }

  public playLapChime(finalWin = false) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = finalWin ? [392, 493.88, 587.33, 783.99] : [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.095, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      osc.connect(g);
      this.connectFx(g, true);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  public playAlarm() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.linearRampToValueAtTime(420, now + 0.22);
    osc.frequency.linearRampToValueAtTime(220, now + 0.48);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 950;
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(f);
    f.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.54);
  }

  public playUi() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    this.connectFx(g, false);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playOilDrop() {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.pinkNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(620, now);
    f.frequency.exponentialRampToValueAtTime(140, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    n.connect(f); f.connect(g); this.connectFx(g, false);
    n.start(now); n.stop(now + 0.28);
  }

  public playFlarePop() {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    [0, 0.08, 0.16].forEach((off) => {
      const t = now + off;
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer!;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1600 + Math.random() * 900, t);
      f.Q.value = 1.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.095, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      n.connect(f); f.connect(g); this.connectFx(g, true);
      n.start(t); n.stop(t + 0.2);
    });
  }

  public playAirstrikeCall() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Radio target lock + distant whistling bomb descent
    [720, 960, 1180].forEach((hz, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g); this.connectFx(g, true);
      osc.start(t); osc.stop(t + 0.09);
    });
    const whistle = ctx.createOscillator();
    const wg = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(1100, now + 0.35);
    whistle.frequency.exponentialRampToValueAtTime(220, now + 1.28);
    wg.gain.setValueAtTime(0.001, now + 0.35);
    wg.gain.linearRampToValueAtTime(0.055, now + 0.6);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
    whistle.connect(wg); this.connectFx(wg, true);
    whistle.start(now + 0.35); whistle.stop(now + 1.32);
  }

  public playOverdrive() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(70, now);
    sub.frequency.exponentialRampToValueAtTime(280, now + 0.45);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(280, now);
    f.frequency.exponentialRampToValueAtTime(1600, now + 0.45);
    sg.gain.setValueAtTime(0.16, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    sub.connect(f); f.connect(sg); this.connectFx(sg, true);
    sub.start(now); sub.stop(now + 0.58);
  }

  public playHitmarker(crit = false) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(crit ? 2100 : 1480, now);
    osc.frequency.exponentialRampToValueAtTime(crit ? 920 : 620, now + 0.04);
    g.gain.setValueAtTime(crit ? 0.075 : 0.042, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    osc.connect(g); this.connectFx(g, false);
    osc.start(now); osc.stop(now + 0.052);
  }

  public playRicochet() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g); this.connectFx(g, true);
    osc.start(now); osc.stop(now + 0.18);
  }

  private pickBestFemaleSpanishVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    if (!this.voiceHooked) {
      this.voiceHooked = true;
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.preferredVoice = null;
      });
    }
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const femaleHints = [
      'helena', 'sabina', 'laura', 'elvira', 'paloma', 'dalia', 'paulina',
      'mónica', 'monica', 'soledad', 'marisol', 'salome', 'isabela', 'luciana',
      'valentina', 'sofia', 'sofía', 'camila', 'fernanda', 'catalina', 'elena',
      'jimena', 'andrea', 'conchita', 'penélope', 'penelope', 'lucía', 'lucia',
      'female', 'mujer', 'femenin',
    ];
    const maleHints = [
      'pablo', 'jorge', 'diego', 'raúl', 'raul', 'juan', 'carlos', 'alonso',
      'enrique', 'miguel', 'tomas', 'tomás', 'david', 'álvaro', 'alvaro',
      'male', 'hombre', 'gerardo', 'mateo', 'sebastian',
    ];

    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -999;

    for (const v of voices) {
      const lang = v.lang.toLowerCase();
      if (!lang.startsWith('es')) continue;
      const name = v.name.toLowerCase();
      let score = 10;
      if (lang === 'es-es' || lang === 'es-mx' || lang === 'es-us') score += 8;
      if (name.includes('natural') || name.includes('neural') || name.includes('premium') || name.includes('enhanced')) score += 45;
      if (name.includes('google')) score += 32;
      if (name.includes('microsoft') && !name.includes('desktop')) score += 20;
      if (femaleHints.some((h) => name.includes(h))) score += 50;
      if (maleHints.some((h) => name.includes(h))) score -= 80;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  public speak(text: string) {
    if (this.muted || this.voiceMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();
    if (now - this.lastSpokenAt < 2600) return;
    this.lastSpokenAt = now;
    try {
      if (!this.preferredVoice) this.preferredVoice = this.pickBestFemaleSpanishVoice();
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.preferredVoice) {
        u.voice = this.preferredVoice;
        u.lang = this.preferredVoice.lang;
      } else {
        u.lang = 'es-ES';
      }
      // Natural warm female pacing (no rushed robotic tone)
      u.rate = 1.02;
      u.pitch = 1.08;
      u.volume = 0.72;
      window.speechSynthesis.speak(u);
    } catch {
      // gracefully ignore speech errors
    }
  }

  public vibrate(pattern: number | number[]) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(pattern); } catch { /* ignore */ }
    }
  }
}

export const soundEngine = new RacingSoundEngine();
