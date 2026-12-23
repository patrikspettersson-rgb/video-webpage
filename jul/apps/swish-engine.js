/**
 * Ren matematik- och tillståndsmotor för Swish-kassaskåpet (ORDER #010).
 * 2 djupzoomande lager med 3 koncentriska kugghjulsringar (0..5, 60°/snäpp, 0 = kl. 12).
 */

export const RING_COUNT = 3;
export const STEPS = 6;
export const LAYER1_START = [2, 5, 3];
export const LAYER2_START = [2, 4, 3]; // Summa = 9 (udda) — omöjlig utan låspinne!

export const mod6 = (n) => ((n % STEPS) + STEPS) % STEPS;
export const isSolved = (rings) => rings[0] === 0 && rings[1] === 0 && rings[2] === 0;
export const ringSum = (rings) => rings[0] + rings[1] + rings[2];

export function createSwishState(help = false) {
  return {
    status: 'play',
    phase: 'safe', // 'safe' | 'slide'
    layer: 0,      // 0 = Ytterdörren, 1 = Swish-kärnan
    rings: LAYER1_START.slice(),
    // Kontinuerliga visuella vinkelsteg (kan gå utanför 0..5 så animationen alltid tar kortaste vägen)
    visualSteps: LAYER1_START.slice(),
    selectedRing: 0,
    pinnedRing: null, // null | 0 | 1 | 2 (bara aktiv i Lager 2)
    zooming: false,
    zoomT: 0,
    t: 0,
    slide: 0,
    help,
    turnsInLayer: 0,
    turnsNoPin: 0,
    // Kort feedback vid blixt/skakning
    linkRings: [],
    linkTimer: 0,
    shakeRing: -1,
    shakeTimer: 0,
    notice: '',
    noticeTimer: 0,
    beamTimer: 0,
    flashTimer: 0,
  };
}

/**
 * Returnerar vilka ringar och riktningar (+1 / -1) som påverkas när `ring` vrids `dir`.
 * @returns {Array<[number, number]>} par av [ringIndex, delta]
 */
export function getCoupling(layer, ring, dir, pinnedRing = null) {
  const d = dir >= 0 ? 1 : -1;
  if (layer === 0) {
    // Lager 1: inåt-koppling
    if (ring === 0) return [[0, d], [1, d], [2, d]];
    if (ring === 1) return [[1, d], [2, -d]];
    return [[2, d]];
  }
  // Lager 2: sluten cirkel (utan pinne) eller bruten kedja (med pinne)
  if (pinnedRing === null || pinnedRing === undefined) {
    return [[ring, d], [(ring + 1) % 3, d]];
  }
  if (ring === pinnedRing) return [];
  const prev = (pinnedRing + 2) % 3;
  const next = (pinnedRing + 1) % 3;
  if (ring === prev) return [[prev, d]];
  // ring === next
  return [[next, d], [prev, d]];
}

/**
 * Applicerar ett vrid på `rings` och returnerar { rings, affected, blocked }.
 */
export function applyRingTurn(rings, layer, ring, dir, pinnedRing = null) {
  if (ring < 0 || ring > 2) return { rings: rings.slice(), affected: [], blocked: false };
  if (layer === 1 && pinnedRing === ring) {
    return { rings: rings.slice(), affected: [], blocked: true };
  }
  const coupling = getCoupling(layer, ring, dir, pinnedRing);
  const next = rings.slice();
  const affected = [];
  for (const [idx, delta] of coupling) {
    next[idx] = mod6(next[idx] + delta);
    affected.push([idx, delta]);
  }
  return { rings: next, affected, blocked: false };
}

/** Kan en specifik ring låsas med pinnen just nu? */
export function canPinRing(state, ring) {
  return state.layer === 1 && state.phase === 'safe' && !state.zooming && ring >= 0 && ring <= 2 && state.rings[ring] === 0;
}

/** Vilka ringar står på 0 (kl. 12) i Lager 2? */
export function pinnableRings(state) {
  if (state.layer !== 1 || state.phase !== 'safe' || state.zooming) return [];
  const out = [];
  for (let i = 0; i < 3; i++) if (state.rings[i] === 0) out.push(i);
  return out;
}

/** Kortaste stegrigtning (-1 eller +1) för att ta `val` (0..5) till 0. */
function shortestDirToZero(val) {
  const v = mod6(val);
  if (v === 0) return 0;
  return v <= 3 ? -1 : 1;
}

/**
 * Beräknar nästa optimala steg för Nisse-hjälp.
 * @returns {{ kind: 'turn', ring: number, dir: number } | { kind: 'pin', ring: number } | { kind: 'unpin' } | null}
 */
export function nextOptimalStep(state) {
  if (state.phase !== 'safe' || state.zooming) return null;
  const r = state.rings;
  if (isSolved(r)) return null;

  if (state.layer === 0) {
    // Jobba utifrån och in: 0 -> 1 -> 2
    for (let i = 0; i < 3; i++) {
      if (r[i] !== 0) return { kind: 'turn', ring: i, dir: shortestDirToZero(r[i]) };
    }
    return null;
  }

  // Lager 2
  const p = state.pinnedRing;
  if (p !== null) {
    if (r[p] !== 0) return { kind: 'unpin' };
    const next = (p + 1) % 3;
    const prev = (p + 2) % 3;
    if (r[next] !== 0) return { kind: 'turn', ring: next, dir: shortestDirToZero(r[next]) };
    if (r[prev] !== 0) return { kind: 'turn', ring: prev, dir: shortestDirToZero(r[prev]) };
    return null;
  }

  // Ingen pinne låst: om någon ring står på 0, lås den!
  if (r[state.selectedRing] === 0) return { kind: 'pin', ring: state.selectedRing };
  for (let i = 0; i < 3; i++) {
    if (r[i] === 0) return { kind: 'pin', ring: i };
  }
  // Annars vrid den ring som är närmast 0
  let best = 0;
  let bestDist = 99;
  for (let i = 0; i < 3; i++) {
    const d = Math.min(r[i], 6 - r[i]);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { kind: 'turn', ring: best, dir: shortestDirToZero(r[best]) };
}

/**
 * Ren reducer-funktion för Swish-pusslets state-övergångar.
 * Returnerar { state, events } där events beskriver ljudeffekter/partiklar för UI.
 */
export function reduceSwish(s, a) {
  const events = [];

  if (a.type === 'nisse') {
    s.help = true;
    return { state: s, events };
  }

  if (a.type === 'selectRing') {
    if (a.ring >= 0 && a.ring <= 2) {
      if (s.layer === 1 && s.pinnedRing === a.ring) {
        s.shakeRing = a.ring;
        s.shakeTimer = 0.45;
        s.notice = '🔒 Låst vid kl. 12 — lossa pinnen för att vrida';
        s.noticeTimer = 2.2;
        events.push({ type: 'sfx', name: 'hurt' });
      } else {
        s.selectedRing = a.ring;
      }
    }
    return { state: s, events };
  }

  if (a.type === 'tick') {
    const dt = a.dt || 0;
    s.t += dt;
    if (s.linkTimer > 0) s.linkTimer = Math.max(0, s.linkTimer - dt);
    if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
    if (s.noticeTimer > 0) {
      s.noticeTimer = Math.max(0, s.noticeTimer - dt);
      if (s.noticeTimer === 0) s.notice = '';
    }
    if (s.beamTimer > 0) s.beamTimer = Math.max(0, s.beamTimer - dt);
    if (s.flashTimer > 0) s.flashTimer = Math.max(0, s.flashTimer - dt);

    // Mjuk fjädrande interpolation av vinklar (~180ms respons)
    const k = Math.min(1, dt * 16);
    for (let i = 0; i < 3; i++) {
      // Målsteget uppdateras direkt vid vrid via targetSteps eller via modulär skillnad
      if (!s._targetSteps) s._targetSteps = s.rings.slice();
      s.visualSteps[i] += (s._targetSteps[i] - s.visualSteps[i]) * k;
    }

    if (s.zooming) {
      s.zoomT = Math.min(1, s.zoomT + dt / 0.95);
      if (s.zoomT >= 1) {
        s.zooming = false;
        s.zoomT = 0;
        s.layer = 1;
        s.rings = LAYER2_START.slice();
        s._targetSteps = LAYER2_START.slice();
        s.visualSteps = LAYER2_START.slice();
        s.pinnedRing = null;
        s.turnsInLayer = 0;
        s.turnsNoPin = 0;
        s.linkRings = [];
        s.linkTimer = 0;
      }
    }
    return { state: s, events };
  }

  if (a.type === 'pin' && s.phase === 'safe' && !s.zooming && s.layer === 1) {
    let target = typeof a.ring === 'number' ? a.ring : null;
    if (target === null) {
      if (s.rings[s.selectedRing] === 0) target = s.selectedRing;
      else target = s.rings.findIndex((v) => v === 0);
    }
    if (target >= 0 && target <= 2 && s.rings[target] === 0) {
      s.pinnedRing = target;
      s.turnsNoPin = 0;
      // Smart auto-val: hoppa över till nästa olåsta ring om aktiva ringen låstes
      if (s.selectedRing === target) {
        const nextUnlocked = [0, 1, 2].find((idx) => idx !== target);
        if (nextUnlocked !== undefined) s.selectedRing = nextUnlocked;
      }
      s.notice = `🔒 Ring ${target + 1} låst vid kl. 12!`;
      s.noticeTimer = 1.6;
      events.push({ type: 'sfx', name: 'snap' });
      events.push({ type: 'sfx', name: 'klonk' });
      events.push({ type: 'pinBurst', ring: target });
    }
    return { state: s, events };
  }

  if (a.type === 'unpin' && s.phase === 'safe' && !s.zooming && s.layer === 1) {
    if (s.pinnedRing !== null) {
      s.pinnedRing = null;
      s.notice = 'Pinnen lossad';
      s.noticeTimer = 1.2;
      events.push({ type: 'sfx', name: 'tap' });
    }
    return { state: s, events };
  }

  if (a.type === 'togglePin' && s.phase === 'safe' && !s.zooming && s.layer === 1) {
    if (s.pinnedRing !== null && (typeof a.ring !== 'number' || a.ring === s.pinnedRing)) {
      return reduceSwish(s, { type: 'unpin' });
    }
    return reduceSwish(s, { type: 'pin', ring: a.ring });
  }

  if (a.type === 'turn' && s.phase === 'safe' && !s.zooming) {
    const ring = typeof a.ring === 'number' ? a.ring : s.selectedRing;
    const dir = a.dir >= 0 ? 1 : -1;
    if (ring >= 0 && ring <= 2) s.selectedRing = ring;

    const res = applyRingTurn(s.rings, s.layer, ring, dir, s.pinnedRing);
    if (res.blocked) {
      s.shakeRing = ring;
      s.shakeTimer = 0.45;
      s.notice = 'Låst med pinnen — vrid en annan ring eller lossa pinnen';
      s.noticeTimer = 2.2;
      events.push({ type: 'sfx', name: 'hurt' });
      return { state: s, events };
    }

    s.rings = res.rings;
    if (!s._targetSteps) s._targetSteps = s.visualSteps.slice();
    for (const [idx, delta] of res.affected) {
      s._targetSteps[idx] += delta;
    }
    s.linkRings = res.affected.map(([idx]) => idx);
    s.linkTimer = 0.35;
    s.turnsInLayer++;
    if (s.layer === 1 && s.pinnedRing === null) s.turnsNoPin++;
    events.push({ type: 'sfx', name: 'snap' });

    // Aktivera frivillig Nisse-hjälp vid många vrid
    if (!s.help && ((s.layer === 0 && s.turnsInLayer >= 14) || (s.layer === 1 && s.pinnedRing === null && s.turnsNoPin >= 12))) {
      events.push({ type: 'offerNisse' });
    }

    // Kontrollera lösning [0, 0, 0]
    if (isSolved(s.rings)) {
      if (s.layer === 0) {
        s.zooming = true;
        s.zoomT = 0;
        s.beamTimer = 0.95;
        events.push({ type: 'sfx', name: 'klonk' });
        events.push({ type: 'sfx', name: 'zoom' });
        events.push({ type: 'layer1Clear' });
      } else {
        s.layer = 2;
        s.phase = 'slide';
        s.pinnedRing = null;
        s.flashTimer = 0.9;
        events.push({ type: 'sfx', name: 'lock' });
        events.push({ type: 'sfx', name: 'zoom' });
        events.push({ type: 'layer2Clear' });
      }
    }
    return { state: s, events };
  }

  if (a.type === 'slide') {
    s.slide = a.v;
    return { state: s, events };
  }

  if (a.type === 'caught') {
    s.status = 'win';
    events.push({ type: 'win' });
    return { state: s, events };
  }

  return { state: s, events };
}
