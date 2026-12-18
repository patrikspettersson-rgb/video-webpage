/**
 * SoundEngine — Pure Web Audio API sound synthesis + optional haptic feedback (Fas 1).
 * Sounds for Glöggpilar (fire + hit), Rimfroststråle (icy hum), Värmehinder (sizzle),
 * and Swish-portal stages (1/3, 2/3, 3/3).
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._radarCooldown = 0.6;
    this._beamActive = false;
    this._beamNodes = null;
    this._beamHapticTimer = 0;
  }

  unlock() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopFrostBeam();
    }
  }

  vibrate(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignored on iOS Safari and unsupported browsers
    }
  }

  _ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  playUiTap() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Accelerating sonar/radar ping when tracking the spirit (muted low pulse in STEALTH).
   */
  updateRadar(dt, proximity, active, isStealth = false) {
    if (!active || this._beamActive || !this._ready()) return;
    this._radarCooldown -= dt;
    if (this._radarCooldown <= 0) {
      const p = Math.max(0, Math.min(1, proximity));
      if (isStealth) {
        this._playStealthPulse(p);
        this._radarCooldown = 1.25 - p * 0.85;
      } else {
        this._playRadarPing(p);
        this._radarCooldown = 1.15 - p * 0.96;
      }
    }
  }

  _playStealthPulse(proximity) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 135 + proximity * 115;
    const peakGain = 0.035 + proximity * 0.045;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playStealthReveal() {
    this.vibrate([20, 20, 35]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [523.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playStealthSpooked() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const dur = 0.22;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufLen) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  _playRadarPing(proximity) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 460 + proximity * 740;
    const peakGain = 0.03 + proximity * 0.05;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.07);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Glöggpil firing: crisp warm whoosh/pop.
   */
  playDartFire() {
    this.vibrate(14);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /**
   * Glöggpil near-miss swoosh.
   */
  playDartSwoosh() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const dur = 0.16;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufLen) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + dur);
    filter.Q.setValueAtTime(2.2, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  /**
   * Glöggpil hit: crisp pop + warm spice puff + bubbly chime.
   */
  playDartHit() {
    this.vibrate([18, 12, 24]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Crisp transient pop
    const popOsc = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(1250, now);
    popOsc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    popGain.gain.setValueAtTime(0.14, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    popOsc.connect(popGain);
    popGain.connect(this.ctx.destination);
    popOsc.start(now);
    popOsc.stop(now + 0.06);

    // Warm thud + chime
    [440, 659.25].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + idx * 0.025;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.12);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });

    // Spice puff noise
    const bufLen = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.setValueAtTime(1.5, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.1, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
  }

  /**
   * Rimfroststråle lock chime.
   */
  playFrostLock() {
    this.vibrate(25);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [783.99, 1046.5, 1318.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.035;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Continuous icy hum ("isigt surr") while Rimfroststråle is locked,
   * modulated by 3-zone tension: clean icy hum in Sweet Spot, crackle/strain near red break limit.
   */
  setFrostBeamState(active, frostRatio = 1, tension = 0, dt = 0.016, tensionZone = 'sweet') {
    if (!active || !this._ready()) {
      this.stopFrostBeam();
      return;
    }

    const now = this.ctx.currentTime;
    if (!this._beamNodes) {
      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.09, now + 0.06);
      masterGain.connect(this.ctx.destination);

      // Icy crystalline shimmer
      const shimmerOsc = this.ctx.createOscillator();
      shimmerOsc.type = 'triangle';
      shimmerOsc.frequency.setValueAtTime(420, now);

      const humOsc = this.ctx.createOscillator();
      humOsc.type = 'sine';
      humOsc.frequency.setValueAtTime(160, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.setValueAtTime(3.2, now);

      const lfo = this.ctx.createOscillator();
      lfo.frequency.setValueAtTime(10, now);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(22, now);
      lfo.connect(lfoGain);
      lfoGain.connect(shimmerOsc.frequency);

      // Icy wind/frost hiss + crackle
      const bufSize = this.ctx.sampleRate;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(2600, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.22, now);

      shimmerOsc.connect(filter);
      filter.connect(masterGain);
      humOsc.connect(masterGain);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);

      shimmerOsc.start(now);
      humOsc.start(now);
      noiseSrc.start(now);
      lfo.start(now);

      this._beamNodes = {
        masterGain,
        shimmerOsc,
        humOsc,
        filter,
        noiseSrc,
        noiseGain,
        lfo,
        lfoGain,
      };
      this._beamActive = true;
    }

    const t = Math.max(0, Math.min(1, tension));
    const f = Math.max(0, Math.min(1, frostRatio));
    const { masterGain, shimmerOsc, humOsc, filter, noiseGain, lfo, lfoGain } = this._beamNodes;

    if (tensionZone === 'slack') {
      masterGain.gain.setTargetAtTime(0.055, now, 0.05);
      shimmerOsc.frequency.setTargetAtTime(290 + f * 60, now, 0.05);
      humOsc.frequency.setTargetAtTime(115, now, 0.05);
      filter.frequency.setTargetAtTime(800, now, 0.05);
      noiseGain.gain.setTargetAtTime(0.1, now, 0.05);
      lfo.frequency.setTargetAtTime(5, now, 0.05);
      lfoGain.gain.setTargetAtTime(10, now, 0.05);
    } else if (tensionZone === 'over') {
      masterGain.gain.setTargetAtTime(0.115, now, 0.03);
      shimmerOsc.frequency.setTargetAtTime(540 + t * 280, now, 0.03);
      humOsc.frequency.setTargetAtTime(210 + t * 90, now, 0.03);
      filter.frequency.setTargetAtTime(2000 + t * 1400, now, 0.03);
      noiseGain.gain.setTargetAtTime(0.38 + t * 0.28, now, 0.03);
      lfo.frequency.setTargetAtTime(24 + t * 18, now, 0.03);
      lfoGain.gain.setTargetAtTime(42, now, 0.03);
    } else {
      // Sweet Spot: pure, steady icy hum
      masterGain.gain.setTargetAtTime(0.09, now, 0.04);
      shimmerOsc.frequency.setTargetAtTime(410 + f * 100, now, 0.04);
      humOsc.frequency.setTargetAtTime(155, now, 0.04);
      filter.frequency.setTargetAtTime(1350, now, 0.04);
      noiseGain.gain.setTargetAtTime(0.18, now, 0.04);
      lfo.frequency.setTargetAtTime(9, now, 0.04);
      lfoGain.gain.setTargetAtTime(16, now, 0.04);
    }

    this._beamHapticTimer -= dt;
    if (this._beamHapticTimer <= 0) {
      this.vibrate(tensionZone === 'over' ? 22 : tensionZone === 'sweet' ? 8 : 4);
      this._beamHapticTimer = tensionZone === 'over' ? 0.12 : 0.3;
    }
  }

  stopFrostBeam() {
    if (!this._beamNodes) {
      this._beamActive = false;
      return;
    }
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      const nodes = this._beamNodes;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setTargetAtTime(0.0001, now, 0.02);
      setTimeout(() => {
        try {
          nodes.shimmerOsc.stop();
          nodes.humOsc.stop();
          nodes.noiseSrc.stop();
          nodes.lfo.stop();
          nodes.masterGain.disconnect();
        } catch {
          // Already stopped
        }
      }, 90);
    } catch {
      // Ignore
    }
    this._beamNodes = null;
    this._beamActive = false;
  }

  /**
   * Beam snapped from pulling too fast/hard.
   */
  playBeamSnap() {
    this.stopFrostBeam();
    this.vibrate([25, 20, 35]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  /**
   * Värmehinder hit: sizzling steam sound ("fräsande ljud").
   */
  playObstacleMelt() {
    this.stopFrostBeam();
    this.vibrate([40, 25, 55]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const dur = 0.45;
    const bufSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.pow(1 - i / bufSize, 1.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(4200, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + dur);
    filter.Q.setValueAtTime(1.1, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  /**
   * Portal goal chime for 1/3, 2/3, 3/3.
   */
  playPortalGoal(stage, totalStages = 3) {
    this.stopFrostBeam();
    this.vibrate([35, 25, 65]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const baseSemitones = (stage - 1) * 2;
    const ratio = Math.pow(2, baseSemitones / 12);
    const notes = [523.25 * ratio, 659.25 * ratio, 783.99 * ratio, 1046.5 * ratio];
    const count = stage >= totalStages ? 4 : 3;

    for (let i = 0; i < count; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.075;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    }
  }

  playVictory() {
    this.stopFrostBeam();
    this.vibrate([50, 35, 50, 35, 140]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const melody = [
      { freq: 523.25, time: 0.0, dur: 0.22 },
      { freq: 659.25, time: 0.11, dur: 0.22 },
      { freq: 783.99, time: 0.22, dur: 0.24 },
      { freq: 987.77, time: 0.34, dur: 0.26 },
      { freq: 1046.5, time: 0.46, dur: 0.65 },
    ];
    melody.forEach((n) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + n.time;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + n.dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    });
  }
}
