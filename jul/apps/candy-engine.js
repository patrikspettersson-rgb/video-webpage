/**
 * Jul-Crush 6x6-motor (ORDER #012, Scen 8 — ren logik, ingen DOM).
 * 6 frysta isrutor (ice: 2 -> 1 -> 0) i en 2x3-zon (rad 2-3, kolumn 1-3) + 14 drag.
 * Stöder vanliga godisbitar (0..4) och specialgodis på brädet:
 *  - 'striped-h' / 'striped-v' (4-i-rad -> randig polkagris, -2 på isrutor i strålen)
 *  - 'colorbomb' (5-i-rad / L / T -> julgranskula/färgbomb, -2 på träffade isrutor)
 *  - special + special-kombo (-2 på träffade isrutor)
 *  - vanlig 3-i-rad ger -1 direkt på isrutan OCH -1 på ortogonalt angränsande isrutor.
 */
export const SIZE = 6;
export const CELLS = SIZE * SIZE;
export const TYPES = 5;
export const MAX_MOVES = 14;
export const ICE_INDICES = [13, 14, 15, 19, 20, 21]; // Rad 2-3, kolumn 1-3 (2x3-zon)
export const MAX_HP = ICE_INDICES.length; // 6 frysta isrutor

export function createIceGrid() {
  const ice = new Array(CELLS).fill(0);
  for (const idx of ICE_INDICES) ice[idx] = 2;
  return ice;
}

export function countFrozenTiles(ice) {
  if (!ice) return 0;
  let n = 0;
  for (let i = 0; i < ice.length; i++) if (ice[i] > 0) n++;
  return n;
}

export function totalIceLayers(ice) {
  if (!ice) return 0;
  let sum = 0;
  for (let i = 0; i < ice.length; i++) sum += Math.max(0, ice[i] || 0);
  return sum;
}

/**
 * Beräknar isskada från en kaskad/explosion:
 *  - specialCells: direkt specialexplosion -> -2 (krossar hela rutan direkt)
 *  - cleared: vanlig matchad ruta -> -1, samt -1 på ortogonalt angränsande frysta rutor
 */
export function applyIceDamage(ice, cleared = [], specialCells = []) {
  if (!ice) return { ice: null, iceBroken: [], shattered: false, remainingIce: 0 };
  const next = ice.slice();
  const dmg = new Map();
  const specSet = new Set(specialCells);

  for (const idx of cleared) {
    const isSpec = specSet.has(idx);
    if (next[idx] > 0) {
      dmg.set(idx, Math.max(dmg.get(idx) || 0, isSpec ? 2 : 1));
    }
    // Ortogonalt angränsande isrutor tar -1 så spelaren aldrig fastnar på sista rutan
    for (const nb of neighbors(idx)) {
      if (next[nb] > 0) {
        dmg.set(nb, Math.max(dmg.get(nb) || 0, 1));
      }
    }
  }
  for (const idx of specSet) {
    if (next[idx] > 0) {
      dmg.set(idx, Math.max(dmg.get(idx) || 0, 2));
    }
  }

  const iceBroken = [];
  let shattered = false;
  for (const [idx, amount] of dmg.entries()) {
    const before = next[idx];
    const after = Math.max(0, before - amount);
    if (after !== before) {
      next[idx] = after;
      iceBroken.push({ idx, before, after });
      if (after === 0) shattered = true;
    }
  }
  return { ice: next, iceBroken, shattered, remainingIce: countFrozenTiles(next) };
}

export function cellType(v) {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') return typeof v.type === 'number' ? v.type : -1;
  return -1;
}

export function cellSpecial(v) {
  return v && typeof v === 'object' ? (v.special || null) : null;
}

export function makeCell(type, special = null) {
  return special ? { type, special } : type;
}

export const isCandy = (v) => {
  const sp = cellSpecial(v);
  if (sp === 'colorbomb') return true;
  const t = cellType(v);
  return t >= 0 && t < TYPES;
};

export const isMatchableColor = (v) => {
  if (cellSpecial(v) === 'colorbomb') return false;
  const t = cellType(v);
  return t >= 0 && t < TYPES;
};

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
 */
export function analyzeMatches(grid, preferredOrigins = []) {
  const runs = [];
  for (let r = 0; r < SIZE; r++) {
    let c = 0;
    while (c < SIZE) {
      const cell = grid[r * SIZE + c];
      if (!isMatchableColor(cell)) { c++; continue; }
      const v = cellType(cell);
      let n = 1;
      while (c + n < SIZE && isMatchableColor(grid[r * SIZE + c + n]) && cellType(grid[r * SIZE + c + n]) === v) n++;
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
      const cell = grid[r * SIZE + c];
      if (!isMatchableColor(cell)) { r++; continue; }
      const v = cellType(cell);
      let n = 1;
      while (r + n < SIZE && isMatchableColor(grid[(r + n) * SIZE + c]) && cellType(grid[(r + n) * SIZE + c]) === v) n++;
      if (n >= 3) {
        const cells = [];
        for (let k = 0; k < n; k++) cells.push((r + k) * SIZE + c);
        runs.push({ v, dir: 'v', len: n, cells });
      }
      r += n;
    }
  }
  if (!runs.length) return { matchedSet: new Set(), groups: [] };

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

    const pref = preferredOrigins.find((idx) => cellSet.has(idx));
    let origin = pref !== undefined ? pref : baseCells[(baseCells.length / 2) | 0];

    if ((hasH && hasV) || maxLen >= 5) {
      if (pref === undefined && hasH && hasV) {
        const hSet = new Set(comp.filter((r) => r.dir === 'h').flatMap((r) => r.cells));
        const inter = comp.filter((r) => r.dir === 'v').flatMap((r) => r.cells).find((idx) => hSet.has(idx));
        if (inter !== undefined) origin = inter;
      }
      groups.push({
        kind: 'colorbomb',
        damage: 1,
        cells: baseCells,
        origin,
        dir: 'both',
        color: runs[i].v,
        spawnSpecial: makeCell(-2, 'colorbomb'),
      });
    } else if (maxLen === 4) {
      const r0 = comp[0];
      if (pref === undefined) origin = r0.cells[1];
      const spType = r0.dir === 'h' ? 'striped-v' : 'striped-h';
      groups.push({
        kind: 'striped',
        damage: 1,
        cells: baseCells,
        origin,
        dir: r0.dir,
        color: runs[i].v,
        spawnSpecial: makeCell(runs[i].v, spType),
      });
    } else {
      groups.push({
        kind: 'match3',
        damage: 1,
        cells: baseCells,
        origin: pref !== undefined ? pref : (baseCells[1] ?? baseCells[0]),
        dir: comp[0].dir,
        color: runs[i].v,
        spawnSpecial: null,
      });
    }
  }
  return { matchedSet, groups };
}

export function findMatches(grid) {
  return analyzeMatches(grid).matchedSet;
}

export function isSpecialSwap(grid, a, b) {
  const g = grid.grid ? grid.grid : grid;
  if (a < 0 || b < 0 || a >= CELLS || b >= CELLS) return false;
  if (!neighbors(a).includes(b)) return false;
  const va = g[a], vb = g[b];
  if (!isCandy(va) || !isCandy(vb)) return false;
  const sa = cellSpecial(va), sb = cellSpecial(vb);
  if (sa === 'colorbomb' || sb === 'colorbomb') return true;
  if (sa && sb) return true;
  return false;
}

export function isValidSwap(grid, a, b) {
  if (a < 0 || b < 0 || a >= CELLS || b >= CELLS) return false;
  if (!neighbors(a).includes(b)) return false;
  const g = grid.grid ? grid.grid : grid;
  const va = g[a], vb = g[b];
  if (!isCandy(va) || !isCandy(vb)) return false;
  if (isSpecialSwap(g, a, b)) return true;
  if (cellType(va) === cellType(vb)) return false;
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

export function applyGravityWithFalls(grid, rng = Math.random) {
  const out = grid.slice();
  const falls = new Array(CELLS).fill(0);
  for (let c = 0; c < SIZE; c++) {
    let write = SIZE - 1;
    for (let r = SIZE - 1; r >= 0; r--) {
      const v = out[r * SIZE + c];
      if (isCandy(v)) {
        out[write * SIZE + c] = v;
        falls[write * SIZE + c] = write - r;
        write--;
      }
    }
    const emptyCount = write + 1;
    while (write >= 0) {
      out[write * SIZE + c] = Math.floor(rng() * TYPES);
      falls[write * SIZE + c] = emptyCount;
      write--;
    }
  }
  return { grid: out, falls };
}

export function applyGravity(grid, rng = Math.random) {
  return applyGravityWithFalls(grid, rng).grid;
}

function expandStriped(idx, special, set) {
  if (special === 'striped-h') {
    const row = (idx / SIZE) | 0;
    for (let c = 0; c < SIZE; c++) set.add(row * SIZE + c);
  } else if (special === 'striped-v') {
    const col = idx % SIZE;
    for (let r = 0; r < SIZE; r++) set.add(r * SIZE + col);
  }
}

/** Utför ett direkt specialbyte (färgbomb eller special+special-kombo) — alla rensade rutor slår -2 på is. */
export function executeSpecialSwap(grid, a, b, rng = Math.random, ice = null) {
  const next = grid.slice();
  [next[a], next[b]] = [next[b], next[a]];
  const va = next[a], vb = next[b];
  const sa = cellSpecial(va), sb = cellSpecial(vb);
  const clearedSet = new Set([a, b]);
  const beams = [];
  let kind = 'special-combo';
  let damage = 3;

  if (sa === 'colorbomb' && sb === 'colorbomb') {
    for (let i = 0; i < CELLS; i++) clearedSet.add(i);
    kind = 'mega-bomb';
  } else if (sa === 'colorbomb' || sb === 'colorbomb') {
    const other = sa === 'colorbomb' ? vb : va;
    const targetColor = cellType(other);
    const otherSpec = cellSpecial(other);
    kind = otherSpec ? 'color-striped' : 'colorbomb-blast';
    for (let i = 0; i < CELLS; i++) {
      if (isMatchableColor(next[i]) && cellType(next[i]) === targetColor) {
        clearedSet.add(i);
        if (otherSpec) {
          const sp = otherSpec === 'striped-h' || otherSpec === 'striped-v' ? otherSpec : (i % 2 ? 'striped-h' : 'striped-v');
          expandStriped(i, sp, clearedSet);
          beams.push({ idx: i, special: sp });
        }
      }
    }
  } else if (sa && sb) {
    kind = 'cross-blast';
    expandStriped(b, 'striped-h', clearedSet);
    expandStriped(b, 'striped-v', clearedSet);
    beams.push({ idx: b, special: 'striped-h' }, { idx: b, special: 'striped-v' });
  }

  const queue = [...clearedSet];
  const triggered = new Set();
  while (queue.length) {
    const idx = queue.shift();
    if (triggered.has(idx)) continue;
    triggered.add(idx);
    const sp = cellSpecial(next[idx]);
    if (sp === 'striped-h' || sp === 'striped-v') {
      const before = clearedSet.size;
      expandStriped(idx, sp, clearedSet);
      beams.push({ idx, special: sp });
      if (clearedSet.size > before) {
        for (const c of clearedSet) if (!triggered.has(c)) queue.push(c);
      }
    }
  }

  const cleared = [...clearedSet];
  const iceRes = applyIceDamage(ice, cleared, cleared);
  for (const idx of cleared) next[idx] = -1;
  const { grid: refilled, falls } = applyGravityWithFalls(next, rng);
  return {
    matched: true,
    grid: refilled,
    falls,
    cleared,
    damage,
    beams,
    groups: [{ kind, damage, cells: cleared, origin: b }],
    spawned: [],
    ...iceRes,
  };
}

/** Utför ett kaskadsteg på brädet (match + special + isbrytning + gravitation + påfyllning). */
export function stepCascade(grid, rng = Math.random, preferredOrigins = [], ice = null) {
  const { groups } = analyzeMatches(grid, preferredOrigins);
  if (!groups.length) {
    return {
      matched: false,
      grid,
      falls: new Array(CELLS).fill(0),
      cleared: [],
      damage: 0,
      groups: [],
      beams: [],
      spawned: [],
      ice,
      iceBroken: [],
      shattered: false,
      remainingIce: countFrozenTiles(ice),
    };
  }

  const next = grid.slice();
  const clearedSet = new Set();
  const specialHitSet = new Set();
  const spawnMap = new Map();
  const beams = [];
  let damage = 0;

  for (const g of groups) {
    let groupDmg = g.damage;
    g.cells.forEach((idx) => clearedSet.add(idx));
    if (g.spawnSpecial) spawnMap.set(g.origin, g.spawnSpecial);
    for (const idx of g.cells) {
      const sp = cellSpecial(grid[idx]);
      if (sp === 'striped-h' || sp === 'striped-v') {
        const beamCells = new Set();
        expandStriped(idx, sp, beamCells);
        beamCells.forEach((c) => { clearedSet.add(c); specialHitSet.add(c); });
        beams.push({ idx, special: sp });
        groupDmg = Math.max(groupDmg, 2);
      } else if (sp === 'colorbomb') {
        g.cells.forEach((c) => specialHitSet.add(c));
        groupDmg = Math.max(groupDmg, 3);
      }
    }
    damage += groupDmg;
  }

  const queue = [...clearedSet];
  const triggered = new Set();
  while (queue.length) {
    const idx = queue.shift();
    if (triggered.has(idx)) continue;
    triggered.add(idx);
    const sp = cellSpecial(grid[idx]);
    if (sp === 'striped-h' || sp === 'striped-v') {
      const before = clearedSet.size;
      const beamCells = new Set();
      expandStriped(idx, sp, beamCells);
      beamCells.forEach((c) => { clearedSet.add(c); specialHitSet.add(c); });
      if (!beams.some((b) => b.idx === idx)) beams.push({ idx, special: sp });
      if (clearedSet.size > before) {
        for (const c of clearedSet) if (!triggered.has(c)) queue.push(c);
      }
    }
  }

  const cleared = [...clearedSet];
  const iceRes = applyIceDamage(ice, cleared, [...specialHitSet]);
  for (const idx of cleared) next[idx] = -1;
  for (const [origin, spCell] of spawnMap.entries()) {
    next[origin] = spCell;
  }
  const { grid: refilled, falls } = applyGravityWithFalls(next, rng);
  return {
    matched: true,
    grid: refilled,
    falls,
    cleared,
    damage,
    groups,
    beams,
    spawned: [...spawnMap.keys()],
    ...iceRes,
  };
}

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
  return [
    0, 1, 2, 3, 4, 0,
    1, 2, 0, 4, 3, 1,
    2, 0, 1, 2, 4, 2,
    3, 4, 2, 0, 1, 3,
    4, 3, 4, 1, 0, 4,
    0, 1, 3, 2, 4, 1,
  ];
}

export function ensurePlayable(grid, rng = Math.random, minMoves = 2) {
  if (allMoves(grid).length > 0 && findMatches(grid).size === 0) {
    return { grid, shuffled: false };
  }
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

/** Väljer bästa giltiga draget — prioriterar drag som krossar frysta isrutor! */
export function bestMove(grid, ice = null) {
  const moves = allMoves(grid);
  if (!moves.length) return null;
  let best = moves[0], bestScore = -1;
  for (const [a, b] of moves) {
    if (isSpecialSwap(grid, a, b)) {
      const sa = cellSpecial(grid[a]), sb = cellSpecial(grid[b]);
      const sc = (sa === 'colorbomb' || sb === 'colorbomb') ? 160 : 120;
      if (sc > bestScore) { bestScore = sc; best = [a, b]; }
      continue;
    }
    const t = grid.slice();
    [t[a], t[b]] = [t[b], t[a]];
    const { matchedSet, groups } = analyzeMatches(t);
    let score = groups.reduce((acc, g) => acc + (g.kind === 'colorbomb' ? 50 : g.kind === 'striped' ? 25 : 10) + g.cells.length, 0);
    if (ice) {
      const { iceBroken } = applyIceDamage(ice, [...matchedSet], []);
      for (const hit of iceBroken) {
        score += hit.after === 0 ? 60 : 35;
      }
    }
    if (score > bestScore) { bestScore = score; best = [a, b]; }
  }
  return best;
}

export function newState(rng = Math.random) {
  const ice = createIceGrid();
  return {
    grid: createBoard(rng, 3),
    ice,
    hp: countFrozenTiles(ice),
    moves: MAX_MOVES,
    busy: false,
    won: false,
    lost: false,
  };
}
