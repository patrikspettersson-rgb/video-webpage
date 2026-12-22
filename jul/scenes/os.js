/** Scen 5 — Jul-OS hemskärm. Kopplar ihop de 5 apparna. */
import { el } from '../util.js';

const ICONS = {
  spotify: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#1db954"/><path d="M14 24c13-4 27-3 38 3M16 34c11-3 22-2 31 3M18 43c9-2 17-1 24 3" stroke="#0b2a15" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`,
  instagram: `<svg viewBox="0 0 64 64"><defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fdcb5c"/><stop offset=".5" stop-color="#e1306c"/><stop offset="1" stop-color="#7a3fd1"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#ig)"/><rect x="14" y="14" width="36" height="36" rx="11" stroke="#fff" stroke-width="4" fill="none"/><circle cx="32" cy="32" r="8.5" stroke="#fff" stroke-width="4" fill="none"/><circle cx="43" cy="21" r="2.6" fill="#fff"/></svg>`,
  candycrush: `<svg viewBox="0 0 64 64"><defs><linearGradient id="cc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8ad1"/><stop offset="1" stop-color="#ff5a3c"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#cc)"/><circle cx="32" cy="32" r="14" fill="#fff"/><path d="M18 32h28M32 18v28" stroke="#e8365d" stroke-width="5"/><path d="M12 22l8 4-4 6zM52 42l-8-4 4-6z" fill="#fff"/></svg>`,
  settings: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#8e8e93"/><circle cx="32" cy="32" r="11" fill="none" stroke="#fff" stroke-width="6"/><g stroke="#fff" stroke-width="7" stroke-linecap="round"><path d="M32 10v7M32 47v7M10 32h7M47 32h7M16.5 16.5l5 5M42.5 42.5l5 5M16.5 47.5l5-5M42.5 21.5l5-5"/></g></svg>`,
  swish: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#fff"/><path d="M32 12a20 20 0 0 1 20 20" stroke="#1fa15a" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M32 52A20 20 0 0 1 12 32" stroke="#e8365d" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M24 34l8-8 8 8" stroke="#222" stroke-width="0" fill="none"/></svg>`,
};
const APPS = [
  ['spotify', 'Spotify', 'Hihi! Jag stal din spellista — kolla Spotify! 🎵'],
  ['instagram', 'Instagram', 'Jag går LIVE på Instagram! 📸'],
  ['candycrush', 'Candy Crush', 'Jag gömmer mig bakom godis! 🍬'],
  ['settings', 'Inställningar', 'Jag fixar dina inställningar… 😈'],
  ['swish', 'Swish', 'Sista chansen — Swish-kassaskåpet! 💚'],
];

export function mountOS(ctx, { onFinished }) {
  const root = el('div', 'scene os');
  const now = new Date();
  root.innerHTML = `<div class="status"><span>Jul-OS</span><span>📶 🔋 87%</span></div>
    <div class="clock">${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}</div>
    <div class="date">Julafton närmar sig 🎄</div><div class="grid"></div>`;
  ctx.stage.appendChild(root);
  const grid = root.querySelector('.grid');
  const state = { idx: 0, done: new Set(), current: null, timer: 0 };
  const btns = APPS.map(([id, name], i) => {
    const b = el('button', 'icon locked', `${ICONS[id]}<span>${name}</span>`);
    b.addEventListener('click', () => { if (i === state.idx && !state.current) open(i); });
    grid.appendChild(b);
    return b;
  });

  function refresh() {
    btns.forEach((b, i) => {
      b.classList.toggle('locked', i > state.idx);
      b.classList.toggle('jump', i === state.idx && !state.done.has(i));
      b.querySelector('.badge')?.remove();
      if (i === state.idx && !state.done.has(i)) b.appendChild(el('div', 'badge', '1'));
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
    state.timer = setTimeout(() => { if (!state.current) open(state.idx); }, 1300);
  }

  async function open(i) {
    clearTimeout(state.timer);
    ctx.audio.sfx('tap');
    const mod = await import(`../apps/${APPS[i][0]}.js`);
    const app = mod.mount({
      audio: ctx.audio,
      stage: ctx.stage,
      onAppWin() {
        app.destroy();
        state.current = null;
        state.done.add(i);
        state.idx = i + 1;
        if (state.idx >= APPS.length) { onFinished(); return; }
        schedule();
      },
    });
    state.current = app;
    ctx.stage.appendChild(app.el);
  }

  schedule();
  return { destroy() { clearTimeout(state.timer); state.current?.destroy(); root.remove(); } };
}
