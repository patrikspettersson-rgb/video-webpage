#!/usr/bin/env node
/**
 * scripts/verify-apps.mjs — snabbt Node-röktest av alla 4 Jul-OS-appar (3 för-appar + Swish) + 2.5D Pixar-ande.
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

// ---------------------------------------------------------------- 2) Jul-OS 3-apparskedja: spotify -> instagram -> candycrush -> upplåst swish
await test('Jul-OS: 4-ikonslayout (2x2) & 3-apparskedja (Spotify -> Instagram -> Candy -> Swish)', async () => {
  assert(!fs.existsSync(path.join(ROOT, 'jul/apps/settings.js')), 'jul/apps/settings.js måste vara borttagen');
  assert(fs.existsSync(path.join(ROOT, 'jul/apps/instagram.js')), 'jul/apps/instagram.js måste finnas');

  const css = fs.readFileSync(path.join(ROOT, 'jul/style.css'), 'utf8');
  for (const sel of ['.os.zoom-in', '.os .push']) {
    const line = css.split('\n').find((l) => l.includes(sel) && l.includes('{'));
    assert(line && line.includes('pointer-events:none'), `CSS ${sel} måste ha pointer-events:none`);
  }
  const gridLine = css.split('\n').find((l) => l.includes('.os .grid') && l.includes('{'));
  assert(gridLine && gridLine.includes('repeat(2'), 'Jul-OS .grid har 2-kolumnslayout');
  assert(!css.includes('.os .grid .icon:last-child'), 'symmetrisk 2x2-grid utan last-child-centrering');

  const { mountOS } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/os.js')).href);
  const stage = document.getElementById('stage');

  // Steg 0: Spotify upplåst, Instagram/Candy/Swish låsta
  let finished = false;
  let os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 0, fromBreach: true });
  let icons = stage.querySelectorAll('.os .icon');
  assert(icons.length === 4, 'exakt 4 ikoner på Jul-OS (3 för-appar + Swish)');
  assert([...icons].map((b) => b.querySelector('span')?.textContent).join(',') === 'Spotify,Instagram,Candy Crush,Swish', 'korrekt appordning');
  assert(!icons[0].classList.contains('locked') && icons[1].classList.contains('locked') && icons[2].classList.contains('locked') && icons[3].classList.contains('locked'), 'bara Spotify upplåst vid start');
  await new Promise((r) => setTimeout(r, 380));
  assert(!icons[3].querySelector('.padlock')?.classList.contains('off'), 'Swish-hänglås slår igen efter utbrytning');
  click(icons[0]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.app'), 'Spotify öppnas från Jul-OS');
  os.destroy();
  stage.innerHTML = '';

  // Steg 1: Instagram upplåst efter Spotify
  os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 1 });
  icons = stage.querySelectorAll('.os .icon');
  assert(!icons[1].classList.contains('locked') && icons[2].classList.contains('locked') && icons[3].classList.contains('locked'), 'Instagram upplåst, Candy/Swish låsta');
  click(icons[1]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.ig-app'), 'Instagram öppnas från Jul-OS');
  os.destroy();
  stage.innerHTML = '';

  // Steg 2: Candy Crush upplåst efter Instagram
  os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 2 });
  icons = stage.querySelectorAll('.os .icon');
  assert(!icons[2].classList.contains('locked') && icons[3].classList.contains('locked'), 'Candy Crush upplåst och Swish låst');
  click(icons[2]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.cc-tile'), 'Candy Crush öppnas från Jul-OS');
  os.destroy();
  stage.innerHTML = '';

  // Steg 3: Efter 3/3 appar klara -> Swish upplåst & öppnas
  os = mountOS({ audio, stage }, { onFinished: () => { finished = true; }, startIdx: 3 });
  icons = stage.querySelectorAll('.os .icon');
  assert(!icons[3].classList.contains('locked'), 'Swish upplåst efter 3/3 appar');
  assert(icons[3].querySelector('.padlock')?.classList.contains('off'), 'Swish-hänglås borta efter 3/3 för-appar');
  assert(stage.querySelector('.os-banner')?.textContent.includes('3/3 appar klara'), 'banner visar 3/3 appar klara');
  assert(!finished, 'os inte klar innan Swish klarats');
  click(icons[3]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.sw-vault-3d'), 'Swish-kassaskåpet öppnas från Jul-OS');
  os.destroy();
  stage.innerHTML = '';
});

// ---------------------------------------------------------------- 2b) Instagram Harry Potter-frågesport
await test('Instagram: 12 balanserade HP-kort, WebP på disk, Omgång 1 (3/3), Omgång 2 (0 överlapp) & automatisk vidaregång vid miss i Omgång 2', async () => {
  const igMod = await import(pathToFileURL(path.join(ROOT, 'jul/apps/instagram.js')).href);
  const { HP_QUIZ_CARDS, buildHpQuizDeck, mount: mountIg } = igMod;
  assert(HP_QUIZ_CARDS.length === 12, 'exakt 12 Harry Potter-kort');
  const counts = [0, 0, 0, 0];
  const seenImgs = new Set();
  for (const c of HP_QUIZ_CARDS) {
    assert(c.answer >= 0 && c.answer <= 3, 'giltigt svar 0..3');
    counts[c.answer]++;
    assert(!seenImgs.has(c.img), 'unik bild: ' + c.img);
    seenImgs.add(c.img);
    assert(fs.existsSync(path.join(ROOT, 'jul/assets', c.img)), 'WebP finns på disk: ' + c.img);
  }
  assert(counts.every((n) => n === 3), 'balanserad 3xA, 3xB, 3xC, 3xD (fick ' + counts.join(',') + ')');

  const deck = buildHpQuizDeck(Math.random);
  assert(deck.length === 12 && new Set(deck.map((c) => c.img)).size === 12, 'buildHpQuizDeck blandar 12 unika kort');

  const fastTimings = { nextMs: 15, wrongMs: 15, retryMs: 15, winMs: 15, pityMs: 25, swipeMs: 10 };
  const stage = document.getElementById('stage');

  // Fall 1: 3/3 rätt i Omgång 1 -> direkt vinst
  let wins1 = 0;
  const ig1 = mountIg({ audio, stage, onAppWin: () => { wins1++; }, timings: fastTimings });
  stage.appendChild(ig1.el);
  assert(ig1.el.querySelectorAll('.ig-cell').length === 4, 'exakt 4 klickrutor i 2x2-rutnät');
  assert(ig1.el.querySelector('.spirit-actor')?.style.pointerEvents === 'none', 'ande har pointer-events: none');
  for (let q = 0; q < 3; q++) {
    const ans = ig1.getState().currentCard.answer;
    click(ig1.el.querySelectorAll('.ig-cell')[ans]);
    await new Promise((r) => setTimeout(r, 200));
  }
  assert(ig1.getState().score === 3 && ig1.getState().attempt === 1 && wins1 === 1, '3/3 rätt i Omgång 1 ger direkt vinst');
  ig1.destroy();
  stage.innerHTML = '';

  // Fall 2: Miss i Omgång 1 -> Omgång 2 med 3 nya oanvända frågor (0 överlapp) -> 3/3 rätt -> vinst
  let wins2 = 0;
  const ig2 = mountIg({ audio, stage, onAppWin: () => { wins2++; }, timings: fastTimings });
  stage.appendChild(ig2.el);
  const round1Imgs = new Set(ig2.getState().roundCards.map((c) => c.img));
  for (let q = 0; q < 3; q++) {
    const ans = ig2.getState().currentCard.answer;
    const pick = q === 0 ? (ans + 1) % 4 : ans; // missa fråga 1
    click(ig2.el.querySelectorAll('.ig-cell')[pick]);
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, 40));
  assert(ig2.getState().attempt === 2 && ig2.getState().score === 0 && wins2 === 0, 'miss i Omgång 1 startar Omgång 2 med 0/3');
  const round2Imgs = ig2.getState().roundCards.map((c) => c.img);
  assert(round2Imgs.length === 3 && round2Imgs.every((im) => !round1Imgs.has(im)), '0 överlapp mellan Omgång 1 och Omgång 2');
  for (let q = 0; q < 3; q++) {
    const ans = ig2.getState().currentCard.answer;
    click(ig2.el.querySelectorAll('.ig-cell')[ans]);
    await new Promise((r) => setTimeout(r, 200));
  }
  assert(ig2.getState().score === 3 && wins2 === 1, '3/3 rätt i Omgång 2 ger vinst');
  ig2.destroy();
  stage.innerHTML = '';

  // Fall 3: Miss även i Omgång 2 -> anden skämtar & drar vidare (onAppWin anropas ändå!)
  let wins3 = 0;
  const ig3 = mountIg({ audio, stage, onAppWin: () => { wins3++; }, timings: fastTimings });
  stage.appendChild(ig3.el);
  for (let r = 0; r < 2; r++) {
    for (let q = 0; q < 3; q++) {
      const ans = ig3.getState().currentCard.answer;
      const pick = q === 1 ? (ans + 1) % 4 : ans;
      click(ig3.el.querySelectorAll('.ig-cell')[pick]);
      await new Promise((res) => setTimeout(res, 200));
    }
    await new Promise((res) => setTimeout(res, 50));
  }
  assert(ig3.getState().status === 'win' && wins3 === 1, 'miss i Omgång 2 avslutar ändå Instagram rent vidare till Candy Crush');
  ig3.destroy();
  stage.innerHTML = '';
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

// ---------------------------------------------------------------- 4) Mottagare & Narnia-hälsningar (simon, mathilda, rasmus, hannes, alvin)
await test('Mottagare: simon/mathilda (2 lyktor, foton) + rasmus/hannes/alvin (1 lykta, 8 flerspråkiga hälsningar) & 0 settings-referenser', async () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'jul/main.js'), 'utf8');
  assert(mainJs.includes('toLowerCase()'), 'skiftlägesokänslig ?to=-routing i jul/main.js');
  for (const slug of ['simon', 'mathilda', 'rasmus', 'hannes', 'alvin']) {
    assert(mainJs.includes(`'${slug}'`), `${slug} finns i RECIPIENTS`);
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'jul/recipients', slug, 'config.json'), 'utf8'));
    assert(cfg.name && cfg.doorGreeting && cfg.giftHeadline && cfg.winHeadline, `${slug}: toppnivåfält finns`);
    if (slug === 'simon' || slug === 'mathilda') {
      assert(cfg.lamps.length === 2 && cfg.lamps.every((l) => l.photos?.length > 0), `${slug}: 2 fotolyktor orörda`);
    } else {
      assert(cfg.lamps.length === 1, `${slug}: exakt 1 lykta`);
      assert(cfg.lamps[0].themeWord === 'GOD JUL', `${slug}: themeWord === GOD JUL`);
      assert(Array.isArray(cfg.lamps[0].photos) && cfg.lamps[0].photos.length === 0, `${slug}: photos.length === 0`);
      assert(Array.isArray(cfg.lamps[0].greetings) && cfg.lamps[0].greetings.length === 8, `${slug}: 8 flerspråkiga hälsningar`);
      assert(cfg.lamps[0].greetings.every((g) => g.text && g.lang), `${slug}: alla hälsningar har text + lang`);
    }
  }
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

// ---------------------------------------------------------------- 7) AR person-träff: cover-crop, överkropps-hitbox, frys/zoom & ?debug=1
await test('AR person-träff: computeVideoCoverCrop, hitTestPersonBox, frys/zoom-overlay & ?debug=1', async () => {
  const arMod = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/ar.js')).href);
  const { computeVideoCoverCrop, hitTestPersonBox, mountAR } = arMod;
  const { SensorController } = await import(pathToFileURL(path.join(ROOT, 'ar-test/sensors.js')).href);

  // 7a) computeVideoCoverCrop: liggande 1280x720-video på stående 390x844-mobil
  const cropMob = computeVideoCoverCrop(1280, 720, 390, 844);
  const expSwMob = 390 * (720 / 844);
  assert(Math.abs(cropMob.sy) < 1e-6 && Math.abs(cropMob.sh - 720) < 1e-6, 'liggande video på stående mobil behåller full höjd 720');
  assert(Math.abs(cropMob.sw - expSwMob) < 0.05 && Math.abs(cropMob.sx - (1280 - expSwMob) / 2) < 0.05, 'liggande video center-croppas horisontellt mot 390x844');

  // 7b) computeVideoCoverCrop: stående 720x1280-video på bred 844x390-yta
  const cropWide = computeVideoCoverCrop(720, 1280, 844, 390);
  const expShWide = 390 * (720 / 844);
  assert(Math.abs(cropWide.sx) < 1e-6 && Math.abs(cropWide.sw - 720) < 1e-6, 'stående video på bred yta behåller full bredd 720');
  assert(Math.abs(cropWide.sh - expShWide) < 0.05 && Math.abs(cropWide.sy - (1280 - expShWide) / 2) < 0.05, 'stående video center-croppas vertikalt mot 844x390');

  // 7c) hitTestPersonBox: ansikte, axel/bröst under ansiktet, samt miss långt utanför
  const face = { x: 0.4, y: 0.2, w: 0.2, h: 0.2 }; // x:[0.27..0.73], y:[0.11..0.84]
  assert(hitTestPersonBox(0.5, 0.3, face) === true, 'träff mitt i ansikte');
  assert(hitTestPersonBox(0.5, 0.65, face) === true, 'träff på bröst/överkropp under ansiktet');
  assert(hitTestPersonBox(0.3, 0.52, face) === true, 'träff på axel bredvid ansiktets x-spann');
  assert(hitTestPersonBox(0.05, 0.1, face) === false, 'miss långt uppe till vänster');
  assert(hitTestPersonBox(0.92, 0.92, face) === false, 'miss långt nere till höger');

  // 7d) AR-scenen med mockat ansikte utan ?debug=1 -> frys/zoom-overlay + glitter/ljud + ren återgång
  const stage = document.getElementById('stage');
  const videoEl = document.createElement('video');
  Object.defineProperty(videoEl, 'videoWidth', { value: 1280, configurable: true });
  Object.defineProperty(videoEl, 'videoHeight', { value: 720, configurable: true });
  const sensors = new SensorController({ videoEl, panTargetEl: stage });
  sensors.mode = 'ar';
  sensors.hasCamera = true;

  const origFD = window.FaceDetector;
  window.FaceDetector = class FakeFaceDetector {
    async detect(cv) {
      return [{ boundingBox: { x: cv.width * 0.4, y: cv.height * 0.2, width: cv.width * 0.2, height: cv.height * 0.2 } }];
    }
  };

  try {
    dom.reconfigure({ url: 'https://example.test/jul/?to=simon' });
    let ar = mountAR({ audio, stage }, { sensors, videoEl, arStart: Promise.resolve(), done: () => {} });
    await Promise.resolve();
    sensors.yaw = 180;
    sensors._targetYaw = 180;
    pump(3, 16);

    assert(stage.querySelector('.ar-debug') === null, '0 debug-element utan ?debug=1');
    assert(ar.getState().debugVisible === false, 'debugVisible === false utan ?debug=1');

    // Missa anden (som är bakom ryggen vid yaw=0) och träffa personens bröst/axel (0.5, 0.58)
    const canvas = stage.querySelector('.ar-scene > canvas.fill');
    voiceCalls.length = 0;
    click(canvas, 'pointerdown', { clientX: W * 0.5, clientY: H * 0.58 });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    pump(2, 16);

    const freezeEl = stage.querySelector('.ar-freeze');
    assert(freezeEl !== null, 'person-träff visar .ar-freeze overlay');
    assert(/^50(\.0+)?%\s+30(\.0+)?%$/.test(freezeEl.style.transformOrigin), 'transform-origin satt på ansiktets centrum (50%, 30%), fick: ' + freezeEl.style.transformOrigin);
    assert(freezeEl.style.transform === 'scale(1.65)', 'zoomar mjukt till scale(1.65)');
    assert(stage.querySelector('.bubble') !== null, 'pratbubbla visas vid person-träff');
    assert(voiceCalls.includes('shock'), 'spelar shock-röst vid person-träff');
    assert(ar.getState().hits === 0 && ar.getState().frozen === true, 'träffräknaren orörd och frozen=true');

    // Pumpa förbi 1,6 s -> återgår rent till live-jakt utan låst skjutning
    pump(46, 40);
    assert(stage.querySelector('.ar-freeze') === null, 'frys-overlay rensas efter ~1,6 s');
    assert(ar.getState().frozen === false && ar.getState().phase === 'HUNT', 'återgår rent till HUNT');

    // Skjut glöggpil på anden efter återgång -> fungerar direkt
    ar.triggerHitForTest();
    assert(ar.getState().hits === 1, 'skjutning fungerar direkt efter återgång');
    ar.destroy();
    stage.innerHTML = '';

    // 7e) ?debug=1 visar diskret diagnostikrad
    dom.reconfigure({ url: 'https://example.test/jul/?to=simon&debug=1' });
    ar = mountAR({ audio, stage }, { sensors, videoEl, arStart: Promise.resolve(), done: () => {} });
    await Promise.resolve();
    pump(2, 16);
    const dbg = stage.querySelector('.ar-debug');
    assert(dbg !== null && dbg.textContent.includes('FACE:'), 'visar .ar-debug vid ?debug=1');
    click(stage.querySelector('.ar-scene > canvas.fill'), 'pointerdown', { clientX: W * 0.5, clientY: H * 0.58 });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    assert(dbg.textContent.includes('faces:1 hit:yes'), 'debug-rad uppdateras med faces:1 hit:yes');
    ar.destroy();
  } finally {
    dom.reconfigure({ url: 'https://example.test/jul/' });
    if (origFD === undefined) delete window.FaceDetector;
    else window.FaceDetector = origFD;
    sensors.destroy();
    stage.innerHTML = '';
  }
});


// ---------------------------------------------------------------- 8) ORDER #022: Fritt Spelläge (freePlay: true) + Swish Jakt + ← Jul-OS + Spela igen
await test('ORDER #022: Fritt Spelläge i Jul-OS (5 upplåsta spel inkl. Swish Jakt), ← Jul-OS-tillbakagång & Spela igen', async () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'jul/main.js'), 'utf8');
  assert(mainJs.includes('sceneOS({ freePlay: true })'), 'Spela igen i jul/main.js öppnar sceneOS({ freePlay: true })');

  const { mountOS } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/os.js')).href);
  const { mountAR } = await import(pathToFileURL(path.join(ROOT, 'jul/scenes/ar.js')).href);
  const { SensorController } = await import(pathToFileURL(path.join(ROOT, 'ar-test/sensors.js')).href);
  const stage = document.getElementById('stage');

  let finished = 0;
  let restartedStory = 0;
  let startedAR = 0;
  const os = mountOS({ audio, stage }, {
    freePlay: true,
    onFinished: () => { finished++; },
    onRestartStory: () => { restartedStory++; },
    onStartAR: () => { startedAR++; },
  });

  const icons = [...stage.querySelectorAll('.os .icon')];
  assert(icons.length === 5, 'exakt 5 ikoner i Fritt Spelläge (fick ' + icons.length + ')');
  assert(icons.map((b) => b.querySelector('span')?.textContent).join(',') === 'Swish Jakt,Spotify,Instagram,Candy Crush,Swish', 'korrekt 5-spelsordning');
  assert(icons.every((b) => !b.classList.contains('locked') && !b.classList.contains('padlocked')), 'alla 5 spel är upplåsta utan .locked');
  assert(stage.querySelectorAll('.os .padlock').length === 0, 'inga hänglås i Fritt Spelläge');
  assert(stage.querySelectorAll('.os .badge').length === 0, 'inga röda notisbrickor i Fritt Spelläge');
  assert(icons[0].querySelector('img')?.src.includes('swish-spirit-idle.webp'), 'Swish Jakt återanvänder swish-spirit-idle.webp');
  assert(stage.querySelector('.os-banner')?.textContent.includes('Alla spel upplåsta'), 'tydlig rubrik om att alla spel är upplåsta');

  // Öppna Candy Crush i freePlay -> verifiera ← Jul-OS -> gå tillbaka rent
  click(icons[3]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.cc-tile'), 'Candy Crush öppnas i Fritt Spelläge');
  const backBtn = stage.querySelector('.app-back-btn');
  assert(backBtn && backBtn.textContent.includes('Jul-OS'), '← Jul-OS-knapp visas i Fritt Spelläge');
  click(backBtn);
  pump(2);
  assert(!stage.querySelector('.cc-tile'), 'Candy Crush stängs rent vid ← Jul-OS');
  assert(stage.querySelectorAll('.os .icon:not(.locked)').length === 5, 'alla 5 spel fortsatt öppna efter ← Jul-OS');

  // Öppna Swish direkt (utan att ha spelat de andra) -> verifiera ← Jul-OS
  click(icons[4]);
  await new Promise((r) => setTimeout(r, 60));
  assert(stage.querySelector('.sw-vault-3d'), 'Swish-kassaskåpet kan öppnas direkt i Fritt Spelläge');
  click(stage.querySelector('.app-back-btn'));
  pump(2);
  assert(!stage.querySelector('.sw-vault-3d'), 'Swish stängs rent vid ← Jul-OS');

  // Klick på Swish Jakt + Börja om sagan
  click(icons[0]);
  assert(startedAR === 1, 'Swish Jakt triggar onStartAR');
  click(stage.querySelector('.os-story-btn'));
  assert(restartedStory === 1, '🚪 Börja om sagan triggar onRestartStory');
  assert(finished === 0, 'onFinished har inte triggats i förtid');

  os.destroy();
  stage.innerHTML = '';

  // AR i freePlay: ← Jul-OS stänger rent via onBack
  const videoEl = document.createElement('video');
  const sensors = new SensorController({ videoEl, panTargetEl: stage });
  let arBack = 0;
  const ar = mountAR({ audio, stage }, {
    sensors,
    videoEl,
    arStart: Promise.resolve(),
    freePlay: true,
    done: () => {},
    onBack: () => { arBack++; },
  });
  await Promise.resolve();
  pump(2, 16);
  const arBackBtn = stage.querySelector('.ar-back-btn');
  assert(arBackBtn !== null, '← Jul-OS-knapp visas i AR vid freePlay: true');
  click(arBackBtn);
  assert(arBack === 1, '← Jul-OS i AR anropar onBack rent');
  ar.destroy();
  sensors.destroy();
  stage.innerHTML = '';
});


// ---------------------------------------------------------------- slutrapport
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} tester OK, ${errors.length} undantag.`);
if (failed.length || errors.length) process.exit(1);
console.log('✔ Alla 4 Jul-OS-appar (3 för-appar + Swish) + Mottagare + Pixar-ande + Audio + AR: 0 undantag.');
process.exit(0);
