/**
 * main.js — 60 FPS dual-act renderer, Ghost Camera optical blur/focus & photo-frame flight,
 * Jul-OS app coordinator, HUD binding, and Trim-panel wiring together SoundEngine,
 * SensorController, SpiritGame, and modular Jul-OS apps (Fas 1d).
 */

import { SoundEngine } from './audio.js';
import { SensorController, shortestAngleDiff } from './sensors.js';
import {
  SpiritGame,
  DEFAULT_CONFIG,
  VIEWFINDER_HALF_YAW_DEG,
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
const cameraFlashEl = document.getElementById('camera-flash');

const startScreen = document.getElementById('start-screen');
const victoryScreen = document.getElementById('victory-screen');
const hudAct1 = document.getElementById('hud-act1');
const julosShell = document.getElementById('julos-shell');

const btnStartAr = document.getElementById('btn-start-ar');
const btnStart2d = document.getElementById('btn-start-2d');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnVictoryTrim = document.getElementById('btn-victory-trim');

// Act 1 Ghost Camera HUD
const hudTimer = document.getElementById('hud-timer');
const btnRecenter = document.getElementById('btn-recenter');
const btnMode = document.getElementById('btn-mode');
const btnMute = document.getElementById('btn-mute');
const btnTrim = document.getElementById('btn-trim');
const statusBanner = document.getElementById('status-banner');

const sharpnessStatusLbl = document.getElementById('sharpness-status-lbl');
const sharpnessVal = document.getElementById('sharpness-val');
const sharpnessFill = document.getElementById('sharpness-fill');

const focusSliderCard = document.getElementById('focus-slider-card');
const sliderCameraFocus = document.getElementById('slider-camera-focus');
const focusDialVal = document.getElementById('focus-dial-val');
const btnSnapPhoto = document.getElementById('btn-snap-photo');
const btnSnapLabel = document.getElementById('btn-snap-label');
const btnSnapSub = document.getElementById('btn-snap-sub');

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

// Victory stats (5 items per ORDER #004)
const statTime = document.getElementById('stat-time');
const statPhotoTime = document.getElementById('stat-photo-time');
const statHits = document.getElementById('stat-hits');
const statQuests = document.getElementById('stat-quests');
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
const dbgFocus = document.getElementById('dbg-focus');

const SLIDERS = [
  { key: 'sectorLimit', prefix: '±', unit: '°', el: document.getElementById('slider-sectorLimit'), valEl: document.getElementById('val-sectorLimit') },
  { key: 'focusTolerance', prefix: '±', unit: '', el: document.getElementById('slider-focusTolerance'), valEl: document.getElementById('val-focusTolerance') },
  { key: 'focusShiftCount', prefix: '', unit: '', el: document.getElementById('slider-focusShiftCount'), valEl: document.getElementById('val-focusShiftCount') },
  { key: 'hitsToCapture', prefix: '', unit: '', el: document.getElementById('slider-hitsToCapture'), valEl: document.getElementById('val-hitsToCapture') },
  { key: 'dartSpeed', prefix: '', unit: ' /s', el: document.getElementById('slider-dartSpeed'), valEl: document.getElementById('val-dartSpeed') },
  { key: 'msgTimerSec', prefix: '', unit: ' s', el: document.getElementById('slider-msgTimerSec'), valEl: document.getElementById('val-msgTimerSec') },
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

// Screen position snapshot of spirit when "📸 Fånga" is clicked for shrinking Polaroid flight
let capturedSpiritPos = { x: 0, y: 0 };

function showBannerToast(msg, tone = '', duration = 2.4) {
  toastMessage = msg;
  toastTone = tone;
  toastTimer = duration;
}

function triggerCameraFlash() {
  cameraFlashEl.classList.add('flash-now');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      cameraFlashEl.classList.remove('flash-now');
    });
  });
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
  }, 3200);
}

const sensors = new SensorController({
  videoEl,
  panTargetEl: canvas,
  onModeChange: ({ mode, reason }) => {
    const showCam = mode === 'ar' && sensors.hasCamera && game.act === 1 && game.status === 'playing';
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

// ==================== VIEWPORT & PROJECTION ====================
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

function projectPoint(yaw, pitch, viewYaw, viewPitch) {
  const dxDeg = shortestAngleDiff(viewYaw, yaw);
  const dyDeg = pitch - viewPitch;
  const ppd = getPixelsPerDeg();
  const x = viewW * 0.5 + dxDeg * ppd;
  const y = viewH * 0.46 - dyDeg * ppd;
  const margin = 120;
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
  for (const s of SLIDERS) {
    s.el.value = String(cfg[s.key]);
    s.valEl.textContent = `${s.prefix}${cfg[s.key]}${s.unit}`;
  }
  configFallback.value = JSON.stringify(cfg, null, 2);

  if (mountedAppModule && typeof mountedAppModule.setConfig === 'function') {
    mountedAppModule.setConfig(cfg);
  }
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

function revealJulOsShell() {
  // Shut down 720p camera & orientation listeners cleanly so phone stays cool!
  sensors.stopForAct2();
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

  const tagMap = {
    photos: `Frostsvep + ${requiredHits} glöggpilar`,
    messages: `Stoppa bus-SMS + ${requiredHits} glöggpilar`,
    settings: `4 gröna reglage + ${requiredHits} glöggpilar`,
    swish: 'Sista låsningen!',
  };

  activeAppTitle.textContent = `${mod.icon} ${mod.title}`;
  activeAppTag.textContent = tagMap[appId] || 'Mini-uppdrag';

  mod.mount(julosAppMount, {
    viewportEl: julosViewport,
    onFireDart: (nx, ny) => triggerJulOsDart(nx, ny),
    onFrostWipe: (progress) => {
      sound.unlock();
      sound.playFrostWipe(progress);
    },
    onWarningBeep: (urgency) => {
      sound.unlock();
      sound.playChatWarningBeep(urgency);
    },
    onPrankBlocked: () => {
      sound.unlock();
      sound.playChatBlocked();
    },
    onCoupledToggle: ({ isCoupled, greenCount }) => {
      sound.unlock();
      sound.playCoupledToggleClick(isCoupled, greenCount);
    },
    onSabotageBuzz: () => {
      sound.unlock();
      sound.playSabotageAlert();
    },
    onQuestComplete: (completedAppId) => {
      game.completeActiveAppQuest(completedAppId);
    },
    onSystemStatusChange: ({ airplane, wifi, swishChannel }) => {
      if (airplane) {
        julosNetStatus.textContent = '✈️ Flygplan';
      } else if (!wifi) {
        julosNetStatus.textContent = '📵 Ingen Wi-Fi';
      } else if (!swishChannel) {
        julosNetStatus.textContent = '⚠️ Swish AV';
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

// ==================== START / RESTART / GHOST CAMERA CONTROLS ====================
async function beginGame(requestedMode) {
  sound.unlock();
  sound.playUiTap();

  preferredStartMode = requestedMode;
  unmountCurrentApp();
  julosNotif.classList.remove('visible');

  if (requestedMode === 'ar') {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
  } else {
    sensors.start2D();
  }

  sensors.recenter();
  game.start(sensors.mode);

  sliderCameraFocus.value = String(game.focusValue);
  focusDialVal.textContent = `${Math.round(game.focusValue)} / 100`;

  startScreen.classList.add('hidden');
  victoryScreen.classList.add('hidden');
  julosShell.classList.add('hidden');
  canvas.classList.remove('hidden');
  hudAct1.classList.remove('hidden');

  if (sensors.mode === 'ar') {
    showBannerToast('📷 Håll den suddiga anden i sökaren och dra fokusreglaget!', '', 3.4);
  } else {
    showBannerToast('🛋️ Svep så anden ligger i sökaren och dra fokusreglaget!', '', 3.4);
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
  showBannerToast('🧭 Sökarens mitt nollställd (0°)!', 'tone-good', 1.8);
});

btnMode.addEventListener('click', async () => {
  if (game.act !== 1 || game.status !== 'playing') return;
  sound.unlock();
  sound.playUiTap();
  if (sensors.mode === 'ar') {
    sensors.start2D('Växlade till 2D-soffläge.');
    preferredStartMode = '2d';
  } else {
    const res = await sensors.startAR();
    preferredStartMode = res.mode;
    if (res.mode === 'ar') {
      showBannerToast('📷 AR-Spökkamera aktiv!', 'tone-good', 2.0);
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
  revealJulOsShell();
  trimPanel.classList.add('hidden');
});

// Act 1: One-handed Focus Slider
sliderCameraFocus.addEventListener('input', () => {
  sound.unlock();
  const val = Number(sliderCameraFocus.value);
  game.setFocusValue(val);
  focusDialVal.textContent = `${Math.round(val)} / 100`;
  sound.playFocusTone(game.sharpness, game.isInViewfinder);
});

// Act 1: "📸 Fånga" Shutter Button
btnSnapPhoto.addEventListener('click', () => {
  sound.unlock();
  const spPt = projectPoint(game.spirit.yaw, game.spirit.pitch, sensors.yaw, sensors.pitch);
  capturedSpiritPos = {
    x: Math.max(60, Math.min(viewW - 60, spPt.x)),
    y: Math.max(100, Math.min(viewH - 140, spPt.y)),
  };

  const res = game.snapPhoto();
  if (!res.ok) {
    sound.playUiTap();
    if (res.reason === 'not_in_viewfinder') {
      showBannerToast('🧭 Rikta kamerans sökare mot anden först!', 'tone-gold', 2.2);
    } else {
      showBannerToast('🎚️ Dra fokusreglaget tills fokusringen låser grönt!', 'tone-gold', 2.2);
    }
  }
});

// Keyboard shortcuts for desktop testing
window.addEventListener('keydown', (e) => {
  if (game.status !== 'playing' || game.act !== 1) return;
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    btnSnapPhoto.click();
  } else if (e.code === 'BracketLeft' || e.code === 'KeyQ') {
    sliderCameraFocus.value = String(Math.max(0, Number(sliderCameraFocus.value) - 3));
    sliderCameraFocus.dispatchEvent(new Event('input'));
  } else if (e.code === 'BracketRight' || e.code === 'KeyE') {
    sliderCameraFocus.value = String(Math.min(100, Number(sliderCameraFocus.value) + 3));
    sliderCameraFocus.dispatchEvent(new Event('input'));
  }
});

// ==================== ACT 2: JUL-OS TOUCH / SHOOT / ICON HANDLERS ====================
julosHome.addEventListener('pointerdown', (e) => {
  if (game.act !== 2 || game.activeAppId !== null) return;
  const vp = julosViewport.getBoundingClientRect();
  if (vp.width <= 0 || vp.height <= 0) return;

  const nx = (e.clientX - vp.left) / vp.width;
  const ny = (e.clientY - vp.top) / vp.height;

  if (game.homeSpirit.escapingToAppId) {
    e.preventDefault();
    triggerJulOsDart(nx, ny);
    return;
  }

  const iconBtn = e.target.closest('.app-icon-btn');
  if (!iconBtn) {
    e.preventDefault();
    triggerJulOsDart(nx, ny);
  }
});

Object.entries(APP_ICON_ELS).forEach(([appId, refs]) => {
  refs.btn.addEventListener('click', (e) => {
    if (game.act !== 2 || game.activeAppId !== null) return;

    if (game.homeSpirit.escapingToAppId) {
      const targetApp = game.apps[game.homeSpirit.escapingToAppId];
      julosHomePrompt.textContent = `💨 Vänta ett ögonblick — anden dyker in i ${targetApp ? targetApp.name : 'nästa app'}!`;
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
      julosHomePrompt.textContent = '🔒 Rensa Bilder, Meddelanden & Inställningar till 0 % först!';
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

// ==================== ACT 1 CANVAS RENDERING ("SPÖKKAMERAN") ====================
function draw2DBackground(timeSec, viewYaw, viewPitch) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.46 + viewPitch * ppd;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  skyGrad.addColorStop(0, '#040917');
  skyGrad.addColorStop(0.55, '#0b1a36');
  skyGrad.addColorStop(1, '#11264a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  const auroraY = horizonY - 110;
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

  ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
  for (const fl of SNOWFLAKES) {
    const sx = ((fl.x * viewW + Math.sin(timeSec + fl.phase) * 14) % viewW + viewW) % viewW;
    const sy = ((fl.y * viewH + timeSec * fl.vy * viewH) % viewH + viewH) % viewH;
    ctx.beginPath();
    ctx.arc(sx, sy, fl.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHorizonAndSector(viewYaw, viewPitch, isAR, sectorLimit) {
  const ppd = getPixelsPerDeg();
  const horizonY = viewH * 0.46 + viewPitch * ppd;
  if (horizonY < -40 || horizonY > viewH + 40) return;

  ctx.save();
  ctx.strokeStyle = isAR ? 'rgba(255, 255, 255, 0.22)' : 'rgba(125, 211, 252, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(viewW, horizonY);
  ctx.stroke();

  // Subtle sector boundary markers at ±sectorLimit°
  [-sectorLimit, sectorLimit].forEach((boundDeg) => {
    const dx = shortestAngleDiff(viewYaw, boundDeg);
    if (Math.abs(dx) <= FOV_X * 0.65) {
      const bx = viewW * 0.5 + dx * ppd;
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(bx, horizonY - 26);
      ctx.lineTo(bx, horizonY + 26);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });
  ctx.restore();
}

function drawParticles3D(viewYaw, viewPitch, particles) {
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

/**
 * Draws Swish-anden with full optical blur / out-of-focus silhouette support.
 * Uses cross-browser layered bokeh ghost passes + CSS canvas filter (where available)
 * so out-of-focus looks like a genuinely blurry, softly glowing silhouette on iOS Safari & Chrome,
 * and snaps razor-sharp at blurAmount === 0!
 */
function drawSpiritCharacter(targetCtx, x, y, scale, timeSec, opts = {}) {
  const {
    isLocked = false,
    isGrinning = false,
    blurAmount = 0,
    hitFlash = 0,
    spinRad = 0,
    badgeText = '',
  } = opts;

  // Cross-browser optical bokeh silhouette when blurry!
  if (blurAmount > 0.04) {
    const spread = blurAmount * 22 * scale;
    const glowR = (42 + blurAmount * 36) * scale;
    const bob = Math.sin(timeSec * 3.8) * 5;

    targetCtx.save();
    targetCtx.translate(x, y + bob);

    // Soft outer glowing silhouette aura
    const aura = targetCtx.createRadialGradient(0, 0, 4, 0, 0, glowR);
    aura.addColorStop(0, isGrinning ? 'rgba(251, 191, 36, 0.52)' : 'rgba(56, 189, 248, 0.48)');
    aura.addColorStop(0.55, 'rgba(56, 189, 248, 0.18)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    targetCtx.fillStyle = aura;
    targetCtx.beginPath();
    targetCtx.arc(0, 0, glowR, 0, Math.PI * 2);
    targetCtx.fill();

    // Multi-pass bokeh ghost silhouettes around center
    const passes = 6;
    for (let i = 0; i < passes; i++) {
      const ang = (i / passes) * Math.PI * 2 + timeSec * 1.4;
      const ox = Math.cos(ang) * spread;
      const oy = Math.sin(ang) * spread * 0.85;
      targetCtx.save();
      targetCtx.translate(ox, oy);
      targetCtx.scale(scale * (1 + blurAmount * 0.12), scale * (1 + blurAmount * 0.12));
      targetCtx.globalAlpha = 0.16 * (1 - blurAmount * 0.25);

      // Soft ghostly silhouette shape + faint red cap hint
      targetCtx.fillStyle = '#7dd3fc';
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 31, 0, Math.PI * 2);
      targetCtx.fill();

      targetCtx.fillStyle = '#f87171';
      targetCtx.beginPath();
      targetCtx.arc(2, -28, 17, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.restore();
    }
    targetCtx.restore();

    // Draw sharp details faded proportionally to sharpness (invisible at high blur, emerging near focus!)
    if (blurAmount > 0.72) {
      return;
    }
  }

  const detailAlpha = blurAmount > 0.04 ? Math.max(0.18, 1 - blurAmount * 1.15) : 1;

  const palette = isGrinning
    ? { core: '#fef9c3', mid: '#fbbf24', glow: 'rgba(251, 191, 36, 0.72)' }
    : isLocked
    ? { core: '#ecfdf5', mid: '#34d399', glow: 'rgba(52, 211, 153, 0.75)' }
    : { core: '#fef9c3', mid: '#38bdf8', glow: 'rgba(56, 189, 248, 0.62)' };

  const bob = Math.sin(timeSec * 3.8) * 5;

  targetCtx.save();
  targetCtx.globalAlpha = detailAlpha;
  if (blurAmount > 0.04 && typeof targetCtx.filter === 'string') {
    targetCtx.filter = `blur(${(blurAmount * 7).toFixed(1)}px)`;
  }
  targetCtx.translate(x, y + bob);
  targetCtx.scale(scale, scale);
  targetCtx.rotate(spinRad);

  const r = 30;

  // Aura
  const aura = targetCtx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 2.15);
  aura.addColorStop(0, palette.glow);
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  targetCtx.fillStyle = aura;
  targetCtx.beginPath();
  targetCtx.arc(0, 0, r * 2.15, 0, Math.PI * 2);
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

  // Eyes (mischievous squint when grinning!)
  const eyeY = -4;
  const eyeSpread = 10;
  targetCtx.fillStyle = '#0f172a';
  if (isGrinning) {
    targetCtx.strokeStyle = '#0f172a';
    targetCtx.lineWidth = 2.8;
    targetCtx.lineCap = 'round';
    [-eyeSpread, eyeSpread].forEach((ex) => {
      targetCtx.beginPath();
      targetCtx.arc(ex, eyeY + 1, 5, Math.PI * 1.1, Math.PI * 1.9);
      targetCtx.stroke();
    });
  } else {
    targetCtx.beginPath();
    targetCtx.arc(-eyeSpread, eyeY, 4.6, 0, Math.PI * 2);
    targetCtx.arc(eyeSpread, eyeY, 4.6, 0, Math.PI * 2);
    targetCtx.fill();

    targetCtx.fillStyle = '#ffffff';
    targetCtx.beginPath();
    targetCtx.arc(-eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
    targetCtx.arc(eyeSpread - 1.5, eyeY - 1.5, 1.8, 0, Math.PI * 2);
    targetCtx.fill();
  }

  // Mouth (wide cheeky grin when focus-shifting!)
  targetCtx.strokeStyle = '#0f172a';
  targetCtx.lineWidth = 2.2;
  targetCtx.lineCap = 'round';
  targetCtx.beginPath();
  if (isGrinning) {
    targetCtx.fillStyle = '#0f172a';
    targetCtx.arc(0, 4, 9.5, 0.08, Math.PI - 0.08);
    targetCtx.closePath();
    targetCtx.fill();
    targetCtx.fillStyle = '#ffffff';
    targetCtx.fillRect(-6, 4.5, 12, 3);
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

  if (typeof targetCtx.filter === 'string') {
    targetCtx.filter = 'none';
  }
  targetCtx.globalAlpha = 1;

  if (badgeText && blurAmount < 0.35) {
    targetCtx.rotate(-spinRad);
    targetCtx.font = '800 11.5px -apple-system, BlinkMacSystemFont, sans-serif';
    targetCtx.textAlign = 'center';
    targetCtx.fillStyle = isGrinning ? '#fde047' : isLocked ? '#6ee7b7' : '#bae6fd';
    targetCtx.fillText(badgeText, 0, -r - 38);
  }

  targetCtx.restore();
}

/**
 * Draws the Ghost Camera optical viewfinder frame, dynamic focus ring,
 * off-screen guidance arrow, and forward-sector mini-radar.
 */
function drawGhostCameraViewfinder(timeSec, viewYaw, viewPitch, state) {
  const cx = viewW * 0.5;
  const cy = viewH * 0.46;
  const locked = state.isFocusLocked;
  const inBox = state.isInViewfinder;
  const grinning = state.spirit.grinTimer > 0;

  const boxHalfW = Math.min(viewW * 0.37, getPixelsPerDeg() * VIEWFINDER_HALF_YAW_DEG);
  const boxHalfH = Math.min(viewH * 0.23, boxHalfW * 0.92);

  const frameColor = locked
    ? '#34d399'
    : grinning
    ? '#fbbf24'
    : inBox
    ? '#38bdf8'
    : 'rgba(226, 232, 240, 0.52)';

  ctx.save();
  ctx.translate(cx, cy);

  // Corner L-brackets of camera viewfinder
  const corner = 24;
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = locked ? 3.5 : 2.4;
  ctx.lineCap = 'round';

  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sy] of corners) {
    const vx = sx * boxHalfW;
    const vy = sy * boxHalfH;
    ctx.beginPath();
    ctx.moveTo(vx - sx * corner, vy);
    ctx.lineTo(vx, vy);
    ctx.lineTo(vx, vy - sy * corner);
    ctx.stroke();
  }

  // Dynamic optical focus ring inside viewfinder (contracts & locks solid green at sharpness 1.0!)
  const ringR = 32 + state.blurAmount * 34 + (locked ? Math.sin(timeSec * 8) * 2 : 0);
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = locked ? 3 : 1.8;
  if (!locked) {
    ctx.setLineDash([7, 5]);
  }
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center crosshair ticks
  ctx.beginPath();
  ctx.moveTo(-10, 0); ctx.lineTo(-4, 0);
  ctx.moveTo(4, 0); ctx.lineTo(10, 0);
  ctx.moveTo(0, -10); ctx.lineTo(0, -4);
  ctx.moveTo(0, 4); ctx.lineTo(0, 10);
  ctx.stroke();

  // Top viewfinder status stamp
  ctx.font = '800 11px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = frameColor;
  const label = locked
    ? '● AF LÅST · KNIVSKARP!'
    : grinning
    ? '😏 SKÄRPEDJUPSKIFTE — FINJUSTERA!'
    : inBox
    ? `AF FOKUSERAR · ${Math.round(state.sharpness * 100)}%`
    : 'SÖKER ANDE I SÖKAREN...';
  ctx.fillText(label, 0, -boxHalfH - 10);
  ctx.restore();

  // Directional arrow when spirit is outside the viewfinder
  const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, viewYaw, viewPitch);
  if (!inBox) {
    const ang = Math.atan2(-(state.spirit.pitch - viewPitch), spPt.dxDeg);
    const arrowDistX = Math.min(viewW * 0.42, boxHalfW + 18);
    const arrowDistY = Math.min(viewH * 0.25, boxHalfH + 18);
    const ax = cx + Math.cos(ang) * arrowDistX;
    const ay = cy + Math.sin(ang) * arrowDistY;
    const degAway = Math.round(angularDistance(viewYaw, viewPitch, state.spirit.yaw, state.spirit.pitch));

    ctx.save();
    ctx.translate(ax, ay);
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-9, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText(`👻 ${degAway}°`, 0, 22);
    ctx.restore();
  }

  // Forward-sector mini-radar (top right)
  const r = 34;
  const rcx = viewW - r - 14;
  const rcy = 148 + r;

  ctx.save();
  ctx.translate(rcx, rcy);
  ctx.fillStyle = 'rgba(6, 15, 34, 0.76)';
  ctx.strokeStyle = locked ? 'rgba(52, 211, 153, 0.8)' : 'rgba(148, 197, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const halfFovRad = ((FOV_X * 0.5) * Math.PI) / 180;
  ctx.fillStyle = locked ? 'rgba(52, 211, 153, 0.28)' : 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 2, -Math.PI / 2 - halfFovRad, -Math.PI / 2 + halfFovRad);
  ctx.closePath();
  ctx.fill();

  const relYaw = shortestAngleDiff(viewYaw, state.spirit.yaw);
  const spAng = -Math.PI / 2 + (relYaw * Math.PI) / 180;
  const spR = r * 0.62;

  ctx.fillStyle = locked ? '#34d399' : '#38bdf8';
  ctx.shadowColor = locked ? '#34d399' : '#38bdf8';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(Math.cos(spAng) * spR, Math.sin(spAng) * spR, 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the Polaroid photo-frame slamming shut around the captured spirit,
 * shrinking into a neat photo thumbnail, and diving straight into the Bilder icon on Jul-OS!
 */
function drawPhotoCaptureFlight(timeSec, progress) {
  fxCtx.clearRect(0, 0, viewW, viewH);

  const photosBtn = APP_ICON_ELS.photos.btn;
  let destX = viewW * 0.3;
  let destY = viewH * 0.42;
  if (photosBtn) {
    const rect = photosBtn.getBoundingClientRect();
    if (rect.width > 0) {
      destX = rect.left + rect.width * 0.5;
      destY = rect.top + rect.height * 0.5;
    }
  }

  const startX = capturedSpiritPos.x || viewW * 0.5;
  const startY = capturedSpiritPos.y || viewH * 0.46;

  // Phase 1 (0..0.28): Polaroid frame snaps shut around the sharp spirit
  // Phase 2 (0.28..1.0): Frame shrinks into thumbnail & arcs straight into Bilder icon!
  const flyT = progress <= 0.28 ? 0 : (progress - 0.28) / 0.72;
  const ease = 1 - Math.pow(1 - flyT, 3);

  const curX = startX + (destX - startX) * ease;
  const curY = startY + (destY - startY) * ease - Math.sin(flyT * Math.PI) * 55;
  const frameScale = progress <= 0.28
    ? 1.18 - (progress / 0.28) * 0.18
    : 1.0 - ease * 0.72;
  const tiltRad = -0.1 * Math.sin(flyT * Math.PI);

  // Sparkling flight trail behind shrinking photo
  if (flyT > 0.02) {
    fxCtx.save();
    const grad = fxCtx.createLinearGradient(startX, startY, curX, curY);
    grad.addColorStop(0, 'rgba(52, 211, 153, 0)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0.75)');
    fxCtx.strokeStyle = grad;
    fxCtx.lineWidth = 6 * (1 - flyT * 0.6);
    fxCtx.lineCap = 'round';
    fxCtx.beginPath();
    fxCtx.moveTo(startX, startY);
    fxCtx.quadraticCurveTo((startX + curX) * 0.5, Math.min(startY, curY) - 45, curX, curY);
    fxCtx.stroke();
    fxCtx.restore();
  }

  // Draw crisp Polaroid photo card with captured sharp Swish-ande inside
  fxCtx.save();
  fxCtx.translate(curX, curY);
  fxCtx.rotate(tiltRad);
  fxCtx.scale(frameScale, frameScale);

  const cardW = 148;
  const cardH = 172;
  fxCtx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  fxCtx.shadowBlur = 24;
  fxCtx.fillStyle = '#f8fafc';
  fxCtx.beginPath();
  fxCtx.roundRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH, 12);
  fxCtx.fill();
  fxCtx.shadowBlur = 0;

  // Inner dark night photo frame
  fxCtx.fillStyle = '#0b1c36';
  fxCtx.beginPath();
  fxCtx.roundRect(-cardW * 0.5 + 10, -cardH * 0.5 + 10, cardW - 20, cardH - 42, 7);
  fxCtx.fill();

  // Sharp captured spirit inside the photo!
  drawSpiritCharacter(fxCtx, 0, -6, 0.86, timeSec, {
    isLocked: true,
    blurAmount: 0,
  });

  // Polaroid caption strip
  fxCtx.fillStyle = '#0f172a';
  fxCtx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
  fxCtx.textAlign = 'center';
  fxCtx.fillText('📸 SPÖKFOTO!', 0, cardH * 0.5 - 12);
  fxCtx.restore();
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

  // 2. Playful scampering Swish-ande darting across Home screen between apps
  if (state.activeAppId === null && state.homeSpirit.visible) {
    const hs = state.homeSpirit;
    const sx = toPxX(hs.x);
    const sy = toPxY(hs.y);
    drawSpiritCharacter(fxCtx, sx, sy, 0.78, timeSec, {
      isLocked: false,
      isGrinning: true,
      blurAmount: 0,
      hitFlash: hs.hitFlash,
      spinRad: Math.sin(timeSec * 12) * 0.22,
      badgeText: 'HEHE! 💨',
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

  const sharpPct = Math.round(state.sharpness * 100);
  sharpnessStatusLbl.textContent = state.isInViewfinder
    ? '🎯 Anden i sökaren'
    : '🧭 Rikta sökaren mot anden';

  if (state.isFocusLocked) {
    sharpnessVal.textContent = '🟢 LÅST (100%)';
    sharpnessVal.classList.add('locked');
    sharpnessFill.classList.add('locked');
    sharpnessFill.style.width = '100%';
  } else {
    sharpnessVal.textContent = state.blurAmount > 0.45 ? `Suddig (${sharpPct}%)` : `Skärpa ${sharpPct}%`;
    sharpnessVal.classList.remove('locked');
    sharpnessFill.classList.remove('locked');
    sharpnessFill.style.width = `${Math.max(8, sharpPct)}%`;
  }

  focusSliderCard.classList.toggle('locked', state.isFocusLocked);
  btnSnapPhoto.classList.toggle('ready', state.canSnap);

  if (state.canSnap) {
    btnSnapLabel.textContent = '📸 Fånga';
    btnSnapSub.textContent = 'Skärpan är låst — tryck för att ta kort!';
  } else if (!state.isInViewfinder) {
    btnSnapLabel.textContent = '📸 Fånga';
    btnSnapSub.textContent = 'Håll anden inom sökaren först';
  } else {
    btnSnapLabel.textContent = '📸 Fånga';
    btnSnapSub.textContent = 'Dra fokusreglaget tills ringen blir grön';
  }

  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    statusBanner.textContent = toastMessage;
    statusBanner.className = toastTone;
  } else if (state.isFocusLocked) {
    statusBanner.textContent = '🟢 Knivskarp! Tryck på "📸 Fånga" nu!';
    statusBanner.className = 'tone-good';
  } else if (state.spirit.grinTimer > 0) {
    statusBanner.textContent = '😏 Hehe! Anden skiftade skärpedjup — finjustera fokusreglaget!';
    statusBanner.className = 'tone-gold';
  } else if (state.isInViewfinder) {
    statusBanner.textContent = '🎚️ Bra! Dra fokusreglaget tills oskärpan försvinner!';
    statusBanner.className = '';
  } else {
    statusBanner.textContent = '🧭 Följ gröna pilen så den suddiga anden hamnar i sökaren!';
    statusBanner.className = '';
  }
}

function updateAct2Hud(state) {
  julosTimer.textContent = formatTime(state.stats.elapsedSec);
  julosRowdyPct.textContent = `${state.rowdiness}%`;
  julosRowdyPct.classList.toggle('zero', state.rowdiness === 0);
  julosRowdyFill.style.width = `${state.rowdiness}%`;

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

  if (state.activeAppId === null) {
    if (state.homeSpirit.escapingToAppId) {
      const targetApp = state.apps[state.homeSpirit.escapingToAppId];
      julosHomePrompt.textContent = `💨 Anden pilar över hemskärmen in i ${targetApp ? targetApp.name : 'nästa app'}...`;
    } else {
      const haunted = Object.values(state.apps).find((a) => a.hasSpirit && !a.cleared);
      if (haunted) {
        julosHomePrompt.textContent =
          haunted.id === 'swish'
            ? '💚 Swish är upplåst! Öppna Swish för finalen!'
            : `🔴 Anden gömmer sig i ${haunted.name} — öppna appen!`;
      }
    }
  }

  julosDockTitle.textContent =
    state.dartCooldown > 0.03 ? '🍷 Laddar glöggpil...' : '🍷 Glöggpilar redo';
  julosDockSub.textContent =
    state.activeAppId === 'photos'
      ? 'Svep bort frostfläck & skjut fotot!'
      : state.activeAppId === 'messages'
      ? 'Stoppa bus-SMS:et & skjut anden!'
      : state.activeAppId === 'settings'
      ? 'Få alla 4 reglage gröna & skjut anden!'
      : state.activeAppId === 'swish'
      ? 'Sätt sista träffen i Swish-ringen!'
      : 'Öppna den hoppande appen!';
}

function updateTrimDebug(state) {
  if (trimPanel.classList.contains('hidden')) return;
  const dbg = sensors.getDebugInfo();
  dbgMode.textContent =
    state.act === 2 || state.status === 'photo_transition'
      ? `${state.stats.modeLabel} (Kamera av)`
      : dbg.mode.toUpperCase() + (dbg.hasCamera ? ' (720p)' : '');
  dbgSensors.textContent = dbg.hasGyro ? 'Ja (1€)' : 'Nej (2D-svep)';
  dbgAngles.textContent = `${dbg.yaw.toFixed(1)}° / ${dbg.pitch.toFixed(1)}°`;
  dbgAct.textContent =
    state.act === 1
      ? `Akt 1 (${state.isFocusLocked ? 'GRÖNT LÅS' : 'Söker'})`
      : `Akt 2 (${state.activeAppId || 'hem'} · ${state.rowdiness}%)`;
  dbgFocus.textContent = `${Math.round(state.focusValue)} / mål ${Math.round(state.targetFocus)} (skiften kvar: ${state.focusShiftsLeft})`;
}

function showVictoryScreen(stats) {
  unmountCurrentApp();
  hudAct1.classList.add('hidden');
  julosShell.classList.add('hidden');
  victoryScreen.classList.remove('hidden');

  statTime.textContent = formatTime(stats.elapsedSec);
  statPhotoTime.textContent = stats.photoSkipped ? 'Hoppade' : formatTime(stats.photoTimeSec);
  statHits.textContent = String(stats.dartHits);
  statQuests.textContent = `${stats.questsCleared} / ${stats.totalQuests}`;
  statMode.textContent = stats.modeLabel;
}

// ==================== MAIN 60 FPS GAME LOOP ====================
let lastTs = performance.now();

function frame(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  const timeSec = ts / 1000;

  sensors.update(dt);

  if (mountedAppModule && game.act === 2 && game.activeAppId === mountedAppModule.id) {
    mountedAppModule.update(dt, timeSec);
  }

  const events = game.update(dt, {
    aimYaw: sensors.yaw,
    aimPitch: sensors.pitch,
    angularSpeed: sensors.angularSpeed,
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
    if (ev.type === 'focus_shifted') {
      sound.playFocusShift();
      showBannerToast('😏 Hehe! Anden skiftade skärpedjup — finjustera fokusreglaget!', 'tone-gold', 2.6);
    } else if (ev.type === 'focus_locked') {
      sound.playCameraLock();
    } else if (ev.type === 'photo_snapped') {
      // Camera flash + shutter click -> cleanly shut off camera stream & reveal Jul-OS for photo dive!
      triggerCameraFlash();
      sound.playCameraShutter();
      revealJulOsShell();
      setTimeout(() => sound.playPhotoSwishToOs(), 130);
    } else if (ev.type === 'entered_act2') {
      revealJulOsShell();
    } else if (ev.type === 'os_notification') {
      showJulOsNotification(ev);
    } else if (ev.type === 'app_opened') {
      mountModularApp(ev.appId, ev.requiredHits);
    } else if (ev.type === 'dart_hit') {
      sound.playDartHit();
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
      }, 420);
    } else if (ev.type === 'swish_capture_started') {
      sound.playSwishVictory();
    } else if (ev.type === 'victory') {
      showVictoryScreen(ev.stats);
    }
  }

  // Render current act / transition
  if (state.status === 'photo_transition') {
    updateAct2Hud(state);
    drawPhotoCaptureFlight(timeSec, state.photoTransitionProgress);
  } else if (state.act === 1) {
    fxCtx.clearRect(0, 0, viewW, viewH);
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

    drawHorizonAndSector(sensors.yaw, sensors.pitch, isAR, state.config.sectorLimit);
    drawParticles3D(sensors.yaw, sensors.pitch, state.particles3D);

    if (state.status === 'playing') {
      const spPt = projectPoint(state.spirit.yaw, state.spirit.pitch, sensors.yaw, sensors.pitch);
      if (spPt.visible) {
        const badge = state.isFocusLocked
          ? '📸 FÅNGA NU!'
          : state.spirit.grinTimer > 0
          ? '😏 HEHE! NY SKÄRPA!'
          : '';
        drawSpiritCharacter(ctx, spPt.x, spPt.y, state.spirit.scale, timeSec, {
          isLocked: state.isFocusLocked,
          isGrinning: state.spirit.grinTimer > 0,
          blurAmount: state.blurAmount,
          hitFlash: state.spirit.hitFlash,
          badgeText: badge,
        });
      }
    }

    ctx.restore();

    if (state.status === 'playing') {
      drawGhostCameraViewfinder(timeSec, sensors.yaw, sensors.pitch, state);
      updateAct1Hud(state, dt);
    }
  } else {
    // Act 2: subtle screenShake on Jul-OS shell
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
