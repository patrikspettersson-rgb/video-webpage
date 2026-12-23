/**
 * Scen 6 — Spotify: 3D-balans UTAN pinne (ORDER #006).
 * ORDER #007: inga streck — en ren glödande målcirkel direkt på den lutade 3D-skivan (rotateX ≈ 44°, synlig kant,
 * rörlig ljusglans, guldkula med kontaktskugga). Swish-anden stör redan på första försöket (~2,7 s).
 * Spotify-konsolen (spotify-bg.webp) med snurrande, 3D-lutande vinyl (spotify-vinyl.webp) i skivtallriken.
 * En tung guldkula balanseras i en grön julzon. Lugn gyrokänsla: ~3° dödzon, kraftig lågpass, tröghet.
 * xmas-calm.mp3 går via BiquadFilter + mild playbackRate (audio.setSag) och dämpas när kulan glider mot kanten.
 */
import { createApp } from './common.js';
import { fullCanvas, clamp, img, isReady, drawSprite } from '../util.js';
import { createSpiritActor, spiritPoseName, preloadSpiritPoses } from '../spirit.js';

const DEAD_DEG = 3; // dödzon i grader
const BG_W = 756, BG_H = 1344; // spotify-bg.webp
const TILT_X = 44 * Math.PI / 180, SQ = Math.cos(TILT_X); // skivans rotateX-lutning => vertikal skala
const SPIRIT_S = 2.6;
const SPIRIT_LINES = ['Haha, tappar du takten?!', 'Hoppsan — rullar den?! 😏', 'Jag tar takten, tack!'];
const PLATTER = { x: 378, y: 660, r: 262 }; // skivtallrikens mitt/radie i bakgrundsbilden

/** Gyro (gamma, grader) -> -1..1 med dödzon. */
export function gyroToTilt(gamma) {
  const a = Math.abs(gamma);
  if (a <= DEAD_DEG) return 0;
  return clamp(Math.sign(gamma) * (a - DEAD_DEG) / 26, -1, 1);
}

export function mount(ctx) {
  let cv;
  let onOri;
  return createApp({
    ctx,
    title: '🎵 Spotify — Rädda takten',
    bg: 'spotify-bg.webp',
    fullBody: true,
    init: (help) => ({
      status: 'play', t: 0, n: 0, v: 0, prog: 0, tilt: 0, tiltRaw: 0, warn: 0, nextKick: 7.5, kickSign: 1,
      spNext: 2.7, spirit: 0, spSign: 1, spShoved: false, spLine: 0,
      help, hw: help ? 0.36 : 0.3, rpm: 33, flash: 0, zone: 0,
    }),
    reduce(s, a) {
      switch (a.type) {
        case 'nisse': return { ...s, help: true, hw: 0.36 };
        case 'tilt': s.tiltRaw = a.v; return s;
        case 'tick': {
          const dt = a.dt;
          s.t += dt;
          const calm = s.help ? 0.5 : 1;
          // kraftig mjuk lågpass av gyro/tumspak
          s.tilt += (s.tiltRaw - s.tilt) * (1 - Math.exp(-dt * 4));
          // fysikalisk tröghet: acceleration från lutning, lätt "utåtdrag", seg dämpning
          s.v += (s.tilt * 2.5 + s.n * 0.55 * calm) * dt;
          s.v -= s.v * 1.7 * dt;
          s.nextKick -= dt;
          if (s.nextKick <= 0.9 && s.warn <= 0 && s.nextKick > 0) { s.warn = 0.9; s.kickSign = s.n >= 0 ? 1 : -1; ctx.audio.sfx('warn'); }
          if (s.nextKick <= 0) { s.v += s.kickSign * 1.3 * calm; s.nextKick = 4.2; s.rpm = 40; s.flash = 0.4; ctx.audio.sfx('thump'); }
          if (s.warn > 0) s.warn -= dt;
          // Swish-anden sveper in och knuffar skivan — redan under försök 1
          s.spNext -= dt;
          if (s.spNext <= 0 && s.spirit <= 0) {
            s.spirit = SPIRIT_S; s.spSign = s.n > 0.1 ? -1 : s.n < -0.1 ? 1 : (s.t * 10 | 0) % 2 ? 1 : -1;
            s.spShoved = false; s.spNext = 7; s.spLine = (s.spLine + 1) % SPIRIT_LINES.length;
            ctx.audio.playSpiritVoice?.('laugh');
          }
          if (s.spirit > 0) {
            s.spirit -= dt;
            if (!s.spShoved && s.spirit < SPIRIT_S * 0.55) { s.spShoved = true; s.v += s.spSign * 1.5 * calm; s.flash = 0.3; s.rpm = 42; ctx.audio.sfx('hurt'); }
          }
          s.flash = Math.max(0, s.flash - dt);
          s.rpm += (33 - s.rpm) * dt * 2;
          s.n += s.v * dt;
          s.zone = 0.4 * Math.sin(s.t * 0.55);
          if (Math.abs(s.n - s.zone) <= s.hw) s.prog += 9 * dt; else s.prog = Math.max(0, s.prog - 2.5 * dt);
          if (Math.abs(s.n) >= 1) { s.status = 'lose'; s.loseMsg = 'Kulan rullade av skivan! *skrrratch*'; ctx.audio.sfx('scratch'); }
          else if (s.prog >= 100) { s.prog = 100; s.status = 'win'; ctx.audio.sfx('chime', 2); }
        }
      }
      return s;
    },
    setup(view, dispatch) {
      preloadSpiritPoses();
      cv = fullCanvas(view.body);
      view.cv = cv;
      ctx.audio.setMode?.('calm'); // spotify = xmas-calm genom filtret
      const peekSpirit = createSpiritActor(view.body, { mood: 'laugh', audio: ctx.audio, size: 74, className: 'spirit-peek-spotify' });
      const PEEK_LINES = ['Du tar mig aldrig!', 'Håll takten då!', 'Hihi, lutar det?!'];
      let peekIdx = 0;
      const peekTimer = setInterval(() => {
        peekSpirit.react('laugh');
        peekSpirit.say(PEEK_LINES[peekIdx++ % PEEK_LINES.length], { mood: 'laugh', voice: 'talk', audio: ctx.audio, duration: 2000 });
      }, 4800);
      let joy = null;
      onOri = (e) => { if (e.gamma != null && joy == null) dispatch({ type: 'tilt', v: gyroToTilt(e.gamma) }); };
      window.addEventListener('deviceorientation', onOri);
      // 2D-fallback: tum-styrspak (dra i sidled)
      const x0 = { v: 0 };
      cv.c.addEventListener('pointerdown', (e) => { x0.v = e.clientX; joy = 0; cv.c.setPointerCapture?.(e.pointerId); });
      cv.c.addEventListener('pointermove', (e) => { if (joy == null) return; joy = clamp((e.clientX - x0.v) / 90, -1, 1); dispatch({ type: 'tilt', v: joy }); });
      const up = () => { joy = null; dispatch({ type: 'tilt', v: 0 }); };
      cv.c.addEventListener('pointerup', up);
      cv.c.addEventListener('pointercancel', up);
      view.cleanup = () => { clearInterval(peekTimer); peekSpirit.destroy(); window.removeEventListener('deviceorientation', onOri); cv.destroy(); ctx.audio.setSag(0); ctx.audio.setMode?.('chase'); };
      view.onRestart = () => ctx.audio.setSag(0);
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.clearRect(0, 0, w, h);
      // bakgrunden (cover) -> skärmkoordinater
      const k = Math.max(w / BG_W, h / BG_H);
      const ox = (w - BG_W * k) / 2, oy = (h - BG_H * k) / 2;
      const cx = ox + PLATTER.x * k, cy = oy + PLATTER.y * k, R = PLATTER.r * k;
      const warn = s.warn > 0;
      if (s.flash > 0 || (warn && ((s.t * 12) | 0) % 2)) { g.fillStyle = s.flash > 0 ? '#ff2a4a33' : '#ff6b6b18'; g.fillRect(0, 0, w, h); }
      // ---- 3D-skiva: lutad (rotateX ≈ 44°) med synlig kant, ljusglans, målcirkel och kula i skivans plan
      const vin = img('spotify-vinyl.webp');
      const span = R * 0.78;
      const zc = s.zone * span, zr = s.hw * span; // målcirkelns mitt (lokalt x) och radie
      const inZone = Math.abs(s.n - s.zone) <= s.hw;
      const kr = Math.max(14, R * 0.085);
      const bx = clamp(s.n, -1.05, 1.05) * span;
      const sq = SQ - Math.abs(s.tilt) * 0.05;
      g.save();
      g.translate(cx, cy);
      g.rotate(s.tilt * 0.13); // skivan lutar synligt när spelaren lutar mobilen
      g.scale(1, sq);
      // tjocklek/kant under vinylen
      const T = R * 0.1;
      for (let i = T; i >= 1; i -= 1.5) {
        g.fillStyle = i > T * 0.6 ? '#07070b' : i > T * 0.3 ? '#15151d' : '#232330';
        g.beginPath(); g.arc(0, i, R * 0.97, 0, 7); g.fill();
      }
      g.save();
      g.rotate(s.t * (s.rpm / 33) * 3.3);
      if (isReady(vin)) g.drawImage(vin, -R * 0.98, -R * 0.98, R * 1.96, R * 1.96);
      else { g.fillStyle = '#111'; g.beginPath(); g.arc(0, 0, R * 0.95, 0, 7); g.fill(); g.fillStyle = '#c0392b'; g.beginPath(); g.arc(0, 0, R * 0.3, 0, 7); g.fill(); }
      g.restore();
      // rörlig ljusglans över skivan (klippt till skivan)
      g.save();
      g.beginPath(); g.arc(0, 0, R * 0.96, 0, 7); g.clip();
      const gl = Math.sin(s.t * 0.9 + s.tilt * 2) * R * 0.7;
      const glare = g.createLinearGradient(gl - R * 0.5, -R, gl + R * 0.5, R);
      glare.addColorStop(0, '#fff0'); glare.addColorStop(0.5, '#ffffff38'); glare.addColorStop(1, '#fff0');
      g.fillStyle = glare; g.fillRect(-R, -R, R * 2, R * 2);
      g.restore();
      // ren glödande målcirkel: grön när kulan är inuti, gyllene/rödaktig vid kanten
      const edge = clamp((Math.abs(s.n) - 0.55) / 0.4, 0, 1);
      const col = inZone ? '77,255,154' : edge > 0.5 ? '255,110,90' : '255,210,122';
      const pulse = 0.75 + 0.25 * Math.sin(s.t * 4);
      g.save();
      g.shadowColor = `rgba(${col},0.95)`; g.shadowBlur = 26 * pulse;
      g.lineWidth = Math.max(4, R * 0.028);
      g.strokeStyle = `rgba(${col},${inZone ? 0.95 : 0.8})`;
      g.beginPath(); g.arc(zc, 0, zr, 0, 7); g.stroke();
      g.restore();
      const fillG = g.createRadialGradient(zc, 0, zr * 0.1, zc, 0, zr);
      fillG.addColorStop(0, `rgba(${col},${inZone ? 0.3 : 0.14})`); fillG.addColorStop(1, `rgba(${col},0.02)`);
      g.fillStyle = fillG; g.beginPath(); g.arc(zc, 0, zr, 0, 7); g.fill();
      // kulans mjuka kontaktskugga direkt på skivytan
      g.fillStyle = '#000a';
      g.beginPath(); g.ellipse(bx + kr * 0.25, 0, kr * 1.05, kr * 0.55, 0, 0, 7); g.fill();
      g.fillStyle = '#0005';
      g.beginPath(); g.ellipse(bx + kr * 0.25, 0, kr * 1.6, kr * 0.85, 0, 0, 7); g.fill();
      g.restore();
      // tung guldkula (3D-skuggad) som vilar på skivan — ritas i skärmplan ovanför skivytan
      const sa = s.tilt * 0.13;
      const bxs = cx + Math.cos(sa) * bx, bys = cy + Math.sin(sa) * bx - kr * 0.9;
      const halo = g.createRadialGradient(bxs, bys, kr * 0.4, bxs, bys, kr * 3.2);
      halo.addColorStop(0, inZone ? '#9dffbd88' : '#ffd27a88'); halo.addColorStop(1, '#0000');
      g.fillStyle = halo; g.beginPath(); g.arc(bxs, bys, kr * 3.2, 0, 7); g.fill();
      const ball = g.createRadialGradient(bxs - kr * 0.35, bys - kr * 0.4, kr * 0.1, bxs, bys, kr);
      ball.addColorStop(0, '#fff6c8'); ball.addColorStop(0.35, '#ffd24a'); ball.addColorStop(0.8, '#a8700f'); ball.addColorStop(1, '#5a3503');
      g.fillStyle = ball; g.beginPath(); g.arc(bxs, bys, kr, 0, 7); g.fill();
      // Swish-anden sveper in över skivan med pratbubbla
      if (s.spirit > 0) {
        const p = 1 - s.spirit / SPIRIT_S;
        const inK = 1 - Math.pow(1 - clamp(p / 0.45, 0, 1), 3), outK = clamp((p - 0.75) / 0.25, 0, 1);
        const fromX = cx - s.spSign * (R * 1.9), toX = cx - s.spSign * R * 0.55;
        const sx = fromX + (toX - fromX) * inK + (-s.spSign * outK * R * 1.6);
        const sy = cy - R * 0.55 + Math.sin(s.t * 6) * 6;
        const alpha = 1 - outK;
        const ok = drawSprite(g, spiritPoseName('laugh'), sx, sy, Math.max(46, R * 0.3), s.t, { glow: '#ffd27a', alpha, flip: s.spSign < 0, blend: 'source-over' });
        if (!ok) { g.globalAlpha = alpha; g.font = '56px serif'; g.textAlign = 'center'; g.fillText('👻', sx, sy); g.globalAlpha = 1; }
        const msg = SPIRIT_LINES[s.spLine];
        g.save(); g.globalAlpha = alpha * clamp(p / 0.2, 0, 1);
        g.font = '800 14px sans-serif'; g.textAlign = 'center';
        const tw = g.measureText(msg).width + 24, bxx = clamp(sx, tw / 2 + 6, w - tw / 2 - 6), byy = sy - Math.max(46, R * 0.3) - 26;
        g.fillStyle = '#fffffff0'; g.beginPath(); g.roundRect ? g.roundRect(bxx - tw / 2, byy - 16, tw, 32, 14) : g.rect(bxx - tw / 2, byy - 16, tw, 32); g.fill();
        g.fillStyle = '#222'; g.fillText(msg, bxx, byy + 5);
        g.restore();
      }
      // framsteg
      const gx = w * 0.12, gw = w * 0.76, gy = h * 0.86;
      g.fillStyle = '#000a'; g.fillRect(gx - 6, gy - 8, gw + 12, 28);
      g.fillStyle = '#ffffff22'; g.fillRect(gx, gy, gw, 12);
      g.fillStyle = '#2ecc71'; g.fillRect(gx, gy, gw * s.prog / 100, 12);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 15px sans-serif';
      g.fillText(`${Math.floor(s.prog)} %`, w / 2, gy + 38);
      g.font = '13px sans-serif'; g.globalAlpha = 0.85;
      g.fillStyle = '#ffe9a8';
      g.fillText('Luta mobilen (eller dra med tummen) — håll kulan i det gröna!', w / 2, h * 0.07 + 34);
      g.globalAlpha = 1;
      if (warn) { g.fillStyle = '#ff6b6b'; g.font = '800 26px sans-serif'; g.fillText('⚠ BASSTÖT!', w / 2, cy - R * SQ - 24); }
      ctx.audio.setSag(s.status === 'play' ? clamp((Math.abs(s.n) - 0.5) / 0.45, 0, 1) : 0);
    },
  });
}
