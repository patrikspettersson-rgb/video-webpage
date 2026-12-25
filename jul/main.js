/**
 * Julkortet — ORDER #005 (Fas 2). Scenhanterare för alla 10 scener.
 * ?to=simon | ?to=mathilda  (saknas parametern visas en enkel väljare)
 */
import { SensorController } from '../ar-test/sensors.js';
import { AudioDirector } from './audio.js';
import { el, drawSpiritArt, Particles, Snow, shake, sleep, assetUrl, img } from './util.js';
import { createSpiritActor, preloadSpiritPoses } from './spirit.js';
import { mountAR } from './scenes/ar.js';
import { mountOS } from './scenes/os.js';

const RECIPIENTS = ['simon', 'mathilda', 'rasmus', 'hannes', 'alvin'];
const stage = document.getElementById('stage');
const videoEl = document.getElementById('cam');
const soundBtn = document.getElementById('soundBtn');
const audio = new AudioDirector(assetUrl('xmas-calm.mp3'));
const sensors = new SensorController({ videoEl, panTargetEl: stage });
let current = null;
let cfg = null;
let slug = null;
let base = '';

soundBtn.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  soundBtn.textContent = audio.muted ? '🔇' : '🔊';
});

function show(scene) {
  current?.destroy?.();
  current = scene;
}

// ---------------------------------------------------------------- väljare
function chooser() {
  const root = el('div', 'scene door-scene');
  root.innerHTML = '<div class="bottom" style="top:30%;justify-content:center"><h1 class="title">God Jul 🎄</h1><p class="sub">Vem ska öppna dörren?</p></div>';
  const box = root.firstChild;
  RECIPIENTS.forEach((r) => {
    const b = el('button', 'btn', r[0].toUpperCase() + r.slice(1));
    b.onclick = () => { location.search = '?to=' + r; };
    box.appendChild(b);
  });
  stage.appendChild(root);
  show({ destroy: () => root.remove() });
}

// ---------------------------------------------------------------- Scen 1
/** 3D-porten: narnia-gate.webp delad i två dörrblad (äkta CSS 3D). Ett klick = ljud + portarna svänger upp + kameraflykt. */
function sceneDoor() {
  const root = el('div', 'scene door-scene');
  const gate = assetUrl('narnia-gate.webp');
  root.innerHTML = `<div class="gate-persp"><div class="gate">
      <div class="gate-light"></div>
      <div class="gleaf l" style="background-image:url(${gate})"><i></i></div>
      <div class="gleaf r" style="background-image:url(${gate})"><i></i></div>
    </div></div><canvas class="fill" style="pointer-events:none"></canvas>
    <div class="bottom" style="top:6%;bottom:auto"><h1 class="title narnia-title">${cfg.doorGreeting}</h1><div class="narnia-divider" aria-hidden="true"><span>✦</span></div></div>
    <div class="bottom"><p class="sub narnia-sub tap-hint">Tryck för att öppna porten ✨</p></div>`;
  stage.appendChild(root);
  const cvEl = root.querySelector('canvas');
  const c = { c: cvEl, g: cvEl.getContext('2d') };
  const snow = new Snow(90);
  let raf, last = performance.now(), alive = true;
  const fit = () => { c.w = cvEl.width = innerWidth; c.h = cvEl.height = innerHeight; };
  fit();
  const loop = (n) => { if (!alive) return; const dt = Math.min(0.05, (n - last) / 1000); last = n; c.g.clearRect(0, 0, c.w, c.h); snow.draw(c.g, c.w, c.h, dt); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  let used = false;
  root.addEventListener('click', async () => {
    if (used) return;
    used = true;
    audio.unlock(); // iOS-säkert: direkt i klicket
    soundBtn.hidden = false;
    root.querySelector('.tap-hint').remove();
    root.querySelector('.title').style.opacity = '0';
    audio.sfx('door');
    audio.setMode('calm');
    root.classList.add('opened');
    await sleep(1500);
    root.classList.add('flythrough'); // kameran flyger rakt genom springan
    await sleep(1700);
    if (alive) sceneForest();
  });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- Scen 2
/**
 * ORDER #009: "Zoom-Through"-skogsvandring fram till & förbi inmålade lyktor (0 % svävande).
 * Etappordning: Lykta 1 (vänster 34%, 54%), Lykta 2 (höger 76%, 56%), Lykta 3 (vänster 34%, 54%).
 */
const APPROACH_S = 3.0, ORBIT_S = 9.4, PASS_S = 2.1;
const EMERGE_S = 0.9, SWISH_LEAD_S = 1.35, STAGGER_S = 0.14, ORBIT_TURNS = 1.15;
const VANISH_X = 50, VANISH_Y = 66;
const LAMP_SPECS = [
  { asset: 'narnia-forest-lamp-left.webp', x: 34, y: 54, side: -1 },
  { asset: 'narnia-forest-lamp-right.webp', x: 76, y: 56, side: 1 },
];

export function buildTimeline(lamps) {
  const tl = [];
  lamps.forEach((_, i) => {
    tl.push({ type: 'approach', i, dur: APPROACH_S });
    tl.push({ type: 'orbit', i, dur: ORBIT_S });
    tl.push({ type: 'pass', i, dur: PASS_S });
  });
  return tl;
}

function sceneForest() {
  const root = el('div', 'scene forest');
  const lamps = cfg.lamps;
  const bgUrl = assetUrl('narnia-forest.webp');
  root.innerHTML = `<div class="f-bg f-bg-forest" style="background-image:url(${bgUrl})"></div>
    <div class="f-bg f-bg-lamp"><div class="f-flame"></div></div>
    <div class="f-fog"></div>
    <div class="f-fir l"></div><div class="f-fir r"></div>
    <div class="f-mem-layer"></div>
    <div class="f-theme" style="opacity:0"></div>
    <canvas class="fill" style="pointer-events:none;z-index:24"></canvas>
    <div class="f-ctl"><button class="pp" aria-label="Pausa">⏸</button><button class="nx" aria-label="Hoppa till nästa">⏭</button></div>
    <div class="f-intro"><p class="sub narnia-sub">${cfg.forestIntro}</p></div>`;
  stage.appendChild(root);
  const $ = (q) => root.querySelector(q);
  const bgForest = $('.f-bg-forest'), bgLamp = $('.f-bg-lamp'), flameEl = $('.f-flame');
  const firL = $('.f-fir.l'), firR = $('.f-fir.r');
  const memLayer = $('.f-mem-layer'), themeEl = $('.f-theme');
  const cvEl = $('canvas'), g = cvEl.getContext('2d');
  const fit = () => { cvEl.width = innerWidth; cvEl.height = innerHeight; };
  fit();

  const snow = [new Snow(45), new Snow(28)];
  const snow3d = Array.from({ length: 56 }, () => ({ a: Math.random() * Math.PI * 2, d: Math.random(), sp: 0.25 + Math.random() * 0.45 }));
  const dust = new Particles();
  const tl = buildTimeline(lamps);
  const total = tl.length;
  let idx = 0, t = 0, walkTime = 0, paused = false, alive = true, raf = 0, last = performance.now(), built = -1;
  let memItems = [], bornDone = false, activeLampIdx = -1;

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const lampSpec = (i) => LAMP_SPECS[i % LAMP_SPECS.length];
  const syncLampAsset = (i) => {
    if (activeLampIdx === i) return;
    activeLampIdx = i;
    const sp = lampSpec(i);
    bgLamp.style.backgroundImage = `url(${assetUrl(sp.asset)})`;
    flameEl.style.left = sp.x + '%';
    flameEl.style.top = sp.y + '%';
  };
  const flamePos = (i) => {
    const r = flameEl.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const sp = lampSpec(i);
    return { x: innerWidth * (sp.x / 100), y: innerHeight * (sp.y / 100) };
  };
  const puff = (i, n, pos) => {
    const f = pos || flamePos(i);
    if (f.x || f.y) dust.burst(f.x, f.y, n, { min: 20, max: 150, size: 4, colors: ['#ffd27a', '#fff2b8', '#fff'], g: -25 });
  };

  function enter(k) {
    built = k;
    const seg = tl[k];
    const lamp = lamps[seg.i];
    syncLampAsset(seg.i);
    if (seg.type === 'approach') {
      bornDone = false;
      memItems = [];
      memLayer.innerHTML = '';
      if (lamp.themeWord) {
        themeEl.innerHTML = `<div class="f-theme-div" aria-hidden="true"><span>✦</span></div><div class="f-theme-word narnia-title">${lamp.themeWord}</div><div class="f-theme-div" aria-hidden="true"><span>✦</span></div>`;
      } else {
        themeEl.innerHTML = '';
      }
      themeEl.style.opacity = '0';
    } else if (seg.type === 'orbit') {
      bornDone = false;
      memItems = [];
      memLayer.innerHTML = '';
      audio.sfx('chime', seg.i);
      const photos = lamp.photos || [];
      const greetings = !photos.length ? (lamp.greetings || []) : [];
      if (photos.length) {
        memItems = photos.map((ph, j) => {
          const wrap = el('div', 'mem-orbit-wrap', `<div class="mem-glow"></div>${ph ? `<img class="mem-img" src="${base}${ph.src}" alt="" draggable="false">` : ''}`);
          wrap.style.opacity = '0';
          memLayer.appendChild(wrap);
          // Sida som fotot swishar förbi kameran på (växlar vänster/höger för äkta 3D-förbifärd)
          const exitDir = j % 2 === 0 ? -1 : 1;
          return { wrap, j, stagger: STAGGER_S, swishStagger: 0.18, puffed: false, swishPuffed: false, exitDir, lastX: 0, lastY: 0, lastSc: 1 };
        });
      } else if (greetings.length) {
        memItems = greetings.map((gr, j) => {
          const wrap = el('div', 'mem-orbit-wrap mem-greeting-wrap', `<div class="mem-glow"></div><div class="narnia-greeting-card"><div class="ng-text"></div><div class="ng-lang"></div></div>`);
          wrap.querySelector('.ng-text').textContent = gr.text || '';
          wrap.querySelector('.ng-lang').textContent = gr.lang ? `✦ ${gr.lang} ✦` : '';
          wrap.style.opacity = '0';
          memLayer.appendChild(wrap);
          const exitDir = j % 2 === 0 ? -1 : 1;
          return { wrap, j, stagger: 0.12, swishStagger: 0.09, puffed: false, swishPuffed: false, exitDir, lastX: 0, lastY: 0, lastSc: 1 };
        });
      }
      if (lamp.themeWord) {
        themeEl.innerHTML = `<div class="f-theme-div" aria-hidden="true"><span>✦</span></div><div class="f-theme-word narnia-title">${lamp.themeWord}</div><div class="f-theme-div" aria-hidden="true"><span>✦</span></div>`;
      }
    }
    // Obs: vid 'pass' behåller vi memItems i memLayer så de fortsätter swisha framåt förbi kameran!
  }

  function go(k) {
    if (k >= total) { finishFilm(); return; }
    idx = k; t = 0;
  }
  function finishFilm() { if (!alive) return; alive = false; sceneGift(); }

  $('.pp').addEventListener('click', () => { paused = !paused; $('.pp').textContent = paused ? '▶' : '⏸'; audio.sfx('tap'); });
  $('.nx').addEventListener('click', () => {
    audio.sfx('tap');
    const cur = tl[idx].i;
    let k = idx;
    while (k < total && tl[k].i === cur) k++;
    go(k);
  });

  function positionThemeWord(seg, op, lift = 0) {
    const f = flamePos(seg.i);
    const tx = Math.max(96, Math.min(innerWidth - 96, f.x));
    const ty = Math.max(74, f.y - Math.min(innerHeight * 0.20, 148) - lift);
    themeEl.style.left = tx.toFixed(1) + 'px';
    themeEl.style.top = ty.toFixed(1) + 'px';
    themeEl.style.opacity = op.toFixed(3);
  }

  const SWISH_TOTAL_S = SWISH_LEAD_S + PASS_S * 0.72;

  function poseOrbit(seg, now) {
    const f = flamePos(seg.i);
    const n = Math.max(1, memItems.length);
    const rx = Math.min(innerWidth * 0.34, 150);
    const ry = Math.min(innerHeight * 0.068, 44);
    const swishStart = ORBIT_S - SWISH_LEAD_S;
    if (!bornDone && t > 0.05) { bornDone = true; puff(seg.i, 36); }

    const rotProgress = (t / ORBIT_S) * Math.PI * 2 * ORBIT_TURNS;
    for (const item of memItems) {
      const localT = t - item.j * item.stagger;
      const em = localT > 0 ? ease(localT / EMERGE_S) : 0;
      if (em > 0.35 && !item.puffed) { item.puffed = true; puff(seg.i, 16); }

      const ang = (item.j / n) * Math.PI * 2 + rotProgress;
      const depth = Math.cos(ang);
      const baseX = f.x + rx * Math.sin(ang) * em;
      const baseY = f.y + (depth * ry - 16) * em;
      const depthScale = 0.70 + 0.36 * ((depth + 1) * 0.5);
      const baseSc = 0.08 + (depthScale - 0.08) * em;

      // Lugn, organisk kaskad i slutet av orbit: kommer emot kameran i äkta perspektiv & sveper förbi axeln
      const itemSwishStart = swishStart + item.j * item.swishStagger;
      const sw = t > itemSwishStart ? ease((t - itemSwishStart) / SWISH_TOTAL_S) : 0;
      if (sw > 0.08 && !item.swishPuffed) {
        item.swishPuffed = true;
        puff(seg.i, 14, { x: baseX, y: baseY });
      }
      const swPersp = Math.pow(sw, 1.15);
      const x = baseX + item.exitDir * (innerWidth * 0.92) * sw * sw;
      const y = baseY + (depth * 24 - 22) * sw;
      const sc = baseSc + (2.25 - baseSc) * swPersp;
      const rotY = item.exitDir * -24 * sw;
      const zIdx = sw > 0.05 ? 22 : (depth >= 0 ? Math.round(14 + depth * 6) : Math.round(4 + (depth + 1) * 3));
      const op = em * (depth >= 0 ? 1 : 0.78 + 0.22 * (depth + 1)) * (1 - clamp01((sw - 0.70) / 0.30));
      const br = depth >= 0 ? 1 : 0.74 + 0.26 * (depth + 1);

      if (sw > 0.06 && sw < 0.85 && Math.random() < 0.22) {
        dust.burst(x, y, 1, { min: 14, max: 62, size: 3, colors: ['#ffd27a', '#fff2b8'], g: -12 });
      }

      item.lastX = baseX;
      item.lastY = baseY;
      item.lastSc = baseSc;
      item.wrap.style.left = x.toFixed(1) + 'px';
      item.wrap.style.top = y.toFixed(1) + 'px';
      item.wrap.style.zIndex = String(zIdx);
      item.wrap.style.opacity = op.toFixed(3);
      item.wrap.style.filter = `brightness(${br.toFixed(2)})`;
      item.wrap.style.transform = `translate(-50%, -50%) perspective(720px) rotateY(${rotY.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    }
    const fadeOut = t > swishStart ? 1 - clamp01((t - swishStart) / SWISH_LEAD_S) : 1;
    positionThemeWord(seg, clamp01(t / 0.65) * fadeOut, 0);
    flameEl.style.opacity = String(0.55 + 0.45 * Math.sin(now / 180));
  }

  function posePassMemories() {
    for (const item of memItems) {
      const elapsedSinceSwish = SWISH_LEAD_S - item.j * item.swishStagger + t;
      const sw = ease(elapsedSinceSwish / SWISH_TOTAL_S);
      const swPersp = Math.pow(sw, 1.15);
      const x = item.lastX + item.exitDir * (innerWidth * 0.92) * sw * sw;
      const y = item.lastY - 22 * sw;
      const sc = item.lastSc + (2.25 - item.lastSc) * swPersp;
      const rotY = item.exitDir * -24 * sw;
      const op = 1 - clamp01((sw - 0.70) / 0.30);
      if (sw > 0.1 && sw < 0.85 && Math.random() < 0.24) {
        dust.burst(x, y, 1, { min: 14, max: 62, size: 3, colors: ['#ffd27a', '#fff2b8'], g: -12 });
      }
      item.wrap.style.left = x.toFixed(1) + 'px';
      item.wrap.style.top = y.toFixed(1) + 'px';
      item.wrap.style.zIndex = '22';
      item.wrap.style.opacity = op.toFixed(3);
      item.wrap.style.filter = 'brightness(1)';
      item.wrap.style.transform = `translate(-50%, -50%) perspective(720px) rotateY(${rotY.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    }
  }

  function frameTick(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const seg = tl[idx];
    const walking = seg.type !== 'orbit';
    if (!paused) {
      t += dt;
      if (walking) walkTime += dt;
    }
    if (t >= tl[idx].dur) { go(idx + 1); if (!alive) return; }
    if (built !== idx) enter(idx);
    const cur = tl[idx];

    // Subtil fotstegsgungning (~2 px) under vandring
    const bobY = cur.type !== 'orbit' ? Math.sin(walkTime * 4.8) * 2.0 : 0;
    const bobX = cur.type !== 'orbit' ? Math.cos(walkTime * 2.4) * 1.2 : 0;

    // Zoom-Through-etapper längs stigen (transform-origin: 50% 66%)
    if (cur.type === 'approach') {
      const u = ease(t / APPROACH_S);
      const forestScale = 1.0 + u * 0.55; // 1.0 -> 1.55
      const lampFade = ease((u - 0.25) / 0.60);
      const forestFade = u > 0.48 ? 1 - ease((u - 0.48) / 0.52) : 1;
      const lampScale = 0.96 + u * 0.12; // 0.96 -> 1.08
      bgForest.style.opacity = forestFade.toFixed(3);
      bgForest.style.transform = `translate(${bobX.toFixed(1)}px,${bobY.toFixed(1)}px) scale(${forestScale.toFixed(4)})`;
      bgLamp.style.opacity = lampFade.toFixed(3);
      bgLamp.style.transform = `translate(${bobX.toFixed(1)}px,${bobY.toFixed(1)}px) scale(${lampScale.toFixed(4)})`;
      flameEl.style.opacity = (0.35 * lampFade + 0.15 * Math.sin(now / 260) * lampFade).toFixed(3);
      // Temaordet glider högtidligt fram när kameran anländer till lyktan
      const themeReveal = ease((u - 0.55) / 0.45);
      positionThemeWord(cur, themeReveal, (1 - themeReveal) * 10);
    } else if (cur.type === 'orbit') {
      const u = ease(t / ORBIT_S);
      // Kameran börjar redan mjukt accelerera framåt under slutet av orbiten för sömlös övergång
      const swishLead = t > ORBIT_S - SWISH_LEAD_S ? ease((t - (ORBIT_S - SWISH_LEAD_S)) / SWISH_LEAD_S) : 0;
      const breathScale = 1.08 + u * 0.05 + swishLead * 0.14;
      bgForest.style.opacity = '0';
      bgLamp.style.opacity = '1';
      bgLamp.style.transform = `scale(${breathScale.toFixed(4)})`;
      poseOrbit(cur, now);
    } else if (cur.type === 'pass') {
      const u = ease(t / PASS_S);
      const sp = lampSpec(cur.i);
      const passScale = 1.27 + u * 0.98; // sömlös fortsättning från orbit -> 2.25
      const glideX = (-sp.side * 15 * u).toFixed(2); // +15% när vänster, -15% när höger
      const lampFade = u > 0.32 ? 1 - ease((u - 0.32) / 0.68) : 1;
      const nextForestFade = cur.i + 1 < lamps.length ? ease((u - 0.18) / 0.72) : 0;
      const nextForestScale = 0.94 + u * 0.06; // -> 1.00 vid nästa etapp
      bgLamp.style.opacity = lampFade.toFixed(3);
      bgLamp.style.transform = `translate(calc(${glideX}% + ${bobX.toFixed(1)}px),${bobY.toFixed(1)}px) scale(${passScale.toFixed(4)})`;
      bgForest.style.opacity = nextForestFade.toFixed(3);
      bgForest.style.transform = `translate(${bobX.toFixed(1)}px,${bobY.toFixed(1)}px) scale(${nextForestScale.toFixed(4)})`;
      flameEl.style.opacity = (0.4 * lampFade).toFixed(3);
      themeEl.style.opacity = '0';
      posePassMemories();
    }

    // Förgrundsgranar som passerar längs vänster/höger kant under vandring
    const firCy = cur.type !== 'orbit' ? (walkTime * 0.28) % 1 : 0.15;
    const firSpread = 10 + firCy * 110;
    const firOp = cur.type !== 'orbit' ? Math.sin(firCy * Math.PI) * 0.92 : 0.24;
    firL.style.opacity = firR.style.opacity = firOp.toFixed(3);
    firL.style.transform = `translate(${(-firSpread * 0.45).toFixed(1)}%, ${bobY.toFixed(1)}px) scale(${(0.95 + firCy * 0.65).toFixed(3)})`;
    firR.style.transform = `translate(${(firSpread * 0.45).toFixed(1)}%, ${bobY.toFixed(1)}px) scale(${(0.95 + firCy * 0.65).toFixed(3)})`;

    if (idx === 0 && t > 2.2) $('.f-intro').style.opacity = '0';
    else if (idx === 0) $('.f-intro').style.opacity = String(Math.min(1, t));

    g.clearRect(0, 0, cvEl.width, cvEl.height);
    snow.forEach((s, l) => s.draw(g, cvEl.width, cvEl.height, paused ? 0 : dt * (1 + l * 0.7), 0.01 + l * 0.01));
    // 3D-snöflingor som strömmar utåt från stigens försvinningspunkt (50%, 66%)
    const vx = cvEl.width * (VANISH_X / 100), vy = cvEl.height * (VANISH_Y / 100);
    const maxR = Math.hypot(cvEl.width, cvEl.height) * 0.65;
    const speed3d = cur.type !== 'orbit' ? 1.0 : 0.18;
    g.fillStyle = '#fff';
    for (const f of snow3d) {
      if (!paused) { f.d += dt * f.sp * speed3d; if (f.d > 1) { f.d -= 1; f.a = Math.random() * Math.PI * 2; } }
      const r = f.d * f.d * maxR;
      g.globalAlpha = Math.min(0.9, f.d * 0.95);
      g.beginPath();
      g.arc(vx + Math.cos(f.a) * r, vy + Math.sin(f.a) * r, 0.7 + f.d * 2.6, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    dust.update(g, paused ? 0 : dt);
    raf = requestAnimationFrame(frameTick);
  }
  raf = requestAnimationFrame(frameTick);
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- Scen 3
const SENT_KEY = () => 'jul-swish-sent:' + slug;
/** Förberedd, deduplicerad hook för Fas 3 (ntfy/Neon). webhookUrl tom = gör inget. */
export async function notifyGift() {
  if (localStorage.getItem(SENT_KEY())) return false;
  localStorage.setItem(SENT_KEY(), String(Date.now()));
  if (cfg.webhookUrl) {
    try { await fetch(cfg.webhookUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: slug, at: Date.now() }), keepalive: true }); } catch { /* tyst */ }
  }
  return true;
}

function sceneGift() {
  const root = el('div', 'scene');
  root.style.background = `#1a0f08 url(${assetUrl('greeting-card.webp')}) center/cover no-repeat`;
  root.classList.add('gift-scene');
  root.innerHTML = `<div class="gift-vignette"></div><canvas class="fill"></canvas><div class="seal"></div><div class="bottom" style="top:10%;bottom:auto"><h1 class="title narnia-title">${cfg.giftHeadline}</h1><div class="narnia-divider" aria-hidden="true"><span>✦</span></div><p class="sub narnia-sub">${cfg.giftSubtext}</p></div>
    <div class="bottom"><button class="btn narnia-btn gift"><span class="nb-inner">✦ Ta emot din Jul-Swish ✦</span></button></div>`;
  stage.appendChild(root);
  const cvEl = root.querySelector('canvas');
  const g = cvEl.getContext('2d');
  cvEl.width = innerWidth; cvEl.height = innerHeight;
  const parts = new Particles();
  let alive = true, raf, last = performance.now(), t = 0, escape = 0, used = false;
  let escapeActor = null;
  const loop = (n) => {
    if (!alive) return;
    const dt = Math.min(0.05, (n - last) / 1000); last = n; t += dt;
    g.clearRect(0, 0, cvEl.width, cvEl.height);
    if (Math.random() < dt * 20) parts.burst(cvEl.width / 2 + (Math.random() - 0.5) * 200, cvEl.height * 0.6, 1, { min: 10, max: 50, size: 3, colors: ['#ffd27a'], g: -40 });
    if (escape > 0) {
      escape += dt;
      const k = Math.min(1, escape / 1.4);
      const sx = cvEl.width / 2 + Math.sin(t * 7) * 22 * (1 - k);
      const sy = cvEl.height * 0.6 - k * cvEl.height * 0.24;
      if (escapeActor) {
        escapeActor.setPosition(sx, sy);
        if (Math.random() < dt * 14) escapeActor.spawnDust(1, 28);
      } else {
        drawSpiritArt(g, sx, sy, 60 + k * k * 220, t * 2, { pose: 'swish-spirit-laugh.webp', alpha: 1 - Math.max(0, k - 0.8) * 3 });
      }
    }
    parts.update(g, dt);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  root.querySelector('.gift').addEventListener('click', async (e) => {
    if (used) return;
    used = true;
    audio.sfx('tap');
    // iOS: gyro/kamera-behörighet måste begäras direkt i klicket
    const arStart = sensors.startAR();
    notifyGift();
    const b = e.currentTarget;
    b.style.animation = 'shk .5s infinite';
    root.querySelector('.seal').classList.add('crack'); // sigillet spräcks
    parts.burst(cvEl.width / 2, cvEl.height * 0.6, 80);
    audio.sfx('glitter');
    await sleep(900);
    audio.sfx('boom');
    b.remove();
    shake(root);
    escape = 0.001;
    audio.setMode('chase'); // jaktmusiken drar igång när anden rymmer
    escapeActor = createSpiritActor(root, { mood: 'laugh', audio, size: 120, className: 'spirit-escape' });
    escapeActor.setPosition(cvEl.width / 2, cvEl.height * 0.6);
    escapeActor.react('laugh');
    audio.playSpiritVoice?.('laugh');
    escapeActor.say('Haha! Den får du fånga själv — titta dig omkring i rummet!', { mood: 'laugh', voice: 'escape', audio, duration: 3000 });
    await sleep(3200);
    if (!alive) return;
    sceneAR(arStart);
  });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); escapeActor?.destroy(); root.remove(); } });
}

// ---------------------------------------------------------------- Scen 4/5
function sceneAR(arStart, opts = {}) {
  const freePlay = Boolean(opts.freePlay);
  const prev = current;
  const ar = mountAR(
    { audio, stage },
    {
      sensors,
      videoEl,
      arStart,
      freePlay,
      done: () => {
        audio.setMode('calm');
        sceneOS(freePlay ? { freePlay: true } : { fromBreach: true });
      },
      onBack: () => {
        audio.setMode('calm');
        sceneOS({ freePlay: true });
      },
    }
  );
  current = { destroy() { ar.destroy(); } };
  prev?.destroy?.();
}

function sceneOS(opts = {}) {
  const os = mountOS(
    { audio, stage },
    {
      onFinished: sceneFinal,
      fromBreach: Boolean(opts.fromBreach),
      freePlay: Boolean(opts.freePlay),
      onRestartStory: () => {
        audio.setMode('calm');
        audio.fullVolume();
        sceneDoor();
      },
      onStartAR: () => {
        const arStart = sensors.startAR();
        audio.setMode('chase');
        sceneAR(arStart, { freePlay: true });
      },
    }
  );
  show(os);
}

// ---------------------------------------------------------------- Scen 10 final
function sceneFinal() {
  const root = el('div', 'scene');
  root.style.background = 'radial-gradient(circle at 50% 40%,#10502e,#031a0e 75%)';
  root.innerHTML = `<canvas class="fill"></canvas><div class="bottom" style="top:20%;bottom:auto"><div style="font-size:70px">💚</div><h1 class="title narnia-title">${cfg.winHeadline}</h1><div class="narnia-divider" aria-hidden="true"><span>✦</span></div><p class="sub narnia-sub" style="font-size:20px">${cfg.winMessage}</p></div>
    <div class="bottom"><button class="btn green again">Spela igen</button></div>`;
  stage.appendChild(root);
  const cvEl = root.querySelector('canvas');
  const g = cvEl.getContext('2d');
  cvEl.width = innerWidth; cvEl.height = innerHeight;
  const parts = new Particles();
  let alive = true, raf, last = performance.now(), nextBurst = 0;
  audio.setMode('calm');
  audio.fullVolume();
  audio.sfx('fanfare');
  const loop = (n) => {
    if (!alive) return;
    const dt = Math.min(0.05, (n - last) / 1000); last = n; nextBurst -= dt;
    g.clearRect(0, 0, cvEl.width, cvEl.height);
    if (nextBurst <= 0) { parts.burst(Math.random() * cvEl.width, cvEl.height * 0.2, 60, { up: 200, size: 7, g: 400 }); nextBurst = 0.7; }
    parts.update(g, dt);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  root.querySelector('.again').addEventListener('click', () => {
    audio.setMode('calm');
    audio.fullVolume();
    sceneOS({ freePlay: true });
  });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- start
async function boot() {
  const rawTo = new URLSearchParams(location.search).get('to');
  const to = rawTo ? rawTo.trim().toLowerCase() : '';
  if (!RECIPIENTS.includes(to)) { chooser(); return; }
  slug = to;
  ['narnia-gate', 'narnia-forest', 'narnia-forest-lamp-left', 'narnia-forest-lamp-right', 'greeting-card', 'swish-spirit'].forEach((n) => img(n + '.webp'));
  preloadSpiritPoses();
  base = `recipients/${slug}/`;
  try {
    cfg = await (await fetch(base + 'config.json')).json();
  } catch {
    stage.innerHTML = '<p class="sub" style="padding:40px">Kunde inte ladda kortet. Försök igen.</p>';
    return;
  }
  sceneDoor();
}
boot();
