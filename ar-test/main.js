/**
 * main.js — 60 FPS Canvas renderer, HUD binding, Trim panel, and game loop
 * wiring together SoundEngine, SensorController, and SpiritGame.
 */

import { SoundEngine } from './audio.js';
import { SensorController, shortestAngleDiff, wrapAngle360 } from './sensors.js';
import {
  SpiritGame,
  DEFAULT_CONFIG,
  MAX_BARRIERS,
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
const hudPhase = document.getElementById('hud-phase');
const btnRecenter = document.getElementById('btn-recenter');
const btnMode = document.getElementById('btn-mode');
const btnMute = document.getElementById('btn-mute');
const btnTrim = document.getElementById('btn-trim');
const statusBanner = document.getElementById('status-banner');

const captureBarWrap = document.getElementById('capture-bar-wrap');
const capturePct = document.getElementById('capture-pct');
const captureFill = document.getElementById('capture-fill');

const btnBarrier = document.getElementById('btn-barrier');
const btnBarrierLabel = document.getElementById('btn-barrier-label');
const btnBarrierSub = document.getElementById('btn-barrier-sub');

const btnBeam = document.getElementById('btn-beam');
const btnBeamLabel = document.getElementById('btn-beam-label');
const btnBeamSub = document.getElementById('btn-beam-sub');

// Victory stats
const statTime = document.getElementById('stat-time');
const statBarriers = document.getElementById('stat-barriers');
const statPanics = document.getElementById('stat-panics');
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
  { key: 'totalPhases', unit: '', el: document.getElementById('slider-totalPhases'), valEl: document.getElementById('val-totalPhases') },
  { key: 'herdRadius', unit: '°', el: document.getElementById('slider-herdRadius'), valEl: document.getElementById('val-herdRadius') },
  { key: 'panicSpeed', unit: ' °/s', el: document.getElementById('slider-panicSpeed'), valEl: document.getElementById('val-panicSpeed') },
  { key: 'maxSpeed', unit: ' °/s', el: document.getElementById('slider-maxSpeed'), valEl: document.getElementById('val-maxSpeed') },
  { key: 'trapRadius', unit: '°', el: document.getElementById('slider-trapRadius'), valEl: document.getElementById('val-trapRadius') },
  { key: 'pullStrength', unit: ' %/s', el: document.getElementById('slider-pullStrength'), valEl: document.getElementById('val-pullStrength') },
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
let beamHeld = false;
let beamPointerId = null;
let preferredStartMode = '2d';

// ==================== CANVAS SIZING & 360° PROJECTION ====================
let viewW = window.innerWidth;
let viewH = window.innerHeight;
const FOV_X = 64; // Portrait smartphone rear camera horizontal FOV in degrees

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

/**
 * Projects a 360° spherical coordinate (yaw, pitch) relative to current camera view.
 */
function projectPoint(yaw, pitch, viewYaw, viewPitch) {
  const dxDeg = shortestAngleDiff(viewYaw, yaw);
  const dyDeg = pitch - viewPitch;
  const ppd = getPixelsPerDeg();
  const x = viewW * 0.5 + dxDeg * ppd;
  const y = viewH * 0.5 - dyDeg * ppd;
  const margin = 80;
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
  for (const s of SLIDERS) {
    s.el.value = String(cfg[s.key]);
    s.valEl.textContent = `${cfg[s.key]}${s.unit}`;
  }
  configFallback.value = JSON.stringify(cfg, null, 2);
}

// ==================== START / RESTART / MODE FLOW ====================
async function beginGame(requestedMode) {
  // Unlock Web Audio inside click gesture
  sound.unlock();
  sound.playUiTap();

  preferredStartMode = requestedMode;
  beamHeld = false;
  beamPointerId = null;

  if (requestedMode === 'ar') {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
  } else {
    sensors.start2D();
  }

  sensors.recenter();
  game.start(sensors.mode);

  startScreen.classList.add('hidden');
  victoryScreen.classList.add('hidden');
  hudEl.classList.remove('hidden');

  if (sensors.mode === 'ar') {
    showBannerToast('Fällan är rakt framför dig! Hitta och valla in anden.', '', 3.0);
  } else {
    showBannerToast('Svep med tummen för att se dig om och valla anden mot 0°!', '', 3.2);
  }
}

btnStartAr.addEventListener('click', () => {
  beginGame('ar');
});

btnStart2d.addEventListener('click', () => {
  beginGame('2d');
});

btnPlayAgain.addEventListener('click', () => {
  beginGame(preferredStartMode);
});

btnVictoryTrim.addEventListener('click', () => {
  sound.playUiTap();
  syncSlidersFromConfig();
  trimPanel.classList.remove('hidden');
});

// HUD top controls
btnRecenter.addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  sensors.recenter();
  showBannerToast('🎯 Swish-fällan nollställd rakt framför dig!', 'tone-trap', 2.0);
});

btnMode.addEventListener('click', async () => {
  sound.unlock();
  sound.playUiTap();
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
btnBarrier.addEventListener('click', () => {
  sound.unlock();
  const res = game.placeBarrier(sensors.yaw);
  if (!res.ok) {
    if (res.reason === 'trap_blocked') {
      sound.playBarrierBlocked();
      showBannerToast('Kan inte blockera fällöppningen (±14°)!', 'tone-warn', 2.2);
    }
    return;
  }
  sound.playBarrierPlace();
  if (res.movedOldest) {
    showBannerToast('✨ Äldsta ljusbarriären flyttades hit! (2/2)', 'tone-gold', 2.0);
  } else {
    showBannerToast(`✨ Ljusbarriär lagd! (${game.barriers.length}/${MAX_BARRIERS})`, 'tone-gold', 1.8);
  }
});

function startBeamHold(e) {
  e.preventDefault();
  sound.unlock();
  beamHeld = true;
  beamPointerId = e.pointerId;
  try {
    btnBeam.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if unavailable
  }
  if (!game.inTrapZone && !game.beamLocked) {
    sound.playUiTap();
    showBannerToast('Valla in anden i den gröna fällzonen först!', 'tone-gold', 1.8);
  }
}

function stopBeamHold(e) {
  if (beamPointerId !== null && e.pointerId !== undefined && e.pointerId !== beamPointerId) {
    return;
  }
  beamHeld = false;
  beamPointerId = null;
}

btnBeam.addEventListener('pointerdown', startBeamHold);
btnBeam.addEventListener('pointerup', stopBeamHold);
btnBeam.addEventListener('pointercancel', stopBeamHold);
btnBeam.addEventListener('lostpointercapture', () => {
  beamHeld = false;
  beamPointerId = null;
});

// Desktop convenience: Spacebar holds Proton Beam, KeyB places barrier
window.addEventListener('keydown', (e) => {
  if (game.status !== 'playing') return;
  if (e.code === 'Space') {
    e.preventDefault();
    beamHeld = true;
  } else if (e.code === 'KeyB' && !e.repeat) {
    btnBarrier.click();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    beamHeld = false;
  }
});

// ==================== TRIM PANEL SLIDERS & COPY ====================
for (const s of SLIDERS) {
  s.el.addEventListener('input', () => {
    const num = Number(s.el.value);
    game.setConfig({ [s.key]: num });
    s.valEl.textContent = `${num}${s.unit}`;
    configFallback.value = JSON.stringify(game.getConfig(), null, 2);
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
    // Fallback textarea selection when Clipboard API is blocked/unavailable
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

  // Deep Nordic night sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  skyGrad.addColorStop(0, '#040917');
  skyGrad.addColorStop(0.55, '#0b1a36');
  skyGrad.addColorStop(1, '#11264a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  // Subtle aurora shimmer above horizon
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

  // 360° twinkling starfield
  for (const star of STARS) {
    const pt = projectPoint(star.yaw, star.pitch, viewYaw, viewPitch);
    if (!pt.visible || pt.y > horizonY) continue;
    const twinkle = 0.45 + 0.55 * Math.sin(timeSec * star.twinkleSpeed + star.phase);
    ctx.fillStyle = `rgba(226, 232, 240, ${(twinkle * 0.85).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Snowy ground below horizon
  if (horizonY < viewH) {
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, viewH);
    groundGrad.addColorStop(0, '#132443');
    groundGrad.addColorStop(0.35, '#0c1830');
    groundGrad.addColorStop(1, '#060c1a');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, viewW, viewH - horizonY);
  }

  // Gentle falling snow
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

  // Degree ticks every 15°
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
      const label = deg === 0 ? '0° FÄLLA' : `${deg}°`;
      ctx.fillText(label, x, horizonY + 19);
    }
  }
  ctx.restore();
}

function drawTrapZone(timeSec, viewYaw, viewPitch, state) {
  const pt = projectPoint(0, 0, viewYaw, viewPitch);
  if (!pt.visible) return;

  const ppd = getPixelsPerDeg();
  const rPx = state.config.trapRadius * ppd;
  const active = state.inTrapZone || state.beamLocked;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * (active ? 8 : 3.2));

  ctx.save();
  ctx.translate(pt.x, pt.y);

  // Soft emerald trap aura
  const aura = ctx.createRadialGradient(0, 0, rPx * 0.12, 0, 0, rPx * 1.15);
  aura.addColorStop(0, active ? 'rgba(52, 211, 153, 0.30)' : 'rgba(52, 211, 153, 0.13)');
  aura.addColorStop(0.75, active ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.04)');
  aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed vortex ring
  ctx.save();
  ctx.rotate(timeSec * (active ? 1.4 : 0.45));
  ctx.strokeStyle = active
    ? `rgba(110, 231, 183, ${(0.72 + pulse * 0.28).toFixed(2)})`
    : 'rgba(52, 211, 153, 0.52)';
  ctx.lineWidth = active ? 3.2 : 2.2;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, rPx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Inner Swish-inspired swirl icon at center of trap
  ctx.save();
  ctx.rotate(-timeSec * (active ? 2.6 : 0.9));
  ctx.strokeStyle = active ? '#a7f3d0' : 'rgba(52, 211, 153, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0.2, Math.PI * 1.35);
  ctx.stroke();
  ctx.strokeStyle = active ? '#38bdf8' : 'rgba(56, 189, 248, 0.55)';
  ctx.beginPath();
  ctx.arc(0, 0, 15, Math.PI + 0.2, Math.PI * 2.35);
  ctx.stroke();
  ctx.restore();

  // Capture progress arc around the trap ring
  if (state.captureProgress > 0) {
    const frac = Math.min(1, state.captureProgress / 100);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, rPx + 6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }

  // Label below trap ring
  ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#a7f3d0' : 'rgba(167, 243, 208, 0.85)';
  ctx.fillText(active ? '⚡ SWISH-FÄLLA AKTIV!' : 'SWISH-FÄLLA', 0, rPx + 22);

  ctx.restore();
}

function drawLightBarriers(timeSec, viewYaw, viewPitch, barriers) {
  const bulbColors = ['#fde047', '#38bdf8', '#fb7185', '#34d399', '#fef08a'];

  barriers.forEach((b, idx) => {
    const top = projectPoint(b.yaw, 34, viewYaw, viewPitch);
    const bot = projectPoint(b.yaw, -34, viewYaw, viewPitch);
    if (!top.visible && !bot.visible) return;
    if (Math.abs(top.dxDeg) > FOV_X * 0.72) return;

    const x = top.x;
    const yTop = Math.max(-40, top.y);
    const yBot = Math.min(viewH + 40, bot.y);
    const flash = b.hitFlash || 0;

    ctx.save();

    // Vertical glowing force curtain
    const curtainW = 16 + flash * 16;
    const grad = ctx.createLinearGradient(x - curtainW, 0, x + curtainW, 0);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
    grad.addColorStop(0.5, `rgba(253, 224, 71, ${(0.28 + flash * 0.45).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - curtainW, yTop, curtainW * 2, yBot - yTop);

    // Core glowing string wire
    ctx.strokeStyle = flash > 0.1 ? '#ffffff' : 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 2.4 + flash * 2;
    ctx.beginPath();
    const segments = 14;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const py = yTop + (yBot - yTop) * t;
      const sway = Math.sin(timeSec * 3.5 + t * 5 + b.id) * 4.5;
      if (i === 0) ctx.moveTo(x + sway, py);
      else ctx.lineTo(x + sway, py);
    }
    ctx.stroke();

    // Festive Christmas string-light bulbs along the barrier
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const py = yTop + (yBot - yTop) * t;
      const sway = Math.sin(timeSec * 3.5 + t * 5 + b.id) * 4.5;
      const col = bulbColors[(i + b.id) % bulbColors.length];
      const glowR = 5 + Math.sin(timeSec * 5 + i) * 1.4 + flash * 4;

      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x + sway, py, glowR * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Barrier badge near horizon
    const midY = (yTop + yBot) * 0.5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x - 18, midY - 11, 36, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`#${idx + 1}`, x, midY + 4);

    ctx.restore();
  });
}

function drawSpirit(timeSec, viewYaw, viewPitch, state) {
  const sp = state.spirit;
  if (sp.scale <= 0.02) return;

  const pt = projectPoint(sp.yaw, sp.pitch, viewYaw, viewPitch);
  if (!pt.visible) return;

  const colorMap = {
    idle: { core: '#e0f2fe', mid: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)', label: '' },
    herded: { core: '#fef9c3', mid: '#fbbf24', glow: 'rgba(251, 191, 36, 0.52)', label: 'VALLAS' },
    panic: { core: '#ffe4e6', mid: '#fb7185', glow: 'rgba(251, 113, 133, 0.68)', label: 'PANIK!' },
    trapped: { core: '#d1fae5', mid: '#34d399', glow: 'rgba(52, 211, 153, 0.6)', label: 'I FÄLLAN!' },
    capturing: { core: '#fef08a', mid: '#34d399', glow: 'rgba(253, 224, 71, 0.72)', label: 'FÅNGAS...' },
    captured: { core: '#ffffff', mid: '#34d399', glow: 'rgba(52, 211, 153, 0.8)', label: '' },
  };
  const palette = colorMap[sp.state] || colorMap.idle;

  const bob = Math.sin(timeSec * 5.2) * 5;
  const jitterX = sp.state === 'capturing' ? (Math.random() - 0.5) * 6 : sp.state === 'panic' ? (Math.random() - 0.5) * 3 : 0;
  const jitterY = sp.state === 'capturing' ? (Math.random() - 0.5) * 6 : 0;
  const tilt = Math.max(-0.35, Math.min(0.35, sp.vyaw * 0.005));

  ctx.save();
  ctx.translate(pt.x + jitterX, pt.y + bob + jitterY);
  ctx.scale(sp.scale, sp.scale);
  ctx.rotate(tilt);

  const r = 30;

  // Outer luminescent aura
  const aura = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 2.15);
  aura.addColorStop(0, palette.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.15, 0, Math.PI * 2);
  ctx.fill();

  // Ghostly wisp tail & body
  ctx.fillStyle = palette.mid;
  ctx.beginPath();
  ctx.arc(0, -2, r, Math.PI, 0, false);
  const wave = Math.sin(timeSec * 9) * 4;
  ctx.bezierCurveTo(r, r * 0.85, r * 0.45, r * 1.15, r * 0.22, r * 0.82 + wave * 0.5);
  ctx.quadraticCurveTo(0, r * 1.32 - wave, -r * 0.25, r * 0.82 + wave * 0.5);
  ctx.bezierCurveTo(-r * 0.55, r * 1.12, -r, r * 0.85, -r, -2);
  ctx.closePath();
  ctx.fill();

  // Bright inner core
  const inner = ctx.createRadialGradient(-6, -8, 3, 0, 0, r * 0.92);
  inner.addColorStop(0, palette.core);
  inner.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes
  const eyeY = -4;
  const eyeSpread = 10;
  const eyeR = sp.state === 'panic' ? 5.6 : 4.6;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
  ctx.arc(eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  // Eye sparkles
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
  ctx.arc(eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Expressive mouth
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (sp.state === 'panic' || sp.state === 'capturing') {
    ctx.fillStyle = '#0f172a';
    ctx.ellipse(0, 8, 5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cheeky grin
    ctx.arc(0, 4, 6.5, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // Santa Hat (Tomteluva!)
  ctx.save();
  ctx.translate(0, -r + 4);
  // Red cone tilted playfully
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-22, 4);
  ctx.quadraticCurveTo(-4, -26, 18, -28 + Math.sin(timeSec * 6) * 2.5);
  ctx.quadraticCurveTo(22, -8, 22, 4);
  ctx.closePath();
  ctx.fill();

  // White fluffy trim
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(-25, 0, 50, 10, 5);
  ctx.fill();

  // White pom-pom
  ctx.beginPath();
  ctx.arc(20, -27 + Math.sin(timeSec * 6) * 2.5, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Status tag above Santa hat
  if (palette.label) {
    ctx.rotate(-tilt);
    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.core;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 6;
    ctx.fillText(palette.label, 0, -r - 34);
    ctx.shadowBlur = 0;
  }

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

function drawProtonBeam(timeSec, viewYaw, viewPitch, state) {
  if (!state.beamLocked) return;

  const target = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch);
  const startX = viewW * 0.5;
  const startY = viewH - 96;
  const endX = target.x;
  const endY = target.y;

  const tension = state.beamTension;
  const segments = 16;

  ctx.save();

  const drawArc = (color, width, amp, glow) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const bx = startX + (endX - startX) * t;
      const by = startY + (endY - startY) * t;
      const envelope = Math.sin(t * Math.PI);
      const jitter = (Math.random() - 0.5) * amp * envelope * (1 + tension * 0.9);
      const nx = -(endY - startY);
      const ny = endX - startX;
      const len = Math.max(1, Math.hypot(nx, ny));
      ctx.lineTo(bx + (nx / len) * jitter, by + (ny / len) * jitter);
    }
    ctx.lineTo(endX, endY);
    ctx.stroke();
  };

  // Multi-layered crackling Ghostbusters-style plasma beam
  drawArc(tension > 0.85 ? 'rgba(251, 113, 133, 0.75)' : 'rgba(52, 211, 153, 0.55)', 12, 16, '#34d399');
  drawArc('#fde047', 4.5, 24, '#fde047');
  drawArc('#38bdf8', 2.4, 34, '#38bdf8');
  drawArc('#ffffff', 2.0, 10, '#ffffff');

  // Impact flare on spirit
  const impactR = 20 + Math.sin(timeSec * 36) * 6;
  const impactGrad = ctx.createRadialGradient(endX, endY, 2, endX, endY, impactR * 1.8);
  impactGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  impactGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.7)');
  impactGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.shadowBlur = 0;
  ctx.fillStyle = impactGrad;
  ctx.beginPath();
  ctx.arc(endX, endY, impactR * 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawReticle(viewYaw, viewPitch, angularSpeed, state) {
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const speedRatio = Math.min(1, angularSpeed / Math.max(1, state.config.panicSpeed));

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle center crosshair
  ctx.strokeStyle = state.beamLocked
    ? '#fde047'
    : speedRatio > 0.85
    ? '#fb7185'
    : 'rgba(241, 245, 249, 0.75)';
  ctx.lineWidth = 1.8;

  const gap = 8;
  const arm = 16;
  ctx.beginPath();
  ctx.moveTo(-arm, 0); ctx.lineTo(-gap, 0);
  ctx.moveTo(gap, 0); ctx.lineTo(arm, 0);
  ctx.moveTo(0, -arm); ctx.lineTo(0, -gap);
  ctx.moveTo(0, gap); ctx.lineTo(0, arm);
  ctx.stroke();

  // Outer angular-speed gauge arc (shows when player is moving too fast!)
  if (speedRatio > 0.2) {
    ctx.strokeStyle =
      speedRatio >= 0.95
        ? '#fb7185'
        : speedRatio > 0.65
        ? '#fbbf24'
        : 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + speedRatio * Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEdgeArrows(timeSec, viewYaw, viewPitch, state) {
  const pulse = 0.75 + 0.25 * Math.sin(timeSec * 7);

  // 1. Spirit off-screen edge arrow
  const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch);
  const spOnScreen =
    Math.abs(spPt.dxDeg) < FOV_X * 0.48 &&
    spPt.x > 26 &&
    spPt.x < viewW - 26 &&
    spPt.y > 70 &&
    spPt.y < viewH - 120;

  if (!spOnScreen && state.status === 'playing') {
    const dx = spPt.dxDeg;
    const dy = -(spPt.dyDeg); // screen Y down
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

    // Arrow triangle
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = state.spirit.state === 'panic' ? '#fb7185' : '#38bdf8';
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

    // Distance pill
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`👻 ${degAway}°`, 0, 22);
    ctx.restore();
  }

  // 2. Subtle trap off-screen arrow (so player always knows where 0° is!)
  const trapPt = projectPoint(0, 0, viewYaw, viewPitch);
  const trapOnScreen = Math.abs(trapPt.dxDeg) < FOV_X * 0.5;
  if (!trapOnScreen && state.status === 'playing') {
    const goRight = trapPt.dxDeg > 0;
    const ax = goRight ? viewW - 24 : 24;
    const ay = viewH * 0.5;
    const degAway = Math.round(Math.abs(trapPt.dxDeg));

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
    ctx.fillText(`Fälla`, 0, 19);
    ctx.fillText(`${degAway}°`, 0, 30);
    ctx.restore();
  }
}

function drawMiniRadar(viewYaw, state) {
  const r = 40;
  const cx = viewW - r - 14;
  // Position neatly under the HUD top bar
  const topOffset = 104;
  const cy = topOffset + r;

  ctx.save();
  ctx.translate(cx, cy);

  // Translucent radar disc
  ctx.fillStyle = 'rgba(6, 15, 34, 0.72)';
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner ring
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.14)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.stroke();

  // Player FOV cone pointing straight UP
  const halfFovRad = ((FOV_X * 0.5) * Math.PI) / 180;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 2, -Math.PI / 2 - halfFovRad, -Math.PI / 2 + halfFovRad);
  ctx.closePath();
  ctx.fill();

  // Helper: convert world yaw into radar angle where player's viewYaw is UP (-PI/2)
  const yawToRadarAngle = (worldYaw) => {
    const rel = shortestAngleDiff(viewYaw, worldYaw);
    return -Math.PI / 2 + (rel * Math.PI) / 180;
  };

  // Trap zone wedge at world yaw = 0°
  const trapAng = yawToRadarAngle(0);
  const trapHalfRad = (state.config.trapRadius * Math.PI) / 180;
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r - 3, trapAng - trapHalfRad * 0.75, trapAng + trapHalfRad * 0.75);
  ctx.stroke();

  // Active light barriers as golden ticks/spokes
  for (const b of state.barriers) {
    const bAng = yawToRadarAngle(b.yaw);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(bAng) * (r * 0.48), Math.sin(bAng) * (r * 0.48));
    ctx.lineTo(Math.cos(bAng) * (r - 2), Math.sin(bAng) * (r - 2));
    ctx.stroke();
  }

  // Spirit blip
  const spAng = yawToRadarAngle(state.spirit.yaw);
  const spR = r * 0.74;
  const spCol =
    state.spirit.state === 'panic'
      ? '#fb7185'
      : state.spirit.state === 'trapped' || state.spirit.state === 'capturing'
      ? '#34d399'
      : state.spirit.state === 'herded'
      ? '#fbbf24'
      : '#38bdf8';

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
  hudPhase.textContent = `Fas ${state.phase}/${state.totalPhases}`;

  // Barrier button state
  const canPlace = game.canPlaceBarrierAt(sensors.yaw);
  btnBarrierLabel.textContent = `✨ Ljusbarriär (${state.barriers.length}/${MAX_BARRIERS})`;
  btnBarrier.classList.toggle('blocked', !canPlace);
  btnBarrierSub.textContent = !canPlace
    ? 'Ej i fällöppning (±14°)'
    : state.barriers.length >= MAX_BARRIERS
    ? 'Flyttar äldsta barriären'
    : 'Bygg tratt i luften';

  // Proton beam button state
  const beamReady = state.inTrapZone || state.beamLocked;
  btnBeam.classList.toggle('ready', beamReady && !state.beamLocked);
  btnBeam.classList.toggle('firing', state.beamLocked);

  if (state.beamLocked) {
    btnBeamLabel.textContent = `⚡ FÅNGAR... ${Math.round(state.captureProgress)}%`;
    btnBeamSub.textContent =
      state.beamTension > 0.85 ? 'Följ anden med siktet!' : 'Håll inne tummen!';
  } else if (state.inTrapZone) {
    btnBeamLabel.textContent = '⚡ Håll inne Protonstråle!';
    btnBeamSub.textContent = 'Anden är i fällzonen — kör!';
  } else {
    btnBeamLabel.textContent = '⚡ Håll inne Protonstråle';
    btnBeamSub.textContent = 'Valla in i fällzonen först';
  }

  // Capture bar
  const showBar = state.captureProgress > 0.5 || state.beamLocked;
  captureBarWrap.classList.toggle('visible', showBar);
  capturePct.textContent = `${Math.round(state.captureProgress)}%`;
  captureFill.style.width = `${Math.min(100, Math.max(0, state.captureProgress))}%`;

  // Banner message & tone
  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    statusBanner.textContent = toastMessage;
    statusBanner.className = toastTone;
  } else if (state.beamLocked) {
    statusBanner.textContent =
      state.beamTension > 0.85
        ? '⚠️ Anden rycker! Följ efter med siktet!'
        : `⚡ Håll stadigt — drar in anden (${Math.round(state.captureProgress)}%)!`;
    statusBanner.className = state.beamTension > 0.85 ? 'tone-warn' : 'tone-trap';
  } else if (state.inTrapZone) {
    statusBanner.textContent = '🎯 Anden är i fällzonen! Håll inne Protonstrålen!';
    statusBanner.className = 'tone-trap';
  } else if (state.spirit.state === 'panic') {
    statusBanner.textContent = '💨 Anden fick panik! Svep lugnare bredvid den.';
    statusBanner.className = 'tone-warn';
  } else if (state.spirit.state === 'herded') {
    statusBanner.textContent = '✨ Snyggt! Fortsätt valla lugnt mot Swish-fällan (0°).';
    statusBanner.className = 'tone-gold';
  } else {
    statusBanner.textContent = 'Smyg bredvid anden för att valla den mot fällan (0°).';
    statusBanner.className = '';
  }

  // Update Trim panel sensor debug readout if visible
  if (!trimPanel.classList.contains('hidden')) {
    const dbg = sensors.getDebugInfo();
    dbgMode.textContent = dbg.mode.toUpperCase() + (dbg.hasCamera ? ' (kam)' : '');
    dbgGyro.textContent = dbg.hasGyro ? 'Ja' : 'Nej';
    dbgYaw.textContent = `${dbg.yaw.toFixed(1)}°`;
    dbgPitch.textContent = `${dbg.pitch.toFixed(1)}°`;
    dbgSpeed.textContent = `${Math.round(dbg.angularSpeed)} °/s`;
    const trapD = Math.round(angularDistance(0, 0, state.spirit.yaw, state.spirit.pitch));
    dbgSpirit.textContent = `${state.spirit.state} (${trapD}°)`;
  }
}

function showVictoryScreen(stats) {
  hudEl.classList.add('hidden');
  victoryScreen.classList.remove('hidden');
  statTime.textContent = formatTime(stats.elapsedSec);
  statBarriers.textContent = String(stats.barriersPlaced);
  statPanics.textContent = String(stats.panicCount);
  statMode.textContent = stats.modeLabel;
}

// ==================== MAIN 60 FPS LOOP ====================
let lastTs = performance.now();

function frame(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  const timeSec = ts / 1000;

  // 1. Update sensors (camera orientation or 2D pointer pan)
  sensors.update(dt);

  // 2. Step pure game simulation
  const events = game.update(dt, {
    aimYaw: sensors.yaw,
    aimPitch: sensors.pitch,
    angularSpeed: sensors.angularSpeed,
    beamHeld,
  });

  const state = game.getState();

  // 3. Handle game events -> SoundEngine & toasts
  for (const ev of events) {
    if (ev.type === 'panic') {
      sound.playPanic();
      showBannerToast('💨 Panik! Du svepte för snabbt rakt på anden!', 'tone-warn', 2.0);
    } else if (ev.type === 'barrier_bounce') {
      sound.playBarrierBounce();
    } else if (ev.type === 'trap_enter') {
      sound.playTrapEnter();
    } else if (ev.type === 'beam_break') {
      sound.playBarrierBlocked();
      showBannerToast('⚡ Protonstrålen bröts! Fånga in anden i fällzonen igen.', 'tone-warn', 2.2);
    } else if (ev.type === 'phase_breakout') {
      sound.stopBeam();
      sound.playPhaseBreakout();
      showBannerToast(
        `💥 Anden slet sig loss! Fas ${ev.phase}/${ev.totalPhases} — den är snabbare nu!`,
        'tone-warn',
        3.2
      );
    } else if (ev.type === 'victory') {
      sound.playVictory();
      beamHeld = false;
      setTimeout(() => {
        if (game.status === 'victory') {
          showVictoryScreen(ev.stats);
        }
      }, 650);
    }
  }

  // 4. Continuous audio (proton beam synth & proximity radar ping)
  if (state.status === 'playing') {
    sound.setBeamState(state.beamLocked, state.captureProgress / 100, state.beamTension, dt);
    const aimDist = angularDistance(sensors.yaw, sensors.pitch, state.spirit.yaw, state.spirit.pitch);
    const proximity = 1 - Math.min(1, aimDist / 160);
    sound.updateRadar(dt, proximity, !state.beamLocked);
  } else {
    sound.stopBeam();
  }

  // 5. Render 60 FPS Canvas
  ctx.clearRect(0, 0, viewW, viewH);

  ctx.save();
  // Apply screen shake (key tactile feedback for iOS Safari without vibrate)
  if (state.screenShake > 0.01) {
    const mag = state.screenShake * 10;
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  const isAR = sensors.mode === 'ar' && sensors.hasCamera;
  if (!isAR) {
    draw2DBackground(timeSec, sensors.yaw, sensors.pitch);
  }

  drawHorizonCompass(sensors.yaw, sensors.pitch, isAR);
  drawTrapZone(timeSec, sensors.yaw, sensors.pitch, state);
  drawLightBarriers(timeSec, sensors.yaw, sensors.pitch, state.barriers);
  drawParticles(sensors.yaw, sensors.pitch, state.particles);
  drawSpirit(timeSec, sensors.yaw, sensors.pitch, state);
  drawProtonBeam(timeSec, sensors.yaw, sensors.pitch, state);

  ctx.restore();

  // HUD overlays drawn on top without shake
  if (state.status === 'playing') {
    drawReticle(sensors.yaw, sensors.pitch, sensors.angularSpeed, state);
    drawEdgeArrows(timeSec, sensors.yaw, sensors.pitch, state);
    drawMiniRadar(sensors.yaw, state);
    updateHudAndDebug(state, dt);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
