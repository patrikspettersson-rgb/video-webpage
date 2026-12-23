/**
 * AudioDirector — 2-spårs ljudregi (ORDER #007).
 *  Spår 1: xmas-calm.mp3  (gapless loop) — Narnia-porten, hela skogsvandringen, alla lyktor,
 *          julhälsningen, Spotify (via BiquadFilter + playbackRate) och vinstskärmen. Aldrig avbrott.
 *  Spår 2: xmas-chase.mp3 (gapless loop) — från Swish-andens rymning genom AR, Jul-OS och apparna.
 *  Max ETT bakgrundsspår hörs åt gången. Spåren avkodas till AudioBuffers och loopas via
 *  AudioBufferSourceNode (sömlöst på iOS Safari); <audio loop> används bara som reserv.
 *  + korta Web Audio-ljudeffekter. Ingen syntetisk bakgrundsmusik.
 */
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
const XFADE = 0.8; // sek korsfadning calm <-> chase
const LEVEL = { calm: 0.85, chase: 0.8 };
const KEYS = ['calm', 'chase'];

export class AudioDirector {
  /** @param {string} calmUrl URL till xmas-calm.mp3 (xmas-chase.mp3 hämtas från samma katalog) */
  constructor(calmUrl) {
    this.urls = { calm: calmUrl, chase: calmUrl.replace('xmas-calm.mp3', 'xmas-chase.mp3') };
    this.ctx = null;
    this.muted = false;
    this.mode = 'off'; // 'off' | 'calm' | 'chase'
    this.sag = 0; // 0..1 (Spotify: låg = varmt, hög = dämpat/svajigt)
    this.puzzleDucked = false;
    this.tracks = {};
  }

  /** Måste anropas direkt i ett användarklick (iOS/Safari). Skapar och låser upp spåren. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(c.destination);
      this.musicBus = c.createGain();
      this.musicBus.gain.value = this.puzzleDucked ? 0.7 : 1.0;
      this.musicBus.connect(this.master);
      this.sfxGain = c.createGain();
      this.sfxGain.gain.value = 0.8;
      this.sfxGain.connect(this.master);
      // Calm-spåret går via ett lågpassfilter (Spotify-appen styr det via setSag)
      this.calmFilter = c.createBiquadFilter();
      this.calmFilter.type = 'lowpass';
      this.calmFilter.frequency.value = 20000;
      this.calmFilter.Q.value = 0.7;
      this.calmFilter.connect(this.musicBus);
      for (const k of KEYS) {
        const gain = c.createGain();
        gain.gain.value = 0;
        gain.connect(k === 'calm' ? this.calmFilter : this.musicBus);
        const t = (this.tracks[k] = { gain, buf: null, src: null, a: null, routed: false, failed: false });
        // Primärt: avkodad buffer => sömlös loop. Reserv: <audio loop>.
        fetch(this.urls[k])
          .then((r) => r.arrayBuffer())
          .then((ab) => new Promise((ok, no) => c.decodeAudioData(ab, ok, no)))
          .then((buf) => { t.buf = buf; this._apply(); })
          .catch(() => this._fallback(k));
      }
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  _fallback(k) {
    const t = this.tracks[k];
    if (!t || t.a) return;
    t.failed = true;
    const a = new Audio(this.urls[k]);
    a.loop = true;
    a.preload = 'auto';
    a.crossOrigin = 'anonymous';
    try { this.ctx.createMediaElementSource(a).connect(t.gain); t.routed = true; } catch { t.routed = false; a.volume = 0; }
    t.a = a;
    this._apply();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    for (const t of Object.values(this.tracks)) if (t.a && !t.routed) t.a.muted = m;
  }

  _start(t, k) {
    if (t.buf && !t.src) {
      const s = this.ctx.createBufferSource();
      s.buffer = t.buf;
      s.loop = true;
      if (k === 'calm') s.playbackRate.value = 1 - this.sag * 0.12;
      s.connect(t.gain);
      s.start();
      t.src = s;
    } else if (t.a && t.a.paused) t.a.play().catch(() => {});
  }

  _stop(t) {
    if (t.src) { try { t.src.stop(); } catch { /* redan stoppad */ } t.src.disconnect(); t.src = null; }
    else if (t.a) t.a.pause();
  }

  _fade(k, target, secs = XFADE) {
    const t = this.tracks[k];
    if (!t) return;
    const now = this.ctx.currentTime;
    if (target > 0) this._start(t, k);
    if (t.a && !t.routed) t.a.volume = target;
    else {
      t.gain.gain.cancelScheduledValues(now);
      t.gain.gain.setValueAtTime(t.gain.gain.value, now);
      t.gain.gain.linearRampToValueAtTime(target, now + secs);
    }
    clearTimeout(t.stop);
    if (target === 0) t.stop = setTimeout(() => { if (this._want(k) === 0) this._stop(t); }, secs * 1000 + 150);
  }

  _want(k) {
    return this.mode === k ? 1 : 0;
  }

  _apply() {
    if (!this.ctx) return;
    for (const k of KEYS) this._fade(k, this._want(k) ? LEVEL[k] : 0);
  }

  /** 'calm' | 'chase' | 'off' — korsfadar mellan de två spåren (~0,8 s). Samma läge igen = ingen åtgärd (ingen omstart). */
  setMode(mode) {
    if (!this.ctx || mode === this.mode) return;
    this.mode = mode;
    this._apply();
  }

  fullVolume() { /* spåren spelas redan på full nivå */ }

  /** Spotify: 0 = varm musik, 1 = dämpad + svajig (filter + mild playbackRate på calm-spåret). */
  setSag(v) {
    this.sag = Math.max(0, Math.min(1, v));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.calmFilter.frequency.setTargetAtTime(20000 * Math.pow(0.06, this.sag), now, 0.15);
    const t = this.tracks.calm;
    const rate = 1 - this.sag * 0.12;
    if (t?.src) t.src.playbackRate.value = rate;
    else if (t?.a) t.a.playbackRate = rate;
  }

  _noise(t, len, vol, hp = 2000, dest = this.sfxGain) {
    const c = this.ctx;
    const buf = c.createBuffer(1, Math.max(1, (c.sampleRate * len) | 0), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(dest);
    s.start(t);
  }

  // ----- Lager 3: effekter -----
  sfx(name, arg) {
    if (!this.ctx || this.muted) return;
    const fn = this['_fx_' + name];
    if (fn) fn.call(this, this.ctx.currentTime, arg);
  }

  _tone(type, f0, f1, t, len, vol) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  _fx_door(t) { this._tone('sawtooth', 90, 50, t, 1.4, 0.18); this._noise(t, 1.2, 0.12, 300); }
  _fx_step(t) { this._noise(t, 0.12, 0.2, 900); this._tone('sine', 120, 70, t, 0.1, 0.2); }
  _fx_chime(t, n = 0) { this._tone('sine', N(84 + (n % 5) * 2), N(84 + (n % 5) * 2), t, 0.9, 0.2); }
  _fx_tap(t) { this._tone('triangle', 520, 380, t, 0.08, 0.2); }
  _fx_dart(t) { this._tone('triangle', 900, 300, t, 0.18, 0.2); this._noise(t, 0.1, 0.1, 4000); }
  _fx_glitter(t) { for (let i = 0; i < 7; i++) this._tone('sine', N(88 + ((i * 3) % 9)), N(92 + (i % 5)), t + i * 0.05, 0.25, 0.1); }
  _fx_boom(t) { this._tone('sine', 160, 35, t, 0.6, 0.5); this._noise(t, 0.4, 0.3, 200); }
  _fx_hurt(t) { this._tone('square', 330, 140, t, 0.3, 0.18); this._tone('square', 250, 100, t + 0.1, 0.3, 0.14); }
  _fx_lose(t) { this._tone('sawtooth', 300, 70, t, 0.6, 0.22); }
  _fx_scratch(t) { this._noise(t, 0.35, 0.35, 1500); this._tone('sawtooth', 700, 120, t, 0.3, 0.16); }
  _fx_thump(t) { this._tone('sine', 110, 40, t, 0.3, 0.55); }
  _fx_warn(t) { this._tone('square', 880, 880, t, 0.08, 0.15); this._tone('square', 880, 880, t + 0.14, 0.08, 0.15); }
  _fx_chat(t) { this._tone('sine', 1200, 1500, t, 0.08, 0.14); }
  _fx_frost(t) { this._noise(t, 0.5, 0.2, 5000); this._tone('sine', 2400, 1800, t, 0.5, 0.08); }
  _fx_match(t, n = 0) { this._tone('triangle', N(72 + n * 2), N(72 + n * 2), t, 0.35, 0.22); }
  _fx_spark(t) { this._noise(t, 0.08, 0.25, 6000); this._tone('square', 2000, 600, t, 0.1, 0.08); }
  _fx_snap(t) { this._noise(t, 0.05, 0.35, 3000); this._tone('square', 300, 120, t, 0.08, 0.2); }
  _fx_klonk(t) { this._tone('square', 180, 90, t, 0.25, 0.35); this._tone('sine', 1100, 700, t, 0.4, 0.14); this._noise(t, 0.06, 0.3, 1200); }
  _fx_zoom(t) { this._noise(t, 0.6, 0.18, 800); this._tone('sawtooth', 200, 900, t, 0.6, 0.08); }
  _fx_lock(t) { this._tone('square', 120, 60, t, 0.35, 0.45); this._tone('sine', N(79), N(79), t + 0.05, 0.6, 0.2); }
  /** Dämpar musiken ~30 % (0.5 s ramp) i tankespelen (Inställningar, Candy Crush, Swish). */
  setPuzzleDucking(active) {
    this.puzzleDucked = Boolean(active);
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, now);
    this.musicBus.gain.linearRampToValueAtTime(this.puzzleDucked ? 0.7 : 1.0, now + 0.5);
  }

  /** Formantfiltrerad Pixie-/Nisse-röst i Web Audio (100 % iOS-säker, ingen speechSynthesis). */
  _pixieSyllable(t, f0, f1, dur, vol = 0.22, formant = 1800, vib = 0) {
    const c = this.ctx;
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, f1), t + dur);

    const sub = c.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(f0 * 2.02, t);
    sub.frequency.exponentialRampToValueAtTime(Math.max(120, f1 * 2.02), t + dur);

    if (vib > 0) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = vib;
      lg.gain.value = f0 * 0.055;
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.04);
    }

    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(formant, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(400, formant * 1.18), t + dur);
    bp.Q.value = 3.2;

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(bp);
    sub.connect(bp);
    bp.connect(g).connect(this.sfxGain);
    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.04);
    sub.stop(t + dur + 0.04);
  }

  playSpiritVoice(type = 'talk', opts = {}) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime + (opts.delay || 0);
    if (type === 'laugh') {
      // Studsande 4-stavigt "hi-hi-hiii!"-skratt + kort magiskt glitter-eko
      const notes = [[680, 920, 0.085], [760, 1040, 0.085], [840, 1180, 0.095], [960, 1340, 0.19]];
      let off = 0;
      notes.forEach(([f0, f1, d], idx) => {
        this._pixieSyllable(t + off, f0, f1, d, 0.26, 2100 + idx * 140, 14);
        off += d + 0.025;
      });
      this._tone('sine', 1860, 2480, t + off - 0.06, 0.22, 0.07);
    } else if (type === 'shock' || type === 'hit') {
      // Snärtigt komiskt "oij!" / "aj!"-pip med uppåtgående pitch-ryck
      this._pixieSyllable(t, 640, 1380, 0.13, 0.3, 2400, 18);
      this._pixieSyllable(t + 0.08, 980, 720, 0.09, 0.16, 1950, 0);
    } else if (type === 'shiver') {
      // Dallrande "brrr!"-ljud med snabb pitch-modulering i isskölden
      for (let i = 0; i < 6; i++) {
        this._pixieSyllable(t + i * 0.048, 520 + (i % 2) * 110, 480 + (i % 2) * 90, 0.045, 0.2, 1650, 28);
      }
    } else if (type === 'dizzy') {
      // Yrt, svajande "whoooa..." i kassaskåpet
      this._pixieSyllable(t, 920, 540, 0.48, 0.24, 1700, 9);
      this._pixieSyllable(t + 0.16, 740, 480, 0.36, 0.14, 1500, 11);
    } else if (type === 'escape') {
      // Kaxigt stigande svish-skratt när anden pilar iväg
      this._pixieSyllable(t, 620, 1120, 0.09, 0.24, 2100, 12);
      this._pixieSyllable(t + 0.09, 820, 1640, 0.24, 0.26, 2500, 16);
      this._noise(t + 0.08, 0.22, 0.12, 3200);
    } else {
      // 'talk': 3–5 korta melodiösa Pixie-stavelser (Animal Crossing-känsla)
      const count = opts.syllables || 4;
      const base = [640, 760, 700, 860, 780];
      for (let i = 0; i < count; i++) {
        const f0 = base[i % base.length] + ((Math.random() - 0.5) * 90);
        const f1 = f0 * (i === count - 1 ? 1.24 : 1.08);
        this._pixieSyllable(t + i * 0.075, f0, f1, 0.062, 0.2, 1850 + (i % 3) * 180, 10);
      }
    }
  }

  /** Stigande musikalisk klock-/marimbaskala för Candy Crush-kaskadsteg 1, 2, 3, 4+. */
  playCandyCombo(step = 1) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const scale = [72, 74, 76, 79, 81, 84, 86, 88];
    const idx = Math.max(0, Math.min(scale.length - 1, step - 1));
    const t = this.ctx.currentTime;
    const freq = N(scale[idx]);
    this._tone('triangle', freq, freq, t, 0.34, 0.26);
    this._tone('sine', freq * 2, freq * 2, t, 0.24, 0.12);
    if (step >= 3) {
      const fifth = N(scale[Math.min(scale.length - 1, idx + 2)]);
      this._tone('sine', fifth, fifth, t + 0.04, 0.32, 0.14);
    }
  }

  _fx_fanfare(t) {
    [72, 76, 79, 84, 79, 84, 88].forEach((m, i) => {
      this._tone('triangle', N(m), N(m), t + i * 0.13, 0.5, 0.25);
      this._tone('square', N(m - 12), N(m - 12), t + i * 0.13, 0.4, 0.08);
    });
  }

  /** ORDER #012: Kontinuerlig fångststråle i AR (hum + stigande energisug). */
  startCaptureBeam() {
    this.stopCaptureBeam();
    if (!this.ctx || this.muted) return { update() {}, stop() {} };
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const c = this.ctx;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(280, now);

    lfo.frequency.setValueAtTime(7.5, now);
    lfoGain.gain.setValueAtTime(18, now);
    lfo.connect(lfoGain).connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.12);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc2.start(now);
    lfo.start(now);

    const beam = {
      active: true,
      update: (progress = 0) => {
        if (!beam.active || !this.ctx) return;
        const p = Math.max(0, Math.min(1, progress));
        const t = this.ctx.currentTime;
        osc.frequency.setTargetAtTime(140 + p * 220, t, 0.08);
        osc2.frequency.setTargetAtTime(280 + p * 440, t, 0.08);
        filter.frequency.setTargetAtTime(520 + p * 1400, t, 0.08);
        lfo.frequency.setTargetAtTime(7.5 + p * 9, t, 0.08);
      },
      stop: () => {
        if (!beam.active) return;
        beam.active = false;
        if (this._captureBeam === beam) this._captureBeam = null;
        try {
          const t = c.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          osc.stop(t + 0.14);
          osc2.stop(t + 0.14);
          lfo.stop(t + 0.14);
        } catch { /* redan stoppad */ }
      },
    };
    this._captureBeam = beam;
    return beam;
  }

  stopCaptureBeam() {
    this._captureBeam?.stop?.();
    this._captureBeam = null;
  }

  /** ORDER #012: Energisug + gnistpoff när 3D-anden dras in i Swish-portalen. */
  playCapturePull() {
    this.stopCaptureBeam();
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime;
    this._tone('sine', 780, 180, t, 0.42, 0.24);
    this._tone('triangle', 1240, 320, t + 0.04, 0.36, 0.16);
    this._noise(t, 0.32, 0.16, 1800);
    this._tone('sine', N(84), N(96), t + 0.32, 0.35, 0.2);
  }

  /** ORDER #012: Kristallkrasch / isbrytning i Candy Crush (heavy=true vid helt krossad isruta). */
  playIceCrack(heavy = false) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime;
    this._noise(t, heavy ? 0.22 : 0.13, heavy ? 0.28 : 0.18, 4200);
    const notes = heavy ? [2200, 2950, 3600, 1650] : [2400, 3150];
    notes.forEach((f, i) => {
      this._tone('triangle', f, f * 0.72, t + i * 0.025, heavy ? 0.16 : 0.1, heavy ? 0.14 : 0.1);
    });
    if (heavy) this._tone('sine', 420, 160, t, 0.18, 0.18);
  }
}
