/** Scen 4 — Akt 1: AR-jakten i rummet (5 glöggpilsträffar + 3D-ande + CAPTURE_BEAM -> SWISH_PULL) + 4.1 Ansiktszoom. */
import { shortestAngleDiff } from '../../ar-test/sensors.js';
import { el, fullCanvas, Particles, Snow, shake, clamp, rand, assetUrl } from '../util.js';
import { preloadSpiritPoses } from '../spirit.js';
import { createSpirit3D } from '../spirit3d.js';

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
  const root = el('div', 'scene ar-scene');
  const cv = fullCanvas(root);
  const hud = el('div', 'hud', '<span class="hc">Träff 0/5</span>');
  const hint = el('div', 'sub ar-hint', 'Tryck direkt på anden för att skjuta en glöggpil! 🍷');
  root.append(hud, hint);

  // Swish-fångstportal för ORDER #012 AR-finalen (CAPTURE_BEAM -> SWISH_PULL)
  const portal = el('div', 'ar-portal', `
    <div class="ar-portal-meter"><i></i></div>
    <div class="ar-portal-txt">Anden är yr! Håll inne på portalen för att fånga in den</div>
    <button type="button" class="ar-portal-btn" aria-label="Swish-fångstportal">
      <span class="ar-portal-ring"></span>
      <img src="${assetUrl('icon-swish.webp')}" alt="Swish" draggable="false">
    </button>
  `);
  portal.hidden = true;
  root.appendChild(portal);
  ctx.stage.appendChild(root);

  const portalBtn = portal.querySelector('.ar-portal-btn');
  const portalTxt = portal.querySelector('.ar-portal-txt');
  const portalBar = portal.querySelector('.ar-portal-meter i');

  preloadSpiritPoses();
  const spirit3d = createSpirit3D(root, { mood: 'idle', audio: ctx.audio, size: 124 });
  const parts = new Particles();
  const snow = new Snow(40);
  const detector = createFaceDetector();

  const sp = { yaw: 0, pitch: 5, ty: 40, tp: 5, t: 0, hitCooldown: 0, squash: 0 };
  const darts = [];
  let phase = 'HUNT'; // 'HUNT' | 'CAPTURE_BEAM' | 'SWISH_PULL' | 'SUCKING'
  let hits = 0, freeze = null, bubble = null, ended = false, last = performance.now(), raf = 0, lineIdx = 0, started = false;
  let frozenCv = null;

  // Fångststråle-state
  let holdingPortal = false;
  let capturePct = 0; // 0..100
  let beamHandle = null;
  let pullStartY = null;
  let suckT = 0;
  let suckFrom = { x: 0, y: 0 };
  let struggleOffset = 0;

  arStart.then(() => {
    started = true;
    if (sensors.mode === 'ar' && sensors.hasCamera) videoEl.classList.add('active');
    sensors.recenter();
  });
  arStart.catch(() => { started = true; });

  const ppd = () => cv.w / FOV_X;
  const project = (yaw, pitch) => {
    const dx = shortestAngleDiff(sensors.yaw, yaw), dy = pitch - sensors.pitch;
    return { x: cv.w / 2 + dx * ppd(), y: cv.h * 0.44 - dy * ppd(), dx, dy };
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

  function enterCaptureBeam() {
    phase = 'CAPTURE_BEAM';
    capturePct = 0;
    holdingPortal = false;
    hint.hidden = true;
    portal.hidden = false;
    portal.classList.remove('ready', 'holding');
    portalTxt.textContent = 'Anden är yr! Håll inne på portalen för att fånga in den';
    portalBar.style.width = '0%';
    // Stanna anden i spelarens synfält framför kameran
    sp.yaw = sensors.yaw;
    sp.pitch = clamp(sensors.pitch + 4, -8, 16);
    sp.ty = sp.yaw;
    sp.tp = sp.pitch;
    spirit3d.setMood('dizzy');
    spirit3d.react('dizzy');
    hud.querySelector('.hc').textContent = 'Fånga anden! ⚡';
  }

  function enterSwishPull() {
    if (phase === 'SWISH_PULL' || phase === 'SUCKING') return;
    phase = 'SWISH_PULL';
    holdingPortal = false;
    beamHandle?.stop?.();
    beamHandle = null;
    portal.classList.remove('holding');
    portal.classList.add('ready');
    portalTxt.textContent = 'Dra nedåt in i Swish! ↓';
    portalBar.style.width = '100%';
    spirit3d.setMood('dizzy');
    ctx.audio.sfx('chime', 3);
    hud.querySelector('.hc').textContent = 'Dra in i Swish! ↓';
  }

  function triggerSuckIntoSwish() {
    if (phase === 'SUCKING' || ended) return;
    phase = 'SUCKING';
    suckT = 0;
    const p = project(sp.yaw, sp.pitch);
    suckFrom = { x: clamp(p.x, 40, cv.w - 40), y: clamp(p.y, 80, cv.h * 0.65) };
    portal.classList.add('sucking');
    portalTxt.textContent = 'In i Swish-appen! 💚';
    spirit3d.setMood('shock');
    spirit3d.react('shock');
    ctx.audio.playCapturePull?.();
    ctx.audio.playSpiritVoice?.('escape', { delay: 0.15 });
    shake(root);
  }

  function portalCenter() {
    const r = portalBtn.getBoundingClientRect();
    const cr = cv.c.getBoundingClientRect();
    if (r.width > 0) return { x: r.left + r.width / 2 - cr.left, y: r.top + r.height / 2 - cr.top };
    return { x: cv.w / 2, y: cv.h - 92 };
  }

  // Portal-interaktion: håll inne i CAPTURE_BEAM, dra nedåt (eller tryck) i SWISH_PULL
  portalBtn.addEventListener('pointerdown', (e) => {
    if (ended) return;
    e.stopPropagation();
    if (phase === 'CAPTURE_BEAM') {
      holdingPortal = true;
      portal.classList.add('holding');
      spirit3d.setMood('struggle');
      beamHandle = ctx.audio.startCaptureBeam?.() || null;
      try { portalBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    } else if (phase === 'SWISH_PULL') {
      pullStartY = e.clientY;
      try { portalBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    }
  });

  portalBtn.addEventListener('pointermove', (e) => {
    if (ended) return;
    if (phase === 'CAPTURE_BEAM' && holdingPortal && !isCam()) {
      // I 2D-fallback kan spelaren röra tummen sidledes för att följa andens ryck
      const r = cv.c.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / Math.max(1, cv.w)) - 0.5;
      sensors.yaw = (sp.yaw + nx * 16 + 360) % 360;
    } else if (phase === 'SWISH_PULL' && pullStartY !== null) {
      if (e.clientY - pullStartY > 26) {
        pullStartY = null;
        triggerSuckIntoSwish();
      }
    }
  });

  const endPortalHold = (e) => {
    if (phase === 'CAPTURE_BEAM' && holdingPortal) {
      holdingPortal = false;
      portal.classList.remove('holding');
      beamHandle?.stop?.();
      beamHandle = null;
      spirit3d.setMood('dizzy');
    } else if (phase === 'SWISH_PULL' && pullStartY !== null) {
      // Snäll fallback: ett enkelt tryck på portalen drar också in anden
      pullStartY = null;
      triggerSuckIntoSwish();
    }
  };
  portalBtn.addEventListener('pointerup', endPortalHold);
  portalBtn.addEventListener('pointercancel', endPortalHold);

  // Tillåt även svep nedåt var som helst på skärmen under SWISH_PULL
  let screenPullY = null;
  cv.c.addEventListener('pointerdown', (e) => {
    if (ended || !started || freeze) return;
    if (phase === 'SWISH_PULL') {
      screenPullY = e.clientY;
      return;
    }
    if (phase !== 'HUNT') return;
    const r = cv.c.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const p = project(sp.yaw, sp.pitch);
    ctx.audio.sfx('dart');
    darts.push({ x: cv.w / 2, y: cv.h, tx: px, ty: py, t: 0 });
    if (sp.hitCooldown <= 0 && Math.hypot(px - p.x, py - p.y) < 68) onHit(p);
    else if (sp.hitCooldown <= 0) personCheck(px, py);
  });
  cv.c.addEventListener('pointermove', (e) => {
    if (phase === 'SWISH_PULL' && screenPullY !== null && e.clientY - screenPullY > 44) {
      screenPullY = null;
      triggerSuckIntoSwish();
    }
  });
  cv.c.addEventListener('pointerup', () => { screenPullY = null; });

  async function personCheck(px, py) {
    if (!detector.ready || !isCam() || !videoEl.videoWidth) return;
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    const sc = 320 / vw;
    const snap = document.createElement('canvas');
    snap.width = 320; snap.height = Math.round(vh * sc);
    snap.getContext('2d').drawImage(videoEl, 0, 0, snap.width, snap.height);
    const cover = Math.max(cv.w / vw, cv.h / vh);
    const ox = (vw * cover - cv.w) / 2, oy = (vh * cover - cv.h) / 2;
    const vx = ((px + ox) / cover) * sc, vy = ((py + oy) / cover) * sc;
    let faces = [];
    try { faces = await detector.detect(snap); } catch { return; }
    const f = faces.find((b) => vx > b.x - b.width * 0.6 && vx < b.x + b.width * 1.6 && vy > b.y - b.height * 0.6 && vy < b.y + b.height * 3.2);
    if (!f) return;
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

  function onHit(p) {
    hits++;
    sp.squash = 0.55;
    hud.querySelector('.hc').textContent = `Träff ${hits}/5`;
    parts.burst(p.x, p.y, 70, { up: 120 });
    ctx.audio.sfx('glitter'); ctx.audio.sfx('boom');
    ctx.audio.playSpiritVoice?.('hit');
    spirit3d.setMood('shock');
    spirit3d.react('shock');
    shake(root);
    if (hits >= 5) {
      ctx.audio.sfx('chime', 4);
      ctx.audio.playSpiritVoice?.('dizzy', { delay: 0.2 });
      enterCaptureBeam();
    } else {
      sp.hitCooldown = 1.85;
      relocate();
    }
  }

  function finish() {
    if (ended) return;
    ended = true;
    beamHandle?.stop?.();
    ctx.audio.stopCaptureBeam?.();
    sensors.stopForAct2();
    videoEl.classList.remove('active');
    cancelAnimationFrame(raf);
    spirit3d.dispose();
    setTimeout(done, 320);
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

  function drawTether(g, x0, y0, x1, y1, progress, active) {
    const midX = (x0 + x1) / 2 + Math.sin(sp.t * 14) * (active ? 18 : 6);
    const midY = (y0 + y1) / 2;
    g.save();
    g.lineCap = 'round';
    // Yttre glöd
    g.strokeStyle = active ? 'rgba(63,215,131,0.45)' : 'rgba(255,210,122,0.35)';
    g.lineWidth = active ? 16 + Math.sin(sp.t * 18) * 3 : 10;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();
    // Inre lysande kärna
    g.strokeStyle = active ? '#b8ffda' : '#ffe89a';
    g.lineWidth = active ? 5 : 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();
    // Energipulser längs linan
    for (let i = 0; i < 3; i++) {
      const u = ((sp.t * 1.9 + i / 3) % 1);
      const inv = 1 - u;
      const px = inv * inv * x0 + 2 * inv * u * midX + u * u * x1;
      const py = inv * inv * y0 + 2 * inv * u * midY + u * u * y1;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(px, py, 4 + progress * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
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

    if (phase === 'HUNT' && started) {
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
        const alpha = fleeing ? 0.45 + 0.35 * Math.abs(Math.sin(sp.t * 24)) : 1;
        const mood = fleeing ? 'shock' : (Math.sin(sp.t * 1.1) > 0.25 ? 'laugh' : 'idle');
        const sq = sp.squash > 0 ? Math.sin((sp.squash / 0.55) * Math.PI) * 0.2 : 0;
        spirit3d.setMood(mood);
        spirit3d.setScreenTarget(p.x, sy, { visible: true, alpha, scale: 1 + sq, depth: 1 });
        if (fleeing && Math.random() < dt * 18) parts.burst(p.x, sy, 2, { min: 15, max: 60, size: 3, colors: ['#ffd27a', '#fff', '#7dffb0'] });
      } else {
        spirit3d.setScreenTarget(p.x, p.y, { visible: false });
        const ex = p.dx > 0 ? w - 28 : 28, ey = clamp(p.y, 90, h - 90);
        g.fillStyle = '#7dffb0'; g.shadowColor = '#7dffb0'; g.shadowBlur = 14;
        g.beginPath(); g.moveTo(ex + (p.dx > 0 ? 18 : -18), ey); g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey - 20); g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey + 20); g.fill(); g.shadowBlur = 0;
      }
      // Miniradar
      const rx = 52, ry = h - 120, rr = 38;
      g.fillStyle = '#0008'; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.fill();
      g.strokeStyle = '#7dffb0aa'; g.lineWidth = 2; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.stroke();
      g.fillStyle = '#ffffff33'; g.beginPath(); g.moveTo(rx, ry); g.arc(rx, ry, rr, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.fill();
      const ang = (p.dx * Math.PI) / 180 - Math.PI / 2;
      const dist = Math.min(rr - 4, 8 + Math.abs(p.dx) / 180 * (rr - 10));
      g.fillStyle = '#7dffb0'; g.beginPath(); g.arc(rx + Math.cos(ang) * dist, ry + Math.sin(ang) * dist, 5, 0, 7); g.fill();
    } else if (phase === 'CAPTURE_BEAM') {
      // Anden rycker mjukt åt vänster/höger i synfältet medan spelaren håller inne på portalen
      const pullForce = holdingPortal ? Math.sin(sp.t * 2.4) * 14 + Math.sin(sp.t * 5.7) * 5 : Math.sin(sp.t * 1.4) * 5;
      struggleOffset += (pullForce - struggleOffset) * dt * 4;
      const targetYaw = (sensors.yaw + struggleOffset + 360) % 360;
      const dYaw = shortestAngleDiff(sp.yaw, targetYaw);
      sp.yaw = (sp.yaw + dYaw * Math.min(1, dt * 4.5) + 360) % 360;
      sp.pitch += (clamp(sensors.pitch + 6, -6, 18) - sp.pitch) * dt * 3;
      const p = project(sp.yaw, sp.pitch);
      const sx = clamp(p.x, w * 0.18, w * 0.82);
      const sy = clamp(p.y, h * 0.22, h * 0.48) + Math.sin(sp.t * 5) * 6;
      const pc = portalCenter();

      if (holdingPortal) {
        const centeredBonus = Math.abs(sx - w / 2) < w * 0.28 ? 1 : 0.72;
        capturePct = Math.min(100, capturePct + dt * 29 * centeredBonus); // ~3,5 s till 100 %
        beamHandle?.update?.(capturePct / 100);
        drawTether(g, pc.x, pc.y - 12, sx, sy, capturePct / 100, true);
        if (Math.random() < dt * 16) parts.burst(sx, sy, 2, { min: 15, max: 70, size: 3, colors: ['#3fd783', '#ffd27a', '#fff'] });
        if (capturePct >= 100) enterSwishPull();
      } else {
        // Sjunker bara sakta (~12 %/s) om spelaren tappar taget — aldrig hård reset
        capturePct = Math.max(0, capturePct - dt * 12);
      }
      portalBar.style.width = `${capturePct.toFixed(1)}%`;
      spirit3d.setScreenTarget(sx, sy, { visible: true, alpha: 1, scale: 1.05, depth: 1 });
    } else if (phase === 'SWISH_PULL') {
      const pc = portalCenter();
      const sx = w * 0.5 + Math.sin(sp.t * 3.5) * 14;
      const sy = h * 0.36 + Math.cos(sp.t * 4) * 8;
      drawTether(g, pc.x, pc.y - 12, sx, sy, 1, true);
      spirit3d.setScreenTarget(sx, sy, { visible: true, alpha: 1, scale: 1.08, depth: 1 });
    } else if (phase === 'SUCKING') {
      suckT += dt / 0.85;
      const k = clamp(suckT, 0, 1);
      const easeK = k * k * (3 - 2 * k);
      const pc = portalCenter();
      const swirl = (1 - easeK) * Math.sin(k * Math.PI * 4) * 34;
      const sx = suckFrom.x + (pc.x - suckFrom.x) * easeK + swirl;
      const sy = suckFrom.y + (pc.y - suckFrom.y) * easeK;
      drawTether(g, pc.x, pc.y, sx, sy, 1, true);
      spirit3d.setScreenTarget(sx, sy, { visible: true, alpha: 1 - Math.max(0, k - 0.72) * 3.5, scale: Math.max(0.15, 1.1 - easeK * 0.95), depth: 1 });
      if (Math.random() < dt * 32) parts.burst(sx, sy, 3, { min: 20, max: 110, size: 4, colors: ['#3fd783', '#ffd27a', '#fff'] });
      if (k >= 1) {
        parts.burst(pc.x, pc.y, 75, { min: 40, max: 220, size: 5, colors: ['#3fd783', '#ffd27a', '#fff'] });
        finish();
        return;
      }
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

  return {
    destroy() {
      ended = true;
      beamHandle?.stop?.();
      ctx.audio.stopCaptureBeam?.();
      cancelAnimationFrame(raf);
      spirit3d.dispose();
      cv.destroy();
      root.remove();
      videoEl.classList.remove('active');
    },
  };
}
