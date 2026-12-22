/** Scen 9 — Inställningar: logik med synliga kablar + Sabotage-hand. */
import { createApp } from './common.js';
import { el, assetUrl } from '../util.js';

const NAMES = ['Flygplansläge', 'Wi-Fi', 'Bluetooth', 'Swish-kanal', 'Julfrid'];
const GOAL = [0, 1, 1, 1, 1];
// Dolda kopplingar: klick på reglage i vänder också de listade.
const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4, 2], [4, 0]];
const SCRAMBLE = [1, 2, 3, 4]; // garanterar lösning på ≤ 4 klick
const ROW_H = 78;

function press(sw, i) {
  const n = sw.slice();
  LINKS[i].forEach((j) => (n[j] ^= 1));
  return n;
}
const eq = (a, b) => a.every((v, i) => v === b[i]);

/** Minsta klickmängd (brute force 2^5) som tar nuvarande läge till målet. */
export function solveSet(sw) {
  let best = null;
  for (let m = 0; m < 32; m++) {
    let t = sw;
    const set = [];
    for (let i = 0; i < 5; i++) if (m & (1 << i)) { t = press(t, i); set.push(i); }
    if (eq(t, GOAL) && (!best || set.length < best.length)) best = set;
  }
  return best;
}

export function startSwitches() {
  let s = GOAL.slice();
  SCRAMBLE.forEach((i) => (s = press(s, i)));
  return s;
}

export function mount(ctx) {
  return createApp({
    ctx,
    title: '⚙️ Inställningar',
    bg: 'settings-bg.webp',
    extraHead: '<span class="tm timer-red"></span>',
    init: (help) => ({ status: 'play', t: 0, sw: startSwitches(), flash: null, flashT: 0, help, hand: null, handDone: false, clicks: 0 }),
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; return s; }
      if (a.type === 'tap' && s.status === 'play') {
        s.sw = press(s.sw, a.i);
        s.flash = LINKS[a.i]; s.flashT = 0.5; s.from = a.i; s.clicks++;
        ctx.audio.sfx('spark');
        if (eq(s.sw, GOAL)) { s.status = 'win'; ctx.audio.sfx('chime', 4); }
      }
      if (a.type === 'swat' && s.hand) { s.hand = null; ctx.audio.sfx('snap'); }
      if (a.type === 'tick') {
        s.t += a.dt; s.flashT = Math.max(0, s.flashT - a.dt);
        if (s.t > 10 && !s.hand && !s.handDone) { s.hand = { x: 1.2, row: 1 }; s.handDone = true; ctx.audio.sfx('warn'); }
        if (s.hand) {
          s.hand.x -= a.dt * (s.help ? 0.22 : 0.4);
          if (s.hand.x <= 0.7) { s.sw[1] ^= 1; s.hand = null; ctx.audio.sfx('snap'); }
        }
        if (s.t >= 20) { s.status = 'lose'; s.loseMsg = 'Fabriksåterställning! Tiden tog slut.'; }
      }
      return s;
    },
    setup(view, dispatch) {
      const list = el('div', 'sw-list');
      view.body.appendChild(list);
      view.body.insertAdjacentHTML('beforeend', '<svg class="traces" width="100%" height="100%"></svg>');
      view.svg = view.body.querySelector('svg');
      const rows = NAMES.map((n, i) => {
        const r = el('div', 'sw-row glass brass', `<span>${n}</span><span class="tog lever"></span>`);
        r.style.height = ROW_H - 14 + 'px';
        r.addEventListener('click', () => dispatch({ type: 'tap', i }));
        list.appendChild(r);
        return r;
      });
      view.rows = rows;
      list.style.paddingTop = '16px';
      const hand = el('img', 'hand-img');
      hand.src = assetUrl('settings-hand.webp');
      hand.alt = '';
      hand.draggable = false;
      hand.hidden = true;
      hand.addEventListener('pointerdown', (e) => { e.stopPropagation(); dispatch({ type: 'swat' }); });
      view.body.appendChild(hand);
      view.hand = hand;
      // hand-snärt: klicka direkt på handen
    },
    render(s, view) {
      view.rows.forEach((r, i) => {
        r.querySelector('.tog').classList.toggle('on', !!s.sw[i]);
        r.style.outline = s.help && solveSet(s.sw)?.[0] === i ? '3px solid #2ecc71' : 'none';
      });
      const airplane = s.sw[0], peace = s.sw[4];
      view.body.style.filter = `brightness(${airplane ? 0.55 : 1}) ${peace ? 'sepia(.35) saturate(1.2)' : ''}`;
      view.head.querySelector('.tm').textContent = `FABRIKSÅTERSTÄLLNING: ${Math.max(0, 20 - s.t).toFixed(0)}s`;
      // kretsar
      let svg = '';
      LINKS.forEach((ls, i) => ls.forEach((j) => {
        if (j === i) return;
        const on = s.flashT > 0 && s.from === i && s.flash.includes(j);
        const y1 = 16 + i * ROW_H + 32, y2 = 16 + j * ROW_H + 32, x = 8 + i * 4;
        svg += `<path d="M ${x} ${y1} L ${x} ${y2}" stroke="${on ? '#ffe36a' : '#d98a3d44'}" stroke-width="${on ? 4 : 2}" fill="none" ${on ? 'filter="drop-shadow(0 0 6px #ffe36a)"' : ''}/>`;
        if (on) svg += `<circle cx="${x}" cy="${y2}" r="6" fill="#ffe36a"/>`;
      }));
      view.svg.innerHTML = svg;
      if (s.hand) {
        view.hand.hidden = false;
        const rowY = view.rows[1].offsetTop;
        view.hand.style.left = s.hand.x * view.body.clientWidth + 'px';
        view.hand.style.top = rowY - 40 + 'px';
      } else view.hand.hidden = true;
    },
  });
}
