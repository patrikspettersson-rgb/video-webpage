/**
 * Scen 7 — Instagram Live: "Kapa Live-sändningen!" (ORDER #007: skottsäker HTML/DOM-scen).
 *
 * Rotorsak fixad:
 *  - Tidigare canvas-rendering via fullCanvas() kunde mäta 0x0 innan app.el monterats i DOM eller under
 *    CSS zoom-transition, samtidigt som .app-head (z-index: 6) och .os.zoom-in saknade pointer-events: none
 *    och Jul-OS open() saknade opening-lås.
 *  - Nu: GPU-accelererade HTML <img>-element inuti en explicit dimensionerad .ig-stage (min-height: 360px),
 *    alla dekorativa lager har pointer-events: none, varje ande/klon har >=84x84px träffyta med
 *    touch-action: manipulation + pointerdown, och try/catch skyddar montering/tick.
 */
import { createApp } from './common.js';
import { rand, el, assetUrl } from '../util.js';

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
  let stageEl = null, actorsEl = null, heartsEl = null, fxEl = null;
  let viewersEl = null, sendFill = null, hudRightEl = null, chatEl = null, slowEl = null, frostEl = null;
  let actorNodes = [], chatKey = '', layoutId = 0, builtLayoutId = -1;
  let errBox = null;

  const showErr = (host, err) => {
    if (!host || errBox) return;
    errBox = el('div', 'ig-err', `Instagram Live-fel: ${err?.message || err}`);
    host.appendChild(errBox);
  };

  try {
    return createApp({
      ctx,
      title: '📷 Instagram Live',
      bg: 'instagram-bg.webp',
      fullBody: true,
      init(help) {
        const total = help ? 22 : 16;
        layoutId++;
        return {
          status: 'play', t: 0, total, time: total, hits: 0, streak: 0, slow: 0, shadow: 0, pen: 0, send: 0, help,
          chat: [CHAT[0]], cNext: 1.5, viewers: 1240, hearts: [], glitter: [], fx: [], layoutId, ...layout(),
        };
      },
      reduce(s, a) {
        try {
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
            if (Math.random() < dt * 6) s.glitter.push({ x: s.real.x + rand(-0.04, 0.04), y: s.real.y + rand(-0.04, 0.04), t: 0 });
            s.glitter = s.glitter.filter((g) => (g.t += a.dt) < 0.55);
            if (Math.random() < dt * 3) s.hearts.push({ x: rand(0.78, 0.94), y: 0.92, v: rand(0.14, 0.25), p: rand(0, 6) });
            for (const hh of s.hearts) hh.y -= hh.v * a.dt;
            s.hearts = s.hearts.filter((hh) => hh.y > 0.2);
            s.viewers += Math.round(rand(-3, 9));
            s.cNext -= a.dt;
            if (s.cNext <= 0) { s.chat.push(CHAT[(Math.random() * CHAT.length) | 0]); if (s.chat.length > 4) s.chat.shift(); s.cNext = 2.2; ctx.audio.sfx('chat'); }
            s.fx = s.fx.filter((f) => (f.t += a.dt) < 0.8);
            s.send = Math.min(100, (1 - s.time / s.total) * 100 + s.pen);
            if (s.send >= 100 || s.time <= 0) { s.status = 'lose'; s.loseMsg = 'Sändningen gick ut — anden hann skicka!'; }
          }
          if (a.type === 'tapActor' && s.shadow <= 0 && s.status === 'play') {
            ctx.audio.sfx('dart');
            if (a.real) {
              s.hits++; s.streak++;
              ctx.audio.sfx('glitter');
              s.fx.push({ x: s.real.x, y: s.real.y, t: 0, txt: '✨ ' + s.hits + '/5' });
              if (s.streak >= 2) { s.slow = 1.2; s.streak = 0; }
              if (s.hits >= 5) { s.status = 'win'; ctx.audio.sfx('chime', 3); }
              else { layoutId++; s.layoutId = layoutId; Object.assign(s, layout()); }
            } else {
              s.streak = 0; s.shadow = 1.5; s.pen += 15; ctx.audio.sfx('frost');
              const c = s.clones[a.idx] || s.clones[0] || { x: 0.5, y: 0.5 };
              s.fx.push({ x: c.x, y: c.y, t: 0, txt: '❄' });
            }
          }
          if (a.type === 'miss' && s.shadow <= 0 && s.status === 'play') {
            ctx.audio.sfx('dart');
            s.streak = 0;
          }
        } catch (err) {
          showErr(stageEl, err);
        }
        return s;
      },
      setup(view, dispatch) {
        stageEl = el('div', 'ig-stage');
        actorsEl = el('div', 'ig-actors');
        heartsEl = el('div', 'ig-hearts');
        fxEl = el('div', 'ig-fx');
        slowEl = el('div', 'ig-slow'); slowEl.hidden = true;
        frostEl = el('div', 'ig-frost', 'Skuggbannad! ❄'); frostEl.hidden = true;
        const hud = el('div', 'ig-live', '<span class="live-badge">LIVE</span><span class="viewers">👁 <b class="vw">1 240</b> tittare</span>');
        hudRightEl = el('div', 'ig-hud-right', '⏱ 16.0 s   🎯 0/5');
        const send = el('div', 'ig-send', '<div class="lbl" style="color:#fff">KAPA LIVE-SÄNDNINGEN</div><div class="bar"><i></i></div>');
        chatEl = el('div', 'ig-chat');
        stageEl.append(actorsEl, heartsEl, fxEl, slowEl, frostEl, hud, hudRightEl, send, chatEl);
        view.body.appendChild(stageEl);

        viewersEl = hud.querySelector('.vw');
        sendFill = send.querySelector('i');
        view.stageEl = stageEl;
        view.onRestart = () => { chatKey = ''; builtLayoutId = -1; };

        stageEl.addEventListener('pointerdown', (e) => {
          if (e.target.closest?.('.ig-actor')) return;
          dispatch({ type: 'miss' });
        });

        view.buildActors = (s) => {
          builtLayoutId = s.layoutId;
          actorsEl.innerHTML = '';
          actorNodes = [];
          const mk = (ent, real, idx) => {
            const b = el('button', 'ig-actor' + (real ? ' real' : ' decoy ' + (ent.kind || '')));
            b.type = 'button';
            b.dataset.real = real ? '1' : '0';
            b.dataset.idx = String(idx);
            b.setAttribute('aria-label', real ? 'Äkta ande' : 'Klon');
            b.innerHTML = `<img src="${assetUrl(real ? 'swish-spirit.webp' : 'instagram-decoy.webp')}" alt="" draggable="false">`;
            b.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              dispatch({ type: 'tapActor', real, idx });
            });
            actorsEl.appendChild(b);
            actorNodes.push({ node: b, real, idx });
          };
          s.clones.forEach((c, idx) => mk(c, false, idx));
          mk(s.real, true, -1);
        };
      },
      render(s, view) {
        try {
          if (builtLayoutId !== s.layoutId) view.buildActors(s);
          const w = stageEl.clientWidth || window.innerWidth || 390;
          const h = stageEl.clientHeight || window.innerHeight || 700;
          for (const item of actorNodes) {
            const ent = item.real ? s.real : s.clones[item.idx];
            if (!ent) continue;
            const bob = Math.sin(s.t * 3 + ent.x * 5) * 4;
            item.node.style.transform = `translate3d(${(ent.x * w - 48).toFixed(1)}px, ${(ent.y * h - 48 + bob).toFixed(1)}px, 0)`;
            item.node.classList.toggle('help-real', !!(s.help && item.real));
            item.node.classList.toggle('help-decoy', !!(s.help && !item.real));
          }
          if (slowEl) slowEl.hidden = !(s.slow > 0);
          if (frostEl) frostEl.hidden = !(s.shadow > 0);
          if (hudRightEl) hudRightEl.textContent = `⏱ ${Math.max(0, s.time).toFixed(1)} s   🎯 ${s.hits}/5`;
          if (viewersEl) viewersEl.textContent = String(s.viewers).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          if (sendFill) sendFill.style.width = (s.send || 0) + '%';
          if (heartsEl) {
            heartsEl.innerHTML = s.hearts.map((hh) =>
              `<div class="ig-heart" style="left:${(hh.x * 100 + Math.sin(s.t * 3 + hh.p) * 2.5).toFixed(1)}%;top:${(hh.y * 100).toFixed(1)}%;opacity:${Math.min(1, (hh.y - 0.2) * 3).toFixed(2)}">❤️</div>`
            ).join('');
          }
          if (fxEl) {
            fxEl.innerHTML =
              s.glitter.map((g) => `<div class="ig-glitter" style="left:${(g.x * 100).toFixed(1)}%;top:${(g.y * 100).toFixed(1)}%;opacity:${(1 - g.t / 0.55).toFixed(2)}"></div>`).join('') +
              s.fx.map((f) => `<div class="ig-fx-item" style="left:${(f.x * 100).toFixed(1)}%;top:${(f.y * 100 - 8 - f.t * 6).toFixed(1)}%;opacity:${(1 - f.t / 0.8).toFixed(2)}">${f.txt}</div>`).join('');
          }
          const key = s.chat.map((c) => c[1]).join('|');
          if (chatEl && key !== chatKey) { chatKey = key; chatEl.innerHTML = s.chat.map(([u, m]) => `<div><b>${u}</b>${m}</div>`).join(''); }
        } catch (err) {
          showErr(stageEl, err);
        }
      },
    });
  } catch (err) {
    const fallback = el('div', 'app');
    showErr(fallback, err);
    return { el: fallback, getState: () => ({ status: 'error' }), dispatch: () => {}, destroy: () => fallback.remove() };
  }
}
