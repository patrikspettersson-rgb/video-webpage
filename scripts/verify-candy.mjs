#!/usr/bin/env node
// Verifiering av nya 6×6 Jul-Crush-motorn (ORDER #009, Scen 8).
import assert from 'node:assert/strict';
import {
  SIZE, CELLS, MAX_HP, MAX_MOVES, isCandy,
  newState, createBoard, findMatches, allMoves, isValidSwap,
  stepCascade, ensurePlayable, bestMove,
} from '../jul/apps/candy-engine.js';

// 1) Startbräde: 0 befintliga matcher och minst 3 giltiga drag (testa flera bräden)
for (let k = 0; k < 10; k++) {
  const s = newState();
  assert.equal(s.grid.length, CELLS, '6x6 = 36 rutor');
  assert.equal(s.hp, MAX_HP, 'start-HP = 6');
  assert.equal(s.moves, MAX_MOVES, 'start-drag = 9');
  assert.equal(s.busy, false, 'busy === false vid start');
  assert.equal(findMatches(s.grid).size, 0, 'startbräde har 0 befintliga matcher');
  assert.ok(allMoves(s.grid).length >= 3, 'startbräde har minst 3 giltiga drag');
  assert.ok(s.grid.every(isCandy), 'inga hål/null på startbrädet');
}

// 2) Giltigt byte + kaskad + påfyllning utan null/hål + minskad HP
{
  const s = newState();
  const mv = bestMove(s.grid);
  assert.ok(mv, 'bästa drag finns');
  const [a, b] = mv;
  assert.ok(isValidSwap(s.grid, a, b), 'draget är giltigt');
  const g = s.grid.slice();
  [g[a], g[b]] = [g[b], g[a]];
  const step = stepCascade(g);
  assert.ok(step.matched, 'kaskad träffade');
  assert.ok(step.cleared.length >= 3, 'minst 3 rensade rutor');
  assert.ok(step.damage >= 1, 'minst 1 skada på isskölden');
  assert.equal(step.grid.length, CELLS);
  assert.ok(step.grid.every(isCandy), 'inga null/hål efter gravitation & påfyllning');
}

// 3) Ogiltigt byte -> 0 skada, ogiltigt enligt isValidSwap
{
  const s = newState();
  let inv = null;
  for (let i = 0; i < CELLS && !inv; i++) {
    const r = (i / SIZE) | 0, c = i % SIZE;
    if (c + 1 < SIZE && !isValidSwap(s.grid, i, i + 1)) inv = [i, i + 1];
    else if (r + 1 < SIZE && !isValidSwap(s.grid, i, i + SIZE)) inv = [i, i + SIZE];
  }
  assert.ok(inv, 'hittade ogiltigt byte');
  assert.equal(isValidSwap(s.grid, inv[0], inv[1]), false, 'ogiltigt byte avvisas');
}

// 4) 4-i-rad = -2 HP (raket) och 5-i-rad / L/T = -3 HP (bomb)
{
  const row4 = [
    0, 0, 0, 0, 1, 2,
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    3, 4, 0, 1, 2, 3,
    4, 0, 1, 2, 3, 4,
    1, 2, 3, 4, 0, 1,
  ];
  const r4 = stepCascade(row4);
  assert.equal(r4.damage, 2, '4-i-rad gör exakt -2 HP');
  assert.equal(r4.groups[0].kind, 'rocket', '4-i-rad ger Polkagris-raket');
  assert.ok(r4.cleared.length >= 6, 'raket rensar hela raden');

  const row5 = [
    2, 2, 2, 2, 2, 1,
    0, 1, 3, 4, 0, 2,
    1, 3, 4, 0, 1, 3,
    3, 4, 0, 1, 2, 4,
    4, 0, 1, 2, 3, 0,
    0, 1, 2, 3, 4, 1,
  ];
  const r5 = stepCascade(row5);
  assert.equal(r5.damage, 3, '5-i-rad gör exakt -3 HP');
  assert.equal(r5.groups[0].kind, 'bomb', '5-i-rad ger Pepparkaks-bomb');

  const ltGrid = [
    3, 3, 3, 1, 2, 4,
    3, 0, 1, 2, 4, 0,
    3, 1, 2, 4, 0, 1,
    0, 2, 4, 0, 1, 2,
    1, 4, 0, 1, 2, 3,
    2, 0, 1, 2, 3, 4,
  ];
  const rLT = stepCascade(ltGrid);
  assert.equal(rLT.damage, 3, 'L/T-match gör exakt -3 HP');
  assert.equal(rLT.groups[0].kind, 'bomb', 'L/T-match ger Pepparkaks-bomb');
}

// 5) Auto-shuffle räddar ett riggat låst bräde utan giltiga drag
{
  const locked = new Array(CELLS);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      locked[r * SIZE + c] = (r * 2 + c) % 5;
    }
  }
  assert.equal(findMatches(locked).size, 0, 'riggat bräde har 0 matcher');
  assert.equal(allMoves(locked).length, 0, 'riggat bräde har 0 giltiga drag');
  const res = ensurePlayable(locked);
  assert.equal(res.shuffled, true, 'auto-shuffle triggas');
  assert.equal(findMatches(res.grid).size, 0, 'blandat bräde har 0 färdiga matcher');
  assert.ok(allMoves(res.grid).length >= 1, 'blandat bräde har giltiga drag');
}

console.log('✔ Jul-Crush 6×6: startbräde (>=3 drag), kaskad/gravitation, 4-raket (-2 HP), 5/L/T-bomb (-3 HP) & auto-shuffle OK.');
