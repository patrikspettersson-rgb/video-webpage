#!/usr/bin/env node
// Verifiering av nya 6×6 Jul-Crush-motorn (ORDER #012, Scen 8: 6 frysta isrutor ice: 2->1->0, 14 drag).
import assert from 'node:assert/strict';
import {
  SIZE, CELLS, MAX_HP, MAX_MOVES, ICE_INDICES, isCandy, cellSpecial, makeCell,
  newState, createIceGrid, countFrozenTiles, applyIceDamage,
  findMatches, allMoves, isValidSwap, isSpecialSwap,
  executeSpecialSwap, stepCascade, ensurePlayable, bestMove,
} from '../jul/apps/candy-engine.js';

// 1) Startbräde: 0 befintliga matcher, 14 drag, 6 frysta isrutor (ice: 2) i 2x3-zon och minst 3 giltiga drag
for (let k = 0; k < 10; k++) {
  const s = newState();
  assert.equal(s.grid.length, CELLS, '6x6 = 36 rutor');
  assert.equal(s.hp, 6, 'start-HP = 6 frysta isrutor');
  assert.equal(MAX_HP, 6, 'MAX_HP = 6');
  assert.equal(s.moves, 14, 'start-drag = 14');
  assert.equal(MAX_MOVES, 14, 'MAX_MOVES = 14');
  assert.equal(countFrozenTiles(s.ice), 6, '6 frysta isrutor');
  for (const idx of ICE_INDICES) assert.equal(s.ice[idx], 2, `isruta ${idx} börjar på ice=2`);
  assert.equal(s.busy, false, 'busy === false vid start');
  assert.equal(findMatches(s.grid).size, 0, 'startbräde har 0 befintliga matcher');
  assert.ok(allMoves(s.grid).length >= 3, 'startbräde har minst 3 giltiga drag');
  assert.ok(s.grid.every(isCandy), 'inga hål/null på startbrädet');
}

// 2) Isbrytning: direkt match (-1), ortogonalt angränsande match (-1), och direkt specialexplosion (-2 -> krossad!)
{
  const ice = createIceGrid();
  // Direkt match på isruta 13 -> ice[13]: 2 -> 1, angränsande 14 och 19: 2 -> 1
  const rDirect = applyIceDamage(ice, [13], []);
  assert.equal(rDirect.ice[13], 1, 'direkt match spräcker isruta 2 -> 1');
  assert.equal(rDirect.ice[14], 1, 'angränsande isruta spräcks också 2 -> 1');
  assert.equal(rDirect.ice[19], 1, 'ortogonalt angränsande isruta under spräcks 2 -> 1');
  assert.equal(rDirect.shattered, false, 'ingen isruta krossad ännu');

  // En till direkt match på 13 -> ice[13]: 1 -> 0 (befriad!)
  const rShatter = applyIceDamage(rDirect.ice, [13], []);
  assert.equal(rShatter.ice[13], 0, 'andra träffen krossar isruta 1 -> 0');
  assert.equal(rShatter.shattered, true, 'shattered === true när en ruta når 0');
  assert.equal(rShatter.remainingIce, 3, '13, 14, 19 nådde 0 -> 3 kvar');

  // Direkt specialexplosion på oskadad isruta 21 (ice: 2) -> -2 dvs. krossas direkt till 0!
  const rSpec = applyIceDamage(ice, [21], [21]);
  assert.equal(rSpec.ice[21], 0, 'direkt specialexplosion krossar isruta 2 -> 0 direkt');
  assert.equal(rSpec.shattered, true, 'specialexplosion sätter shattered === true');

  // Angränsande vanlig match strax utanför 2x3-zonen (t.ex. ruta 7 ovanför isruta 13) -> -1 på ruta 13
  const rAdj = applyIceDamage(ice, [7], []);
  assert.equal(rAdj.ice[13], 1, 'vanlig 3-i-rad intill en isruta ger -1 på angränsande fryst ruta');
}

// 3) Giltigt byte + kaskad + radvis gravitation & påfyllning utan null/hål + bestMove prioriterar is
{
  const s = newState();
  const mv = bestMove(s.grid, s.ice);
  assert.ok(mv, 'bästa drag finns');
  const [a, b] = mv;
  assert.ok(isValidSwap(s.grid, a, b), 'draget är giltigt');
  const g = s.grid.slice();
  [g[a], g[b]] = [g[b], g[a]];
  const step = stepCascade(g, Math.random, [b, a], s.ice);
  assert.ok(step.matched, 'kaskad träffade');
  assert.ok(step.cleared.length >= 3, 'minst 3 rensade rutor');
  assert.equal(step.grid.length, CELLS);
  assert.equal(step.falls.length, CELLS, 'falls-array för gravitation');
  assert.ok(step.falls.some((f) => f > 0), 'minst en bit föll via gravitation');
  assert.ok(step.grid.every(isCandy), 'inga null/hål efter gravitation & påfyllning');
}

// 4) 4-i-rad skapar randig polkagris -> stråle krossar isrutor på raden (-2 direkt!)
{
  const row4 = [
    0, 0, 0, 0, 1, 2,
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    3, 4, 0, 1, 2, 3,
    4, 0, 1, 2, 3, 4,
    1, 2, 3, 4, 0, 1,
  ];
  const r4 = stepCascade(row4, () => 0.99, [1], createIceGrid());
  assert.equal(r4.groups[0].kind, 'striped', '4-i-rad skapar randig polkagris');
  assert.ok(r4.spawned.length === 1, 'specialgodis ligger kvar på brädet');
  assert.ok(r4.grid.find((c) => cellSpecial(c) === 'striped-v' || cellSpecial(c) === 'striped-h'), 'randig polkagris finns på brädet');

  // Matcha en horisontell randig polkagris på rad 2 (där isrutorna 13, 14, 15 ligger) -> alla 3 krossas direkt!
  const trigGrid = [
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    makeCell(0, 'striped-h'), 0, 0, 1, 2, 3,
    3, 4, 1, 2, 3, 4,
    4, 0, 2, 3, 4, 0,
    1, 2, 3, 4, 0, 1,
  ];
  const rTrig = stepCascade(trigGrid, Math.random, [], createIceGrid());
  assert.equal(rTrig.ice[13], 0, 'polkagris-stråle krossar isruta 13 direkt');
  assert.equal(rTrig.ice[14], 0, 'polkagris-stråle krossar isruta 14 direkt');
  assert.equal(rTrig.ice[15], 0, 'polkagris-stråle krossar isruta 15 direkt');
  assert.equal(rTrig.remainingIce, 3, '3 isrutor kvar efter att hela rad 2 rensats');
}

// 5) 5-i-rad / L/T skapar färgbomb -> färgbomb + special-kombo krossar is direkt (-2)
{
  const row5 = [
    2, 2, 2, 2, 2, 1,
    0, 1, 3, 4, 0, 2,
    1, 3, 4, 0, 1, 3,
    3, 4, 0, 1, 2, 4,
    4, 0, 1, 2, 3, 0,
    0, 1, 2, 3, 4, 1,
  ];
  const r5 = stepCascade(row5, () => 0.99, [2], createIceGrid());
  assert.equal(r5.groups[0].kind, 'colorbomb', '5-i-rad skapar färgbomb');
  assert.ok(r5.grid.some((c) => cellSpecial(c) === 'colorbomb'), 'färgbomb ligger kvar på brädet');

  const cbGrid = [
    makeCell(-2, 'colorbomb'), 1, 2, 3, 4, 0,
    1, 2, 1, 4, 3, 1,
    2, 1, 1, 1, 4, 2,
    3, 4, 1, 1, 1, 3,
    4, 3, 4, 1, 0, 4,
    0, 1, 3, 2, 4, 1,
  ];
  assert.equal(isSpecialSwap(cbGrid, 0, 1), true, 'färgbomb mot granne är giltigt specialbyte');
  const cbRes = executeSpecialSwap(cbGrid, 0, 1, Math.random, createIceGrid());
  assert.equal(cbRes.ice[13], 0, 'färgbomb krossar isruta 13 direkt (-2)');
  assert.equal(cbRes.ice[14], 0, 'färgbomb krossar isruta 14 direkt (-2)');
  assert.equal(cbRes.ice[15], 0, 'färgbomb krossar isruta 15 direkt (-2)');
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

console.log('✔ Jul-Crush 6×6 (ORDER #012): 14 drag / 6 frysta isrutor (2->1->0), direkt/angränsande/special-isbrytning, polkagris, färgbomb & auto-shuffle OK.');
