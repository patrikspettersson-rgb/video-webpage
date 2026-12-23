#!/usr/bin/env node
// Verifiering av 2-lagers Swish-kassaskåp (ORDER #010, Scen 10).
import assert from 'node:assert/strict';
import {
  LAYER1_START,
  LAYER2_START,
  isSolved,
  ringSum,
  applyRingTurn,
  createSwishState,
  reduceSwish,
  nextOptimalStep,
} from '../jul/apps/swish-engine.js';

// 1) Lager 1: Start [2, 5, 3] -> exakt kopplingsmatte -> lösbar till [0, 0, 0] -> övergång till Lager 2
{
  let s = createSwishState(false);
  assert.deepEqual(s.rings, LAYER1_START, 'Lager 1 startar på [2, 5, 3]');
  assert.equal(s.layer, 0);

  // Verifiera exakt koppling på Lager 1
  const t0 = applyRingTurn([2, 5, 3], 0, 0, 1);
  assert.deepEqual(t0.rings, [3, 0, 4], 'Yttre (+1) driver 0, 1, 2');
  const t1 = applyRingTurn([0, 0, 0], 0, 1, 1);
  assert.deepEqual(t1.rings, [0, 1, 5], 'Mitten (+1) driver +1 på mitten och -1 på inre');
  const t2 = applyRingTurn([0, 0, 0], 0, 2, -1);
  assert.deepEqual(t2.rings, [0, 0, 5], 'Inre (-1) driver enbart inre');

  // Lös Lager 1 med optimal stegvisare
  let steps = 0;
  while (!s.zooming && steps < 12) {
    const opt = nextOptimalStep(s);
    assert.ok(opt && opt.kind === 'turn', 'optimalt steg finns i Lager 1');
    reduceSwish(s, { type: 'turn', ring: opt.ring, dir: opt.dir });
    steps++;
  }
  assert.ok(steps <= 9, `Lager 1 löst på <= 9 snäpp (tog ${steps})`);
  assert.ok(isSolved(s.rings), 'Lager 1 når [0, 0, 0]');
  assert.equal(s.zooming, true, 'Lager 1 -> Lager 2 zoom triggas');

  // Slutför zoom-övergång via tick
  for (let i = 0; i < 65; i++) reduceSwish(s, { type: 'tick', dt: 0.016 });
  assert.equal(s.zooming, false);
  assert.equal(s.layer, 1, 'Övergång till Lager 2 klar');
  assert.deepEqual(s.rings, LAYER2_START, 'Lager 2 startar på [2, 4, 3]');
}

// 2) Lager 2 (paritetsbevis): Start [2, 4, 3] har udda summa och förblir udda utan pinne
{
  let r = LAYER2_START.slice();
  assert.equal(ringSum(r) % 2, 1, 'Lager 2 startsumma är udda (9)');
  for (let i = 0; i < 250; i++) {
    const ring = (i * 7 + 1) % 3;
    const dir = i % 2 === 0 ? 1 : -1;
    r = applyRingTurn(r, 1, ring, dir, null).rings;
    assert.equal(ringSum(r) % 2, 1, 'Summan förblir udda utan låspinne');
    assert.equal(isSolved(r), false, 'Kan aldrig nå [0, 0, 0] utan låspinne');
  }
}

// 3) Lager 2 (universalitetsbevis): Oavsett vilken ring (0, 1 eller 2) som låses vid kl. 12
//    kan de övriga två ringarna alltid lösas till [0, 0, 0] på <= 6 vrid -> triggar slider -> vinst
for (const pinTarget of [0, 1, 2]) {
  const s = createSwishState(false);
  s.layer = 1;
  s.rings = LAYER2_START.slice();
  s._targetSteps = LAYER2_START.slice();
  s.visualSteps = LAYER2_START.slice();

  // Vrid pinTarget till 0
  let prep = 0;
  while (s.rings[pinTarget] !== 0 && prep++ < 6) {
    const dir = s.rings[pinTarget] <= 3 ? -1 : 1;
    reduceSwish(s, { type: 'turn', ring: pinTarget, dir });
  }
  assert.equal(s.rings[pinTarget], 0, `Ring ${pinTarget} nådde kl. 12`);

  // Lås pinnen på pinTarget
  reduceSwish(s, { type: 'pin', ring: pinTarget });
  assert.equal(s.pinnedRing, pinTarget, `Pinne låst på ring ${pinTarget}`);

  // 4) Låst ring kan inte vridas förrän pinnen lossas
  const beforeLockedTurn = s.rings.slice();
  const { events: blockedEvents } = reduceSwish(s, { type: 'turn', ring: pinTarget, dir: 1 });
  assert.deepEqual(s.rings, beforeLockedTurn, 'Låst ring rör sig inte');
  assert.ok(blockedEvents.some((e) => e.type === 'sfx' && e.name === 'hurt'), 'Blockerad ring ger feedback');

  // Lös övriga två ringar på <= 6 vrid
  let solveTurns = 0;
  while (s.phase === 'safe' && solveTurns < 10) {
    const opt = nextOptimalStep(s);
    assert.ok(opt && opt.kind === 'turn', 'Optimalt drag finns med låst pinne');
    reduceSwish(s, { type: 'turn', ring: opt.ring, dir: opt.dir });
    solveTurns++;
  }
  assert.ok(solveTurns <= 6, `Ring ${pinTarget} låst -> löst på <= 6 vrid (tog ${solveTurns})`);
  assert.deepEqual(s.rings, [0, 0, 0], 'Lager 2 når [0, 0, 0]');
  assert.equal(s.phase, 'slide', 'Swish-dragning triggas efter Lager 2');

  reduceSwish(s, { type: 'caught' });
  assert.equal(s.status, 'win', 'Vinst efter Swish-dragning');
}

// 4b) Lossning och flytt av låspinne fungerar felfritt
{
  const s = createSwishState(false);
  s.layer = 1;
  s.rings = [0, 0, 4];
  reduceSwish(s, { type: 'pin', ring: 0 });
  assert.equal(s.pinnedRing, 0);
  reduceSwish(s, { type: 'unpin' });
  assert.equal(s.pinnedRing, null, 'Pinnen kan lossas');
  reduceSwish(s, { type: 'turn', ring: 0, dir: 1 });
  assert.deepEqual(s.rings, [1, 1, 4], 'Ring 0 kan vridas igen efter lossning');
  // Flytta pinne till ring 1 efter att ha vridit tillbaka
  reduceSwish(s, { type: 'turn', ring: 0, dir: -1 });
  s.selectedRing = 1;
  reduceSwish(s, { type: 'pin', ring: 1 });
  assert.equal(s.pinnedRing, 1, 'Pinnen kan flyttas till ring 1');
  assert.notEqual(s.selectedRing, 1, 'Smart auto-val hoppar automatiskt till nästa olåsta ring');

  // Försök välja den låsta ringen -> behåller olåst selectedRing + notice + shake
  const prevSel = s.selectedRing;
  reduceSwish(s, { type: 'selectRing', ring: 1 });
  assert.equal(s.selectedRing, prevSel, 'Val av låst ring byter inte bort aktiv olåst ring');
  assert.equal(s.shakeRing, 1, 'Låst ring skakar vid valförsök');
}

console.log('✔ Swish 2-lagers kassaskåp: Lager 1 (<=9 snäpp), Lager 2 paritet (udda utan pinne), universalitet (<=6 vrid), smart auto-val & lås/loss-pinne OK.');
