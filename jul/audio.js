/**
 * AudioDirector — 3-lagers ljudregi (ORDER #005, Del B).
 *  Lager 1: stämningsfull procedurell julmusik (speldosa + mjuka ackord)
 *  Lager 2: minnesljudet (memories-audio.mp3) — endast när lyktbilder visas
 *  Lager 3: uptempo jaktmusik + scen-specifika ljudeffekter
 */
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);

// "God Jul"-liknande egen melodi (C-dur/pentatonisk), MIDI-noter; 0 = paus. 8 takter à 4 slag.
const CALM_MELODY = [
  72, 0, 76, 79, 77, 0, 76, 74, 72, 0, 74, 76, 74, 0, 0, 0,
  79, 0, 81, 79, 77, 0, 76, 77, 79, 0, 76, 72, 74, 0, 0, 0,
];
const CALM_CHORDS = [[48, 55, 64], [53, 57, 65], [48, 55, 64], [55, 59, 62]]; // en per 8 steg
const CHASE_MELODY = [
  76, 79, 76, 72, 74, 77, 74, 71, 72, 76, 79, 84, 83, 79, 77, 74,
  76, 79, 76, 72, 74, 77, 74, 71, 72, 79, 76, 72, 67, 71, 74, 79,
];
const CHASE_BASS = [36, 36, 43, 43, 41, 41, 43, 43];

export class AudioDirector {
  constructor(memoriesUrl) {
    this.memoriesUrl = memoriesUrl;
    this.ctx = null;
    this.muted = false;
    this.mode = 'off'; // 'off' | 'calm' | 'chase'
    this.sag = 0; // 0..1 (Spotify tonsvaj)
    this._step = 0;
    this._next = 0;
    this._timer = null;
    this.memEl = null;
    this.memoriesActive = false;
  }

  /** Måste anropas direkt i ett användarklick (iOS). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(c.destination);
      this.musicLP = c.createBiquadFilter();
      this.musicLP.type = 'lowpass';
      this.musicLP.frequency.value = 9000;
      this.musicGain = c.createGain();
      this.musicGain.gain.value = 0.5;
      this.musicGain.connect(this.musicLP).connect(this.master);
      this.sfxGain = c.createGain();
      this.sfxGain.gain.value = 0.8;
      this.sfxGain.connect(this.master);
      this.memGain = c.createGain();
      this.memGain.gain.value = 0;
      this.memGain.connect(this.master);
      // HTMLAudio (låses upp i samma klick)
      this.memEl = new Audio(this.memoriesUrl);
      this.memEl.loop = true;
      this.memEl.preload = 'auto';
      this.memEl.crossOrigin = 'anonymous';
      try {
        this.memSrc = c.createMediaElementSource(this.memEl);
        this.memSrc.connect(this.memGain);
      } catch { /* faller tillbaka på element-volym */ }
      this.memEl.play().then(() => this.memEl.pause()).catch(() => {});
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    if (this.memEl && !this.memSrc) this.memEl.muted = m;
  }

  // ----- Musik -----
  setMode(mode) {
    if (!this.ctx || mode === this.mode) return;
    this.mode = mode;
    this._step = 0;
    this._next = this.ctx.currentTime + 0.1;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(mode === 'off' ? 0 : mode === 'chase' ? 0.42 : 0.5, t, 0.4);
    if (!this._timer) this._timer = setInterval(() => this._schedule(), 60);
  }

  _schedule() {
    const c = this.ctx;
    if (!c || this.mode === 'off') return;
    const dur = this.mode === 'chase' ? 0.19 : 0.36;
    while (this._next < c.currentTime + 0.25) {
      this._playStep(this._step, this._next, dur);
      this._step++;
      this._next += dur;
    }
  }

  _osc(type, freq, t, len, vol, dest) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    if (this.sag > 0) o.detune.value = -this.sag * 700;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  _playStep(i, t, dur) {
    const d = this.musicGain;
    if (this.mode === 'calm') {
      const m = CALM_MELODY[i % CALM_MELODY.length];
      if (m) {
        this._osc('sine', N(m), t, 1.1, 0.35, d);
        this._osc('sine', N(m + 12), t, 0.5, 0.12, d); // speldosa-klang
      }
      if (i % 8 === 0) {
        const ch = CALM_CHORDS[(i / 8) % CALM_CHORDS.length | 0];
        ch.forEach((n) => this._osc('triangle', N(n), t, dur * 7, 0.09, d));
      }
    } else {
      const m = CHASE_MELODY[i % CHASE_MELODY.length];
      this._osc('square', N(m), t, dur * 0.9, 0.07, d);
      if (i % 2 === 0) this._osc('triangle', N(CHASE_BASS[(i / 2) % CHASE_BASS.length | 0]), t, dur * 1.8, 0.28, d);
      if (i % 4 === 2) this._noise(t, 0.05, 0.12, 6000, d);
      if (i % 8 === 0) this._osc('sine', 60, t, 0.2, 0.4, d);
    }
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

  fullVolume() {
    if (this.ctx) this.musicGain.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.8);
  }

  /** Spotify: 0 = normalt, 1 = maximalt svaj/burkigt. */
  setSag(v) {
    this.sag = Math.max(0, Math.min(1, v));
    if (this.musicLP) this.musicLP.frequency.setTargetAtTime(9000 - this.sag * 8200, this.ctx.currentTime, 0.1);
  }

  // ----- Lager 2: minnesljud -----
  memoriesIn() {
    if (!this.ctx || this.memoriesActive) return;
    this.memoriesActive = true;
    const t = this.ctx.currentTime;
    this.memEl.currentTime = 0;
    this.memEl.play().catch(() => {});
    if (this.memSrc) this.memGain.gain.setTargetAtTime(0.9, t, 0.27);
    this.musicGain.gain.setTargetAtTime(0.06, t, 0.27);
  }

  memoriesOut() {
    if (!this.ctx || !this.memoriesActive) return;
    this.memoriesActive = false;
    const t = this.ctx.currentTime;
    if (this.memSrc) this.memGain.gain.setTargetAtTime(0, t, 0.27);
    this.musicGain.gain.setTargetAtTime(this.mode === 'chase' ? 0.42 : 0.5, t, 0.27);
    setTimeout(() => { if (!this.memoriesActive) this.memEl.pause(); }, 1200);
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
  _fx_fanfare(t) {
    [72, 76, 79, 84, 79, 84, 88].forEach((m, i) => {
      this._tone('triangle', N(m), N(m), t + i * 0.13, 0.5, 0.25);
      this._tone('square', N(m - 12), N(m - 12), t + i * 0.13, 0.4, 0.08);
    });
  }
}
