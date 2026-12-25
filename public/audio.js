'use strict';

/**
 * Pure Web Audio API hearth & starship synthesizer (zero audio files).
 * Synthesizes:
 * - Warm low hearth rumble (filtered brown noise)
 * - Continuous crackle bed & random wood/thermal pops
 * - Low hull hum that shifts pitch and warmth with warp speed
 * - Resonant plasma core pulse chime/thump on click/tap
 */
class HearthAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.humOscA = null;
    this.humOscB = null;
    this.humOscSub = null;
    this.humFilter = null;
    this.humGain = null;
    this.rumbleGain = null;
    this.crackleGain = null;
    this.crackleTimer = null;
    this.enabled = false;
    this.warp = 0.18;
  }

  _ensureContext() {
    if (this.ctx) return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master output with gentle limiter/compressor feel
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Create 4s looping brown noise buffer for rumble
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const brownBuf = ctx.createBuffer(1, len, sr);
    const brownData = brownBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      brownData[i] = lastOut * 3.2;
    }

    // Hearth rumble node
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = brownBuf;
    rumbleSrc.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 145;
    rumbleFilter.Q.value = 0.7;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.42;

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master);
    rumbleSrc.start();
    this.rumbleGain = rumbleGain;

    // Soft fire hiss / bed (bandpass white noise)
    const whiteBuf = ctx.createBuffer(1, sr * 2, sr);
    const whiteData = whiteBuf.getChannelData(0);
    for (let i = 0; i < whiteData.length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = whiteBuf;
    hissSrc.loop = true;

    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.frequency.value = 1400;
    hissFilter.Q.value = 0.45;

    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.045;

    hissSrc.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(master);
    hissSrc.start();
    this.crackleGain = hissGain;

    // Starship hull hum (warm detuned low oscillators)
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 135;
    humFilter.Q.value = 1.6;

    const humGain = ctx.createGain();
    humGain.gain.value = 0.14;

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 55;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 55.6;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 27.5;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.65;

    const oscBGain = ctx.createGain();
    oscBGain.gain.value = 0.25;

    oscA.connect(humFilter);
    oscB.connect(oscBGain);
    oscBGain.connect(humFilter);
    oscSub.connect(subGain);
    subGain.connect(humFilter);

    humFilter.connect(humGain);
    humGain.connect(master);

    oscA.start();
    oscB.start();
    oscSub.start();

    this.humOscA = oscA;
    this.humOscB = oscB;
    this.humOscSub = oscSub;
    this.humFilter = humFilter;
    this.humGain = humGain;

    this.whiteBuf = whiteBuf;
    this.setWarp(this.warp);
  }

  _scheduleNextCrackle() {
    if (!this.enabled || !this.ctx) return;
    // Higher warp slightly increases crackle energy
    const baseDelay = 90 + Math.random() * 340 * (1.15 - this.warp * 0.45);
    this.crackleTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      this._triggerPop(Math.random() < 0.22);
      // Occasional double-pop cluster
      if (Math.random() < 0.28) {
        window.setTimeout(() => {
          if (this.enabled) this._triggerPop(false);
        }, 28 + Math.random() * 65);
      }
      this._scheduleNextCrackle();
    }, baseDelay);
  }

  _triggerPop(isBigWoodPop) {
    if (!this.ctx || !this.masterGain || !this.whiteBuf) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isBigWoodPop
      ? 360 + Math.random() * 480
      : 1600 + Math.random() * 2800;
    filter.Q.value = isBigWoodPop ? 2.4 + Math.random() * 2.5 : 4.0 + Math.random() * 5.0;

    const gain = this.ctx.createGain();
    const peak = isBigWoodPop
      ? 0.26 + Math.random() * 0.22
      : 0.08 + Math.random() * 0.14;
    const dur = isBigWoodPop ? 0.055 + Math.random() * 0.05 : 0.012 + Math.random() * 0.022;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    const offset = Math.random() * 1.5;
    src.start(now, offset, dur + 0.01);
    src.stop(now + dur + 0.015);
  }

  setWarp(normalizedWarp) {
    this.warp = Math.max(0, Math.min(1, normalizedWarp));
    if (!this.ctx || !this.humOscA) return;

    const now = this.ctx.currentTime;
    const w = this.warp;

    // Smoothly shift hull hum pitch, harmonics, and warmth
    const baseFreq = 46 + w * 44; // 46 Hz calm drift -> 90 Hz slipstream
    this.humOscA.frequency.setTargetAtTime(baseFreq, now, 0.18);
    this.humOscB.frequency.setTargetAtTime(baseFreq * (1.008 + w * 0.018), now, 0.18);
    this.humOscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.18);
    this.humFilter.frequency.setTargetAtTime(110 + w * 230, now, 0.18);
    this.humGain.gain.setTargetAtTime(0.11 + w * 0.21, now, 0.18);
    this.crackleGain.gain.setTargetAtTime(0.038 + w * 0.032, now, 0.2);
  }

  pulse() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Warm low plasma thump
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(140 + this.warp * 40, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.45);

    const thumpGain = this.ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.36, now + 0.018);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.62);

    // Subtle crystalline shimmer chord
    const freqs = [220, 329.63, 440];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (1 + this.warp * 0.12), now);
      osc.frequency.exponentialRampToValueAtTime(f * (1.03 + idx * 0.01), now + 0.85);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.038 / (idx + 1), now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.0);
    });

    // Sparkle burst of pops
    this._triggerPop(true);
    window.setTimeout(() => this.enabled && this._triggerPop(false), 60);
    window.setTimeout(() => this.enabled && this._triggerPop(false), 125);
  }

  async toggle() {
    this._ensureContext();
    if (!this.ctx) return false;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    if (this.enabled) {
      this.masterGain.gain.setTargetAtTime(0.72, now, 0.22);
      this._scheduleNextCrackle();
    } else {
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.16);
      if (this.crackleTimer) {
        clearTimeout(this.crackleTimer);
        this.crackleTimer = null;
      }
    }
    return this.enabled;
  }
}

window.HearthAudioEngine = HearthAudioEngine;
