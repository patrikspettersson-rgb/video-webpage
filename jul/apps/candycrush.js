/** Scen 8 — Jul-Crush 6×6 (ORDER #011): äkta specialgodis på brädet, realtidsdrag, radvis gravitation & ande i issköld. */
import { createApp } from './common.js';
import { el } from '../util.js';
import { createSpiritActor } from '../spirit.js';
import {
  SIZE, CELLS, MAX_HP,
  cellType, cellSpecial, newState, isValidSwap, isSpecialSwap,
  executeSpecialSwap, neighbors, stepCascade, ensurePlayable, bestMove,
} from './candy-engine.js';

const EMOJI = ['🍭', '🍯', '⭐', '🎄', '💎'];
const TINT = ['#ff4d6d', '#e89d2c', '#e09145', '#2ecc71', '#5ec8ff'];
const COMBO_WORDS = ['SÖTT! ✨', 'JULIGT! 🎄', 'MAGISKT! 🌟', 'SUPERKOMBO! 💥'];

export function mount(ctx) {
  let timers = [];
  let watchdog = null;
  let spirit = null;
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
  };

  return createApp({
    ctx,
    title: '🍬 Jul-Crush',
    bg: 'candy-bg.webp',
    extraHead: '<span class="mv"></span>',
    init: (help) => ({
      ...newState(),
      status: 'play',
      sel: -1,
      hint: null,
      help,
      last: [],
      falls: new Array(CELLS).fill(0),
      spawned: [],
      popText: '',
      idle: 0,
      shiverT: 2.4,
      msg: 'Dra en godisbit mot grannen — 4 ger polkagris, 5/L/T ger färgbomb!',
    }),
    reduce(s, a) {
      if (a.type === 'tick') {
        if (s.status !== 'play') return s;
        s.shiverT = (s.shiverT || 0) - a.dt;
        if (s.shiverT <= 0 && !s.busy) {
          s.shiverT = 4.2;
          if (s.hp > 2) {
            spirit?.react('shiver');
            ctx.audio.playSpiritVoice?.('shiver');
          } else {
            spirit?.setMood('dizzy');
          }
        }
        if (s.busy) return s;
        const idle = (s.idle || 0) + a.dt;
        if (idle >= 4 && !s.hint) {
          return { ...s, idle, hint: bestMove(s.grid) };
        }
        return { ...s, idle };
      }
      if (a.type === 'nisse') {
        const extra = s.help ? 0 : 3;
        return {
          ...s,
          help: true,
          moves: s.moves + extra,
          hint: bestMove(s.grid),
          idle: 0,
          msg: extra ? '🎅 Nisse gav +3 extra drag och visar bästa bytet!' : '🎅 Bästa bytet blinkar!',
        };
      }
      if (a.type === 'invalidSwap') {
        ctx.audio.sfx('hurt');
        return {
          ...s,
          sel: -1,
          idle: 0,
          msg: 'Inget match — studsar tillbaka (drag sparas)!',
        };
      }
      if (a.type === 'beginSwap') {
        const { a: i0, b: i1 } = a;
        if (s.busy || s.status !== 'play' || !isValidSwap(s.grid, i0, i1)) return s;
        const grid = s.grid.slice();
        [grid[i0], grid[i1]] = [grid[i1], grid[i0]];
        return {
          ...s,
          grid,
          moves: Math.max(0, s.moves - 1),
          busy: true,
          sel: -1,
          hint: null,
          last: [],
          falls: new Array(CELLS).fill(0),
          spawned: [],
          idle: 0,
          msg: 'Krossar isskölden…',
        };
      }
      if (a.type === 'specialMove') {
        const { a: i0, b: i1 } = a;
        if (s.busy || s.status !== 'play' || !isSpecialSwap(s.grid, i0, i1)) return s;
        return {
          ...s,
          moves: Math.max(0, s.moves - 1),
          busy: true,
          sel: -1,
          hint: null,
          last: [],
          falls: new Array(CELLS).fill(0),
          spawned: [],
          idle: 0,
          msg: '🎆 Färgbomb / Specialkombo!',
        };
      }
      if (a.type === 'cascadeStep') {
        const { grid, falls, cleared, damage, groups, spawned, step } = a;
        const hp = Math.max(0, s.hp - damage);
        const hasMega = groups.some((g) => g.kind === 'colorbomb-blast' || g.kind === 'mega-bomb' || g.kind === 'color-striped' || g.kind === 'cross-blast');
        const hasStripedSpawn = groups.some((g) => g.kind === 'striped');
        const hasBombSpawn = groups.some((g) => g.kind === 'colorbomb');
        const hasBeam = (a.beams && a.beams.length > 0);
        if (hasMega || hasBeam) ctx.audio.sfx('boom');
        ctx.audio.playCandyCombo?.(step + 1);
        ctx.audio.sfx('match', Math.min(3, step));

        if (damage > 0 && spirit) {
          if (hp <= 0) {
            spirit.say('Nej! Isskölden sprack!', { mood: 'shock', voice: false, audio: ctx.audio, duration: 1500 });
            spirit.dartAway(ctx.audio);
          } else {
            const nextMood = hp <= 2 ? 'dizzy' : 'idle';
            spirit.react('shock', { restoreMood: nextMood });
            const line = hasMega ? 'Inte färgbomben!' : hp <= 2 ? 'Aj! Isskölden spricker!' : 'Brrr! Kallt!';
            spirit.say(line, { mood: 'shock', voice: 'hit', audio: ctx.audio, duration: 1800 });
          }
        }

        const popText = hasMega
          ? `🌟 FÄRGBOMB! -${damage} HP`
          : hasBeam
            ? `🍭 POLKAGRIS-STRÅLE! -${damage} HP`
            : hasBombSpawn
              ? '🎄 FÄRGBOMB SKAPAD!'
              : hasStripedSpawn
                ? '🍬 RANDIG POLKAGRIS!'
                : COMBO_WORDS[Math.min(COMBO_WORDS.length - 1, step)];

        return {
          ...s,
          grid,
          hp,
          last: cleared,
          falls: falls || new Array(CELLS).fill(0),
          spawned: spawned || [],
          popText,
          idle: 0,
          msg: popText,
        };
      }
      if (a.type === 'shuffled') {
        return {
          ...s,
          grid: a.grid,
          falls: new Array(CELLS).fill(0),
          popText: 'Blandar julgodis! ✨',
          msg: 'Blandar julgodis! ✨',
        };
      }
      if (a.type === 'finishMove') {
        const won = s.hp <= 0;
        const lost = !won && s.moves <= 0;
        if (won) ctx.audio.sfx('fanfare');
        return {
          ...s,
          busy: false,
          last: [],
          falls: new Array(CELLS).fill(0),
          spawned: [],
          won,
          lost,
          status: won ? 'win' : lost ? 'lose' : 'play',
          loseMsg: lost ? 'Slut på drag — isskölden höll!' : '',
          msg: won ? '💥 Isskölden krossad! Swish-anden är fri!' : s.msg,
          hint: !won && !lost && s.help ? bestMove(s.grid) : null,
        };
      }
      if (a.type === 'watchdogUnlock') {
        if (!s.busy) return s;
        const won = s.hp <= 0;
        const lost = !won && s.moves <= 0;
        return {
          ...s,
          busy: false,
          last: [],
          falls: new Array(CELLS).fill(0),
          spawned: [],
          status: won ? 'win' : lost ? 'lose' : 'play',
          loseMsg: lost ? 'Slut på drag — isskölden höll!' : '',
        };
      }
      if (a.type === 'select') {
        if (s.busy || s.status !== 'play') return s;
        const i = a.i;
        if (s.sel < 0) { ctx.audio.sfx('tap'); return { ...s, sel: i, idle: 0 }; }
        if (s.sel === i) return { ...s, sel: -1, idle: 0 };
        if (!neighbors(s.sel).includes(i)) { ctx.audio.sfx('tap'); return { ...s, sel: i, idle: 0 }; }
        return s;
      }
      return s;
    },
    setup(view, dispatch, getState) {
      ctx.audio.setPuzzleDucking?.(true);

      view.body.innerHTML = `
        <div class="cc-top">
          <div class="cc-spirit-box" data-cracks="0">
            <div class="cc-spirit-mount"></div>
            <div class="cc-ice-shield"></div>
            <div class="cc-ice-cracks"></div>
            <div class="cc-spark-target"></div>
          </div>
          <div class="cc-hud">
            <div class="cc-hp-lbl">IS-SKÖLD: <b class="cc-hp-val">6/6</b></div>
            <div class="cc-hp-bar"><i></i></div>
            <div class="cc-mv-lbl">DRAG KVAR: <b class="cc-mv-val">10</b></div>
          </div>
        </div>
        <div class="cc-info"></div>
        <div class="cc-gridwrap">
          <div class="cc-grid"></div>
          <div class="cc-pop" aria-live="polite"></div>
          <div class="cc-fx"></div>
        </div>`;

      const spiritMount = view.body.querySelector('.cc-spirit-mount');
      spirit = createSpiritActor(spiritMount, { mood: 'idle', audio: ctx.audio, size: 58, className: 'spirit-ice-actor' });
      later(() => {
        spirit?.react('shiver');
        spirit?.say('Brrr! Kallt!', { mood: 'idle', voice: 'shiver', audio: ctx.audio, duration: 1800 });
      }, 250);

      const grid = view.body.querySelector('.cc-grid');
      const fxLayer = view.body.querySelector('.cc-fx');
      const popEl = view.body.querySelector('.cc-pop');
      Object.assign(grid.style, {
        display: 'grid',
        gridTemplateColumns: `repeat(${SIZE}, 1fr)`,
        gap: '5px',
        padding: '8px',
        touchAction: 'none',
        userSelect: 'none',
      });
      grid.classList.add('cc-board');

      const resetWatchdog = () => {
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          watchdog = null;
          if (getState().busy) dispatch({ type: 'watchdogUnlock' });
        }, 900);
      };

      const spawnSugarParticles = (cellIdx, color) => {
        const cell = view.cells?.[cellIdx];
        const wrap = view.body.querySelector('.cc-gridwrap');
        if (!cell || !wrap) return;
        const wr = wrap.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const cx = cr.left + cr.width / 2 - wr.left;
        const cy = cr.top + cr.height / 2 - wr.top;
        for (let k = 0; k < 5; k++) {
          const p = el('div', 'cc-sugar');
          const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.6;
          const dist = 18 + Math.random() * 24;
          p.style.left = `${cx}px`;
          p.style.top = `${cy}px`;
          p.style.background = color;
          fxLayer.appendChild(p);
          requestAnimationFrame(() => {
            p.style.transform = `translate(${(Math.cos(ang) * dist).toFixed(1)}px, ${(Math.sin(ang) * dist).toFixed(1)}px) scale(0.2)`;
            p.style.opacity = '0';
          });
          later(() => p.remove(), 340);
        }
      };

      const spawnBeam = (idx, special) => {
        const cell = view.cells?.[idx];
        const wrap = view.body.querySelector('.cc-gridwrap');
        if (!cell || !wrap) return;
        const wr = wrap.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const beam = el('div', 'cc-beam ' + (special === 'striped-h' ? 'h' : 'v'));
        if (special === 'striped-h') {
          beam.style.top = `${cr.top + cr.height / 2 - wr.top}px`;
        } else {
          beam.style.left = `${cr.left + cr.width / 2 - wr.left}px`;
        }
        fxLayer.appendChild(beam);
        later(() => beam.remove(), 380);
      };

      const spawnSpark = (fromIdx) => {
        const cell = view.cells?.[fromIdx];
        const target = view.body.querySelector('.cc-spark-target');
        const wrap = view.body.querySelector('.cc-gridwrap');
        if (!cell || !target || !wrap) return;
        const wr = wrap.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const tr = target.getBoundingClientRect();
        const spark = el('div', 'cc-spark');
        const sx = cr.left + cr.width / 2 - wr.left;
        const sy = cr.top + cr.height / 2 - wr.top;
        const ex = tr.left + tr.width / 2 - wr.left;
        const ey = tr.top + tr.height / 2 - wr.top;
        spark.style.left = sx + 'px';
        spark.style.top = sy + 'px';
        fxLayer.appendChild(spark);
        requestAnimationFrame(() => {
          spark.style.transform = `translate(${(ex - sx).toFixed(1)}px, ${(ey - sy).toFixed(1)}px) scale(1.4)`;
          spark.style.opacity = '0';
        });
        later(() => spark.remove(), 340);
      };

      const animateFalls = (falls) => {
        if (!falls) return;
        const step = (grid.getBoundingClientRect().width || 300) / SIZE;
        falls.forEach((rows, i) => {
          if (rows <= 0) return;
          const b = view.cells?.[i];
          if (!b) return;
          b.style.transition = 'none';
          b.style.transform = `translateY(${(-rows * step).toFixed(1)}px)`;
          requestAnimationFrame(() => {
            b.style.transition = `transform ${Math.min(340, 140 + rows * 42)}ms cubic-bezier(.22,.85,.35,1)`;
            b.style.transform = 'scaleY(0.92)';
            later(() => {
              if (!b) return;
              b.style.transition = 'transform 110ms cubic-bezier(.34,1.56,.64,1)';
              b.style.transform = '';
            }, Math.min(320, 130 + rows * 40));
          });
        });
      };

      const showPop = (text) => {
        if (!text) return;
        popEl.textContent = text;
        popEl.classList.remove('show');
        void popEl.offsetWidth;
        popEl.classList.add('show');
      };

      const animatePair = (i0, i1, valid) => {
        const b0 = view.cells[i0], b1 = view.cells[i1];
        if (!b0 || !b1) return;
        const dc = (i1 % SIZE) - (i0 % SIZE), dr = ((i1 / SIZE) | 0) - ((i0 / SIZE) | 0);
        const step = (grid.getBoundingClientRect().width || 300) / SIZE;
        const tx = dc * step, ty = dr * step;
        if (valid) {
          b0.style.transition = b1.style.transition = 'none';
          b0.style.transform = `translate(${tx}px,${ty}px)`;
          b1.style.transform = `translate(${-tx}px,${-ty}px)`;
          requestAnimationFrame(() => {
            b0.style.transition = b1.style.transition = 'transform .14s cubic-bezier(.2,.9,.3,1)';
            b0.style.transform = b1.style.transform = '';
          });
        } else {
          b0.style.transition = b1.style.transition = 'transform .12s ease-out';
          b0.style.transform = `translate(${tx * 0.52}px,${ty * 0.52}px)`;
          b1.style.transform = `translate(${-tx * 0.52}px,${-ty * 0.52}px)`;
          later(() => {
            b0.style.transition = b1.style.transition = 'transform .18s cubic-bezier(.34,1.56,.64,1)';
            b0.style.transform = b1.style.transform = '';
          }, 120);
        }
      };

      const runCascade = (step = 0, preferredOrigins = []) => {
        resetWatchdog();
        const cur = getState();
        if (cur.status !== 'play') { clearTimers(); return; }
        const res = stepCascade(cur.grid, Math.random, preferredOrigins);
        if (!res.matched) {
          if (cur.hp > 0 && cur.moves > 0) {
            const check = ensurePlayable(cur.grid);
            if (check.shuffled) {
              dispatch({ type: 'shuffled', grid: check.grid });
              showPop('Blandar julgodis! ✨');
            }
          }
          clearTimers();
          dispatch({ type: 'finishMove' });
          return;
        }
        res.cleared.slice(0, 8).forEach((idx) => spawnSugarParticles(idx, TINT[cellType(cur.grid[idx])] || '#ffd27a'));
        res.beams?.forEach((bm) => spawnBeam(bm.idx, bm.special));
        dispatch({ type: 'cascadeStep', ...res, step });
        animateFalls(res.falls);
        showPop(getState().popText);
        if (res.groups[0]) spawnSpark(res.groups[0].origin);
        later(() => runCascade(step + 1), 260);
      };

      const executeSwap = (i0, i1) => {
        const s = getState();
        if (s.busy || s.status !== 'play') return;
        if (!isValidSwap(s.grid, i0, i1)) {
          animatePair(i0, i1, false);
          dispatch({ type: 'invalidSwap', a: i0, b: i1 });
          return;
        }
        if (isSpecialSwap(s.grid, i0, i1)) {
          const res = executeSpecialSwap(s.grid, i0, i1);
          dispatch({ type: 'specialMove', a: i0, b: i1 });
          resetWatchdog();
          res.cleared.slice(0, 12).forEach((idx) => spawnSugarParticles(idx, TINT[cellType(s.grid[idx])] || '#ffd27a'));
          res.beams?.forEach((bm) => spawnBeam(bm.idx, bm.special));
          later(() => {
            dispatch({ type: 'cascadeStep', ...res, step: 1 });
            animateFalls(res.falls);
            showPop(getState().popText);
            spawnSpark(i1);
            later(() => runCascade(1), 280);
          }, 120);
          return;
        }
        dispatch({ type: 'beginSwap', a: i0, b: i1 });
        animatePair(i0, i1, true);
        resetWatchdog();
        later(() => runCascade(0, [i1, i0]), 150);
      };

      // Realtids-dragning: både greppad bit OCH grannbit glider mjukt emot varandra
      const drag = { active: false, i: -1, neighbor: -1, sx: 0, sy: 0, swiped: false, skipClick: false };
      const clearDragVisual = () => {
        if (drag.i >= 0 && view.cells?.[drag.i]) {
          view.cells[drag.i].classList.remove('cc-lifted');
          view.cells[drag.i].style.transform = '';
        }
        if (drag.neighbor >= 0 && view.cells?.[drag.neighbor]) {
          view.cells[drag.neighbor].style.transform = '';
        }
        drag.neighbor = -1;
      };

      for (let i = 0; i < CELLS; i++) {
        const b = el('button', 'cc-tile');
        b.style.aspectRatio = '1';
        b.addEventListener('pointerdown', (e) => {
          const s = getState();
          if (s.busy || s.status !== 'play') return;
          drag.active = true;
          drag.i = i;
          drag.neighbor = -1;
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
          const step = (grid.getBoundingClientRect().width || 300) / SIZE;
          const thresh = Math.max(15, Math.min(20, step * 0.28));
          const horiz = Math.abs(dx) >= Math.abs(dy);
          const r0 = (i / SIZE) | 0, c0 = i % SIZE;
          const r1 = r0 + (horiz ? 0 : (dy > 0 ? 1 : -1));
          const c1 = c0 + (horiz ? (dx > 0 ? 1 : -1) : 0);
          const nb = (r1 >= 0 && r1 < SIZE && c1 >= 0 && c1 < SIZE) ? (r1 * SIZE + c1) : -1;

          if (drag.neighbor >= 0 && drag.neighbor !== nb && view.cells?.[drag.neighbor]) {
            view.cells[drag.neighbor].style.transform = '';
          }
          drag.neighbor = nb;

          const follow = Math.max(-step * 0.52, Math.min(step * 0.52, horiz ? dx : dy));
          b.style.transform = horiz ? `translateX(${follow.toFixed(1)}px) scale(1.12)` : `translateY(${follow.toFixed(1)}px) scale(1.12)`;
          if (nb >= 0 && view.cells?.[nb]) {
            view.cells[nb].style.transform = horiz ? `translateX(${(-follow * 0.85).toFixed(1)}px)` : `translateY(${(-follow * 0.85).toFixed(1)}px)`;
          }

          if (Math.hypot(dx, dy) >= thresh && nb >= 0) {
            drag.swiped = true;
            drag.active = false;
            drag.skipClick = true;
            clearDragVisual();
            executeSwap(i, nb);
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
          const s = getState();
          if (s.busy || s.status !== 'play') return;
          if (s.sel >= 0 && s.sel !== i && neighbors(s.sel).includes(i)) {
            executeSwap(s.sel, i);
          } else {
            dispatch({ type: 'select', i });
          }
        });
        grid.appendChild(b);
      }

      view.cells = [...grid.children];
      view.onRestart = () => clearTimers();
      view.cleanup = () => {
        clearTimers();
        ctx.audio.setPuzzleDucking?.(false);
        spirit?.destroy();
        spirit = null;
      };
    },
    render(s, view) {
      view.cells.forEach((b, i) => {
        const cell = s.grid[i];
        const sp = cellSpecial(cell);
        const v = cellType(cell);
        const g = sp === 'colorbomb' ? '🔮' : (EMOJI[v] ?? '');
        if (b.textContent !== g) b.textContent = g;
        b.classList.toggle('cc-striped-h', sp === 'striped-h');
        b.classList.toggle('cc-striped-v', sp === 'striped-v');
        b.classList.toggle('cc-colorbomb', sp === 'colorbomb');

        const hint = s.hint && (s.hint[0] === i || s.hint[1] === i);
        const col = sp === 'colorbomb' ? '#ff9aff' : (TINT[v] || '#fff');
        const base = sp === 'colorbomb'
          ? 'radial-gradient(circle at 35% 30%,#fff,#ff7ae5 38%,#4b2294 82%,#15082e 100%)'
          : `radial-gradient(circle at 32% 24%,#fffd,#fff3 24%,#0000 46%),radial-gradient(circle at 50% 60%,${col}cc,${col}55 72%,#0004 100%)`;

        b.style.background = i === s.sel
          ? `radial-gradient(circle,#ffd27aee,#ffd27a55),${base}`
          : hint
            ? `radial-gradient(circle,#2ecc71cc,#2ecc7155),${base}`
            : s.last.includes(i)
              ? `radial-gradient(circle,#fff9,#fff2),${base}`
              : base;
        if (!b.classList.contains('cc-lifted') && !s.falls?.[i]) {
          b.style.transform = i === s.sel ? 'scale(1.08)' : '';
        }
        b.classList.toggle('cc-match', s.last.includes(i));
        b.classList.toggle('cc-hint', Boolean(hint));
      });
      const cracks = MAX_HP - s.hp;
      const box = view.body.querySelector('.cc-spirit-box');
      if (box) box.dataset.cracks = String(cracks);
      const hpBar = view.body.querySelector('.cc-hp-bar i');
      if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (s.hp / MAX_HP) * 100))}%`;
      const hpVal = view.body.querySelector('.cc-hp-val');
      if (hpVal) hpVal.textContent = `${s.hp}/${MAX_HP}`;
      const mvVal = view.body.querySelector('.cc-mv-val');
      if (mvVal) mvVal.textContent = String(s.moves);
      view.head.querySelector('.mv').textContent = `Drag kvar: ${s.moves}`;
      view.body.querySelector('.cc-info').textContent = s.msg;
    },
  });
}
