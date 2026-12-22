/**
 * Gemensam app-arkitektur (ORDER #005 Del C.7):
 *  - state + dispatch(action) är separerat från render(), så Fas 4 (WebSocket)
 *    kan skicka/ta emot actions utan omskrivning.
 *  - Riktigt förlustläge med omstart på 1 tryck + kaxig ande-replik.
 *  - Efter 3 misslyckade försök tänds en frivillig "Nisse-hjälp"-knapp.
 *
 * App-kontrakt:  createApp({ ctx, title, init(help), reduce(state, action), render(state, view), setup(view, dispatch) })
 *   state.status: 'play' | 'lose' | 'win';  state.loseMsg valfri replik.
 *   Action {type:'tick', dt} skickas varje bildruta.
 */
import { el, assetUrl } from '../util.js';

const TAUNTS = [
  'Hihi! Där fick du inte fatt i mig!',
  'För långsam, tomtefar!',
  'Det där var nära… nästan!',
  'Jag är snabbare än en renpruttar!',
  'Försök igen, om du törs! 👻',
];

export function createApp({ ctx, title, init, reduce, render, setup, extraHead = '', bg = '', fullBody = false }) {
  const root = el('div', 'app' + (fullBody ? ' fullbody' : ''));
  if (bg) root.style.backgroundImage = `url(${assetUrl(bg)})`;
  const head = el('div', 'app-head', `<span>${title}</span><span class="hx">${extraHead}</span>`);
  const body = el('div', 'app-body');
  root.append(head, body);
  const nisseBtn = el('button', 'nisse', '🎅 Nisse-hjälp');
  nisseBtn.hidden = true;
  root.appendChild(nisseBtn);

  const view = { root, body, head: head.querySelector('.hx'), ctx };
  /** För appar utan hård förlust (t.ex. Swish): räkna missar mot Nisse-hjälpen. */
  view.softFail = () => {
    fails++;
    if (fails >= 3 && !help) nisseBtn.hidden = false;
  };
  let help = false;
  let fails = 0;
  let state = init(help);
  let raf = 0;
  let last = performance.now();
  let overlay = null;
  let done = false;
  let alive = true;

  const dispatch = (action) => {
    if (!alive) return;
    const prev = state.status;
    state = reduce(state, action) || state;
    if (prev === 'play' && state.status === 'lose') onLose();
    if (prev !== 'win' && state.status === 'win' && !done) {
      done = true;
      setTimeout(() => alive && ctx.onAppWin(), 700);
    }
  };

  function onLose() {
    fails++;
    ctx.audio.sfx('lose');
    overlay = el('div', 'overlay');
    overlay.innerHTML = `<div style="font-size:60px">👻</div><h2>${state.loseMsg || 'Misslyckades!'}</h2><p>“${TAUNTS[(fails - 1) % TAUNTS.length]}”</p><button class="btn">Försök igen</button>`;
    overlay.querySelector('button').addEventListener('click', restart);
    root.appendChild(overlay);
    if (fails >= 3) nisseBtn.hidden = false;
  }

  function restart() {
    overlay?.remove();
    overlay = null;
    ctx.audio.sfx('tap');
    state = init(help);
    view.onRestart?.(state);
  }

  nisseBtn.addEventListener('click', () => {
    help = true;
    nisseBtn.hidden = true;
    dispatch({ type: 'nisse' });
    ctx.audio.sfx('chime');
  });

  setup(view, dispatch, () => state);

  const loop = (now) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.status === 'play') dispatch({ type: 'tick', dt });
    render(state, view);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    el: root,
    /** För tester/Fas 4 (WebSocket): läs state och skicka actions utifrån. */
    getState: () => state,
    dispatch,
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      view.cleanup?.();
      root.remove();
    },
  };
}
