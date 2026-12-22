/** Scen 8 — Candy Crush: handbyggt 3-drags pussel "Superkombon". Logik i candy-engine.js. */
import { createApp } from './common.js';
import { el, assetUrl } from '../util.js';
import { LEVEL, newState, applyMove, isValidSwap, neighbors, solve, MAX_MOVES, SPIRIT, ROCKET, BOMB, CENTER } from './candy-engine.js';

const EMOJI = ['🍭', '🍯', '⭐', '🎅', '🟡']; // polkagris, knäck, pepparkaksstjärna, skumtomte, gelétopp
const TINT = ['#ff4d6d', '#d9902f', '#e0a15a', '#ffffff', '#ffd23f', '#7ad7ff', '#ff7a3c']; // + raket, bomb
const glyph = (v) => (v === ROCKET ? '🚀' : v === BOMB ? '💣' : v === SPIRIT ? '' : EMOJI[v]);
const tint = (v) => (v === ROCKET ? TINT[5] : v === BOMB ? TINT[6] : TINT[v] || '#fff');

export function mount(ctx) {
  return createApp({
    ctx,
    title: '🍬 Candy Crush — Superkombon',
    bg: 'candy-bg.webp',
    extraHead: '<span class="mv"></span>',
    init: (help) => ({ ...newState(LEVEL), status: 'play', sel: -1, hint: null, help, last: [], bounce: [], mega: false, msg: 'Dra en godisbit mot grannen — exakt 3 drag!' }),
    reduce(s, a) {
      if (a.type === 'nisse') { s.help = true; s.hint = (solve(s) || [])[0] || null; return s; }
      if (a.type === 'invalidSwap') {
        s.msg = 'Inget match — pjäserna studsar tillbaka (drag sparas).';
        s.sel = -1;
        s.bounce = [a.a, a.b];
        ctx.audio.sfx('hurt');
        return s;
      }
      if (a.type === 'swap') {
        const { a: i0, b: i1 } = a;
        if (!neighbors(i0).includes(i1)) return s;
        if (!isValidSwap(s, i0, i1)) {
          s.msg = 'Inget match — pjäserna studsar tillbaka (drag sparas).';
          s.sel = -1;
          s.bounce = [i0, i1];
          ctx.audio.sfx('hurt');
          return s;
        }
        const r = applyMove(s, i0, i1);
        const n = { ...r.state, status: 'play', sel: -1, help: s.help, last: r.cleared, bounce: [], mega: r.mega, hint: null, msg: '' };
        r.cleared.forEach((_, k) => k < 4 && ctx.audio.sfx('match', k));
        if (r.mega) { ctx.audio.sfx('boom'); ctx.audio.sfx('fanfare'); n.status = 'win'; n.msg = '💥 SUPERKOMBO! Sockerskölden krossades!'; }
        else if (n.moves >= MAX_MOVES) { n.status = 'lose'; n.loseMsg = 'Slut på drag — skölden håller!'; }
        else { n.msg = n.shield === 1 ? 'Ett lager sprack! Få ihop raketen och bomben…' : 'Bra drag!'; if (n.help) n.hint = (solve(n) || [])[0] || null; }
        return n;
      }
      if (a.type === 'tap') {
        const i = a.i;
        if (s.sel < 0) { if (s.grid[i] !== SPIRIT) { s.sel = i; ctx.audio.sfx('tap'); } return s; }
        if (s.sel === i) { s.sel = -1; return s; }
        if (!neighbors(s.sel).includes(i)) { s.sel = s.grid[i] === SPIRIT ? -1 : i; return s; }
        if (!isValidSwap(s, s.sel, i)) { s.msg = 'Inget match — försök ett annat byte (drag sparas).'; s.bounce = [s.sel, i]; s.sel = -1; ctx.audio.sfx('hurt'); return s; }
        const r = applyMove(s, s.sel, i);
        const n = { ...r.state, status: 'play', sel: -1, help: s.help, last: r.cleared, bounce: [], mega: r.mega, hint: null, msg: '' };
        r.cleared.forEach((_, k) => k < 4 && ctx.audio.sfx('match', k));
        if (r.mega) { ctx.audio.sfx('boom'); ctx.audio.sfx('fanfare'); n.status = 'win'; n.msg = '💥 SUPERKOMBO! Sockerskölden krossades!'; }
        else if (n.moves >= MAX_MOVES) { n.status = 'lose'; n.loseMsg = 'Slut på drag — skölden håller!'; }
        else { n.msg = n.shield === 1 ? 'Ett lager sprack! Få ihop raketen och bomben…' : 'Bra drag!'; if (n.help) n.hint = (solve(n) || [])[0] || null; }
        return n;
      }
      return s;
    },
    setup(view, dispatch) {
      view.body.style.paddingTop = '27vh';
      view.body.innerHTML = `<div class="cc-info" style="text-align:center;padding:10px;min-height:44px"></div><div class="cc-gridwrap" style="position:relative;width:min(82vw,40vh,420px);margin:0 auto"><div class="cc-grid"></div><img class="cc-crystal" alt="" src="${assetUrl('swish-spirit.webp')}"></div><div class="cc-shield" style="text-align:center;padding:12px;font-size:20px"></div>`;
      const grid = view.body.querySelector('.cc-grid');
      Object.assign(grid.style, { display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: '5px', padding: '7px', touchAction: 'none', userSelect: 'none' });
      grid.classList.add('cc-board');

      const drag = { active: false, i: -1, sx: 0, sy: 0, swiped: false, skipClick: false };
      const clearDragVisual = () => {
        if (drag.i >= 0 && view.cells?.[drag.i]) {
          view.cells[drag.i].classList.remove('cc-lifted');
          view.cells[drag.i].style.transform = '';
        }
      };

      const animatePair = (i0, i1, valid) => {
        const b0 = view.cells[i0], b1 = view.cells[i1];
        if (!b0 || !b1) return;
        const dc = (i1 % 5) - (i0 % 5), dr = Math.floor(i1 / 5) - Math.floor(i0 / 5);
        const step = (grid.getBoundingClientRect().width || 320) / 5;
        const tx = dc * step, ty = dr * step;
        if (valid) {
          b0.style.transition = b1.style.transition = 'none';
          b0.style.transform = `translate(${tx}px,${ty}px)`;
          b1.style.transform = `translate(${-tx}px,${-ty}px)`;
          requestAnimationFrame(() => {
            b0.style.transition = b1.style.transition = 'transform .17s cubic-bezier(.2,.9,.3,1)';
            b0.style.transform = b1.style.transform = '';
          });
        } else {
          b0.style.transition = b1.style.transition = 'transform .14s ease-out';
          b0.style.transform = `translate(${tx * 0.55}px,${ty * 0.55}px)`;
          b1.style.transform = `translate(${-tx * 0.55}px,${-ty * 0.55}px)`;
          setTimeout(() => {
            b0.style.transition = b1.style.transition = 'transform .18s cubic-bezier(.34,1.56,.64,1)';
            b0.style.transform = b1.style.transform = '';
          }, 130);
        }
      };

      const trySwipe = (i0, i1) => {
        const s = view.getState ? view.getState() : null;
        if (s && s.grid[i1] === SPIRIT) {
          animatePair(i0, i1, false);
          dispatch({ type: 'invalidSwap', a: i0, b: i1 });
          return;
        }
        const ok = s ? isValidSwap(s, i0, i1) : true;
        if (ok) {
          dispatch({ type: 'swap', a: i0, b: i1 });
          animatePair(i0, i1, true);
        } else {
          animatePair(i0, i1, false);
          dispatch({ type: 'invalidSwap', a: i0, b: i1 });
        }
      };

      for (let i = 0; i < 25; i++) {
        const b = el('button');
        b.className = 'cc-tile';
        b.style.aspectRatio = '1';
        b.addEventListener('pointerdown', (e) => {
          drag.active = true;
          drag.i = i;
          drag.sx = e.clientX;
          drag.sy = e.clientY;
          drag.swiped = false;
          drag.skipClick = false;
          b.classList.add('cc-lifted');
          try { b.setPointerCapture?.(e.pointerId); } catch {}
        });
        b.addEventListener('pointermove', (e) => {
          if (!drag.active || drag.swiped || drag.i !== i) return;
          const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
          const step = (grid.getBoundingClientRect().width || 320) / 5;
          const thresh = Math.max(16, Math.min(24, step * 0.28));
          const horiz = Math.abs(dx) >= Math.abs(dy);
          const follow = Math.max(-step * 0.45, Math.min(step * 0.45, horiz ? dx : dy));
          b.style.transform = horiz ? `translateX(${follow.toFixed(1)}px) scale(1.12)` : `translateY(${follow.toFixed(1)}px) scale(1.12)`;
          if (Math.hypot(dx, dy) >= thresh) {
            drag.swiped = true;
            drag.active = false;
            drag.skipClick = true;
            clearDragVisual();
            const r0 = Math.floor(i / 5), c0 = i % 5;
            const r1 = r0 + (horiz ? 0 : (dy > 0 ? 1 : -1));
            const c1 = c0 + (horiz ? (dx > 0 ? 1 : -1) : 0);
            if (r1 >= 0 && r1 < 5 && c1 >= 0 && c1 < 5) trySwipe(i, r1 * 5 + c1);
          }
        });
        const endDrag = () => {
          if (!drag.active) return;
          drag.active = false;
          clearDragVisual();
        };
        b.addEventListener('pointerup', endDrag);
        b.addEventListener('pointercancel', endDrag);
        b.addEventListener('click', () => {
          if (drag.skipClick) { drag.skipClick = false; return; }
          dispatch({ type: 'tap', i });
        });
        grid.appendChild(b);
      }
      view.cells = [...grid.children];
    },
    render(s, view) {
      view.getState = () => s;
      view.cells.forEach((b, i) => {
        const g = glyph(s.grid[i]);
        if (b.textContent !== g) b.textContent = g;
        const hint = s.hint && (s.hint[0] === i || s.hint[1] === i);
        const col = i === CENTER ? '#ffffff08' : tint(s.grid[i]);
        const base = `radial-gradient(circle at 32% 26%,#fffd,#fff3 26%,#0000 48%),radial-gradient(circle at 50% 60%,${col}cc,${col}55 70%,#0004 100%)`;
        b.style.background = i === s.sel ? `radial-gradient(circle,#ffd27aee,#ffd27a55),${base}` : hint ? `radial-gradient(circle,#2ecc71cc,#2ecc7155),${base}` : s.last.includes(i) ? `radial-gradient(circle,#fff9,#fff2),${base}` : base;
        if (!b.classList.contains('cc-lifted')) b.style.transform = i === s.sel ? 'scale(1.1)' : '';
        b.classList.toggle('cc-match', s.last.includes(i));
        if (i === CENTER) b.style.boxShadow = s.shield === 2 ? '0 0 0 4px #ff9ad5,0 0 0 8px #7ad7ff' : s.shield === 1 ? '0 0 0 4px #ff9ad5' : 'none';
      });
      view.head.querySelector('.mv').textContent = `Drag kvar: ${MAX_MOVES - s.moves}`;
      view.body.querySelector('.cc-info').textContent = s.msg;
      view.body.querySelector('.cc-shield').textContent = `Sockersköld: ${'🍬'.repeat(s.shield) || '—'}`;
    },
  });
}
