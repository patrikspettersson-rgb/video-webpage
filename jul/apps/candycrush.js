/** Scen 8 — Jul-Crush 6×6 (ORDER #013): 4 fasta, oflyttbara isblock (2×2 i mitten), 15 drag, isbrytning intill, specialgodis & anti-frys. */
import { createApp } from './common.js';
import { el } from '../util.js';
import { createSpiritActor } from '../spirit.js';
import {
  SIZE, CELLS, MAX_HP, MAX_MOVES,
  cellType, cellSpecial, isIceBlock, newState, isValidSwap, isSpecialSwap,
  executeSpecialSwap, neighbors, stepCascade, ensurePlayable, bestMove, countFrozenTiles,
} from './candy-engine.js';

const EMOJI = ['🍭', '🍯', '⭐', '🎄', '💎'];
const TINT = ['#ff4d6d', '#e89d2c', '#e09145', '#2ecc71', '#5ec8ff'];
const COMBO_WORDS = ['SÖTT! ✨', 'JULIGT! 🎄', 'MAGISKT! 🌟', 'SUPERKOMBO! 💥'];

export function mount(ctx) {
  let timers = [];
  let watchdog = null;
  let spirit = null;
  let boardSpirit = null;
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
      help: Boolean(help),
      last: [],
      falls: new Array(CELLS).fill(0),
      spawned: [],
      popText: '',
      idle: 0,
      shiverT: 2.4,
      msg: 'Krossa de 4 fasta isblocken! Matcha godis direkt intill isen ❄️',
    }),
    reduce(s, a) {
      if (a.type === 'tick') {
        if (s.status !== 'play') return s;
        s.shiverT = (s.shiverT || 0) - a.dt;
        if (s.shiverT <= 0 && !s.busy) {
          s.shiverT = 4.2;
          if (s.hp > 1) {
            spirit?.react('shiver');
            boardSpirit?.react('shiver');
            ctx.audio.playSpiritVoice?.('shiver');
          } else {
            spirit?.setMood('dizzy');
            boardSpirit?.setMood('dizzy');
          }
        }
        if (s.busy) return s;
        const idle = (s.idle || 0) + a.dt;
        if (idle >= 4 && !s.hint) {
          return { ...s, idle, hint: bestMove(s.grid, s.ice) };
        }
        return { ...s, idle };
      }
      if (a.type === 'nisse') {
        const extra = s.help ? 0 : 4;
        const prevIce = s.ice;
        const nextIce = prevIce.map((v) => (v > 0 ? Math.max(0, v - 1) : 0));
        // Om något isblock krossades av Nisse -> fyll på nya godisar säkert
        let nextGrid = s.grid;
        if (nextIce.some((v, idx) => prevIce[idx] > 0 && v === 0)) {
          nextGrid = ensurePlayable(s.grid, Math.random, 2, nextIce).grid;
        }
        const hp = countFrozenTiles(nextIce);
        const won = hp <= 0;
        if (hp < s.hp) ctx.audio.playIceCrack?.(true);
        if (won) ctx.audio.sfx('fanfare');
        return {
          ...s,
          help: true,
          grid: nextGrid,
          ice: nextIce,
          hp,
          moves: s.moves + extra,
          won,
          status: won ? 'win' : s.status,
          hint: won ? null : bestMove(nextGrid, nextIce),
          idle: 0,
          msg: won
            ? '💥 Nisse smälte sista isblocket! Swish-anden är fri!'
            : (extra ? '🎅 Nisse gav +4 drag & smälte 1 lager is!' : '🎅 Nisse smälte 1 lager is och visar bästa bytet!'),
        };
      }
      if (a.type === 'blockedIce') {
        ctx.audio.sfx('frost');
        return {
          ...s,
          sel: -1,
          idle: 0,
          msg: 'Isblocket sitter fast! Matcha godis intill (0 drag) ❄️',
        };
      }
      if (a.type === 'invalidSwap') {
        ctx.audio.sfx('hurt');
        return {
          ...s,
          sel: -1,
          idle: 0,
          msg: 'Ingen match — studsar tillbaka (drag sparas)!',
        };
      }
      if (a.type === 'beginSwap') {
        const { a: i0, b: i1 } = a;
        if (s.busy || s.status !== 'play' || !isValidSwap(s.grid, i0, i1, s.ice)) return s;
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
          msg: 'Krossar isen…',
        };
      }
      if (a.type === 'specialMove') {
        const { a: i0, b: i1 } = a;
        if (s.busy || s.status !== 'play' || !isSpecialSwap(s.grid, i0, i1, s.ice)) return s;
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
        const { grid, falls, cleared, groups, spawned, step, ice, iceBroken, shattered, remainingIce } = a;
        const nextIce = ice || s.ice;
        const hp = typeof remainingIce === 'number' ? remainingIce : countFrozenTiles(nextIce);
        const hasMega = groups.some((g) => g.kind === 'colorbomb-blast' || g.kind === 'mega-bomb' || g.kind === 'color-striped' || g.kind === 'cross-blast');
        const hasStripedSpawn = groups.some((g) => g.kind === 'striped');
        const hasBombSpawn = groups.some((g) => g.kind === 'colorbomb');
        const hasBeam = (a.beams && a.beams.length > 0);
        if (hasMega || hasBeam) ctx.audio.sfx('boom');
        ctx.audio.playCandyCombo?.(step + 1);
        ctx.audio.sfx('match', Math.min(3, step));
        if (iceBroken && iceBroken.length > 0) {
          ctx.audio.playIceCrack?.(Boolean(shattered));
        }

        if (iceBroken && iceBroken.length > 0) {
          if (hp <= 0) {
            spirit?.say('Nej! Isblocken krossades!', { mood: 'shock', voice: false, audio: ctx.audio, duration: 1500 });
            spirit?.dartAway(ctx.audio);
            boardSpirit?.dartAway(ctx.audio);
          } else {
            const nextMood = hp <= 1 ? 'dizzy' : 'idle';
            spirit?.react('shock', { restoreMood: nextMood });
            boardSpirit?.react('shock', { restoreMood: nextMood });
            const line = shattered ? 'Aj! Ett isblock krossades!' : 'Brrr! Isen spricker!';
            spirit?.say(line, { mood: 'shock', voice: 'hit', audio: ctx.audio, duration: 1600 });
          }
        }

        const popText = hp <= 0
          ? '💥 ALLA ISBLOCK KROSSADE!'
          : hasMega
            ? `🌟 FÄRGBOMB! (${iceBroken?.length || 0} isblock)`
            : hasBeam
              ? '🍭 POLKAGRIS-STRÅLE!'
              : hasBombSpawn
                ? '🎄 FÄRGBOMB SKAPAD!'
                : hasStripedSpawn
                  ? '🍬 RANDIG POLKAGRIS!'
                  : (iceBroken?.length ? `❄️ IS SPRACK! (${hp} kvar)` : COMBO_WORDS[Math.min(COMBO_WORDS.length - 1, step)]);

        return {
          ...s,
          grid,
          ice: nextIce,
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
          loseMsg: lost ? 'Slut på drag — isblocken höll!' : '',
          msg: won ? '💥 Alla 4 isblock krossade! Swish-anden flyr vidare!' : s.msg,
          hint: !won && !lost && s.help ? bestMove(s.grid, s.ice) : null,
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
          loseMsg: lost ? 'Slut på drag — isblocken höll!' : '',
        };
      }
      if (a.type === 'select') {
        if (s.busy || s.status !== 'play' || isIceBlock(s.ice, a.i)) return s;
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
            <div class="cc-hp-lbl">ISBLOCK KVAR: <b class="cc-hp-val">${MAX_HP}/${MAX_HP}</b></div>
            <div class="cc-hp-bar"><i></i></div>
            <div class="cc-mv-lbl">DRAG KVAR: <b class="cc-mv-val">${MAX_MOVES}</b></div>
          </div>
        </div>
        <div class="cc-info"></div>
        <div class="cc-gridwrap">
          <div class="cc-ice-prison" aria-hidden="true"></div>
          <div class="cc-grid"></div>
          <div class="cc-pop" aria-live="polite"></div>
          <div class="cc-fx"></div>
        </div>`;

      const spiritMount = view.body.querySelector('.cc-spirit-mount');
      spirit = createSpiritActor(spiritMount, { mood: 'idle', audio: ctx.audio, size: 58, className: 'spirit-ice-actor' });
      const prisonMount = view.body.querySelector('.cc-ice-prison');
      boardSpirit = createSpiritActor(prisonMount, { mood: 'idle', audio: ctx.audio, size: 78, className: 'spirit-board-trapped' });
      later(() => {
        spirit?.react('shiver');
        boardSpirit?.react('shiver');
        spirit?.say('Brrr! Krossa isblocken!', { mood: 'idle', voice: 'shiver', audio: ctx.audio, duration: 1800 });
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

      const blockShake = (...indices) => {
        for (const idx of indices) {
          const tile = idx >= 0 ? view.cells?.[idx] : null;
          if (!tile) continue;
          tile.classList.remove('cc-block-shake');
          void tile.offsetWidth;
          tile.classList.add('cc-block-shake');
          later(() => tile.classList.remove('cc-block-shake'), 360);
        }
      };

      const spawnIceShards = (cellIdx, heavy = false) => {
        const cell = view.cells?.[cellIdx];
        const wrap = view.body.querySelector('.cc-gridwrap');
        if (!cell || !wrap) return;
        const wr = wrap.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const cx = cr.left + cr.width / 2 - wr.left;
        const cy = cr.top + cr.height / 2 - wr.top;
        const count = heavy ? 11 : 6;
        for (let k = 0; k < count; k++) {
          const p = el('div', 'cc-shard');
          const ang = (k / count) * Math.PI * 2 + Math.random() * 0.5;
          const dist = (heavy ? 36 : 20) + Math.random() * 28;
          p.style.left = `${cx}px`;
          p.style.top = `${cy}px`;
          fxLayer.appendChild(p);
          requestAnimationFrame(() => {
            p.style.transform = `translate(${(Math.cos(ang) * dist).toFixed(1)}px, ${(Math.sin(ang) * dist - 8).toFixed(1)}px) rotate(${(Math.random() * 220 - 110).toFixed(0)}deg) scale(0.3)`;
            p.style.opacity = '0';
          });
          later(() => p.remove(), 420);
        }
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
        if (special === 'striped-h') beam.style.top = `${cr.top + cr.height / 2 - wr.top}px`;
        else beam.style.left = `${cr.left + cr.width / 2 - wr.left}px`;
        fxLayer.appendChild(beam);
        later(() => beam.remove(), 380);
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
        const res = stepCascade(cur.grid, Math.random, preferredOrigins, cur.ice);
        if (!res.matched) {
          if (cur.hp > 0 && cur.moves > 0) {
            const check = ensurePlayable(cur.grid, Math.random, 2, cur.ice);
            if (check.shuffled) {
              dispatch({ type: 'shuffled', grid: check.grid });
              showPop('Blandar julgodis! ✨');
            }
          }
          clearTimers();
          dispatch({ type: 'finishMove' });
          return;
        }
        res.cleared.slice(0, 8).forEach((idx) => {
          const t = cellType(cur.grid[idx]);
          if (t >= 0) spawnSugarParticles(idx, TINT[t] || '#ffd27a');
        });
        res.iceBroken?.forEach((hit) => spawnIceShards(hit.idx, hit.after === 0));
        res.beams?.forEach((bm) => spawnBeam(bm.idx, bm.special));
        dispatch({ type: 'cascadeStep', ...res, step });
        animateFalls(res.falls);
        showPop(getState().popText);
        later(() => runCascade(step + 1), 260);
      };

      const executeSwap = (i0, i1) => {
        const s = getState();
        if (s.busy || s.status !== 'play') return;
        if (isIceBlock(s.ice, i0) || isIceBlock(s.ice, i1)) {
          blockShake(i0, i1);
          dispatch({ type: 'blockedIce' });
          return;
        }
        if (!isValidSwap(s.grid, i0, i1, s.ice)) {
          animatePair(i0, i1, false);
          dispatch({ type: 'invalidSwap', a: i0, b: i1 });
          return;
        }
        if (isSpecialSwap(s.grid, i0, i1, s.ice)) {
          const res = executeSpecialSwap(s.grid, i0, i1, Math.random, s.ice);
          dispatch({ type: 'specialMove', a: i0, b: i1 });
          resetWatchdog();
          res.cleared.slice(0, 12).forEach((idx) => {
            const t = cellType(s.grid[idx]);
            if (t >= 0) spawnSugarParticles(idx, TINT[t] || '#ffd27a');
          });
          res.iceBroken?.forEach((hit) => spawnIceShards(hit.idx, hit.after === 0));
          res.beams?.forEach((bm) => spawnBeam(bm.idx, bm.special));
          later(() => {
            dispatch({ type: 'cascadeStep', ...res, step: 1 });
            animateFalls(res.falls);
            showPop(getState().popText);
            later(() => runCascade(1), 280);
          }, 120);
          return;
        }
        dispatch({ type: 'beginSwap', a: i0, b: i1 });
        animatePair(i0, i1, true);
        resetWatchdog();
        later(() => runCascade(0, [i1, i0]), 150);
      };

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
          if (isIceBlock(s.ice, i)) {
            drag.active = false;
            drag.skipClick = true;
            blockShake(i);
            dispatch({ type: 'blockedIce' });
            return;
          }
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
          const s = getState();
          const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
          const step = (grid.getBoundingClientRect().width || 300) / SIZE;
          const thresh = Math.max(15, Math.min(20, step * 0.28));
          const horiz = Math.abs(dx) >= Math.abs(dy);
          const r0 = (i / SIZE) | 0, c0 = i % SIZE;
          const r1 = r0 + (horiz ? 0 : (dy > 0 ? 1 : -1));
          const c1 = c0 + (horiz ? (dx > 0 ? 1 : -1) : 0);
          const nb = (r1 >= 0 && r1 < SIZE && c1 >= 0 && c1 < SIZE) ? (r1 * SIZE + c1) : -1;

          // Total spärr mot att dra in i ett fast isblock -> blockShake & 0 förbrukade drag!
          if (nb >= 0 && isIceBlock(s.ice, nb)) {
            drag.active = false;
            drag.swiped = true;
            drag.skipClick = true;
            clearDragVisual();
            blockShake(nb, i);
            dispatch({ type: 'blockedIce' });
            return;
          }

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
          if (isIceBlock(s.ice, i)) {
            blockShake(i);
            dispatch({ type: 'blockedIce' });
            return;
          }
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
        boardSpirit?.destroy();
        spirit = null;
        boardSpirit = null;
      };
    },
    render(s, view) {
      view.cells.forEach((b, i) => {
        const cell = s.grid[i];
        const iceLv = s.ice ? (s.ice[i] || 0) : 0;
        const frozenBlock = iceLv > 0;

        b.dataset.ice = String(iceLv);
        b.classList.toggle('cc-ice-block', frozenBlock);
        b.classList.toggle('cc-ice-2', iceLv === 2);
        b.classList.toggle('cc-ice-1', iceLv === 1);

        if (frozenBlock) {
          if (b.textContent !== '🧊') b.textContent = '🧊';
          b.classList.remove('cc-striped-h', 'cc-striped-v', 'cc-colorbomb', 'cc-match', 'cc-hint');
          b.style.background = iceLv === 2
            ? 'radial-gradient(circle at 30% 25%,#ffffffcc,#9be6ff88 45%,#1d6094dd 100%)'
            : 'radial-gradient(circle at 30% 25%,#ffffff99,#7bd5ff66 45%,#184870cc 100%)';
          b.style.transform = '';
          return;
        }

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
      const prison = view.body.querySelector('.cc-ice-prison');
      if (prison) prison.style.opacity = s.hp > 0 ? String(0.35 + (s.hp / MAX_HP) * 0.45) : '0';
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
