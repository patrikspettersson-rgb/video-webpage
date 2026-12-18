/**
 * SpiritGame — Pure 2-act game physics & state machine for "Fånga Swish-anden" (Fas 1c).
 *
 * Act 1: 360° AR/2D stealth tracking with pedometer distance (startDistance 4.5 m -> < 0.8 m),
 *        shake spook backoff (+1.2 m above shakeLimit), and "🌀 Sug in i mobilen" (~2 s vortex).
 * Act 2: "Jul-OS" smartphone-in-smartphone chase across Hemskärm + 4 modular apps
 *        (Bilder -> Meddelanden -> Inställningar -> Swish-final) with Glöggpilar (hitsToCapture: 7).
 *
 * Strictly decoupled from DOM, sensors, audio, and Canvas rendering (safe to import in Node CLI).
 */

export const DEFAULT_CONFIG = Object.freeze({
  startDistance: 4.5,   // m initial distance to spirit in Act 1
  stepSize: 0.65,       // m closer per calm step toward spirit
  shakeLimit: 14,       // m/s² shake threshold that spooks spirit (~1.2 m back)
  suckDuration: 2.0,    // s hold duration to suck spirit into phone (< 0.8 m)
  hitsToCapture: 7,     // total glöggpil hits in Act 2 to drain rowdiness 100% -> 0%
  dartSpeed: 4.0,       // 1/s glöggpil flight speed (~0.25 s flight time at 4.0)
});

export const CAPTURE_DISTANCE_M = 0.8;
export const SPOOK_BACKOFF_M = 1.2;
export const DART_COOLDOWN_SEC = 0.26;
export const STEP_COOLDOWN_SEC = 0.26;
export const ALIGN_CONE_DEG = 40;

export const APP_ORDER = Object.freeze(['photos', 'messages', 'settings']);

const HOME_ICON_ANCHORS = Object.freeze({
  photos: { x: 0.28, y: 0.36 },
  messages: { x: 0.72, y: 0.36 },
  settings: { x: 0.28, y: 0.60 },
  swish: { x: 0.72, y: 0.60 },
});

const HOME_TEASE_NOTIFS = [
  { icon: '👻', title: 'Swish-anden · nyss', body: 'Haha! Lycka till att träffa mig bland dina appar!' },
  { icon: '🍷', title: 'Glögg-varning', body: 'Swish-anden försöker beställa 40 kg skumtomtar!' },
  { icon: '🎅', title: 'Nisse-larm', body: 'Skjut en glöggpil på anden så den tvingas in i en app!' },
  { icon: '📱', title: 'Jul-OS Säkerhet', body: 'Okänd julklappsande skuttar runt på hemskärmen!' },
];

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
    const prevStart = this.config.startDistance;
    const next = { ...this.config };
    if (partial.startDistance !== undefined) {
      next.startDistance = clamp(Number(partial.startDistance), 1.5, 9.0);
    }
    if (partial.stepSize !== undefined) {
      next.stepSize = clamp(Number(partial.stepSize), 0.25, 1.5);
    }
    if (partial.shakeLimit !== undefined) {
      next.shakeLimit = clamp(Number(partial.shakeLimit), 6, 30);
    }
    if (partial.suckDuration !== undefined) {
      next.suckDuration = clamp(Number(partial.suckDuration), 0.8, 4.5);
    }
    if (partial.hitsToCapture !== undefined) {
      next.hitsToCapture = clamp(Math.round(Number(partial.hitsToCapture)), 4, 12);
    }
    if (partial.dartSpeed !== undefined) {
      next.dartSpeed = clamp(Number(partial.dartSpeed), 2.0, 8.0);
    }
    this.config = next;

    // Live-adjust Act 1 distance proportionally if still at initial start distance
    if (
      this.act === 1 &&
      partial.startDistance !== undefined &&
      this.stats.stepsAct1 === 0 &&
      Math.abs(this.distance - prevStart) < 0.05
    ) {
      this.distance = next.startDistance;
    }

    // Recompute Act 2 remaining quotas cleanly if hitsToCapture slider changes live
    if (this.act === 2 && partial.hitsToCapture !== undefined) {
      this._rebalanceAct2Quotas();
    }
  }

  resetConfig() {
    this.config = { ...DEFAULT_CONFIG };
  }

  reset(initialMode = '2d') {
    this.status = 'idle'; // 'idle' | 'playing' | 'swish_vortex' | 'victory'
    this.act = 1; // 1 | 2

    // Act 1 state
    this.distance = this.config.startDistance;
    this.isFacingSpirit = false;
    this.suckProgress = 0; // 0..1
    this.isSucking = false;
    this.stepBob = 0; // 0..1 visual camera footstep bob
    this._stepCooldown = 0;
    this._spookCooldown = 0;

    this.spirit = {
      yaw: 48,
      pitch: 2,
      vyaw: 0,
      vpitch: 0,
      wanderPhase: Math.random() * Math.PI * 2,
      scale: this._distanceToScale(this.config.startDistance),
      spookTimer: 0,
      hitFlash: 0,
    };
    this.particles3D = [];

    // Act 2 ("Jul-OS") state
    this.rowdiness = 100; // 100% -> 0%
    this.act2Hits = 0;
    this.activeAppId = null; // null = Hemskärm, or 'photos' | 'messages' | 'settings' | 'swish'
    this.currentStageIdx = 0; // 0=photos, 1=messages, 2=settings, 3=swish
    this.quotas = this._buildQuotas(this.config.hitsToCapture);
    this.apps = this._createInitialApps(this.quotas);

    this.homeSpirit = {
      x: 0.5,
      y: 0.42,
      vx: 0,
      vy: 0,
      wanderPhase: 0,
      pauseTimer: 0,
      loose: false, // true when player must shoot spirit on Hemskärm
      escapingToAppId: null, // non-null during visible dash into target app icon
      escapeTimer: 0,
      escapeDuration: 0.95,
      fromX: 0.5,
      fromY: 0.42,
      toX: 0.28,
      toY: 0.36,
      hitFlash: 0,
      visible: true,
    };

    this.dartCooldown = 0;
    this.screenDarts = [];
    this.particles2D = [];
    this.screenShake = 0;

    this._notifTimer = 2.4;
    this._notifCursor = 0;
    this._swishVortexTimer = 0;

    this._modesSeen = new Set();
    if (initialMode) this._modesSeen.add(initialMode);

    this.stats = {
      elapsedSec: 0,
      stepsAct1: 0,
      dartsFired: 0,
      dartHits: 0,
      spookCount: 0,
      modeLabel: initialMode === 'ar' ? 'AR' : '2D',
    };

    this._pendingEvents = [];
    this._trailTimer = 0;
  }

  start(mode = '2d') {
    this.reset(mode);
    this.status = 'playing';
    this.act = 1;
    this.distance = this.config.startDistance;

    // Spawn spirit 36°–56° to left or right so player turns toward green radar/edge arrow first
    const side = Math.random() < 0.5 ? 1 : -1;
    this.spirit.yaw = wrapAngle360(side * (36 + Math.random() * 20));
    this.spirit.pitch = (Math.random() - 0.5) * 10;
    this.spirit.scale = this._distanceToScale(this.distance);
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

  canSuckInAct1() {
    return this.status === 'playing' && this.act === 1 && this.distance < CAPTURE_DISTANCE_M;
  }

  /**
   * Registers one calm sneaky footstep in Act 1 (from DeviceMotion pedometer or 2D fallback button).
   */
  takeStep(aimYaw, aimPitch) {
    if (this.status !== 'playing' || this.act !== 1) {
      return { ok: false, reason: 'not_act1' };
    }
    if (this.isSucking) {
      return { ok: false, reason: 'sucking' };
    }
    if (this._stepCooldown > 0) {
      return { ok: false, reason: 'cooldown' };
    }

    this._stepCooldown = STEP_COOLDOWN_SEC;

    const distDeg = angularDistance(
      wrapAngle360(aimYaw),
      clamp(aimPitch, -35, 35),
      this.spirit.yaw,
      this.spirit.pitch
    );

    if (distDeg > ALIGN_CONE_DEG + 18) {
      this._pendingEvents.push({
        type: 'step_misaligned',
        degAway: Math.round(distDeg),
      });
      return { ok: false, reason: 'misaligned', degAway: Math.round(distDeg) };
    }

    // Full step inside green cone (<= 40°), slightly angled step in outer fringe (40°..58°)
    const factor = distDeg <= ALIGN_CONE_DEG ? 1.0 : 0.65;
    this.stats.stepsAct1 += 1;
    this.stepBob = 1.0;
    this.distance = Math.max(0.25, this.distance - this.config.stepSize * factor);
    this.spirit.scale = this._distanceToScale(this.distance);

    const readyToSuck = this.distance < CAPTURE_DISTANCE_M;
    this._pendingEvents.push({
      type: 'step_taken',
      distance: this.distance,
      steps: this.stats.stepsAct1,
      readyToSuck,
    });

    return { ok: true, distance: this.distance, readyToSuck };
  }

  /**
   * Transitions from Act 1 into Act 2 ("Jul-OS"). Can be triggered by completing suction
   * or directly via Trim-panel "⏭ Hoppa till Akt 2".
   */
  enterAct2(skipped = false) {
    if (this.status === 'idle') {
      this.status = 'playing';
    }
    this.act = 2;
    this.isSucking = false;
    this.suckProgress = 0;
    this.rowdiness = 100;
    this.act2Hits = 0;
    this.activeAppId = null;
    this.currentStageIdx = 0;

    this.quotas = this._buildQuotas(this.config.hitsToCapture);
    this.apps = this._createInitialApps(this.quotas);
    this.screenDarts = [];
    this.particles2D = [];

    // Start on Jul-OS Hemskärm with spirit loose and darting between icons!
    this.homeSpirit.x = 0.5;
    this.homeSpirit.y = 0.44;
    this.homeSpirit.vx = 0;
    this.homeSpirit.vy = 0;
    this.homeSpirit.loose = true;
    this.homeSpirit.escapingToAppId = null;
    this.homeSpirit.visible = true;
    this.homeSpirit.hitFlash = 0;

    this._notifTimer = 0.65;
    this.screenShake = skipped ? 0.15 : 0.45;

    this._pendingEvents.push({
      type: 'entered_act2',
      skipped,
    });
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
    if (this.homeSpirit.loose || this.homeSpirit.escapingToAppId) {
      return { ok: false, reason: 'spirit_on_home' };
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
   * @param {number} dt
   * @param {object} input
   * @param {number} [input.aimYaw]
   * @param {number} [input.aimPitch]
   * @param {number} [input.angularSpeed]
   * @param {number} [input.maxAccel]
   * @param {number} [input.steps]
   * @param {boolean} [input.suckActive]
   * @param {(x: number, y: number, activeAppId: string) => object} [input.resolveAppDart]
   */
  update(dt, input = {}) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    const events = this._pendingEvents.splice(0, this._pendingEvents.length);

    this.screenShake = Math.max(0, this.screenShake - safeDt * 5.2);
    this.dartCooldown = Math.max(0, this.dartCooldown - safeDt);
    this._stepCooldown = Math.max(0, this._stepCooldown - safeDt);
    this._spookCooldown = Math.max(0, this._spookCooldown - safeDt);
    this.stepBob = Math.max(0, this.stepBob - safeDt * 3.6);

    this._updateParticles3D(safeDt);
    this._updateParticles2D(safeDt);

    if (this.status === 'swish_vortex') {
      this._swishVortexTimer -= safeDt;
      // Spawn continuous celebratory emerald swirl + confetti particles
      if (Math.random() < 0.75) {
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
    const angularSpeed = Math.max(0, input.angularSpeed || 0);
    const maxAccel = Math.max(0, input.maxAccel || 0);
    const pedometerSteps = Math.max(0, input.steps || 0);
    const suckActive = Boolean(input.suckActive);

    const sp = this.spirit;
    const cfg = this.config;

    sp.spookTimer = Math.max(0, sp.spookTimer - dt);
    sp.hitFlash = Math.max(0, sp.hitFlash - dt * 5);

    const aimDist = angularDistance(aimYaw, aimPitch, sp.yaw, sp.pitch);
    this.isFacingSpirit = aimDist <= ALIGN_CONE_DEG;

    // 1. Shake / Hasty movement check (> shakeLimit spooks spirit ~1.2 m back!)
    const angularEquivAccel = angularSpeed / 21.5; // ~300 deg/s frantic whip ~= 14 m/s²
    const effectiveShake = Math.max(maxAccel, angularEquivAccel);

    if (effectiveShake > cfg.shakeLimit && this._spookCooldown <= 0) {
      this._spookCooldown = 1.25;
      this.isSucking = false;
      this.suckProgress = 0;
      this.distance = Math.min(Math.max(cfg.startDistance, 4.5) + 1.0, this.distance + SPOOK_BACKOFF_M);
      sp.scale = this._distanceToScale(this.distance);
      sp.spookTimer = 0.95;
      sp.hitFlash = 1.0;
      sp.vyaw += (Math.random() < 0.5 ? 1 : -1) * 72;
      this.screenShake = Math.max(this.screenShake, 0.62);
      this.stats.spookCount += 1;

      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 22 + Math.random() * 44;
        this._spawnParticle3D({
          yaw: sp.yaw,
          pitch: sp.pitch,
          vyaw: Math.cos(a) * spd,
          vpitch: Math.sin(a) * spd * 0.75,
          life: 0.45 + Math.random() * 0.25,
          color: i % 2 === 0 ? '#fb7185' : '#fde047',
          size: 3 + Math.random() * 2.5,
        });
      }

      events.push({
        type: 'spirit_spooked',
        distance: this.distance,
      });
    } else if (pedometerSteps > 0) {
      // 2. Consume rhythmic pedometer steps from DeviceMotion
      for (let s = 0; s < pedometerSteps; s++) {
        this._stepCooldown = 0; // allow hardware batch cleanly
        this.takeStep(aimYaw, aimPitch);
      }
      if (this._pendingEvents.length) {
        events.push(...this._pendingEvents.splice(0, this._pendingEvents.length));
      }
    }

    // 3. Suction into phone when distance < 0.8 m
    if (this.canSuckInAct1() && suckActive) {
      this.isSucking = true;
      this.suckProgress = Math.min(1, this.suckProgress + dt / Math.max(0.5, cfg.suckDuration));
      this.screenShake = Math.max(this.screenShake, 0.1 + this.suckProgress * 0.34);

      // Pull spirit into center vortex
      const pullYaw = shortestAngleDiff(sp.yaw, aimYaw);
      const pullPitch = aimPitch - 6 - sp.pitch;
      sp.yaw = wrapAngle360(sp.yaw + pullYaw * Math.min(1, dt * (4 + this.suckProgress * 8)));
      sp.pitch = clamp(sp.pitch + pullPitch * Math.min(1, dt * (4 + this.suckProgress * 8)), -30, 30);

      // Scale pulses then shrinks into phone glass at climax
      const baseScale = this._distanceToScale(this.distance);
      sp.scale = baseScale * (1 - Math.pow(this.suckProgress, 2.2) * 0.72);

      // Spiral suction particles
      for (let k = 0; k < 2; k++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 16 + (1 - this.suckProgress) * 18;
        this._spawnParticle3D({
          yaw: aimYaw + Math.cos(ang) * rad,
          pitch: aimPitch - 6 + Math.sin(ang) * rad * 0.7,
          vyaw: -Math.cos(ang) * 48,
          vpitch: -Math.sin(ang) * 36,
          life: 0.35,
          color: k % 2 === 0 ? '#34d399' : '#38bdf8',
          size: 3.2,
        });
      }

      if (this.suckProgress >= 1) {
        this.enterAct2(false);
        events.push(...this._pendingEvents.splice(0, this._pendingEvents.length));
        return;
      }
    } else {
      this.isSucking = false;
      if (this.suckProgress > 0) {
        this.suckProgress = Math.max(0, this.suckProgress - dt * 1.1);
      }

      // Gentle floating spirit movement in the room
      sp.wanderPhase += dt * (this.distance < CAPTURE_DISTANCE_M ? 1.5 : 0.95);
      const wanderAmp = this.distance < CAPTURE_DISTANCE_M ? 9 : 13;
      const desiredVyaw = Math.sin(sp.wanderPhase) * wanderAmp;
      const desiredVpitch = Math.cos(sp.wanderPhase * 1.3) * 5 - sp.pitch * 0.35;

      const blend = 1 - Math.exp(-dt * 4.0);
      sp.vyaw += (desiredVyaw - sp.vyaw) * blend;
      sp.vpitch += (desiredVpitch - sp.vpitch) * blend;
      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * dt);
      sp.pitch = clamp(sp.pitch + sp.vpitch * dt, -24, 24);
      sp.scale += (this._distanceToScale(this.distance) - sp.scale) * Math.min(1, dt * 8);
    }

    // Subtle ambient sparkles around spirit in Act 1
    this._trailTimer -= dt;
    if (this._trailTimer <= 0) {
      this._trailTimer = 0.1;
      this._spawnParticle3D({
        yaw: sp.yaw + (Math.random() - 0.5) * 4,
        pitch: sp.pitch + (Math.random() - 0.5) * 4,
        vyaw: (Math.random() - 0.5) * 8,
        vpitch: 4 + Math.random() * 8,
        life: 0.45,
        color: this.canSuckInAct1() ? '#34d399' : '#38bdf8',
        size: 2.4,
      });
    }
  }

  _updateAct2(dt, input, events) {
    const hs = this.homeSpirit;
    hs.hitFlash = Math.max(0, hs.hitFlash - dt * 8);

    // 1. Update Home screen spirit behavior when on Hemskärm (activeAppId === null)
    if (this.activeAppId === null) {
      if (hs.escapingToAppId) {
        // Visible dash across Home screen into target app icon!
        hs.escapeTimer += dt;
        const t = clamp(hs.escapeTimer / hs.escapeDuration, 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        hs.x = hs.fromX + (hs.toX - hs.fromX) * ease;
        hs.y = hs.fromY + (hs.toY - hs.fromY) * ease - Math.sin(t * Math.PI) * 0.12;
        hs.visible = t < 0.96;

        if (Math.random() < 0.6) {
          this._spawnParticle2D({
            x: hs.x,
            y: hs.y,
            vx: (Math.random() - 0.5) * 0.15,
            vy: (Math.random() - 0.5) * 0.15,
            life: 0.35,
            color: hs.escapingToAppId === 'swish' ? '#34d399' : '#fbbf24',
            size: 3.5,
          });
        }

        if (t >= 1) {
          const destId = hs.escapingToAppId;
          hs.escapingToAppId = null;
          hs.visible = false;
          this._landSpiritInAppIcon(destId, events);
        }
      } else if (hs.loose) {
        // Spirit darts playfully between app icons on Home screen & sends notifications
        hs.visible = true;
        hs.pauseTimer -= dt;
        const slowFactor = hs.pauseTimer > 0 ? 0.22 : 1.0;
        hs.wanderPhase += dt * 2.15 * slowFactor;

        if (hs.pauseTimer <= -1.45) {
          hs.pauseTimer = 0.55; // brief readable window for shooting!
        }

        const targetX = 0.5 + Math.sin(hs.wanderPhase) * 0.30;
        const targetY = 0.46 + Math.cos(hs.wanderPhase * 1.35) * 0.16;
        const blend = 1 - Math.exp(-dt * 6.0);
        hs.x += (targetX - hs.x) * blend;
        hs.y += (targetY - hs.y) * blend;

        // Periodic teasing pop-up notifications while loose on Hemskärm
        this._notifTimer -= dt;
        if (this._notifTimer <= 0) {
          this._notifTimer = 4.4;
          const item = HOME_TEASE_NOTIFS[this._notifCursor % HOME_TEASE_NOTIFS.length];
          this._notifCursor += 1;
          events.push({
            type: 'os_notification',
            icon: item.icon,
            title: item.title,
            body: item.body,
          });
        }
      } else {
        hs.visible = false;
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

    // Case A: Player is on Jul-OS Hemskärm
    if (this.activeAppId === null) {
      const hs = this.homeSpirit;
      if (hs.loose && hs.visible) {
        const dist = Math.hypot(x - hs.x, y - hs.y);
        if (dist <= 0.145) {
          this._registerDamagingHit(x, y);
          hs.loose = false;
          hs.hitFlash = 1.0;

          const nextAppId = APP_ORDER[this.currentStageIdx] || 'swish';
          this._startSpiritDashToIcon(hs.x, hs.y, nextAppId);

          events.push({
            type: 'dart_hit',
            location: 'home',
            nextAppId,
            rowdiness: this.rowdiness,
          });
          return;
        }
        if (dist <= 0.25) {
          events.push({ type: 'dart_swoosh' });
        }
      }
      this._spawnMissPuff2D(x, y);
      return;
    }

    // Case B: Player is inside an open modular app ('photos' | 'messages' | 'settings' | 'swish')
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
        // Final lock/hit inside Swish-appen!
        this.stats.dartHits += 1;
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

      // Standard damaging hit inside Photos / Messages / Settings
      this._registerDamagingHit(x, y);
      if (app) {
        app.hits += 1;
      }

      events.push({
        type: 'dart_hit',
        location: this.activeAppId,
        rowdiness: this.rowdiness,
        triggeredSabotage: Boolean(res.triggeredSabotage),
      });

      if (res.appCleared && app) {
        app.cleared = true;
        app.hasSpirit = false;
        app.badge = 0;
        const clearedAppId = this.activeAppId;
        const anchor = HOME_ICON_ANCHORS[clearedAppId] || { x: 0.5, y: 0.45 };

        // Advance stage index: 0(photos) -> 1(messages) -> 2(settings) -> 3(swish)
        this.currentStageIdx += 1;

        events.push({
          type: 'app_cleared',
          appId: clearedAppId,
          rowdiness: this.rowdiness,
        });

        // Return to Hemskärm and let spirit either roam loose (if home quota > 0) or dash visibly into next app!
        this.activeAppId = null;
        this.screenDarts = [];

        if (this.currentStageIdx < APP_ORDER.length) {
          const nextAppId = APP_ORDER[this.currentStageIdx];
          const homeHookKey = this.currentStageIdx === 1 ? 'home2' : 'home3';
          if (this.quotas[homeHookKey] > 0) {
            this.homeSpirit.x = anchor.x;
            this.homeSpirit.y = anchor.y;
            this.homeSpirit.loose = true;
            this.homeSpirit.visible = true;
            this.homeSpirit.escapingToAppId = null;
            this._notifTimer = 0.8;
          } else {
            this.homeSpirit.loose = false;
            this._startSpiritDashToIcon(anchor.x, anchor.y, nextAppId);
          }
        } else {
          // All 3 regular apps cleared -> force rowdiness to 0% & unlock Swish-final!
          this.rowdiness = 0;
          this.apps.swish.unlocked = true;
          this.homeSpirit.loose = false;
          this._startSpiritDashToIcon(anchor.x, anchor.y, 'swish');
        }
      }
      return;
    }

    if (res.nearMiss) {
      events.push({ type: 'dart_swoosh' });
    }
    this._spawnMissPuff2D(x, y);
  }

  _registerDamagingHit(x, y) {
    this.stats.dartHits += 1;
    this.act2Hits += 1;
    const totalNeeded = Math.max(1, this.config.hitsToCapture);
    const ratio = clamp(1 - this.act2Hits / totalNeeded, 0, 1);
    this.rowdiness = Math.round(ratio * 100);
    this.screenShake = Math.max(this.screenShake, 0.28);
    this._spawnSpicePuff2D(x, y, false);
  }

  _startSpiritDashToIcon(fromX, fromY, targetAppId) {
    const dest = HOME_ICON_ANCHORS[targetAppId] || { x: 0.5, y: 0.5 };
    const hs = this.homeSpirit;
    hs.fromX = fromX;
    hs.fromY = fromY;
    hs.x = fromX;
    hs.y = fromY;
    hs.toX = dest.x;
    hs.toY = dest.y;
    hs.escapeTimer = 0;
    hs.escapeDuration = 1.25;
    hs.escapingToAppId = targetAppId;
    hs.visible = true;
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
        title: 'Bilder · Ny aktivitet',
        body: 'Swish-anden gömde sig bland årets foton! Öppna Bilder!',
      },
      messages: {
        icon: '💬',
        title: 'Meddelanden · 1 nytt bus-SMS',
        body: 'Swish-anden kapade familjechatten! Öppna Meddelanden!',
      },
      settings: {
        icon: '⚙️',
        title: 'Inställningar · Sabotage!',
        body: 'Swish-anden slog på Flygplansläge! Öppna Inställningar!',
      },
      swish: {
        icon: '💚',
        title: 'Swish · Fällan upplåst!',
        body: 'Stökighet 0 %! Anden är inträngd — öppna Swish och lås fällan!',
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
    const total = clamp(Math.round(totalHits), 4, 12);
    // Base minimum: 1 hit on initial Home screen + 1 in each of the 3 apps = 4
    const q = { home1: 1, photos: 1, home2: 0, messages: 1, home3: 0, settings: 1 };
    let rem = total - 4;

    // Bring apps up to 2 hits each first -> at total=7: home1=1, photos=2, messages=2, settings=2!
    const growOrder = ['photos', 'messages', 'settings', 'home2', 'home3', 'photos', 'messages', 'settings'];
    let idx = 0;
    while (rem > 0 && idx < growOrder.length) {
      q[growOrder[idx]] += 1;
      rem -= 1;
      idx += 1;
    }
    return q;
  }

  _rebalanceAct2Quotas() {
    const q = this._buildQuotas(this.config.hitsToCapture);
    this.quotas = q;
    for (const id of APP_ORDER) {
      if (this.apps[id] && !this.apps[id].cleared) {
        this.apps[id].maxHits = Math.max(this.apps[id].hits + 1, q[id]);
      }
    }
    const ratio = clamp(1 - this.act2Hits / Math.max(1, this.config.hitsToCapture), 0, 1);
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

  _distanceToScale(distMeters) {
    return clamp(1.38 / (0.35 + Math.max(0.2, distMeters) * 0.62), 0.38, 1.85);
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
        color: i % 2 === 0 ? '#38bdf8' : '#fde047',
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
    return {
      status: this.status,
      act: this.act,
      distance: this.distance,
      isFacingSpirit: this.isFacingSpirit,
      canSuck: this.canSuckInAct1(),
      isSucking: this.isSucking,
      suckProgress: this.suckProgress,
      stepBob: this.stepBob,
      spirit: { ...this.spirit },
      particles3D: this.particles3D,

      rowdiness: this.rowdiness,
      act2Hits: this.act2Hits,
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
