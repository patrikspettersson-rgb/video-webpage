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
    this.voiceDucked = false;
    this._voiceDuckTimer = 0;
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
      this.sfxGain.gain.value = 0.85;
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
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const fn = this['_fx_' + name];
    if (fn) fn.call(this, this.ctx.currentTime, arg);
  }

  _tone(type, f0, f1, t, len, vol, dest = this.sfxGain) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(dest);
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

  _syncMusicBusGain(rampSecs = 0.25) {
    if (!this.ctx) return;
    const target = this.puzzleDucked ? 0.7 : 1.0;
    if (this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, now);
      this.musicBus.gain.linearRampToValueAtTime(target, now + rampSecs);
    }
    for (const k of KEYS) {
      const t = this.tracks[k];
      if (t?.a && !t.routed) t.a.volume = this._want(k) ? LEVEL[k] * target : 0;
    }
  }

  /** Dämpar musiken ~30 % (0.5 s ramp) i tankespelen (Inställningar, Candy Crush, Swish). */
  setPuzzleDucking(active) {
    this.puzzleDucked = Boolean(active);
    this._syncMusicBusGain(0.5);
  }

  /** Bakåtkompatibel no-op: ingen aggressiv ducking-pumpning så bakgrundsmusiken flyter jämnt. */
  duckForVoice() {
    this.voiceDucked = false;
  }

  /** Ren, mjuk musikalisk ton (celesta / klockspel / marimba) med mjuk attack & decay. */
  _bellNote(t, freq, dur, vol = 0.16, { wave = 'sine', overtone = 0.32, attack = 0.008, slideTo = null } = {}) {
    const c = this.ctx;
    const dest = this.sfxGain;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.04);

    if (overtone > 0) {
      const o2 = c.createOscillator();
      const g2 = c.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, t);
      if (slideTo) o2.frequency.exponentialRampToValueAtTime(Math.max(80, slideTo * 2), t + dur);
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.linearRampToValueAtTime(vol * overtone, t + Math.min(attack, dur * 0.3));
      g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.72);
      o2.connect(g2).connect(dest);
      o2.start(t);
      o2.stop(t + dur + 0.04);
    }
  }

  /** Rena, varma musikaliska tecknad-film-/juleffekter (0 formantsyntes, 0 skrap). */
  playSpiritVoice(type = 'talk', opts = {}) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime + (opts.delay || 0);
    if (type === 'laugh') {
      // Lekfull, studsig 3-tons dur-triol i celesta/pizzicato
      [84, 88, 91].forEach((m, i) => {
        this._bellNote(t + i * 0.085, N(m), 0.22, 0.16, { wave: 'triangle', overtone: 0.28 });
      });
    } else if (type === 'hot') {
      // Kort, mjukt varmt pop/gnistljud (marimba + ljus klockton)
      this._bellNote(t, N(72), 0.16, 0.15, { wave: 'triangle', overtone: 0.18, slideTo: N(79) });
      this._bellNote(t + 0.06, N(88), 0.22, 0.12, { wave: 'sine', overtone: 0.35 });
    } else if (type === 'shiver') {
      // 3 lätta, krispiga höga iskristall-klocktoner
      [96, 98, 100].forEach((m, i) => {
        this._bellNote(t + i * 0.095, N(m), 0.26, 0.11, { wave: 'sine', overtone: 0.4 });
      });
    } else if (type === 'shock' || type === 'hit') {
      // Snärtigt, tydligt tecknat boing/gnist-pling
      this._bellNote(t, N(74), 0.18, 0.18, { wave: 'sine', overtone: 0.22, slideTo: N(89) });
      this._bellNote(t + 0.06, N(91), 0.24, 0.14, { wave: 'triangle', overtone: 0.35 });
    } else if (type === 'dizzy') {
      // Mjukt, lekfullt svajande harpa-/speldose-glissando
      [88, 84, 86, 81, 79].forEach((m, i) => {
        this._bellNote(t + i * 0.08, N(m), 0.28, 0.13, { wave: 'sine', overtone: 0.3 });
      });
    } else if (type === 'escape') {
      // Snabbt, magiskt uppåtgående stjärnstoft-svep
      [79, 83, 86, 91, 95].forEach((m, i) => {
        this._bellNote(t + i * 0.05, N(m), 0.24, 0.14, { wave: 'sine', overtone: 0.38 });
      });
    } else {
      // 'talk': diskret, mjuk 2-tons klockspels-pop när en pratbubbla dyker upp
      this._bellNote(t, N(79), 0.14, 0.1, { wave: 'sine', overtone: 0.22 });
      this._bellNote(t + 0.065, N(84), 0.18, 0.11, { wave: 'sine', overtone: 0.25 });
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
