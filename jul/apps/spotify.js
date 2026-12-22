/** Scen 6 — Spotify: Gyro-balans & "Rädda takten". */
import { createApp } from './common.js';
import { fullCanvas, clamp, drawSpirit } from '../util.js';

export function mount(ctx) {
  let cv;
  let onOri, onDown, onMove, onUp;
  return createApp({
    ctx,
    title: '🎵 Spotify — Rädda takten',
    init: (help) => ({
      status: 'play', t: 0, n: 0, v: 0, prog: 0, tilt: 0, warn: 0, nextKick: 3, kickSign: 1,
      help, hw: help ? 0.3 : 0.24, rpm: 33, flash: 0,
    }),
    reduce(s, a) {
      switch (a.type) {
        case 'nisse': return { ...s, help: true, hw: 0.3 };
        case 'tilt': return { ...s, tilt: a.v };
        case 'tick': {
          const dt = a.dt;
          s.t += dt;
          const calm = s.help ? 0.5 : 1;
          s.v += (s.tilt * 3.4 + s.n * 1.0 * calm) * dt;
          s.v -= s.v * 2.4 * dt;
          s.nextKick -= dt;
          if (s.nextKick <= 0.6 && s.warn <= 0 && s.nextKick > 0) { s.warn = 0.6; s.kickSign = s.n >= 0 ? 1 : -1; ctx.audio.sfx('warn'); }
          if (s.nextKick <= 0) { s.v += s.kickSign * 2.6 * calm; s.nextKick = 3; s.rpm = 45; s.flash = 0.5; ctx.audio.sfx('thump'); }
          if (s.warn > 0) s.warn -= dt;
          s.flash = Math.max(0, s.flash - dt);
          s.rpm += (33 - s.rpm) * dt * 3;
          s.n += s.v * dt;
          const z = 0.45 * Math.sin(s.t * 0.7);
          s.zone = z;
          if (Math.abs(s.n - z) <= s.hw) s.prog += 10 * dt; else s.prog = Math.max(0, s.prog - 3 * dt);
          if (Math.abs(s.n) >= 1) { s.status = 'lose'; s.loseMsg = 'Nålen åkte av skivan! *skrrratch*'; ctx.audio.sfx('scratch'); }
          else if (s.prog >= 100) { s.prog = 100; s.status = 'win'; ctx.audio.sfx('chime', 2); }
        }
      }
      return s;
    },
    setup(view, dispatch) {
      cv = fullCanvas(view.body);
      view.cv = cv;
      let joy = null;
      onOri = (e) => { if (e.gamma != null && joy == null) dispatch({ type: 'tilt', v: clamp(e.gamma / 28, -1, 1) }); };
      window.addEventListener('deviceorientation', onOri);
      // 2D-fallback: tum-styrspak (dra i sidled)
      const x0 = { v: 0 };
      onDown = (e) => { x0.v = e.clientX; joy = 0; cv.c.setPointerCapture?.(e.pointerId); };
      onMove = (e) => { if (joy == null) return; joy = clamp((e.clientX - x0.v) / 70, -1, 1); dispatch({ type: 'tilt', v: joy }); };
      onUp = () => { joy = null; dispatch({ type: 'tilt', v: 0 }); };
      cv.c.addEventListener('pointerdown', onDown);
      cv.c.addEventListener('pointermove', onMove);
      cv.c.addEventListener('pointerup', onUp);
      cv.c.addEventListener('pointercancel', onUp);
      view.cleanup = () => { window.removeEventListener('deviceorientation', onOri); cv.destroy(); ctx.audio.setSag(0); };
      view.onRestart = () => ctx.audio.setSag(0);
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.clearRect(0, 0, w, h);
      const warn = s.warn > 0;
      g.fillStyle = s.flash > 0 ? '#3a0a18' : warn && ((s.t * 14) | 0) % 2 ? '#2a0a10' : '#10091f';
      g.fillRect(0, 0, w, h);
      // skiva
      const cx = w / 2, cy = h * 0.36, R = Math.min(w * 0.38, h * 0.2);
      g.save(); g.translate(cx, cy); g.rotate(s.t * (s.rpm / 33) * 3);
      g.fillStyle = '#111'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      for (let r = R * 0.35; r < R; r += 7) { g.strokeStyle = '#ffffff12'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
      g.fillStyle = '#c0392b'; g.beginPath(); g.arc(0, 0, R * 0.32, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = `${R * 0.2}px sans-serif`; g.textAlign = 'center'; g.fillText('🎄', 0, R * 0.07);
      g.restore();
      drawSpirit(g, cx + R * 0.9, cy - R * 0.9, 16, s.t);
      // tonarm
      g.strokeStyle = '#ddd'; g.lineWidth = 5; g.beginPath(); g.moveTo(w * 0.9, cy - R); g.lineTo(cx + R * 0.45 + s.n * R * 0.5, cy - R * 0.1); g.stroke();
      // mätare
      const gx = w * 0.1, gw = w * 0.8, gy = h * 0.66;
      g.fillStyle = '#ffffff18'; g.fillRect(gx, gy - 14, gw, 28);
      g.fillStyle = '#e74c3c88'; g.fillRect(gx, gy - 14, gw * 0.04, 28); g.fillRect(gx + gw * 0.96, gy - 14, gw * 0.04, 28);
      const zc = gx + gw * (0.5 + (s.zone || 0) / 2), zw = gw * s.hw / 2;
      g.fillStyle = '#2ecc71'; g.fillRect(zc - zw, gy - 14, zw * 2, 28);
      const nx = gx + gw * (0.5 + s.n / 2);
      g.fillStyle = '#ffd27a'; g.shadowColor = '#ffd27a'; g.shadowBlur = 14;
      g.beginPath(); g.moveTo(nx, gy - 26); g.lineTo(nx + 10, gy - 40); g.lineTo(nx - 10, gy - 40); g.closePath(); g.fill();
      g.fillRect(nx - 2, gy - 26, 4, 52); g.shadowBlur = 0;
      // progress
      g.fillStyle = '#ffffff22'; g.fillRect(gx, h * 0.76, gw, 14);
      g.fillStyle = '#2ecc71'; g.fillRect(gx, h * 0.76, gw * s.prog / 100, 14);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 16px sans-serif';
      g.fillText(`${Math.floor(s.prog)} %`, w / 2, h * 0.76 + 36);
      g.font = '14px sans-serif'; g.globalAlpha = 0.75;
      g.fillText('Luta mobilen (eller dra med tummen) — håll nålen i det gröna!', w / 2, h * 0.9);
      g.globalAlpha = 1;
      if (warn) { g.fillStyle = '#ff6b6b'; g.font = '800 30px sans-serif'; g.fillText('⚠ 45 RPM!', w / 2, h * 0.58); }
      ctx.audio.setSag(s.status === 'play' ? clamp((Math.abs(s.n) - 0.45) / 0.5, 0, 1) : 0);
    },
  });
}
