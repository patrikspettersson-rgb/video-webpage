/**
 * Candy Crush-motor (ren logik, ingen DOM) — deterministisk 5x5-bräda.
 * Verifieras matematiskt (BFS över alla drag) av scripts/verify-candy.mjs.
 *
 * Regler:
 *  - 0..4 = julgodis (polkagris, knäck, pepparkaka, skumtomte, guldkula)
 *  - 5 = Polkagris-raket, 6 = Pepparkaks-bomb (förplacerade, matchas ej)
 *  - 7 = ande (mitten, låst, kan ej flyttas)
 *  - Byte av två grannar är giltigt om det ger 3+ i rad, eller om raket+bomb byter plats (megaexplosion).
 *  - Vanliga matchningar intill anden spräcker bara det yttre sockerlagret (2 -> 1).
 *  - Endast megaexplosionen krossar det sista lagret.
 *  - Efter match fylls rutan på från en fast, deterministisk kö per ruta.
 */
export const SIZE = 5;
export const SPIRIT = 7;
export const ROCKET = 5;
export const BOMB = 6;
export const CENTER = 12;
export const MAX_MOVES = 3;

// LEVEL: seed 16 via scripts-sökning; verifierad av scripts/verify-candy.mjs (unik 3-dragslösning)
export const LEVEL = {
  grid: [1, 3, 3, 1, 0, 2, 1, 1, 5, 2, 0, 3, 7, 0, 6, 4, 0, 2, 0, 4, 2, 2, 0, 1, 4],
  queues: [[4, 2, 0, 3, 2, 3], [0, 1, 1, 1, 1, 1], [4, 4, 1, 2, 3, 3], [0, 2, 1, 0, 0, 1], [4, 3, 4, 3, 0, 4], [2, 4, 4, 2, 3, 0], [4, 3, 4, 4, 2, 2], [4, 2, 0, 4, 4, 3], [4, 1, 4, 0, 0, 0], [3, 2, 2, 1, 3, 1], [1, 4, 2, 2, 3, 2], [1, 3, 1, 3, 2, 0], [0, 2, 0, 0, 4, 3], [1, 0, 4, 2, 0, 3], [0, 2, 0, 2, 2, 3], [2, 1, 4, 4, 2, 0], [1, 4, 1, 4, 0, 0], [4, 0, 4, 2, 4, 0], [1, 1, 4, 1, 2, 1], [2, 2, 3, 3, 0, 1], [3, 0, 0, 3, 3, 3], [2, 2, 1, 2, 3, 2], [0, 2, 1, 1, 3, 2], [3, 3, 1, 2, 1, 3], [1, 4, 0, 1, 4, 0]],
};

export function newState(level = LEVEL) {
  return { grid: level.grid.slice(), qi: new Array(25).fill(0), shield: 2, moves: 0, queues: level.queues, won: false };
}

export const clone = (s) => ({ ...s, grid: s.grid.slice(), qi: s.qi.slice() });
const isCandy = (v) => v >= 0 && v <= 4;

export function neighbors(i) {
  const r = (i / SIZE) | 0, c = i % SIZE, out = [];
  if (r > 0) out.push(i - SIZE);
  if (r < SIZE - 1) out.push(i + SIZE);
  if (c > 0) out.push(i - 1);
  if (c < SIZE - 1) out.push(i + 1);
  return out;
}

export function findMatches(grid) {
  const hit = new Set();
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = grid[r * SIZE + c];
      if (!isCandy(v)) continue;
      let n = 1;
      while (c + n < SIZE && grid[r * SIZE + c + n] === v) n++;
      if (n >= 3) for (let k = 0; k < n; k++) hit.add(r * SIZE + c + k);
      n = 1;
      while (r + n < SIZE && grid[(r + n) * SIZE + c] === v) n++;
      if (n >= 3) for (let k = 0; k < n; k++) hit.add((r + k) * SIZE + c);
    }
  }
  return hit;
}

function refill(s, i) {
  const q = s.queues[i];
  s.grid[i] = q[s.qi[i]++ % q.length];
}

/** Löser kaskader. Returnerar lista med rensade rutor. */
function resolve(s) {
  const cleared = [];
  for (let guard = 0; guard < 12; guard++) {
    const m = findMatches(s.grid);
    if (!m.size) break;
    let adj = false;
    for (const i of m) {
      cleared.push(i);
      if (neighbors(CENTER).includes(i)) adj = true;
      s.grid[i] = -1;
    }
    if (adj && s.shield === 2) s.shield = 1;
    for (const i of m) refill(s, i);
  }
  return cleared;
}

/** Kan a<->b bytas? */
export function isValidSwap(s, a, b) {
  if (!neighbors(a).includes(b)) return false;
  const va = s.grid[a], vb = s.grid[b];
  if (va === SPIRIT || vb === SPIRIT) return false;
  if ((va === ROCKET && vb === BOMB) || (va === BOMB && vb === ROCKET)) return true;
  const t = s.grid.slice();
  t[a] = vb; t[b] = va;
  const m = findMatches(t);
  return m.has(a) || m.has(b);
}

/** Utför drag. Returnerar {ok, state, cleared, mega}. */
export function applyMove(s, a, b) {
  if (s.won || s.moves >= MAX_MOVES || !isValidSwap(s, a, b)) return { ok: false, state: s, cleared: [], mega: false };
  const n = clone(s);
  const va = n.grid[a], vb = n.grid[b];
  n.moves++;
  if ((va === ROCKET && vb === BOMB) || (va === BOMB && vb === ROCKET)) {
    const bomb = va === BOMB ? a : b;
    const rocket = va === BOMB ? b : a;
    const cleared = [];
    for (let i = 0; i < 25; i++) {
      const r = (i / SIZE) | 0, c = i % SIZE;
      const near = Math.abs(r - ((bomb / SIZE) | 0)) <= 1 && Math.abs(c - (bomb % SIZE)) <= 1;
      if (near || r === ((rocket / SIZE) | 0) || c === bomb % SIZE) cleared.push(i);
    }
    n.shield = 0;
    n.won = true;
    return { ok: true, state: n, cleared, mega: true };
  }
  n.grid[a] = vb; n.grid[b] = va;
  const cleared = resolve(n);
  return { ok: true, state: n, cleared, mega: false };
}

export function allMoves(s) {
  const out = [];
  for (let i = 0; i < 25; i++) for (const j of neighbors(i)) if (j > i && isValidSwap(s, i, j)) out.push([i, j]);
  return out;
}

/** BFS: kortaste vinnande dragsekvens från s (eller null). */
export function solve(s) {
  if (s.won) return [];
  if (s.moves >= MAX_MOVES) return null;
  let best = null;
  for (const [a, b] of allMoves(s)) {
    const r = applyMove(s, a, b);
    const rest = solve(r.state);
    if (rest && (!best || rest.length + 1 < best.length)) best = [[a, b], ...rest];
  }
  return best;
}
