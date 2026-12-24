/** Scen 5 — Jul-OS hemskärm. Kopplar ihop de 4 för-apparna (Spotify -> Instagram -> Candy Crush -> Inställningar) + Swish samt utbrytning ur Swish in i Spotify. */
import { el, assetUrl } from '../util.js';
import { createSpiritActor } from '../spirit.js';

const ICON_FILE = { spotify: 'icon-spotify.webp', instagram: 'icon-instagram.webp', candycrush: 'icon-candy.webp', settings: 'icon-settings.webp', swish: 'icon-swish.webp' };
const ICONS = Object.fromEntries(Object.entries(ICON_FILE).map(([k, f]) => [k, `<img class="app-ico" src="${assetUrl(f)}" alt="" draggable="false">`]));
const APPS = [
  ['spotify', 'Spotify', 'Hihi! Jag stal din spellista — kolla Spotify! 🎵'],
  ['instagram', 'Instagram', 'Dags för Harry Potter-quiz på Instagram! ⚡'],
  ['candycrush', 'Candy Crush', 'Jag gömmer mig bakom godis! 🍬'],
  ['settings', 'Inställningar', 'Jag fixar dina inställningar… 😈'],
  ['swish', 'Swish', 'Sista chansen — Swish-kassaskåpet! 💚'],
];

export function mountOS(ctx, { onFinished, startIdx = 0, fromBreach = false }) {
  const root = el('div', 'scene os');
  const now = new Date();
  root.style.backgroundImage = `url(${assetUrl('julos-wallpaper.webp')})`;
  root.innerHTML = `<div class="status"><span>12:24</span><span>Jul-OS &nbsp;5G ▂▄▆ 🔋 87%</span></div>
    <div class="clock-widget glass"><div class="cw-time">${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}</div><div class="cw-god">GOD JUL!</div></div>
    <div class="os-banner glass">🔔 Notis: Swish-anden är lös!</div><div class="grid"></div><div class="dock glass"></div>`;
  ctx.stage.appendChild(root);
  const grid = root.querySelector('.grid');
  const state = { idx: startIdx, done: new Set(Array.from({ length: startIdx }, (_, k) => k)), current: null, opening: false, timer: 0 };
  const btns = APPS.map(([id, name], i) => {
    const b = el('button', 'icon locked' + (id === 'swish' ? ' padlocked' : ''), `${ICONS[id]}<span>${name}</span>${id === 'swish' ? '<div class="padlock">🔒</div>' : ''}`);
    b.addEventListener('click', () => { if (i === state.idx && !state.current && !state.opening) open(i); });
    grid.appendChild(b);
    return b;
  });

  let breachRaf = 0;
  let breachActor = null;
  let breachDoneTimer = 0;
  let lockTimer = 0;
  let alive = true;

  function refresh() {
    const totalPre = APPS.length - 1;
    const donePre = Math.min(totalPre, state.done.size);
    const banner = root.querySelector('.os-banner');
    if (banner && !breachActor) {
      banner.textContent = donePre >= totalPre
        ? `🔓 ${donePre}/${totalPre} appar klara — Swish upplåst!`
        : `🔔 Swish-anden är lös! (${donePre}/${totalPre} klara)`;
    }
    btns.forEach((b, i) => {
      b.classList.toggle('locked', i > state.idx);
      b.querySelector('.padlock')?.classList.toggle('off', state.idx >= APPS.length - 1);
      b.classList.toggle('jump', i === state.idx && !state.done.has(i));
      b.querySelector('.badge')?.remove();
      if (!state.done.has(i)) b.appendChild(el('div', 'badge', i === state.idx ? '1' : '!'));
    });
  }

  function push(text) {
    const p = el('div', 'push', `<b>👻 Swish-anden</b><br>${text}`);
    root.appendChild(p);
    ctx.audio.sfx('chat');
    setTimeout(() => p.remove(), 1000);
  }

  function schedule() {
    refresh();
    push(APPS[state.idx][2]);
    state.timer = setTimeout(() => { if (!state.current && !state.opening) open(state.idx); }, 1300);
  }

  function playBreachIntro() {
    refresh();
    const swishBtn = btns[APPS.length - 1];
    const spotifyBtn = btns[0];
    const padlockEl = swishBtn?.querySelector('.padlock');
    const banner = root.querySelector('.os-banner');
    if (banner) banner.textContent = '⚡ Swish-anden slog sig fri inne i mobilen!';
    swishBtn?.classList.add('swish-breaching');
    if (padlockEl) padlockEl.classList.add('off');

    const centerOf = (node, fbX, fbY) => {
      const r = node?.getBoundingClientRect?.();
      const rr = root.getBoundingClientRect?.();
      if (r && r.width > 0 && rr && rr.width > 0) {
        return { x: r.left + r.width / 2 - rr.left, y: r.top + r.height / 2 - rr.top };
      }
      return { x: fbX, y: fbY };
    };
    const w = root.clientWidth || window.innerWidth || 390;
    const h = root.clientHeight || window.innerHeight || 800;
    const from = centerOf(swishBtn, w * 0.50, h * 0.54);
    const to = centerOf(spotifyBtn, w * 0.22, h * 0.40);

    breachActor = createSpiritActor(root, { mood: 'laugh', audio: ctx.audio, size: 80, className: 'spirit-os-breach' });
    breachActor.set25D({ x: from.x, y: from.y, scale: 0.45, alpha: 1, visible: true, trail: true });
    breachActor.react('laugh');
    ctx.audio.playSpiritVoice?.('laugh');

    lockTimer = setTimeout(() => {
      if (!alive) return;
      if (padlockEl) {
        padlockEl.classList.remove('off');
        padlockEl.classList.add('slam');
      }
      swishBtn?.classList.remove('swish-breaching');
      ctx.audio.sfx('lock');
    }, 340);

    const tStart = performance.now();
    const DUR = 1450;
    let sangEscape = false;
    const step = (now) => {
      if (!alive || !breachActor) return;
      const u = Math.min(1, (now - tStart) / DUR);
      if (u >= 0.38 && !sangEscape) {
        sangEscape = true;
        ctx.audio.playSpiritVoice?.('escape');
      }
      // 2 tydliga studsbågar över hemskärmen från Swish -> Spotify
      const bx = from.x + (to.x - from.x) * u;
      const baseLineY = from.y + (to.y - from.y) * u;
      const bounce = Math.abs(Math.sin(u * Math.PI * 2)) * 96 * (1 - u * 0.25);
      const sc = u < 0.18 ? 0.45 + (u / 0.18) * 0.72 : (u > 0.82 ? 1.17 - ((u - 0.82) / 0.18) * 0.82 : 1.15);
      breachActor.set25D({ x: bx, y: baseLineY - bounce, scale: sc, alpha: u > 0.9 ? (1 - u) * 10 : 1, visible: true, trail: true });
      if (u < 1) {
        breachRaf = requestAnimationFrame(step);
      } else {
        spotifyBtn?.classList.add('spotify-breach-hit');
        breachActor.spawnDust(12, 48);
        ctx.audio.sfx('glitter');
        breachDoneTimer = setTimeout(() => {
          breachActor?.destroy();
          breachActor = null;
          spotifyBtn?.classList.remove('spotify-breach-hit');
          if (alive) schedule();
        }, 220);
      }
    };
    breachRaf = requestAnimationFrame(step);
  }

  async function open(i) {
    if (state.opening || state.current) return;
    state.opening = true;
    clearTimeout(state.timer);
    ctx.audio.sfx('tap'); ctx.audio.sfx('zoom');
    // djupzoom genom app-ikonen ner i spelet
    const ico = btns[i].querySelector('.app-ico');
    if (ico) { const r = ico.getBoundingClientRect(); root.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`; root.classList.add('zoom-in'); }
    try {
      const mod = await import(`../apps/${APPS[i][0]}.js`);
      const app = mod.mount({
        audio: ctx.audio,
        stage: ctx.stage,
        onAppWin() {
          app.destroy();
          state.current = null;
          root.classList.remove('zoom-in');
          state.done.add(i);
          state.idx = i + 1;
          if (state.idx >= APPS.length) { onFinished(); return; }
          schedule();
        },
      });
      state.current = app;
      ctx.stage.appendChild(app.el);
    } catch (err) {
      root.classList.remove('zoom-in');
      const banner = root.querySelector('.os-banner');
      if (banner) banner.textContent = `Kunde inte öppna ${APPS[i][1]}: ${err?.message || err}`;
    } finally {
      state.opening = false;
    }
  }

  if (fromBreach && startIdx === 0) playBreachIntro();
  else schedule();

  return {
    destroy() {
      alive = false;
      cancelAnimationFrame(breachRaf);
      clearTimeout(state.timer);
      clearTimeout(breachDoneTimer);
      clearTimeout(lockTimer);
      breachActor?.destroy();
      state.current?.destroy();
      root.remove();
    },
  };
}
