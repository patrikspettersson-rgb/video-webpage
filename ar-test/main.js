/**
 * main.js — 60 FPS Canvas renderer, HUD binding, Trim panel, and game loop (Fas 1)
 * wiring together SoundEngine, SensorController, and SpiritGame.
 */

import { SoundEngine } from './audio.js';
import { SensorController, shortestAngleDiff } from './sensors.js';
import {
  SpiritGame,
  DEFAULT_CONFIG,
  FROST_UNLOCK_THRESHOLD,
  PORTAL_RADIUS_DEG,
  angularDistance,
} from './game.js';

// ==================== DOM ELEMENTS ====================
const videoEl = document.getElementById('camera-feed');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const victoryScreen = document.getElementById('victory-screen');
const hudEl = document.getElementById('hud');

const btnStartAr = document.getElementById('btn-start-ar');
const btnStart2d = document.getElementById('btn-start-2d');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnVictoryTrim = document.getElementById('btn-victory-trim');

const hudTimer = document.getElementById('hud-timer');
const hudStage = document.getElementById('hud-stage');
const btnRecenter = document.getElementById('btn-recenter');
const btnMode = document.getElementById('btn-mode');
const btnMute = document.getElementById('btn-mute');
const btnTrim = document.getElementById('btn-trim');
const statusBanner = document.getElementById('status-banner');

const frostBarWrap = document.getElementById('frost-bar-wrap');
const frostPct = document.getElementById('frost-pct');
const frostFill = document.getElementById('frost-fill');

const btnDart = document.getElementById('btn-dart');
const btnDartLabel = document.getElementById('btn-dart-label');
const btnDartSub = document.getElementById('btn-dart-sub');

const btnFrost = document.getElementById('btn-frost');
const btnFrostLabel = document.getElementById('btn-frost-label');
const btnFrostSub = document.getElementById('btn-frost-sub');

// Victory stats
const statTime = document.getElementById('stat-time');
const statHits = document.getElementById('stat-hits');
const statMelts = document.getElementById('stat-melts');
const statMode = document.getElementById('stat-mode');

// Trim panel
const trimPanel = document.getElementById('trim-panel');
const btnCloseTrim = document.getElementById('btn-close-trim');
const btnCopyConfig = document.getElementById('btn-copy-config');
const btnResetConfig = document.getElementById('btn-reset-config');
const configFallbackWrap = document.getElementById('config-fallback-wrap');
const configFallback = document.getElementById('config-fallback');

const dbgMode = document.getElementById('dbg-mode');
const dbgGyro = document.getElementById('dbg-gyro');
const dbgYaw = document.getElementById('dbg-yaw');
const dbgPitch = document.getElementById('dbg-pitch');
const dbgSpeed = document.getElementById('dbg-speed');
const dbgSpirit = document.getElementById('dbg-spirit');

const SLIDERS = [
  { key: 'gyroSmoothing', unit: '', el: document.getElementById('slider-gyroSmoothing'), valEl: document.getElementById('val-gyroSmoothing') },
  { key: 'stealthLockTime', unit: ' s', el: document.getElementById('slider-stealthLockTime'), valEl: document.getElementById('val-stealthLockTime') },
  { key: 'dartSpeed', unit: ' /s', el: document.getElementById('slider-dartSpeed'), valEl: document.getElementById('val-dartSpeed') },
  { key: 'calmPerHit', unit: '%', el: document.getElementById('slider-calmPerHit'), valEl: document.getElementById('val-calmPerHit') },
  { key: 'tensionSweetMin', unit: '°', el: document.getElementById('slider-tensionSweetMin'), valEl: document.getElementById('val-tensionSweetMin') },
  { key: 'tensionSweetMax', unit: '°', el: document.getElementById('slider-tensionSweetMax'), valEl: document.getElementById('val-tensionSweetMax') },
  { key: 'pullResistance', unit: '', el: document.getElementById('slider-pullResistance'), valEl: document.getElementById('val-pullResistance') },
  { key: 'frostDuration', unit: ' s', el: document.getElementById('slider-frostDuration'), valEl: document.getElementById('val-frostDuration') },
  { key: 'totalStages', unit: '', el: document.getElementById('slider-totalStages'), valEl: document.getElementById('val-totalStages') },
  { key: 'obstacleCount', unit: ' st', el: document.getElementById('slider-obstacleCount'), valEl: document.getElementById('val-obstacleCount') },
];

// ==================== CORE INSTANCES ====================
const sound = new SoundEngine();
const game = new SpiritGame(DEFAULT_CONFIG);

let toastMessage = null;
let toastTone = '';
let toastTimer = 0;

function showBannerToast(msg, tone = '', duration = 2.4) {
  toastMessage = msg;
  toastTone = tone;
  toastTimer = duration;
}

const sensors = new SensorController({
  videoEl,
  panTargetEl: canvas,
  onModeChange: ({ mode, reason }) => {
    videoEl.classList.toggle('active', mode === 'ar' && sensors.hasCamera);
    btnMode.textContent = mode === 'ar' ? '📷 AR' : '🛋️ 2D';
    if (game.status === 'playing') {
      game.recordMode(mode);
    }
    if (reason) {
      showBannerToast(reason, 'tone-gold', 3.4);
    }
  },
});

// ==================== PROCEDURAL 2D WINTER SKY ASSETS ====================
const STARS = Array.from({ length: 130 }, () => ({
  yaw: Math.random() * 360,
  pitch: -6 + Math.random() * 52,
  size: 0.8 + Math.random() * 1.9,
  phase: Math.random() * Math.PI * 2,
  twinkleSpeed: 1.2 + Math.random() * 2.8,
}));

const SNOWFLAKES = Array.from({ length: 55 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 1.0 + Math.random() * 2.2,
  vy: 0.03 + Math.random() * 0.06,
  drift: (Math.random() - 0.5) * 0.025,
  phase: Math.random() * Math.PI * 2,
}));

// ==================== INPUT STATE ====================
let frostHeldAR = false;
let frostToggle2D = false;
let frostPointerId = null;
let preferredStartMode = '2d';

// ==================== CANVAS SIZING & 360° PROJECTION ====================
let viewW = window.innerWidth;
let viewH = window.innerHeight;
const FOV_X = 64;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function getPixelsPerDeg() {
  return viewW / FOV_X;
}

function projectPoint(yaw, pitch, viewYaw, viewPitch) {
  const dxDeg = shortestAngleDiff(viewYaw, yaw);
  const dyDeg = pitch - viewPitch;
  const ppd = getPixelsPerDeg();
  const x = viewW * 0.5 + dxDeg * ppd;
  const y = viewH * 0.5 - dyDeg * ppd;
  const margin = 90;
  const visible =
    Math.abs(dxDeg) < 95 &&
    x >= -margin &&
    x <= viewW + margin &&
    y >= -margin &&
    y <= viewH + margin;
  return { x, y, dxDeg, dyDeg, visible };
}

// ==================== FORMAT HELPERS ====================
function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function syncSlidersFromConfig() {
  const cfg = game.getConfig();
  sensors.setGyroSmoothing(cfg.gyroSmoothing);
  for (const s of SLIDERS) {
    s.el.value = String(cfg[s.key]);
    s.valEl.textContent = `${cfg[s.key]}${s.unit}`;
  }
  configFallback.value = JSON.stringify(cfg, null, 2);
}

// ==================== START / RESTART / MODE FLOW ====================
async function beginGame(requestedMode) {
  sound.unlock();
  sound.playUiTap();

  preferredStartMode = requestedMode;
  frostHeldAR = false;
  frostToggle2D = false;
  frostPointerId = null;

  if (requestedMode === 'ar') {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
  } else {
    sensors.start2D();
  }

  sensors.recenter();
  sensors.setGyroSmoothing(game.getConfig().gyroSmoothing);
  game.start(sensors.mode);

  startScreen.classList.add('hidden');
  victoryScreen.classList.add('hidden');
  hudEl.classList.remove('hidden');

  if (sensors.mode === 'ar') {
    showBannerToast('🫥 Smyg lugnt mot rimfrostskuggan och håll stilla ~0,8 s!', '', 3.2);
  } else {
    showBannerToast('🫥 Svep lugnt till rimfrostskuggan och håll siktet stilla ~0,8 s!', '', 3.4);
  }
}

btnStartAr.addEventListener('click', () => beginGame('ar'));
btnStart2d.addEventListener('click', () => beginGame('2d'));
btnPlayAgain.addEventListener('click', () => beginGame(preferredStartMode));

btnVictoryTrim.addEventListener('click', () => {
  sound.playUiTap();
  syncSlidersFromConfig();
  trimPanel.classList.remove('hidden');
});

btnRecenter.addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  sensors.recenter();
  showBannerToast('🌀 Swish-portalen nollställd rakt framför dig!', 'tone-trap', 2.0);
});

btnMode.addEventListener('click', async () => {
  sound.unlock();
  sound.playUiTap();
  frostHeldAR = false;
  frostToggle2D = false;
  if (sensors.mode === 'ar') {
    sensors.start2D('Växlade till 2D-soffläge.');
    preferredStartMode = '2d';
  } else {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
    if (res.mode === 'ar') {
      showBannerToast('📷 AR-skanner aktiv!', 'tone-trap', 2.0);
    }
  }
});

btnMute.addEventListener('click', () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  btnMute.textContent = sound.muted ? '🔇' : '🔊';
  if (!sound.muted) sound.playUiTap();
});

btnTrim.addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  syncSlidersFromConfig();
  trimPanel.classList.toggle('hidden');
});

btnCloseTrim.addEventListener('click', () => {
  sound.playUiTap();
  trimPanel.classList.add('hidden');
});

// ==================== ONE-HANDED GAME CONTROLS ====================
btnDart.addEventListener('click', () => {
  sound.unlock();
  const res = game.fireDart(sensors.yaw, sensors.pitch);
  if (res.ok) {
    sound.playDartFire();
  } else if (res.reason === 'stealth') {
    sound.playUiTap();
    showBannerToast('🫥 Smyg lugnt nära skuggan (~0,8 s) för att avslöja anden!', 'tone-gold', 2.0);
  }
});

function handleFrostPointerDown(e) {
  e.preventDefault();
  sound.unlock();

  if (sensors.mode === '2d') {
    // 2D couch mode: simple Lock / Release toggle!
    if (game.beamLocked || frostToggle2D) {
      frostToggle2D = false;
      sound.playUiTap();
    } else if (game.canLockFrost()) {
      frostToggle2D = true;
    } else {
      sound.playUiTap();
      showBannerToast('Skjut glöggpilar först tills stökigheten är under 30 %!', 'tone-gold', 2.0);
    }
    return;
  }

  // AR mode: press & hold while tilting/turning phone
  frostHeldAR = true;
  frostPointerId = e.pointerId;
  try {
    btnFrost.setPointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
  if (!game.canLockFrost() && !game.beamLocked) {
    sound.playUiTap();
    showBannerToast('Skjut glöggpilar först tills stökigheten är under 30 %!', 'tone-gold', 2.0);
  }
}

function handleFrostPointerUp(e) {
  if (sensors.mode === '2d') return;
  if (frostPointerId !== null && e.pointerId !== undefined && e.pointerId !== frostPointerId) {
    return;
  }
  frostHeldAR = false;
  frostPointerId = null;
}

btnFrost.addEventListener('pointerdown', handleFrostPointerDown);
btnFrost.addEventListener('pointerup', handleFrostPointerUp);
btnFrost.addEventListener('pointercancel', handleFrostPointerUp);
btnFrost.addEventListener('lostpointercapture', () => {
  if (sensors.mode !== '2d') {
    frostHeldAR = false;
    frostPointerId = null;
  }
});

// Desktop convenience: F/G shoots Glöggpil, Spacebar toggles (2D) or holds (AR) Rimfroststråle
window.addEventListener('keydown', (e) => {
  if (game.status !== 'playing') return;
  if ((e.code === 'KeyF' || e.code === 'KeyG') && !e.repeat) {
    btnDart.click();
  } else if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    if (sensors.mode === '2d') {
      if (frostToggle2D || game.beamLocked) {
        frostToggle2D = false;
      } else if (game.canLockFrost()) {
        frostToggle2D = true;
      }
    } else {
      frostHeldAR = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && sensors.mode !== '2d') {
    frostHeldAR = false;
  }
});

// ==================== TRIM PANEL SLIDERS & COPY ====================
for (const s of SLIDERS) {
  s.el.addEventListener('input', () => {
    const num = Number(s.el.value);
    game.setConfig({ [s.key]: num });
    syncSlidersFromConfig();
  });
}

btnResetConfig.addEventListener('click', () => {
  sound.playUiTap();
  game.resetConfig();
  syncSlidersFromConfig();
  showBannerToast('Återställde default-parametrar.', '', 1.8);
});

btnCopyConfig.addEventListener('click', async () => {
  sound.playUiTap();
  const json = JSON.stringify(game.getConfig(), null, 2);
  configFallback.value = json;

  let copied = false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(json);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (copied) {
    btnCopyConfig.textContent = '✅ Kopierad!';
    configFallbackWrap.classList.add('visible');
    setTimeout(() => {
      btnCopyConfig.textContent = '📋 Kopiera config';
    }, 1800);
  } else {
    configFallbackWrap.classList.add('visible');
    configFallback.focus();
    configFallback.select();
    try {
      document.execCommand('copy');
      btnCopyConfig.textContent = '✅ Kopierad!';
    } catch {
      btnCopyConfig.textContent = '📋 Markera JSON nedan';
    }
    setTimeout(() => {
      btnCopyConfig.textContent = '📋 Kopiera config';
    }, 2200);
  }
});

syncSlidersFromConfig();

// ==================== CANVAS RENDERING ====================
function draw2DBackground(timeSec, viewYaw, viewPitch) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.5 + viewPitch * ppd;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  skyGrad.addColorStop(0, '#040917');
  skyGrad.addColorStop(0.55, '#0b1a36');
  skyGrad.addColorStop(1, '#11264a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  const auroraY = horizonY - 120;
  const auroraGrad = ctx.createRadialGradient(
    viewW * 0.5 + Math.sin(timeSec * 0.35 - viewYaw * 0.04) * 90,
    auroraY,
    20,
    viewW * 0.5,
    auroraY,
    viewW * 0.72
  );
  auroraGrad.addColorStop(0, 'rgba(52, 211, 153, 0.16)');
  auroraGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
  auroraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auroraGrad;
  ctx.fillRect(0, 0, viewW, Math.max(0, horizonY + 80));
  ctx.restore();

  for (const star of STARS) {
    const pt = projectPoint(star.yaw, star.pitch, viewYaw, viewPitch);
    if (!pt.visible || pt.y > horizonY) continue;
    const twinkle = 0.45 + 0.55 * Math.sin(timeSec * star.twinkleSpeed + star.phase);
    ctx.fillStyle = `rgba(226, 232, 240, ${(twinkle * 0.85).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }

  if (horizonY < viewH) {
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, viewH);
    groundGrad.addColorStop(0, '#132443');
    groundGrad.addColorStop(0.35, '#0c1830');
    groundGrad.addColorStop(1, '#060c1a');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, viewW, viewH - horizonY);
  }

  ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
  for (const fl of SNOWFLAKES) {
    const sx = ((fl.x * viewW + Math.sin(timeSec + fl.phase) * 14) % viewW + viewW) % viewW;
    const sy = ((fl.y * viewH + timeSec * fl.vy * viewH) % viewH + viewH) % viewH;
    ctx.beginPath();
    ctx.arc(sx, sy, fl.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHorizonCompass(viewYaw, viewPitch, isAR) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.5 + viewPitch * ppd;
  if (horizonY < -40 || horizonY > viewH + 40) return;

  ctx.save();
  ctx.strokeStyle = isAR ? 'rgba(255, 255, 255, 0.25)' : 'rgba(125, 211, 252, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(viewW, horizonY);
  ctx.stroke();

  ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  for (let deg = 0; deg < 360; deg += 15) {
    const dx = shortestAngleDiff(viewYaw, deg);
    if (Math.abs(dx) > FOV_X * 0.65) continue;
    const x = viewW * 0.5 + dx * ppd;
    const major = deg % 45 === 0;
    const tickH = major ? 10 : 5;

    ctx.strokeStyle = deg === 0 ? '#34d399' : 'rgba(203, 213, 225, 0.35)';
    ctx.beginPath();
    ctx.moveTo(x, horizonY - tickH * 0.5);
    ctx.lineTo(x, horizonY + tickH * 0.5);
    ctx.stroke();

    if (major) {
      ctx.fillStyle = deg === 0 ? '#34d399' : 'rgba(203, 213, 225, 0.6)';
      const label = deg === 0 ? '0° PORTAL' : `${deg}°`;
      ctx.fillText(label, x, horizonY + 19);
    }
  }
  ctx.restore();
}

function drawSwishPortal(timeSec, viewYaw, viewPitch, state) {
  const pt = projectPoint(0, 0, viewYaw, viewPitch);
  if (!pt.visible) return;

  const ppd = getPixelsPerDeg();
  const rPx = PORTAL_RADIUS_DEG * ppd;
  const active = state.beamLocked;
  const total = Math.max(1, state.totalStages);

  ctx.save();
  ctx.translate(pt.x, pt.y);

  // Portal aura
  const aura = ctx.createRadialGradient(0, 0, rPx * 0.1, 0, 0, rPx * 1.25);
  aura.addColorStop(0, active ? 'rgba(56, 189, 248, 0.32)' : 'rgba(52, 211, 153, 0.18)');
  aura.addColorStop(0.7, 'rgba(16, 185, 129, 0.08)');
  aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // 3-segment Swish portal ring
  const gapRad = 0.16;
  const segSpan = (Math.PI * 2) / total;
  for (let i = 0; i < total; i++) {
    const startA = -Math.PI / 2 + i * segSpan + gapRad * 0.5;
    const endA = -Math.PI / 2 + (i + 1) * segSpan - gapRad * 0.5;
    const lit = i < state.portalCharges;

    ctx.strokeStyle = lit ? '#34d399' : 'rgba(148, 197, 255, 0.32)';
    ctx.lineWidth = lit ? 6 : 3.5;
    ctx.lineCap = 'round';
    if (lit) {
      ctx.shadowColor = '#34d399';
      ctx.shadowBlur = 14;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.beginPath();
    ctx.arc(0, 0, rPx, startA, endA);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Inner Swish-inspired swirl
  ctx.save();
  ctx.rotate(-timeSec * (active ? 2.4 : 0.9));
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0.2, Math.PI * 1.35);
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, 0, 18, Math.PI + 0.2, Math.PI * 2.35);
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#bae6fd' : '#a7f3d0';
  ctx.fillText(`SWISH-PORTAL (${state.portalCharges}/${total})`, 0, rPx + 22);

  ctx.restore();
}

function drawHeatObstacles(timeSec, viewYaw, viewPitch, obstacles) {
  const ppd = getPixelsPerDeg();

  for (const obs of obstacles) {
    const pt = projectPoint(obs.yaw, obs.pitch, viewYaw, viewPitch);
    if (!pt.visible) continue;

    const rPx = obs.radius * ppd;
    const pulse = 1 + Math.sin(timeSec * 5.5 + obs.id) * 0.08 + (obs.meltFlash || 0) * 0.25;
    const drawR = rPx * pulse;

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Outer fiery heat glow
    const grad = ctx.createRadialGradient(0, 0, drawR * 0.12, 0, 0, drawR * 1.15);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.65)');
    grad.addColorStop(0.8, 'rgba(225, 29, 72, 0.28)');
    grad.addColorStop(1, 'rgba(225, 29, 72, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, drawR * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Dashed warning ring
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, drawR * 0.88, timeSec * 1.2, timeSec * 1.2 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Orbiting stove embers
    for (let k = 0; k < 4; k++) {
      const a = timeSec * 2.8 + (k * Math.PI) / 2 + obs.id;
      const ex = Math.cos(a) * drawR * 0.52;
      const ey = Math.sin(a) * drawR * 0.52;
      ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#fb7185';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fed7aa';
    ctx.fillText('🔥 VÄRME', 0, drawR + 13);

    ctx.restore();
  }
}

function drawDarts(viewYaw, viewPitch, darts) {
  const startX = viewW * 0.5;
  const startY = viewH - 86;

  for (const d of darts) {
    const target = projectPoint(d.targetYaw, d.targetPitch, viewYaw, viewPitch);
    const t = Math.min(1, d.progress);
    const x = startX + (target.x - startX) * t;
    const y = startY + (target.y - startY) * t - Math.sin(t * Math.PI) * 28;
    const scale = 1.2 - t * 0.65;

    ctx.save();
    // Warm glögg trail
    const trailT = Math.max(0, t - 0.18);
    const tx = startX + (target.x - startX) * trailT;
    const ty = startY + (target.y - startY) * trailT - Math.sin(trailT * Math.PI) * 28;
    const grad = ctx.createLinearGradient(tx, ty, x, y);
    grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0.95)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(x, y);
    ctx.stroke();

    // Glögg dart orb
    ctx.fillStyle = '#fb7185';
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(x, y, 8 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x, y, 4 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSpirit(timeSec, viewYaw, viewPitch, state) {
  const sp = state.spirit;
  if (sp.scale <= 0.02) return;

  const pt = projectPoint(sp.yaw, sp.pitch, viewYaw, viewPitch);
  if (!pt.visible) return;

  const isStealth = sp.state === 'stealth';

  // Glow shifts based on state: stealth (misty cyan) -> hyper (red/gold) -> calming (amber) -> frostable/towed (icy blue)
  let palette;
  if (isStealth) {
    palette = { core: '#e0f2fe', mid: '#7dd3fc', glow: 'rgba(125, 211, 252, 0.42)' };
  } else if (sp.state === 'towed' || sp.state === 'frostable') {
    palette = { core: '#e0f2fe', mid: '#38bdf8', glow: 'rgba(56, 189, 248, 0.65)' };
  } else if (sp.state === 'calming') {
    palette = { core: '#fef9c3', mid: '#fbbf24', glow: 'rgba(251, 191, 36, 0.58)' };
  } else if (sp.state === 'captured') {
    palette = { core: '#ffffff', mid: '#34d399', glow: 'rgba(52, 211, 153, 0.85)' };
  } else {
    palette = { core: '#ffe4e6', mid: '#fb7185', glow: 'rgba(251, 113, 133, 0.72)' };
  }

  const bob = Math.sin(timeSec * (isStealth ? 2.2 : 3.5 + (state.rowdiness / 100) * 4)) * (isStealth ? 4 : 5);
  const hitWobble = sp.wobbleTimer > 0 ? Math.sin(sp.wobblePhase) * 9 * (sp.wobbleTimer / 0.55) : 0;
  const wobble = hitWobble + (state.rowdiness < 50 && !isStealth ? Math.sin(timeSec * 8) * 3 : 0);
  const tilt = Math.max(-0.38, Math.min(0.38, sp.vyaw * 0.005 + (sp.wobbleTimer > 0 ? Math.sin(sp.wobblePhase) * 0.22 : 0)));

  ctx.save();
  ctx.translate(pt.x + wobble, pt.y + bob);
  ctx.scale(sp.scale, sp.scale);
  ctx.rotate(tilt);

  if (isStealth) {
    ctx.globalAlpha = 0.34 + 0.16 * Math.sin(timeSec * 5.2) + state.stealthLockProgress * 0.28;
  }

  const r = 30;

  // Outer aura
  const aura = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * (isStealth ? 2.6 : 2.2));
  aura.addColorStop(0, palette.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * (isStealth ? 2.6 : 2.2), 0, Math.PI * 2);
  ctx.fill();

  // Shimmering mist rings in STEALTH
  if (isStealth) {
    const pulseR = r * (1.2 + ((timeSec * 0.9) % 1) * 0.95);
    ctx.strokeStyle = state.stealthCalm ? 'rgba(186, 230, 253, 0.55)' : 'rgba(251, 191, 36, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Frost bubble shell when frosted or towed
  if (!isStealth && (state.frostRatio > 0 || state.beamLocked)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Ghostly body
  ctx.fillStyle = sp.hitFlash > 0.15 ? '#ffffff' : palette.mid;
  ctx.beginPath();
  ctx.arc(0, -2, r, Math.PI, 0, false);
  const wave = Math.sin(timeSec * 9) * 4;
  ctx.bezierCurveTo(r, r * 0.85, r * 0.45, r * 1.15, r * 0.22, r * 0.82 + wave * 0.5);
  ctx.quadraticCurveTo(0, r * 1.32 - wave, -r * 0.25, r * 0.82 + wave * 0.5);
  ctx.bezierCurveTo(-r * 0.55, r * 1.12, -r, r * 0.85, -r, -2);
  ctx.closePath();
  ctx.fill();

  // Inner core
  const inner = ctx.createRadialGradient(-6, -8, 3, 0, 0, r * 0.92);
  inner.addColorStop(0, palette.core);
  inner.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.9, 0, Math.PI * 2);
  ctx.fill();

  if (!isStealth) {
    // Eyes
    const eyeY = -4;
    const eyeSpread = 10;
    const eyeR = sp.state === 'hyper' ? 5.2 : 4.5;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
    ctx.arc(eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Mouth
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (sp.state === 'towed') {
      ctx.fillStyle = '#0f172a';
      ctx.ellipse(0, 8, 4.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.arc(0, 4, 6.5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    // Santa Hat
    ctx.save();
    ctx.translate(0, -r + 4);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-22, 4);
    ctx.quadraticCurveTo(-4, -26, 18, -28 + Math.sin(timeSec * 6) * 2.5);
    ctx.quadraticCurveTo(22, -8, 22, 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-25, 0, 50, 10, 5);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(20, -27 + Math.sin(timeSec * 6) * 2.5, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Un-rotate for clean HUD rings & gauges around spirit
  ctx.rotate(-tilt);
  ctx.globalAlpha = 1;

  if (isStealth) {
    ctx.font = '700 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText(
      state.stealthInRange ? '🫥 HÅLL STILLA...' : '🫥 RIMFROSTSKUGGA',
      0,
      -r - 14
    );
    ctx.restore();
    return;
  }

  // Rimfrost thaw circular ring around spirit when frosted
  if (state.frostRatio > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.68, -Math.PI / 2, -Math.PI / 2 + state.frostRatio * Math.PI * 2);
    ctx.stroke();
  }

  // Stökighetsmätare (Rowdiness bar) above Santa hat
  const barW = 64;
  const barH = 7;
  const barY = -r - 36;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-barW / 2, barY, barW, barH, 4);
  ctx.fill();
  ctx.stroke();

  const rowdyFrac = Math.max(0, Math.min(1, state.rowdiness / 100));
  const rowdyCol =
    state.rowdiness < FROST_UNLOCK_THRESHOLD
      ? '#38bdf8'
      : state.rowdiness < 65
      ? '#fbbf24'
      : '#fb7185';
  ctx.fillStyle = rowdyCol;
  if (rowdyFrac > 0) {
    ctx.beginPath();
    ctx.roundRect(-barW / 2 + 1, barY + 1, Math.max(3, (barW - 2) * rowdyFrac), barH - 2, 3);
    ctx.fill();
  }

  ctx.font = '700 10.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = rowdyCol;
  ctx.fillText(
    state.rowdiness < FROST_UNLOCK_THRESHOLD ? `❄️ REDO (${Math.round(state.rowdiness)}%)` : `Stökig ${Math.round(state.rowdiness)}%`,
    0,
    barY - 5
  );

  ctx.restore();
}

function drawParticles(viewYaw, viewPitch, particles) {
  for (const p of particles) {
    const pt = projectPoint(p.yaw, p.pitch, viewYaw, viewPitch);
    if (!pt.visible) continue;
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, p.size * (0.45 + alpha * 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFrostBeam(timeSec, viewYaw, viewPitch, state) {
  if (!state.beamLocked) return;

  const target = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch);
  const startX = viewW * 0.5;
  const startY = viewH - 96;
  const endX = target.x;
  const endY = target.y;
  const t = state.beamTension;
  const zone = state.tensionZone || 'sweet';

  ctx.save();

  // 3-zone beam color: slack (blue/grey) -> sweet (emerald/ice) -> over (red)
  const mainCol =
    zone === 'over'
      ? '#fb7185'
      : zone === 'sweet'
      ? '#34d399'
      : '#64748b';
  const coreCol =
    zone === 'over'
      ? '#fecdd3'
      : zone === 'sweet'
      ? '#e0f2fe'
      : '#bae6fd';
  const droop = zone === 'slack' ? 32 : 0;

  const drawCurve = (color, width, amp, glow) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.shadowColor = glow;
    ctx.shadowBlur = zone === 'slack' ? 6 : 16;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    const segments = 18;
    for (let i = 1; i < segments; i++) {
      const f = i / segments;
      const bx = startX + (endX - startX) * f;
      const by = startY + (endY - startY) * f + Math.sin(f * Math.PI) * droop;
      const env = Math.sin(f * Math.PI);
      const wave = Math.sin(timeSec * (12 + t * 20) + f * 9) * amp * env;
      const nx = -(endY - startY);
      const ny = endX - startX;
      const len = Math.max(1, Math.hypot(nx, ny));
      ctx.lineTo(bx + (nx / len) * wave, by + (ny / len) * wave);
    }
    ctx.lineTo(endX, endY);
    ctx.stroke();
  };

  drawCurve(mainCol, zone === 'slack' ? 5 : 8 + t * 3, zone === 'sweet' ? 5 : 10 + t * 10, mainCol);
  drawCurve(coreCol, zone === 'slack' ? 1.8 : 2.8, zone === 'sweet' ? 2.5 : 5, coreCol);

  ctx.restore();
}

function drawReticle(timeSec, state) {
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  // Crosshair color
  ctx.strokeStyle = state.beamLocked
    ? state.tensionZone === 'over'
      ? '#fb7185'
      : state.tensionZone === 'sweet'
      ? '#34d399'
      : '#94a3b8'
    : state.stagePhase === 'STEALTH'
    ? state.stealthCalm
      ? '#38bdf8'
      : '#fbbf24'
    : 'rgba(241, 245, 249, 0.78)';
  ctx.lineWidth = 1.8;

  const gap = 8;
  const arm = 16;
  ctx.beginPath();
  ctx.moveTo(-arm, 0); ctx.lineTo(-gap, 0);
  ctx.moveTo(gap, 0); ctx.lineTo(arm, 0);
  ctx.moveTo(0, -arm); ctx.lineTo(0, -gap);
  ctx.moveTo(0, gap); ctx.lineTo(0, arm);
  ctx.stroke();

  // STEALTH: Calm-hand ring around reticle
  if (state.stagePhase === 'STEALTH') {
    const ringR = 34;
    const blink = state.stealthCalm ? 1 : (0.35 + 0.65 * Math.abs(Math.sin(timeSec * 14)));
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.strokeStyle = state.stealthCalm ? 'rgba(56, 189, 248, 0.75)' : '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (state.stealthLockProgress > 0.01) {
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + state.stealthLockProgress * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // TOW_BALANCE: Curved 3-zone tension arc (bottom) + balance counterweight marker (top)
  if (state.beamLocked) {
    const arcR = 46;
    // Bottom tension arc: PI*0.18 to PI*0.82 (left=slack, mid=sweet, right=over)
    const startA = Math.PI * 0.82;
    const endA = Math.PI * 0.18;
    const span = startA - endA; // sweeping counter-clockwise in screen coords (downward arc)

    const drawZoneArc = (f0, f1, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, arcR, startA - span * f1, startA - span * f0);
      ctx.stroke();
    };

    drawZoneArc(0, 0.34, 'rgba(100, 116, 139, 0.75)', 5);
    drawZoneArc(0.36, 0.74, 'rgba(52, 211, 153, 0.9)', 6.5);
    drawZoneArc(0.76, 1.0, 'rgba(251, 113, 133, 0.9)', 5.5);

    // Tension marker dot
    const tAng = startA - span * Math.max(0, Math.min(1, state.beamTension));
    const tx = Math.cos(tAng) * arcR;
    const ty = Math.sin(tAng) * arcR;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Top balance arc (-1..+1): -PI*0.78 to -PI*0.22
    const balStart = -Math.PI * 0.78;
    const balEnd = -Math.PI * 0.22;
    const balMid = (balStart + balEnd) * 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, arcR, balStart, balEnd);
    ctx.stroke();

    // Green center safe zone on balance arc
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, arcR, balMid - 0.22, balMid + 0.22);
    ctx.stroke();

    // Balance marker dot
    const balNorm = Math.max(-1, Math.min(1, state.balanceOffset || 0));
    const balAng = balMid + balNorm * ((balEnd - balStart) * 0.5);
    const bx = Math.cos(balAng) * arcR;
    const by = Math.sin(balAng) * arcR;
    ctx.fillStyle = Math.abs(balNorm) > 0.75 ? '#fb7185' : '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawEdgeArrows(timeSec, viewYaw, viewPitch, state) {
  const pulse = 0.75 + 0.25 * Math.sin(timeSec * 7);

  // 1. Spirit off-screen arrow
  const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch);
  const spOnScreen =
    Math.abs(spPt.dxDeg) < FOV_X * 0.48 &&
    spPt.x > 26 &&
    spPt.x < viewW - 26 &&
    spPt.y > 70 &&
    spPt.y < viewH - 120;

  if (!spOnScreen && state.status === 'playing') {
    const dx = spPt.dxDeg;
    const dy = -spPt.dyDeg;
    const ang = Math.atan2(dy, dx);
    const padX = 34;
    const padTop = 128;
    const padBot = 148;
    const rx = Math.max(60, viewW * 0.5 - padX);
    const ry = Math.max(60, (viewH - padTop - padBot) * 0.5);
    const cy = padTop + ry;
    const ax = viewW * 0.5 + Math.cos(ang) * rx;
    const ay = cy + Math.sin(ang) * ry;
    const degAway = Math.round(angularDistance(viewYaw, viewPitch, state.spirit.yaw, state.spirit.pitch));

    ctx.save();
    ctx.translate(ax, ay);
    ctx.globalAlpha = pulse;

    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = state.rowdiness < FROST_UNLOCK_THRESHOLD ? '#38bdf8' : '#fb7185';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`👻 ${degAway}°`, 0, 22);
    ctx.restore();
  }

  // 2. Portal off-screen arrow (0°)
  const portalPt = projectPoint(0, 0, viewYaw, viewPitch);
  const portalOnScreen = Math.abs(portalPt.dxDeg) < FOV_X * 0.5;
  if (!portalOnScreen && state.status === 'playing') {
    const goRight = portalPt.dxDeg > 0;
    const ax = goRight ? viewW - 24 : 24;
    const ay = viewH * 0.5;
    const degAway = Math.round(Math.abs(portalPt.dxDeg));

    ctx.save();
    ctx.translate(ax, ay);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.beginPath();
    if (goRight) {
      ctx.moveTo(10, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8);
    } else {
      ctx.moveTo(-10, 0); ctx.lineTo(6, -8); ctx.lineTo(6, 8);
    }
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText('Portal', 0, 19);
    ctx.fillText(`${degAway}°`, 0, 30);
    ctx.restore();
  }
}

function drawMiniRadar(viewYaw, state) {
  const r = 40;
  const cx = viewW - r - 14;
  const topOffset = 104;
  const cy = topOffset + r;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = 'rgba(6, 15, 34, 0.72)';
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 197, 255, 0.14)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.stroke();

  // Player FOV cone
  const halfFovRad = ((FOV_X * 0.5) * Math.PI) / 180;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 2, -Math.PI / 2 - halfFovRad, -Math.PI / 2 + halfFovRad);
  ctx.closePath();
  ctx.fill();

  const yawToRadarAngle = (worldYaw) => {
    const rel = shortestAngleDiff(viewYaw, worldYaw);
    return -Math.PI / 2 + (rel * Math.PI) / 180;
  };

  // Swish-portal wedge at 0°
  const portalAng = yawToRadarAngle(0);
  const portalHalfRad = (PORTAL_RADIUS_DEG * Math.PI) / 180;
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r - 3, portalAng - portalHalfRad * 0.85, portalAng + portalHalfRad * 0.85);
  ctx.stroke();

  // Heat obstacles as orange/red dots
  for (const obs of state.obstacles) {
    const oAng = yawToRadarAngle(obs.yaw);
    const oR = r * 0.66;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(Math.cos(oAng) * oR, Math.sin(oAng) * oR, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spirit blip
  const spAng = yawToRadarAngle(state.spirit.yaw);
  const spR = r * 0.76;
  const spCol =
    state.spirit.state === 'towed' || state.spirit.state === 'frostable'
      ? '#38bdf8'
      : state.spirit.state === 'calming'
      ? '#fbbf24'
      : '#fb7185';

  ctx.fillStyle = spCol;
  ctx.shadowColor = spCol;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(Math.cos(spAng) * spR, Math.sin(spAng) * spR, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Player center dot
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// ==================== HUD & DEBUG SYNC ====================
function updateHudAndDebug(state, dt) {
  hudTimer.textContent = formatTime(state.stats.elapsedSec);
  hudStage.textContent = `Etapp ${state.stage}/${state.totalStages}`;

  const isStealth = state.stagePhase === 'STEALTH';

  // Glöggpil button state
  btnDart.classList.toggle('cooldown', isStealth || state.dartCooldown > 0.04);
  btnDartLabel.textContent = isStealth ? '🫥 Smygläge' : '🍷 Glöggpil';
  btnDartSub.textContent = isStealth
    ? 'Avslöja skuggan först'
    : state.rowdiness < FROST_UNLOCK_THRESHOLD
    ? `Stökig: ${Math.round(state.rowdiness)}% (Lugn!)`
    : `Stökig: ${Math.round(state.rowdiness)}%`;

  // Rimfroststråle button state
  const frostReady = state.canLockFrost || state.beamLocked;
  btnFrost.classList.toggle('ready', frostReady && !state.beamLocked);
  btnFrost.classList.toggle('firing', state.beamLocked);

  if (state.beamLocked) {
    btnFrostLabel.textContent = sensors.mode === '2d' ? '❄️ Släpp Rimfrost' : '❄️ Bogserar...';
    btnFrostSub.textContent =
      state.tensionZone === 'over'
        ? '⚠️ För spänd! Ge efter!'
        : state.tensionZone === 'slack'
        ? '↗️ För slak! Öka avstånd'
        : '✅ Sweet Spot — parera mot portalen!';
  } else if (state.canLockFrost) {
    btnFrostLabel.textContent = sensors.mode === '2d' ? '❄️ Lås Rimfroststråle' : '❄️ Håll inne Rimfrost';
    btnFrostSub.textContent = sensors.mode === '2d' ? 'Tryck för att fästa' : 'Håll inne & bogsera';
  } else {
    btnFrostLabel.textContent = '❄️ Rimfroststråle';
    btnFrostSub.textContent = isStealth ? 'Avslöja skuggan först' : `Sänk stökighet < ${FROST_UNLOCK_THRESHOLD}%`;
  }

  // Frost thaw bar
  const showFrostBar = state.beamLocked || state.frostRatio > 0.02;
  frostBarWrap.classList.toggle('visible', showFrostBar);
  const pct = Math.round(state.frostRatio * 100);
  frostPct.textContent = `${pct}%`;
  frostFill.style.width = `${pct}%`;

  // Status banner
  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    statusBanner.textContent = toastMessage;
    statusBanner.className = toastTone;
  } else if (isStealth) {
    if (!state.stealthCalm) {
      statusBanner.textContent = '⚠️ Vifta inte! Rör siktet lugnare mot skuggan!';
      statusBanner.className = 'tone-gold';
    } else if (state.stealthInRange) {
      const p = Math.round(state.stealthLockProgress * 100);
      statusBanner.textContent = `🫥 Håll stilla... avslöjar skuggan (${p}%)`;
      statusBanner.className = 'tone-trap';
    } else {
      statusBanner.textContent = '🫥 Smygläge: Följ radar-pulsen lugnt till rimfrostskuggan.';
      statusBanner.className = '';
    }
  } else if (state.beamLocked) {
    if (state.tensionZone === 'over') {
      statusBanner.textContent = '⚠️ Röd spänning! Ge efter mjukt & parera sidorycket!';
      statusBanner.className = 'tone-warn';
    } else if (state.tensionZone === 'slack') {
      statusBanner.textContent = '🌀 Strålen är slak! Håll lagom försprång (10°–22°) mot portalen.';
      statusBanner.className = 'tone-gold';
    } else {
      statusBanner.textContent = '✅ Sweet Spot! Balansera förbi värmehindren in i portalen (0°)!';
      statusBanner.className = 'tone-trap';
    }
  } else if (state.canLockFrost) {
    statusBanner.textContent = '❄️ Anden är lugn! Lås Rimfroststrålen nu!';
    statusBanner.className = 'tone-trap';
  } else {
    statusBanner.textContent = state.huntSlowWindow
      ? `🍷 FÖNSTER NU! Skjut glöggpil (stökig: ${Math.round(state.rowdiness)}%)!`
      : `🍷 Läs bågen & skjut glöggpilar (stökig: ${Math.round(state.rowdiness)}%).`;
    statusBanner.className = state.huntSlowWindow ? 'tone-gold' : '';
  }

  // Trim panel sensor debug
  if (!trimPanel.classList.contains('hidden')) {
    const dbg = sensors.getDebugInfo();
    dbgMode.textContent = dbg.mode.toUpperCase() + (dbg.hasCamera ? ' (kam)' : '');
    dbgGyro.textContent = dbg.hasGyro ? 'Ja' : 'Nej';
    dbgYaw.textContent = `${dbg.yaw.toFixed(1)}°`;
    dbgPitch.textContent = `${dbg.pitch.toFixed(1)}°`;
    dbgSpeed.textContent = `${Math.round(dbg.angularSpeed)} °/s`;
    dbgSpirit.textContent = `${state.stagePhase} / ${state.spirit.state} (${Math.round(state.rowdiness)}%)`;
  }
}

function showVictoryScreen(stats) {
  hudEl.classList.add('hidden');
  victoryScreen.classList.remove('hidden');
  statTime.textContent = formatTime(stats.elapsedSec);
  statHits.textContent = String(stats.dartHits);
  statMelts.textContent = String(stats.meltCount);
  statMode.textContent = stats.modeLabel;
}

// ==================== MAIN 60 FPS LOOP ====================
let lastTs = performance.now();

function frame(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  const timeSec = ts / 1000;

  sensors.update(dt);

  const beamActive = sensors.mode === '2d' ? frostToggle2D : frostHeldAR;
  const events = game.update(dt, {
    aimYaw: sensors.yaw,
    aimPitch: sensors.pitch,
    angularSpeed: sensors.angularSpeed,
    beamActive,
  });

  const state = game.getState();

  for (const ev of events) {
    if (ev.type === 'stealth_reveal') {
      sound.playStealthReveal();
      showBannerToast('✨ Anden avslöjad! Läs bågen & skjut glöggpilar!', 'tone-trap', 2.4);
    } else if (ev.type === 'stealth_spooked') {
      sound.playStealthSpooked();
      showBannerToast('💨 För snabba rörelser! Skuggan gled undan i dimman.', 'tone-gold', 2.0);
    } else if (ev.type === 'dart_swoosh') {
      sound.playDartSwoosh();
    } else if (ev.type === 'dart_hit') {
      sound.playDartHit();
      if (ev.frostUnlocked) {
        showBannerToast('❄️ Stökighet < 30 %! Rimfroststrålen är redo!', 'tone-trap', 2.4);
      }
    } else if (ev.type === 'frost_lock') {
      sound.playFrostLock();
    } else if (ev.type === 'beam_snap') {
      frostToggle2D = false;
      frostHeldAR = false;
      sound.playBeamSnap();
      showBannerToast('⚡ Kopplet brast av röd spänning! Lås igen.', 'tone-warn', 2.2);
    } else if (ev.type === 'frost_melted_time') {
      frostToggle2D = false;
      frostHeldAR = false;
      sound.playBeamSnap();
      showBannerToast('💧 Rimfrosten tinade! Skjut en glöggpil och lås igen.', 'tone-gold', 2.4);
    } else if (ev.type === 'obstacle_melt') {
      frostToggle2D = false;
      frostHeldAR = false;
      sound.playObstacleMelt();
      showBannerToast('🔥 Aj! Värmehindret smälte frosten!', 'tone-warn', 2.4);
    } else if (ev.type === 'stage_complete') {
      frostToggle2D = false;
      frostHeldAR = false;
      sound.playPortalGoal(ev.completedStage, ev.totalStages);
      showBannerToast(
        `🌀 Portal laddad ${ev.completedStage}/${ev.totalStages}! Smyg fram i Etapp ${ev.nextStage}!`,
        'tone-trap',
        3.2
      );
    } else if (ev.type === 'victory') {
      frostToggle2D = false;
      frostHeldAR = false;
      sound.playPortalGoal(ev.completedStage, ev.totalStages);
      sound.playVictory();
      setTimeout(() => {
        if (game.status === 'victory') {
          showVictoryScreen(ev.stats);
        }
      }, 650);
    }
  }

  // Continuous audio
  if (state.status === 'playing') {
    sound.setFrostBeamState(state.beamLocked, state.frostRatio, state.beamTension, dt, state.tensionZone);
    const aimDist = angularDistance(sensors.yaw, sensors.pitch, state.spirit.yaw, state.spirit.pitch);
    const proximity = 1 - Math.min(1, aimDist / 160);
    sound.updateRadar(dt, proximity, !state.beamLocked, state.stagePhase === 'STEALTH');
  } else {
    sound.stopFrostBeam();
  }

  // Render 60 FPS Canvas
  ctx.clearRect(0, 0, viewW, viewH);

  ctx.save();
  if (state.screenShake > 0.01) {
    const mag = state.screenShake * 10;
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  const isAR = sensors.mode === 'ar' && sensors.hasCamera;
  if (!isAR) {
    draw2DBackground(timeSec, sensors.yaw, sensors.pitch);
  }

  drawHorizonCompass(sensors.yaw, sensors.pitch, isAR);
  drawSwishPortal(timeSec, sensors.yaw, sensors.pitch, state);
  drawHeatObstacles(timeSec, sensors.yaw, sensors.pitch, state.obstacles);
  drawParticles(sensors.yaw, sensors.pitch, state.particles);
  drawSpirit(timeSec, sensors.yaw, sensors.pitch, state);
  drawFrostBeam(timeSec, sensors.yaw, sensors.pitch, state);
  drawDarts(sensors.yaw, sensors.pitch, state.darts);

  ctx.restore();

  if (state.status === 'playing') {
    drawReticle(timeSec, state);
    drawEdgeArrows(timeSec, sensors.yaw, sensors.pitch, state);
    drawMiniRadar(sensors.yaw, state);
    updateHudAndDebug(state, dt);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
