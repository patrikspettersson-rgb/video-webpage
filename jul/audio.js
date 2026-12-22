/**
 * AudioDirector — riktig 3-spårs ljudregi (ORDER #006, Del 2).
 *  Spår 1: xmas-calm.mp3 (loop)  — Narnia, vandring, julhälsning, vinst, Spotify (via BiquadFilter + playbackRate)
 *  Spår 2: memories-audio.mp3    — korsfadas in under lyktornas minnen
 *  Spår 3: xmas-chase.mp3 (loop) — från andens rymning genom AR, Jul-OS och apparna
 *  + korta Web Audio-ljudeffekter. Ingen syntetisk bakgrundsmusik.
 */
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
const XFADE = 0.8; // sek korsfadning
const LEVEL = { calm: 0.85, memories: 0.9, chase: 0.8 };

export class AudioDirector {
  /** @param {string} memoriesUrl URL till memories-audio.mp3 (calm/chase hämtas från samma katalog) */
  constructor(memoriesUrl) {
    this.urls = {
      calm: memoriesUrl.replace('memories-audio.mp3', 'xmas-calm.mp3'),
      memories: memoriesUrl,
      chase: memoriesUrl.replace('memories-audio.mp3', 'xmas-chase.mp3'),
    };
    this.ctx = null;
    this.muted = false;
    this.mode = 'off'; // 'off' | 'calm' | 'chase'
    this.sag = 0; // 0..1 (Spotify: låg = varmt, hög = dämpat/svajigt)
    this.memoriesActive = false;
    this.tracks = {};
  }

  /** Måste anropas direkt i ett användarklick (iOS/Safari). Skapar och låser upp alla tre spåren. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(c.destination);
      this.sfxGain = c.createGain();
      this.sfxGain.gain.value = 0.8;
      this.sfxGain.connect(this.master);
      // Calm-spåret går via ett lågpassfilter (Spotify-appen styr det via setSag)
      this.calmFilter = c.createBiquadFilter();
      this.calmFilter.type = 'lowpass';
      this.calmFilter.frequency.value = 20000;
      this.calmFilter.Q.value = 0.7;
      this.calmFilter.connect(this.master);
      for (const k of ['calm', 'memories', 'chase']) {
        const a = new Audio(this.urls[k]);
        a.loop = true;
        a.preload = 'auto';
        a.crossOrigin = 'anonymous';
        const gain = c.createGain();
        gain.gain.value = 0;
        let routed = true;
        try {
          c.createMediaElementSource(a).connect(gain);
          gain.connect(k === 'calm' ? this.calmFilter : this.master);
        } catch { routed = false; a.volume = 0; }
        this.tracks[k] = { a, gain, routed };
        // Låses upp i samma klick: starta+pausa
        a.play().then(() => a.pause()).catch(() => {});
      }
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    for (const t of Object.values(this.tracks)) if (!t.routed) t.a.muted = m;
  }

  _fade(k, target, secs = XFADE) {
    const t = this.tracks[k];
    if (!t) return;
    const now = this.ctx.currentTime;
    if (target > 0 && t.a.paused) t.a.play().catch(() => {});
    if (t.routed) {
      t.gain.gain.cancelScheduledValues(now);
      t.gain.gain.setValueAtTime(t.gain.gain.value, now);
      t.gain.gain.linearRampToValueAtTime(target, now + secs);
    } else {
      t.a.volume = target;
    }
    clearTimeout(t.stop);
    if (target === 0) t.stop = setTimeout(() => { if (this._want(k) === 0) t.a.pause(); }, secs * 1000 + 150);
  }

  _want(k) {
    if (k === 'memories') return this.memoriesActive ? 1 : 0;
    return this.mode === k && !this.memoriesActive ? 1 : 0;
  }

  _apply() {
    if (!this.ctx) return;
    for (const k of ['calm', 'memories', 'chase']) this._fade(k, this._want(k) ? LEVEL[k] : 0);
  }

  /** 'calm' | 'chase' | 'off' — korsfadar mellan spåren (~0,8 s). */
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
    const a = this.tracks.calm?.a;
    if (a) a.playbackRate = 1 - this.sag * 0.12;
  }

  // ----- Spår 2: minnesljud -----
  memoriesIn() {
    if (!this.ctx || this.memoriesActive) return;
    this.memoriesActive = true;
    const m = this.tracks.memories;
    if (m) m.a.currentTime = 0;
    this._apply();
  }

  memoriesOut() {
    if (!this.ctx || !this.memoriesActive) return;
    this.memoriesActive = false;
    this._apply();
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
  _fx_fanfare(t) {
    [72, 76, 79, 84, 79, 84, 88].forEach((m, i) => {
      this._tone('triangle', N(m), N(m), t + i * 0.13, 0.5, 0.25);
      this._tone('square', N(m - 12), N(m - 12), t + i * 0.13, 0.4, 0.08);
    });
  }
}
