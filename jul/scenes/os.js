/** Scen 5 — Jul-OS hemskärm. Kopplar ihop de 3 för-apparna (Spotify -> Instagram -> Candy Crush) + Swish samt utbrytning ur Swish in i Spotify. */
import { el, assetUrl } from '../util.js';
import { createSpiritActor } from '../spirit.js';

const ICON_FILE = { spotify: 'icon-spotify.webp', instagram: 'icon-instagram.webp', candycrush: 'icon-candy.webp', swish: 'icon-swish.webp' };
const ICONS = Object.fromEntries(Object.entries(ICON_FILE).map(([k, f]) => [k, `<img class="app-ico" src="${assetUrl(f)}" alt="" draggable="false">`]));
const APPS = [
  ['spotify', 'Spotify', 'Hihi! Jag stal din spellista — kolla Spotify! 🎵'],
  ['instagram', 'Instagram', 'Dags för Harry Potter-quiz på Instagram! ⚡'],
  ['candycrush', 'Candy Crush', 'Jag gömmer mig bakom godis! 🍬'],
  ['swish', 'Swish', 'Sista chansen — Swish-kassaskåpet! 💚'],
];

export function mountOS(ctx, { onFinished, startIdx = 0, fromBreach = false, freePlay = false, onRestartStory, onStartAR } = {}) {
  const root = el('div', 'scene os' + (freePlay ? ' os-freeplay' : ''));
  const now = new Date();
  root.style.backgroundImage = `url(${assetUrl('julos-wallpaper.webp')})`;
  root.innerHTML = `<div class="status"><span>12:24</span><span>Jul-OS &nbsp;5G ▂▄▆ 🔋 87%</span></div>
    <div class="clock-widget glass"><div class="cw-time">${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}</div><div class="cw-god">GOD JUL!</div></div>
    <div class="os-banner glass">${freePlay ? '✨ Alla spel upplåsta — välj vad du vill spela!' : '🔔 Notis: Swish-anden är lös!'}</div><div class="grid"></div><div class="dock glass">${freePlay ? '<button type="button" class="os-story-btn">🚪 Börja om sagan</button>' : ''}</div>`;
  ctx.stage.appendChild(root);
  const grid = root.querySelector('.grid');
  const state = { idx: startIdx, done: new Set(Array.from({ length: startIdx }, (_, k) => k)), current: null, opening: false, timer: 0 };

  let arBtn = null;
  if (freePlay) {
    arBtn = el('button', 'icon icon-ar', `<div class="app-ico app-ico-ar"><img src="${assetUrl('swish-spirit-idle.webp')}" alt="" draggable="false"></div><span>Swish Jakt</span>`);
    arBtn.addEventListener('click', () => {
      if (state.current || state.opening) return;
      ctx.audio.sfx('tap');
      ctx.audio.sfx('zoom');
      onStartAR?.();
    });
    grid.appendChild(arBtn);
    root.querySelector('.os-story-btn')?.addEventListener('click', () => {
      if (state.current || state.opening) return;
      ctx.audio.sfx('tap');
      onRestartStory?.();
    });
  }

  const btns = APPS.map(([id, name], i) => {
    const cls = freePlay ? 'icon' : ('icon locked' + (id === 'swish' ? ' padlocked' : ''));
    const lockHtml = (!freePlay && id === 'swish') ? '<div class="padlock">🔒</div>' : '';
    const b = el('button', cls, `${ICONS[id]}<span>${name}</span>${lockHtml}`);
    b.addEventListener('click', () => {
      if (state.current || state.opening) return;
      if (freePlay || i === state.idx) open(i);
    });
    grid.appendChild(b);
    return b;
  });

  let breachRaf = 0;
  let breachActor = null;
  let breachDoneTimer = 0;
  let lockTimer = 0;
  let pulseTimer = 0;
  let alive = true;

  function refresh() {
    const banner = root.querySelector('.os-banner');
    if (freePlay) {
      if (banner) banner.textContent = '✨ Alla spel upplåsta — välj vad du vill spela!';
      btns.forEach((b) => {
        b.classList.remove('locked', 'padlocked', 'jump');
        b.querySelector('.badge')?.remove();
      });
      return;
    }
    const totalPre = APPS.length - 1;
    const donePre = Math.min(totalPre, state.done.size);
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
    if (freePlay) return;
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

  function closeCurrentApp() {
    if (!state.current) return;
    state.current.destroy();
    state.current = null;
    root.classList.remove('zoom-in');
    ctx.audio.setPuzzleDucking?.(false);
    ctx.audio.setSag?.(0);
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
      const appId = APPS[i][0];
      const mod = await import(`../apps/${appId}.js`);
      const app = mod.mount({
        audio: ctx.audio,
        stage: ctx.stage,
        onAppWin() {
          closeCurrentApp();
          if (freePlay) {
            if (appId === 'swish') { onFinished(); return; }
            root.classList.add('os-win-pulse');
            clearTimeout(pulseTimer);
            pulseTimer = setTimeout(() => { if (alive) root.classList.remove('os-win-pulse'); }, 900);
            ctx.audio.sfx('chime');
            push('✨ Snyggt jobbat! Välj nästa spel!');
            refresh();
            return;
          }
          state.done.add(i);
          state.idx = i + 1;
          if (state.idx >= APPS.length) { onFinished(); return; }
          schedule();
        },
      });
      if (freePlay) {
        app.el.classList.add('is-freeplay');
        const backBtn = el('button', 'app-back-btn', '← Jul-OS');
        backBtn.type = 'button';
        backBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          ctx.audio.sfx('tap');
          closeCurrentApp();
          refresh();
        });
        app.el.appendChild(backBtn);
      }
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

  if (freePlay) refresh();
  else if (fromBreach && startIdx === 0) playBreachIntro();
  else schedule();

  return {
    destroy() {
      alive = false;
      cancelAnimationFrame(breachRaf);
      clearTimeout(state.timer);
      clearTimeout(breachDoneTimer);
      clearTimeout(lockTimer);
      clearTimeout(pulseTimer);
      breachActor?.destroy();
      closeCurrentApp();
      root.remove();
    },
  };
}
