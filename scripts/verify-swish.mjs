#!/usr/bin/env node
// Verifiering av renodlat Swish-kassaskåp (ORDER #013, Scen 10: direkt på cirkelkopplade [2, 4, 3] -> Swish-dragning).
import assert from 'node:assert/strict';
import {
  START_RINGS,
  isSolved,
  ringSum,
  applyRingTurn,
  createSwishState,
  reduceSwish,
  nextOptimalStep,
} from '../jul/apps/swish-engine.js';

// 1) Direktstart på cirkelkopplat [2, 4, 3] utan Lager 1 + paritetsbevis utan pinne
{
  const s = createSwishState(false);
  assert.deepEqual(s.rings, START_RINGS, 'Startar direkt på [2, 4, 3]');
  assert.equal(s.phase, 'safe', 'Startar i safe-fas');
  assert.equal('layer' in s, false, 'Inget Lager 1 existerar längre');

  let r = START_RINGS.slice();
  assert.equal(ringSum(r) % 2, 1, 'Startsumma är udda (9)');
  for (let i = 0; i < 250; i++) {
    const ring = (i * 7 + 1) % 3;
    const dir = i % 2 === 0 ? 1 : -1;
    r = applyRingTurn(r, ring, dir, null).rings;
    assert.equal(ringSum(r) % 2, 1, 'Summan förblir udda utan låspinne');
    assert.equal(isSolved(r), false, 'Kan aldrig nå [0, 0, 0] utan låspinne');
  }
}

// 2) Universalitetsbevis: Oavsett vilken ring (0, 1 eller 2) som låses vid kl. 12
//    kan de övriga två ringarna alltid lösas till [0, 0, 0] på <= 6 vrid -> direkt till Swish-dragning -> vinst
for (const pinTarget of [0, 1, 2]) {
  const s = createSwishState(false);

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
  assert.notEqual(s.selectedRing, pinTarget, 'Smart auto-val väljer automatiskt en olåst ring');

  // 3) Låst ring kan inte vridas förrän pinnen lossas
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
  assert.deepEqual(s.rings, [0, 0, 0], 'Valvet når [0, 0, 0]');
  assert.equal(s.phase, 'slide', 'Går direkt till Swish-dragning vid [0, 0, 0]');

  reduceSwish(s, { type: 'caught' });
  assert.equal(s.status, 'win', 'Vinst efter Swish-dragning');
}

// 4) Lossning, flytt av låspinne & spärr vid val av låst ring
{
  const s = createSwishState(false);
  s.rings = [0, 0, 4];
  s._targetSteps = [0, 0, 4];
  s.visualSteps = [0, 0, 4];
  reduceSwish(s, { type: 'pin', ring: 0 });
  assert.equal(s.pinnedRing, 0);
  reduceSwish(s, { type: 'unpin' });
  assert.equal(s.pinnedRing, null, 'Pinnen kan lossas');
  reduceSwish(s, { type: 'turn', ring: 0, dir: 1 });
  assert.deepEqual(s.rings, [1, 1, 4], 'Ring 0 kan vridas igen efter lossning');
  reduceSwish(s, { type: 'turn', ring: 0, dir: -1 });
  s.selectedRing = 1;
  reduceSwish(s, { type: 'pin', ring: 1 });
  assert.equal(s.pinnedRing, 1, 'Pinnen kan flyttas till ring 1');
  assert.notEqual(s.selectedRing, 1, 'Smart auto-val hoppar automatiskt till nästa olåsta ring');

  const prevSel = s.selectedRing;
  reduceSwish(s, { type: 'selectRing', ring: 1 });
  assert.equal(s.selectedRing, prevSel, 'Val av låst ring byter inte bort aktiv olåst ring');
  assert.equal(s.shakeRing, 1, 'Låst ring skakar vid valförsök');
}

console.log('✔ Swish 1-lagers kassaskåp (ORDER #013): direktstart [2, 4, 3], paritet (udda utan pinne), universalitet (<=6 vrid), spärr + smart auto-val -> direkt till Swish-dragning OK.');
