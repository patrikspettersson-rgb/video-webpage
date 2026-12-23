#!/usr/bin/env node
// Verifiering av nya 6×6 Jul-Crush-motorn (ORDER #011, Scen 8).
import assert from 'node:assert/strict';
import {
  SIZE, CELLS, MAX_HP, MAX_MOVES, isCandy, cellSpecial, makeCell,
  newState, findMatches, allMoves, isValidSwap, isSpecialSwap,
  executeSpecialSwap, stepCascade, ensurePlayable, bestMove,
} from '../jul/apps/candy-engine.js';

// 1) Startbräde: 0 befintliga matcher, 10 drag, 6 HP och minst 3 giltiga drag
for (let k = 0; k < 10; k++) {
  const s = newState();
  assert.equal(s.grid.length, CELLS, '6x6 = 36 rutor');
  assert.equal(s.hp, MAX_HP, 'start-HP = 6');
  assert.equal(s.moves, MAX_MOVES, 'start-drag = 10');
  assert.equal(s.busy, false, 'busy === false vid start');
  assert.equal(findMatches(s.grid).size, 0, 'startbräde har 0 befintliga matcher');
  assert.ok(allMoves(s.grid).length >= 3, 'startbräde har minst 3 giltiga drag');
  assert.ok(s.grid.every(isCandy), 'inga hål/null på startbrädet');
}

// 2) Giltigt byte + kaskad + radvis gravitation & påfyllning utan null/hål + minskad HP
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
  assert.equal(step.falls.length, CELLS, 'falls-array för gravitation');
  assert.ok(step.falls.some((f) => f > 0), 'minst en bit föll via gravitation');
  assert.ok(step.grid.every(isCandy), 'inga null/hål efter gravitation & påfyllning');
}

// 3) Ogiltigt byte -> avvisas av isValidSwap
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

// 4) 4-i-rad skapar randig polkagris på brädet -> matchning av den ger -2 HP + stråle
{
  const row4 = [
    0, 0, 0, 0, 1, 2,
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    3, 4, 0, 1, 2, 3,
    4, 0, 1, 2, 3, 4,
    1, 2, 3, 4, 0, 1,
  ];
  const r4 = stepCascade(row4, () => 0.99, [1]);
  assert.equal(r4.groups[0].kind, 'striped', '4-i-rad skapar randig polkagris');
  assert.ok(r4.spawned.length === 1, 'specialgodis ligger kvar på brädet');
  const spCell = r4.grid.find((c) => cellSpecial(c) === 'striped-v' || cellSpecial(c) === 'striped-h');
  assert.ok(spCell, 'randig polkagris finns på brädet efter gravitation');

  // Matcha en randig polkagris -> -2 HP och hela raden/kolumnen rensas
  const trigGrid = [
    makeCell(0, 'striped-h'), 0, 0, 1, 2, 3,
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    3, 4, 0, 1, 2, 3,
    4, 0, 1, 2, 3, 4,
    1, 2, 3, 4, 0, 1,
  ];
  const rTrig = stepCascade(trigGrid);
  assert.equal(rTrig.damage, 2, 'randig polkagris gör -2 HP vid matchning');
  assert.ok(rTrig.cleared.length >= 6, 'randig polkagris rensar hela raden');
}

// 5) 5-i-rad / L/T skapar färgbomb på brädet -> dras mot valfri granne -> -3 HP
{
  const row5 = [
    2, 2, 2, 2, 2, 1,
    0, 1, 3, 4, 0, 2,
    1, 3, 4, 0, 1, 3,
    3, 4, 0, 1, 2, 4,
    4, 0, 1, 2, 3, 0,
    0, 1, 2, 3, 4, 1,
  ];
  const r5 = stepCascade(row5, () => 0.99, [2]);
  assert.equal(r5.groups[0].kind, 'colorbomb', '5-i-rad skapar färgbomb');
  assert.ok(r5.grid.some((c) => cellSpecial(c) === 'colorbomb'), 'färgbomb ligger kvar på brädet');

  const ltGrid = [
    3, 3, 3, 1, 2, 4,
    3, 0, 1, 2, 4, 0,
    3, 1, 2, 4, 0, 1,
    0, 2, 4, 0, 1, 2,
    1, 4, 0, 1, 2, 3,
    2, 0, 1, 2, 3, 4,
  ];
  const rLT = stepCascade(ltGrid);
  assert.equal(rLT.groups[0].kind, 'colorbomb', 'L/T-match skapar färgbomb');

  // Dra färgbomb mot godisgranne -> -3 HP
  const cbGrid = [
    makeCell(-2, 'colorbomb'), 1, 2, 3, 4, 0,
    1, 2, 1, 4, 3, 1,
    2, 0, 1, 2, 4, 2,
    3, 4, 2, 0, 1, 3,
    4, 3, 4, 1, 0, 4,
    0, 1, 3, 2, 4, 1,
  ];
  assert.equal(isSpecialSwap(cbGrid, 0, 1), true, 'färgbomb mot granne är giltigt specialbyte');
  assert.equal(isValidSwap(cbGrid, 0, 1), true, 'isValidSwap godkänner färgbomb');
  const cbRes = executeSpecialSwap(cbGrid, 0, 1);
  assert.equal(cbRes.damage, 3, 'färgbomb gör -3 HP');
  assert.ok(cbRes.cleared.length >= 6, 'färgbomb spränger alla bitar av färgen');

  // Special + Special-kombo -> -3 HP
  const comboGrid = cbGrid.slice();
  comboGrid[0] = makeCell(0, 'striped-h');
  comboGrid[1] = makeCell(1, 'striped-v');
  const comboRes = executeSpecialSwap(comboGrid, 0, 1);
  assert.equal(comboRes.damage, 3, 'special+special-kombo gör -3 HP');
  assert.ok(comboRes.cleared.length >= 11, 'korsrensning rensar rad + kolumn');
}

// 6) Auto-shuffle räddar ett riggat låst bräde utan giltiga drag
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

console.log('✔ Jul-Crush 6×6: 10 drag / 6 HP, randig 4-i-rad (-2 HP), färgbomb 5/L/T (-3 HP), special+special-kombo, gravitation & auto-shuffle OK.');
