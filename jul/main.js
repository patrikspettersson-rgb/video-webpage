/**
 * Julkortet — ORDER #005 (Fas 2). Scenhanterare för alla 10 scener.
 * ?to=simon | ?to=mathilda  (saknas parametern visas en enkel väljare)
 */
import { SensorController } from '../ar-test/sensors.js';
import { AudioDirector } from './audio.js';
import { el, drawSpiritArt, Particles, Snow, shake, sleep, assetUrl, img } from './util.js';
import { mountAR } from './scenes/ar.js';
import { mountOS } from './scenes/os.js';

const RECIPIENTS = ['simon', 'mathilda'];
const stage = document.getElementById('stage');
const videoEl = document.getElementById('cam');
const soundBtn = document.getElementById('soundBtn');
const audio = new AudioDirector(assetUrl('memories-audio.mp3'));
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
    <div class="bottom" style="top:6%;bottom:auto"><h1 class="title">${cfg.doorGreeting}</h1></div>
    <div class="bottom"><p class="sub tap-hint">Tryck för att öppna porten ✨</p></div>`;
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
 * Automatisk filmfärd: kameran glider djupare in i skogen mot 3 gatlyktor. Vid varje lykta snurrar
 * mottagarens minnen upp ur ljuset (≈3,8 s/bild) — helt utan klick. Små kontroller: Pausa/Spela + Hoppa.
 */
const TRAVEL_S = 3.4, PHOTO_S = 3.8, DUST_S = 1.1;
export function buildTimeline(lamps) {
  const tl = [];
  lamps.forEach((lamp, i) => {
    tl.push({ type: 'travel', i, dur: TRAVEL_S });
    const n = Math.max(1, lamp.photos.length);
    for (let p = 0; p < n; p++) tl.push({ type: 'photo', i, p, dur: PHOTO_S });
    tl.push({ type: 'dust', i, dur: DUST_S });
  });
  return tl;
}

function sceneForest() {
  const root = el('div', 'scene forest');
  const lamps = cfg.lamps;
  root.innerHTML = `<div class="f-bg" style="background-image:url(${assetUrl('narnia-forest.webp')})"></div>
    <div class="f-fir l"></div><div class="f-fir r"></div>
    <div class="f-cone"></div>
    <img class="f-lamp" alt="" src="${assetUrl('narnia-lamp.webp')}">
    <canvas class="fill" style="pointer-events:none"></canvas>
    <div class="f-frame" hidden></div>
    <div class="f-ctl"><button class="pp" aria-label="Pausa">⏸</button><button class="nx" aria-label="Hoppa till nästa">⏭</button></div>
    <div class="f-intro"><p class="sub">${cfg.forestIntro}</p></div>`;
  stage.appendChild(root);
  const $ = (q) => root.querySelector(q);
  const bg = $('.f-bg'), lampEl = $('.f-lamp'), cone = $('.f-cone'), frame = $('.f-frame');
  const firL = $('.f-fir.l'), firR = $('.f-fir.r');
  const cvEl = $('canvas'), g = cvEl.getContext('2d');
  const fit = () => { cvEl.width = innerWidth; cvEl.height = innerHeight; };
  fit();
  const snow = [new Snow(60), new Snow(40), new Snow(25)];
  const dust = new Particles();
  const tl = buildTimeline(lamps);
  const total = tl.length;
  let idx = 0, t = 0, paused = false, alive = true, raf = 0, last = performance.now(), built = -1, dusted = false;
  const side = (i) => [-0.2, 0.2, 0][i % 3];

  function enter(k) {
    built = k;
    dusted = false;
    const seg = tl[k];
    if (seg.type === 'travel') { frame.hidden = true; frame.innerHTML = ''; audio.memoriesOut(); }
    if (seg.type === 'photo') {
      const lamp = lamps[seg.i];
      if (seg.p === 0) { audio.memoriesIn(); audio.sfx('chime', seg.i); }
      const ph = lamp.photos[seg.p];
      frame.hidden = false;
      frame.className = 'f-frame spin';
      frame.innerHTML = `<h2>${lamp.title}</h2>${ph ? `<div class="polaroid"><img src="${base}${ph.src}" alt=""><div class="cap">${ph.caption || ''}</div></div>` : ''}<p>${lamp.text}</p>`;
    }
    if (seg.type === 'dust') {
      frame.classList.add('dissolve');
      audio.memoriesOut();
      audio.sfx('glitter');
      const r = frame.getBoundingClientRect();
      dust.burst(r.left + r.width / 2, r.top + r.height / 2, 90, { min: 20, max: 160, size: 4, colors: ['#ffd27a', '#fff2b8', '#fff'], g: -30 });
    }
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

  const ease = (x) => x * x * (3 - 2 * x);
  function frameTick(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) t += dt;
    if (t >= tl[idx].dur) { go(idx + 1); if (!alive) return; }
    if (built !== idx) enter(idx);
    const seg = tl[idx];
    // Kamerans djup (0..1 över hela filmen)
    let within = 0;
    if (seg.type === 'travel') within = ease(Math.min(1, t / seg.dur)) ;
    else within = 1;
    const depth = (seg.i + (seg.type === 'travel' ? within * 0.9 : 0.9 + (seg.type === 'dust' ? ease(t / seg.dur) * 0.1 : 0))) / lamps.length;
    bg.style.transform = `scale(${1.06 + depth * 0.55}) translateY(${-depth * 3}%)`;
    const spread = 100 * (0.2 + depth * 0.9);
    firL.style.transform = `translateX(${-spread * 0.35}%) scale(${1 + depth * 0.5})`;
    firR.style.transform = `translateX(${spread * 0.35}%) scale(${1 + depth * 0.5})`;
    // Lyktan glider närmare i perspektiv under resan och ligger kvar medan minnena visas
    let lk = 0.14;
    if (seg.type === 'travel') lk = 0.14 + within * 0.86;
    else if (seg.type === 'photo') lk = 1;
    else lk = 1 + ease(t / seg.dur) * 0.9;
    const lx = side(seg.i) * 100;
    lampEl.style.opacity = seg.type === 'dust' ? String(1 - ease(t / seg.dur)) : String(Math.min(1, 0.25 + lk));
    lampEl.style.transform = `translate(calc(-50% + ${lx * (seg.type === 'dust' ? 1 + t : 1)}%), 0) scale(${lk})`;
    const lit = seg.type === 'photo' ? 1 : seg.type === 'travel' ? within : 1 - ease(t / seg.dur);
    cone.style.opacity = String(lit * 0.9);
    cone.style.left = `${50 + side(seg.i) * 100 * 0.5}%`;
    // Foto/text-ram (CSS-animation sköter 3D-snurr in; dissolve-klass tonar ut)
    frame.style.animationPlayState = paused ? 'paused' : 'running';
    if (idx === 0 && t > 2.2) $('.f-intro').style.opacity = '0';
    else if (idx === 0) $('.f-intro').style.opacity = String(Math.min(1, t));
    g.clearRect(0, 0, cvEl.width, cvEl.height);
    snow.forEach((s, l) => s.draw(g, cvEl.width, cvEl.height, paused ? 0 : dt * (1 + l * 0.8), 0.01 + l * 0.01));
    dust.update(g, paused ? 0 : dt);
    raf = requestAnimationFrame(frameTick);
  }
  raf = requestAnimationFrame(frameTick);
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); audio.memoriesOut(); } });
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
  root.innerHTML = `<div class="gift-vignette"></div><canvas class="fill"></canvas><div class="seal"></div><div class="bottom" style="top:10%;bottom:auto"><h1 class="title" style="color:var(--gold)">${cfg.giftHeadline}</h1><p class="sub">${cfg.giftSubtext}</p></div>
    <div class="bottom"><button class="btn gift">🎁 Ta emot din jul-Swish</button></div>`;
  stage.appendChild(root);
  const cvEl = root.querySelector('canvas');
  const g = cvEl.getContext('2d');
  cvEl.width = innerWidth; cvEl.height = innerHeight;
  const parts = new Particles();
  let alive = true, raf, last = performance.now(), t = 0, escape = 0, used = false;
  const loop = (n) => {
    if (!alive) return;
    const dt = Math.min(0.05, (n - last) / 1000); last = n; t += dt;
    g.clearRect(0, 0, cvEl.width, cvEl.height);
    if (Math.random() < dt * 20) parts.burst(cvEl.width / 2 + (Math.random() - 0.5) * 200, cvEl.height * 0.6, 1, { min: 10, max: 50, size: 3, colors: ['#ffd27a'], g: -40 });
    if (escape > 0) {
      escape += dt;
      const k = Math.min(1, escape / 1.4);
      drawSpiritArt(g, cvEl.width / 2, cvEl.height * 0.6 - k * cvEl.height * 0.2, 60 + k * k * 260, t * 2, { alpha: 1 - Math.max(0, k - 0.8) * 3 });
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
    const bub = el('div', 'bubble', 'Haha! Den får du fånga själv — titta dig omkring i rummet!');
    root.appendChild(bub);
    await sleep(3200);
    if (!alive) return;
    sceneAR(arStart);
  });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- Scen 4/5
function sceneAR(arStart) {
  const prev = current;
  const ar = mountAR({ audio, stage }, { sensors, videoEl, arStart, done: () => sceneOS() });
  current = { destroy() { ar.destroy(); } };
  prev?.destroy?.();
}

function sceneOS() {
  const os = mountOS({ audio, stage }, { onFinished: sceneFinal });
  show(os);
}

// ---------------------------------------------------------------- Scen 10 final
function sceneFinal() {
  const root = el('div', 'scene');
  root.style.background = 'radial-gradient(circle at 50% 40%,#10502e,#031a0e 75%)';
  root.innerHTML = `<canvas class="fill"></canvas><div class="bottom" style="top:20%;bottom:auto"><div style="font-size:70px">💚</div><h1 class="title" style="color:var(--gold)">${cfg.winHeadline}</h1><p class="sub" style="font-size:19px">${cfg.winMessage}</p></div>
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
  root.querySelector('.again').addEventListener('click', () => { audio.setMode('calm'); sceneForest(); });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- start
async function boot() {
  const to = new URLSearchParams(location.search).get('to');
  if (!RECIPIENTS.includes(to)) { chooser(); return; }
  slug = to;
  ['narnia-gate', 'narnia-forest', 'narnia-lamp', 'greeting-card', 'swish-spirit'].forEach((n) => img(n + '.webp'));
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
