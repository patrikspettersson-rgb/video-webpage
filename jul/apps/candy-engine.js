/**
 * Jul-Crush 6x6-motor (ORDER #009, Scen 8 — ren logik, ingen DOM).
 * Verifieras av scripts/verify-candy.mjs & scripts/verify-apps.mjs.
 */
export const SIZE = 6;
export const CELLS = SIZE * SIZE;
export const TYPES = 5;
export const MAX_HP = 6;
export const MAX_MOVES = 9;

export const isCandy = (v) => v >= 0 && v < TYPES;

export function neighbors(i) {
  const r = (i / SIZE) | 0, c = i % SIZE, out = [];
  if (r > 0) out.push(i - SIZE);
  if (r < SIZE - 1) out.push(i + SIZE);
  if (c > 0) out.push(i - 1);
  if (c < SIZE - 1) out.push(i + 1);
  return out;
}

/**
 * Hittar alla horisontella & vertikala 3+-serier och slår ihop korsande serier (L/T) av samma typ.
 * Returnerar { matchedSet, groups: [{ kind: 'match3'|'rocket'|'bomb', damage, cells, origin, dir }] }.
 */
export function analyzeMatches(grid) {
  const runs = [];
  for (let r = 0; r < SIZE; r++) {
    let c = 0;
    while (c < SIZE) {
      const v = grid[r * SIZE + c];
      if (!isCandy(v)) { c++; continue; }
      let n = 1;
      while (c + n < SIZE && grid[r * SIZE + c + n] === v) n++;
      if (n >= 3) {
        const cells = [];
        for (let k = 0; k < n; k++) cells.push(r * SIZE + c + k);
        runs.push({ v, dir: 'h', len: n, cells });
      }
      c += n;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      const v = grid[r * SIZE + c];
      if (!isCandy(v)) { r++; continue; }
      let n = 1;
      while (r + n < SIZE && grid[(r + n) * SIZE + c] === v) n++;
      if (n >= 3) {
        const cells = [];
        for (let k = 0; k < n; k++) cells.push((r + k) * SIZE + c);
        runs.push({ v, dir: 'v', len: n, cells });
      }
      r += n;
    }
  }
  if (!runs.length) return { matchedSet: new Set(), groups: [] };

  // Gruppera överlappande serier av samma godistyp
  const used = new Array(runs.length).fill(false);
  const groups = [];
  const matchedSet = new Set();

  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const comp = [runs[i]];
    const cellSet = new Set(runs[i].cells);
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < runs.length; j++) {
        if (used[j] || runs[j].v !== runs[i].v) continue;
        if (runs[j].cells.some((idx) => cellSet.has(idx))) {
          used[j] = true;
          comp.push(runs[j]);
          runs[j].cells.forEach((idx) => cellSet.add(idx));
          changed = true;
        }
      }
    }

    const hasH = comp.some((r) => r.dir === 'h');
    const hasV = comp.some((r) => r.dir === 'v');
    const maxLen = Math.max(...comp.map((r) => r.len));
    const baseCells = [...cellSet];
    baseCells.forEach((idx) => matchedSet.add(idx));

    if ((hasH && hasV) || maxLen >= 5) {
      // Pepparkaks-bomb: L/T-match eller 5-i-rad -> rensar 3x3 runt korsning/mitt, -3 HP
      let origin = baseCells[(baseCells.length / 2) | 0];
      if (hasH && hasV) {
        const hSet = new Set(comp.filter((r) => r.dir === 'h').flatMap((r) => r.cells));
        const inter = comp.filter((r) => r.dir === 'v').flatMap((r) => r.cells).find((idx) => hSet.has(idx));
        if (inter !== undefined) origin = inter;
      }
      const or = (origin / SIZE) | 0, oc = origin % SIZE;
      const blast = new Set(baseCells);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = or + dr, nc = oc + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) blast.add(nr * SIZE + nc);
        }
      }
      groups.push({ kind: 'bomb', damage: 3, cells: [...blast], origin, dir: 'both' });
    } else if (maxLen === 4) {
      // Polkagris-raket: 4-i-rad -> rensar hela raden eller kolumnen, -2 HP
      const r0 = comp[0];
      const origin = r0.cells[1];
      const beam = new Set(baseCells);
      if (r0.dir === 'h') {
        const row = (origin / SIZE) | 0;
        for (let c = 0; c < SIZE; c++) beam.add(row * SIZE + c);
      } else {
        const col = origin % SIZE;
        for (let r = 0; r < SIZE; r++) beam.add(r * SIZE + col);
      }
      groups.push({ kind: 'rocket', damage: 2, cells: [...beam], origin, dir: r0.dir });
    } else {
      groups.push({ kind: 'match3', damage: 1, cells: baseCells, origin: baseCells[1] ?? baseCells[0], dir: comp[0].dir });
    }
  }
  return { matchedSet, groups };
}

export function findMatches(grid) {
  return analyzeMatches(grid).matchedSet;
}

export function isValidSwap(grid, a, b) {
  if (a < 0 || b < 0 || a >= CELLS || b >= CELLS) return false;
  if (!neighbors(a).includes(b)) return false;
  const g = grid.grid ? grid.grid : grid;
  const va = g[a], vb = g[b];
  if (!isCandy(va) || !isCandy(vb) || va === vb) return false;
  const t = g.slice();
  t[a] = vb; t[b] = va;
  const m = findMatches(t);
  return m.has(a) || m.has(b);
}

export function allMoves(grid) {
  const g = grid.grid ? grid.grid : grid;
  const out = [];
  for (let i = 0; i < CELLS; i++) {
    const r = (i / SIZE) | 0, c = i % SIZE;
    if (c + 1 < SIZE && isValidSwap(g, i, i + 1)) out.push([i, i + 1]);
    if (r + 1 < SIZE && isValidSwap(g, i, i + SIZE)) out.push([i, i + SIZE]);
  }
  return out;
}

export function applyGravity(grid, rng = Math.random) {
  const out = grid.slice();
  for (let c = 0; c < SIZE; c++) {
    let write = SIZE - 1;
    for (let r = SIZE - 1; r >= 0; r--) {
      const v = out[r * SIZE + c];
      if (isCandy(v)) {
        out[write * SIZE + c] = v;
        write--;
      }
    }
    while (write >= 0) {
      out[write * SIZE + c] = Math.floor(rng() * TYPES);
      write--;
    }
  }
  return out;
}

/** Utför ett kaskadsteg på brädet (rensning + gravitation + påfyllning). */
export function stepCascade(grid, rng = Math.random) {
  const { groups } = analyzeMatches(grid);
  if (!groups.length) return { matched: false, grid, cleared: [], damage: 0, groups: [] };
  const next = grid.slice();
  const clearedSet = new Set();
  let damage = 0;
  for (const g of groups) {
    damage += g.damage;
    g.cells.forEach((idx) => { clearedSet.add(idx); next[idx] = -1; });
  }
  const refilled = applyGravity(next, rng);
  return { matched: true, grid: refilled, cleared: [...clearedSet], damage, groups };
}

/** Genererar ett 6x6 startbräde utan färdiga 3-i-rad och med minst minMoves giltiga drag. */
export function createBoard(rng = Math.random, minMoves = 3) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const g = new Array(CELLS);
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const idx = r * SIZE + c;
        let v, guard = 0;
        do {
          v = Math.floor(rng() * TYPES);
          guard++;
        } while (
          guard < 20 && (
            (c >= 2 && g[idx - 1] === v && g[idx - 2] === v) ||
            (r >= 2 && g[idx - SIZE] === v && g[idx - 2 * SIZE] === v)
          )
        );
        g[idx] = v;
      }
    }
    if (findMatches(g).size === 0 && allMoves(g).length >= minMoves) return g;
  }
  // Fallback deterministisk säker spelplan
  return [
    0, 1, 2, 3, 4, 0,
    1, 2, 0, 4, 3, 1,
    2, 0, 1, 2, 4, 2,
    3, 4, 2, 0, 1, 3,
    4, 3, 4, 1, 0, 4,
    0, 1, 3, 2, 4, 1,
  ];
}

/** Blandar om brädet om 0 giltiga drag finns. Returnerar { grid, shuffled }. */
export function ensurePlayable(grid, rng = Math.random, minMoves = 2) {
  if (allMoves(grid).length > 0 && findMatches(grid).size === 0) {
    return { grid, shuffled: false };
  }
  const counts = [0, 0, 0, 0, 0];
  grid.forEach((v) => { if (isCandy(v)) counts[v]++; });
  for (let attempt = 0; attempt < 120; attempt++) {
    const pool = grid.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    if (findMatches(pool).size === 0 && allMoves(pool).length >= minMoves) {
      return { grid: pool, shuffled: true };
    }
  }
  return { grid: createBoard(rng, Math.max(3, minMoves)), shuffled: true };
}

/** Väljer bästa giltiga draget (prioriterar 5/L/T-bomb > 4-raket > vanlig 3-match). */
export function bestMove(grid) {
  const moves = allMoves(grid);
  if (!moves.length) return null;
  let best = moves[0], bestScore = -1;
  for (const [a, b] of moves) {
    const t = grid.slice();
    [t[a], t[b]] = [t[b], t[a]];
    const { groups } = analyzeMatches(t);
    const score = groups.reduce((acc, g) => acc + g.damage * 10 + g.cells.length, 0);
    if (score > bestScore) { bestScore = score; best = [a, b]; }
  }
  return best;
}

export function newState(rng = Math.random) {
  return {
    grid: createBoard(rng, 3),
    hp: MAX_HP,
    moves: MAX_MOVES,
    busy: false,
    won: false,
    lost: false,
  };
}
