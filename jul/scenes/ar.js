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

/** Hård skärmklampning under CAPTURE_BEAM så anden aldrig kan glida utanför bild. */
export function clampBeamScreenPos(nx, ny) {
  return {
    nx: clamp(Number.isFinite(nx) ? nx : 0.5, 0.20, 0.80),
    ny: clamp(Number.isFinite(ny) ? ny : 0.44, 0.20, 0.66),
  };
}

/** Mjuk gyro-styrning med dödzon (default 2,5°) som i Spotify. */
export function gyroSteerWithDeadzone(deg, deadzone = 2.5, maxDeg = 22) {
  const d = Number(deg) || 0;
  const abs = Math.abs(d);
  if (abs <= deadzone) return 0;
  return Math.sign(d) * clamp((abs - deadzone) / Math.max(1, maxDeg - deadzone), 0, 1);
}

const MP_VISION_VERSION = '0.10.14';
const MP_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VISION_VERSION}/vision_bundle.mjs`;
const MP_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VISION_VERSION}/wasm`;
const MP_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

/**
 * Räknar ut exakt synlig rektangel (sx, sy, sw, sh) i <video> (videoW × videoH)
 * vid CSS object-fit: cover i en yta med storlek (stageW × stageH).
 */
export function computeVideoCoverCrop(videoW, videoH, stageW, stageH) {
  const vw = Number(videoW) || 0;
  const vh = Number(videoH) || 0;
  const rw = Number(stageW) || 0;
  const rh = Number(stageH) || 0;
  if (vw <= 0 || vh <= 0 || rw <= 0 || rh <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, vw), sh: Math.max(0, vh) };
  }
  const scale = Math.max(rw / vw, rh / vh);
  const sw = clamp(rw / scale, 0, vw);
  const sh = clamp(rh / scale, 0, vh);
  const sx = clamp((vw - sw) / 2, 0, vw - sw);
  const sy = clamp((vh - sh) / 2, 0, vh - sh);
  return { sx, sy, sw, sh };
}

/**
 * Generös person-träffzon från normaliserad ansiktsruta { x, y, w, h } i [0..1]:
 * ±0.65w i sidled, +0.45h uppåt, +2.2h nedåt (hals, axlar & överkropp), klampad till [0..1].
 */
export function hitTestPersonBox(tapNormX, tapNormY, faceBoxNorm) {
  if (!faceBoxNorm) return false;
  const x = Number(faceBoxNorm.x);
  const y = Number(faceBoxNorm.y);
  const w = Number(faceBoxNorm.w ?? faceBoxNorm.width);
  const h = Number(faceBoxNorm.h ?? faceBoxNorm.height);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return false;
  }
  if (!Number.isFinite(tapNormX) || !Number.isFinite(tapNormY)) return false;
  const left = clamp(x - 0.65 * w, 0, 1);
  const right = clamp(x + w + 0.65 * w, 0, 1);
  const top = clamp(y - 0.45 * h, 0, 1);
  const bottom = clamp(y + h + 2.2 * h, 0, 1);
  return tapNormX >= left && tapNormX <= right && tapNormY >= top && tapNormY <= bottom;
}

/** Lättviktig, helt tyst ansiktsdetektor (låst MediaPipe vision_bundle + CPU-delegate, ev. native fallback). */
function createFaceDetector(onStatus) {
  let mpDetector = null;
  let nativeDetector = null;
  let initPromise = null;

  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      nativeDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 6 });
    } catch { /* ignorera trasig native API */ }
  }

  const det = {
    status: 'LOADING',
    error: '',
    get ready() {
      return Boolean(mpDetector || nativeDetector);
    },
    init() {
      if (initPromise) return initPromise;
      det.status = 'LOADING';
      onStatus?.();
      initPromise = (async () => {
        try {
          const mp = await import(MP_BUNDLE_URL);
          const fs = await mp.FilesetResolver.forVisionTasks(MP_WASM_URL);
          mpDetector = await mp.FaceDetector.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MP_MODEL_URL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.35,
          });
          det.status = 'READY (mp)';
          det.error = '';
        } catch (err) {
          det.error = String(err?.message || err || 'init error').slice(0, 64);
          det.status = nativeDetector ? 'READY (native)' : 'FALLBACK';
        }
        onStatus?.();
      })();
      return initPromise;
    },
    async detect(cv) {
      if (mpDetector) {
        try {
          const res = mpDetector.detect(cv);
          return (res?.detections || [])
            .map((d) => d?.boundingBox)
            .filter(Boolean)
            .map((b) => ({ x: b.originX, y: b.originY, width: b.width, height: b.height }));
        } catch {
          /* fall vidare till ev. native fallback */
        }
      }
      if (nativeDetector) {
        try {
          const faces = await nativeDetector.detect(cv);
          return (faces || [])
            .map((f) => f?.boundingBox)
            .filter(Boolean)
            .map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height }));
        } catch {
          return [];
        }
      }
      return [];
    },
  };
  return det;
}

export function mountAR(ctx, { sensors, videoEl, arStart, done, freePlay = false, onBack } = {}) {
  const root = el('div', 'scene ar-scene' + (freePlay ? ' is-freeplay' : ''));
  const cv = fullCanvas(root);
  const hud = el('div', 'hud', '<span class="hc">Träff 0/5</span>');
  const stealthBadge = el('div', 'ar-stealth-badge emerald', '🤫 Smyger bra — anden lugnar sig');
  const hint = el('div', 'sub ar-hint', 'Tryck direkt på anden för att skjuta en glöggpil! 🍷');
  root.append(hud, stealthBadge, hint);
  if (freePlay) {
    const backBtn = el('button', 'ar-back-btn', '← Jul-OS');
    backBtn.type = 'button';
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ended) return;
      ctx.audio.sfx('tap');
      ended = true;
      clearPersonFreeze();
      clearTimeout(bubbleTimer);
      bubble?.remove();
      bubble = null;
      beamHandle?.stop?.();
      ctx.audio.stopCaptureBeam?.();
      if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', onRawBeta, true);
      sensors.stopForAct2?.();
      videoEl.classList.remove('active');
      cancelAnimationFrame(raf);
      spirit.destroy();
      if (onBack) onBack();
      else done?.();
    });
    root.appendChild(backBtn);
  }

  const loc = typeof window !== 'undefined' ? window.location : globalThis.location;
  const debugMode = new URLSearchParams(loc?.search || '').get('debug') === '1';
  let debugEl = null;
  let lastDebugShot = null;
  const refreshDebug = () => {
    if (!debugEl) return;
    const base = `FACE: ${detector.status}`;
    const shot = lastDebugShot
      ? ` | faces:${lastDebugShot.faces} hit:${lastDebugShot.hit ? 'yes' : 'no'} (${lastDebugShot.ms}ms)`
      : '';
    const err = detector.error ? ` | ${detector.error}` : '';
    debugEl.textContent = base + shot + err;
  };
  if (debugMode) {
    debugEl = el('div', 'ar-debug', 'FACE: LOADING');
    root.appendChild(debugEl);
  }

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
  const detector = createFaceDetector(refreshDebug);
  const snapCv = document.createElement('canvas');
  const snapCtx = snapCv.getContext('2d');

  const sp = { yaw: 0, pitch: 5, ty: 40, tp: 5, t: 0, wanderT: 0, hitCooldown: 0, squash: 0, depth: 1 };
  const darts = [];
  let phase = 'HUNT'; // 'HUNT' | 'CAPTURE_BEAM' | 'GYRO_DRAG_TO_SWISH' | 'SWISH_BREACH'
  let hits = 0, freeze = null, bubble = null, ended = false, last = performance.now(), raf = 0, lineIdx = 0, started = false;
  let frozenCv = null;
  let freezeTimer = 0;
  let bubbleTimer = 0;
  let personCooldownT = 0;

  // Radar-hysteres & smyg-state
  let lastArrowSide = 0; // -1 | 0 | 1
  let radarSmoothedDx = 0;
  let camSpeed = 0;
  let spookHoldT = 0;
  let spookReactCooldown = 0;

  // Gyro-fångststråle (låst i skärmkoordinater) + fysisk gyro-sänkning state
  let holdingPortal = false;
  let capturePct = 0; // 0..100
  let beamHandle = null;
  let hapticCooldown = 0;
  let fallbackPtr = { x: null, y: null };
  let captureBase = { yaw: 0, pitch: 4 };
  let beamPos = { nx: 0.5, ny: 0.44, vx: 0, vy: 0 };
  let beamPull = { ax: 0.24, ay: -0.16, nextT: 0 };
  let beamSteer = { x: 0, y: 0 };
  let fallbackBeamSteer = { x: 0, y: 0 };
  let lastInReticle = true;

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

  const isCam = () => sensors.mode === 'ar' && sensors.hasCamera;
  if (isCam()) detector.init();
  refreshDebug();

  arStart.then(() => {
    started = true;
    if (isCam()) {
      videoEl.classList.add('active');
      detector.init();
    }
    sensors.recenter();
  });
  arStart.catch(() => { started = true; });

  const ppd = () => cv.w / FOV_X;
  const project = (yaw, pitch) => {
    const dx = wrapDeltaYaw(shortestAngleDiff(sensors.yaw, yaw));
    const dy = pitch - sensors.pitch;
    return { x: cv.w / 2 + dx * ppd(), y: cv.h * 0.44 - dy * ppd(), dx, dy };
  };

  function relocate() {
    const away = (sensors.yaw + (Math.random() < 0.5 ? -1 : 1) * rand(65, 110) + 360) % 360;
    sp.ty = away; sp.tp = rand(-10, 22);
    spirit.triggerSquash(0.55);
  }

  function say(text, ms) {
    clearTimeout(bubbleTimer);
    bubble?.remove();
    bubble = el('div', 'bubble', text);
    root.appendChild(bubble);
    bubbleTimer = setTimeout(() => { bubble?.remove(); bubble = null; }, ms);
  }

  function clearPersonFreeze() {
    clearTimeout(freezeTimer);
    freezeTimer = 0;
    if (frozenCv) {
      frozenCv.remove();
      frozenCv = null;
    }
    if (freeze) {
      freeze = null;
      personCooldownT = 1.5;
    }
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
      ? 'Håll inne på portalen & balansera anden i cirkeln!'
      : 'Håll inne & styr anden till cirkelns mitt!';
    setArcProgress(0);
    captureBase = { yaw: sensors.yaw, pitch: sensors.pitch };
    beamPos = { nx: 0.5, ny: 0.44, vx: 0, vy: 0 };
    const ang = rand(0, Math.PI * 2);
    beamPull = { ax: Math.cos(ang) * 0.24, ay: Math.sin(ang) * 0.18, nextT: sp.t + 1.3 };
    beamSteer = { x: 0, y: 0 };
    fallbackBeamSteer = { x: 0, y: 0 };
    lastInReticle = true;
    spirit.setMood('dizzy');
    spirit.react('dizzy');
    hud.querySelector('.hc').textContent = 'Balansera i cirkeln! 🎯';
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
    const clamped = clampBeamScreenPos(beamPos.nx, beamPos.ny);
    lockScreen = { x: clamped.nx * cv.w, y: clamped.ny * cv.h };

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
    const scale = 1 / Math.max(120, Math.min(cv.w, cv.h) * 0.42);
    fallbackBeamSteer.x = clamp(fallbackBeamSteer.x + dx * scale, -1.2, 1.2);
    fallbackBeamSteer.y = clamp(fallbackBeamSteer.y + dy * scale, -1.2, 1.2);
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
    if (ended || phase !== 'HUNT' || freeze || personCooldownT > 0) return;
    if (!isCam() || !videoEl.videoWidth || !videoEl.videoHeight || !snapCtx || !cv.w || !cv.h) return;
    if (!detector.ready) {
      detector.init();
      lastDebugShot = { faces: 0, hit: false, ms: 0 };
      refreshDebug();
      return;
    }

    const crop = computeVideoCoverCrop(videoEl.videoWidth, videoEl.videoHeight, cv.w, cv.h);
    const maxSide = 480;
    const aspect = cv.w / Math.max(1, cv.h);
    const snapW = cv.w >= cv.h ? maxSide : Math.max(1, Math.round(maxSide * aspect));
    const snapH = cv.w >= cv.h ? Math.max(1, Math.round(maxSide / aspect)) : maxSide;
    if (snapCv.width !== snapW || snapCv.height !== snapH) {
      snapCv.width = snapW;
      snapCv.height = snapH;
    }
    snapCtx.drawImage(videoEl, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, snapW, snapH);

    const t0 = performance.now();
    let rawFaces = [];
    try {
      rawFaces = await detector.detect(snapCv);
    } catch {
      rawFaces = [];
    }
    const ms = Math.max(0, Math.round(performance.now() - t0));
    if (ended || phase !== 'HUNT' || freeze) return;

    const facesNorm = rawFaces
      .map((b) => ({
        x: (b.x ?? b.originX ?? 0) / snapW,
        y: (b.y ?? b.originY ?? 0) / snapH,
        w: (b.width ?? b.w ?? 0) / snapW,
        h: (b.height ?? b.h ?? 0) / snapH,
      }))
      .filter((b) => b.w > 0 && b.h > 0);

    const tapNormX = clamp(px / cv.w, 0, 1);
    const tapNormY = clamp(py / cv.h, 0, 1);

    let hitFace = null;
    let bestDist = Infinity;
    for (const f of facesNorm) {
      if (!hitTestPersonBox(tapNormX, tapNormY, f)) continue;
      const d = Math.hypot(tapNormX - (f.x + f.w / 2), tapNormY - (f.y + f.h / 2));
      if (d < bestDist) {
        bestDist = d;
        hitFace = f;
      }
    }

    lastDebugShot = { faces: facesNorm.length, hit: Boolean(hitFace), ms };
    refreshDebug();
    if (!hitFace) return;

    const cxPct = clamp((hitFace.x + hitFace.w / 2) * 100, 0, 100);
    const cyPct = clamp((hitFace.y + hitFace.h / 2) * 100, 0, 100);
    const fx = (cxPct / 100) * cv.w;
    const fy = (cyPct / 100) * cv.h;

    const full = document.createElement('canvas');
    full.width = cv.w;
    full.height = cv.h;
    full.className = 'fill ar-freeze';
    full.getContext('2d').drawImage(snapCv, 0, 0, cv.w, cv.h);
    full.style.transformOrigin = `${cxPct.toFixed(2)}% ${cyPct.toFixed(2)}%`;
    full.style.transform = 'scale(1)';
    root.insertBefore(full, cv.c);
    frozenCv = full;
    freeze = { elapsed: 0, dur: 1.6 };
    spirit.set25D({ visible: false, trail: false });

    requestAnimationFrame(() => {
      if (!ended && frozenCv === full) full.style.transform = 'scale(1.65)';
    });

    parts.burst(px, py, 36, { min: 40, max: 220, size: 6, colors: ['#8b1a2b', '#b8253f', '#ffd27a', '#fff'] });
    parts.burst(fx, fy, 32, { min: 30, max: 180, size: 5, colors: ['#8b1a2b', '#ffd27a', '#fff'] });
    ctx.audio.playSpiritVoice?.('shock');
    ctx.audio.sfx('boom');
    ctx.audio.sfx('glitter');
    shake(root);
    say(LINES[lineIdx++ % LINES.length], 1600);
    clearTimeout(freezeTimer);
    freezeTimer = setTimeout(clearPersonFreeze, 1650);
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
    clearPersonFreeze();
    clearTimeout(bubbleTimer);
    bubble?.remove();
    bubble = null;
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
    if (personCooldownT > 0) personCooldownT = Math.max(0, personCooldownT - dt);
    if (freeze) {
      freeze.elapsed += dt;
      if (freeze.elapsed >= freeze.dur) clearPersonFreeze();
    }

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
      if (!freeze) sp.wanderT += dt * mult;

      stealthBadge.hidden = false;
      stealthBadge.className = `ar-stealth-badge ${effectiveStealth.tone}`;
      stealthBadge.textContent = effectiveStealth.label;

      if (!freeze) {
        if (!fleeing && (Math.abs(shortestAngleDiff(sp.yaw, sp.ty)) < 4 || Math.random() < dt * 0.42 * mult)) {
          sp.ty = (sp.yaw + rand(-64, 64) + 360) % 360; sp.tp = rand(-10, 22);
        }
        const dy = shortestAngleDiff(sp.yaw, sp.ty);
        const spd = fleeing ? 140 : 32 * mult;
        sp.yaw = (sp.yaw + Math.sign(dy) * Math.min(Math.abs(dy), spd * dt) + 360) % 360;
        sp.pitch += (sp.tp - sp.pitch) * dt * (fleeing ? 4.5 : 1.7 * mult);
        const targetDepth = fleeing ? 1.18 : (0.82 + 0.32 * (0.5 + 0.5 * Math.sin(sp.wanderT * 1.15)));
        sp.depth += (targetDepth - sp.depth) * dt * 2.5;
      }

      const p = project(sp.yaw, sp.pitch);
      lastArrowSide = stepArrowHysteresis(p.dx, lastArrowSide);
      const radStep = wrapDeltaYaw(p.dx - radarSmoothedDx);
      radarSmoothedDx = wrapDeltaYaw(radarSmoothedDx + radStep * Math.min(1, dt * 10));

      const onScreen = !freeze && p.x > -24 && p.x < w + 24 && p.y > -24 && p.y < h + 24 && Math.abs(p.dx) < 95;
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
        if (!freeze) drawOffscreenArrow(g, w, h, p, lastArrowSide);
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
      if (sp.t >= beamPull.nextT) {
        const ang = rand(0, Math.PI * 2);
        beamPull = { ax: Math.cos(ang) * 0.25, ay: Math.sin(ang) * 0.19, nextT: sp.t + rand(1.15, 1.85) };
      }
      const rawYawDiff = wrapDeltaYaw(shortestAngleDiff(captureBase.yaw, sensors.yaw));
      const rawPitchDiff = sensors.pitch - captureBase.pitch;
      const gx = gyroSteerWithDeadzone(rawYawDiff, 2.5, 22);
      const gy = -gyroSteerWithDeadzone(rawPitchDiff, 2.5, 18);
      beamSteer.x += (gx - beamSteer.x) * Math.min(1, dt * 6);
      beamSteer.y += (gy - beamSteer.y) * Math.min(1, dt * 6);
      fallbackBeamSteer.x *= Math.exp(-dt * 3.5);
      fallbackBeamSteer.y *= Math.exp(-dt * 3.5);

      if (holdingPortal) {
        const pullX = beamPull.ax + Math.sin(sp.t * 2.1) * 0.12;
        const pullY = beamPull.ay + Math.cos(sp.t * 2.4) * 0.09;
        const parryX = (beamSteer.x + fallbackBeamSteer.x) * 0.65;
        const parryY = (beamSteer.y + fallbackBeamSteer.y) * 0.55;
        const fx = pullX - parryX + (0.5 - beamPos.nx) * 0.42;
        const fy = pullY - parryY + (0.44 - beamPos.ny) * 0.42;
        beamPos.vx = (beamPos.vx + fx * dt) * Math.exp(-dt * 4.2);
        beamPos.vy = (beamPos.vy + fy * dt) * Math.exp(-dt * 4.2);
        beamPos.nx += beamPos.vx * dt;
        beamPos.ny += beamPos.vy * dt;
      } else {
        const idleNx = 0.5 + Math.sin(sp.t * 1.4) * 0.14;
        const idleNy = 0.42 + Math.cos(sp.t * 1.7) * 0.09;
        beamPos.nx += (idleNx - beamPos.nx) * Math.min(1, dt * 2.2);
        beamPos.ny += (idleNy - beamPos.ny) * Math.min(1, dt * 2.2);
        beamPos.vx *= Math.exp(-dt * 6);
        beamPos.vy *= Math.exp(-dt * 6);
      }

      const clamped = clampBeamScreenPos(beamPos.nx, beamPos.ny);
      if (clamped.nx !== beamPos.nx) beamPos.vx = 0;
      if (clamped.ny !== beamPos.ny) beamPos.vy = 0;
      beamPos.nx = clamped.nx;
      beamPos.ny = clamped.ny;

      const px = beamPos.nx * w;
      const py = beamPos.ny * h;
      const reticleX = w * 0.5;
      const reticleY = h * 0.44;
      const reticleR = Math.min(w, h) * 0.19;
      const inReticle = Math.hypot(px - reticleX, py - reticleY) <= reticleR * 1.08;
      lastInReticle = inReticle;
      const pc = portalCenter();

      drawCaptureReticle(g, reticleX, reticleY, reticleR, holdingPortal, inReticle, capturePct / 100);

      if (holdingPortal && inReticle) {
        capturePct = Math.min(100, capturePct + dt * 33.4); // ~3,0 s till 100 %
        beamHandle?.update?.(capturePct / 100);
        portal.classList.add('locked-aim');
        portalTxt.textContent = `Balansera i cirkeln… ${Math.round(capturePct)}% 💚`;
        spirit.setMood('struggle');
        if (hapticCooldown <= 0) {
          navigator.vibrate?.(12);
          hapticCooldown = 0.38;
        }
        drawTether(g, pc.x, pc.y - 12, px, py, capturePct / 100, true);
        if (Math.random() < dt * 16) parts.burst(px, py, 2, { min: 15, max: 70, size: 3, colors: ['#3fd783', '#ffd27a', '#fff'] });
        if (capturePct >= 100) enterGyroDragToSwish();
      } else {
        capturePct = Math.max(0, capturePct - dt * 8); // mjuk minskning (~8 %/s), aldrig hård reset
        portal.classList.remove('locked-aim');
        spirit.setMood('dizzy');
        if (holdingPortal) {
          beamHandle?.update?.(0.15);
          drawTether(g, pc.x, pc.y - 12, px, py, capturePct / 100, false);
          portalTxt.textContent = sensors.hasGyro
            ? 'Luta mobilen mjukt — håll kvar anden i cirkeln! 🎯'
            : 'Dra försiktigt för att hålla anden i cirkeln! 🎯';
        } else {
          portalTxt.textContent = sensors.hasGyro
            ? 'Håll inne på portalen & balansera anden i cirkeln!'
            : 'Håll inne & styr anden till cirkelns mitt!';
        }
      }

      setArcProgress(capturePct / 100);
      spirit.set25D({
        x: px,
        y: py + Math.sin(sp.t * 4.5) * 4,
        scale: holdingPortal && inReticle ? 1.06 + Math.sin(sp.t * 18) * 0.04 : 1.0,
        alpha: 1,
        visible: true,
        trail: true,
      });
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
        nx: beamPos.nx,
        ny: beamPos.ny,
        x: beamPos.nx * cv.w,
        y: beamPos.ny * cv.h,
        inReticle: lastInReticle,
        capturePct,
        dragProgress,
        breachT,
        breachStep,
        lastArrowSide,
        camSpeed,
        frozen: Boolean(freeze),
        personCooldownT,
        debugVisible: Boolean(debugEl),
      };
    },
    triggerHitForTest() {
      if (phase === 'HUNT') onHit(project(sp.yaw, sp.pitch));
    },
    holdBeamForTest(hold = true) {
      holdingPortal = hold;
      if (hold && phase === 'CAPTURE_BEAM') {
        captureBase = { yaw: sensors.yaw, pitch: sensors.pitch };
        beamPos = { nx: 0.5, ny: 0.44, vx: 0, vy: 0 };
      }
    },
    dragDownForTest(progress = 1) {
      if (phase === 'GYRO_DRAG_TO_SWISH') touchDragProgress = clamp(progress, 0, 1);
    },
    destroy() {
      ended = true;
      clearPersonFreeze();
      clearTimeout(bubbleTimer);
      bubble?.remove();
      bubble = null;
      beamHandle?.stop?.();
      ctx.audio.stopCaptureBeam?.();
      if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', onRawBeta, true);
      if (freePlay) sensors.stopForAct2?.();
      cancelAnimationFrame(raf);
      spirit.destroy();
      cv.destroy();
      root.remove();
      videoEl.classList.remove('active');
    },
  };
}
