/**
 * Scen 6 — Spotify: 3D-balans UTAN pinne (ORDER #006).
 * Spotify-konsolen (spotify-bg.webp) med snurrande, 3D-lutande vinyl (spotify-vinyl.webp) i skivtallriken.
 * En tung guldkula balanseras i en grön julzon. Lugn gyrokänsla: ~3° dödzon, kraftig lågpass, tröghet.
 * xmas-calm.mp3 går via BiquadFilter + mild playbackRate (audio.setSag) och dämpas när kulan glider mot kanten.
 */
import { createApp } from './common.js';
import { fullCanvas, clamp, img, isReady } from '../util.js';

const DEAD_DEG = 3; // dödzon i grader
const BG_W = 756, BG_H = 1344; // spotify-bg.webp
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
      status: 'play', t: 0, n: 0, v: 0, prog: 0, tilt: 0, tiltRaw: 0, warn: 0, nextKick: 4, kickSign: 1,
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
      cv = fullCanvas(view.body);
      view.cv = cv;
      ctx.audio.setMode?.('calm'); // spotify = xmas-calm genom filtret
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
      view.cleanup = () => { window.removeEventListener('deviceorientation', onOri); cv.destroy(); ctx.audio.setSag(0); ctx.audio.setMode?.('chase'); };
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
      // 3D-lutande snurrande vinyl
      const vin = img('spotify-vinyl.webp');
      g.save();
      g.translate(cx, cy);
      g.transform(1 - Math.abs(s.tilt) * 0.05, -s.tilt * 0.05, -s.tilt * 0.06, 1 - Math.abs(s.tilt) * 0.03, 0, 0);
      g.rotate(s.t * (s.rpm / 33) * 3.3);
      if (isReady(vin)) g.drawImage(vin, -R * 0.98, -R * 0.98, R * 1.96, R * 1.96);
      else { g.fillStyle = '#111'; g.beginPath(); g.arc(0, 0, R * 0.95, 0, 7); g.fill(); g.fillStyle = '#c0392b'; g.beginPath(); g.arc(0, 0, R * 0.3, 0, 7); g.fill(); }
      g.restore();
      // grön julzon (vertikalt band klippt till skivan)
      const span = R * 0.78;
      const zc = cx + s.zone * span, zw = s.hw * span;
      g.save();
      g.beginPath(); g.arc(cx, cy, R * 0.95, 0, 7); g.clip();
      const zg = g.createLinearGradient(zc - zw, 0, zc + zw, 0);
      zg.addColorStop(0, '#2ecc7100'); zg.addColorStop(0.5, s.help ? '#4dff9acc' : '#2ecc7199'); zg.addColorStop(1, '#2ecc7100');
      g.fillStyle = zg; g.fillRect(zc - zw, cy - R, zw * 2, R * 2);
      g.strokeStyle = '#8dffb5aa'; g.lineWidth = 2; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(zc - zw, cy - R); g.lineTo(zc - zw, cy + R); g.moveTo(zc + zw, cy - R); g.lineTo(zc + zw, cy + R); g.stroke();
      g.restore();
      // tung lysande guldkula
      const bx = cx + clamp(s.n, -1.05, 1.05) * span, by = cy + Math.sin(s.t * 2) * 2;
      const kr = Math.max(14, R * 0.085);
      const inZone = Math.abs(s.n - s.zone) <= s.hw;
      const halo = g.createRadialGradient(bx, by, kr * 0.4, bx, by, kr * 3.2);
      halo.addColorStop(0, inZone ? '#9dffbd88' : '#ffd27a88'); halo.addColorStop(1, '#0000');
      g.fillStyle = halo; g.beginPath(); g.arc(bx, by, kr * 3.2, 0, 7); g.fill();
      g.fillStyle = '#0006'; g.beginPath(); g.ellipse(bx + kr * 0.3, by + kr * 0.9, kr * 0.9, kr * 0.35, 0, 0, 7); g.fill();
      const ball = g.createRadialGradient(bx - kr * 0.35, by - kr * 0.4, kr * 0.1, bx, by, kr);
      ball.addColorStop(0, '#fff6c8'); ball.addColorStop(0.35, '#ffd24a'); ball.addColorStop(1, '#7a4a05');
      g.fillStyle = ball; g.beginPath(); g.arc(bx, by, kr, 0, 7); g.fill();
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
      if (warn) { g.fillStyle = '#ff6b6b'; g.font = '800 26px sans-serif'; g.fillText('⚠ BASSTÖT!', w / 2, cy - R - 12); }
      ctx.audio.setSag(s.status === 'play' ? clamp((Math.abs(s.n) - 0.5) / 0.45, 0, 1) : 0);
    },
  });
}
