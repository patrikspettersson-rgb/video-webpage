/**
 * SpiritGame — Pure 2-act game physics & state machine for "Fånga Swish-anden" (Fas 1d).
 *
 * Act 1 ("Spökkameran" ~30 s):
 *   - Spirit floats as a blurry, softly glowing silhouette inside a comfortable forward sector
 *     (`sectorLimit`, default ±70° yaw so it works sitting on the sofa or standing).
 *   - Player keeps the spirit inside the camera viewfinder and drags the bottom focus slider
 *     (`0..100`) until blur vanishes (within `focusTolerance`).
 *   - On nearing sharp focus the first time, the spirit grins and shifts focal depth
 *     `focusShiftCount` times (default 1) for a quick fine-tune.
 *   - When the focus ring locks green, "📸 Fånga" lights up: shutter + flash snaps a photo frame
 *     around the spirit, shrinks into a thumbnail, and dives straight into the Bilder icon on Jul-OS!
 *
 * Act 2 ("Jul-OS"):
 *   - Lands straight in Bilder, scampers briefly across Hemskärm with teasing push notifications
 *     between apps, and challenges the player across 4 modular app quests:
 *     Bilder (frost wipe + 2 hits) -> Meddelanden (cancel prank SMS within `msgTimerSec` + 2 hits)
 *     -> Inställningar (4-switch coupled puzzle + 2 hits) -> Swish-final (final lock/hit -> victory).
 *
 * Strictly decoupled from DOM, sensors, audio, and Canvas rendering (safe to import in Node CLI).
 */

export const DEFAULT_CONFIG = Object.freeze({
  sectorLimit: 70,      // ±deg comfortable forward yaw sector in Act 1
  focusTolerance: 8,    // ±focus units (0..100 scale) for razor-sharp green lock
  focusShiftCount: 1,   // mischievous depth-of-field shifts before green lock
  hitsToCapture: 7,     // total glöggpil hits (apps + final Swish) to capture
  dartSpeed: 4,         // 1/s glöggpil flight speed (~0.25 s flight time at 4.0)
  msgTimerSec: 8,       // s send-meter countdown per prank-SMS attempt in Meddelanden
});

export const VIEWFINDER_HALF_YAW_DEG = 23;
export const VIEWFINDER_HALF_PITCH_DEG = 23;
export const DART_COOLDOWN_SEC = 0.24;

export const APP_ORDER = Object.freeze(['photos', 'messages', 'settings']);

export const HOME_ICON_ANCHORS = Object.freeze({
  photos: { x: 0.28, y: 0.36 },
  messages: { x: 0.72, y: 0.36 },
  settings: { x: 0.28, y: 0.60 },
  swish: { x: 0.72, y: 0.60 },
});

const BETWEEN_APP_TEASE_NOTIFS = Object.freeze({
  messages: {
    icon: '👻',
    title: 'Swish-anden · Retfull flykt',
    body: 'Haha! Nu pilar jag in i Meddelanden och messar bort din julswish!',
  },
  settings: {
    icon: '😈',
    title: 'Swish-anden · Bus på hemskärmen',
    body: 'Stoppade du mitt SMS?! Då trasslar jag ihop dina reglage i Inställningar!',
  },
  swish: {
    icon: '💚',
    title: 'Swish · Alla appar säkrade!',
    body: 'Stökighet 0 %! Anden har ingenstans kvar att fly — öppna Swish-fällan!',
  },
});

export function wrapAngle360(deg) {
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDiff(fromDeg, toDeg) {
  let diff = ((toDeg - fromDeg + 180) % 360 + 360) % 360 - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function angularDistance(yaw1, pitch1, yaw2, pitch2) {
  return Math.hypot(shortestAngleDiff(yaw1, yaw2), pitch2 - pitch1);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class SpiritGame {
  constructor(initialConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...initialConfig };
    this._nextId = 1;
    this.reset('2d');
  }

  getConfig() {
    return { ...this.config };
  }

  setConfig(partial) {
    const prevShiftCount = this.config.focusShiftCount;
    const next = { ...this.config };

    if (partial.sectorLimit !== undefined) {
      next.sectorLimit = clamp(Math.round(Number(partial.sectorLimit)), 35, 120);
    }
    if (partial.focusTolerance !== undefined) {
      next.focusTolerance = clamp(Math.round(Number(partial.focusTolerance)), 3, 20);
    }
    if (partial.focusShiftCount !== undefined) {
      next.focusShiftCount = clamp(Math.round(Number(partial.focusShiftCount)), 0, 3);
    }
    if (partial.hitsToCapture !== undefined) {
      next.hitsToCapture = clamp(Math.round(Number(partial.hitsToCapture)), 4, 13);
    }
    if (partial.dartSpeed !== undefined) {
      next.dartSpeed = clamp(Number(partial.dartSpeed), 2.0, 8.0);
    }
    if (partial.msgTimerSec !== undefined) {
      next.msgTimerSec = clamp(Math.round(Number(partial.msgTimerSec)), 4, 16);
    }
    this.config = next;

    if (this.act === 1) {
      // Keep spirit clamped within updated forward sector
      const signedYaw = shortestAngleDiff(0, this.spirit.yaw);
      const maxYaw = Math.max(20, next.sectorLimit - 8);
      if (Math.abs(signedYaw) > maxYaw) {
        this.spirit.yaw = wrapAngle360(clamp(signedYaw, -maxYaw, maxYaw));
      }
      if (partial.focusShiftCount !== undefined && this.shiftsTriggered === 0) {
        this.focusShiftsLeft = next.focusShiftCount;
      } else if (partial.focusShiftCount !== undefined && next.focusShiftCount !== prevShiftCount) {
        this.focusShiftsLeft = Math.max(0, next.focusShiftCount - this.shiftsTriggered);
      }
      this._evaluateAct1Focus(false);
    }

    if (this.act === 2 && partial.hitsToCapture !== undefined) {
      this._rebalanceAct2Quotas();
    }
  }

  resetConfig() {
    this.config = { ...DEFAULT_CONFIG };
  }

  reset(initialMode = '2d') {
    this.status = 'idle'; // 'idle' | 'playing' | 'photo_transition' | 'swish_vortex' | 'victory'
    this.act = 1; // 1 | 2

    // Act 1 ("Spökkameran") state
    this.focusValue = 16; // 0..100 user slider
    this.targetFocus = 74; // 0..100 spirit focal depth
    this.focusShiftsLeft = this.config.focusShiftCount;
    this.shiftsTriggered = 0;
    this._focusShiftCooldown = 0;
    this.blurAmount = 1; // 0 (razor-sharp) .. 1 (very blurry silhouette)
    this.sharpness = 0; // 0..1 inverse of blurAmount
    this.isInViewfinder = false;
    this.isFocusLocked = false;
    this._lockGraceTimer = 0;
    this._photoTransitionTimer = 0;
    this._photoTransitionDuration = 1.12;

    this.spirit = {
      yaw: 32,
      pitch: 2,
      vyaw: 0,
      vpitch: 0,
      wanderCenterYaw: 28,
      wanderPhase: Math.random() * Math.PI * 2,
      scale: 1.05,
      grinTimer: 0,
      hitFlash: 0,
    };
    this.particles3D = [];

    // Act 2 ("Jul-OS") state
    this.rowdiness = 100; // 100% -> 0%
    this.act2AppHits = 0;
    this.activeAppId = null; // null = Hemskärm, or 'photos' | 'messages' | 'settings' | 'swish'
    this.currentStageIdx = 0; // 0=photos, 1=messages, 2=settings, 3=swish
    this.quotas = this._buildQuotas(this.config.hitsToCapture);
    this.apps = this._createInitialApps(this.quotas);

    this.homeSpirit = {
      x: 0.28,
      y: 0.36,
      fromX: 0.28,
      fromY: 0.36,
      toX: 0.72,
      toY: 0.36,
      escapingToAppId: null, // non-null during playful scamper across Hemskärm to next app
      escapeTimer: 0,
      escapeDuration: 1.45,
      hitFlash: 0,
      visible: false,
    };

    this.dartCooldown = 0;
    this.screenDarts = [];
    this.particles2D = [];
    this.screenShake = 0;

    this._swishVortexTimer = 0;

    this._modesSeen = new Set();
    if (initialMode) this._modesSeen.add(initialMode);

    this.stats = {
      elapsedSec: 0,
      photoTimeSec: 0,
      photoSkipped: false,
      dartsFired: 0,
      dartHits: 0,
      questsCleared: 0,
      totalQuests: 4,
      focusShiftsHandled: 0,
      modeLabel: initialMode === 'ar' ? 'AR' : '2D',
    };

    this._pendingEvents = [];
    this._trailTimer = 0;
  }

  start(mode = '2d') {
    this.reset(mode);
    this.status = 'playing';
    this.act = 1;

    // Spawn spirit comfortably within forward sectorLimit (±24°..±min(48°, sectorLimit - 12°))
    const maxSpawn = Math.max(18, Math.min(46, this.config.sectorLimit - 14));
    const minSpawn = Math.min(22, maxSpawn);
    const side = Math.random() < 0.5 ? 1 : -1;
    const spawnYaw = side * (minSpawn + Math.random() * Math.max(2, maxSpawn - minSpawn));

    this.spirit.wanderCenterYaw = spawnYaw;
    this.spirit.yaw = wrapAngle360(spawnYaw);
    this.spirit.pitch = (Math.random() - 0.5) * 10;
    this.spirit.scale = 1.08;

    this.focusValue = 16;
    this.targetFocus = 68 + Math.round(Math.random() * 16); // 68..84 so player clearly drags upward first
    this.focusShiftsLeft = this.config.focusShiftCount;
    this.shiftsTriggered = 0;
    this._evaluateAct1Focus(false);
  }

  recordMode(mode) {
    if (!mode) return;
    this._modesSeen.add(mode);
    if (this._modesSeen.has('ar') && this._modesSeen.has('2d')) {
      this.stats.modeLabel = 'AR + 2D';
    } else if (this._modesSeen.has('ar')) {
      this.stats.modeLabel = 'AR';
    } else {
      this.stats.modeLabel = '2D';
    }
  }

  /**
   * Updates the player's one-handed camera focus slider (0..100) in Act 1.
   */
  setFocusValue(val) {
    if (this.act !== 1) return;
    this.focusValue = clamp(Number(val) || 0, 0, 100);
    if (this.status === 'playing') {
      this._evaluateAct1Focus(true);
    }
  }

  canSnapPhoto() {
    return (
      this.status === 'playing' &&
      this.act === 1 &&
      (this.isFocusLocked || this._lockGraceTimer > 0)
    );
  }

  /**
   * Triggered when player presses "📸 Fånga" in Act 1.
   * Starts the camera flash + shrinking photo-frame dive straight into Bilder on Jul-OS.
   */
  snapPhoto() {
    if (this.status !== 'playing' || this.act !== 1) {
      return { ok: false, reason: 'not_act1' };
    }
    if (!this.canSnapPhoto()) {
      return {
        ok: false,
        reason: this.isInViewfinder ? 'not_focused' : 'not_in_viewfinder',
      };
    }

    this.stats.photoTimeSec = this.stats.elapsedSec;
    this.stats.photoSkipped = false;
    this.isFocusLocked = true;
    this.blurAmount = 0;
    this.sharpness = 1;
    this.status = 'photo_transition';
    this._photoTransitionTimer = 0;
    this.screenShake = 0.36;

    this._pendingEvents.push({
      type: 'photo_snapped',
      photoTimeSec: this.stats.photoTimeSec,
    });

    return { ok: true, photoTimeSec: this.stats.photoTimeSec };
  }

  /**
   * Enters Act 2 ("Jul-OS") and lands the spirit directly in the Bilder app!
   */
  enterAct2(skipped = false) {
    if (skipped && this.stats.photoTimeSec === 0) {
      this.stats.photoSkipped = true;
    }
    this.status = 'playing';
    this.act = 2;
    this.rowdiness = 100;
    this.act2AppHits = 0;
    this.activeAppId = null;
    this.currentStageIdx = 0;

    this.quotas = this._buildQuotas(this.config.hitsToCapture);
    this.apps = this._createInitialApps(this.quotas);
    this.screenDarts = [];
    this.particles2D = [];

    this.homeSpirit.escapingToAppId = null;
    this.homeSpirit.visible = false;
    this.homeSpirit.hitFlash = 0;

    this.screenShake = skipped ? 0.14 : 0.38;

    this._pendingEvents.push({
      type: 'entered_act2',
      skipped,
    });

    // Directly after photo capture in Act 1, spirit lands straight in Bilder-appen!
    this._landSpiritInAppIcon('photos', this._pendingEvents);
  }

  skipToAct2() {
    this.enterAct2(true);
  }

  /**
   * Opens one of the 4 modular apps from the Jul-OS Home screen.
   */
  openApp(appId) {
    if (this.status !== 'playing' || this.act !== 2 || this.activeAppId !== null) {
      return { ok: false, reason: 'busy' };
    }
    const app = this.apps[appId];
    if (!app) return { ok: false, reason: 'unknown_app' };

    if (app.cleared) {
      return { ok: false, reason: 'already_cleared' };
    }
    if (!app.unlocked) {
      return { ok: false, reason: 'locked_swish' };
    }
    if (this.homeSpirit.escapingToAppId) {
      return { ok: false, reason: 'spirit_scampering' };
    }
    if (!app.hasSpirit) {
      return { ok: false, reason: 'spirit_elsewhere' };
    }

    this.activeAppId = appId;
    app.badge = 0;
    this.screenDarts = [];
    this._pendingEvents.push({
      type: 'app_opened',
      appId,
      requiredHits: app.maxHits,
    });
    return { ok: true, appId, requiredHits: app.maxHits };
  }

  /**
   * Called when an open app's secondary puzzle (e.g. blocking prank SMS in Meddelanden
   * or completing the 4 coupled toggles in Inställningar) finishes AFTER the required
   * Glöggpil hits were already landed.
   */
  completeActiveAppQuest(appId) {
    if (this.status !== 'playing' || this.act !== 2 || this.activeAppId !== appId) {
      return false;
    }
    const app = this.apps[appId];
    if (!app || app.cleared) return false;

    this._handleRegularAppCleared(appId, this._pendingEvents);
    return true;
  }

  /**
   * Fires a 2D Glöggpil in Act 2 ("Jul-OS") toward normalized viewport coordinates (0..1, 0..1).
   */
  fireScreenDart(normX, normY) {
    if (this.status !== 'playing' || this.act !== 2) {
      return { ok: false, reason: 'not_act2' };
    }
    if (this.dartCooldown > 0) {
      return { ok: false, reason: 'cooldown' };
    }

    this.dartCooldown = DART_COOLDOWN_SEC;
    this.stats.dartsFired += 1;

    this.screenDarts.push({
      id: this._nextId++,
      startX: 0.5,
      startY: 0.91,
      targetX: clamp(normX, 0.04, 0.96),
      targetY: clamp(normY, 0.08, 0.88),
      progress: 0,
      resolved: false,
    });

    return { ok: true };
  }

  /**
   * Advances Act 1 or Act 2 simulation by `dt` seconds.
   */
  update(dt, input = {}) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    const events = this._pendingEvents.splice(0, this._pendingEvents.length);

    this.screenShake = Math.max(0, this.screenShake - safeDt * 5.2);
    this.dartCooldown = Math.max(0, this.dartCooldown - safeDt);
    this._focusShiftCooldown = Math.max(0, this._focusShiftCooldown - safeDt);

    this._updateParticles3D(safeDt);
    this._updateParticles2D(safeDt);

    // Act 1 -> Act 2 shrinking photo-frame flight into Bilder icon
    if (this.status === 'photo_transition') {
      this._photoTransitionTimer += safeDt;
      if (this._photoTransitionTimer >= this._photoTransitionDuration) {
        this.enterAct2(false);
        events.push(...this._pendingEvents.splice(0, this._pendingEvents.length));
      }
      return events;
    }

    // Swish-final celebratory emerald vortex + confetti
    if (this.status === 'swish_vortex') {
      this._swishVortexTimer -= safeDt;
      if (Math.random() < 0.78) {
        const ang = Math.random() * Math.PI * 2;
        const colors = ['#34d399', '#10b981', '#fde047', '#38bdf8', '#fb7185', '#ffffff'];
        this._spawnParticle2D({
          x: 0.5 + (Math.random() - 0.5) * 0.16,
          y: 0.48 + (Math.random() - 0.5) * 0.12,
          vx: Math.cos(ang) * (0.35 + Math.random() * 0.55),
          vy: Math.sin(ang) * (0.35 + Math.random() * 0.55) - 0.22,
          life: 0.9 + Math.random() * 0.7,
          color: colors[Math.floor(Math.random() * colors.length)],
          size: 4 + Math.random() * 4,
          gravity: 0.65,
        });
      }
      if (this._swishVortexTimer <= 0) {
        this.status = 'victory';
        events.push({
          type: 'victory',
          stats: { ...this.stats },
        });
      }
      return events;
    }

    if (this.status !== 'playing') {
      return events;
    }

    this.stats.elapsedSec += safeDt;

    if (this.act === 1) {
      this._updateAct1(safeDt, input, events);
    } else {
      this._updateAct2(safeDt, input, events);
    }

    return events;
  }

  _updateAct1(dt, input, events) {
    const aimYaw = wrapAngle360(input.aimYaw || 0);
    const aimPitch = clamp(input.aimPitch || 0, -35, 35);
    const sp = this.spirit;
    const cfg = this.config;

    sp.grinTimer = Math.max(0, sp.grinTimer - dt);
    sp.hitFlash = Math.max(0, sp.hitFlash - dt * 4.5);

    // Gentle floating motion inside comfortable forward sector (±sectorLimit)
    const maxSectorYaw = Math.max(20, cfg.sectorLimit - 8);
    sp.wanderPhase += dt * (this.isFocusLocked ? 0.55 : 0.92);
    const wanderOffset = Math.sin(sp.wanderPhase) * Math.min(16, maxSectorYaw * 0.32);
    const desiredSignedYaw = clamp(sp.wanderCenterYaw + wanderOffset, -maxSectorYaw, maxSectorYaw);
    const currentSignedYaw = shortestAngleDiff(0, sp.yaw);
    const nextSignedYaw = currentSignedYaw + (desiredSignedYaw - currentSignedYaw) * Math.min(1, dt * 2.8);
    sp.yaw = wrapAngle360(nextSignedYaw);

    const desiredPitch = Math.cos(sp.wanderPhase * 1.25) * 7;
    sp.pitch = clamp(sp.pitch + (desiredPitch - sp.pitch) * Math.min(1, dt * 2.8), -18, 18);

    // Viewfinder check
    const dxDeg = shortestAngleDiff(aimYaw, sp.yaw);
    const dyDeg = sp.pitch - aimPitch;
    this.isInViewfinder =
      Math.abs(dxDeg) <= VIEWFINDER_HALF_YAW_DEG &&
      Math.abs(dyDeg) <= VIEWFINDER_HALF_PITCH_DEG;

    const prevLocked = this.isFocusLocked;
    const prevShiftsLeft = this.focusShiftsLeft;

    this._evaluateAct1Focus(true);

    if (this.focusShiftsLeft < prevShiftsLeft) {
      events.push({
        type: 'focus_shifted',
        shiftsLeft: this.focusShiftsLeft,
        targetFocus: this.targetFocus,
      });
    } else if (!prevLocked && this.isFocusLocked) {
      events.push({
        type: 'focus_locked',
      });
    }

    if (!this.isFocusLocked) {
      this._lockGraceTimer = Math.max(0, this._lockGraceTimer - dt);
    }

    // Ambient ghostly glow motes in Act 1
    this._trailTimer -= dt;
    if (this._trailTimer <= 0) {
      this._trailTimer = 0.12;
      this._spawnParticle3D({
        yaw: sp.yaw + (Math.random() - 0.5) * 5,
        pitch: sp.pitch + (Math.random() - 0.5) * 5,
        vyaw: (Math.random() - 0.5) * 7,
        vpitch: 3 + Math.random() * 7,
        life: 0.5,
        color: this.isFocusLocked ? '#34d399' : sp.grinTimer > 0 ? '#fbbf24' : '#38bdf8',
        size: 2.3,
      });
    }
  }

  _evaluateAct1Focus(allowShiftTrigger) {
    const cfg = this.config;
    let diff = Math.abs(this.focusValue - this.targetFocus);

    // Mischievous depth-of-field shift when player first reaches near sharpness inside viewfinder!
    if (
      allowShiftTrigger &&
      this.isInViewfinder &&
      this.focusShiftsLeft > 0 &&
      this._focusShiftCooldown <= 0 &&
      diff <= cfg.focusTolerance + 3.5
    ) {
      this.focusShiftsLeft -= 1;
      this.shiftsTriggered += 1;
      this.stats.focusShiftsHandled += 1;
      this._focusShiftCooldown = 0.55;
      this.isFocusLocked = false;
      this._lockGraceTimer = 0;

      // Jump focal plane far enough away (at least ~30 units) for a fun quick fine-tune!
      if (this.focusValue >= 52) {
        this.targetFocus = 18 + Math.round(Math.random() * 16); // 18..34
      } else {
        this.targetFocus = 68 + Math.round(Math.random() * 18); // 68..86
      }

      this.spirit.grinTimer = 1.45;
      this.spirit.hitFlash = 0.75;
      // Slight cheeky hop inside forward sector
      const maxSectorYaw = Math.max(20, cfg.sectorLimit - 10);
      const hop = (Math.random() < 0.5 ? -1 : 1) * 9;
      this.spirit.wanderCenterYaw = clamp(this.spirit.wanderCenterYaw + hop, -maxSectorYaw, maxSectorYaw);

      diff = Math.abs(this.focusValue - this.targetFocus);
    }

    if (diff <= cfg.focusTolerance) {
      if (this.isInViewfinder && this.focusShiftsLeft === 0) {
        this.isFocusLocked = true;
        this._lockGraceTimer = 0.35;
        this.blurAmount = 0;
        this.sharpness = 1;
      } else {
        this.isFocusLocked = false;
        // Crisp optical plane even if slightly outside viewfinder frame, inviting centering
        this.blurAmount = 0.08;
        this.sharpness = 0.92;
      }
    } else {
      this.isFocusLocked = false;
      const norm = clamp((diff - cfg.focusTolerance) / 54, 0, 1);
      this.blurAmount = clamp(0.14 + norm * 0.86, 0.14, 1);
      this.sharpness = clamp(1 - this.blurAmount, 0, 1);
    }
  }

  _updateAct2(dt, input, events) {
    const hs = this.homeSpirit;
    hs.hitFlash = Math.max(0, hs.hitFlash - dt * 8);

    // 1. Playful scamper across Hemskärm between apps before diving into next unlocked app!
    if (this.activeAppId === null && hs.escapingToAppId) {
      hs.escapeTimer += dt;
      const t = clamp(hs.escapeTimer / hs.escapeDuration, 0, 1);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      // Playful S-curve scamper across the Home screen wallpaper
      const baseX = hs.fromX + (hs.toX - hs.fromX) * ease;
      const baseY = hs.fromY + (hs.toY - hs.fromY) * ease;
      const wiggleX = Math.sin(t * Math.PI * 2) * 0.14 * (1 - t * 0.5);
      const arcY = -Math.sin(t * Math.PI) * 0.11;

      hs.x = clamp(baseX + wiggleX, 0.12, 0.88);
      hs.y = clamp(baseY + arcY, 0.18, 0.78);
      hs.visible = t < 0.97;

      if (Math.random() < 0.65) {
        this._spawnParticle2D({
          x: hs.x,
          y: hs.y,
          vx: (Math.random() - 0.5) * 0.16,
          vy: (Math.random() - 0.5) * 0.16,
          life: 0.36,
          color: hs.escapingToAppId === 'swish' ? '#34d399' : '#fbbf24',
          size: 3.4,
        });
      }

      if (t >= 1) {
        const destId = hs.escapingToAppId;
        hs.escapingToAppId = null;
        hs.visible = false;
        this._landSpiritInAppIcon(destId, events);
      }
    }

    // 2. Update flying 2D Glöggpilar across Jul-OS
    for (let i = this.screenDarts.length - 1; i >= 0; i--) {
      const d = this.screenDarts[i];
      d.progress += this.config.dartSpeed * dt;

      if (!d.resolved && d.progress >= 0.9) {
        d.resolved = true;
        this._resolveAct2Dart(d, input.resolveAppDart, events);
      }

      if (d.progress >= 1.0) {
        this.screenDarts.splice(i, 1);
      }
    }
  }

  _resolveAct2Dart(dart, resolveAppDart, events) {
    const x = dart.targetX;
    const y = dart.targetY;

    // On Home screen (e.g. playful shot during brief scamper)
    if (this.activeAppId === null) {
      const hs = this.homeSpirit;
      if (hs.escapingToAppId && hs.visible) {
        const dist = Math.hypot(x - hs.x, y - hs.y);
        if (dist <= 0.14) {
          hs.hitFlash = 1.0;
          // Speed up dive into target app with a cheeky spice puff!
          hs.escapeTimer = Math.max(hs.escapeTimer, hs.escapeDuration * 0.78);
          this._spawnSpicePuff2D(x, y, false);
          events.push({ type: 'dart_swoosh' });
          return;
        }
      }
      this._spawnMissPuff2D(x, y);
      return;
    }

    // Inside an open modular app ('photos' | 'messages' | 'settings' | 'swish')
    if (typeof resolveAppDart !== 'function') {
      this._spawnMissPuff2D(x, y);
      return;
    }

    const res = resolveAppDart(x, y, this.activeAppId) || { hit: false };
    const app = this.apps[this.activeAppId];

    if (res.blocked) {
      this._spawnBlockedSparks2D(x, y);
      events.push({
        type: 'dart_blocked',
        appId: this.activeAppId,
        reason: res.reason,
      });
      return;
    }

    if (res.hit) {
      if (res.finalSwishCapture) {
        this.stats.dartHits += 1;
        this.stats.questsCleared = 4;
        this.rowdiness = 0;
        if (app) {
          app.hits = 1;
          app.cleared = true;
          app.hasSpirit = false;
        }
        this._spawnSpicePuff2D(x, y, true);
        this.screenShake = 0.55;
        this.status = 'swish_vortex';
        this._swishVortexTimer = 1.35;
        events.push({
          type: 'swish_capture_started',
        });
        return;
      }

      // Damaging hit inside Photos / Messages / Settings
      const countTowardQuota = !app || app.hits < app.maxHits;
      this.stats.dartHits += 1;
      if (countTowardQuota) {
        this._registerAppDamageHit(x, y);
        if (app) app.hits += 1;
      } else {
        this._spawnSpicePuff2D(x, y, false);
      }

      events.push({
        type: 'dart_hit',
        location: this.activeAppId,
        rowdiness: this.rowdiness,
        awaitingPuzzle: Boolean(res.awaitingPuzzle),
      });

      if (res.appCleared && app) {
        this._handleRegularAppCleared(this.activeAppId, events);
      }
      return;
    }

    if (res.nearMiss) {
      events.push({ type: 'dart_swoosh' });
    }
    this._spawnMissPuff2D(x, y);
  }

  _handleRegularAppCleared(clearedAppId, events) {
    const app = this.apps[clearedAppId];
    if (!app || app.cleared) return;

    app.cleared = true;
    app.hasSpirit = false;
    app.badge = 0;
    this.stats.questsCleared = APP_ORDER.filter((id) => this.apps[id]?.cleared).length;

    const anchor = HOME_ICON_ANCHORS[clearedAppId] || { x: 0.5, y: 0.45 };
    this.currentStageIdx += 1;

    // Return to Hemskärm and let spirit scamper playfully across Home screen into next app!
    this.activeAppId = null;
    this.screenDarts = [];

    const nextAppId =
      this.currentStageIdx < APP_ORDER.length ? APP_ORDER[this.currentStageIdx] : 'swish';

    if (nextAppId === 'swish') {
      this.rowdiness = 0;
      this.apps.swish.unlocked = true;
    }

    events.push({
      type: 'app_cleared',
      appId: clearedAppId,
      nextAppId,
      rowdiness: this.rowdiness,
    });

    this._startSpiritScamperToIcon(anchor.x, anchor.y, nextAppId, events);
  }

  _registerAppDamageHit(x, y) {
    this.act2AppHits += 1;
    const totalAppHitsNeeded = Math.max(
      3,
      this.quotas.photos + this.quotas.messages + this.quotas.settings
    );
    const ratio = clamp(1 - this.act2AppHits / totalAppHitsNeeded, 0, 1);
    this.rowdiness = Math.round(ratio * 100);
    this.screenShake = Math.max(this.screenShake, 0.28);
    this._spawnSpicePuff2D(x, y, false);
  }

  _startSpiritScamperToIcon(fromX, fromY, targetAppId, events) {
    const dest = HOME_ICON_ANCHORS[targetAppId] || { x: 0.5, y: 0.5 };
    const hs = this.homeSpirit;
    hs.fromX = fromX;
    hs.fromY = fromY;
    hs.x = fromX;
    hs.y = fromY;
    hs.toX = dest.x;
    hs.toY = dest.y;
    hs.escapeTimer = 0;
    hs.escapeDuration = targetAppId === 'swish' ? 1.25 : 1.55;
    hs.escapingToAppId = targetAppId;
    hs.visible = true;

    const tease = BETWEEN_APP_TEASE_NOTIFS[targetAppId];
    if (tease && events) {
      events.push({
        type: 'os_notification',
        appId: targetAppId,
        icon: tease.icon,
        title: tease.title,
        body: tease.body,
      });
    }
  }

  _landSpiritInAppIcon(appId, events) {
    const app = this.apps[appId];
    if (!app) return;
    if (appId === 'swish') {
      app.unlocked = true;
      this.rowdiness = 0;
    }
    app.hasSpirit = true;
    app.badge = 1;

    const notifCopy = {
      photos: {
        icon: '🖼️',
        title: 'Bilder · Spökfoto sparat!',
        body: 'Swish-anden gömde sig bland årets foton! Svep bort frost & skjut 2 glöggpilar!',
      },
      messages: {
        icon: '💬',
        title: 'Meddelanden · Bus-SMS på väg!',
        body: 'Anden försöker avboka din julswish! Öppna Meddelanden och stoppa utkastet!',
      },
      settings: {
        icon: '⚙️',
        title: 'Inställningar · Reglage-bus!',
        body: 'Anden kopplade ihop dina julreglage! Öppna Inställningar!',
      },
      swish: {
        icon: '💚',
        title: 'Swish · Fällan upplåst!',
        body: 'Stökighet 0 %! Öppna Swish och sätt sista låsningen!',
      },
    }[appId];

    events.push({
      type: 'spirit_dived_app',
      appId,
    });
    if (notifCopy) {
      events.push({
        type: 'os_notification',
        appId,
        icon: notifCopy.icon,
        title: notifCopy.title,
        body: notifCopy.body,
      });
    }
  }

  _buildQuotas(totalHits) {
    // Final lock/hit is in Swish (1), remaining (totalHits - 1) distributed across Photos, Messages, Settings.
    // At default hitsToCapture = 7: photos = 2, messages = 2, settings = 2, swish = 1 (total = 7)!
    const total = clamp(Math.round(totalHits), 4, 13);
    const appPool = Math.max(3, total - 1);
    const base = Math.floor(appPool / 3);
    const rem = appPool % 3;
    return {
      photos: base + (rem >= 1 ? 1 : 0),
      messages: base + (rem >= 2 ? 1 : 0),
      settings: base,
      swish: 1,
    };
  }

  _rebalanceAct2Quotas() {
    const q = this._buildQuotas(this.config.hitsToCapture);
    this.quotas = q;
    for (const id of APP_ORDER) {
      if (this.apps[id] && !this.apps[id].cleared) {
        this.apps[id].maxHits = Math.max(this.apps[id].hits + 1, q[id]);
      }
    }
    const totalAppHitsNeeded = Math.max(3, q.photos + q.messages + q.settings);
    const ratio = clamp(1 - this.act2AppHits / totalAppHitsNeeded, 0, 1);
    this.rowdiness = this.apps.swish?.unlocked ? 0 : Math.round(ratio * 100);
  }

  _createInitialApps(quotas) {
    return {
      photos: {
        id: 'photos',
        name: 'Bilder',
        icon: '🖼️',
        unlocked: true,
        cleared: false,
        hasSpirit: false,
        badge: 0,
        hits: 0,
        maxHits: quotas.photos,
      },
      messages: {
        id: 'messages',
        name: 'Meddelanden',
        icon: '💬',
        unlocked: true,
        cleared: false,
        hasSpirit: false,
        badge: 0,
        hits: 0,
        maxHits: quotas.messages,
      },
      settings: {
        id: 'settings',
        name: 'Inställningar',
        icon: '⚙️',
        unlocked: true,
        cleared: false,
        hasSpirit: false,
        badge: 0,
        hits: 0,
        maxHits: quotas.settings,
      },
      swish: {
        id: 'swish',
        name: 'Swish',
        icon: '💚',
        unlocked: false,
        cleared: false,
        hasSpirit: false,
        badge: 0,
        hits: 0,
        maxHits: 1,
      },
    };
  }

  _spawnSpicePuff2D(x, y, isEmerald = false) {
    const palette = isEmerald
      ? ['#34d399', '#10b981', '#fde047', '#ffffff']
      : ['#fb7185', '#fbbf24', '#f97316', '#fef08a'];
    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.18 + Math.random() * 0.42;
      this._spawnParticle2D({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.36 + Math.random() * 0.25,
        color: palette[i % palette.length],
        size: 3.2 + Math.random() * 3,
      });
    }
  }

  _spawnBlockedSparks2D(x, y) {
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.14 + Math.random() * 0.3;
      this._spawnParticle2D({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.28,
        color: i % 2 === 0 ? '#38bdf8' : '#e0f2fe',
        size: 2.8,
      });
    }
  }

  _spawnMissPuff2D(x, y) {
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      this._spawnParticle2D({
        x,
        y,
        vx: Math.cos(ang) * 0.14,
        vy: Math.sin(ang) * 0.14,
        life: 0.22,
        color: 'rgba(251, 146, 60, 0.75)',
        size: 2.4,
      });
    }
  }

  _spawnParticle3D({ yaw, pitch, vyaw, vpitch, life, color, size }) {
    if (this.particles3D.length > 140) this.particles3D.shift();
    this.particles3D.push({
      yaw: wrapAngle360(yaw),
      pitch,
      vyaw,
      vpitch,
      life,
      maxLife: life,
      color,
      size,
    });
  }

  _updateParticles3D(dt) {
    for (let i = this.particles3D.length - 1; i >= 0; i--) {
      const p = this.particles3D[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles3D.splice(i, 1);
        continue;
      }
      p.yaw = wrapAngle360(p.yaw + p.vyaw * dt);
      p.pitch += p.vpitch * dt;
    }
  }

  _spawnParticle2D({ x, y, vx, vy, life, color, size, gravity = 0 }) {
    if (this.particles2D.length > 180) this.particles2D.shift();
    this.particles2D.push({
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      color,
      size,
      gravity,
    });
  }

  _updateParticles2D(dt) {
    for (let i = this.particles2D.length - 1; i >= 0; i--) {
      const p = this.particles2D[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles2D.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  getState() {
    const photoTransitionProgress =
      this.status === 'photo_transition'
        ? clamp(this._photoTransitionTimer / this._photoTransitionDuration, 0, 1)
        : 0;

    return {
      status: this.status,
      act: this.act,

      // Act 1 Ghost Camera state
      focusValue: this.focusValue,
      targetFocus: this.targetFocus,
      focusShiftsLeft: this.focusShiftsLeft,
      blurAmount: this.blurAmount,
      sharpness: this.sharpness,
      isInViewfinder: this.isInViewfinder,
      isFocusLocked: this.isFocusLocked,
      canSnap: this.canSnapPhoto(),
      photoTransitionProgress,
      spirit: { ...this.spirit },
      particles3D: this.particles3D,

      // Act 2 Jul-OS state
      rowdiness: this.rowdiness,
      act2AppHits: this.act2AppHits,
      activeAppId: this.activeAppId,
      apps: {
        photos: { ...this.apps.photos },
        messages: { ...this.apps.messages },
        settings: { ...this.apps.settings },
        swish: { ...this.apps.swish },
      },
      homeSpirit: { ...this.homeSpirit },
      dartCooldown: this.dartCooldown,
      screenDarts: this.screenDarts.map((d) => ({ ...d })),
      particles2D: this.particles2D,

      screenShake: this.screenShake,
      stats: { ...this.stats },
      config: { ...this.config },
    };
  }
}
