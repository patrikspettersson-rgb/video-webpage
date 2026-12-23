/** Scen 4 — Akt 1: AR-jakten i rummet (5 glöggpilsträffar) + 4.1 Ansiktszoom. */
import { shortestAngleDiff } from '../../ar-test/sensors.js';
import { el, fullCanvas, drawSpiritArt, Particles, Snow, shake, clamp, rand } from '../util.js';
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';

const FOV_X = 64;
const LINES = ['Ajaj! Sikta bättre!', 'Hallå, jag är INTE Swish-anden!', 'Glögg i ögat! Leta rätt på anden istället!'];

/** Lättviktig, helt tyst ansiktsdetektor (FaceDetector API eller MediaPipe via CDN). */
function createFaceDetector() {
  const det = { ready: false, detect: async () => [] };
  (async () => {
    try {
      if ('FaceDetector' in window) {
        const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 4 });
        det.detect = async (cv) => (await fd.detect(cv)).map((f) => f.boundingBox);
        det.ready = true;
        return;
      }
      const mp = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
      const fs = await mp.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
      const d = await mp.FaceDetector.createFromOptions(fs, {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite' },
        runningMode: 'IMAGE',
      });
      det.detect = async (cv) => d.detect(cv).detections.map((x) => x.boundingBox).filter(Boolean).map((b) => ({ x: b.originX, y: b.originY, width: b.width, height: b.height }));
      det.ready = true;
    } catch { /* tyst fallback */ }
  })();
  return det;
}

export function mountAR(ctx, { sensors, videoEl, arStart, done }) {
  const root = el('div', 'scene');
  const cv = fullCanvas(root);
  const hud = el('div', 'hud', '<span class="hc">Träff 0/5</span>');
  const hint = el('div', 'sub', 'Tryck direkt på anden för att skjuta en glöggpil! 🍷');
  hint.style.cssText = 'position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 24px);margin:auto;text-align:center';
  root.append(hud, hint);
  ctx.stage.appendChild(root);

  preloadSpiritPoses();
  const parts = new Particles();
  const snow = new Snow(40);
  const detector = createFaceDetector();
  const sp = { yaw: 0, pitch: 5, ty: 40, tp: 5, t: 0, hit: 0, dizzy: 0, hitCooldown: 0, squash: 0 };
  const darts = [];
  let hits = 0, freeze = null, bubble = null, ended = false, last = performance.now(), raf = 0, lineIdx = 0, started = false;
  let frozenCv = null;

  arStart.then(() => {
    started = true;
    if (sensors.mode === 'ar' && sensors.hasCamera) videoEl.classList.add('active');
    sensors.recenter();
  });
  arStart.catch(() => { started = true; });

  const ppd = () => cv.w / FOV_X;
  const project = (yaw, pitch) => {
    const dx = shortestAngleDiff(sensors.yaw, yaw), dy = pitch - sensors.pitch;
    return { x: cv.w / 2 + dx * ppd(), y: cv.h * 0.46 - dy * ppd(), dx, dy };
  };
  const isCam = () => sensors.mode === 'ar' && sensors.hasCamera;

  function relocate() {
    const away = (sensors.yaw + (Math.random() < 0.5 ? -1 : 1) * rand(65, 110) + 360) % 360;
    sp.ty = away; sp.tp = rand(-10, 22);
  }

  function say(text, ms) {
    bubble?.remove();
    bubble = el('div', 'bubble', text);
    root.appendChild(bubble);
    setTimeout(() => { bubble?.remove(); bubble = null; }, ms);
  }

  async function personCheck(px, py) {
    if (!detector.ready || !isCam() || !videoEl.videoWidth) return;
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    const sc = 320 / vw;
    const snap = document.createElement('canvas');
    snap.width = 320; snap.height = Math.round(vh * sc);
    snap.getContext('2d').drawImage(videoEl, 0, 0, snap.width, snap.height);
    // skärm -> video (object-fit: cover)
    const cover = Math.max(cv.w / vw, cv.h / vh);
    const ox = (vw * cover - cv.w) / 2, oy = (vh * cover - cv.h) / 2;
    const vx = ((px + ox) / cover) * sc, vy = ((py + oy) / cover) * sc;
    let faces = [];
    try { faces = await detector.detect(snap); } catch { return; }
    const f = faces.find((b) => vx > b.x - b.width * 0.6 && vx < b.x + b.width * 1.6 && vy > b.y - b.height * 0.6 && vy < b.y + b.height * 3.2);
    if (!f) return;
    // frys bildruta + mjuk zoom mot ansiktet
    const full = document.createElement('canvas');
    full.width = cv.w; full.height = cv.h;
    full.className = 'fill';
    const g = full.getContext('2d');
    g.drawImage(videoEl, -ox, -oy, vw * cover, vh * cover);
    const fx = ((f.x + f.width / 2) / sc) * cover - ox, fy = ((f.y + f.height / 2) / sc) * cover - oy;
    full.style.cssText = `transform-origin:${fx}px ${fy}px;transition:transform 1.4s ease-out;z-index:5`;
    root.insertBefore(full, hud);
    frozenCv = full;
    freeze = { until: performance.now() + 1500 };
    requestAnimationFrame(() => (full.style.transform = 'scale(1.9)'));
    parts.burst(fx, fy, 40, { colors: ['#8b1a2b', '#ffd27a', '#fff'] });
    ctx.audio.sfx('boom'); ctx.audio.sfx('glitter');
    shake(root);
    say(LINES[lineIdx++ % LINES.length], 1500);
    setTimeout(() => { full.remove(); frozenCv = null; freeze = null; }, 1500);
  }

  cv.c.addEventListener('pointerdown', (e) => {
    if (ended || !started || freeze || sp.dizzy > 0) return;
    const r = cv.c.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const p = project(sp.yaw, sp.pitch);
    ctx.audio.sfx('dart');
    darts.push({ x: cv.w / 2, y: cv.h, tx: px, ty: py, t: 0 });
    if (sp.hitCooldown <= 0 && Math.hypot(px - p.x, py - p.y) < 62) onHit(p);
    else if (sp.hitCooldown <= 0) personCheck(px, py);
  });

  function onHit(p) {
    hits++;
    sp.squash = 0.55;
    hud.querySelector('.hc').textContent = `Träff ${hits}/5`;
    parts.burst(p.x, p.y, 70, { up: 120 });
    ctx.audio.sfx('glitter'); ctx.audio.sfx('boom');
    ctx.audio.playSpiritVoice?.('hit');
    shake(root);
    if (hits >= 5) { sp.dizzy = 2.2; ctx.audio.sfx('chime', 4); ctx.audio.playSpiritVoice?.('dizzy', { delay: 0.2 }); hint.remove(); }
    else { sp.hitCooldown = 1.85; relocate(); }
  }

  function finish() {
    ended = true;
    sensors.stopForAct2();
    videoEl.classList.remove('active');
    cancelAnimationFrame(raf);
    setTimeout(done, 350);
  }

  function room(t) {
    const { g, w, h } = cv;
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#0d1b3d'); gr.addColorStop(0.6, '#1d2a52'); gr.addColorStop(1, '#2b1d14');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const items = [[0, '🎄', 90], [-55, '🛋️', 70], [60, '🪟', 80], [130, '🕯️', 50], [-120, '🎁', 60], [180, '⭐', 60]];
    g.textAlign = 'center';
    for (const [yaw, ch, size] of items) {
      const p = project(yaw, 0);
      if (p.x < -100 || p.x > w + 100) continue;
      g.font = `${size}px serif`; g.fillText(ch, p.x, p.y + 90);
    }
    g.fillStyle = '#ffffff10';
    for (let i = -6; i <= 6; i++) { const p = project(i * 30, 0); g.fillRect(p.x, 0, 2, h); }
    g.fillStyle = '#3a2a1a'; g.fillRect(0, project(0, -18).y, w, h);
  }

  function frame(now) {
    if (ended) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    sensors.update(dt);
    sp.t += dt;
    if (sp.squash > 0) sp.squash = Math.max(0, sp.squash - dt);
    const { g, w, h } = cv;
    g.clearRect(0, 0, w, h);
    if (!isCam()) room(sp.t); else if (!frozenCv) { g.fillStyle = '#0003'; g.fillRect(0, 0, w, h); }
    // spirit
    if (sp.dizzy > 0) {
      sp.dizzy -= dt;
      const k = 1 - Math.max(0, sp.dizzy) / 2.2;
      const p = project(sp.yaw, sp.pitch);
      const x = p.x + (w / 2 - p.x) * k + Math.sin(sp.t * 14) * 30 * (1 - k);
      const y = p.y + (h * 0.46 - p.y) * k + Math.cos(sp.t * 14) * 30 * (1 - k);
      drawSpiritArt(g, x, y, 50 + k * k * 420, sp.t * 3, { pose: spiritPoseName('dizzy'), alpha: 1 - Math.max(0, k - 0.75) * 3, color: '#7ad7ff' });
      if (sp.dizzy <= 0) { parts.burst(w / 2, h * 0.46, 30); finish(); return; }
    } else if (started) {
      if (sp.hitCooldown > 0) sp.hitCooldown = Math.max(0, sp.hitCooldown - dt);
      const fleeing = sp.hitCooldown > 0;
      if (!fleeing && (Math.abs(shortestAngleDiff(sp.yaw, sp.ty)) < 3 || Math.random() < dt * 0.35)) {
        sp.ty = (sp.yaw + rand(-60, 60) + 360) % 360; sp.tp = rand(-8, 22);
      }
      const dy = shortestAngleDiff(sp.yaw, sp.ty);
      const spd = fleeing ? 140 : 28;
      sp.yaw = (sp.yaw + Math.sign(dy) * Math.min(Math.abs(dy), spd * dt) + 360) % 360;
      sp.pitch += (sp.tp - sp.pitch) * dt * (fleeing ? 4.5 : 1.5);
      const p = project(sp.yaw, sp.pitch);
      const onScreen = p.x > 0 && p.x < w && p.y > 0 && p.y < h && Math.abs(p.dx) < 95;
      if (onScreen) {
        const sy = p.y + Math.sin(sp.t * 3) * 6;
        const alpha = fleeing ? 0.35 + 0.35 * Math.abs(Math.sin(sp.t * 24)) : 1;
        const mood = fleeing ? 'shock' : (Math.sin(sp.t * 1.1) > 0.25 ? 'laugh' : 'idle');
        const sq = sp.squash > 0 ? Math.sin((sp.squash / 0.55) * Math.PI) * 0.24 : 0;
        drawSpiritArt(g, p.x, sy, 62, sp.t, {
          pose: spiritPoseName(mood),
          alpha,
          sx: 1 + sq,
          sy: 1 - sq * 0.7,
          color: mood === 'shock' ? '#ffe36a' : '#7dffb0',
        });
        if (fleeing && Math.random() < dt * 18) parts.burst(p.x, sy, 2, { min: 15, max: 60, size: 3, colors: ['#ffd27a', '#fff', '#7dffb0'] });
      } else {
        // kantpil
        const ex = p.dx > 0 ? w - 28 : 28, ey = clamp(p.y, 90, h - 90);
        g.fillStyle = '#7dffb0'; g.shadowColor = '#7dffb0'; g.shadowBlur = 14;
        g.beginPath(); g.moveTo(ex + (p.dx > 0 ? 18 : -18), ey); g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey - 20); g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey + 20); g.fill(); g.shadowBlur = 0;
      }
      // miniradar
      const rx = 52, ry = h - 120, rr = 38;
      g.fillStyle = '#0008'; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.fill();
      g.strokeStyle = '#7dffb0aa'; g.lineWidth = 2; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.stroke();
      g.fillStyle = '#ffffff33'; g.beginPath(); g.moveTo(rx, ry); g.arc(rx, ry, rr, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.fill();
      const ang = (p.dx * Math.PI) / 180 - Math.PI / 2;
      const dist = Math.min(rr - 4, 8 + Math.abs(p.dx) / 180 * (rr - 10));
      g.fillStyle = '#7dffb0'; g.beginPath(); g.arc(rx + Math.cos(ang) * dist, ry + Math.sin(ang) * dist, 5, 0, 7); g.fill();
    }
    for (let i = darts.length - 1; i >= 0; i--) {
      const d = darts[i]; d.t += dt * 4;
      if (d.t >= 1) { darts.splice(i, 1); continue; }
      const x = d.x + (d.tx - d.x) * d.t, y = d.y + (d.ty - d.y) * d.t;
      g.strokeStyle = '#ff6b6b'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x - (d.tx - d.x) * 0.06, y - (d.ty - d.y) * 0.06); g.stroke();
    }
    snow.draw(g, w, h, dt, 0.02);
    parts.update(g, dt);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return { destroy() { ended = true; cancelAnimationFrame(raf); cv.destroy(); root.remove(); videoEl.classList.remove('active'); } };
}
