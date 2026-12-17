/**
 * SoundEngine — Pure Web Audio API sound synthesis + optional haptic feedback.
 * Zero external audio files required (Fas 0).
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

  /**
   * Must be called inside a user gesture (click/touchstart) to unlock audio on iOS Safari.
   */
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
      this.stopBeam();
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
   * Accelerating sonar/radar ping when tracking the spirit.
   * @param {number} dt Delta time in seconds
   * @param {number} proximity 0 (far/opposite) to 1 (dead center)
   * @param {boolean} active Whether radar pings should tick
   */
  updateRadar(dt, proximity, active) {
    if (!active || this._beamActive || !this._ready()) return;
    this._radarCooldown -= dt;
    if (this._radarCooldown <= 0) {
      const p = Math.max(0, Math.min(1, proximity));
      this._playRadarPing(p);
      // Faster pings when close (1.15s far -> 0.19s right on spirit)
      this._radarCooldown = 1.15 - p * 0.96;
    }
  }

  _playRadarPing(proximity) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const baseFreq = 460 + proximity * 740;
    const peakGain = 0.035 + proximity * 0.055;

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

  playBarrierPlace() {
    this.vibrate(25);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880, 1174.66]; // D5, A5, D6 festive sparkle
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.04;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playBarrierBlocked() {
    this.vibrate([20, 20, 20]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.13);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playBarrierBounce() {
    this.vibrate(18);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.18);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playPanic() {
    this.vibrate([30, 25, 45]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.28);

    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(75, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.31);
    lfo.stop(now + 0.31);
  }

  playTrapEnter() {
    this.vibrate(25);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + idx * 0.05;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  playPhaseBreakout() {
    this.vibrate([45, 30, 70]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.42);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  /**
   * Continuous crackling Ghostbusters-inspired proton beam synth.
   * @param {boolean} active
   * @param {number} progress 0..1 capture progress
   * @param {number} tension 0..1 how hard the spirit is pulling / off-center
   * @param {number} dt
   */
  setBeamState(active, progress = 0, tension = 0, dt = 0.016) {
    if (!active || !this._ready()) {
      this.stopBeam();
      return;
    }

    const now = this.ctx.currentTime;
    if (!this._beamNodes) {
      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      masterGain.connect(this.ctx.destination);

      // Core plasma hum
      const humOsc = this.ctx.createOscillator();
      humOsc.type = 'sawtooth';
      humOsc.frequency.setValueAtTime(115, now);

      const humFilter = this.ctx.createBiquadFilter();
      humFilter.type = 'bandpass';
      humFilter.frequency.setValueAtTime(420, now);
      humFilter.Q.setValueAtTime(2.5, now);

      const humGain = this.ctx.createGain();
      humGain.gain.setValueAtTime(0.65, now);

      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(masterGain);

      // Electric crackle via filtered noise buffer
      const bufferSize = this.ctx.sampleRate * 1;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        // Spiky crackle texture
        const r = Math.random() * 2 - 1;
        data[i] = Math.abs(r) > 0.72 ? r : r * 0.25;
      }

      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffer;
      noiseSrc.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1850, now);
      noiseFilter.Q.setValueAtTime(1.8, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.45, now);

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);

      // Pitch flutter LFO
      const lfo = this.ctx.createOscillator();
      lfo.frequency.setValueAtTime(18, now);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(14, now);
      lfo.connect(lfoGain);
      lfoGain.connect(humOsc.frequency);

      humOsc.start(now);
      noiseSrc.start(now);
      lfo.start(now);

      this._beamNodes = {
        masterGain,
        humOsc,
        humFilter,
        noiseSrc,
        noiseFilter,
        noiseGain,
        lfo,
        lfoGain,
      };
      this._beamActive = true;
    }

    // Modulate pitch & crackle intensity by capture progress & tension
    const p = Math.max(0, Math.min(1, progress));
    const t = Math.max(0, Math.min(1, tension));
    const { humOsc, humFilter, noiseFilter, noiseGain, lfo } = this._beamNodes;
    humOsc.frequency.setTargetAtTime(110 + p * 140 + t * 55, now, 0.04);
    humFilter.frequency.setTargetAtTime(380 + p * 950, now, 0.04);
    noiseFilter.frequency.setTargetAtTime(1600 + t * 1400, now, 0.04);
    noiseGain.gain.setTargetAtTime(0.35 + t * 0.5, now, 0.04);
    lfo.frequency.setTargetAtTime(16 + t * 24, now, 0.04);

    // Periodic subtle haptic pulse on Android during tug-of-war
    this._beamHapticTimer -= dt;
    if (this._beamHapticTimer <= 0) {
      this.vibrate(t > 0.5 ? 24 : 12);
      this._beamHapticTimer = t > 0.5 ? 0.14 : 0.24;
    }
  }

  stopBeam() {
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
          nodes.humOsc.stop();
          nodes.noiseSrc.stop();
          nodes.lfo.stop();
          nodes.masterGain.disconnect();
        } catch {
          // Already stopped
        }
      }, 90);
    } catch {
      // Ignore cleanup errors
    }
    this._beamNodes = null;
    this._beamActive = false;
  }

  playVictory() {
    this.stopBeam();
    this.vibrate([50, 35, 50, 35, 140]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Festive fanfare arpeggio (C5, E5, G5, B5, C6)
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
