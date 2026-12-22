#!/usr/bin/env node
// Matematisk verifiering av Candy-brädan (ORDER #005, Scen 8): BFS över alla drag.
import { LEVEL, newState, allMoves, applyMove, solve, findMatches, MAX_MOVES } from '../jul/apps/candy-engine.js';

const s0 = newState(LEVEL);
const wins = [];
let normalWins = 0, shieldViolations = 0;
(function walk(s, path) {
  if (s.won) { wins.push(path); return; }
  if (s.moves >= MAX_MOVES) { if (s.shield < 1) shieldViolations++; return; }
  for (const [a, b] of allMoves(s)) {
    const r = applyMove(s, a, b);
    if (!r.mega && r.state.shield < 1) shieldViolations++;
    walk(r.state, [...path, [a, b]]);
  }
})(s0, []);
const sol = solve(s0);
const fails = [];
if (findMatches(LEVEL.grid).size) fails.push('startbrädan har färdiga matchningar');
if (!wins.length) fails.push('ingen 3-dragslösning');
if (wins.some((w) => w.length < 3)) fails.push('lösning kortare än 3 drag (för lätt)');
if (shieldViolations) fails.push('vanliga drag krossade sista sockerlagret');
console.log(`Vinnande sekvenser: ${wins.length}`, JSON.stringify(wins), `| optimal: ${JSON.stringify(sol)}`);
if (fails.length) { console.error('✘', fails.join('; ')); process.exit(1); }
console.log('✔ Brädan har en garanterad 3-dragslösning och vanliga matchningar lämnar alltid 1 lager kvar.');
