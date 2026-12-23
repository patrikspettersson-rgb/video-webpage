/** Scen 4 — Akt 1: AR-jakten i rummet (5 glöggpilsträffar + stabil radar/smyg + CAPTURE_BEAM -> GYRO_DRAG_TO_SWISH -> SWISH_BREACH) + 4.1 Ansiktszoom. */
import { shortestAngleDiff } from '../../ar-test/sensors.js';
import { el, fullCanvas, Particles, Snow, shake, clamp, rand, assetUrl } from '../util.js';
import { createSpiritActor, preloadSpiritPoses } from '../spirit.js';

const FOV_X = 64;
const LINES = ['Ajaj! Sikta bättre!', 'Hallå, jag är INTE Swish-anden!', 'Glögg i ögat! Leta rätt på anden istället!'];

/** Returnerar kortaste cirkelvinkel deltaYaw i [-180°, +180°]. */
export function wrapDeltaYaw(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

/**
 * Hysteres/dödzon för kantpilen (lastArrowSide: -1 | 0 | 1):
 * - Inom synfältet (|deltaYaw| <= 18°, utgångströskel 22°): 0 (dold)
 * - Nära rakt bakom (|deltaYaw| >= 152°): lås kvar nuvarande sida tills motsatt sida < 145°
 */
export function stepArrowHysteresis(deltaYaw, lastArrowSide = 0) {
  const d = wrapDeltaYaw(deltaYaw);
  const absD = Math.abs(d);
  const side = d >= 0 ? 1 : -1;

  if (lastArrowSide === 0) {
    return absD > 22 ? side : 0;
  }
  if (absD <= 18) return 0;
  if (absD >= 152) return lastArrowSide;
  if (side !== lastArrowSide && absD >= 145) return lastArrowSide;
  return side;
}

/** Smygmekanik utifrån kamerans vinkelhastighet (°/s). */
export function computeStealthState(camSpeed = 0) {
  const s = Math.max(0, Number(camSpeed) || 0);
  if (s < 32) {
    return { zone: 'stealth', speedMult: 0.35, label: '🤫 Smyger bra — anden lugnar sig', tone: 'emerald' };
  }
  if (s <= 75) {
    return { zone: 'normal', speedMult: 1.0, label: '🎯 Sikta lugnt på anden', tone: 'neutral' };
  }
  return { zone: 'spooked', speedMult: 1.75, label: '⚡ För snabbt — smyg med kameran!', tone: 'orange' };
}

/** Beräknar framsteg [0..1] när spelaren lutar mobilen neråt relativt lockPitch (22–32°). */
export function computeGyroDragProgress(lockPitch, curPitch, targetTiltDeg = 25, lockBeta = null, curBeta = null) {
  const headroom = Math.max(12, Math.min(targetTiltDeg, (lockPitch ?? 0) - (-33)));
  const pitchDrop = Math.max(0, (lockPitch ?? 0) - (curPitch ?? 0));
  const pitchProg = clamp(pitchDrop / headroom, 0, 1);
  if (typeof lockBeta === 'number' && typeof curBeta === 'number' && Number.isFinite(lockBeta) && Number.isFinite(curBeta)) {
    const betaDrop = Math.max(0, lockBeta - curBeta);
    const betaProg = clamp(betaDrop / targetTiltDeg, 0, 1);
    return Math.max(pitchProg, betaProg);
  }
  return pitchProg;
}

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
  const stealthBadge = el('div', 'ar-stealth-badge emerald', '🤫 Smyger bra — anden lugnar sig');
  const hint = el('div', 'sub ar-hint', 'Tryck direkt på anden för att skjuta en glöggpil! 🍷');
  root.append(hud, stealthBadge, hint);

  // Swish-fångstportal (CAPTURE_BEAM -> GYRO_DRAG_TO_SWISH -> SWISH_BREACH)
  const portal = el('div', 'ar-portal', `
    <div class="ar-down-arrow" hidden>↓ Luta mobilen neråt ↓</div>
    <div class="ar-portal-meter"><i></i></div>
    <div class="ar-portal-txt">Anden är yr! Håll inne &amp; följ anden med mobilen</div>
    <button type="button" class="ar-portal-btn" aria-label="Swish-fångstportal">
      <svg class="ar-portal-arc" viewBox="0 0 112 112" aria-hidden="true">
        <circle class="ar-arc-bg" cx="56" cy="56" r="51"></circle>
        <circle class="ar-arc-fg" cx="56" cy="56" r="51"></circle>
      </svg>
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
  const downArrowEl = portal.querySelector('.ar-down-arrow');
  const arcFg = portal.querySelector('.ar-arc-fg');
  const ARC_CIRC = 2 * Math.PI * 51;
  if (arcFg) {
    arcFg.style.strokeDasharray = ARC_CIRC.toFixed(2);
    arcFg.style.strokeDashoffset = ARC_CIRC.toFixed(2);
  }

  preloadSpiritPoses();
  const spirit = createSpiritActor(root, { mood: 'idle', audio: ctx.audio, size: 132, className: 'spirit-ar' });
  const parts = new Particles();
  const snow = new Snow(40);
  const detector = createFaceDetector();

  const sp = { yaw: 0, pitch: 5, ty: 40, tp: 5, t: 0, wanderT: 0, hitCooldown: 0, squash: 0, depth: 1 };
  const darts = [];
  let phase = 'HUNT'; // 'HUNT' | 'CAPTURE_BEAM' | 'GYRO_DRAG_TO_SWISH' | 'SWISH_BREACH'
  let hits = 0, freeze = null, bubble = null, ended = false, last = performance.now(), raf = 0, lineIdx = 0, started = false;
  let frozenCv = null;

  // Radar-hysteres & smyg-state
  let lastArrowSide = 0; // -1 | 0 | 1
  let radarSmoothedDx = 0;
  let camSpeed = 0;
  let spookHoldT = 0;
  let spookReactCooldown = 0;

  // Gyro-fångststråle + fysisk gyro-sänkning state
  let holdingPortal = false;
  let capturePct = 0; // 0..100
  let beamHandle = null;
  let hapticCooldown = 0;
  let fallbackPtr = { x: null, y: null };
  let captureBase = { yaw: 0, pitch: 4 };
  let driftAnchor = { dyaw: 12, dpitch: 4, nextT: 0 };

  // Steg 2: GYRO_DRAG_TO_SWISH
  let lockPitch = 0;
  let lockBeta = null;
  let rawBeta = null;
  let lockScreen = { x: cv.w * 0.5, y: cv.h * 0.42 };
  let dragProgress = 0; // 0..1
  let touchDragProgress = 0;
  let dragPtrStartY = null;

  // Steg 3: SWISH_BREACH
  let breachT = 0;
  let breachStep = 0; // 0 = captured pause, 1 = breaking free shake

  const onRawBeta = (e) => {
    if (typeof e.beta === 'number' && Number.isFinite(e.beta)) rawBeta = e.beta;
  };
  if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
    window.addEventListener('deviceorientation', onRawBeta, true);
  }

  arStart.then(() => {
    started = true;
    if (sensors.mode === 'ar' && sensors.hasCamera) videoEl.classList.add('active');
    sensors.recenter();
  });
  arStart.catch(() => { started = true; });

  const ppd = () => cv.w / FOV_X;
  const project = (yaw, pitch) => {
    const dx = wrapDeltaYaw(shortestAngleDiff(sensors.yaw, yaw));
    const dy = pitch - sensors.pitch;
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

  function setArcProgress(p) {
    const k = clamp(p, 0, 1);
    if (arcFg) arcFg.style.strokeDashoffset = (ARC_CIRC * (1 - k)).toFixed(2);
    portalBar.style.width = `${(k * 100).toFixed(1)}%`;
  }

  function enterCaptureBeam() {
    phase = 'CAPTURE_BEAM';
    capturePct = 0;
    holdingPortal = false;
    hint.hidden = true;
    stealthBadge.hidden = true;
    portal.hidden = false;
    if (downArrowEl) downArrowEl.hidden = true;
    portal.classList.remove('ready', 'holding', 'locked-aim', 'locked-beam', 'captured', 'breaching');
    portalTxt.textContent = sensors.hasGyro
      ? 'Håll inne på portalen & följ anden i siktet!'
      : 'Håll inne & styr siktet med tummen mot anden!';
    setArcProgress(0);
    captureBase = { yaw: sensors.yaw, pitch: clamp(sensors.pitch + 2, -12, 16) };
    driftAnchor = { dyaw: (Math.random() < 0.5 ? -1 : 1) * 14, dpitch: rand(-6, 8), nextT: sp.t + 1.2 };
    sp.yaw = (captureBase.yaw + driftAnchor.dyaw + 360) % 360;
    sp.pitch = clamp(captureBase.pitch + driftAnchor.dpitch, -20, 24);
    spirit.setMood('dizzy');
    spirit.react('dizzy');
    hud.querySelector('.hc').textContent = 'Fånga i siktet! 🎯';
  }

  function enterGyroDragToSwish() {
    if (phase === 'GYRO_DRAG_TO_SWISH' || phase === 'SWISH_BREACH') return;
    phase = 'GYRO_DRAG_TO_SWISH';
    capturePct = 100;
    holdingPortal = false;
    dragProgress = 0;
    touchDragProgress = 0;
    dragPtrStartY = null;
    lockPitch = sensors.pitch;
    lockBeta = rawBeta;
    const p = project(sp.yaw, sp.pitch);
    lockScreen = { x: clamp(p.x, 48, cv.w - 48), y: clamp(p.y, 84, cv.h * 0.56) };

    beamHandle?.stop?.();
    beamHandle = null;
    portal.classList.remove('holding', 'locked-aim');
    portal.classList.add('ready', 'locked-beam');
    if (downArrowEl) downArrowEl.hidden = false;
    portalTxt.textContent = 'Låst! Luta mobilen neråt — styr ner anden i Swish! ↓';
    setArcProgress(0);
    spirit.setMood('struggle');
    spirit.react('shock', { restoreMood: 'struggle' });
    ctx.audio.playSpiritVoice?.('shock');
    ctx.audio.sfx('chime', 3);
    navigator.vibrate?.([35, 30, 55]);
    hud.querySelector('.hc').textContent = 'Luta mobilen neråt! ↓';
  }

  function enterSwishBreach() {
    if (phase === 'SWISH_BREACH' || ended) return;
    phase = 'SWISH_BREACH';
    breachT = 0;
    breachStep = 0;
    holdingPortal = false;
    beamHandle?.stop?.();
    beamHandle = null;
    if (downArrowEl) downArrowEl.hidden = true;
    portal.classList.remove('ready', 'locked-beam', 'holding', 'locked-aim');
    portal.classList.add('captured');
    setArcProgress(1);
    portalTxt.textContent = '✨ Fångad i Swish!';
    hud.querySelector('.hc').textContent = '✨ Fångad i Swish!';

    const pc = portalCenter();
    parts.burst(pc.x, pc.y, 85, { min: 40, max: 230, size: 5, colors: ['#3fd783', '#7dffb0', '#ffd27a', '#fff'] });
    spirit.set25D({ x: pc.x, y: pc.y, scale: 0.22, alpha: 0, visible: false, trail: false });
    ctx.audio.playCapturePull?.();
    shake(root);
    navigator.vibrate?.(45);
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

  // Portal-interaktion: håll inne i CAPTURE_BEAM, dra neråt som snäll fallback i GYRO_DRAG_TO_SWISH
  portalBtn.addEventListener('pointerdown', (e) => {
    if (ended) return;
    e.stopPropagation();
    ctx.audio.unlock?.();
    if (phase === 'CAPTURE_BEAM') {
      holdingPortal = true;
      fallbackPtr = { x: e.clientX, y: e.clientY };
      portal.classList.add('holding');
      beamHandle = ctx.audio.startCaptureBeam?.() || null;
      try { portalBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    } else if (phase === 'GYRO_DRAG_TO_SWISH') {
      dragPtrStartY = e.clientY;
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
    } else if (phase === 'GYRO_DRAG_TO_SWISH' && dragPtrStartY !== null) {
      const dy = Math.max(0, e.clientY - dragPtrStartY);
      touchDragProgress = Math.max(touchDragProgress, clamp(dy / 96, 0, 1));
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
    } else if (phase === 'GYRO_DRAG_TO_SWISH') {
      dragPtrStartY = null;
    }
  };
  portalBtn.addEventListener('pointerup', endPortalHold);
  portalBtn.addEventListener('pointercancel', endPortalHold);

  // Skärm-klick/drag: skjut glöggpil i HUNT, eller dra fingret neråt över skärmen som fallback i GYRO_DRAG_TO_SWISH
  let screenDragY = null;
  cv.c.addEventListener('pointerdown', (e) => {
    if (ended || !started || freeze) return;
    ctx.audio.unlock?.();
    if (phase === 'GYRO_DRAG_TO_SWISH') {
      screenDragY = e.clientY;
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
    if (phase === 'GYRO_DRAG_TO_SWISH' && screenDragY !== null) {
      const dy = Math.max(0, e.clientY - screenDragY);
      touchDragProgress = Math.max(touchDragProgress, clamp(dy / 120, 0, 1));
    }
  });
  cv.c.addEventListener('pointerup', () => { screenDragY = null; });
  cv.c.addEventListener('pointercancel', () => { screenDragY = null; });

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
    if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', onRawBeta, true);
    sensors.stopForAct2();
    videoEl.classList.remove('active');
    cancelAnimationFrame(raf);
    spirit.destroy();
    setTimeout(done, 240);
  }

  function room() {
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

    g.save();
    g.rotate(sp.t * (activeGreen ? 1.8 : 0.6));
    g.lineWidth = activeGreen ? 3.5 : 2.5;
    g.setLineDash([14, 10]);
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    if (progress > 0.01) {
      g.lineWidth = 4.5;
      g.beginPath();
      g.arc(0, 0, R + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      g.stroke();
    }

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

  function drawOffscreenArrow(g, w, h, p, arrowSide) {
    if (!arrowSide) return;
    const right = arrowSide > 0;
    const ex = right ? w - 28 : 28;
    const ey = clamp(p.y, 90, h - 90);
    g.fillStyle = '#7dffb0'; g.shadowColor = '#7dffb0'; g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(ex + (right ? 18 : -18), ey);
    g.lineTo(ex - (right ? 6 : -6), ey - 20);
    g.lineTo(ex - (right ? 6 : -6), ey + 20);
    g.fill();
    g.shadowBlur = 0;
  }

  function drawLockRing(g, x, y, r) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#3fd783';
    g.shadowColor = '#3fd783';
    g.shadowBlur = 20;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    g.rotate(sp.t * 2.4);
    g.strokeStyle = '#ffd27a';
    g.lineWidth = 2.5;
    g.setLineDash([12, 8]);
    g.beginPath();
    g.arc(0, 0, r + 9, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  function drawBreachBolts(g, cx, cy, intensity) {
    g.save();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + sp.t * 4.5;
      const len = 54 + Math.sin(sp.t * 28 + i * 1.9) * 26 * intensity;
      g.strokeStyle = i % 2 === 0 ? '#ff594f' : '#ffd27a';
      g.shadowColor = g.strokeStyle;
      g.shadowBlur = 14;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, cy);
      const midR = len * 0.5;
      const jitter = Math.sin(sp.t * 42 + i * 3) * 14;
      g.lineTo(cx + Math.cos(a) * midR + jitter, cy + Math.sin(a) * midR - jitter * 0.5);
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      g.stroke();
    }
    g.restore();
  }

  function drawTether(g, x0, y0, x1, y1, progress, lockedIn) {
    const wob = lockedIn ? 22 : 12;
    const midX = (x0 + x1) / 2 + Math.sin(sp.t * 15) * wob;
    const midY = (y0 + y1) / 2 + Math.cos(sp.t * 11) * (wob * 0.45);
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = lockedIn ? 'rgba(63,215,131,0.48)' : 'rgba(255,148,54,0.42)';
    g.lineWidth = lockedIn ? 18 + Math.sin(sp.t * 20) * 3 : 10 + Math.sin(sp.t * 28) * 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();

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

    g.strokeStyle = lockedIn ? '#b8ffda' : '#ffb86c';
    g.lineWidth = lockedIn ? 5.5 : 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(midX, midY, x1, y1);
    g.stroke();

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
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    sensors.update(dt);
    sp.t += dt;
    if (sp.squash > 0) sp.squash = Math.max(0, sp.squash - dt * 1.4);
    if (hapticCooldown > 0) hapticCooldown = Math.max(0, hapticCooldown - dt);
    if (spookHoldT > 0) spookHoldT = Math.max(0, spookHoldT - dt);
    if (spookReactCooldown > 0) spookReactCooldown = Math.max(0, spookReactCooldown - dt);

    // Mjukt lågpassfiltrerad rotationshastighet (°/s)
    const rawSpeed = sensors.angularSpeed || 0;
    camSpeed += (rawSpeed - camSpeed) * Math.min(1, dt * 8);
    const stealthRaw = computeStealthState(camSpeed);
    if (stealthRaw.zone === 'spooked') {
      spookHoldT = 1.05;
      if (phase === 'HUNT' && started && spookReactCooldown <= 0) {
        spookReactCooldown = 2.1;
        spirit.react('laugh');
        ctx.audio.playSpiritVoice?.('laugh');
        sp.ty = (sp.ty + (Math.random() < 0.5 ? -1 : 1) * rand(22, 38) + 360) % 360;
      }
    }
    const effectiveStealth = spookHoldT > 0 && stealthRaw.zone !== 'spooked'
      ? { zone: 'spooked', speedMult: 1.55, label: '⚡ För snabbt — smyg med kameran!', tone: 'orange' }
      : stealthRaw;

    const { g, w, h } = cv;
    g.clearRect(0, 0, w, h);
    if (!isCam()) room(sp.t); else if (!frozenCv) { g.fillStyle = '#0003'; g.fillRect(0, 0, w, h); }

    if (phase === 'HUNT' && started) {
      if (sp.hitCooldown > 0) sp.hitCooldown = Math.max(0, sp.hitCooldown - dt);
      const fleeing = sp.hitCooldown > 0;
      const mult = fleeing ? 1.0 : effectiveStealth.speedMult;
      sp.wanderT += dt * mult;

      stealthBadge.hidden = false;
      stealthBadge.className = `ar-stealth-badge ${effectiveStealth.tone}`;
      stealthBadge.textContent = effectiveStealth.label;

      if (!fleeing && (Math.abs(shortestAngleDiff(sp.yaw, sp.ty)) < 4 || Math.random() < dt * 0.42 * mult)) {
        sp.ty = (sp.yaw + rand(-64, 64) + 360) % 360; sp.tp = rand(-10, 22);
      }
      const dy = shortestAngleDiff(sp.yaw, sp.ty);
      const spd = fleeing ? 140 : 32 * mult;
      sp.yaw = (sp.yaw + Math.sign(dy) * Math.min(Math.abs(dy), spd * dt) + 360) % 360;
      sp.pitch += (sp.tp - sp.pitch) * dt * (fleeing ? 4.5 : 1.7 * mult);
      const targetDepth = fleeing ? 1.18 : (0.82 + 0.32 * (0.5 + 0.5 * Math.sin(sp.wanderT * 1.15)));
      sp.depth += (targetDepth - sp.depth) * dt * 2.5;

      const p = project(sp.yaw, sp.pitch);
      lastArrowSide = stepArrowHysteresis(p.dx, lastArrowSide);
      const radStep = wrapDeltaYaw(p.dx - radarSmoothedDx);
      radarSmoothedDx = wrapDeltaYaw(radarSmoothedDx + radStep * Math.min(1, dt * 10));

      const onScreen = p.x > -24 && p.x < w + 24 && p.y > -24 && p.y < h + 24 && Math.abs(p.dx) < 95;
      if (onScreen) {
        const sy = p.y + Math.sin(sp.wanderT * 3.1) * 7;
        const alpha = fleeing ? 0.5 + 0.4 * Math.abs(Math.sin(sp.t * 24)) : 1;
        const mood = fleeing ? 'shock' : (Math.sin(sp.wanderT * 1.1) > 0.25 ? 'laugh' : 'idle');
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
        drawOffscreenArrow(g, w, h, p, lastArrowSide);
      }

      // Stabil miniradar med mjukdämpad prick
      const rx = 52, ry = h - 120, rr = 38;
      g.fillStyle = '#0008'; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.fill();
      g.strokeStyle = '#7dffb0aa'; g.lineWidth = 2; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.stroke();
      g.fillStyle = '#ffffff33'; g.beginPath(); g.moveTo(rx, ry); g.arc(rx, ry, rr, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.fill();
      const ang = (radarSmoothedDx * Math.PI) / 180 - Math.PI / 2;
      const dist = Math.min(rr - 4, 8 + Math.abs(radarSmoothedDx) / 180 * (rr - 10));
      g.fillStyle = '#7dffb0'; g.beginPath(); g.arc(rx + Math.cos(ang) * dist, ry + Math.sin(ang) * dist, 5, 0, 7); g.fill();
    } else if (phase === 'CAPTURE_BEAM') {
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
      lastArrowSide = stepArrowHysteresis(p.dx, lastArrowSide);
      const reticleX = w * 0.5;
      const reticleY = h * 0.44;
      const reticleR = Math.min(w, h) * 0.19;
      const inReticle = Math.hypot(p.x - reticleX, p.y - reticleY) <= reticleR * 1.12;
      const onScreen = p.x > -30 && p.x < w + 30 && p.y > -30 && p.y < h + 30 && Math.abs(p.dx) < 95;
      const pc = portalCenter();

      drawCaptureReticle(g, reticleX, reticleY, reticleR, holdingPortal, inReticle, capturePct / 100);

      if (holdingPortal && inReticle) {
        capturePct = Math.min(100, capturePct + dt * 36); // ~2,8 s till 100 %
        beamHandle?.update?.(capturePct / 100);
        portal.classList.add('locked-aim');
        portalTxt.textContent = `Låser strålen… ${Math.round(capturePct)}% 💚`;
        spirit.setMood('struggle');
        if (hapticCooldown <= 0) {
          navigator.vibrate?.(12);
          hapticCooldown = 0.35;
        }
        drawTether(g, pc.x, pc.y - 12, p.x, p.y, capturePct / 100, true);
        if (Math.random() < dt * 18) parts.burst(p.x, p.y, 2, { min: 15, max: 70, size: 3, colors: ['#3fd783', '#ffd27a', '#fff'] });
        if (capturePct >= 100) enterGyroDragToSwish();
      } else {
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

      setArcProgress(capturePct / 100);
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
        drawOffscreenArrow(g, w, h, p, lastArrowSide);
      }
    } else if (phase === 'GYRO_DRAG_TO_SWISH') {
      const pc = portalCenter();
      const gyroProg = computeGyroDragProgress(lockPitch, sensors.pitch, 25, lockBeta, rawBeta);
      const targetProg = Math.max(gyroProg, touchDragProgress);
      dragProgress += (targetProg - dragProgress) * Math.min(1, dt * 10);
      if (targetProg >= 0.96 && dragProgress >= 0.90) dragProgress = 1;

      const k = clamp(dragProgress, 0, 1);
      const wobX = Math.sin(sp.t * 14) * 14 * (1 - k * 0.75);
      const sx = lockScreen.x + (pc.x - lockScreen.x) * k + wobX;
      const sy = lockScreen.y + (pc.y - lockScreen.y) * k;

      setArcProgress(k);
      drawTether(g, pc.x, pc.y - 12, sx, sy, 1, true);
      drawLockRing(g, sx, sy, 52 * (1 - k * 0.35));
      spirit.setMood('struggle');
      spirit.set25D({
        x: sx,
        y: sy,
        scale: 1.06 - k * 0.42,
        alpha: 1,
        visible: true,
        trail: true,
      });
      if (Math.random() < dt * (12 + k * 24)) {
        parts.burst(sx, sy, 2, { min: 15, max: 80, size: 3, colors: ['#3fd783', '#ffd27a', '#fff'] });
      }
      if (k >= 1) enterSwishBreach();
    } else if (phase === 'SWISH_BREACH') {
      breachT += dt;
      const pc = portalCenter();
      if (breachT >= 0.9 && breachStep === 0) {
        breachStep = 1;
        portal.classList.remove('captured');
        portal.classList.add('breaching');
        portalTxt.textContent = '⚡ Åh nej! Den slog sig fri — INNE I MOBILEN!';
        hud.querySelector('.hc').textContent = '⚡ Utbrytning!';
        ctx.audio.sfx('boom');
        ctx.audio.sfx('spark');
        ctx.audio.playSpiritVoice?.('laugh');
        ctx.audio.playSpiritVoice?.('escape', { delay: 0.42 });
        shake(root);
        navigator.vibrate?.([60, 40, 80, 40, 100]);
        parts.burst(pc.x, pc.y, 70, { min: 50, max: 240, size: 5, colors: ['#ff594f', '#ffd27a', '#fff'] });
      }
      if (breachStep === 1) {
        drawBreachBolts(g, pc.x, pc.y, 1);
        if (Math.random() < dt * 26) {
          parts.burst(pc.x, pc.y, 3, { min: 40, max: 180, size: 4, colors: ['#ff594f', '#ffd27a', '#fff'] });
        }
      }
      if (breachT >= 1.95) {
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
    getState() {
      return {
        phase,
        hits,
        yaw: sp.yaw,
        pitch: sp.pitch,
        capturePct,
        dragProgress,
        breachT,
        breachStep,
        lastArrowSide,
        camSpeed,
      };
    },
    triggerHitForTest() {
      if (phase === 'HUNT') onHit(project(sp.yaw, sp.pitch));
    },
    holdBeamForTest(hold = true) {
      holdingPortal = hold;
      if (hold && phase === 'CAPTURE_BEAM') {
        captureBase = { yaw: sensors.yaw, pitch: sensors.pitch };
        sp.yaw = sensors.yaw;
        sp.pitch = sensors.pitch;
      }
    },
    dragDownForTest(progress = 1) {
      if (phase === 'GYRO_DRAG_TO_SWISH') touchDragProgress = clamp(progress, 0, 1);
    },
    destroy() {
      ended = true;
      beamHandle?.stop?.();
      ctx.audio.stopCaptureBeam?.();
      if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', onRawBeta, true);
      cancelAnimationFrame(raf);
      spirit.destroy();
      cv.destroy();
      root.remove();
      videoEl.classList.remove('active');
    },
  };
}
