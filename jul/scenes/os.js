/** Scen 5 — Jul-OS hemskärm. Kopplar ihop de 5 apparna. */
import { el, assetUrl } from '../util.js';

const ICON_FILE = { spotify: 'icon-spotify.webp', instagram: 'icon-instagram.webp', candycrush: 'icon-candy.webp', settings: 'icon-settings.webp', swish: 'icon-swish.webp' };
const ICONS = Object.fromEntries(Object.entries(ICON_FILE).map(([k, f]) => [k, `<img class="app-ico" src="${assetUrl(f)}" alt="" draggable="false">`]));
const APPS = [
  ['spotify', 'Spotify', 'Hihi! Jag stal din spellista — kolla Spotify! 🎵'],
  ['instagram', 'Instagram', 'Jag går LIVE på Instagram! 📸'],
  ['candycrush', 'Candy Crush', 'Jag gömmer mig bakom godis! 🍬'],
  ['settings', 'Inställningar', 'Jag fixar dina inställningar… 😈'],
  ['swish', 'Swish', 'Sista chansen — Swish-kassaskåpet! 💚'],
];

export function mountOS(ctx, { onFinished, startIdx = 0 }) {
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

  function refresh() {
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

  schedule();
  return { destroy() { clearTimeout(state.timer); state.current?.destroy(); root.remove(); } };
}
