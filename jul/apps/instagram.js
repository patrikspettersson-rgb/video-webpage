/**
 * Scen 7 — Instagram Live: "Kapa Live-sändningen!" (ORDER #006: lagad + Instagram Live-finish).
 *
 * Buggfix mot f7b60c6: appen skapades innan vyn låg i DOM:en, så canvasen mättes till fel storlek och
 * träffytorna hamnade snett. Nu: fullCanvas följer vyn med ResizeObserver/requestAnimationFrame, all
 * spel-logik arbetar i NORMALISERADE koordinater (0..1) så träffar är oberoende av canvasstorlek, tap
 * hanteras med pointerdown, och init/render/dispatch är fria från globala förutsättningar (innerWidth m.m.).
 */
import { createApp } from './common.js';
import { fullCanvas, rand, Particles, drawSprite, drawSpirit, el } from '../util.js';

const CHAT = [
  ['@tomten', 'Live från nissens verkstad! 🔥'], ['@nisse', 'Den äkta blinkar med vänster öga!'],
  ['@julmor', 'Skjut inte på den med solglasögon!'], ['@nisse', 'Haha den där tomten har fel luva 😂'],
  ['@julmor', 'Den äkta släpper guldstänk ✨'], ['@tomten', 'Snabba på, sändningen går ut!'],
  ['@nisse', 'Är det en ande?? 👻'], ['@julmor', 'Kapa sändningen!!'], ['@tomten', 'Titta efter glittret!'],
];

function spawn(real) {
  return { x: rand(0.18, 0.82), y: rand(0.28, 0.72), vx: rand(-0.16, 0.16), vy: rand(-0.12, 0.12), real };
}

function layout() {
  const n = 2 + (Math.random() < 0.5 ? 1 : 0);
  return { real: spawn(true), clones: Array.from({ length: n }, (_, i) => ({ ...spawn(false), kind: i % 2 ? 'hat2' : 'shades' })) };
}

export function mount(ctx) {
  const parts = new Particles();
  let chatEl = null, viewersEl = null, sendFill = null, chatKey = '';
  return createApp({
    ctx,
    title: '📷 Instagram Live',
    bg: 'instagram-bg.webp',
    fullBody: true,
    init(help) {
      const total = help ? 22 : 16;
      return {
        status: 'play', t: 0, total, time: total, hits: 0, streak: 0, slow: 0, shadow: 0, pen: 0, send: 0, help,
        chat: [CHAT[0]], cNext: 1.5, viewers: 1240, hearts: [], bursts: [], fx: [], ...layout(),
      };
    },
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; s.time += 5; s.total += 5; return s; }
      if (a.type === 'tick') {
        const dt = a.dt * (s.slow > 0 ? 0.4 : 1);
        s.t += a.dt;
        s.slow = Math.max(0, s.slow - a.dt);
        s.shadow = Math.max(0, s.shadow - a.dt);
        s.time -= dt;
        for (const e of [s.real, ...s.clones]) {
          e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.x < 0.14 || e.x > 0.86) e.vx *= -1;
          if (e.y < 0.24 || e.y > 0.78) e.vy *= -1;
          if (Math.random() < dt * 0.8) { e.vx = rand(-0.2, 0.2); e.vy = rand(-0.15, 0.15); }
          e.x = Math.min(0.86, Math.max(0.14, e.x)); e.y = Math.min(0.78, Math.max(0.24, e.y));
        }
        if (Math.random() < dt * 14) s.bursts.push({ x: s.real.x, y: s.real.y, n: 1, gold: true });
        // stigande hjärtan + tittarräknare
        if (Math.random() < dt * 3) s.hearts.push({ x: rand(0.78, 0.95), y: 0.95, v: rand(0.12, 0.25), p: rand(0, 6) });
        for (const hh of s.hearts) hh.y -= hh.v * a.dt;
        s.hearts = s.hearts.filter((hh) => hh.y > 0.2);
        s.viewers += Math.round(rand(-3, 9));
        s.cNext -= a.dt;
        if (s.cNext <= 0) { s.chat.push(CHAT[(Math.random() * CHAT.length) | 0]); if (s.chat.length > 4) s.chat.shift(); s.cNext = 2.2; ctx.audio.sfx('chat'); }
        s.fx = s.fx.filter((f) => (f.t += a.dt) < 0.8);
        s.send = Math.min(100, (1 - s.time / s.total) * 100 + s.pen);
        if (s.send >= 100 || s.time <= 0) { s.status = 'lose'; s.loseMsg = 'Sändningen gick ut — anden hann skicka!'; }
      }
      if (a.type === 'tap' && s.shadow <= 0 && s.status === 'play') {
        ctx.audio.sfx('dart');
        const W = a.w || 1, H = a.h || 1;
        const R = Math.max(46, W * 0.14); // träffradie i pixlar
        const hit = [s.real, ...s.clones].map((e) => ({ e, d: Math.hypot((e.x - a.x) * W, (e.y - a.y) * H) })).sort((p, q) => p.d - q.d)[0];
        if (hit.d < R) {
          if (hit.e.real) {
            s.hits++; s.streak++;
            ctx.audio.sfx('glitter');
            s.bursts.push({ x: hit.e.x, y: hit.e.y, n: 40, gold: true });
            s.fx.push({ x: hit.e.x, y: hit.e.y, t: 0, txt: '✨ ' + s.hits + '/5' });
            if (s.streak >= 2) { s.slow = 1.2; s.streak = 0; }
            if (s.hits >= 5) { s.status = 'win'; ctx.audio.sfx('chime', 3); }
            else Object.assign(s, layout());
          } else {
            s.streak = 0; s.shadow = 1.5; s.pen += 15; ctx.audio.sfx('frost');
            s.fx.push({ x: hit.e.x, y: hit.e.y, t: 0, txt: '❄' });
            s.bursts.push({ x: hit.e.x, y: hit.e.y, n: 24, gold: false });
          }
        } else s.streak = 0;
      }
      return s;
    },
    setup(view, dispatch) {
      const cv = fullCanvas(view.body);
      view.cv = cv;
      view.cleanup = () => cv.destroy();
      view.onRestart = () => { parts.p.length = 0; chatKey = ''; };
      view.body.style.touchAction = 'none';
      // HUD i DOM ovanpå canvasen
      const hud = el('div', 'ig-live', '<span class="live-badge">LIVE</span><span class="viewers">👁 <b class="vw">1 240</b> tittare</span>');
      const send = el('div', 'ig-send', '<div class="lbl" style="color:#fff">KAPA LIVE-SÄNDNINGEN</div><div class="bar"><i></i></div>');
      chatEl = el('div', 'ig-chat');
      view.body.append(hud, send, chatEl);
      viewersEl = hud.querySelector('.vw');
      sendFill = send.querySelector('i');
      cv.c.addEventListener('pointerdown', (e) => {
        const r = cv.c.getBoundingClientRect();
        const w = r.width || cv.w || 1, h = r.height || cv.h || 1;
        dispatch({ type: 'tap', x: (e.clientX - r.left) / w, y: (e.clientY - r.top) / h, w, h });
      });
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.clearRect(0, 0, w, h);
      const px = (x) => x * w, py = (y) => y * h;
      for (const b of s.bursts.splice(0)) {
        parts.burst(px(b.x), py(b.y), b.n, b.gold
          ? { min: 20, max: b.n > 5 ? 220 : 50, size: 4, colors: ['#ffd27a', '#fff2b8'], g: b.n > 5 ? 200 : 60 }
          : { min: 60, max: 240, size: 5, colors: ['#bfe6ff', '#fff', '#7ab8ff'], g: 120 });
      }
      const r = Math.max(34, Math.min(w * 0.12, 70));
      for (const c of s.clones) {
        const ok = drawSprite(g, 'instagram-decoy.webp', px(c.x), py(c.y), r, s.t + c.x * 9, { glow: '#ff9ad5', flip: c.kind === 'hat2' });
        if (!ok) drawSpirit(g, px(c.x), py(c.y), 30, s.t + c.x, { shades: c.kind === 'shades', hat2: c.kind === 'hat2', color: '#aab' });
        if (s.help) { g.strokeStyle = '#ff4d4d'; g.lineWidth = 3; g.beginPath(); g.arc(px(c.x), py(c.y), r * 1.2, 0, 7); g.stroke(); }
      }
      const okR = drawSprite(g, 'swish-spirit.webp', px(s.real.x), py(s.real.y), r, s.t, { glow: '#ffd27a' });
      if (!okR) drawSpirit(g, px(s.real.x), py(s.real.y), 30, s.t, { wink: true });
      if (s.help) { g.strokeStyle = '#2ecc71'; g.lineWidth = 3; g.beginPath(); g.arc(px(s.real.x), py(s.real.y), r * 1.2, 0, 7); g.stroke(); }
      parts.update(g, 0.016);
      // stigande hjärtan
      g.font = '22px serif'; g.textAlign = 'center';
      for (const hh of s.hearts) { g.globalAlpha = Math.min(1, (hh.y - 0.2) * 3); g.fillText('❤️', px(hh.x) + Math.sin(s.t * 3 + hh.p) * 10, py(hh.y)); }
      g.globalAlpha = 1;
      for (const f of s.fx) { g.globalAlpha = 1 - f.t / 0.8; g.fillStyle = '#fff'; g.font = '800 26px sans-serif'; g.fillText(f.txt, px(f.x), py(f.y) - 60 - f.t * 40); }
      g.globalAlpha = 1;
      // sikte-hint + HUD-text
      g.fillStyle = '#fff'; g.font = '700 14px sans-serif'; g.textAlign = 'right';
      g.fillText(`⏱ ${Math.max(0, s.time).toFixed(1)} s   🎯 ${s.hits}/5`, w - 14, 28);
      if (s.slow > 0) { g.fillStyle = '#7ab8ff22'; g.fillRect(0, 0, w, h); }
      if (s.shadow > 0) {
        g.fillStyle = '#dff1ffdd'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#0a3a6a'; g.font = '800 28px sans-serif'; g.textAlign = 'center'; g.fillText('Skuggbannad! ❄', w / 2, h / 2);
      }
      // DOM-HUD
      if (viewersEl) viewersEl.textContent = String(s.viewers).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      if (sendFill) sendFill.style.width = (s.send || 0) + '%';
      const key = s.chat.map((c) => c[1]).join('|');
      if (chatEl && key !== chatKey) { chatKey = key; chatEl.innerHTML = s.chat.map(([u, m]) => `<div><b>${u}</b>${m}</div>`).join(''); }
    },
  });
}
