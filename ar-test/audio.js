/**
 * SoundEngine — Pure Web Audio API synthesis + optional haptic feedback for Fas 1d.
 *
 * Act 1 ("Spökkameran"):
 *   - Camera focus tone (cleaner/purer harmonic tone as sharpness approaches 1.0)
 *   - Mischievous depth-of-field shift giggle
 *   - Camera green-lock AF double-beep + mechanical shutter click
 *   - Photo-frame swish diving straight into Jul-OS Bilder icon
 *
 * Act 2 ("Jul-OS"):
 *   - Frost wipe crystalline shimmer (Bilder)
 *   - Chat countdown warning beep + prank SMS blocked stamp (Meddelanden)
 *   - Coupled toggle relay clicks + sabotage buzz (Inställningar)
 *   - Push notification ping, Glöggpil fire/swoosh/hit/ice-bounce, app cleared & Swish victory fanfare
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._lastFocusGrainTs = 0;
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
   * Act 1: Camera focus feedback tone while dragging the focus slider.
   * Warbly/detuned low tone when blurry -> converges to a pure, crystal-clear harmonic near sharpness 1.0!
   * @param {number} sharpness 0 (blurry) .. 1 (razor-sharp)
   * @param {boolean} inViewfinder
   */
  playFocusTone(sharpness = 0.5, inViewfinder = true) {
    if (!this._ready()) return;
    const perfNow = performance.now();
    if (perfNow - this._lastFocusGrainTs < 55) return;
    this._lastFocusGrainTs = perfNow;

    const s = Math.max(0, Math.min(1, sharpness));
    const now = this.ctx.currentTime;

    const baseFreq = (inViewfinder ? 310 : 240) + s * (inViewfinder ? 520 : 320);
    // Detune shrinks to 0 Hz right as sharpness reaches 1.0 -> pure crystal tone!
    const detuneHz = (1 - s) * 28;

    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    oscA.type = 'sine';
    oscB.type = s > 0.75 ? 'sine' : 'triangle';
    oscA.frequency.setValueAtTime(baseFreq, now);
    oscB.frequency.setValueAtTime(baseFreq + detuneHz, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(550 + s * 2800, now);

    const peakGain = 0.035 + s * 0.045;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 0.09);
    oscB.stop(now + 0.09);
  }

  /**
   * Act 1: Cheeky depth-of-field shift giggle when spirit grins & shifts focal plane!
   */
  playFocusShift() {
    this.vibrate([16, 20, 16]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    [660, 880, 540].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.065;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.15, t + 0.055);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  /**
   * Act 1: Mirrorless camera green AF-lock double-pip ("pip-pip!").
   */
  playCameraLock() {
    this.vibrate(18);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    [1318.51, 1760].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + idx * 0.065;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    });
  }

  /**
   * Act 1: Mechanical camera shutter click + flash pop ("klack-klick!").
   */
  playCameraShutter() {
    this.vibrate([25, 18, 35]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Two-curtain mechanical shutter noise clicks
    [0, 0.055].forEach((offset, idx) => {
      const dur = 0.038;
      const bufLen = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 2);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(idx === 0 ? 2200 : 1650, now + offset);
      filter.Q.setValueAtTime(1.4, now + offset);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now + offset);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now + offset);
    });

    // Subtle mechanical body thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(240, now);
    thud.frequency.exponentialRampToValueAtTime(75, now + 0.05);
    thudGain.gain.setValueAtTime(0.14, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    thud.connect(thudGain);
    thudGain.connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.065);
  }

  /**
   * Act 1 -> Act 2: Captured photo frame shrinks & swishes straight into Bilder on Jul-OS!
   */
  playPhotoSwishToOs() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Silky curved whoosh
    const dur = 0.42;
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
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + dur * 0.55);
    filter.frequency.exponentialRampToValueAtTime(750, now + dur);
    filter.Q.setValueAtTime(2.2, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.13, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);

    // Digital Jul-OS landing chime
    [587.33, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + 0.24 + i * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Act 2 (Bilder): Frost wipe icy brush shimmer + crystal sparkle.
   */
  playFrostWipe(progress = 0.5) {
    this.vibrate(8);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));

    // Crisp icy brush scrape
    const dur = 0.085;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufLen) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2200 + p * 1200, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.085, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);

    // Tiny ice crystal bell overtone
    const bell = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(1600 + p * 950, now);
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.055, now + 0.01);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    bell.connect(bGain);
    bGain.connect(this.ctx.destination);
    bell.start(now);
    bell.stop(now + 0.12);
  }

  /**
   * Act 2 (Meddelanden): Urgent countdown warning pip as prank SMS nears 100%.
   */
  playChatWarningBeep(urgency = 0.5) {
    this.vibrate(14);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const u = Math.max(0, Math.min(1, urgency));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(740 + u * 320, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Act 2 (Meddelanden): Prank SMS stopped & blocked confirmation ("🛑 Avbryt / Blockera").
   */
  playChatBlocked() {
    this.vibrate([20, 15, 30]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Stamp thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(220, now);
    thud.frequency.exponentialRampToValueAtTime(90, now + 0.07);
    thudGain.gain.setValueAtTime(0.14, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    thud.connect(thudGain);
    thudGain.connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.085);

    // Positive block shield chime
    [659.25, 987.77].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + 0.04 + i * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /**
   * Act 2 (Inställningar): Coupled switch click + echoed relay click when a neighbor switch flips!
   */
  playCoupledToggleClick(isCoupled = true, greenCount = 2) {
    this.vibrate(isCoupled ? [10, 22, 10] : 10);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const harmonicBoost = Math.max(0, Math.min(4, greenCount)) * 65;

    // Primary switch click
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520 + harmonicBoost, now);
    osc1.frequency.exponentialRampToValueAtTime(840 + harmonicBoost, now + 0.042);
    gain1.gain.setValueAtTime(0.11, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
    osc1.connect(gain1);
    gain1.connect(this.ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.056);

    // Coupled neighbor relay click 48 ms later
    if (isCoupled) {
      const t2 = now + 0.048;
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(680 + harmonicBoost, t2);
      osc2.frequency.exponentialRampToValueAtTime(490 + harmonicBoost, t2 + 0.045);
      gain2.gain.setValueAtTime(0.09, t2);
      gain2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.055);
      osc2.connect(gain2);
      gain2.connect(this.ctx.destination);
      osc2.start(t2);
      osc2.stop(t2 + 0.06);
    }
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
   * Act 2 (Jul-OS): Sabotage buzz / blocked frost bounce.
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
    this.vibrate([45, 30, 45, 30, 160]);
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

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
