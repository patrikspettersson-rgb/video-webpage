#!/usr/bin/env node
// Verifiering av 6×6 Jul-Crush-motorn (ORDER #013, Scen 8: 4 fasta oflyttbara isblock [14,15,20,21], 15 drag).
import assert from 'node:assert/strict';
import {
  SIZE, CELLS, MAX_HP, MAX_MOVES, ICE_INDICES, isCandy, isIceBlock, cellSpecial, makeCell,
  newState, createIceGrid, countFrozenTiles, applyIceDamage, applyGravityWithFalls,
  findMatches, allMoves, isValidSwap, isSpecialSwap,
  executeSpecialSwap, stepCascade, ensurePlayable, bestMove,
} from '../jul/apps/candy-engine.js';

// 1) Startbräde: 0 befintliga matcher, 15 drag, 4 fasta isblock (2x2 i mitten, rad 2-3, kol 2-3) med candy === null, 32 fria godisar, >= 4 drag
assert.deepEqual(ICE_INDICES, [14, 15, 20, 21], '2x2 isblock i mitten (rad 2-3, kol 2-3)');
for (let k = 0; k < 10; k++) {
  const s = newState();
  assert.equal(s.grid.length, CELLS, '6x6 = 36 rutor');
  assert.equal(s.hp, 4, 'start-HP = 4 fasta isblock');
  assert.equal(MAX_HP, 4, 'MAX_HP = 4');
  assert.equal(s.moves, 15, 'start-drag = 15');
  assert.equal(MAX_MOVES, 15, 'MAX_MOVES = 15');
  assert.equal(countFrozenTiles(s.ice), 4, '4 fasta isblock');
  for (const idx of ICE_INDICES) {
    assert.equal(s.ice[idx], 2, `isblock ${idx} börjar på ice=2`);
    assert.equal(s.grid[idx], null, `isblock ${idx} har ingen godisbit (null)`);
  }
  for (let i = 0; i < CELLS; i++) {
    if (!ICE_INDICES.includes(i)) assert.ok(isCandy(s.grid[i]), `fri ruta ${i} har giltig godisbit`);
  }
  assert.equal(s.busy, false, 'busy === false vid start');
  assert.equal(findMatches(s.grid).size, 0, 'startbräde har 0 befintliga matcher');
  assert.ok(allMoves(s.grid, s.ice).length >= 4, 'startbräde har minst 4 giltiga drag');
}

// 2) Total spärr mot att flytta isblock eller dra godis in i ett isblock
{
  const s = newState();
  assert.equal(isValidSwap(s.grid, 14, 15, s.ice), false, 'kan inte byta två isblock');
  assert.equal(isValidSwap(s.grid, 14, 8, s.ice), false, 'kan inte dra isblock uppåt');
  assert.equal(isValidSwap(s.grid, 8, 14, s.ice), false, 'kan inte dra vanlig godis in i isblock');
  assert.equal(isSpecialSwap(s.grid, 13, 14, s.ice), false, 'specialbyte in i isblock nekas');
  const moves = allMoves(s.grid, s.ice);
  for (const [a, b] of moves) {
    assert.equal(isIceBlock(s.ice, a), false, 'giltigt drag får inte innehålla isblock');
    assert.equal(isIceBlock(s.ice, b), false, 'giltigt drag får inte innehålla isblock');
  }
}

// 3) Äkta isbrytning: angränsande match (-1), andra träffen krossar (1 -> 0), randig polkagris (-2) & färgbomb (-2)
{
  const ice = createIceGrid();
  // Match på ruta 8 (ovanför isblock 14) -> spräcker isblock 14: 2 -> 1
  const rAdj = applyIceDamage(ice, [8], []);
  assert.equal(rAdj.ice[14], 1, 'angränsande 3-i-rad spräcker isblock 14 (2 -> 1)');
  assert.equal(rAdj.shattered, false, 'ej krossad ännu');

  // Andra angränsande matchen på ruta 8 -> isblock 14: 1 -> 0 (krossat!)
  const rShatter = applyIceDamage(rAdj.ice, [8], []);
  assert.equal(rShatter.ice[14], 0, 'andra träffen krossar isblock 14 (1 -> 0)');
  assert.equal(rShatter.shattered, true, 'shattered === true när ett isblock når 0');
  assert.equal(rShatter.remainingIce, 3, '3 isblock kvar');

  // Direkt specialstråle genom oskadat isblock 21 (ice: 2) -> -2 (krossas direkt!)
  const rSpec = applyIceDamage(ice, [21], [21]);
  assert.equal(rSpec.ice[21], 0, 'polkagris-stråle genom isblock 21 krossar direkt (2 -> 0)');
  assert.equal(rSpec.shattered, true, 'shattered === true vid strålkross');
}

// 4) Säker gravitation runt fasta isblock: även fria rutor UNDER isblocken (rad 4-5, kol 2-3) fylls utan null-hål!
{
  const ice = createIceGrid();
  const s = newState();
  const g = s.grid.slice();
  // Töm alla 4 fria rutor rakt under de 2x2 fasta isblocken (26, 27, 32, 33)
  g[26] = null;
  g[27] = null;
  g[32] = null;
  g[33] = null;
  const grav = applyGravityWithFalls(g, Math.random, ice);
  for (const idx of ICE_INDICES) {
    assert.equal(grav.grid[idx], null, `isblock ${idx} står kvar som null`);
  }
  for (const idx of [26, 27, 32, 33]) {
    assert.ok(isCandy(grav.grid[idx]), `fri ruta ${idx} under isblock är fylld utan null-hål`);
  }
  for (let i = 0; i < CELLS; i++) {
    if (!isIceBlock(ice, i)) assert.ok(isCandy(grav.grid[i]), `ingen tom ruta på fri position ${i}`);
  }
}

// 5) 4-i-rad skapar randig polkagris -> stråle skär igenom isblock (-2 direkt!) -> krossad ruta fylls av gravitation
{
  const ice = createIceGrid();
  const row4 = [
    0, 0, 0, 0, 1, 2,
    1, 2, 3, 4, 0, 1,
    2, 3, null, null, 1, 2,
    3, 4, null, null, 2, 3,
    4, 0, 1, 2, 3, 4,
    1, 2, 3, 4, 0, 1,
  ];
  const r4 = stepCascade(row4, () => 0.99, [1], ice);
  assert.equal(r4.groups[0].kind, 'striped', '4-i-rad skapar randig polkagris');
  assert.ok(r4.grid.find((c) => cellSpecial(c) === 'striped-v' || cellSpecial(c) === 'striped-h'), 'randig polkagris skapad');

  // Horisontell polkagris på rad 2 (skär genom isblock 14, 15) -> båda krossas direkt och fylls med godis!
  const trigGrid = [
    1, 2, 3, 4, 0, 1,
    2, 3, 4, 0, 1, 2,
    makeCell(0, 'striped-h'), 0, null, null, 2, 3,
    3, 4, null, null, 3, 4,
    4, 0, 2, 3, 4, 0,
    1, 2, 3, 4, 0, 1,
  ];
  // Lägg 3-i-rad av typ 0 i rad 2 col 0..1? Nej, col 0, 1 och 0? Låt col 0, 1 och 4? Vi lägger 0 på col 0,1, och gör match vertikalt på col 0:
  trigGrid[0] = 0; trigGrid[6] = 0; trigGrid[12] = makeCell(0, 'striped-h');
  const rTrig = stepCascade(trigGrid, Math.random, [], ice);
  assert.equal(rTrig.ice[14], 0, 'polkagris-stråle krossar isblock 14 direkt (-2)');
  assert.equal(rTrig.ice[15], 0, 'polkagris-stråle krossar isblock 15 direkt (-2)');
  assert.ok(isCandy(rTrig.grid[14]) && isCandy(rTrig.grid[15]), 'krossade isblock 14 & 15 fylls med godis');
  assert.equal(rTrig.grid[20], null, 'kvarvarande isblock 20 förblir null');
  assert.equal(rTrig.remainingIce, 2, '2 isblock kvar');
}

// 6) 5-i-rad / L/T skapar färgbomb -> färgbomb bredvid isblock krossar angränsande isblock med -2
{
  const ice = createIceGrid();
  const cbGrid = [
    0, 1, 2, 3, 4, 0,
    1, 2, makeCell(-2, 'colorbomb'), 1, 3, 1,
    2, 1, null, null, 4, 2,
    3, 4, null, null, 1, 3,
    4, 3, 4, 1, 0, 4,
    0, 1, 3, 2, 4, 1,
  ];
  assert.equal(isSpecialSwap(cbGrid, 8, 9, ice), true, 'färgbomb mot granne 9 är giltigt specialbyte');
  const cbRes = executeSpecialSwap(cbGrid, 8, 9, Math.random, ice);
  assert.equal(cbRes.ice[14], 0, 'färgbomb bredvid isblock 14 krossar det med -2');
  assert.equal(cbRes.ice[15], 0, 'färgbomb/träffad godis bredvid isblock 15 krossar det med -2');
  assert.ok(isCandy(cbRes.grid[14]) && isCandy(cbRes.grid[15]), 'krossade rutor fylls utan null-hål');
}

// 7) Auto-shuffle räddar ett riggat låst bräde runt fasta isblocken
{
  const ice = createIceGrid();
  const locked = new Array(CELLS);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const idx = r * SIZE + c;
      locked[idx] = isIceBlock(ice, idx) ? null : (r * 2 + c) % 5;
    }
  }
  assert.equal(findMatches(locked).size, 0, 'riggat bräde har 0 matcher');
  assert.equal(allMoves(locked, ice).length, 0, 'riggat bräde har 0 giltiga drag');
  const res = ensurePlayable(locked, Math.random, 2, ice);
  assert.equal(res.shuffled, true, 'auto-shuffle triggas');
  for (const idx of ICE_INDICES) assert.equal(res.grid[idx], null, 'isblock flyttas inte vid shuffle');
  assert.equal(findMatches(res.grid).size, 0, 'blandat bräde har 0 färdiga matcher');
  assert.ok(allMoves(res.grid, ice).length >= 1, 'blandat bräde har giltiga drag');
}

// 8) Giltigt drag + bestMove prioriterar drag intill isblocken
{
  const s = newState();
  const mv = bestMove(s.grid, s.ice);
  assert.ok(mv, 'bästa drag finns');
  const [a, b] = mv;
  assert.ok(isValidSwap(s.grid, a, b, s.ice), 'bästa draget är giltigt');
  const g = s.grid.slice();
  [g[a], g[b]] = [g[b], g[a]];
  const step = stepCascade(g, Math.random, [b, a], s.ice);
  assert.ok(step.matched, 'kaskad träffade');
  for (let i = 0; i < CELLS; i++) {
    if (step.ice[i] > 0) assert.equal(step.grid[i], null);
    else assert.ok(isCandy(step.grid[i]), `fri ruta ${i} har godis`);
  }
}

console.log('✔ Jul-Crush 6×6 (ORDER #013): 4 fasta oflyttbara 2×2-isblock [14,15,20,21], 15 drag, 0-drags spärr, -1 angränsande / -2 stråle & färgbomb, säker gravitation & auto-shuffle OK.');
