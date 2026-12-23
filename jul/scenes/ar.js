/** Scen 4 — Akt 1: AR-jakten i rummet (5 glöggpilsträffar + 2.5D Pixar-ande + gyro-fångststråle CAPTURE_BEAM -> SWISH_PULL) + 4.1 Ansiktszoom. */
import { shortestAngleDiff } from '../../ar-test/sensors.js';
import { el, fullCanvas, Particles, Snow, shake, clamp, rand, assetUrl } from '../util.js';
import { createSpiritActor, preloadSpiritPoses } from '../spirit.js';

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

  // Swish-fångstportal för ORDER #013 AR-finalen (CAPTURE_BEAM -> SWISH_PULL)
  const portal = el('div', 'ar-portal', `
    <div class="ar-portal-meter"><i></i></div>
    <div class="ar-portal-txt">Anden är yr! Håll inne &amp; följ anden med mobilen</div>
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
  const spirit = createSpiritActor(root, { mood: 'idle', audio: ctx.audio, size: 132, className: 'spirit-ar' });
  const parts = new Particles();
  const snow = new Snow(40);
  const detector = createFaceDetector();

  const sp = { yaw: 0, pitch: 5, ty: 40, tp: 5, t: 0, hitCooldown: 0, squash: 0, depth: 1 };
  const darts = [];
  let phase = 'HUNT'; // 'HUNT' | 'CAPTURE_BEAM' | 'SWISH_PULL' | 'SUCKING'
  let hits = 0, freeze = null, bubble = null, ended = false, last = performance.now(), raf = 0, lineIdx = 0, started = false;
  let frozenCv = null;

  // Gyro-fångststråle-state
  let holdingPortal = false;
  let capturePct = 0; // 0..100
  let beamHandle = null;
  let pullStartY = null;
  let suckT = 0;
  let suckFrom = { x: 0, y: 0 };
  let captureBase = { yaw: 0, pitch: 4 };
  let driftAnchor = { dyaw: 12, dpitch: 4, nextT: 0 };
  let hapticCooldown = 0;
  let fallbackPtr = { x: null, y: null };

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
    spirit.triggerSquash(0.55);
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
    portal.classList.remove('ready', 'holding', 'locked-aim');
    portalTxt.textContent = sensors.hasGyro
      ? 'Håll inne på portalen & följ anden i siktet!'
      : 'Håll inne & styr siktet med tummen mot anden!';
    portalBar.style.width = '0%';
    // Ankarpunkt i riktig AR-/gyro-rymd runt spelarens nuvarande vy
    captureBase = { yaw: sensors.yaw, pitch: clamp(sensors.pitch + 2, -12, 16) };
    driftAnchor = { dyaw: (Math.random() < 0.5 ? -1 : 1) * 14, dpitch: rand(-6, 8), nextT: sp.t + 1.2 };
    sp.yaw = (captureBase.yaw + driftAnchor.dyaw + 360) % 360;
    sp.pitch = clamp(captureBase.pitch + driftAnchor.dpitch, -20, 24);
    spirit.setMood('dizzy');
    spirit.react('dizzy');
    hud.querySelector('.hc').textContent = 'Fånga i siktet! 🎯';
  }

  function enterSwishPull() {
    if (phase === 'SWISH_PULL' || phase === 'SUCKING') return;
    phase = 'SWISH_PULL';
    holdingPortal = false;
    beamHandle?.stop?.();
    beamHandle = null;
    portal.classList.remove('holding', 'locked-aim');
    portal.classList.add('ready');
    portalTxt.textContent = 'Dra nedåt in i Swish! ↓';
    portalBar.style.width = '100%';
    spirit.setMood('dizzy');
    ctx.audio.sfx('chime', 3);
    navigator.vibrate?.([30, 40, 50]);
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
    spirit.setMood('shock');
    spirit.react('shock');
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

  const steerFallbackByDelta = (dx, dy) => {
    if (sensors.hasGyro) return;
    const degPerPx = 78 / Math.max(320, cv.w);
    sensors._targetYaw = (sensors._targetYaw + dx * degPerPx + 360) % 360;
    sensors._targetPitch = clamp(sensors._targetPitch - dy * degPerPx * 0.72, -35, 35);
  };

  // Portal-interaktion: håll inne i CAPTURE_BEAM, dra nedåt (eller tryck) i SWISH_PULL
  portalBtn.addEventListener('pointerdown', (e) => {
    if (ended) return;
    e.stopPropagation();
    if (phase === 'CAPTURE_BEAM') {
      holdingPortal = true;
      fallbackPtr = { x: e.clientX, y: e.clientY };
      portal.classList.add('holding');
      beamHandle = ctx.audio.startCaptureBeam?.() || null;
      try { portalBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    } else if (phase === 'SWISH_PULL') {
      pullStartY = e.clientY;
      try { portalBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    }
  });

  portalBtn.addEventListener('pointermove', (e) => {
    if (ended) return;
    if (phase === 'CAPTURE_BEAM' && holdingPortal && !sensors.hasGyro) {
      if (fallbackPtr.x !== null) {
        steerFallbackByDelta(e.clientX - fallbackPtr.x, e.clientY - fallbackPtr.y);
      }
      fallbackPtr = { x: e.clientX, y: e.clientY };
    } else if (phase === 'SWISH_PULL' && pullStartY !== null) {
      if (e.clientY - pullStartY > 26) {
        pullStartY = null;
        triggerSuckIntoSwish();
      }
    }
  });

  const endPortalHold = () => {
    fallbackPtr = { x: null, y: null };
    if (phase === 'CAPTURE_BEAM' && holdingPortal) {
      holdingPortal = false;
      portal.classList.remove('holding', 'locked-aim');
      beamHandle?.stop?.();
      beamHandle = null;
      spirit.setMood('dizzy');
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
    if (sp.hitCooldown <= 0 && Math.hypot(px - p.x, py - p.y) < 72) onHit(p);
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
    sp.squash = 0.72;
    hud.querySelector('.hc').textContent = `Träff ${hits}/5`;
    parts.burst(p.x, p.y, 70, { up: 120 });
    ctx.audio.sfx('glitter'); ctx.audio.sfx('boom');
    ctx.audio.playSpiritVoice?.('hit');
    spirit.triggerSquash(0.85);
    spirit.react('shock', { restoreMood: hits >= 5 ? 'dizzy' : 'idle' });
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
    spirit.destroy();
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

  function drawCaptureReticle(g, rx, ry, R, holding, inAim, progress) {
    g.save();
    g.translate(rx, ry);
    const activeGreen = holding && inAim;
    const warnOrange = holding && !inAim;
    const col = activeGreen ? '#3fd783' : warnOrange ? '#ff9d3b' : '#ffd27a';
    g.strokeStyle = col;
    g.shadowColor = col;
    g.shadowBlur = activeGreen ? 22 : 12;

    // Yttre roterande siktesring
    g.save();
    g.rotate(sp.t * (activeGreen ? 1.8 : 0.6));
    g.lineWidth = activeGreen ? 3.5 : 2.5;
    g.setLineDash([14, 10]);
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    // Uppladdningsbåge runt siktet
    if (progress > 0.01) {
      g.lineWidth = 4.5;
      g.beginPath();
      g.arc(0, 0, R + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      g.stroke();
    }

    // Inre korshår / hörnklamrar
    g.lineWidth = 2;
    const tick = 10;
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i * Math.PI) / 2);
      g.beginPath();
      g.moveTo(R - tick, 0);
      g.lineTo(R + 5, 0);
      g.stroke();
      g.restore();
    }
    g.fillStyle = activeGreen ? 'rgba(63,215,131,0.12)' : 'rgba(255,210,122,0.05)';
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawOffscreenArrow(g, w, h, p) {
    const ex = p.dx > 0 ? w - 28 : 28, ey = clamp(p.y, 90, h - 90);
    g.fillStyle = '#7dffb0'; g.shadowColor = '#7dffb0'; g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(ex + (p.dx > 0 ? 18 : -18), ey);
    g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey - 20);
    g.lineTo(ex - (p.dx > 0 ? 6 : -6), ey + 20);
    g.fill();
    g.shadowBlur = 0;
  }

  function drawTether(g, x0, y0, x1, y1, progress, lockedIn) {
    const wob = lockedIn ? 22 : 12;
    const midX = (x0 + x1) / 2 + Math.sin(sp.t * 15) * wob;
    const midY = (y0 + y1) / 2 + Math.cos(sp.t * 11) * (wob * 0.45);
    g.save();
    g.lineCap = 'round';
    // Yttre glöd (smaragdgrön/guld vid träff i siktet, fladdrande orange annars)
    g.strokeStyle = lockedIn ? 'rgba(63,215,131,0.48)' : 'rgba(255,148,54,0.42)';
    g.lineWidth = lockedIn ? 18 + Math.sin(sp.t * 20) * 3 : 10 + Math.sin(sp.t * 28) * 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();

    // Ljusblixtar runt energistrålen
    if (lockedIn || Math.sin(sp.t * 32) > 0) {
      g.strokeStyle = lockedIn ? 'rgba(255,224,132,0.82)' : 'rgba(255,180,90,0.65)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(x0, y0);
      for (let s = 1; s <= 5; s++) {
        const u = s / 6;
        const inv = 1 - u;
        const bx = inv * inv * x0 + 2 * inv * u * midX + u * u * x1;
        const by = inv * inv * y0 + 2 * inv * u * midY + u * u * y1;
        const jitter = (Math.sin(sp.t * 42 + s * 2.7)) * (lockedIn ? 14 : 9);
        g.lineTo(bx + jitter, by + jitter * 0.4);
      }
      g.lineTo(x1, y1);
      g.stroke();
    }

    // Inre lysande kärna
    g.strokeStyle = lockedIn ? '#b8ffda' : '#ffb86c';
    g.lineWidth = lockedIn ? 5.5 : 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();

    // Energipulser längs linan
    for (let i = 0; i < 4; i++) {
      const u = ((sp.t * (lockedIn ? 2.2 : 1.4) + i / 4) % 1);
      const inv = 1 - u;
      const px = inv * inv * x0 + 2 * inv * u * midX + u * u * x1;
      const py = inv * inv * y0 + 2 * inv * u * midY + u * u * y1;
      g.fillStyle = lockedIn ? '#fff' : '#ffd27a';
      g.beginPath();
      g.arc(px, py, (lockedIn ? 4.2 : 2.8) + progress * 2.5, 0, Math.PI * 2);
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
    if (sp.squash > 0) sp.squash = Math.max(0, sp.squash - dt * 1.4);
    if (hapticCooldown > 0) hapticCooldown = Math.max(0, hapticCooldown - dt);
    const { g, w, h } = cv;
    g.clearRect(0, 0, w, h);
    if (!isCam()) room(sp.t); else if (!frozenCv) { g.fillStyle = '#0003'; g.fillRect(0, 0, w, h); }

    if (phase === 'HUNT' && started) {
      if (sp.hitCooldown > 0) sp.hitCooldown = Math.max(0, sp.hitCooldown - dt);
      const fleeing = sp.hitCooldown > 0;
      if (!fleeing && (Math.abs(shortestAngleDiff(sp.yaw, sp.ty)) < 4 || Math.random() < dt * 0.42)) {
        sp.ty = (sp.yaw + rand(-64, 64) + 360) % 360; sp.tp = rand(-10, 22);
      }
      const dy = shortestAngleDiff(sp.yaw, sp.ty);
      const spd = fleeing ? 140 : 32;
      sp.yaw = (sp.yaw + Math.sign(dy) * Math.min(Math.abs(dy), spd * dt) + 360) % 360;
      sp.pitch += (sp.tp - sp.pitch) * dt * (fleeing ? 4.5 : 1.7);
      // Djup-skalning: anden flyger mjukt närmare och längre bort i rummet
      const targetDepth = fleeing ? 1.18 : (0.82 + 0.32 * (0.5 + 0.5 * Math.sin(sp.t * 1.15)));
      sp.depth += (targetDepth - sp.depth) * dt * 2.5;

      const p = project(sp.yaw, sp.pitch);
      const onScreen = p.x > -24 && p.x < w + 24 && p.y > -24 && p.y < h + 24 && Math.abs(p.dx) < 95;
      if (onScreen) {
        const sy = p.y + Math.sin(sp.t * 3.1) * 7;
        const alpha = fleeing ? 0.5 + 0.4 * Math.abs(Math.sin(sp.t * 24)) : 1;
        const mood = fleeing ? 'shock' : (Math.sin(sp.t * 1.1) > 0.25 ? 'laugh' : 'idle');
        spirit.setMood(mood);
        spirit.set25D({
          x: p.x,
          y: sy,
          scale: sp.depth * (1 + sp.squash * 0.22),
          alpha,
          visible: true,
          trail: true,
        });
        if (fleeing && Math.random() < dt * 18) parts.burst(p.x, sy, 2, { min: 15, max: 60, size: 3, colors: ['#ffd27a', '#fff', '#7dffb0'] });
      } else {
        spirit.set25D({ x: p.x, y: p.y, visible: false, trail: false });
        drawOffscreenArrow(g, w, h, p);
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
      // Anden driver och rycker runt i riktiga AR-/gyro-vinklar (±28° horisontellt, ±14° vertikalt)
      if (sp.t >= driftAnchor.nextT) {
        driftAnchor.dyaw = rand(-28, 28);
        driftAnchor.dpitch = rand(-14, 14);
        driftAnchor.nextT = sp.t + rand(0.95, 1.7);
      }
      const waveYaw = Math.sin(sp.t * 1.9) * 14 + Math.sin(sp.t * 4.3) * 6;
      const wavePitch = Math.cos(sp.t * 2.2) * 6 + Math.sin(sp.t * 3.7) * 3;
      const goalYaw = (captureBase.yaw + clamp(driftAnchor.dyaw * 0.6 + waveYaw, -28, 28) + 360) % 360;
      const goalPitch = clamp(captureBase.pitch + clamp(driftAnchor.dpitch * 0.6 + wavePitch, -14, 14), -24, 26);

      const dYaw = shortestAngleDiff(sp.yaw, goalYaw);
      sp.yaw = (sp.yaw + dYaw * Math.min(1, dt * 2.4) + 360) % 360;
      sp.pitch += (goalPitch - sp.pitch) * Math.min(1, dt * 2.4);

      const p = project(sp.yaw, sp.pitch);
      const reticleX = w * 0.5;
      const reticleY = h * 0.44;
      const reticleR = Math.min(w, h) * 0.19;
      const inReticle = Math.hypot(p.x - reticleX, p.y - reticleY) <= reticleR * 1.12;
      const onScreen = p.x > -30 && p.x < w + 30 && p.y > -30 && p.y < h + 30 && Math.abs(p.dx) < 95;
      const pc = portalCenter();

      drawCaptureReticle(g, reticleX, reticleY, reticleR, holdingPortal, inReticle, capturePct / 100);

      if (holdingPortal && inReticle) {
        capturePct = Math.min(100, capturePct + dt * 28.6); // ~3,5 s till 100 %
        beamHandle?.update?.(capturePct / 100);
        portal.classList.add('locked-aim');
        portalTxt.textContent = `Fångar in anden… ${Math.round(capturePct)}% 💚`;
        spirit.setMood('struggle');
        if (hapticCooldown <= 0) {
          navigator.vibrate?.(12);
          hapticCooldown = 0.35;
        }
        drawTether(g, pc.x, pc.y - 12, p.x, p.y, capturePct / 100, true);
        if (Math.random() < dt * 18) parts.burst(p.x, p.y, 2, { min: 15, max: 70, size: 3, colors: ['#3fd783', '#ffd27a', '#fff'] });
        if (capturePct >= 100) enterSwishPull();
      } else {
        // Sakta minskning (~10 %/s) utanför sikte eller vid släppt tumme — aldrig hård reset eller Game Over
        capturePct = Math.max(0, capturePct - dt * 10);
        portal.classList.remove('locked-aim');
        spirit.setMood('dizzy');
        if (holdingPortal) {
          beamHandle?.update?.(0.15);
          const aimX = clamp(p.x, 12, w - 12);
          const aimY = clamp(p.y, 40, h * 0.72);
          drawTether(g, pc.x, pc.y - 12, aimX, aimY, capturePct / 100, false);
          portalTxt.textContent = sensors.hasGyro
            ? 'Sikta mot anden i ringen med mobilen! 🎯'
            : 'Styr siktet med tummen mot anden! 🎯';
        } else {
          portalTxt.textContent = sensors.hasGyro
            ? 'Håll inne på portalen & följ anden i siktet!'
            : 'Håll inne & styr siktet med tummen mot anden!';
        }
      }

      portalBar.style.width = `${capturePct.toFixed(1)}%`;
      if (onScreen) {
        spirit.set25D({
          x: p.x,
          y: p.y + Math.sin(sp.t * 4.5) * 4,
          scale: holdingPortal && inReticle ? 1.06 + Math.sin(sp.t * 18) * 0.04 : 1.0,
          alpha: 1,
          visible: true,
          trail: true,
        });
      } else {
        spirit.set25D({ x: p.x, y: p.y, visible: false, trail: false });
        drawOffscreenArrow(g, w, h, p);
      }
    } else if (phase === 'SWISH_PULL') {
      const pc = portalCenter();
      const sx = w * 0.5 + Math.sin(sp.t * 3.5) * 14;
      const sy = h * 0.36 + Math.cos(sp.t * 4) * 8;
      drawTether(g, pc.x, pc.y - 12, sx, sy, 1, true);
      spirit.set25D({ x: sx, y: sy, scale: 1.08, alpha: 1, visible: true, trail: true });
    } else if (phase === 'SUCKING') {
      suckT += dt / 0.85;
      const k = clamp(suckT, 0, 1);
      const easeK = k * k * (3 - 2 * k);
      const pc = portalCenter();
      const swirl = (1 - easeK) * Math.sin(k * Math.PI * 4) * 34;
      const sx = suckFrom.x + (pc.x - suckFrom.x) * easeK + swirl;
      const sy = suckFrom.y + (pc.y - suckFrom.y) * easeK;
      drawTether(g, pc.x, pc.y, sx, sy, 1, true);
      spirit.set25D({
        x: sx,
        y: sy,
        scale: Math.max(0.15, 1.1 - easeK * 0.95),
        alpha: 1 - Math.max(0, k - 0.72) * 3.5,
        visible: true,
        trail: true,
      });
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
      spirit.destroy();
      cv.destroy();
      root.remove();
      videoEl.classList.remove('active');
    },
  };
}
