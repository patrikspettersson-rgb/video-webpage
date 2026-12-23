#!/usr/bin/env node
/**
 * scripts/verify-apps.mjs — snabbt Node-röktest av alla 5 Jul-OS-appar + 2.5D Pixar-ande (ORDER #013).
 * Minimal DOM (jsdom) + Canvas-mock + manuell requestAnimationFrame-klocka. Ingen webbläsare.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(path.join(process.env.SWISH_TOOLS_DIR || ROOT, 'noop.js'));
const { JSDOM } = req('jsdom');

// ---------------------------------------------------------------- miljö
const dom = new JSDOM('<!doctype html><body><div id="stage"></div></body>', { pretendToBeVisual: false });
const { window } = dom;
const W = 390, H = 800;
let clock = 0;
const rafQ = [];
const errors = [];
const note = (e) => errors.push(e?.stack || String(e));

const ctx2d = new Proxy({}, {
  get(t, k) {
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (k === 'measureText') return () => ({ width: 50 });
    if (k in t) return t[k];
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});
window.HTMLCanvasElement.prototype.getContext = (type) => (type === '2d' ? ctx2d : null);
Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get: () => W });
Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { get: () => H });
window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0 });
window.Element.prototype.setPointerCapture = () => {};
class FakeImage { constructor() { this.complete = true; this.naturalWidth = 900; this.naturalHeight = 900; } set src(v) { this._s = v; } get src() { return this._s; } }
const roCallbacks = [];
class FakeRO { constructor(cb) { roCallbacks.push(cb); } observe() {} disconnect() {} }
Object.assign(globalThis, {
  window, document: window.document, Image: FakeImage, ResizeObserver: FakeRO,
  innerWidth: W, innerHeight: H, devicePixelRatio: 1,
  requestAnimationFrame: (cb) => rafQ.push(cb),
  cancelAnimationFrame: () => {},
});
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
for (const k of ['innerWidth', 'innerHeight', 'devicePixelRatio', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'Image']) window[k] = globalThis[k];
window.addEventListener('error', (e) => note(e.error || e.message));
process.on('unhandledRejection', note);
process.on('uncaughtException', note);

function pump(frames = 1, dtMs = 16, each) {
  for (let i = 0; i < frames; i++) {
    clock += dtMs;
    const q = rafQ.splice(0);
    for (const cb of q) { try { cb(clock); } catch (e) { note(e); } }
    each?.(i);
  }
}
const click = (node, type = 'click', extra = {}) => node.dispatchEvent(new window.MouseEvent(type, { bubbles: true, ...extra }));
const sfxCalls = [];
const voiceCalls = [];
const audio = new Proxy({}, {
  get(t, k) {
    if (k === 'muted') return false;
    return (...a) => {
      if (k === 'sfx') sfxCalls.push(a[0]);
      if (k === 'playSpiritVoice') voiceCalls.push(a[0]);
    };
  },
});

// ---------------------------------------------------------------- testramverk
const results = [];
async function test(name, fn) {
  const before = errors.length;
  try { await fn(); } catch (e) { note(e); }
  const ok = errors.length === before;
  results.push([name, ok]);
  console.log(`${ok ? '✔' : '✘'} ${name}`);
  if (!ok) errors.slice(before).forEach((e) => console.log('   ' + e.split('\n').slice(0, 4).join('\n   ')));
}
const settle = () => new Promise((r) => setTimeout(r, 800));
const assert = (c, m) => { if (!c) throw new Error('Assert: ' + m); };

async function open(id) {
  const mod = await import(pathToFileURL(path.join(ROOT, 'jul/apps', id + '.js')).href);
  const stage = document.getElementById('stage');
  let wins = 0;
  const app = mod.mount({ audio, stage, onAppWin: () => { wins++; } });
  stage.appendChild(app.el);
  pump(3);
  roCallbacks.forEach((cb) => cb());
  window.dispatchEvent(new window.Event('resize'));
  pump(3);
  return { app, mod, wins: () => wins, stage };
}
const finish = (h) => { h.app.destroy(); h.stage.innerHTML = ''; };

// ---------------------------------------------------------------- 0) Pixar-ande (jul/spirit.js) & 0 spirit3d/three-referenser
await test('Pixar-ande: jul/spirit3d.js borttagen och jul/spirit.js 2.5D-animation fungerar', async () => {
  assert(!fs.existsSync(path.join(ROOT, 'jul/spirit3d.js')), 'jul/spirit3d.js måste vara borttagen');
  const { createSpiritActor, spiritPoseName } = await import(pathToFileURL(path.join(ROOT, 'jul/spirit.js')).href);
  const stage = document.getElementById('stage');
  const sp = createSpiritActor(stage, { mood: 'idle', audio, className: 'spirit-ar' });
  assert(stage.querySelector('.spirit-actor.spirit-ar'), 'Pixar spirit-actor monterad');
  assert(spiritPoseName('struggle') === 'swish-spirit-dizzy.webp', 'struggle-pose mappad');
  sp.setMood('laugh');
  sp.react('shock');
  sp.triggerSquash(0.7);
  sp.set25D({ x: 140, y: 260, scale: 1.15, alpha: 0.95, visible: true, trail: true });
  sp.set25D({ x: 240, y: 250, scale: 0.9, alpha: 1, visible: true, trail: true });
  sp.set25D({ x: 150, y: 260, scale: 1.1, alpha: 1, visible: true, trail: true });
  sp.setMood('dizzy');
  sp.setMood('struggle');
  pump(5);
  sp.destroy();
  assert(!stage.querySelector('.spirit-actor'), 'destroy rensar DOM rent');
});

// ---------------------------------------------------------------- 1) Spotify A -> B 3D-vinyllabyrint (orörd)
await test('Spotify: 3D-vinyllabyrint A -> B, 3 spår, rytmisk basport, Nisse-hjälp & vinst', async () => {
  const h = await open('spotify');
  const { gyroToTilt, isBassGateOpen, WALLS } = h.mod;
  assert(gyroToTilt(2.5) === 0 && gyroToTilt(-3) === 0, 'dödzon ±3°');
  assert(gyroToTilt(20) > 0 && gyroToTilt(-20) < 0, 'gyro-tecken');
  assert(isBassGateOpen(0.5, false) === true && isBassGateOpen(2.8, false) === false, 'rytmisk basport öppnar/stänger');
  assert(isBassGateOpen(2.8, true) === true, 'Nisse-hjälp håller basporten permanent öppen');
  assert(h.app.getState().track === 1, 'startar på Spår 1 (Start A)');

  h.app.dispatch({ type: 'nisse' });
  const steerTo = (tx, ty) => {
    const s = h.app.getState();
    const dx = tx - s.bx, dy = ty - s.by;
    const d = Math.hypot(dx, dy) || 1;
    h.app.dispatch({ type: 'tilt', vx: Math.max(-1, Math.min(1, (dx / d) * 1.4 - s.vx * 0.6)), vy: Math.max(-1, Math.min(1, (dy / d) * 1.4 - s.vy * 0.6)) });
  };
  let guard = 0;
  let sawTrack2 = false, sawTrack3 = false;
  while (h.app.getState().status === 'play' && guard++ < 4000) {
    const s = h.app.getState();
    const r = Math.hypot(s.bx, s.by);
    const a = Math.atan2(s.by, s.bx);
    if (s.track === 2) sawTrack2 = true;
    if (s.track === 3) sawTrack3 = true;

    let targetWall = null;
    if (r > WALLS[0].r) targetWall = WALLS[0];
    else if (r > WALLS[1].r) targetWall = WALLS[1];
    else if (r > WALLS[2].r) targetWall = WALLS[2];

    if (!targetWall) {
      steerTo(0, 0);
    } else {
      const diff = ((targetWall.gateAng - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      if (Math.abs(diff) < targetWall.gateHalf * 0.7) {
        steerTo(Math.cos(targetWall.gateAng) * (targetWall.r - 0.14), Math.sin(targetWall.gateAng) * (targetWall.r - 0.14));
      } else {
        const nextA = a + Math.sign(diff) * 0.45;
        const laneR = targetWall.r + 0.12;
        steerTo(Math.cos(nextA) * laneR, Math.sin(nextA) * laneR);
      }
    }
    pump(1, 20);
  }
  assert(sawTrack2 && sawTrack3, 'kulan rullade genom Spår 1 -> 2 -> 3');
  assert(h.app.getState().status === 'win', 'Spotify A->B kan vinnas (status=' + h.app.getState().status + ')');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);
});

// ---------------------------------------------------------------- 2) Jul-OS -> Instagram: pixelklistrade SVG-konturer, computeCoverTransform & kunskapsfrågor
await test('Jul-OS -> Instagram: SVG-konturer (0 textskylt-knappar), computeCoverTransform, kunskapspool, återkommande gömställe & 3 rundor', async () => {
  const css = fs.readFileSync(path.join(ROOT, 'jul/style.css'), 'utf8');
  for (const sel of ['.os.zoom-in', '.app.fullbody .app-head', '.ig-live', '.ig-send', '.ig-riddle-bubble', '.ig-toast', '.ig-hearts', '.ig-fx']) {
    const line = css.split('\n').find((l) => l.includes(sel) && l.includes('{'));
    assert(line && line.includes('pointer-events:none'), `CSS ${sel} måste ha pointer-events:none`);
  }

  const {
    IG_BG_WIDTH, IG_BG_HEIGHT, IG_HOTSPOTS, IG_QUESTION_POOL, IG_RIDDLES,
    computeCoverTransform, buildInstagramRounds,
  } = await import(pathToFileURL(path.join(ROOT, 'jul/apps/instagram.js')).href);

  assert(IG_BG_WIDTH === 756 && IG_BG_HEIGHT === 1344, 'instagram-bg.webp dimensioner 756x1344');
  assert(IG_HOTSPOTS.length === 4, '4 uppmätta objekt i vardagsrummet');
  for (const spot of IG_HOTSPOTS) {
    assert(Array.isArray(spot.polygon) && spot.polygon.length >= 4, `${spot.id} har polygonkontur`);
    const pool = IG_QUESTION_POOL[spot.id];
    assert(Array.isArray(pool) && pool.length >= 2, `${spot.id} har >= 2 kunskapsfrågor`);
    assert(new Set(pool.map((q) => q.riddle)).size === pool.length, `${spot.id} har unika frågor`);
  }
  assert(IG_RIDDLES.length >= 8, 'minst 8 unika kunskapsfrågor totalt');

  // computeCoverTransform: smal stående mobil (390x844) & bred skärm (1280x720)
  const mob = computeCoverTransform(390, 844, 756, 1344);
  assert(Math.abs(mob.renderedH - 844) < 0.1 && mob.renderedW > 390 && mob.offsetX < 0 && Math.abs(mob.offsetY) < 0.1, 'cover-mappning smal mobil (horisontell beskärning)');
  const mobCenter = mob.toStage(0.5, 0.5);
  assert(Math.abs(mobCenter.x - 195) < 0.1 && Math.abs(mobCenter.y - 422) < 0.1, 'mobil mittpunkt bevarad');
  const mobBack = mob.toNorm(mobCenter.x, mobCenter.y);
  assert(Math.abs(mobBack.x - 0.5) < 1e-6 && Math.abs(mobBack.y - 0.5) < 1e-6, 'toStage/toNorm rundresa stämmer');

  const wide = computeCoverTransform(1280, 720, 756, 1344);
  assert(Math.abs(wide.renderedW - 1280) < 0.1 && wide.renderedH > 720 && Math.abs(wide.offsetX) < 0.1 && wide.offsetY < 0, 'cover-mappning bred skärm (vertikal beskärning)');
  assert(wide.viewBox === '0 0 1280 720', 'SVG viewBox matchar scenens storlek');

  // buildInstagramRounds: 3 rundor, minst ett återkommande gömställe med olika oanvända frågor
  for (const seed of [0.05, 0.27, 0.51, 0.79, 0.94]) {
    let s = seed;
    const rng = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const rounds = buildInstagramRounds(rng);
    assert(rounds.length === 3, '3 rundor per omgång');
    assert(new Set(rounds.map((r) => r.target)).size <= 2, 'minst ett objekt återkommer i omgången');
    assert(new Set(rounds.map((r) => r.id)).size === 3 && new Set(rounds.map((r) => r.riddle)).size === 3, 'inga upprepade frågor');
  }

  const { mountOS } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/os.js')).href);
  const stage = document.getElementById('stage');
  let finished = false;
  const os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 1 });
  const icons = stage.querySelectorAll('.os .icon');
  assert(!icons[1].classList.contains('locked') && icons[2].classList.contains('locked'), 'Instagram upplåst och Candy Crush låst');
  click(icons[1]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.ig-stage'), 'Instagram monterad via Jul-OS ikon-klick');
  assert(!stage.querySelector('.ig-hotspot') && !stage.querySelector('.ig-hotspots') && !stage.querySelector('.ig-hs-lbl'), 'inga fristående hotspot-knappar eller textskyltar');
  assert(!stage.querySelector('.ig-chat') && !stage.querySelector('.ig-replies') && !stage.querySelector('.ig-listen-btn'), 'ingen chattvägg, svarsrad eller lyssna-knapp');

  const svg = stage.querySelector('svg.ig-svg');
  assert(svg && svg.getAttribute('viewBox') === `0 0 ${W} ${H}`, 'transparent SVG-lager med cover-viewBox monterat');
  assert(svg.querySelectorAll('.ig-obj').length === 4, '4 integrerade SVG-konturobjekt i bilden');

  let guard = 0;
  while (stage.querySelector('.ig-stage') && guard++ < 25) {
    pump(1);
    const bubble = stage.querySelector('.ig-riddle-bubble');
    assert(bubble && bubble.textContent.trim().length > 0, 'en ren gåtbubbla visas');
    if (!svg.classList.contains('shoot')) {
      const txt = bubble.textContent;
      const matched = IG_RIDDLES.find((r) => txt.includes(r.riddle));
      assert(matched, 'aktuell ledtråd hittad i kunskapspoolen');
      const obj = svg.querySelector(`.ig-obj[data-hotspot="${matched.target}"]`);
      assert(obj, `SVG-kontur för ${matched.target} finns i bilden`);
      click(obj);
      pump(2);
    } else {
      const realBtn = stage.querySelector('.ig-actor.real');
      if (realBtn && !realBtn.hidden) click(realBtn, 'pointerdown');
      pump(2);
    }
  }
  await settle();
  assert(!stage.querySelector('.ig-stage'), 'Instagram avmonterad efter vinst');
  assert(!icons[2].classList.contains('locked'), 'Candy Crush upplåst efter Instagram-vinst');
  os.destroy();
  stage.innerHTML = '';

  const h = await open('instagram');
  const { app } = h;
  const st0 = app.getState();
  assert(st0.phase === 'riddle' && st0.round === 0, 'startar i riddle-fas runda 0');
  assert(new Set(st0.rounds.map((r) => r.target)).size <= 2, 'omgång har återkommande gömställe');
  const svg2 = app.el.querySelector('svg.ig-svg');
  assert(svg2.querySelectorAll('.ig-obj').length === 4, '4 klickbara SVG-konturer i bilden');

  const wrongId = IG_HOTSPOTS.find((x) => x.id !== st0.rounds[0].target).id;
  click(svg2.querySelector(`.ig-obj[data-hotspot="${wrongId}"]`));
  pump(2);
  assert(app.getState().pen === 10 && app.getState().phase === 'riddle', 'fel objekt ger +10 % utan frys');
  assert(!app.el.querySelector('.ig-toast')?.hidden, 'kort retfull toast visas vid fel val');

  app.dispatch({ type: 'nisse' });
  pump(2);
  assert(svg2.querySelector(`.ig-obj[data-hotspot="${st0.rounds[0].target}"]`).classList.contains('is-help'), 'Nisse-hjälp tänder extra tydlig konturglöd');

  let steps = 0;
  while (app.getState().status === 'play' && steps++ < 20) {
    pump(1);
    const st = app.getState();
    if (st.phase === 'riddle') {
      const targetId = st.rounds[st.round].target;
      click(svg2.querySelector(`.ig-obj[data-hotspot="${targetId}"]`));
      pump(2);
      assert(app.getState().phase === 'shoot', 'rätt kontur avslöjar anden (phase === shoot)');
      assert(svg2.classList.contains('shoot'), 'konturglöder tonas ner och inaktiveras under shoot-fasen');
    } else {
      click(app.el.querySelector('.ig-actor.real'), 'pointerdown');
      pump(2);
    }
  }
  assert(app.getState().status === 'win' && app.getState().hits === 3, 'Instagram vinst efter 3 kunskapsrundor');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);
  assert(!finished, 'os inte klar i förtid');
});

// ---------------------------------------------------------------- 3) Candy Crush 4 fasta oflyttbara 2x2 isblock
await test('Candy Crush: 4 fasta 2×2-isblock (15 drag), 0-drags spärr vid flyttförsök, Nisse-hjälp, vinst & omstart', async () => {
  const h = await open('candycrush');
  const eng = await import(pathToFileURL(path.join(ROOT, 'jul/apps/candy-engine.js')).href);
  const cells = h.app.el.querySelectorAll('.cc-tile');
  assert(cells.length === 36, '36 brickor (6x6)');
  assert(h.app.getState().hp === 4 && h.app.getState().moves === 15, '4 fasta isblock och 15 drag vid start');
  assert(h.app.el.querySelectorAll('.cc-tile.cc-ice-block').length === 4, '4 rutor har klass cc-ice-block');
  assert(h.app.el.querySelectorAll('.cc-tile.cc-ice-2').length === 4, '4 rutor har klass cc-ice-2 vid start');
  assert(h.app.el.querySelector('.cc-ice-prison'), 'instängd ande bakom 2x2-iszonen');

  // Försök greppa/dra ett isblock (ruta 14) -> nekas direkt med 0 förbrukade drag!
  click(cells[14], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 3 });
  click(cells[14], 'pointermove', { clientX: 130, clientY: 100, pointerId: 3 });
  click(cells[14], 'pointerup', { clientX: 130, clientY: 100, pointerId: 3 });
  pump(2);
  assert(h.app.getState().moves === 15 && h.app.getState().busy === false, 'dra isblock förbrukar 0 drag');

  // Försök dra en vanlig godisbit (ruta 8) rakt in i isblock (ruta 14, nedåt) -> nekas med 0 förbrukade drag!
  click(cells[8], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 4 });
  click(cells[8], 'pointermove', { clientX: 100, clientY: 130, pointerId: 4 });
  click(cells[8], 'pointerup', { clientX: 100, clientY: 130, pointerId: 4 });
  pump(2);
  assert(h.app.getState().moves === 15 && h.app.getState().busy === false, 'dra godis in i isblock förbrukar 0 drag');

  // Giltigt drag + Nisse-hjälp (+4 drag + smälter 1 lager på kvarvarande isblock)
  const mv0 = eng.bestMove(h.app.getState().grid, h.app.getState().ice);
  assert(mv0, 'giltigt drag finns');
  const [a0, b0] = mv0;
  const dc0 = (b0 % eng.SIZE) - (a0 % eng.SIZE), dr0 = ((b0 / eng.SIZE) | 0) - ((a0 / eng.SIZE) | 0);
  click(cells[a0], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 2 });
  click(cells[a0], 'pointermove', { clientX: 100 + dc0 * 30, clientY: 100 + dr0 * 30, pointerId: 2 });
  click(cells[a0], 'pointerup', { clientX: 100 + dc0 * 30, clientY: 100 + dr0 * 30, pointerId: 2 });
  await new Promise((r) => setTimeout(r, 950));
  pump(2);
  assert(h.app.getState().moves === 14 && h.app.getState().busy === false, 'giltigt svep förbrukar 1 drag och släpper busy');

  h.app.dispatch({ type: 'nisse' });
  pump(2);
  assert(h.app.getState().moves === 18 && h.app.getState().help === true, 'Nisse gav +4 drag');
  h.app.dispatch({ type: 'nisse' });
  pump(2);
  assert(h.app.getState().status === 'win' && h.app.getState().hp === 0, 'vinst när alla 4 isblock når ice === 0');
  await settle();
  assert(h.wins() >= 1, 'onAppWin anropad');
  finish(h);

  // Förlust vid moves === 0 && hp > 0 + ren omstart
  const l = await open('candycrush');
  for (let i = 0; i < 15; i++) {
    const g0 = eng.ensurePlayable(l.app.getState().grid, Math.random, 2, l.app.getState().ice).grid;
    if (g0 !== l.app.getState().grid) l.app.dispatch({ type: 'shuffled', grid: g0 });
    const mv = eng.bestMove(l.app.getState().grid, l.app.getState().ice);
    l.app.dispatch({ type: 'beginSwap', a: mv[0], b: mv[1] });
    l.app.dispatch({ type: 'finishMove' });
  }
  pump(2);
  assert(l.app.getState().status === 'lose' && l.app.getState().moves === 0 && l.app.getState().hp > 0, 'förlust vid moves === 0 && hp > 0');
  click(l.app.el.querySelector('.overlay button'));
  pump(2);
  assert(l.app.getState().status === 'play' && l.app.getState().hp === 4 && l.app.getState().moves === 15, 'ren omstart återställer 4 isblock & 15 drag');
  finish(l);
});

// ---------------------------------------------------------------- 4) Inställningar (orörd, 3 delmål)
await test('Inställningar: 3 låsbara delmål, spökhand (utan reset), Nisse-hjälp & ande', async () => {
  const h = await open('settings');
  const rows = h.app.el.querySelectorAll('.sw-row');
  assert(rows.length === 5 && h.app.el.querySelector('.tog.lever'), '5 mässingsreglage');
  assert(h.app.el.querySelector('.spirit-actor')?.style.pointerEvents === 'none', 'ande har pointer-events: none');
  click(rows[0]); pump(2);
  assert(h.app.getState().locked[0] === true && h.app.getState().milestone === 1, 'Delmål 1/3 låst');
  click(rows[1]); pump(2);
  assert(h.app.getState().hand !== null, 'spökhanden smyger in när Wi-Fi slås på');
  click(h.app.el.querySelector('.hand-wrap'), 'pointerdown'); pump(2);
  assert(h.app.getState().locked[1] && h.app.getState().locked[2] && h.app.getState().milestone === 2, 'Delmål 2/3 låst');
  click(rows[3]); pump(2);
  assert(h.app.getState().status === 'win', 'Delmål 3/3 låser Julfriden -> vinst');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);
});

// ---------------------------------------------------------------- 5) Swish 1-lagers 3D-kassaskåp
await test('Swish: 1-lagers 3D-kassaskåp ([2, 4, 3]), live koppling, låspinne, drag, vinst & AudioDirector', async () => {
  const h = await open('swish');
  const { app } = h;
  const eng = await import(pathToFileURL(path.join(ROOT, 'jul/apps/swish-engine.js')).href);
  assert(app.el.querySelector('.sw-vault-3d') && app.el.querySelector('.sw-vault-canvas'), '3D-kassaskåpsklasser monterade');
  assert(app.el.querySelector('.sw-coupling')?.textContent.includes('Aktiv:'), 'live kopplingsindikator visas');
  const hintTxt = app.el.querySelector('.sw-hint')?.textContent || '';
  assert(hintTxt.includes('Knäck Swish-kassaskåpet'), 'ny tydlig topptext utan Lager 1/2');
  assert(!/Lager\s*[12]\/2/i.test(hintTxt), 'ingen Lager 1/2 eller 2/2 text kvar');
  assert.deepStrictEqual?.(app.getState().rings, [2, 4, 3]);
  assert(JSON.stringify(app.getState().rings) === '[2,4,3]', 'startar direkt på [2, 4, 3]');

  let guard = 0;
  while (app.getState().rings[0] !== 0 && guard++ < 12) {
    app.dispatch({ type: 'turn', ring: 0, dir: -1 });
    pump(1);
  }
  click(app.el.querySelector('.sw-pin-btn'));
  pump(4);
  assert(app.getState().pinnedRing === 0 && app.getState().selectedRing !== 0, 'låspinne låst + smart auto-val');

  while (app.getState().phase === 'safe' && guard++ < 30) {
    const opt = eng.nextOptimalStep(app.getState());
    app.dispatch({ type: 'turn', ring: opt.ring, dir: opt.dir });
    pump(1);
  }
  assert(app.getState().phase === 'slide', 'valvet öppet -> direkt till Swish-dragning');

  const knob = app.el.querySelector('.sl-knob');
  click(knob, 'pointerdown', { clientX: 10, pointerId: 1 });
  for (let x = 10; x < 420; x += 20) click(knob, 'pointermove', { clientX: x, pointerId: 1 });
  pump(2);
  assert(app.getState().status === 'win', 'vinst efter drag');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);

  // AudioDirector API-kontroll & röstsyntes för alla rösttyper
  const audioMod = await import(pathToFileURL(path.join(ROOT, 'jul/audio.js')).href);
  const mkParam = (v = 1) => ({ value: v, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(nv) { this.value = nv; }, cancelScheduledValues() {} });
  const mkNode = () => ({ connect(d) { return d; }, disconnect() {} });
  const origAC = window.AudioContext;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ arrayBuffer: async () => new ArrayBuffer(8) });
  window.AudioContext = class FakeAudioContext {
    constructor() { this.currentTime = 1; this.sampleRate = 44100; this.state = 'running'; this.destination = {}; }
    resume() { return Promise.resolve(); }
    decodeAudioData(ab, ok) { ok?.({ duration: 1 }); return Promise.resolve({ duration: 1 }); }
    createGain() { return { ...mkNode(), gain: mkParam(1) }; }
    createOscillator() { return { ...mkNode(), type: 'sine', frequency: mkParam(440), start() {}, stop() {} }; }
    createBiquadFilter() { return { ...mkNode(), type: 'bandpass', frequency: mkParam(1000), Q: mkParam(1) }; }
    createDynamicsCompressor() { return { ...mkNode(), threshold: mkParam(-16), knee: mkParam(12), ratio: mkParam(4), attack: mkParam(0.004), release: mkParam(0.14) }; }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { ...mkNode(), buffer: null, loop: false, playbackRate: mkParam(1), start() {}, stop() {} }; }
  };
  try {
    const ad = new audioMod.AudioDirector('xmas-calm.mp3');
    assert(typeof ad.playSpiritVoice === 'function', 'AudioDirector.playSpiritVoice finns');
    assert(typeof ad.duckForVoice === 'function', 'AudioDirector.duckForVoice finns');
    assert(typeof ad.setPuzzleDucking === 'function', 'AudioDirector.setPuzzleDucking finns');
    assert(typeof ad.playCandyCombo === 'function', 'AudioDirector.playCandyCombo finns');
    assert(typeof ad.startCaptureBeam === 'function', 'AudioDirector.startCaptureBeam finns');
    assert(typeof ad.playIceCrack === 'function', 'AudioDirector.playIceCrack finns');
    ad.unlock();
    for (const vt of ['laugh', 'talk', 'hit', 'shock', 'shiver', 'dizzy', 'escape', 'hot']) {
      ad.playSpiritVoice(vt);
    }
    assert(ad.voiceDucked === false, 'ingen aggressiv duckForVoice-pumpning vid musikaliska effekter');
    ad.setPuzzleDucking(true);
    assert(ad.puzzleDucked === true, 'setPuzzleDucking fungerar');
  } finally {
    window.AudioContext = origAC;
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------- 6) AR: radar-hysteres, smygmekanik & klampad CAPTURE_BEAM -> GYRO_DRAG_TO_SWISH -> SWISH_BREACH
await test('AR: radar-hysteres (±180°), smyg-hastighetsfaktor, klampad CAPTURE_BEAM -> GYRO_DRAG_TO_SWISH -> SWISH_BREACH -> Jul-OS', async () => {
  const arMod = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/ar.js')).href);
  const {
    wrapDeltaYaw, stepArrowHysteresis, computeStealthState, computeGyroDragProgress,
    clampBeamScreenPos, gyroSteerWithDeadzone, mountAR,
  } = arMod;

  // ±180° wrap & hysteres-test
  assert(wrapDeltaYaw(181) === -179 && wrapDeltaYaw(-181) === 179 && wrapDeltaYaw(360) === 0, 'wrapDeltaYaw i [-180, +180]');
  assert(stepArrowHysteresis(17, 0) === 0 && stepArrowHysteresis(21, 0) === 0, 'pil dold inom ±18°..22°');
  assert(stepArrowHysteresis(23, 0) === 1 && stepArrowHysteresis(20, 1) === 1 && stepArrowHysteresis(18, 1) === 0, 'hysteres vid utgång/ingång 18°/22°');
  // Bakom ryggen: låst på höger (+1) trots pendling över ±180° ända tills < 145° på vänster sida
  let side = stepArrowHysteresis(178, 0);
  assert(side === 1, 'pil startar höger vid +178°');
  side = stepArrowHysteresis(-179, side);
  assert(side === 1, 'pil hoppar INTE vid -179° (över ±180°-gränsen)');
  side = stepArrowHysteresis(-153, side);
  assert(side === 1, 'pil håller sida vid -153°');
  side = stepArrowHysteresis(-148, side);
  assert(side === 1, 'pil håller sida tills tydligt < 145°');
  side = stepArrowHysteresis(-142, side);
  assert(side === -1, 'pil byter mjukt till vänster vid -142°');

  // Smygmekanik
  assert(computeStealthState(10).speedMult === 0.35 && computeStealthState(10).tone === 'emerald', 'smyger < 32°/s -> 0.35x');
  assert(computeStealthState(50).speedMult === 1.0, 'normal 32–75°/s -> 1.0x');
  assert(computeStealthState(90).speedMult === 1.75 && computeStealthState(90).tone === 'orange', 'ryckig > 75°/s -> 1.75x');

  // Skärmklampning & gyro-dödzon (2,5°)
  const c1 = clampBeamScreenPos(-2, 5);
  const c2 = clampBeamScreenPos(3, -1);
  assert(c1.nx === 0.20 && c1.ny === 0.66 && c2.nx === 0.80 && c2.ny === 0.20, 'clampBeamScreenPos håller [0.20..0.80] x [0.20..0.66]');
  assert(gyroSteerWithDeadzone(2.4) === 0 && gyroSteerWithDeadzone(-2.5) === 0 && gyroSteerWithDeadzone(15) > 0, 'gyro-dödzon 2,5°');

  // Gyro-drag progress
  assert(computeGyroDragProgress(0, 0) === 0 && computeGyroDragProgress(0, -25) === 1, 'computeGyroDragProgress 0 -> 1 vid lutning neråt');

  // Fullt AR-flöde: 5 träffar -> klampad CAPTURE_BEAM -> GYRO_DRAG_TO_SWISH -> SWISH_BREACH -> Jul-OS
  const { SensorController } = await import(pathToFileURL(path.join(ROOT, 'ar-test/sensors.js')).href);
  const { mountOS } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/os.js')).href);
  const stage = document.getElementById('stage');
  const videoEl = document.createElement('video');
  const sensors = new SensorController({ videoEl, panTargetEl: stage });
  let arDone = false;
  const ar = mountAR({ audio, stage }, { sensors, videoEl, arStart: Promise.resolve(), done: () => { arDone = true; } });
  await Promise.resolve();
  pump(3, 16);
  for (let i = 0; i < 5; i++) ar.triggerHitForTest();
  assert(ar.getState().phase === 'CAPTURE_BEAM', '5 träffar -> CAPTURE_BEAM');
  ar.holdBeamForTest(true);

  // Extrema gyro-utslag under CAPTURE_BEAM -> anden lämnar aldrig skärmens marginaler!
  sensors._targetYaw = (sensors.yaw + 175) % 360;
  sensors._targetPitch = 35;
  pump(20, 40, () => {
    const st = ar.getState();
    if (st.phase === 'CAPTURE_BEAM') {
      assert(st.nx >= 0.20 && st.nx <= 0.80 && st.ny >= 0.20 && st.ny <= 0.66, `CAPTURE_BEAM klampad (${st.nx.toFixed(2)}, ${st.ny.toFixed(2)})`);
    }
  });

  // Balansera i målcirkeln -> 100 % -> GYRO_DRAG_TO_SWISH
  sensors._targetYaw = sensors.yaw;
  sensors._targetPitch = sensors.pitch;
  ar.holdBeamForTest(true);
  pump(120, 40, () => {
    const st = ar.getState();
    if (st.phase === 'CAPTURE_BEAM') {
      // Parera mjukt mot mitten
      sensors._targetYaw = (sensors.yaw + (st.nx - 0.5) * 45 + 360) % 360;
      sensors._targetPitch = Math.max(-35, Math.min(35, sensors.pitch - (st.ny - 0.44) * 35));
    }
  });
  assert(ar.getState().phase === 'GYRO_DRAG_TO_SWISH', '100% stråle -> GYRO_DRAG_TO_SWISH (hade ' + ar.getState().phase + ')');
  ar.dragDownForTest(1);
  pump(35, 30); // drar/lutar in anden i Swish -> SWISH_BREACH
  assert(ar.getState().phase === 'SWISH_BREACH', '100% ner i Swish -> SWISH_BREACH (hade ' + ar.getState().phase + ')');
  pump(30, 40); // > 0.9s -> breachStep === 1 (skakar & bryter sig fri)
  assert(ar.getState().breachStep === 1, 'efter 0.9s paus -> utbrytning (breachStep === 1)');
  pump(35, 40); // >= 1.95s -> finish()
  await new Promise((r) => setTimeout(r, 320));
  assert(arDone, 'AR avslutas rent efter SWISH_BREACH');

  // Jul-OS utbrytningsintro från Swish -> Spotify
  const os = mountOS({ audio, stage }, { onFinished: () => {}, fromBreach: true });
  pump(5, 30);
  os.destroy();
  sensors.destroy();
  stage.innerHTML = '';
});

// ---------------------------------------------------------------- slutrapport
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} tester OK, ${errors.length} undantag.`);
if (failed.length || errors.length) process.exit(1);
console.log('✔ Alla 5 appar + Pixar-ande + Audio + AR: 0 undantag.');
process.exit(0);
