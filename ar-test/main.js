/**
 * main.js — 60 FPS dual-act renderer, Jul-OS app coordinator, HUD binding, and Trim-panel
 * wiring together SoundEngine, SensorController, SpiritGame, and modular Jul-OS apps.
 */

import { SoundEngine } from './audio.js';
import { SensorController, shortestAngleDiff } from './sensors.js';
import {
  SpiritGame,
  DEFAULT_CONFIG,
  CAPTURE_DISTANCE_M,
  angularDistance,
} from './game.js';
import { PhotosApp } from './apps/photos.js';
import { MessagesApp } from './apps/messages.js';
import { SettingsApp } from './apps/settings.js';
import { SwishApp } from './apps/swish.js';

// ==================== DOM ELEMENTS ====================
const videoEl = document.getElementById('camera-feed');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const fxCanvas = document.getElementById('fx-canvas');
const fxCtx = fxCanvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const victoryScreen = document.getElementById('victory-screen');
const hudAct1 = document.getElementById('hud-act1');
const julosShell = document.getElementById('julos-shell');

const btnStartAr = document.getElementById('btn-start-ar');
const btnStart2d = document.getElementById('btn-start-2d');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnVictoryTrim = document.getElementById('btn-victory-trim');

// Act 1 HUD
const hudTimer = document.getElementById('hud-timer');
const btnRecenter = document.getElementById('btn-recenter');
const btnMode = document.getElementById('btn-mode');
const btnMute = document.getElementById('btn-mute');
const btnTrim = document.getElementById('btn-trim');
const statusBanner = document.getElementById('status-banner');

const distanceStepsLbl = document.getElementById('distance-steps-lbl');
const distanceVal = document.getElementById('distance-val');
const distanceFill = document.getElementById('distance-fill');

const btnStep = document.getElementById('btn-step');
const btnStepSub = document.getElementById('btn-step-sub');
const btnSuck = document.getElementById('btn-suck');
const btnSuckLabel = document.getElementById('btn-suck-label');
const btnSuckSub = document.getElementById('btn-suck-sub');
const suckProgressFill = document.getElementById('suck-progress-fill');

// Act 2 Jul-OS DOM
const julosClock = document.getElementById('julos-clock');
const julosNetStatus = document.getElementById('julos-net-status');
const btnJulosMute = document.getElementById('btn-julos-mute');
const btnJulosTrim = document.getElementById('btn-julos-trim');
const julosRowdyPct = document.getElementById('julos-rowdy-pct');
const julosRowdyFill = document.getElementById('julos-rowdy-fill');
const julosTimer = document.getElementById('julos-timer');

const julosNotif = document.getElementById('julos-notif');
const notifIco = document.getElementById('notif-ico');
const notifTitle = document.getElementById('notif-title');
const notifBody = document.getElementById('notif-body');

const julosViewport = document.getElementById('julos-viewport');
const julosHome = document.getElementById('julos-home');
const julosHomePrompt = document.getElementById('julos-home-prompt');
const julosAppWindow = document.getElementById('julos-app-window');
const activeAppTitle = document.getElementById('active-app-title');
const activeAppTag = document.getElementById('active-app-tag');
const julosAppMount = document.getElementById('julos-app-mount');
const julosDockTitle = document.getElementById('julos-dock-title');
const julosDockSub = document.getElementById('julos-dock-sub');

const APP_ICON_ELS = {
  photos: {
    btn: document.getElementById('app-icon-photos'),
    badge: document.getElementById('badge-photos'),
    tag: document.getElementById('tag-photos'),
  },
  messages: {
    btn: document.getElementById('app-icon-messages'),
    badge: document.getElementById('badge-messages'),
    tag: document.getElementById('tag-messages'),
  },
  settings: {
    btn: document.getElementById('app-icon-settings'),
    badge: document.getElementById('badge-settings'),
    tag: document.getElementById('tag-settings'),
  },
  swish: {
    btn: document.getElementById('app-icon-swish'),
    badge: document.getElementById('badge-swish'),
    tag: document.getElementById('tag-swish'),
  },
};

// Victory stats
const statTime = document.getElementById('stat-time');
const statSteps = document.getElementById('stat-steps');
const statHits = document.getElementById('stat-hits');
const statMode = document.getElementById('stat-mode');

// Trim panel
const trimPanel = document.getElementById('trim-panel');
const btnCloseTrim = document.getElementById('btn-close-trim');
const btnSkipAct2 = document.getElementById('btn-skip-act2');
const btnCopyConfig = document.getElementById('btn-copy-config');
const btnResetConfig = document.getElementById('btn-reset-config');
const configFallbackWrap = document.getElementById('config-fallback-wrap');
const configFallback = document.getElementById('config-fallback');

const dbgMode = document.getElementById('dbg-mode');
const dbgSensors = document.getElementById('dbg-sensors');
const dbgAngles = document.getElementById('dbg-angles');
const dbgAct = document.getElementById('dbg-act');
const dbgAccel = document.getElementById('dbg-accel');

const SLIDERS = [
  { key: 'startDistance', unit: ' m', el: document.getElementById('slider-startDistance'), valEl: document.getElementById('val-startDistance') },
  { key: 'stepSize', unit: ' m', el: document.getElementById('slider-stepSize'), valEl: document.getElementById('val-stepSize') },
  { key: 'shakeLimit', unit: ' m/s²', el: document.getElementById('slider-shakeLimit'), valEl: document.getElementById('val-shakeLimit') },
  { key: 'suckDuration', unit: ' s', el: document.getElementById('slider-suckDuration'), valEl: document.getElementById('val-suckDuration') },
  { key: 'hitsToCapture', unit: '', el: document.getElementById('slider-hitsToCapture'), valEl: document.getElementById('val-hitsToCapture') },
  { key: 'dartSpeed', unit: ' /s', el: document.getElementById('slider-dartSpeed'), valEl: document.getElementById('val-dartSpeed') },
];

// ==================== CORE INSTANCES ====================
const sound = new SoundEngine();
const game = new SpiritGame(DEFAULT_CONFIG);

const appModules = {
  photos: new PhotosApp(),
  messages: new MessagesApp(),
  settings: new SettingsApp(),
  swish: new SwishApp(),
};
let mountedAppModule = null;

let toastMessage = null;
let toastTone = '';
let toastTimer = 0;
let notifHideTimer = null;

function showBannerToast(msg, tone = '', duration = 2.4) {
  toastMessage = msg;
  toastTone = tone;
  toastTimer = duration;
}

function showJulOsNotification({ icon = '👻', title = 'Swish-anden', body = '' }) {
  notifIco.textContent = icon;
  notifTitle.textContent = title;
  notifBody.textContent = body;
  julosNotif.classList.add('visible');
  sound.playNotificationPing();

  clearTimeout(notifHideTimer);
  notifHideTimer = setTimeout(() => {
    julosNotif.classList.remove('visible');
  }, 3100);
}

const sensors = new SensorController({
  videoEl,
  panTargetEl: canvas,
  onModeChange: ({ mode, reason }) => {
    const showCam = mode === 'ar' && sensors.hasCamera && game.act === 1;
    videoEl.classList.toggle('active', showCam);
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
const STARS = Array.from({ length: 120 }, () => ({
  yaw: Math.random() * 360,
  pitch: -6 + Math.random() * 52,
  size: 0.8 + Math.random() * 1.9,
  phase: Math.random() * Math.PI * 2,
  twinkleSpeed: 1.2 + Math.random() * 2.8,
}));

const SNOWFLAKES = Array.from({ length: 50 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 1.0 + Math.random() * 2.1,
  vy: 0.03 + Math.random() * 0.055,
  phase: Math.random() * Math.PI * 2,
}));

// ==================== INPUT & VIEWPORT STATE ====================
let suckHeld = false;
let suckPointerId = null;
let preferredStartMode = '2d';

let viewW = window.innerWidth;
let viewH = window.innerHeight;
const FOV_X = 64;

function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;

  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  fxCanvas.width = Math.round(viewW * dpr);
  fxCanvas.height = Math.round(viewH * dpr);
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvases);
resizeCanvases();

function getPixelsPerDeg() {
  return viewW / FOV_X;
}

function projectPoint(yaw, pitch, viewYaw, viewPitch, bobOffsetPx = 0) {
  const dxDeg = shortestAngleDiff(viewYaw, yaw);
  const dyDeg = pitch - viewPitch;
  const ppd = getPixelsPerDeg();
  const x = viewW * 0.5 + dxDeg * ppd;
  const y = viewH * 0.5 - dyDeg * ppd + bobOffsetPx;
  const margin = 110;
  const visible =
    Math.abs(dxDeg) < 95 &&
    x >= -margin &&
    x <= viewW + margin &&
    y >= -margin &&
    y <= viewH + margin;
  return { x, y, dxDeg, dyDeg, visible };
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function updateJulOsClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  julosClock.textContent = `${hh}:${mm}`;
}
updateJulOsClock();
setInterval(updateJulOsClock, 15000);

function syncSlidersFromConfig() {
  const cfg = game.getConfig();
  sensors.setShakeLimitHint(cfg.shakeLimit);
  for (const s of SLIDERS) {
    s.el.value = String(cfg[s.key]);
    s.valEl.textContent = `${cfg[s.key]}${s.unit}`;
  }
  configFallback.value = JSON.stringify(cfg, null, 2);
}

function syncMuteButtons() {
  const ico = sound.muted ? '🔇' : '🔊';
  btnMute.textContent = ico;
  btnJulosMute.textContent = ico;
}

// ==================== ACT TRANSITION & APP MOUNTING ====================
function unmountCurrentApp() {
  if (mountedAppModule) {
    mountedAppModule.unmount();
    mountedAppModule = null;
  }
  julosAppWindow.classList.add('hidden');
  julosHome.classList.remove('hidden');
}

function activateAct2View() {
  // Shut down 720p camera & motion listeners cleanly so phone stays cool!
  sensors.stopForAct2();
  suckHeld = false;
  suckPointerId = null;
  sound.stopSuckVortex();

  unmountCurrentApp();
  julosNetStatus.textContent = '📶 5G';

  startScreen.classList.add('hidden');
  victoryScreen.classList.add('hidden');
  hudAct1.classList.add('hidden');
  canvas.classList.add('hidden');
  julosShell.classList.remove('hidden');
}

function mountModularApp(appId, requiredHits) {
  const mod = appModules[appId];
  if (!mod) return;

  unmountCurrentApp();
  julosHome.classList.add('hidden');
  julosAppWindow.classList.remove('hidden');

  activeAppTitle.textContent = `${mod.icon} ${mod.title}`;
  activeAppTag.textContent =
    appId === 'swish'
      ? 'Sista låsningen!'
      : `Rensa med ${requiredHits} glöggpilar`;

  mod.mount(julosAppMount, {
    viewportEl: julosViewport,
    onFireDart: (nx, ny) => triggerJulOsDart(nx, ny),
    onToggleSound: (isOn) => {
      sound.unlock();
      sound.playToggleClick(isOn);
    },
    onSystemStatusChange: ({ airplane, wifi }) => {
      if (airplane) {
        julosNetStatus.textContent = '✈️ Flygplan';
      } else if (!wifi) {
        julosNetStatus.textContent = '📵 Ingen Wi-Fi';
      } else {
        julosNetStatus.textContent = '📶 TomteNet';
      }
    },
  });
  mod.enter({ requiredHits, config: game.getConfig() });
  mountedAppModule = mod;
}

function triggerJulOsDart(normX, normY) {
  sound.unlock();
  const res = game.fireScreenDart(normX, normY);
  if (res.ok) {
    sound.playDartFire();
  }
}

// ==================== START / RESTART / CONTROLS ====================
async function beginGame(requestedMode) {
  sound.unlock();
  sound.playUiTap();

  preferredStartMode = requestedMode;
  suckHeld = false;
  suckPointerId = null;
  unmountCurrentApp();
  julosNotif.classList.remove('visible');

  if (requestedMode === 'ar') {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
  } else {
    sensors.start2D();
  }

  sensors.recenter();
  sensors.setShakeLimitHint(game.getConfig().shakeLimit);
  game.start(sensors.mode);

  startScreen.classList.add('hidden');
  victoryScreen.classList.add('hidden');
  julosShell.classList.add('hidden');
  canvas.classList.remove('hidden');
  hudAct1.classList.remove('hidden');

  if (sensors.mode === 'ar') {
    showBannerToast('🧭 Vänd dig mot gröna riktningen och smyg lugna steg framåt!', '', 3.4);
  } else {
    showBannerToast('🛋️ Svep mot gröna pilen och tryck 👣 Smyg ett steg!', '', 3.4);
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
  showBannerToast('🧭 Kompassriktningen nollställd!', 'tone-good', 1.8);
});

btnMode.addEventListener('click', async () => {
  if (game.act !== 1) return;
  sound.unlock();
  sound.playUiTap();
  suckHeld = false;
  if (sensors.mode === 'ar') {
    sensors.start2D('Växlade till 2D-soffläge.');
    preferredStartMode = '2d';
  } else {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
    if (res.mode === 'ar') {
      showBannerToast('📷 AR-spårning aktiv!', 'tone-good', 2.0);
    }
  }
});

function toggleMute() {
  sound.unlock();
  sound.setMuted(!sound.muted);
  syncMuteButtons();
  if (!sound.muted) sound.playUiTap();
}
btnMute.addEventListener('click', toggleMute);
btnJulosMute.addEventListener('click', toggleMute);

function toggleTrimPanel() {
  sound.unlock();
  sound.playUiTap();
  syncSlidersFromConfig();
  trimPanel.classList.toggle('hidden');
}
btnTrim.addEventListener('click', toggleTrimPanel);
btnJulosTrim.addEventListener('click', toggleTrimPanel);

btnCloseTrim.addEventListener('click', () => {
  sound.playUiTap();
  trimPanel.classList.add('hidden');
});

// Trim panel quick jump to Act 2
btnSkipAct2.addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  if (game.status === 'idle' || game.status === 'victory') {
    sensors.start2D();
    game.start('2d');
  }
  game.skipToAct2();
  trimPanel.classList.add('hidden');
});

// Act 1: "👣 Smyg ett steg" fallback button
btnStep.addEventListener('click', () => {
  sound.unlock();
  const res = game.takeStep(sensors.yaw, sensors.pitch);
  if (!res.ok && res.reason === 'misaligned') {
    sound.playUiTap();
  }
});

// Act 1: "🌀 Sug in i mobilen" hold button (~2s)
function handleSuckDown(e) {
  e.preventDefault();
  sound.unlock();
  if (!game.canSuckInAct1()) {
    sound.playUiTap();
    showBannerToast(
      `👣 Smyg närmare först! (${game.distance.toFixed(1)} m — behöver < ${CAPTURE_DISTANCE_M} m)`,
      'tone-gold',
      2.2
    );
    return;
  }
  suckHeld = true;
  suckPointerId = e.pointerId;
  try {
    btnSuck.setPointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
}

function handleSuckUp(e) {
  if (suckPointerId !== null && e.pointerId !== undefined && e.pointerId !== suckPointerId) {
    return;
  }
  suckHeld = false;
  suckPointerId = null;
}

btnSuck.addEventListener('pointerdown', handleSuckDown);
btnSuck.addEventListener('pointerup', handleSuckUp);
btnSuck.addEventListener('pointercancel', handleSuckUp);
btnSuck.addEventListener('lostpointercapture', () => {
  suckHeld = false;
  suckPointerId = null;
});

// Keyboard shortcuts for desktop testing
window.addEventListener('keydown', (e) => {
  if (game.status !== 'playing') return;
  if (game.act === 1) {
    if ((e.code === 'KeyE' || e.code === 'KeyF') && !e.repeat) {
      btnStep.click();
    } else if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      if (game.canSuckInAct1()) suckHeld = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    suckHeld = false;
  }
});

// ==================== ACT 2: JUL-OS TOUCH / SHOOT / ICON HANDLERS ====================
julosHome.addEventListener('pointerdown', (e) => {
  if (game.act !== 2 || game.activeAppId !== null) return;
  const vp = julosViewport.getBoundingClientRect();
  if (vp.width <= 0 || vp.height <= 0) return;

  const nx = (e.clientX - vp.left) / vp.width;
  const ny = (e.clientY - vp.top) / vp.height;

  // Whenever the spirit is loose or dashing on Hemskärm, EVERY tap fires a Glöggpil!
  if (game.homeSpirit.loose || game.homeSpirit.escapingToAppId) {
    e.preventDefault();
    triggerJulOsDart(nx, ny);
    return;
  }

  // If tap landed on empty wallpaper while spirit is inside an app, fire a harmless dart
  const iconBtn = e.target.closest('.app-icon-btn');
  if (!iconBtn) {
    e.preventDefault();
    triggerJulOsDart(nx, ny);
  }
});

Object.entries(APP_ICON_ELS).forEach(([appId, refs]) => {
  refs.btn.addEventListener('click', (e) => {
    if (game.act !== 2 || game.activeAppId !== null) return;

    // If spirit is still loose on Home screen, shoot at the icon's coordinates rather than opening empty app
    if (game.homeSpirit.loose || game.homeSpirit.escapingToAppId) {
      const vp = julosViewport.getBoundingClientRect();
      if (vp.width > 0 && vp.height > 0) {
        const rect = refs.btn.getBoundingClientRect();
        const nx = (rect.left + rect.width * 0.5 - vp.left) / vp.width;
        const ny = (rect.top + rect.height * 0.5 - vp.top) / vp.height;
        triggerJulOsDart(nx, ny);
      }
      return;
    }

    e.stopPropagation();
    sound.unlock();
    const res = game.openApp(appId);
    if (res.ok) {
      sound.playUiTap();
    } else if (res.reason === 'already_cleared') {
      sound.playUiTap();
      julosHomePrompt.textContent = '✅ Den appen är redan rensad & låst!';
    } else if (res.reason === 'locked_swish') {
      sound.playUiTap();
      julosHomePrompt.textContent = '🔒 Rensa övriga appar & sänk stökigheten till 0 % först!';
    } else if (res.reason === 'spirit_elsewhere') {
      sound.playUiTap();
      julosHomePrompt.textContent = '👀 Öppna appen som hoppar med röd notis-bricka!';
    }
  });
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

  configFallbackWrap.classList.add('visible');
  if (copied) {
    btnCopyConfig.textContent = '✅ Kopierad!';
    setTimeout(() => {
      btnCopyConfig.textContent = '📋 Kopiera config';
    }, 1800);
  } else {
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

// ==================== ACT 1 CANVAS RENDERING ====================
function draw2DBackground(timeSec, viewYaw, viewPitch, bobPx) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.5 + viewPitch * ppd + bobPx;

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
    const pt = projectPoint(star.yaw, star.pitch, viewYaw, viewPitch, bobPx);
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

function drawHorizonCompass(viewYaw, viewPitch, isAR, bobPx) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.5 + viewPitch * ppd + bobPx;
  if (horizonY < -40 || horizonY > viewH + 40) return;

  ctx.save();
  ctx.strokeStyle = isAR ? 'rgba(255, 255, 255, 0.24)' : 'rgba(125, 211, 252, 0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(viewW, horizonY);
  ctx.stroke();

  ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  for (let deg = 0; deg < 360; deg += 30) {
    const dx = shortestAngleDiff(viewYaw, deg);
    if (Math.abs(dx) > FOV_X * 0.65) continue;
    const x = viewW * 0.5 + dx * ppd;
    const major = deg % 90 === 0;
    const tickH = major ? 9 : 5;

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.beginPath();
    ctx.moveTo(x, horizonY - tickH * 0.5);
    ctx.lineTo(x, horizonY + tickH * 0.5);
    ctx.stroke();

    if (major) {
      ctx.fillStyle = 'rgba(203, 213, 225, 0.62)';
      ctx.fillText(`${deg}°`, x, horizonY + 18);
    }
  }
  ctx.restore();
}

function drawParticles3D(viewYaw, viewPitch, particles, bobPx) {
  for (const p of particles) {
    const pt = projectPoint(p.yaw, p.pitch, viewYaw, viewPitch, bobPx);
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

function drawSpiritCharacter(targetCtx, x, y, scale, timeSec, opts = {}) {
  const {
    isReady = false,
    isSpooked = false,
    hitFlash = 0,
    spinRad = 0,
    badgeText = '',
  } = opts;

  const palette = isSpooked
    ? { core: '#ffe4e6', mid: '#fb7185', glow: 'rgba(251, 113, 133, 0.75)' }
    : isReady
    ? { core: '#ecfdf5', mid: '#34d399', glow: 'rgba(52, 211, 153, 0.72)' }
    : { core: '#fef9c3', mid: '#38bdf8', glow: 'rgba(56, 189, 248, 0.62)' };

  const bob = Math.sin(timeSec * 3.8) * 5;

  targetCtx.save();
  targetCtx.translate(x, y + bob);
  targetCtx.scale(scale, scale);
  targetCtx.rotate(spinRad);

  const r = 30;

  // Aura
  const aura = targetCtx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 2.25);
  aura.addColorStop(0, palette.glow);
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  targetCtx.fillStyle = aura;
  targetCtx.beginPath();
  targetCtx.arc(0, 0, r * 2.25, 0, Math.PI * 2);
  targetCtx.fill();

  // Ghostly body
  targetCtx.fillStyle = hitFlash > 0.15 ? '#ffffff' : palette.mid;
  targetCtx.beginPath();
  targetCtx.arc(0, -2, r, Math.PI, 0, false);
  const wave = Math.sin(timeSec * 9) * 4;
  targetCtx.bezierCurveTo(r, r * 0.85, r * 0.45, r * 1.15, r * 0.22, r * 0.82 + wave * 0.5);
  targetCtx.quadraticCurveTo(0, r * 1.32 - wave, -r * 0.25, r * 0.82 + wave * 0.5);
  targetCtx.bezierCurveTo(-r * 0.55, r * 1.12, -r, r * 0.85, -r, -2);
  targetCtx.closePath();
  targetCtx.fill();

  // Inner core
  const inner = targetCtx.createRadialGradient(-6, -8, 3, 0, 0, r * 0.9);
  inner.addColorStop(0, palette.core);
  inner.addColorStop(1, 'rgba(255, 255, 255, 0)');
  targetCtx.fillStyle = inner;
  targetCtx.beginPath();
  targetCtx.arc(0, -2, r * 0.9, 0, Math.PI * 2);
  targetCtx.fill();

  // Eyes
  const eyeY = -4;
  const eyeSpread = 10;
  targetCtx.fillStyle = '#0f172a';
  targetCtx.beginPath();
  targetCtx.arc(-eyeSpread, eyeY, isSpooked ? 5.6 : 4.6, 0, Math.PI * 2);
  targetCtx.arc(eyeSpread, eyeY, isSpooked ? 5.6 : 4.6, 0, Math.PI * 2);
  targetCtx.fill();

  targetCtx.fillStyle = '#ffffff';
  targetCtx.beginPath();
  targetCtx.arc(-eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
  targetCtx.arc(eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
  targetCtx.fill();

  // Mouth
  targetCtx.strokeStyle = '#0f172a';
  targetCtx.lineWidth = 2.2;
  targetCtx.lineCap = 'round';
  targetCtx.beginPath();
  if (isSpooked) {
    targetCtx.fillStyle = '#0f172a';
    targetCtx.ellipse(0, 8, 5, 6, 0, 0, Math.PI * 2);
    targetCtx.fill();
  } else {
    targetCtx.arc(0, 4, 6.5, 0.2, Math.PI - 0.2);
    targetCtx.stroke();
  }

  // Santa Hat
  targetCtx.save();
  targetCtx.translate(0, -r + 4);
  targetCtx.fillStyle = '#dc2626';
  targetCtx.beginPath();
  targetCtx.moveTo(-22, 4);
  targetCtx.quadraticCurveTo(-4, -26, 18, -28 + Math.sin(timeSec * 6) * 2.5);
  targetCtx.quadraticCurveTo(22, -8, 22, 4);
  targetCtx.closePath();
  targetCtx.fill();

  targetCtx.fillStyle = '#f8fafc';
  targetCtx.beginPath();
  targetCtx.roundRect(-25, 0, 50, 10, 5);
  targetCtx.fill();

  targetCtx.beginPath();
  targetCtx.arc(20, -27 + Math.sin(timeSec * 6) * 2.5, 6.5, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.restore();

  if (badgeText) {
    targetCtx.rotate(-spinRad);
    targetCtx.font = '700 11px -apple-system, BlinkMacSystemFont, sans-serif';
    targetCtx.textAlign = 'center';
    targetCtx.fillStyle = isReady ? '#6ee7b7' : '#e0f2fe';
    targetCtx.fillText(badgeText, 0, -r - 38);
  }

  targetCtx.restore();
}

function drawAct1SuckVortex(timeSec, viewYaw, viewPitch, state, bobPx) {
  if (state.suckProgress <= 0.01) return;

  const p = state.suckProgress;
  const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch, bobPx);
  const sinkX = viewW * 0.5;
  const sinkY = viewH - 96;

  ctx.save();
  for (let arm = 0; arm < 3; arm++) {
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(52, 211, 153, 0.75)' : 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 3 + p * 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 22;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const bx = spPt.x + (sinkX - spPt.x) * f;
      const by = spPt.y + (sinkY - spPt.y) * f;
      const spiralR = (1 - f) * (44 + p * 26);
      const ang = timeSec * 12 + f * 9 + (arm * Math.PI * 2) / 3;
      const px = bx + Math.cos(ang) * spiralR;
      const py = by + Math.sin(ang) * spiralR * 0.55;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Glowing phone intake ring at bottom
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 3 + p * 3;
  ctx.beginPath();
  ctx.ellipse(sinkX, sinkY, 44 + p * 18, 16 + p * 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawAct1ReticleAndRadar(timeSec, viewYaw, viewPitch, state) {
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const aligned = state.isFacingSpirit;

  // Center reticle (green when aligned with spirit!)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = aligned ? '#34d399' : 'rgba(226, 232, 240, 0.65)';
  ctx.lineWidth = aligned ? 2.5 : 1.8;
  const gap = 9;
  const arm = 18;
  ctx.beginPath();
  ctx.moveTo(-arm, 0); ctx.lineTo(-gap, 0);
  ctx.moveTo(gap, 0); ctx.lineTo(arm, 0);
  ctx.moveTo(0, -arm); ctx.lineTo(0, -gap);
  ctx.moveTo(0, gap); ctx.lineTo(0, arm);
  ctx.stroke();

  if (aligned) {
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 28 + Math.sin(timeSec * 6) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Green off-screen edge arrow pointing toward spirit
  const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch, 0);
  const spOnScreen =
    Math.abs(spPt.dxDeg) < FOV_X * 0.46 &&
    spPt.x > 28 &&
    spPt.x < viewW - 28 &&
    spPt.y > 90 &&
    spPt.y < viewH - 130;

  if (!spOnScreen) {
    const ang = Math.atan2(-spPt.dyDeg, spPt.dxDeg);
    const rx = Math.max(60, viewW * 0.5 - 36);
    const ry = Math.max(60, (viewH - 280) * 0.5);
    const ax = viewW * 0.5 + Math.cos(ang) * rx;
    const ay = 140 + ry + Math.sin(ang) * ry;
    const degAway = Math.round(angularDistance(viewYaw, viewPitch, state.spirit.yaw, state.spirit.pitch));

    ctx.save();
    ctx.translate(ax, ay);
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText(`👻 ${degAway}°`, 0, 23);
    ctx.restore();
  }

  // Mini-radar (top right) with green direction cone & spirit distance blip
  const r = 38;
  const rcx = viewW - r - 14;
  const rcy = 148 + r;

  ctx.save();
  ctx.translate(rcx, rcy);
  ctx.fillStyle = 'rgba(6, 15, 34, 0.76)';
  ctx.strokeStyle = aligned ? 'rgba(52, 211, 153, 0.7)' : 'rgba(148, 197, 255, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const halfFovRad = ((FOV_X * 0.5) * Math.PI) / 180;
  ctx.fillStyle = aligned ? 'rgba(52, 211, 153, 0.25)' : 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 2, -Math.PI / 2 - halfFovRad, -Math.PI / 2 + halfFovRad);
  ctx.closePath();
  ctx.fill();

  const relYaw = shortestAngleDiff(viewYaw, state.spirit.yaw);
  const spAng = -Math.PI / 2 + (relYaw * Math.PI) / 180;
  const distNorm = Math.min(1, state.distance / Math.max(1.5, state.config.startDistance));
  const spR = 7 + distNorm * (r - 13);

  ctx.fillStyle = '#34d399';
  ctx.shadowColor = '#34d399';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(Math.cos(spAng) * spR, Math.sin(spAng) * spR, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ==================== ACT 2 FX CANVAS RENDERING ====================
function drawAct2Fx(timeSec, state) {
  fxCtx.clearRect(0, 0, viewW, viewH);
  if (state.act !== 2) return;

  const vp = julosViewport.getBoundingClientRect();
  if (vp.width <= 0 || vp.height <= 0) return;

  const toPxX = (nx) => vp.left + nx * vp.width;
  const toPxY = (ny) => vp.top + ny * vp.height;

  // 1. Swish-final celebratory green vortex spiral!
  if (state.status === 'swish_vortex') {
    const cx = toPxX(0.5);
    const cy = toPxY(0.5);
    fxCtx.save();
    for (let ring = 0; ring < 4; ring++) {
      fxCtx.strokeStyle = ring % 2 === 0 ? 'rgba(52, 211, 153, 0.85)' : 'rgba(16, 185, 129, 0.65)';
      fxCtx.lineWidth = 4;
      fxCtx.beginPath();
      const rad = 22 + ring * 24 + Math.sin(timeSec * 10 + ring) * 6;
      const startA = timeSec * (6 + ring * 1.5);
      fxCtx.arc(cx, cy, rad, startA, startA + Math.PI * 1.45);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  // 2. Loose or escaping Swish-ande on Jul-OS Home screen
  if (state.activeAppId === null && state.homeSpirit.visible) {
    const hs = state.homeSpirit;
    const sx = toPxX(hs.x);
    const sy = toPxY(hs.y);
    const scale = hs.escapingToAppId ? 0.72 : 0.88;
    drawSpiritCharacter(fxCtx, sx, sy, scale, timeSec, {
      isReady: false,
      isSpooked: false,
      hitFlash: hs.hitFlash,
      spinRad: hs.escapingToAppId ? timeSec * 10 : Math.sin(timeSec * 4) * 0.14,
      badgeText: hs.escapingToAppId ? '' : 'TRÄFFA MIG!',
    });
  }

  // 3. Flying 2D Glöggpilar across Jul-OS
  for (const d of state.screenDarts) {
    const sx = toPxX(d.startX);
    const sy = toPxY(d.startY);
    const tx = toPxX(d.targetX);
    const ty = toPxY(d.targetY);
    const t = Math.min(1, d.progress);

    const x = sx + (tx - sx) * t;
    const y = sy + (ty - sy) * t - Math.sin(t * Math.PI) * 32;
    const scale = 1.18 - t * 0.45;

    const trailT = Math.max(0, t - 0.2);
    const px = sx + (tx - sx) * trailT;
    const py = sy + (ty - sy) * trailT - Math.sin(trailT * Math.PI) * 32;

    fxCtx.save();
    const grad = fxCtx.createLinearGradient(px, py, x, y);
    grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0.95)');
    fxCtx.strokeStyle = grad;
    fxCtx.lineWidth = 5 * scale;
    fxCtx.lineCap = 'round';
    fxCtx.beginPath();
    fxCtx.moveTo(px, py);
    fxCtx.lineTo(x, y);
    fxCtx.stroke();

    fxCtx.fillStyle = '#fb7185';
    fxCtx.shadowColor = '#fbbf24';
    fxCtx.shadowBlur = 12;
    fxCtx.beginPath();
    fxCtx.arc(x, y, 8 * scale, 0, Math.PI * 2);
    fxCtx.fill();

    fxCtx.fillStyle = '#fef08a';
    fxCtx.beginPath();
    fxCtx.arc(x, y, 4 * scale, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // 4. 2D Spice puffs & Swish confetti particles
  for (const p of state.particles2D) {
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    fxCtx.globalAlpha = alpha;
    fxCtx.fillStyle = p.color;
    fxCtx.beginPath();
    fxCtx.arc(toPxX(p.x), toPxY(p.y), p.size, 0, Math.PI * 2);
    fxCtx.fill();
  }
  fxCtx.globalAlpha = 1;
}

// ==================== HUD & DEBUG SYNC ====================
function updateAct1Hud(state, dt) {
  hudTimer.textContent = formatTime(state.stats.elapsedSec);
  distanceStepsLbl.textContent = `👣 Steg: ${state.stats.stepsAct1}`;

  const distStr = `${state.distance.toFixed(2)} m`;
  distanceVal.textContent = state.canSuck ? `🌀 ${distStr} (FÅNGA!)` : `${distStr} kvar`;
  distanceVal.classList.toggle('in-range', state.canSuck);

  const startD = Math.max(1.2, state.config.startDistance);
  const progressPct = Math.round(
    Math.max(0, Math.min(1, (startD - state.distance) / (startD - CAPTURE_DISTANCE_M * 0.85))) * 100
  );
  distanceFill.style.width = `${progressPct}%`;

  // Show manual step button in 2D couch mode or when motion sensor is missing/denied
  const showManualStep = sensors.needsManualStepButton();
  btnStep.classList.toggle('hidden', !showManualStep);
  btnStepSub.textContent = state.isFacingSpirit
    ? '✅ Grön riktning — ta ett steg!'
    : '🧭 Vänd mot grön pil först';

  // Suction button state
  btnSuck.classList.toggle('ready', state.canSuck && !state.isSucking);
  btnSuck.classList.toggle('sucking', state.isSucking);
  suckProgressFill.style.width = `${Math.round(state.suckProgress * 100)}%`;

  if (state.isSucking) {
    btnSuckLabel.textContent = `🌀 Suger in... ${Math.round(state.suckProgress * 100)}%`;
    btnSuckSub.textContent = 'Släpp inte!';
  } else if (state.canSuck) {
    btnSuckLabel.textContent = '🌀 Sug in i mobilen';
    btnSuckSub.textContent = `Håll inne ~${state.config.suckDuration} s!`;
  } else {
    btnSuckLabel.textContent = '🌀 Sug in i mobilen';
    btnSuckSub.textContent = `Kom under ${CAPTURE_DISTANCE_M} m först`;
  }

  // Banner guidance
  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    statusBanner.textContent = toastMessage;
    statusBanner.className = toastTone;
  } else if (state.isSucking) {
    statusBanner.textContent = '🌀 Håll kvar! Virveln drar in Swish-anden i mobilen...';
    statusBanner.className = 'tone-good';
  } else if (state.canSuck) {
    statusBanner.textContent = '🌀 Tillräckligt nära (< 0.8 m)! Håll inne "Sug in i mobilen"!';
    statusBanner.className = 'tone-good';
  } else if (state.isFacingSpirit) {
    statusBanner.textContent = showManualStep
      ? '✅ Rätt riktning! Tryck "👣 Smyg ett steg" i lugn takt.'
      : '✅ Rätt riktning! Smyg lugna steg framåt mot anden.';
    statusBanner.className = 'tone-good';
  } else {
    statusBanner.textContent = '🧭 Vänd dig mot gröna pilen på skärmen/radarn!';
    statusBanner.className = '';
  }
}

function updateAct2Hud(state) {
  julosTimer.textContent = formatTime(state.stats.elapsedSec);
  julosRowdyPct.textContent = `${state.rowdiness}%`;
  julosRowdyPct.classList.toggle('zero', state.rowdiness === 0);
  julosRowdyFill.style.width = `${state.rowdiness}%`;

  // Sync the 4 app icons on Hemskärm
  Object.entries(APP_ICON_ELS).forEach(([id, refs]) => {
    const app = state.apps[id];
    if (!app) return;

    const showBadge = app.badge > 0 && !app.cleared;
    refs.badge.classList.toggle('hidden', !showBadge);
    refs.badge.textContent = String(app.badge || 1);

    refs.btn.classList.toggle('hopping', app.hasSpirit && !app.cleared);
    refs.btn.classList.toggle('cleared', app.cleared);

    if (id === 'swish') {
      refs.btn.classList.toggle('locked-swish', !app.unlocked);
      refs.btn.classList.toggle('swish-ready', app.unlocked);
      refs.tag.classList.remove('hidden');
      refs.tag.classList.toggle('tag-locked', !app.unlocked);
      refs.tag.textContent = app.cleared
        ? '✅ Fångad'
        : app.unlocked
        ? '💚 ÖPPNA!'
        : '🔒 Låst';
    } else {
      refs.tag.classList.toggle('hidden', !app.cleared);
    }
  });

  // Home screen prompt copy
  if (state.activeAppId === null) {
    if (state.homeSpirit.loose) {
      julosHomePrompt.textContent = '🍷 Tryck på anden för att skjuta en glöggpil!';
    } else if (state.homeSpirit.escapingToAppId) {
      const targetApp = state.apps[state.homeSpirit.escapingToAppId];
      julosHomePrompt.textContent = `💨 Anden smiter in i ${targetApp ? targetApp.name : 'nästa app'}...`;
    } else {
      const haunted = Object.values(state.apps).find((a) => a.hasSpirit && !a.cleared);
      if (haunted) {
        julosHomePrompt.textContent =
          haunted.id === 'swish'
            ? '💚 Swish är upplåst! Tryck på Swish för finalen!'
            : `🔴 Anden gömmer sig i ${haunted.name} — öppna appen!`;
      }
    }
  }

  // Dock status copy
  julosDockTitle.textContent =
    state.dartCooldown > 0.03 ? '🍷 Laddar glöggpil...' : '🍷 Glöggpilar redo';
  julosDockSub.textContent =
    state.activeAppId === 'swish'
      ? 'Sätt sista låsningen i Swish-ringen!'
      : state.activeAppId === 'settings'
      ? 'Slå tillbaka reglagen & skjut anden!'
      : 'Tryck på anden/målet för att skjuta!';
}

function updateTrimDebug(state) {
  if (trimPanel.classList.contains('hidden')) return;
  const dbg = sensors.getDebugInfo();
  dbgMode.textContent =
    state.act === 2
      ? `${state.stats.modeLabel} (Kamera av)`
      : dbg.mode.toUpperCase() + (dbg.hasCamera ? ' (720p)' : '');
  dbgSensors.textContent = `${dbg.hasGyro ? 'Ja' : 'Nej'} / ${dbg.hasMotion ? 'Ja' : 'Nej'}`;
  dbgAngles.textContent = `${dbg.yaw.toFixed(1)}° / ${dbg.pitch.toFixed(1)}°`;
  dbgAct.textContent =
    state.act === 1
      ? `Akt 1 (${state.distance.toFixed(2)} m)`
      : `Akt 2 (${state.activeAppId || 'hem'} · ${state.rowdiness}%)`;
  dbgAccel.textContent = `${dbg.linearAccel.toFixed(1)} m/s² (topp ${dbg.peakAccel.toFixed(1)}) · ${state.stats.stepsAct1} steg`;
}

function showVictoryScreen(stats) {
  unmountCurrentApp();
  hudAct1.classList.add('hidden');
  julosShell.classList.add('hidden');
  victoryScreen.classList.remove('hidden');

  statTime.textContent = formatTime(stats.elapsedSec);
  statSteps.textContent = String(stats.stepsAct1);
  statHits.textContent = String(stats.dartHits);
  statMode.textContent = stats.modeLabel;
}

// ==================== MAIN 60 FPS GAME LOOP ====================
let lastTs = performance.now();

function frame(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  const timeSec = ts / 1000;

  sensors.update(dt);
  const motion = sensors.consumeMotionFrame();

  if (mountedAppModule && game.act === 2 && game.activeAppId === mountedAppModule.id) {
    mountedAppModule.update(dt, timeSec);
  }

  const events = game.update(dt, {
    aimYaw: sensors.yaw,
    aimPitch: sensors.pitch,
    angularSpeed: sensors.angularSpeed,
    maxAccel: motion.maxAccel,
    steps: motion.steps,
    suckActive: suckHeld,
    resolveAppDart: (nx, ny, appId) => {
      if (mountedAppModule && mountedAppModule.id === appId) {
        return mountedAppModule.onDartImpact(nx, ny);
      }
      return { hit: false };
    },
  });

  const state = game.getState();

  // Process game events
  for (const ev of events) {
    if (ev.type === 'step_taken') {
      const closeness = 1 - Math.min(1, ev.distance / Math.max(1.5, state.config.startDistance));
      sound.playFootstep(closeness);
      if (ev.readyToSuck) {
        showBannerToast('🌀 Under 0.8 m! Håll inne "Sug in i mobilen"!', 'tone-good', 2.6);
      }
    } else if (ev.type === 'step_misaligned') {
      showBannerToast(`🧭 Vänd dig mot gröna pilen (${ev.degAway}°) innan du smyger fram!`, 'tone-gold', 2.2);
    } else if (ev.type === 'spirit_spooked') {
      suckHeld = false;
      sound.playSpiritSpooked();
      showBannerToast(`😱 Skakigt! Anden skrämdes och backade till ${ev.distance.toFixed(1)} m!`, 'tone-warn', 2.8);
    } else if (ev.type === 'entered_act2') {
      sound.playSuckComplete();
      activateAct2View();
    } else if (ev.type === 'os_notification') {
      showJulOsNotification(ev);
    } else if (ev.type === 'app_opened') {
      mountModularApp(ev.appId, ev.requiredHits);
    } else if (ev.type === 'dart_hit') {
      sound.playDartHit();
      if (ev.triggeredSabotage) {
        setTimeout(() => sound.playSabotageAlert(), 160);
      }
    } else if (ev.type === 'dart_blocked') {
      sound.playSabotageAlert();
    } else if (ev.type === 'dart_swoosh') {
      sound.playDartSwoosh();
    } else if (ev.type === 'app_cleared') {
      sound.playAppCleared();
      setTimeout(() => {
        if (game.act === 2 && game.activeAppId === null) {
          unmountCurrentApp();
        }
      }, 460);
    } else if (ev.type === 'swish_capture_started') {
      sound.playSwishVictory();
    } else if (ev.type === 'victory') {
      showVictoryScreen(ev.stats);
    }
  }

  // Continuous Act 1 audio (stealth approach pulse + suction vortex)
  if (state.status === 'playing' && state.act === 1) {
    sound.setSuckVortexState(state.isSucking, state.suckProgress, dt);
    const closeness = 1 - Math.min(1, state.distance / Math.max(1.5, state.config.startDistance));
    sound.updateStealthPulse(dt, closeness, state.isFacingSpirit, !state.isSucking);
  } else {
    sound.stopSuckVortex();
  }

  // Render Act 1 or Act 2
  if (state.act === 1) {
    fxCtx.clearRect(0, 0, viewW, viewH);
    ctx.clearRect(0, 0, viewW, viewH);

    const bobPx = Math.sin(state.stepBob * Math.PI) * 7;

    ctx.save();
    if (state.screenShake > 0.01) {
      const mag = state.screenShake * 11;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    const isAR = sensors.mode === 'ar' && sensors.hasCamera;
    if (!isAR) {
      draw2DBackground(timeSec, sensors.yaw, sensors.pitch, bobPx);
    }

    drawHorizonCompass(sensors.yaw, sensors.pitch, isAR, bobPx);
    drawParticles3D(sensors.yaw, sensors.pitch, state.particles3D, bobPx);

    if (state.status === 'playing') {
      drawAct1SuckVortex(timeSec, sensors.yaw, sensors.pitch, state, bobPx);

      const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, sensors.yaw, sensors.pitch, bobPx);
      if (spPt.visible) {
        drawSpiritCharacter(ctx, spPt.x, spPt.y, state.spirit.scale, timeSec, {
          isReady: state.canSuck,
          isSpooked: state.spirit.spookTimer > 0,
          hitFlash: state.spirit.hitFlash,
          spinRad: state.isSucking ? timeSec * (8 + state.suckProgress * 16) : 0,
          badgeText: state.canSuck ? '🌀 SUG IN NU!' : `📏 ${state.distance.toFixed(1)} m`,
        });
      }
    }

    ctx.restore();

    if (state.status === 'playing') {
      drawAct1ReticleAndRadar(timeSec, sensors.yaw, sensors.pitch, state);
      updateAct1Hud(state, dt);
    }
  } else {
    // Act 2: apply subtle punchy screenShake to Jul-OS shell
    if (state.screenShake > 0.01) {
      const mag = state.screenShake * 8;
      const sx = ((Math.random() - 0.5) * mag * 2).toFixed(1);
      const sy = ((Math.random() - 0.5) * mag * 2).toFixed(1);
      julosShell.style.transform = `translate(${sx}px, ${sy}px)`;
    } else if (julosShell.style.transform) {
      julosShell.style.transform = '';
    }

    updateAct2Hud(state);
    drawAct2Fx(timeSec, state);
  }

  updateTrimDebug(state);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
