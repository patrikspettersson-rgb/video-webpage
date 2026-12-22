/** Scen 7 — Instagram: Action & Span, "Kapa Live-sändningen!" */
import { createApp } from './common.js';
import { fullCanvas, drawSpirit, rand, Particles } from '../util.js';

const AR = 1.8;
const COMMENTS = [
  '🔥 Live från nissens verkstad!', 'Den äkta blinkar med vänster öga!', 'Skjut inte på den med solglasögon!',
  'Haha den där tomten har fel luva 😂', 'Den äkta släpper guldstänk ✨', 'Snabba på, sändningen går ut!',
  'Är det en ande?? 👻', 'Kapa sändningen!!', 'Titta efter glittret!',
];

function spawn(kind, real) {
  return { kind, x: rand(0.15, 0.85), y: rand(0.2, 1.3), vx: rand(-0.25, 0.25), vy: rand(-0.2, 0.2), real };
}

function layout(help) {
  const n = 2 + (Math.random() < 0.5 ? 1 : 0);
  const clones = Array.from({ length: n }, (_, i) => spawn(i % 2 ? 'hat2' : 'shades', false));
  return { real: spawn('real', true), clones };
}

export function mount(ctx) {
  const parts = new Particles();
  return createApp({
    ctx,
    title: '📷 Instagram Live — Kapa sändningen!',
    init(help) {
      const total = help ? 20 : 15;
      return { status: 'play', t: 0, total, time: total, hits: 0, streak: 0, slow: 0, shadow: 0, pen: 0, help, comments: [COMMENTS[0]], cNext: 1.5, ...layout(help), fx: [] };
    },
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; s.time += 5; s.total += 5; return s; }
      if (a.type === 'tick') {
        const dt = a.dt * (s.slow > 0 ? 0.35 : 1);
        s.t += a.dt;
        s.slow = Math.max(0, s.slow - a.dt);
        s.shadow = Math.max(0, s.shadow - a.dt);
        s.time -= dt;
        for (const e of [s.real, ...s.clones]) {
          e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.x < 0.1 || e.x > 0.9) e.vx *= -1;
          if (e.y < 0.18 || e.y > 1.35) e.vy *= -1;
          if (Math.random() < dt * 0.8) { e.vx = rand(-0.35, 0.35); e.vy = rand(-0.3, 0.3); }
          e.x = Math.min(0.92, Math.max(0.08, e.x)); e.y = Math.min(1.4, Math.max(0.15, e.y));
        }
        if (Math.random() < dt * 14) parts.burst(s.real.x * innerWidth, s.real.y / AR * innerHeight, 1, { min: 10, max: 40, size: 3, colors: ['#ffd27a'], g: 60 });
        s.cNext -= a.dt;
        if (s.cNext <= 0) { s.comments.push(COMMENTS[(Math.random() * COMMENTS.length) | 0]); if (s.comments.length > 4) s.comments.shift(); s.cNext = 2.2; ctx.audio.sfx('chat'); }
        s.fx = s.fx.filter((f) => (f.t += a.dt) < 0.8);
        const send = Math.min(100, (1 - s.time / s.total) * 100 + s.pen);
        s.send = send;
        if (send >= 100 || s.time <= 0) { s.status = 'lose'; s.loseMsg = 'Sändningen gick ut — anden hann skicka!'; }
      }
      if (a.type === 'tap' && s.shadow <= 0) {
        ctx.audio.sfx('dart');
        const hit = [s.real, ...s.clones].map((e) => ({ e, d: Math.hypot(e.x - a.x, e.y - a.y) })).sort((p, q) => p.d - q.d)[0];
        if (hit.d < 0.13) {
          if (hit.e.real) {
            s.hits++; s.streak++;
            ctx.audio.sfx('glitter');
            s.fx.push({ x: hit.e.x, y: hit.e.y, t: 0, txt: '✨ ' + s.hits + '/5' });
            if (s.streak >= 2) { s.slow = 1.2; s.streak = 0; }
            if (s.hits >= 5) { s.status = 'win'; ctx.audio.sfx('chime', 3); }
            else Object.assign(s, layout(s.help), { hits: s.hits });
          } else {
            s.streak = 0; s.shadow = 1.5; s.pen += 15; ctx.audio.sfx('frost');
            s.fx.push({ x: hit.e.x, y: hit.e.y, t: 0, txt: '❄' });
          }
        } else s.streak = 0;
      }
      return s;
    },
    setup(view, dispatch) {
      const cv = fullCanvas(view.body);
      view.cv = cv;
      view.cleanup = () => cv.destroy();
      view.onRestart = () => parts.p.length = 0;
      view.body.style.touchAction = 'none';
      cv.c.addEventListener('pointerdown', (e) => {
        const r = cv.c.getBoundingClientRect();
        dispatch({ type: 'tap', x: (e.clientX - r.left) / r.width, y: ((e.clientY - r.top) / r.height) * AR });
      });
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#2a1450'); bg.addColorStop(1, '#4a1030');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      const px = (x) => x * w, py = (y) => (y / AR) * h;
      for (const c of s.clones) {
        drawSpirit(g, px(c.x), py(c.y), 30, s.t + c.x, { shades: c.kind === 'shades', hat2: c.kind === 'hat2', color: '#aab' });
        if (s.help) { g.strokeStyle = '#ff4d4d'; g.lineWidth = 3; g.beginPath(); g.arc(px(c.x), py(c.y), 52, 0, 7); g.stroke(); g.fillStyle = '#ff4d4d'; g.font = '700 22px sans-serif'; g.textAlign = 'center'; g.fillText('✖', px(c.x), py(c.y) - 58); }
      }
      drawSpirit(g, px(s.real.x), py(s.real.y), 30, s.t, { wink: true });
      if (s.help) { g.strokeStyle = '#2ecc71'; g.lineWidth = 3; g.beginPath(); g.arc(px(s.real.x), py(s.real.y), 52, 0, 7); g.stroke(); }
      parts.update(g, 0.016);
      for (const f of s.fx) { g.globalAlpha = 1 - f.t / 0.8; g.fillStyle = '#fff'; g.font = '800 26px sans-serif'; g.textAlign = 'center'; g.fillText(f.txt, px(f.x), py(f.y) - 60 - f.t * 40); }
      g.globalAlpha = 1;
      // HUD
      g.fillStyle = '#ff3b5c'; g.font = '800 14px sans-serif'; g.textAlign = 'left'; g.fillText('● LIVE', 14, 22);
      g.fillStyle = '#fff'; g.textAlign = 'right'; g.fillText(`⏱ ${Math.max(0, s.time).toFixed(1)} s   🎯 ${s.hits}/5`, w - 14, 22);
      g.fillStyle = '#ffffff22'; g.fillRect(14, 32, w - 28, 10);
      g.fillStyle = (s.send || 0) > 70 ? '#ff4d4d' : '#ffd27a'; g.fillRect(14, 32, (w - 28) * (s.send || 0) / 100, 10);
      g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.textAlign = 'left'; g.fillText('Skicka-mätare', 14, 58);
      g.font = '14px sans-serif';
      s.comments.forEach((c, i) => { g.fillStyle = '#0008'; const tw = g.measureText(c).width + 20; g.fillRect(10, h - 30 - (s.comments.length - i) * 30, tw, 24); g.fillStyle = '#fff'; g.fillText(c, 20, h - 13 - (s.comments.length - i) * 30); });
      if (s.slow > 0) { g.fillStyle = '#7ab8ff22'; g.fillRect(0, 0, w, h); }
      if (s.shadow > 0) { g.fillStyle = '#dff1ffdd'; g.fillRect(0, 0, w, h); g.fillStyle = '#0a3a6a'; g.font = '800 28px sans-serif'; g.textAlign = 'center'; g.fillText('Skuggbannad! ❄', w / 2, h / 2); }
    },
  });
}
