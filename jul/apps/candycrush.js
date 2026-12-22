/** Scen 8 — Candy Crush: handbyggt 3-drags pussel "Superkombon". Logik i candy-engine.js. */
import { createApp } from './common.js';
import { el } from '../util.js';
import { LEVEL, newState, applyMove, isValidSwap, neighbors, solve, MAX_MOVES, SPIRIT, ROCKET, BOMB, CENTER } from './candy-engine.js';

const EMOJI = ['🍭', '🍯', '🍪', '⛄', '🟡'];
const glyph = (v) => (v === ROCKET ? '🚀' : v === BOMB ? '💣' : v === SPIRIT ? '👻' : EMOJI[v]);

export function mount(ctx) {
  return createApp({
    ctx,
    title: '🍬 Candy Crush — Superkombon',
    extraHead: '<span class="mv"></span>',
    init: (help) => ({ ...newState(LEVEL), status: 'play', sel: -1, hint: null, help, last: [], mega: false, msg: 'Exakt 3 drag! Krossa sockersköldens båda lager.' }),
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; s.hint = (solve(s) || [])[0] || null; return s; }
      if (a.type === 'tap') {
        const i = a.i;
        if (s.sel < 0) { if (s.grid[i] !== SPIRIT) { s.sel = i; ctx.audio.sfx('tap'); } return s; }
        if (s.sel === i) { s.sel = -1; return s; }
        if (!neighbors(s.sel).includes(i)) { s.sel = s.grid[i] === SPIRIT ? -1 : i; return s; }
        if (!isValidSwap(s, s.sel, i)) { s.msg = 'Inget match — försök ett annat byte (drag sparas).'; s.sel = -1; ctx.audio.sfx('hurt'); return s; }
        const r = applyMove(s, s.sel, i);
        const n = { ...r.state, status: 'play', sel: -1, help: s.help, last: r.cleared, mega: r.mega, hint: null, msg: '' };
        r.cleared.forEach((_, k) => k < 4 && ctx.audio.sfx('match', k));
        if (r.mega) { ctx.audio.sfx('boom'); ctx.audio.sfx('fanfare'); n.status = 'win'; n.msg = '💥 SUPERKOMBO! Sockerskölden krossades!'; }
        else if (n.moves >= MAX_MOVES) { n.status = 'lose'; n.loseMsg = 'Slut på drag — skölden håller!'; }
        else { n.msg = n.shield === 1 ? 'Ett lager sprack! Få ihop raketen och bomben…' : 'Bra drag!'; if (n.help) n.hint = (solve(n) || [])[0] || null; }
        return n;
      }
      return s;
    },
    setup(view, dispatch) {
      view.body.innerHTML = '<div class="cc-info" style="text-align:center;padding:10px;min-height:44px"></div><div class="cc-grid"></div><div class="cc-shield" style="text-align:center;padding:12px;font-size:20px"></div>';
      const grid = view.body.querySelector('.cc-grid');
      Object.assign(grid.style, { display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: '6px', padding: '8px 14px', maxWidth: '420px', margin: '0 auto' });
      for (let i = 0; i < 25; i++) {
        const b = el('button');
        Object.assign(b.style, { aspectRatio: '1', fontSize: '34px', border: '2px solid #ffffff22', borderRadius: '14px', background: '#ffffff10', color: '#fff', padding: 0, transition: 'transform .15s,background .15s' });
        b.addEventListener('click', () => dispatch({ type: 'tap', i }));
        grid.appendChild(b);
      }
      view.cells = [...grid.children];
    },
    render(s, view) {
      view.cells.forEach((b, i) => {
        const g = glyph(s.grid[i]);
        if (b.textContent !== g) b.textContent = g;
        const hint = s.hint && (s.hint[0] === i || s.hint[1] === i);
        b.style.background = i === s.sel ? '#ffd27a55' : hint ? '#2ecc7188' : s.last.includes(i) ? '#ffffff30' : '#ffffff10';
        b.style.transform = i === s.sel ? 'scale(1.1)' : 'none';
        if (i === CENTER) b.style.boxShadow = s.shield === 2 ? '0 0 0 4px #ff9ad5,0 0 0 8px #7ad7ff' : s.shield === 1 ? '0 0 0 4px #ff9ad5' : 'none';
      });
      view.head.querySelector('.mv').textContent = `Drag kvar: ${MAX_MOVES - s.moves}`;
      view.body.querySelector('.cc-info').textContent = s.msg;
      view.body.querySelector('.cc-shield').textContent = `Sockersköld: ${'🍬'.repeat(s.shield) || '—'}`;
    },
  });
}
