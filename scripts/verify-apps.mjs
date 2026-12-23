#!/usr/bin/env node
/**
 * scripts/verify-apps.mjs — snabbt Node-röktest av alla 5 Jul-OS-appar (ORDER #006).
 * Minimal DOM (jsdom) + Canvas-mock + manuell requestAnimationFrame-klocka. Ingen webbläsare.
 * Per app: mount, resize/render, input-events, state-övergångar, vinst & omstart. 0 undantag tillåtna.
 * Instagram testas extra: start, timer-tick, träff på äkta ande, träff på decoy, vinst, förlust, omstart, Nisse.
 *
 * jsdom hittas via SWISH_TOOLS_DIR (katalog med node_modules) eller repots node_modules.
 */
import { createRequire } from 'node:module';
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
window.HTMLCanvasElement.prototype.getContext = () => ctx2d;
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
const audio = new Proxy({}, { get: (t, k) => (...a) => { if (k === 'sfx') sfxCalls.push(a[0]); } });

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
const settle = () => new Promise((r) => setTimeout(r, 800)); // common.js väntar 700 ms innan onAppWin
const assert = (c, m) => { if (!c) throw new Error('Assert: ' + m); };

async function open(id) {
  const mod = await import(pathToFileURL(path.join(ROOT, 'jul/apps', id + '.js')).href);
  const stage = document.getElementById('stage');
  let wins = 0;
  const app = mod.mount({ audio, stage, onAppWin: () => { wins++; } });
  stage.appendChild(app.el);
  pump(3);
  roCallbacks.forEach((cb) => cb()); // vyn blir synlig/ändrar storlek
  window.dispatchEvent(new window.Event('resize'));
  pump(3);
  return { app, mod, wins: () => wins, stage };
}
const canvas = (app) => app.el.querySelector('canvas');
const tapAt = (app, x, y) => click(canvas(app), 'pointerdown', { clientX: x * W, clientY: y * H });
const finish = (h) => { h.app.destroy(); h.stage.innerHTML = ''; };

// ---------------------------------------------------------------- Spotify
await test('Spotify: mount, tilt, ande-störning försök 1, vinst, omstart', async () => {
  const h = await open('spotify');
  const { gyroToTilt } = h.mod;
  assert(gyroToTilt(2.5) === 0 && gyroToTilt(-3) === 0, 'dödzon ±3°');
  assert(gyroToTilt(20) > 0 && gyroToTilt(-20) < 0, 'gyro-tecken');
  window.dispatchEvent(Object.assign(new window.Event('deviceorientation'), { gamma: 15 }));
  tapAt(h.app, 0.5, 0.5);
  // verifiera att Swish-anden dyker upp och stör redan på försök 1 (~2,7 s)
  let sawSpirit = false, sawShove = false;
  for (let i = 0; i < 320 && h.app.getState().status === 'play'; i++) {
    const s = h.app.getState();
    const err = s.zone - s.n;
    h.app.dispatch({ type: 'tilt', v: Math.max(-1, Math.min(1, err * 2.2 - s.v * 1.1)) });
    pump(1, 16);
    if (s.spirit > 0) sawSpirit = true;
    if (s.spShoved) sawShove = true;
    if (sawSpirit && sawShove) break;
  }
  assert(sawSpirit && sawShove, 'Swish-anden stör på försök 1');
  // vinst: PD-styrning mot zonen
  let n = 0;
  while (h.app.getState().status === 'play' && n++ < 6000) {
    const s = h.app.getState();
    const err = s.zone - s.n;
    h.app.dispatch({ type: 'tilt', v: Math.max(-1, Math.min(1, err * 2.2 - s.v * 1.1)) });
    pump(1);
  }
  assert(h.app.getState().status === 'win', 'Spotify kan vinnas (status=' + h.app.getState().status + ')');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);
  // förlust + omstart
  const l = await open('spotify');
  l.app.dispatch({ type: 'tilt', v: 1 });
  n = 0; while (l.app.getState().status === 'play' && n++ < 4000) pump(1);
  assert(l.app.getState().status === 'lose', 'Spotify förlust när kulan rullar av');
  pump(2);
  const btn = l.app.el.querySelector('.overlay button');
  assert(btn, 'förlustoverlay finns');
  click(btn);
  pump(2);
  assert(l.app.getState().status === 'play' && l.app.getState().prog < 5 && Math.abs(l.app.getState().n) < 0.1, 'omstart');
  finish(l);
});

// ---------------------------------------------------------------- Jul-OS -> Instagram kedjetest + CSS/DOM
await test('Jul-OS -> Instagram: ikon-klick, routing, CSS pointer-events, DOM-andar, vinst, omstart', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(path.join(ROOT, 'jul/style.css'), 'utf8');
  for (const sel of ['.os.zoom-in', '.app.fullbody .app-head', '.ig-live', '.ig-send', '.ig-chat', '.ig-hearts', '.ig-fx']) {
    const line = css.split('\n').find((l) => l.includes(sel) && l.includes('{'));
    assert(line && line.includes('pointer-events:none'), `CSS ${sel} måste ha pointer-events:none`);
  }

  const { mountOS } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/os.js')).href);
  const stage = document.getElementById('stage');
  let finished = false;
  // 1) Startläge: Spotify aktiv, Instagram låst
  const os0 = mountOS({ audio, stage }, { onFinished: () => { finished = true; } });
  const icons0 = stage.querySelectorAll('.os .icon');
  assert(icons0.length === 5, '5 Jul-OS-ikoner');
  assert(icons0[1].classList.contains('locked'), 'Instagram är låst innan Spotify är klar');
  click(icons0[0]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.app'), 'Spotify monterad via Jul-OS ikon-klick');
  os0.destroy();
  stage.innerHTML = '';

  // 2) Instagram upplåst (index 1): klick på Instagram-ikonen -> montera -> spela -> vinn -> Candy Crush låses upp
  const os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 1 });
  const icons = stage.querySelectorAll('.os .icon');
  assert(!icons[1].classList.contains('locked') && icons[2].classList.contains('locked'), 'Instagram upplåst och Candy Crush låst');
  click(icons[1]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.ig-stage'), 'Instagram monterad via Jul-OS ikon-klick');
  assert(stage.querySelector('.os.zoom-in'), 'Jul-OS zoom-in aktiv utan att blockera');
  let osGuard = 0;
  while (stage.querySelector('.ig-stage') && osGuard++ < 40) {
    pump(1);
    const realBtn = stage.querySelector('.ig-actor.real');
    if (realBtn) click(realBtn, 'pointerdown');
    pump(1);
  }
  await settle();
  assert(!stage.querySelector('.ig-stage'), 'Instagram avmonterad efter vinst');
  assert(!icons[2].classList.contains('locked'), 'Candy Crush upplåst efter Instagram-vinst');
  os.destroy();
  stage.innerHTML = '';

  // Montera Instagram och verifiera GPU-accelererad DOM-scen + glöggpil, kombo & reagerande chatt
  const h = await open('instagram');
  const { app } = h;
  assert(app.getState().status === 'play' && app.getState().hits === 0, 'startläge');
  assert(app.el.querySelector('.ig-stage') && app.el.querySelector('.live-badge') && app.el.querySelector('.ig-chat') && app.el.querySelector('.ig-darts'), 'Live-UI + dart-lager i DOM');
  assert(!app.el.querySelector('.ig-frost'), 'ingen Skuggbannad-frost i DOM');
  const actors = app.el.querySelectorAll('.ig-actor');
  assert(actors.length >= 3, 'spawnade DOM-andar (äkta + decoys)');
  assert(app.el.querySelector('.ig-actor.real img')?.getAttribute('src')?.includes('swish-spirit-'), 'äkta ande använder ny alpha-WebP-pose (swish-spirit-*)');
  assert(app.el.querySelector('.ig-actor.decoy img')?.getAttribute('src')?.includes('instagram-decoy.webp'), 'decoy använder instagram-decoy.webp');
  const t0 = app.getState().time;
  pump(30);
  assert(app.getState().time < t0, 'timer tickar ner');
  // pointerdown på decoy -> +10% skicka-mätare + reagerande decoy-chatt, ingen Skuggbannad-låsning
  const decoyBtn = app.el.querySelector('.ig-actor.decoy');
  click(decoyBtn, 'pointerdown');
  pump(1);
  assert(!app.getState().shadow && app.getState().pen === 10, 'decoy ger +10% straff utan Skuggbannad-låsning');
  assert(app.getState().chat.some(([, m]) => /klonen|solglasögon|dubbelgångare/i.test(m)), 'reagerande decoy-chatt');
  // pointerdown på äkta ande 5 gånger -> kombo + reagerande träff-chatt + vinst
  let guard = 0, sawCombo = false, sawHitChat = false;
  while (app.getState().status === 'play' && guard++ < 50) {
    pump(1);
    const realBtn = app.el.querySelector('.ig-actor.real');
    assert(realBtn, 'äkta DOM-ande finns');
    click(realBtn, 'pointerdown');
    pump(1);
    if (app.getState().fx.some((f) => f.combo && /KOMBO x\d+/.test(f.txt))) sawCombo = true;
    if (app.getState().chat.some(([, m]) => /Mitt i prick|Snyggt skott|Rakt på anden/i.test(m))) sawHitChat = true;
  }
  assert(sawCombo, 'KOMBO x2+ triggas vid raka träffar');
  assert(sawHitChat, 'reagerande träff-chatt postas');
  assert(app.getState().status === 'win' && app.getState().hits === 5, 'vinst efter 5 träffar');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);

  // förlust (tiden rinner ut) + omstart + Nisse-hjälp efter 3 förluster
  const l = await open('instagram');
  for (let round = 0; round < 3; round++) {
    let n = 0;
    while (l.app.getState().status === 'play' && n++ < 4000) pump(1, 50);
    assert(l.app.getState().status === 'lose', 'förlust när sändningen går ut');
    pump(2);
    if (round < 2) {
      click(l.app.el.querySelector('.overlay button'));
      pump(2);
      assert(l.app.getState().status === 'play' && l.app.getState().time > 10, 'omstart återställer timer');
    }
  }
  assert(!l.app.el.querySelector('.nisse').hidden, 'Nisse-hjälp tänds efter 3 förluster');
  click(l.app.el.querySelector('.overlay button'));
  click(l.app.el.querySelector('.nisse'));
  pump(3);
  assert(l.app.getState().help === true, 'Nisse-hjälp aktiv');
  finish(l);
  assert(!finished, 'os inte klar i förtid');
});

// ---------------------------------------------------------------- Candy Crush (Jul-Crush 6×6)
await test('Candy Crush: 6×6-bräde, direkt swipe/drag, studs, kaskad + HP-skada, vinst, förlust & omstart', async () => {
  const h = await open('candycrush');
  const eng = await import(pathToFileURL(path.join(ROOT, 'jul/apps/candy-engine.js')).href);
  const board = h.app.el.querySelector('.cc-board');
  const cells = h.app.el.querySelectorAll('.cc-tile');
  assert(cells.length === 36, '36 brickor (6x6)');
  assert(board.style.touchAction === 'none' && board.style.userSelect === 'none', 'touch-action:none & user-select:none på brädet');
  assert(h.app.el.querySelector('.cc-spirit-box'), 'Swish-anden i issköld ovanför brädet');
  assert(h.app.getState().hp === 6 && h.app.getState().moves === 10, '6 HP och 10 drag vid start');
  assert(h.app.el.querySelector('.spirit-actor')?.style.pointerEvents === 'none', 'spirit-actor har pointer-events: none');

  // 1) Ogiltigt svep -> studsar tillbaka utan att förbruka drag
  let invA = -1, invB = -1;
  for (let i = 0; i < eng.CELLS && invA < 0; i++) {
    for (const nb of eng.neighbors(i)) {
      if (!eng.isValidSwap(h.app.getState().grid, i, nb)) { invA = i; invB = nb; break; }
    }
  }
  assert(invA >= 0, 'hittade ogiltigt grannpar för studstest');
  const idc = (invB % eng.SIZE) - (invA % eng.SIZE), idr = ((invB / eng.SIZE) | 0) - ((invA / eng.SIZE) | 0);
  click(cells[invA], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 1 });
  click(cells[invA], 'pointermove', { clientX: 100 + idc * 30, clientY: 100 + idr * 30, pointerId: 1 });
  click(cells[invA], 'pointerup', { clientX: 100 + idc * 30, clientY: 100 + idr * 30, pointerId: 1 });
  pump(2);
  assert(h.app.getState().moves === 10 && h.app.getState().busy === false, 'ogiltigt svep sparar drag och låser ej');

  // 2) Giltigt swipe/drag -> kaskad sänker HP och återställer busy === false
  const mv0 = eng.bestMove(h.app.getState().grid);
  assert(mv0, 'giltigt drag finns');
  const [a0, b0] = mv0;
  const dc0 = (b0 % eng.SIZE) - (a0 % eng.SIZE), dr0 = ((b0 / eng.SIZE) | 0) - ((a0 / eng.SIZE) | 0);
  click(cells[a0], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 2 });
  click(cells[a0], 'pointermove', { clientX: 100 + dc0 * 30, clientY: 100 + dr0 * 30, pointerId: 2 });
  click(cells[a0], 'pointerup', { clientX: 100 + dc0 * 30, clientY: 100 + dr0 * 30, pointerId: 2 });
  await new Promise((r) => setTimeout(r, 950));
  pump(2);
  assert(h.app.getState().moves === 9 && h.app.getState().hp < 6 && h.app.getState().busy === false, 'giltigt svep sänker HP och släpper busy');

  // 3) Spela vidare tills vinst (hp <= 0)
  let guard = 0;
  while (h.app.getState().status === 'play' && guard++ < 14) {
    const s = h.app.getState();
    const mv = eng.bestMove(s.grid);
    if (!mv) break;
    const [a, b] = mv;
    const dc = (b % eng.SIZE) - (a % eng.SIZE), dr = ((b / eng.SIZE) | 0) - ((a / eng.SIZE) | 0);
    click(cells[a], 'pointerdown', { clientX: 100, clientY: 100, pointerId: 10 + guard });
    click(cells[a], 'pointermove', { clientX: 100 + dc * 30, clientY: 100 + dr * 30, pointerId: 10 + guard });
    click(cells[a], 'pointerup', { clientX: 100 + dc * 30, clientY: 100 + dr * 30, pointerId: 10 + guard });
    await new Promise((r) => setTimeout(r, 950));
    pump(2);
    if (h.app.getState().status === 'lose') {
      click(h.app.el.querySelector('.overlay button'));
      pump(2);
    }
  }
  assert(h.app.getState().status === 'win', 'Jul-Crush kan vinnas (status=' + h.app.getState().status + ')');
  await settle();
  assert(h.wins() >= 1, 'onAppWin anropad');
  finish(h);

  // 4) Förlust vid moves === 0 && hp > 0 + ren omstart
  const l = await open('candycrush');
  for (let i = 0; i < 10; i++) {
    const g0 = eng.ensurePlayable(l.app.getState().grid).grid;
    if (g0 !== l.app.getState().grid) l.app.dispatch({ type: 'shuffled', grid: g0 });
    const mv = eng.bestMove(l.app.getState().grid);
    l.app.dispatch({ type: 'beginSwap', a: mv[0], b: mv[1] });
    l.app.dispatch({ type: 'finishMove' });
  }
  pump(2);
  assert(l.app.getState().status === 'lose' && l.app.getState().moves === 0 && l.app.getState().hp > 0, 'förlust vid moves === 0 && hp > 0');
  click(l.app.el.querySelector('.overlay button'));
  pump(2);
  assert(l.app.getState().status === 'play' && l.app.getState().hp === 6 && l.app.getState().moves === 10, 'ren omstart');
  finish(l);
});

// ---------------------------------------------------------------- Inställningar (3 delmål, ingen 20s-timer)
await test('Inställningar: 3 låsbara delmål, spökhand (utan reset), Nisse-hjälp & ande', async () => {
  const h = await open('settings');
  const rows = h.app.el.querySelectorAll('.sw-row');
  assert(rows.length === 5 && h.app.el.querySelector('.tog.lever'), '5 mässingsreglage');
  assert(h.app.el.querySelector('.spirit-actor')?.style.pointerEvents === 'none', 'ande har pointer-events: none');
  assert(!h.app.el.textContent.includes('FABRIKSÅTERSTÄLLNING'), 'ingen stressande 20s-timer');

  // Vänta 25 s -> ska ALDRIG bli fabriksåterställning
  pump(25 * 60, 16);
  assert(h.app.getState().status === 'play', 'ingen Game Over-timer i Inställningar');

  // Delmål 1/3: Flygplansläge -> AV -> låser sig
  click(rows[0]); pump(2);
  assert(h.app.getState().locked[0] === true && h.app.getState().milestone === 1, 'Delmål 1/3 låst -> Delmål 2/3 aktivt');

  // Delmål 2/3: Bluetooth PÅ -> tänder både Bluetooth + Wi-Fi -> spökhanden dyker upp!
  click(rows[1]); pump(2);
  assert(h.app.getState().sw[1] === 1 && h.app.getState().sw[2] === 1, 'Bluetooth växlar både Bluetooth och Wi-Fi');
  assert(h.app.getState().hand !== null, 'spökhanden smyger in när Wi-Fi slås på');

  // Om handen når fram stänger den Wi-Fi utan Game Over
  pump(120, 16);
  assert(h.app.getState().status === 'play' && h.app.getState().sw[2] === 0, 'handen stänger Wi-Fi utan Game Over');

  // Slå på Wi-Fi igen och knäpp bort handen -> Delmål 2/3 låser sig!
  click(rows[2]); pump(2);
  assert(h.app.getState().hand !== null, 'spökhanden kommer tillbaka');
  click(h.app.el.querySelector('.hand-wrap'), 'pointerdown'); pump(2);
  assert(h.app.getState().locked[1] && h.app.getState().locked[2] && h.app.getState().milestone === 2, 'Delmål 2/3 låst efter handknäpp');

  // Delmål 3/3: Swish-kanal PÅ -> tänder både Swish-kanal + Julfrid -> Vinst!
  click(rows[3]); pump(2);
  assert(h.app.getState().status === 'win', 'Delmål 3/3 låser Julfriden -> vinst');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);

  // Nisse-hjälp efter 10 klick på samma delmål
  const n = await open('settings');
  const nrows = n.app.el.querySelectorAll('.sw-row');
  click(nrows[0]); pump(2); // till Delmål 2/3
  for (let k = 0; k < 10; k++) { click(nrows[2]); pump(1); }
  assert(!n.app.el.querySelector('.nisse').hidden, 'Nisse-hjälp tänds efter 10 klick på samma delmål');
  finish(n);
});

// ---------------------------------------------------------------- Swish
await test('Swish: 2-lagers kugghjul, live koppling, smart auto-val vid låspinne, drag, vinst', async () => {
  const h = await open('swish');
  const { app } = h;
  const eng = await import(pathToFileURL(path.join(ROOT, 'jul/apps/swish-engine.js')).href);
  assert(app.el.querySelector('.sw-coupling')?.textContent.includes('Aktiv:'), 'live kopplingsindikator visas');

  // Lager 1: lös via dispatch/knappar
  let guard = 0;
  while (app.getState().layer === 0 && !app.getState().zooming && guard++ < 15) {
    const opt = eng.nextOptimalStep(app.getState());
    app.dispatch({ type: 'turn', ring: opt.ring, dir: opt.dir });
    pump(2);
  }
  assert(app.getState().zooming, 'Lager 1 löst -> zoom till Lager 2');
  pump(70); // ~1.1 s zoom
  assert(app.getState().layer === 1 && !app.getState().zooming, 'Lager 2 aktivt efter zoom');

  // Lager 2: vrid ring 0 till kl. 12, lås pinne, smart auto-val -> ring 1, lös övriga 2
  while (app.getState().rings[0] !== 0 && guard++ < 30) {
    app.dispatch({ type: 'turn', ring: 0, dir: -1 });
    pump(1);
  }
  click(app.el.querySelector('.sw-pin-btn'));
  pump(1);
  assert(app.getState().pinnedRing === 0, 'låspinne låst via UI-knapp');
  assert(app.getState().selectedRing !== 0, 'smart auto-val hoppar till olåst ring');
  assert(app.el.querySelector('.sw-pin-btn').textContent.includes('Lossa Yttre'), 'knapp visar Lossa Yttre');
  app.dispatch({ type: 'turn', ring: 0, dir: 1 });
  assert(app.getState().rings[0] === 0 && app.getState().shakeRing === 0, 'låst ring skakar utan att vridas');

  while (app.getState().phase === 'safe' && guard++ < 40) {
    const opt = eng.nextOptimalStep(app.getState());
    app.dispatch({ type: 'turn', ring: opt.ring, dir: opt.dir });
    pump(1);
  }
  assert(app.getState().phase === 'slide' && app.getState().layer === 2, 'båda lagren öppnade (layer=' + app.getState().layer + ')');

  // elastisk dragning
  const knob = app.el.querySelector('.sl-knob');
  click(knob, 'pointerdown', { clientX: 10, pointerId: 1 });
  for (let x = 10; x < 420; x += 20) { click(knob, 'pointermove', { clientX: x, pointerId: 1 }); }
  pump(2);
  assert(app.getState().status === 'win', 'vinst efter drag (status=' + app.getState().status + ')');
  await settle();
  assert(h.wins() === 1, 'onAppWin anropad');
  finish(h);

  // omstart + Nisse-hjälp efter 14 vrid
  const r = await open('swish');
  for (let i = 0; i < 14; i++) {
    r.app.dispatch({ type: 'turn', ring: 2, dir: i % 2 === 0 ? 1 : -1 });
  }
  pump(2);
  assert(!r.app.el.querySelector('.nisse').hidden, 'Nisse-hjälp tänds efter 14 vrid');
  finish(r);

  // AudioDirector API-kontroll (playSpiritVoice, setPuzzleDucking, playCandyCombo)
  const audioMod = await import(pathToFileURL(path.join(ROOT, 'jul/audio.js')).href);
  const ad = new audioMod.AudioDirector('xmas-calm.mp3');
  assert(typeof ad.playSpiritVoice === 'function', 'AudioDirector.playSpiritVoice finns');
  assert(typeof ad.setPuzzleDucking === 'function', 'AudioDirector.setPuzzleDucking finns');
  assert(typeof ad.playCandyCombo === 'function', 'AudioDirector.playCandyCombo finns');
});

// ---------------------------------------------------------------- slutrapport
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} appar OK, ${errors.length} undantag.`);
if (failed.length || errors.length) process.exit(1);
console.log('✔ Alla 5 appar: mount, render/resize, input, state-övergångar, vinst & omstart — 0 undantag.');
process.exit(0);
