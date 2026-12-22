/** Scen 10 — Swish: 3-lagers djupzoomande kassaskåps-kugghjul + final. */
import { createApp } from './common.js';
import { fullCanvas, drawSpiritArt, el, clamp, Particles, img, isReady } from '../util.js';

const TOP = -Math.PI / 2;
const TAU = Math.PI * 2;
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const ZOOM = 2.2;
// speed (rad/s), halvbredd (rad)
const LAYERS = [
  { speed: 2.0, hw: 0.5 },
  { speed: 1.7, hw: 0.4 },
  { speed: 2.3, hw: 0.3 },
];

export function mount(ctx) {
  const parts = new Particles();
  let slider = null;
  let V = null;
  return createApp({
    ctx,
    title: '💚 Swish — Kassaskåpet',
    init: (help) => ({ status: 'play', t: 0, layer: 0, zoomT: 0, zooming: false, bounce: 0, help, phase: 'safe', slide: 0, misses: 0, vis: 0 }),
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; return s; }
      if (a.type === 'tick') {
        s.t += a.dt;
        s.bounce = Math.max(0, s.bounce - a.dt * 3);
        if (s.zooming) {
          s.zoomT = Math.min(1, s.zoomT + a.dt / 0.9);
          if (s.zoomT >= 1) { s.zooming = false; s.zoomT = 0; s.layer++; }
        }
      }
      if (a.type === 'tap' && s.phase === 'safe' && !s.zooming) {
        const L = LAYERS[s.layer];
        const k = s.help ? 1.5 : 1;
        const sp = L.speed * (s.help ? 0.8 : 1);
        const g1 = TOP + sp * s.t;
        const g2 = TOP - sp * s.t;
        const hw = L.hw * k;
        const ok = s.layer === 1 ? Math.abs(wrap(g1 - TOP)) < hw && Math.abs(wrap(g2 - TOP)) < hw : Math.abs(wrap(g1 - TOP)) < hw;
        if (ok && s.layer === 2) {
          s.layer = 3; s.phase = 'slide';
          ctx.audio.sfx('lock'); ctx.audio.sfx('zoom');
          parts.burst(innerWidth / 2, innerHeight * 0.4, 40, { colors: ['#3fd783', '#fff', '#ffd27a'] });
        } else if (ok) {
          s.zooming = true; s.zoomT = 0;
          ctx.audio.sfx('klonk'); ctx.audio.sfx('zoom');
          parts.burst(innerWidth / 2, innerHeight * 0.4, 30, { colors: ['#ffd27a', '#fff'] });
        } else { s.bounce = 1; s.misses++; ctx.audio.sfx('hurt'); V?.softFail(); }
      }
      if (a.type === 'slide') s.slide = a.v;
      if (a.type === 'caught') { s.status = 'win'; ctx.audio.setMode?.('calm'); /* varm xmas-calm tillbaka */ }
      return s;
    },
    setup(view, dispatch) {
      V = view;
      const cv = fullCanvas(view.body);
      view.cv = cv;
      cv.c.addEventListener('pointerdown', () => { dispatch({ type: 'tap' }); });
      const wrapEl = el('div', '', '<div class="sl-track"><div class="sl-fill"></div><div class="sl-knob">➜</div><div class="sl-txt">Dra för att fånga &amp; ta emot →</div></div>');
      Object.assign(wrapEl.style, { position: 'absolute', left: '0', right: '0', bottom: 'calc(env(safe-area-inset-bottom,0px) + 30px)', padding: '0 24px', display: 'none' });
      const css = el('style', '', `.sl-track{position:relative;height:64px;border-radius:32px;background:#0c4a2a;border:2px solid #3fd783;overflow:hidden}.sl-fill{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#1fa15a,#3fd783);width:64px}.sl-knob{position:absolute;left:4px;top:4px;width:52px;height:52px;border-radius:50%;background:#fff;color:#1fa15a;font-size:26px;display:flex;align-items:center;justify-content:center;font-weight:800;box-shadow:0 4px 14px #0006;touch-action:none}.sl-txt{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:700;pointer-events:none;padding-left:40px}`);
      view.body.append(css, wrapEl);
      slider = wrapEl;
      const knob = wrapEl.querySelector('.sl-knob'), fill = wrapEl.querySelector('.sl-fill'), track = wrapEl.querySelector('.sl-track');
      let drag = false, x0 = 0, pos = 0, raf = 0;
      const max = () => track.clientWidth - 60;
      const setPos = (p) => { pos = clamp(p, 0, max()); knob.style.left = 4 + pos + 'px'; fill.style.width = pos + 60 + 'px'; };
      knob.addEventListener('pointerdown', (e) => { drag = true; x0 = e.clientX - pos; knob.setPointerCapture(e.pointerId); cancelAnimationFrame(raf); });
      knob.addEventListener('pointermove', (e) => {
        if (!drag) return;
        let raw = e.clientX - x0;
        const m = max();
        // litet sista motryck: sista 15 % går trögt
        const lim = m * 0.85;
        if (raw > lim) raw = lim + (raw - lim) * 0.45;
        setPos(raw);
        if (pos >= m * 0.97) {
          drag = false;
          ctx.audio.sfx('fanfare');
          dispatch({ type: 'caught' });
        }
      });
      const release = () => {
        if (!drag) return;
        drag = false;
        const back = () => { setPos(pos * 0.82 - 1); if (pos > 0.5) raf = requestAnimationFrame(back); else setPos(0); };
        back();
      };
      knob.addEventListener('pointerup', release);
      knob.addEventListener('pointercancel', release);
      view.cleanup = () => cv.destroy();
      view.onRestart = () => { setPos(0); wrapEl.style.display = 'none'; };
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.fillStyle = '#07140d'; g.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h * 0.4, R = Math.min(w * 0.42, h * 0.26);
      const zt = s.zooming ? 1 - Math.pow(1 - s.zoomT, 2) : 0;
      const pos = Math.min(2, s.layer + zt);
      // cirkelmaskad kassaskåpsdörr (swish-vault.webp) som djupzoomar med lagren
      const vault = img('swish-vault.webp');
      if (isReady(vault)) {
        const vr = R * 1.55 * Math.pow(1.35, Math.min(3, pos));
        g.save();
        g.beginPath(); g.arc(cx, cy, Math.min(vr, Math.hypot(w, h)), 0, TAU); g.clip();
        g.translate(cx, cy); g.rotate(s.t * 0.05 * (s.layer % 2 ? -1 : 1));
        g.globalAlpha = 0.9;
        g.drawImage(vault, -vr, -vr, vr * 2, vr * 2);
        g.restore();
        g.globalAlpha = 1;
      }
      for (let k = 2; k >= 0; k--) {
        const d = k - pos;
        const scale = Math.pow(ZOOM, -d) * (1 - 0.02 * s.bounce * Math.sin(s.t * 40));
        const alpha = d < 0 ? clamp(1 + d * 1.3, 0, 1) : d === 0 ? 1 : d < 1 ? 1 - 0.65 * d : 0.3 - 0.15 * (d - 1);
        if (alpha <= 0.01) continue;
        drawLayer(g, k, cx, cy, R * scale, alpha, s, d);
      }
      parts.update(g, 0.016);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 16px sans-serif';
      const msg = s.phase === 'slide' ? 'Anden är fångad! Dra för att ta emot ➜' : `Lager ${Math.min(3, s.layer + 1)}/3 — tryck när låsklacken passerar toppen!`;
      g.fillText(msg, w / 2, h * 0.7);
      for (let i = 0; i < 3; i++) { g.fillStyle = i < s.layer ? '#3fd783' : '#ffffff33'; g.beginPath(); g.arc(w / 2 - 24 + i * 24, h * 0.75, 7, 0, 7); g.fill(); }
      if (s.phase === 'slide') slider.style.display = 'block';
    },
  });

  function drawLayer(g, k, cx, cy, R, alpha, s, d) {
    const L = LAYERS[k];
    const sp = L.speed * (s.help ? 0.8 : 1);
    const hw = L.hw * (s.help ? 1.5 : 1);
    g.save();
    g.globalAlpha = alpha;
    g.translate(cx, cy);
    // yttre ring
    g.lineWidth = R * 0.22;
    g.strokeStyle = k === 0 ? '#b88a2e' : k === 1 ? '#9ad3e8' : '#3fd783';
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
    // tänder
    g.fillStyle = g.strokeStyle;
    const ang = k === 1 ? s.t * sp * 0.5 : -s.t * sp * 0.3;
    for (let i = 0; i < 24; i++) { const a = ang + (i / 24) * TAU; g.save(); g.rotate(a); g.fillRect(R * 1.1, -R * 0.04, R * 0.12, R * 0.08); g.restore(); }
    // låsfönster (gap) markering på toppen
    g.strokeStyle = '#fff6'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, R * 1.2, TOP - hw, TOP + hw); g.stroke();
    g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(0, -R * 1.3); g.lineTo(-R * 0.07, -R * 1.45); g.lineTo(R * 0.07, -R * 1.45); g.closePath(); g.fill();
    // markörer
    const mk = (a, col) => { g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, R * 0.11, 0, TAU); g.fill(); g.shadowBlur = 0; };
    if (d >= -0.01 && d < 0.5) {
      if (k === 1) { mk(TOP + sp * s.t, '#fff'); mk(TOP - sp * s.t, '#7ad7ff'); }
      else mk(TOP + sp * s.t, '#fff');
    }
    if (k === 2) drawSpiritArt(g, 0, 0, R * 0.5, s.t, { alpha: s.phase === 'slide' ? 0.75 : 1 });
    g.restore();
  }
}
