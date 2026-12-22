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
 * ORDER #007: sömlös framåtfärd längs skogsstigen (narnia-forest.webp) -> korsfadning (~1,2 s) till en
 * jordad glänta (narnia-glade-lamp.webp) där gatlyktan står fast i snön -> minnen föds ur lyktans låga,
 * gör ett helt varv, hålls och försvinner in i lågan igen -> korsfadning tillbaka till skogen och vidare.
 * Ingen fristående lyktstolpe-overlay finns längre. Helt automatiskt; Pausa/Hoppa-knappar i hörnet.
 */
const TRAVEL_S = 3.4, ARRIVE_S = 1.4, OUT_S = 0.9, HOLD_S = 3.5, IN_S = 0.8, GAP_S = 0.3, LEAVE_S = 1.3, FADE_S = 1.2;
const PHOTO_S = OUT_S + HOLD_S + IN_S + GAP_S;
const LAMP_FLAME = { left: 39, top: 36 }; // lyktglaset i narnia-glade-lamp.webp (procent)
export function buildTimeline(lamps) {
  const tl = [];
  lamps.forEach((lamp, i) => {
    tl.push({ type: 'travel', i, dur: TRAVEL_S });
    tl.push({ type: 'arrive', i, dur: ARRIVE_S });
    const n = Math.max(1, lamp.photos.length);
    for (let p = 0; p < n; p++) tl.push({ type: 'photo', i, p, dur: PHOTO_S });
    tl.push({ type: 'leave', i, dur: LEAVE_S });
  });
  return tl;
}

function sceneForest() {
  const root = el('div', 'scene forest');
  const lamps = cfg.lamps;
  root.innerHTML = `<div class="f-bg" style="background-image:url(${assetUrl('narnia-forest.webp')})"></div>
    <div class="f-glade" style="background-image:url(${assetUrl('narnia-glade-lamp.webp')})"><div class="f-flame" style="left:${LAMP_FLAME.left}%;top:${LAMP_FLAME.top}%"></div></div>
    <div class="f-fir l"></div><div class="f-fir r"></div>
    <canvas class="fill" style="pointer-events:none"></canvas>
    <div class="f-frame" hidden></div>
    <div class="f-ctl"><button class="pp" aria-label="Pausa">⏸</button><button class="nx" aria-label="Hoppa till nästa">⏭</button></div>
    <div class="f-intro"><p class="sub">${cfg.forestIntro}</p></div>`;
  stage.appendChild(root);
  const $ = (q) => root.querySelector(q);
  const bg = $('.f-bg'), glade = $('.f-glade'), flame = $('.f-flame'), frame = $('.f-frame');
  const firL = $('.f-fir.l'), firR = $('.f-fir.r');
  const cvEl = $('canvas'), g = cvEl.getContext('2d');
  const fit = () => { cvEl.width = innerWidth; cvEl.height = innerHeight; };
  fit();
  const snow = [new Snow(60), new Snow(40), new Snow(25)];
  const dust = new Particles();
  const tl = buildTimeline(lamps);
  const total = tl.length;
  let idx = 0, t = 0, paused = false, alive = true, raf = 0, last = performance.now(), built = -1;
  let gOp = 0, gZoom = 0, wrap = null, slot = null, txt = null, puffedOut = false, puffedIn = false, born = false;
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const flamePos = () => { const r = flame.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const puff = (n) => { const f = flamePos(); dust.burst(f.x, f.y, n, { min: 20, max: 150, size: 4, colors: ['#ffd27a', '#fff2b8', '#fff'], g: -30 }); };

  function enter(k) {
    built = k;
    puffedOut = puffedIn = born = false;
    wrap = slot = txt = null;
    const seg = tl[k];
    frame.hidden = seg.type !== 'photo';
    frame.innerHTML = '';
    if (seg.type === 'arrive') audio.sfx('chime', seg.i);
    if (seg.type === 'photo') {
      const lamp = lamps[seg.i];
      const ph = lamp.photos[seg.p];
      frame.className = 'f-frame';
      frame.innerHTML = `<div class="mem-slot"><div class="mem-wrap"><div class="mem-glow"></div>${ph ? `<img class="mem-img" src="${base}${ph.src}" alt="">` : ''}</div></div>
        <div class="mem-txt"><h2>${lamp.title}</h2>${ph && ph.caption ? `<div class="cap">${ph.caption}</div>` : ''}<p>${lamp.text}</p></div>`;
      slot = frame.querySelector('.mem-slot'); wrap = frame.querySelector('.mem-wrap'); txt = frame.querySelector('.mem-txt');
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

  /** Fotominnets pose (0..1 = ut ur lågan, hold, in i lågan). Allt styrs av tiden t så Pausa fungerar. */
  function poseMemory() {
    if (!wrap) return;
    const f = flamePos(), sr = slot.getBoundingClientRect();
    const dx = f.x - (sr.left + sr.width / 2), dy = f.y - (sr.top + sr.height / 2);
    let k = 1, rot = 0, op = 1, flo = 0;
    const tin = t - (OUT_S + HOLD_S);
    if (t < OUT_S) { k = ease(t / OUT_S); op = clamp01(t / (OUT_S * 0.4)); rot = k * 360; }
    else if (tin <= 0) { flo = Math.sin((t - OUT_S) * 1.6); }
    else { const u = ease(tin / IN_S); k = 1 - u; op = 1 - u * u; rot = -u * 360; }
    if (t >= OUT_S && !puffedOut) { puffedOut = true; puff(40); }
    if (tin > IN_S * 0.8 && !puffedIn) { puffedIn = true; puff(60); }
    if (!born) { born = true; puff(30); }
    const m = 1 - k; // 0 = hel bild på plats, 1 = vid lågan
    const sc = 0.06 + 0.94 * k;
    wrap.style.opacity = String(op);
    wrap.style.transform = `translate(${dx * m}px,${dy * m + flo * 6}px) scale(${sc}) rotate(${rot}deg) rotateY(${Math.sin(k * Math.PI) * 24}deg)`;
    const txtOp = clamp01((t - OUT_S * 0.7) / 0.6) * (tin > 0 ? 1 - ease(tin / (IN_S * 0.6)) : 1);
    txt.style.opacity = String(txtOp);
  }

  function frameTick(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) t += dt;
    if (t >= tl[idx].dur) { go(idx + 1); if (!alive) return; }
    if (built !== idx) enter(idx);
    const seg = tl[idx];
    // Skogsfärd: kameran glider kontinuerligt framåt (0..1 över hela filmen)
    const within = seg.type === 'travel' ? ease(t / seg.dur) : 1;
    const depth = (seg.i + (seg.type === 'travel' ? within * 0.9 : 0.9 + (seg.type === 'leave' ? ease(t / seg.dur) * 0.1 : 0))) / lamps.length;
    bg.style.transform = `scale(${1.06 + depth * 0.55}) translateY(${-depth * 3}%)`;
    const spread = 100 * (0.2 + depth * 0.9);
    const inGlade = seg.type === 'arrive' || seg.type === 'photo';
    firL.style.transform = `translateX(${-spread * 0.35}%) scale(${1 + depth * 0.5})`;
    firR.style.transform = `translateX(${spread * 0.35}%) scale(${1 + depth * 0.5})`;
    // Korsfadning skog <-> glänta (~1,2 s) med fortsatt mjuk framåt-zoom i gläntan
    if (!paused) {
      gOp = clamp01(gOp + (inGlade ? 1 : -1) * dt / FADE_S);
      if (gOp > 0) gZoom = Math.min(1, gZoom + dt / 13); else gZoom = 0;
    }
    glade.style.opacity = String(ease(gOp));
    glade.style.transform = `scale(${1.02 + gZoom * 0.2})`;
    const fo = String(1 - ease(gOp) * 0.65);
    firL.style.opacity = firR.style.opacity = fo;
    // Gyllene ljuspuls i lyktglaset medan ett minne föds/återvänder
    let pulse = 0.35 + 0.1 * Math.sin(now / 300);
    if (seg.type === 'photo') {
      if (t < OUT_S) pulse = 1 - ease(t / OUT_S) * 0.4;
      else if (t > OUT_S + HOLD_S) pulse = 0.6 + 0.4 * Math.sin(clamp01((t - OUT_S - HOLD_S) / IN_S) * Math.PI);
      else pulse = 0.6;
    }
    flame.style.opacity = String(pulse * ease(gOp));
    if (seg.type === 'photo') poseMemory();
    if (idx === 0 && t > 2.2) $('.f-intro').style.opacity = '0';
    else if (idx === 0) $('.f-intro').style.opacity = String(Math.min(1, t));
    frame.style.animationPlayState = paused ? 'paused' : 'running';
    g.clearRect(0, 0, cvEl.width, cvEl.height);
    snow.forEach((s, l) => s.draw(g, cvEl.width, cvEl.height, paused ? 0 : dt * (1 + l * 0.8), 0.01 + l * 0.01));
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
  ['narnia-gate', 'narnia-forest', 'narnia-glade-lamp', 'greeting-card', 'swish-spirit'].forEach((n) => img(n + '.webp'));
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
