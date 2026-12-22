/**
 * Julkortet — ORDER #005 (Fas 2). Scenhanterare för alla 10 scener.
 * ?to=simon | ?to=mathilda  (saknas parametern visas en enkel väljare)
 */
import { SensorController } from '../ar-test/sensors.js';
import { AudioDirector } from './audio.js';
import { el, fullCanvas, drawSpirit, Particles, Snow, shake, sleep } from './util.js';
import { mountAR } from './scenes/ar.js';
import { mountOS } from './scenes/os.js';

const RECIPIENTS = ['simon', 'mathilda'];
const stage = document.getElementById('stage');
const videoEl = document.getElementById('cam');
const soundBtn = document.getElementById('soundBtn');
const audio = new AudioDirector(new URL('./assets/memories-audio.mp3', import.meta.url).href);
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
function sceneDoor() {
  const root = el('div', 'scene door-scene');
  root.innerHTML = `<canvas class="fill"></canvas>
    <div class="door-wrap"><div class="door-glow"></div><div class="door-frame"><div class="leaf l"></div><div class="leaf r"></div></div><div class="snowcap"></div></div>
    <div class="bottom" style="top:6%;bottom:auto"><h1 class="title">${cfg.doorGreeting}</h1></div>
    <div class="bottom"><p class="sub tap-hint">Tryck på dörren ✨</p></div>`;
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
    root.querySelector('.door-wrap').classList.add('opened');
    audio.sfx('door');
    audio.setMode('calm');
    await sleep(2200);
    if (alive) sceneForest();
  });
  show({ destroy() { alive = false; cancelAnimationFrame(raf); root.remove(); } });
}

// ---------------------------------------------------------------- Scen 2
function sceneForest() {
  const root = el('div', 'scene');
  const cv = fullCanvas(root);
  root.insertAdjacentHTML('beforeend', `<div class="bottom"><p class="sub fi">${cfg.forestIntro}</p><button class="btn go">Gå vidare ➜</button></div>`);
  stage.appendChild(root);
  const snow = [new Snow(50), new Snow(40), new Snow(30)];
  const trees = Array.from({ length: 40 }, (_, i) => ({ x: i * 90 + (i * 37) % 50, h: 120 + (i * 53) % 160, l: i % 3 }));
  let idx = 0, camX = 0, raf, last = performance.now(), alive = true, t = 0, opened = new Set(), card = null;
  const spacing = () => cv.w * 0.95;
  const lampX = (i) => cv.w * 0.5 + i * spacing();
  const btn = root.querySelector('.go');
  const update = () => { btn.textContent = idx >= 2 ? 'Fortsätt till julhälsningen ➜' : 'Gå vidare ➜'; };
  btn.addEventListener('click', () => {
    if (card) return;
    audio.sfx('step');
    if (idx >= 2) { alive = false; sceneGift(); return; }
    idx++; update();
  });

  function openLamp(i) {
    const lamp = cfg.lamps[i];
    audio.memoriesIn(); audio.sfx('chime', i);
    let pi = 0;
    card = el('div', 'card');
    const draw = () => {
      const p = lamp.photos[pi];
      card.innerHTML = `<h2>${lamp.title}</h2>
        ${p ? `<div class="polaroid"><img src="${base}${p.src}" alt=""><div class="cap">${p.caption || ''}</div></div>` : ''}
        <p>${lamp.text}</p>
        <div class="row">${lamp.photos.length > 1 ? '<button class="btn small pv">◀</button><span>' + (pi + 1) + '/' + lamp.photos.length + '</span><button class="btn small nx">▶</button>' : ''}</div>
        <button class="btn cl">Stäng</button>`;
      card.querySelector('.pv')?.addEventListener('click', () => { pi = (pi + lamp.photos.length - 1) % lamp.photos.length; audio.sfx('tap'); draw(); });
      card.querySelector('.nx')?.addEventListener('click', () => { pi = (pi + 1) % lamp.photos.length; audio.sfx('tap'); draw(); });
      card.querySelector('.cl').addEventListener('click', () => { card.remove(); card = null; audio.memoriesOut(); opened.add(i); });
    };
    draw();
    root.appendChild(card);
  }

  cv.c.addEventListener('pointerdown', (e) => {
    if (card) return;
    for (let i = 0; i <= idx; i++) {
      const x = lampX(i) - camX;
      if (Math.abs(e.clientX - x) < 60 && e.clientY > cv.h * 0.2 && e.clientY < cv.h * 0.72) { openLamp(i); return; }
    }
  });

  const loop = (n) => {
    if (!alive) return;
    const dt = Math.min(0.05, (n - last) / 1000); last = n; t += dt;
    camX += (idx * spacing() - camX) * Math.min(1, dt * 3);
    const { g, w, h } = cv;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#040a1e'); sky.addColorStop(0.7, '#12254f'); sky.addColorStop(1, '#2a3f73');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const horizon = h * 0.68;
    for (let l = 0; l < 3; l++) {
      const par = 0.25 + l * 0.3;
      g.fillStyle = ['#0a1630', '#0d1f3f', '#122a52'][l];
      for (const tr of trees) {
        if (tr.l !== l) continue;
        const x = ((tr.x * (1 + l * 0.2) - camX * par) % (w + 400) + (w + 400)) % (w + 400) - 100;
        const th = tr.h * (0.7 + l * 0.35);
        g.beginPath(); g.moveTo(x, horizon + l * 12); g.lineTo(x - th * 0.28, horizon + l * 12); g.lineTo(x, horizon + l * 12 - th); g.lineTo(x + th * 0.28, horizon + l * 12); g.fill();
      }
      snow[l].draw(g, w, h, dt, 0.01);
    }
    g.fillStyle = '#dfe9ff'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, horizon + 22); g.quadraticCurveTo(w / 2, horizon - 6, w, horizon + 22); g.lineTo(w, h); g.fill();
    g.fillStyle = '#b9c8ec'; g.beginPath(); g.moveTo(w * 0.35, h); g.lineTo(w * 0.47, horizon + 20); g.lineTo(w * 0.53, horizon + 20); g.lineTo(w * 0.65, h); g.fill();
    for (let i = 0; i < 3; i++) {
      const x = lampX(i) - camX;
      if (x < -150 || x > w + 150) continue;
      const lit = i <= idx;
      const top = h * 0.32;
      if (lit) {
        const gl = g.createRadialGradient(x, top, 4, x, top, 150);
        gl.addColorStop(0, '#ffd27acc'); gl.addColorStop(1, '#ffd27a00');
        g.fillStyle = gl; g.fillRect(x - 160, top - 160, 320, 320);
      }
      g.fillStyle = '#1a1a22'; g.fillRect(x - 4, top, 8, horizon - top + 40);
      g.fillRect(x - 16, top - 4, 32, 6);
      g.fillStyle = lit ? '#ffe9a8' : '#555'; g.fillRect(x - 11, top - 34, 22, 30);
      g.fillStyle = '#1a1a22'; g.beginPath(); g.moveTo(x - 15, top - 34); g.lineTo(x, top - 48); g.lineTo(x + 15, top - 34); g.fill();
      if (lit && !opened.has(i)) { g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.textAlign = 'center'; g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 4); g.fillText('tryck på lyktan', x, top - 62); g.globalAlpha = 1; }
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  show({ destroy() { alive = false; cancelAnimationFrame(raf); cv.destroy(); root.remove(); audio.memoriesOut(); } });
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
  root.style.background = 'radial-gradient(circle at 50% 45%,#5a3a10,#1a0f08 70%)';
  root.innerHTML = `<canvas class="fill"></canvas><div class="bottom" style="top:18%;bottom:auto"><h1 class="title" style="color:var(--gold)">${cfg.giftHeadline}</h1><p class="sub">${cfg.giftSubtext}</p></div>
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
    if (Math.random() < dt * 20) parts.burst(cvEl.width / 2 + (Math.random() - 0.5) * 200, cvEl.height * 0.72, 1, { min: 10, max: 50, size: 3, colors: ['#ffd27a'], g: -40 });
    if (escape > 0) {
      escape += dt;
      const k = Math.min(1, escape / 1.4);
      drawSpirit(g, cvEl.width / 2, cvEl.height * 0.78 - k * cvEl.height * 0.45, 30 + k * k * 170, t * 2, { alpha: 1 - Math.max(0, k - 0.8) * 3 });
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
    parts.burst(cvEl.width / 2, cvEl.height * 0.8, 80);
    audio.sfx('glitter');
    await sleep(900);
    audio.sfx('boom');
    b.remove();
    shake(root);
    escape = 0.001;
    const bub = el('div', 'bubble', 'Haha! Den får du fånga själv — titta dig omkring i rummet!');
    root.appendChild(bub);
    audio.setMode('chase');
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
