/**
 * SoundEngine — Pure Web Audio API synthesis + optional haptic feedback for Fas 1c (2-Act Design).
 * Act 1: Approaching stealth pulse, sneaky footsteps, spooked backoff, and suction vortex into phone.
 * Act 2 (Jul-OS): Smartphone notification ping, app open/cleared chimes, glöggpil fire/hit/swoosh,
 *                 Settings toggle clicks & sabotage buzz, and Swish victory fanfare.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._pulseCooldown = 0.55;
    this._vortexActive = false;
    this._vortexNodes = null;
    this._vortexHapticTimer = 0;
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
      this.stopSuckVortex();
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
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Act 1: Approaching stealth pulse as player sneaks from 4.5 m toward < 0.8 m.
   * @param {number} dt
   * @param {number} closeness 0 (far) .. 1 (capture range)
   * @param {boolean} isFacing true when looking in green direction toward spirit
   * @param {boolean} active
   */
  updateStealthPulse(dt, closeness, isFacing, active) {
    if (!active || this._vortexActive || !this._ready()) return;
    this._pulseCooldown -= dt;
    if (this._pulseCooldown <= 0) {
      const c = Math.max(0, Math.min(1, closeness));
      this._playApproachPulse(c, isFacing);
      const baseInterval = isFacing ? 1.05 - c * 0.72 : 1.35 - c * 0.55;
      this._pulseCooldown = Math.max(0.26, baseInterval);
    }
  }

  _playApproachPulse(closeness, isFacing) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const baseFreq = (isFacing ? 220 : 150) + closeness * (isFacing ? 360 : 180);
    const peakGain = (isFacing ? 0.045 : 0.028) + closeness * 0.05;

    osc.type = isFacing ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      isFacing ? baseFreq * 1.16 : baseFreq * 0.88,
      now + 0.14
    );

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /**
   * Act 1: Sneaky footstep feedback (soft floor thud + subtle snowy crunch).
   */
  playFootstep(closeness = 0.5) {
    this.vibrate(12);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const c = Math.max(0, Math.min(1, closeness));

    // Soft sneaker thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + c * 40, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    // Subtle crisp snow/wood rustle
    const dur = 0.075;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800 + c * 600, now);
    filter.Q.setValueAtTime(1.8, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.06, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);

    // Tiny magical proximity sparkle as player gets closer
    if (c > 0.45) {
      const chime = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(520 + c * 360, now + 0.03);
      cGain.gain.setValueAtTime(0.001, now + 0.03);
      cGain.gain.linearRampToValueAtTime(0.045, now + 0.045);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      chime.connect(cGain);
      cGain.connect(this.ctx.destination);
      chime.start(now + 0.03);
      chime.stop(now + 0.16);
    }
  }

  /**
   * Act 1: Spirit spooked by shaking (> shakeLimit) -> backs away ~1.2 m.
   */
  playSpiritSpooked() {
    this.stopSuckVortex();
    this.vibrate([35, 25, 45]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Startled descending squeak
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.26);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);

    // Whoosh gust
    const dur = 0.26;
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
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + dur);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
  }

  /**
   * Act 1: Continuous suction vortex sound while holding "🌀 Sug in i mobilen".
   */
  setSuckVortexState(active, progress = 0, dt = 0.016) {
    if (!active || !this._ready()) {
      this.stopSuckVortex();
      return;
    }

    const now = this.ctx.currentTime;
    if (!this._vortexNodes) {
      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.12, now + 0.08);
      masterGain.connect(this.ctx.destination);

      const swirlOsc = this.ctx.createOscillator();
      swirlOsc.type = 'sawtooth';
      swirlOsc.frequency.setValueAtTime(160, now);

      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(95, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.Q.setValueAtTime(3.0, now);

      const lfo = this.ctx.createOscillator();
      lfo.frequency.setValueAtTime(7, now);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(24, now);
      lfo.connect(lfoGain);
      lfoGain.connect(swirlOsc.frequency);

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
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(900, now);
      noiseFilter.Q.setValueAtTime(1.6, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.22, now);

      swirlOsc.connect(filter);
      filter.connect(masterGain);
      subOsc.connect(masterGain);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);

      swirlOsc.start(now);
      subOsc.start(now);
      noiseSrc.start(now);
      lfo.start(now);

      this._vortexNodes = {
        masterGain,
        swirlOsc,
        subOsc,
        filter,
        noiseSrc,
        noiseFilter,
        noiseGain,
        lfo,
        lfoGain,
      };
      this._vortexActive = true;
    }

    const p = Math.max(0, Math.min(1, progress));
    const { masterGain, swirlOsc, subOsc, filter, noiseFilter, noiseGain, lfo, lfoGain } =
      this._vortexNodes;

    masterGain.gain.setTargetAtTime(0.09 + p * 0.08, now, 0.04);
    swirlOsc.frequency.setTargetAtTime(160 + p * 560, now, 0.04);
    subOsc.frequency.setTargetAtTime(95 + p * 220, now, 0.04);
    filter.frequency.setTargetAtTime(520 + p * 2200, now, 0.04);
    noiseFilter.frequency.setTargetAtTime(800 + p * 2400, now, 0.04);
    noiseGain.gain.setTargetAtTime(0.2 + p * 0.25, now, 0.04);
    lfo.frequency.setTargetAtTime(7 + p * 18, now, 0.04);
    lfoGain.gain.setTargetAtTime(22 + p * 35, now, 0.04);

    this._vortexHapticTimer -= dt;
    if (this._vortexHapticTimer <= 0) {
      this.vibrate(10 + Math.round(p * 18));
      this._vortexHapticTimer = Math.max(0.09, 0.24 - p * 0.14);
    }
  }

  stopSuckVortex() {
    if (!this._vortexNodes) {
      this._vortexActive = false;
      return;
    }
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      const nodes = this._vortexNodes;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setTargetAtTime(0.0001, now, 0.025);
      setTimeout(() => {
        try {
          nodes.swirlOsc.stop();
          nodes.subOsc.stop();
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
    this._vortexNodes = null;
    this._vortexActive = false;
  }

  /**
   * Act 1 -> Act 2 climax: spirit sucked into the smartphone glass!
   */
  playSuckComplete() {
    this.stopSuckVortex();
    this.vibrate([30, 20, 60]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Vacuum cork-pop into screen
    const pop = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(280, now);
    pop.frequency.exponentialRampToValueAtTime(1180, now + 0.09);
    popGain.gain.setValueAtTime(0.16, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    pop.connect(popGain);
    popGain.connect(this.ctx.destination);
    pop.start(now);
    pop.stop(now + 0.13);

    // Digital "Jul-OS boot" arpeggio
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + 0.08 + i * 0.05;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /**
   * Act 2 (Jul-OS): Smartphone pop-up notification ping ("notis-pling").
   */
  playNotificationPing() {
    this.vibrate([12, 30, 16]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [987.77, 1318.51].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + idx * 0.075;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /**
   * Act 2 (Jul-OS): Toggle switch click in Inställningar.
   */
  playToggleClick(isOn = true) {
    this.vibrate(10);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const fStart = isOn ? 520 : 760;
    const fEnd = isOn ? 880 : 480;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.045);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Act 2 (Jul-OS): Mischievous sabotage buzz in Inställningar.
   */
  playSabotageAlert() {
    this.vibrate([18, 18, 25]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [370, 311].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.07;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.065, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  /**
   * Act 2 (Jul-OS): App cleared & locked chime.
   */
  playAppCleared() {
    this.vibrate([25, 20, 40]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [587.33, 783.99, 1174.66].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.06;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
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
   * Swish-final victory fanfare: swirling emerald chime + festive major resolution.
   */
  playSwishVictory() {
    this.stopSuckVortex();
    this.vibrate([45, 30, 45, 30, 160]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Green swirl sweep
    const sweep = this.ctx.createOscillator();
    const sweepGain = this.ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(320, now);
    sweep.frequency.exponentialRampToValueAtTime(1320, now + 0.35);
    sweepGain.gain.setValueAtTime(0.001, now);
    sweepGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sweep.connect(sweepGain);
    sweepGain.connect(this.ctx.destination);
    sweep.start(now);
    sweep.stop(now + 0.4);

    // Festive Swish fanfare notes
    const melody = [
      { freq: 523.25, time: 0.18, dur: 0.22 },
      { freq: 659.25, time: 0.29, dur: 0.22 },
      { freq: 783.99, time: 0.40, dur: 0.24 },
      { freq: 1046.5, time: 0.52, dur: 0.28 },
      { freq: 1318.51, time: 0.66, dur: 0.72 },
      { freq: 1046.5, time: 0.66, dur: 0.72 },
    ];
    melody.forEach((n) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + n.time;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + n.dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    });
  }
}
