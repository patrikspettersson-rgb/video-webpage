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
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';

const CHAT = [
  ['@tomten', 'Live från nissens verkstad! 🔥'], ['@nisse', 'Den äkta blinkar med vänster öga!'],
  ['@julmor', 'Skjut inte på den med solglasögon!'], ['@nisse', 'Haha den där tomten har fel luva 😂'],
  ['@julmor', 'Den äkta släpper guldstänk ✨'], ['@tomten', 'Snabba på, sändningen går ut!'],
  ['@nisse', 'Är det en ande?? 👻'], ['@julmor', 'Kapa sändningen!!'], ['@tomten', 'Titta efter glittret!'],
];
const HIT_CHAT = [
  ['@tomten', 'Mitt i prick! 🎯'],
  ['@julmor', 'Snyggt skott!'],
  ['@nisse', 'Rakt på anden! ✨'],
];
const DECOY_CHAT = [
  ['@nisse', 'Haha det var ju klonen med brillor! 😎'],
  ['@swish_nisse', 'Nästan, sikta på den utan solglasögon!'],
  ['@julmor', 'Oj, det var en dubbelgångare! 👻'],
];
// Naturliga ankarpositioner i vardagsrummet: granen, fåtöljen, fönstret, öppna spisen, mitten
const ANCHORS = [
  { x: 0.22, y: 0.44 },
  { x: 0.78, y: 0.62 },
  { x: 0.24, y: 0.28 },
  { x: 0.74, y: 0.36 },
  { x: 0.50, y: 0.50 },
];

function spawn(real, anchor) {
  const ax = anchor.x + rand(-0.04, 0.04);
  const ay = anchor.y + rand(-0.04, 0.04);
  return {
    ax, ay, x: ax, y: ay,
    vx: rand(-0.08, 0.08), vy: rand(-0.06, 0.06),
    phase: rand(0, Math.PI * 2),
    real,
  };
}

function layout() {
  const pool = [...ANCHORS].sort(() => Math.random() - 0.5);
  const n = 2 + (Math.random() < 0.5 ? 1 : 0);
  return {
    real: spawn(true, pool[0]),
    clones: Array.from({ length: n }, (_, i) => ({ ...spawn(false, pool[(i + 1) % pool.length]), kind: i % 2 ? 'hat2' : 'shades' })),
  };
}

export function mount(ctx) {
  let stageEl = null, actorsEl = null, heartsEl = null, fxEl = null, dartLayer = null;
  let viewersEl = null, sendFill = null, hudRightEl = null, chatEl = null, slowEl = null;
  let actorNodes = [], chatKey = '', layoutId = 0, builtLayoutId = -1;
  let errBox = null;

  const showErr = (host, err) => {
    if (!host || errBox) return;
    errBox = el('div', 'ig-err', `Instagram Live-fel: ${err?.message || err}`);
    host.appendChild(errBox);
  };

  const shootDart = (nx, ny, hitReal) => {
    if (!dartLayer || !stageEl) return;
    const w = stageEl.clientWidth || window.innerWidth || 390;
    const h = stageEl.clientHeight || window.innerHeight || 700;
    const sx = w * 0.5, sy = h * 0.94;
    const ex = nx * w, ey = ny * h;
    const ang = Math.atan2(ey - sy, ex - sx) * (180 / Math.PI) + 90;
    const dart = el('div', 'ig-dart', '🏹');
    dart.style.left = sx + 'px';
    dart.style.top = sy + 'px';
    dart.style.transform = `translate(-50%,-50%) rotate(${ang.toFixed(1)}deg)`;
    dartLayer.appendChild(dart);
    requestAnimationFrame(() => {
      dart.style.transform = `translate(${(ex - sx - 16).toFixed(1)}px, ${(ey - sy - 16).toFixed(1)}px) rotate(${ang.toFixed(1)}deg) scale(0.75)`;
      dart.style.opacity = '0.2';
    });
    setTimeout(() => {
      dart.remove();
      if (hitReal) {
        const burst = el('div', 'ig-burst');
        burst.style.left = ex + 'px';
        burst.style.top = ey + 'px';
        dartLayer.appendChild(burst);
        setTimeout(() => burst.remove(), 380);
      }
    }, 150);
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
          status: 'play', t: 0, total, time: total, hits: 0, streak: 0, slow: 0, pen: 0, send: 0, help,
          chat: [CHAT[0]], cNext: 1.5, viewers: 1240, hearts: [], glitter: [], fx: [], layoutId, ...layout(),
        };
      },
      reduce(s, a) {
        try {
          if (a.type === 'nisse') { s.help = true; s.time += 5; s.total += 5; return s; }
          if (a.type === 'tick') {
            const dt = a.dt * (s.slow > 0 ? 0.25 : 1);
            s.t += a.dt;
            if (s.spiritMoodT > 0) s.spiritMoodT = Math.max(0, s.spiritMoodT - a.dt);
            s.slow = Math.max(0, s.slow - a.dt);
            s.time -= dt;
            for (const e of [s.real, ...s.clones]) {
              e.x += e.vx * dt; e.y += e.vy * dt;
              if (Math.abs(e.x - e.ax) > 0.08 || e.x < 0.14 || e.x > 0.86) e.vx *= -1;
              if (Math.abs(e.y - e.ay) > 0.07 || e.y < 0.24 || e.y > 0.78) e.vy *= -1;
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
            s.fx = s.fx.filter((f) => (f.t += a.dt) < 0.85);
            s.send = Math.min(100, (1 - s.time / s.total) * 100 + s.pen);
            if (s.send >= 100 || s.time <= 0) { s.status = 'lose'; s.loseMsg = 'Sändningen gick ut — anden hann skicka!'; }
          }
          if (a.type === 'tapActor' && s.status === 'play') {
            ctx.audio.sfx('dart');
            if (a.real) {
              s.hits++; s.streak++;
              s.spiritMood = s.hits >= 5 ? 'dizzy' : 'shock';
              s.spiritMoodT = 0.65;
              ctx.audio.sfx('glitter');
              ctx.audio.playSpiritVoice?.(s.hits >= 5 ? 'dizzy' : 'hit');
              s.fx.push({ x: s.real.x, y: s.real.y, t: 0, txt: '✨ ' + s.hits + '/5' });
              if (s.streak >= 2) {
                s.slow = 1.6;
                s.fx.push({ x: s.real.x, y: Math.max(0.18, s.real.y - 0.08), t: 0, txt: `KOMBO x${s.streak}! ⚡`, combo: true });
              }
              s.chat.push(HIT_CHAT[(Math.random() * HIT_CHAT.length) | 0]);
              if (s.chat.length > 4) s.chat.shift();
              ctx.audio.sfx('chat');
              if (s.hits >= 5) { s.status = 'win'; ctx.audio.sfx('chime', 3); }
              else { layoutId++; s.layoutId = layoutId; Object.assign(s, layout()); }
            } else {
              s.streak = 0; s.pen += 10; ctx.audio.sfx('hurt');
              s.chat.push(DECOY_CHAT[(Math.random() * DECOY_CHAT.length) | 0]);
              if (s.chat.length > 4) s.chat.shift();
              ctx.audio.sfx('chat');
              const c = s.clones[a.idx] || s.clones[0];
              if (c) {
                s.fx.push({ x: c.x, y: c.y, t: 0, txt: 'Fejk! 💨' });
                const anc = ANCHORS[(Math.random() * ANCHORS.length) | 0];
                c.ax = anc.x; c.ay = anc.y;
                c.x = anc.x + rand(-0.04, 0.04); c.y = anc.y + rand(-0.04, 0.04);
                c.vx = rand(-0.1, 0.1); c.vy = rand(-0.08, 0.08);
              }
            }
          }
          if (a.type === 'miss' && s.status === 'play') {
            ctx.audio.sfx('dart');
            s.streak = 0;
          }
        } catch (err) {
          showErr(stageEl, err);
        }
        return s;
      },
      setup(view, dispatch, getState) {
        stageEl = el('div', 'ig-stage');
        actorsEl = el('div', 'ig-actors');
        heartsEl = el('div', 'ig-hearts');
        fxEl = el('div', 'ig-fx');
        dartLayer = el('div', 'ig-darts');
        slowEl = el('div', 'ig-slow'); slowEl.hidden = true;
        const hud = el('div', 'ig-live', '<span class="live-badge">LIVE</span><span class="viewers">👁 <b class="vw">1 240</b> tittare</span>');
        hudRightEl = el('div', 'ig-hud-right', '⏱ 16.0 s   🎯 0/5');
        const send = el('div', 'ig-send', '<div class="lbl" style="color:#fff">KAPA LIVE-SÄNDNINGEN</div><div class="bar"><i></i></div>');
        chatEl = el('div', 'ig-chat');
        stageEl.append(actorsEl, heartsEl, fxEl, dartLayer, slowEl, hud, hudRightEl, send, chatEl);
        view.body.appendChild(stageEl);

        viewersEl = hud.querySelector('.vw');
        sendFill = send.querySelector('i');
        view.stageEl = stageEl;
        view.onRestart = () => { chatKey = ''; builtLayoutId = -1; };

        stageEl.addEventListener('pointerdown', (e) => {
          if (e.target.closest?.('.ig-actor')) return;
          const r = stageEl.getBoundingClientRect();
          const nx = r.width ? (e.clientX - r.left) / r.width : 0.5;
          const ny = r.height ? (e.clientY - r.top) / r.height : 0.5;
          shootDart(nx, ny, false);
          dispatch({ type: 'miss' });
        });

        view.buildActors = (s) => {
          preloadSpiritPoses();
          builtLayoutId = s.layoutId;
          actorsEl.innerHTML = '';
          actorNodes = [];
          const mk = (ent, real, idx) => {
            const b = el('button', 'ig-actor' + (real ? ' real' : ' decoy ' + (ent.kind || '')));
            b.type = 'button';
            b.dataset.real = real ? '1' : '0';
            b.dataset.idx = String(idx);
            b.setAttribute('aria-label', real ? 'Äkta ande' : 'Klon');
            b.innerHTML = `<img src="${assetUrl(real ? spiritPoseName('idle') : 'instagram-decoy.webp')}" alt="" draggable="false">`;
            b.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              const cur = getState();
              const target = real ? cur.real : cur.clones[idx];
              shootDart(target?.x ?? 0.5, target?.y ?? 0.5, real);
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
            const bob = Math.sin(s.t * 3.2 + (ent.phase || 0)) * 6;
            item.node.style.transform = `translate3d(${(ent.x * w - 48).toFixed(1)}px, ${(ent.y * h - 48 + bob).toFixed(1)}px, 0)`;
            if (item.real) {
              const mood = s.spiritMoodT > 0 ? s.spiritMood : (Math.sin(s.t * 1.3) > 0.2 ? 'laugh' : 'idle');
              const wantSrc = assetUrl(spiritPoseName(mood));
              const imgEl = item.node.querySelector('img');
              if (imgEl && imgEl.getAttribute('src') !== wantSrc) imgEl.setAttribute('src', wantSrc);
            }
            item.node.classList.toggle('help-real', !!(s.help && item.real));
            item.node.classList.toggle('help-decoy', !!(s.help && !item.real));
          }
          if (slowEl) slowEl.hidden = !(s.slow > 0);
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
              s.fx.map((f) => `<div class="ig-fx-item${f.combo ? ' ig-combo' : ''}" style="left:${(f.x * 100).toFixed(1)}%;top:${(f.y * 100 - 8 - f.t * 6).toFixed(1)}%;opacity:${(1 - f.t / 0.85).toFixed(2)}">${f.txt}</div>`).join('');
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
