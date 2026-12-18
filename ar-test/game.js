/**
 * SpiritGame — Pure 360° game physics & 4-step state machine for "Fånga Swish-anden" (Fas 1b).
 * Stage rhythm: STEALTH -> HUNT -> TOW_BALANCE -> PORTAL
 * Strictly decoupled from DOM, sensors, audio, and Canvas rendering.
 */

export const DEFAULT_CONFIG = Object.freeze({
  totalStages: 3,
  gyroSmoothing: 0.55,    // 1€ filter smoothing (0.1..1.0)
  stealthLockTime: 0.8,   // seconds of calm aim near shadow to reveal spirit
  dartSpeed: 4.0,         // 1/s -> 0.25s flight time at 4.0
  calmPerHit: 32,         // % rowdiness reduced per glöggpil hit
  tensionSweetMin: 10,    // min degrees ahead of spirit for Sweet Spot
  tensionSweetMax: 22,    // max degrees ahead of spirit for Sweet Spot
  pullResistance: 0.65,   // lateral tug & tow resistance (0.2..1.2)
  frostDuration: 14,      // seconds before frost bubble thaws
  obstacleCount: 5,       // heat obstacles between spirit and portal
});

export const PORTAL_RADIUS_DEG = 16;
export const FROST_UNLOCK_THRESHOLD = 30; // rowdiness < 30% unlocks Rimfroststråle
export const DART_COOLDOWN_SEC = 0.32;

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
    const next = { ...this.config };
    if (partial.totalStages !== undefined) next.totalStages = clamp(Math.round(Number(partial.totalStages)), 1, 5);
    if (partial.gyroSmoothing !== undefined) next.gyroSmoothing = clamp(Number(partial.gyroSmoothing), 0.1, 1.0);
    if (partial.stealthLockTime !== undefined) next.stealthLockTime = clamp(Number(partial.stealthLockTime), 0.4, 2.0);
    if (partial.dartSpeed !== undefined) next.dartSpeed = clamp(Number(partial.dartSpeed), 2.0, 8.0);
    if (partial.calmPerHit !== undefined) next.calmPerHit = clamp(Number(partial.calmPerHit), 15, 50);
    if (partial.tensionSweetMin !== undefined) next.tensionSweetMin = clamp(Number(partial.tensionSweetMin), 5, 18);
    if (partial.tensionSweetMax !== undefined) next.tensionSweetMax = clamp(Number(partial.tensionSweetMax), 14, 34);
    if (next.tensionSweetMax <= next.tensionSweetMin + 4) {
      next.tensionSweetMax = Math.min(34, next.tensionSweetMin + 4);
    }
    if (partial.pullResistance !== undefined) next.pullResistance = clamp(Number(partial.pullResistance), 0.2, 1.2);
    if (partial.frostDuration !== undefined) next.frostDuration = clamp(Number(partial.frostDuration), 6, 25);
    if (partial.obstacleCount !== undefined) next.obstacleCount = clamp(Math.round(Number(partial.obstacleCount)), 2, 10);
    this.config = next;

    if (this.stage > this.config.totalStages && this.status === 'playing') {
      this.stage = this.config.totalStages;
    }
    if (this.status === 'playing' && partial.obstacleCount !== undefined) {
      this._spawnObstaclesForStage(this.stage);
    }
  }

  resetConfig() {
    this.config = { ...DEFAULT_CONFIG };
  }

  reset(initialMode = '2d') {
    this.status = 'idle'; // 'idle' | 'playing' | 'victory'
    this.stage = 1;
    this.stagePhase = 'STEALTH'; // 'STEALTH' | 'HUNT' | 'TOW_BALANCE' | 'PORTAL'
    this.portalCharges = 0; // 0..totalStages
    this.rowdiness = 100; // 0..100%
    this.frostRemaining = 0;
    this.frostMax = this.config.frostDuration;

    // Stealth state
    this.stealthLockProgress = 0; // 0..1
    this.stealthCalm = true;
    this.stealthInRange = false;
    this._stealthSpookCooldown = 0;

    // Hunt arc & pause state
    this._huntCycleTimer = 0;
    this.huntSlowWindow = false;

    // Tow & 3-zone balance state
    this.beamLocked = false;
    this.beamTension = 0; // 0..1
    this.tensionZone = 'sweet'; // 'slack' | 'sweet' | 'over'
    this.stretchDist = 0;
    this.balanceOffset = 0; // -1..+1
    this.balancePhase = 0;
    this.overstrainTimer = 0;
    this._prevAimYaw = 0;

    this.dartCooldown = 0;
    this.screenShake = 0;

    this.darts = [];
    this.obstacles = [];
    this.particles = [];

    this.spirit = {
      yaw: 110,
      pitch: 4,
      vyaw: 0,
      vpitch: 0,
      state: 'stealth', // 'stealth' | 'hyper' | 'calming' | 'frostable' | 'towed' | 'captured'
      wanderPhase: Math.random() * Math.PI * 2,
      wobblePhase: 0,
      wobbleTimer: 0,
      scale: 1,
      hitFlash: 0,
    };

    this._modesSeen = new Set();
    if (initialMode) this._modesSeen.add(initialMode);

    this.stats = {
      elapsedSec: 0,
      dartsFired: 0,
      dartHits: 0,
      meltCount: 0,
      modeLabel: initialMode === 'ar' ? 'AR' : '2D',
    };

    this._trailTimer = 0;
  }

  start(mode = '2d') {
    this.reset(mode);
    this.status = 'playing';
    this._spawnStage(1);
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

  _spawnStage(stageNum) {
    this.stage = stageNum;
    this.stagePhase = 'STEALTH';
    this.rowdiness = 100;
    this.frostRemaining = 0;
    this.beamLocked = false;
    this.beamTension = 0;
    this.tensionZone = 'sweet';
    this.balanceOffset = 0;
    this.overstrainTimer = 0;
    this.stealthLockProgress = 0;
    this.stealthCalm = true;
    this.stealthInRange = false;
    this._stealthSpookCooldown = 0;
    this._huntCycleTimer = 0;
    this.huntSlowWindow = false;
    this.darts = [];

    // Spawn spirit 85°–135° away from portal (0°)
    const side = Math.random() < 0.5 ? 1 : -1;
    const dist = 85 + Math.random() * 50;
    this.spirit.yaw = wrapAngle360(side * dist);
    this.spirit.pitch = (Math.random() - 0.5) * 16;
    this.spirit.vyaw = -side * 6;
    this.spirit.vpitch = 0;
    this.spirit.state = 'stealth';
    this.spirit.scale = 1;
    this.spirit.hitFlash = 0;
    this.spirit.wobbleTimer = 0;

    this._spawnObstaclesForStage(stageNum, side);
  }

  _spawnObstaclesForStage(stageNum, preferredSide = null) {
    const count = this.config.obstacleCount;
    const side = preferredSide || (shortestAngleDiff(0, this.spirit.yaw) >= 0 ? 1 : -1);
    const obstacles = [];

    const minYaw = 24;
    const maxYaw = 105;
    const isTighter = stageNum >= 3;

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const yawDist = minYaw + t * (maxYaw - minYaw) + (Math.random() - 0.5) * 6;
      const yaw = wrapAngle360(side * yawDist);
      const zigZag = i % 2 === 0 ? 1 : -1;
      const pitchSpread = isTighter ? 11 : 15;
      const pitch = clamp(zigZag * (6 + Math.random() * pitchSpread), -24, 24);
      const radius = isTighter ? 9.5 : 8.2;

      obstacles.push({
        id: this._nextId++,
        baseYaw: yaw,
        basePitch: pitch,
        yaw,
        pitch,
        radius,
        moveAmpYaw: stageNum >= 2 ? (stageNum >= 3 ? 6.5 : 4.5) : 0,
        moveAmpPitch: stageNum >= 2 ? (stageNum >= 3 ? 8.5 : 6.0) : 0,
        moveSpeed: stageNum >= 2 ? (stageNum >= 3 ? 1.55 : 1.05) + Math.random() * 0.4 : 0,
        phase: Math.random() * Math.PI * 2,
        meltFlash: 0,
      });
    }

    this.obstacles = obstacles;
  }

  canLockFrost() {
    return (
      this.status === 'playing' &&
      this.stagePhase !== 'STEALTH' &&
      this.rowdiness < FROST_UNLOCK_THRESHOLD
    );
  }

  /**
   * Fires a Glöggpil projectile toward (aimYaw, aimPitch) with ~0.25s flight time.
   */
  fireDart(aimYaw, aimPitch) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    if (this.stagePhase === 'STEALTH') return { ok: false, reason: 'stealth' };
    if (this.dartCooldown > 0) return { ok: false, reason: 'cooldown' };

    this.dartCooldown = DART_COOLDOWN_SEC;
    this.stats.dartsFired += 1;

    this.darts.push({
      id: this._nextId++,
      targetYaw: wrapAngle360(aimYaw),
      targetPitch: clamp(aimPitch, -35, 35),
      progress: 0,
      hitChecked: false,
    });

    return { ok: true };
  }

  engageFrostBeam() {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    if (this.stagePhase === 'STEALTH') return { ok: false, reason: 'stealth' };
    if (this.rowdiness >= FROST_UNLOCK_THRESHOLD && this.frostRemaining <= 0) {
      return { ok: false, reason: 'too_rowdy' };
    }
    if (!this.beamLocked) {
      this.beamLocked = true;
      this.stagePhase = 'TOW_BALANCE';
      this.overstrainTimer = 0;
      this.balanceOffset = 0;
      const stageDurationScale = this.stage >= 3 ? 0.78 : this.stage === 2 ? 0.9 : 1.0;
      this.frostMax = this.config.frostDuration * stageDurationScale;
      if (this.frostRemaining <= 0.5) {
        this.frostRemaining = this.frostMax;
      }
      return { ok: true };
    }
    return { ok: true };
  }

  releaseFrostBeam() {
    if (this.beamLocked) {
      this.beamLocked = false;
      this.beamTension = 0;
      this.tensionZone = 'sweet';
      this.balanceOffset = 0;
      this.overstrainTimer = 0;
      if (this.stagePhase === 'TOW_BALANCE') {
        this.stagePhase = 'HUNT';
      }
      return true;
    }
    return false;
  }

  /**
   * Advances simulation by `dt` seconds.
   * @param {number} dt
   * @param {{ aimYaw: number, aimPitch: number, angularSpeed: number, beamActive: boolean }} input
   */
  update(dt, input) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    const events = [];

    this._updateParticles(safeDt);
    // Short, distinct punchy screen shake decay
    this.screenShake = Math.max(0, this.screenShake - safeDt * 7.5);
    this.dartCooldown = Math.max(0, this.dartCooldown - safeDt);
    this._stealthSpookCooldown = Math.max(0, this._stealthSpookCooldown - safeDt);

    for (const obs of this.obstacles) {
      obs.meltFlash = Math.max(0, obs.meltFlash - safeDt * 2.5);
    }

    if (this.status === 'victory') {
      this.spirit.yaw = wrapAngle360(
        this.spirit.yaw + shortestAngleDiff(this.spirit.yaw, 0) * Math.min(1, safeDt * 8)
      );
      this.spirit.pitch += (0 - this.spirit.pitch) * Math.min(1, safeDt * 8);
      this.spirit.scale = Math.max(0, this.spirit.scale - safeDt * 2.2);
      return events;
    }

    if (this.status !== 'playing') {
      return events;
    }

    this.stats.elapsedSec += safeDt;

    const aimYaw = wrapAngle360(input.aimYaw || 0);
    const aimPitch = clamp(input.aimPitch || 0, -35, 35);
    const angularSpeed = Math.max(0, input.angularSpeed || 0);
    const beamActive = Boolean(input.beamActive);
    const aimDeltaYaw = shortestAngleDiff(this._prevAimYaw, aimYaw);
    this._prevAimYaw = aimYaw;

    const sp = this.spirit;
    const cfg = this.config;

    // Crisp ~60ms hit flash & wobble decay
    sp.hitFlash = Math.max(0, sp.hitFlash - safeDt * 15.0);
    sp.wobbleTimer = Math.max(0, sp.wobbleTimer - safeDt);
    sp.wobblePhase += safeDt * 14.0;

    // 1. Update moving heat obstacles (Stage 2 & 3)
    for (const obs of this.obstacles) {
      if (obs.moveSpeed > 0) {
        obs.phase += obs.moveSpeed * safeDt;
        obs.yaw = wrapAngle360(obs.baseYaw + Math.sin(obs.phase) * obs.moveAmpYaw);
        obs.pitch = clamp(obs.basePitch + Math.cos(obs.phase * 1.25) * obs.moveAmpPitch, -28, 28);
      }
    }

    // 2. Update Glöggpil projectiles
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const d = this.darts[i];
      d.progress += cfg.dartSpeed * safeDt;

      if (!d.hitChecked && d.progress >= 0.85) {
        const hitDist = angularDistance(d.targetYaw, d.targetPitch, sp.yaw, sp.pitch);
        if (hitDist <= 12.5) {
          d.hitChecked = true;
          this.darts.splice(i, 1);

          this.stats.dartHits += 1;
          this.rowdiness = Math.max(0, this.rowdiness - cfg.calmPerHit);
          sp.hitFlash = 1.0;
          sp.wobbleTimer = 0.55;
          this.screenShake = Math.max(this.screenShake, 0.24);

          // Spice puff particles
          for (let p = 0; p < 18; p++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 20 + Math.random() * 48;
            this._spawnParticle({
              yaw: sp.yaw,
              pitch: sp.pitch,
              vyaw: Math.cos(ang) * spd,
              vpitch: Math.sin(ang) * spd * 0.7,
              life: 0.35 + Math.random() * 0.3,
              color: p % 3 === 0 ? '#fb7185' : p % 3 === 1 ? '#fbbf24' : '#f97316',
              size: 2.8 + Math.random() * 2.5,
            });
          }

          events.push({
            type: 'dart_hit',
            rowdiness: this.rowdiness,
            frostUnlocked: this.rowdiness < FROST_UNLOCK_THRESHOLD,
          });
          continue;
        }
      }

      if (d.progress >= 1.0) {
        const missDist = angularDistance(d.targetYaw, d.targetPitch, sp.yaw, sp.pitch);
        if (missDist <= 24) {
          // Near miss ("Swoosh") -> slight sideways flinch
          const awayYaw = shortestAngleDiff(d.targetYaw, sp.yaw) || 1;
          sp.vyaw += Math.sign(awayYaw) * 24;
          events.push({ type: 'dart_swoosh' });
        }

        // Missed puff at target point
        for (let p = 0; p < 6; p++) {
          this._spawnParticle({
            yaw: d.targetYaw,
            pitch: d.targetPitch,
            vyaw: (Math.random() - 0.5) * 24,
            vpitch: (Math.random() - 0.5) * 20,
            life: 0.25,
            color: 'rgba(251, 146, 60, 0.75)',
            size: 2.2,
          });
        }
        this.darts.splice(i, 1);
      }
    }

    // 3. Handle Rimfroststråle lock / release
    if (beamActive && !this.beamLocked && this.canLockFrost()) {
      const res = this.engageFrostBeam();
      if (res.ok) events.push({ type: 'frost_lock' });
    } else if (!beamActive && this.beamLocked) {
      this.releaseFrostBeam();
    }

    // 4. Stage phase state machine: STEALTH -> HUNT -> TOW_BALANCE -> PORTAL
    if (this.stagePhase === 'STEALTH') {
      sp.state = 'stealth';
      const aimDist = angularDistance(aimYaw, aimPitch, sp.yaw, sp.pitch);
      this.stealthCalm = angularSpeed < 60;
      this.stealthInRange = aimDist <= 17;

      // Gentle shadow drift
      sp.wanderPhase += safeDt * 0.9;
      let desiredVyaw = Math.sin(sp.wanderPhase) * 14;
      let desiredVpitch = Math.cos(sp.wanderPhase * 1.3) * 6 - sp.pitch * 0.3;

      if (!this.stealthCalm && aimDist <= 24) {
        // Waving frantically spooks the shadow so it glides away in mist
        const awayYaw = shortestAngleDiff(aimYaw, sp.yaw) || 1;
        desiredVyaw = Math.sign(awayYaw) * 42;
        this.stealthLockProgress = Math.max(0, this.stealthLockProgress - safeDt * 1.4);
        if (this._stealthSpookCooldown <= 0) {
          this._stealthSpookCooldown = 0.85;
          events.push({ type: 'stealth_spooked' });
        }
        if (Math.random() < 0.4) {
          this._spawnParticle({
            yaw: sp.yaw,
            pitch: sp.pitch,
            vyaw: -desiredVyaw * 0.25 + (Math.random() - 0.5) * 14,
            vpitch: (Math.random() - 0.5) * 12,
            life: 0.45,
            color: 'rgba(186, 230, 253, 0.55)',
            size: 3.5,
          });
        }
      } else if (this.stealthInRange && this.stealthCalm) {
        this.stealthLockProgress = Math.min(1, this.stealthLockProgress + safeDt / Math.max(0.3, cfg.stealthLockTime));
        if (this.stealthLockProgress >= 1) {
          // Reveal spirit -> switch to HUNT!
          this.stagePhase = 'HUNT';
          sp.state = 'hyper';
          sp.hitFlash = 1.0;
          this.screenShake = Math.max(this.screenShake, 0.28);
          for (let p = 0; p < 24; p++) {
            const ang = (p / 24) * Math.PI * 2;
            const spd = 25 + Math.random() * 50;
            this._spawnParticle({
              yaw: sp.yaw,
              pitch: sp.pitch,
              vyaw: Math.cos(ang) * spd,
              vpitch: Math.sin(ang) * spd * 0.75,
              life: 0.4 + Math.random() * 0.25,
              color: p % 2 === 0 ? '#7dd3fc' : '#fde047',
              size: 3.0 + Math.random() * 2,
            });
          }
          events.push({ type: 'stealth_reveal' });
        }
      } else {
        this.stealthLockProgress = Math.max(0, this.stealthLockProgress - safeDt * 0.45);
      }

      const blend = 1 - Math.exp(-safeDt * 4.2);
      sp.vyaw += (desiredVyaw - sp.vyaw) * blend;
      sp.vpitch += (desiredVpitch - sp.vpitch) * blend;
      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
      sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -26, 26);

    } else if (this.beamLocked) {
      // TOW_BALANCE phase
      this.stagePhase = 'TOW_BALANCE';
      sp.state = 'towed';
      this.frostRemaining = Math.max(0, this.frostRemaining - safeDt);

      const toAimYaw = shortestAngleDiff(sp.yaw, aimYaw);
      const toAimPitch = aimPitch - sp.pitch;
      const stretchDist = Math.hypot(toAimYaw, toAimPitch);
      this.stretchDist = stretchDist;

      // Lateral tug & gyro/swipe counterweight balance
      this.balancePhase += safeDt * (1.5 + cfg.pullResistance * 0.85);
      const spiritTug = Math.sin(this.balancePhase); // -1..+1
      const counterInput = clamp(-aimDeltaYaw * 0.045, -1.6, 1.6);
      const naturalStabilize = stretchDist >= cfg.tensionSweetMin && stretchDist <= cfg.tensionSweetMax ? -this.balanceOffset * 0.55 : 0;
      this.balanceOffset = clamp(
        this.balanceOffset + (spiritTug * 0.58 * cfg.pullResistance + counterInput + naturalStabilize) * safeDt,
        -1,
        1
      );

      // 3-zone tension evaluation
      const sweetMin = cfg.tensionSweetMin;
      const sweetMax = cfg.tensionSweetMax;
      const isOverBalance = Math.abs(this.balanceOffset) > 0.84;
      const isOverSpeed = angularSpeed > 170;

      if (stretchDist < sweetMin && !isOverBalance && !isOverSpeed) {
        this.tensionZone = 'slack';
        this.beamTension = clamp((stretchDist / Math.max(1, sweetMin)) * 0.32, 0.05, 0.34);
        this.overstrainTimer = Math.max(0, this.overstrainTimer - safeDt * 2.5);

        // Too slack: spirit drifts gently away from portal (0°)
        const awayFromPortal = Math.sign(shortestAngleDiff(0, sp.yaw) || 1);
        const springK = 2.0;
        const damping = 3.8;
        sp.vyaw += (awayFromPortal * 16 * springK - sp.vyaw * damping) * safeDt;
        sp.vpitch += (Math.sin(this.balancePhase) * 8 - sp.vpitch * damping) * safeDt;
      } else if (stretchDist <= sweetMax && !isOverBalance && !isOverSpeed) {
        this.tensionZone = 'sweet';
        const norm = (stretchDist - sweetMin) / Math.max(1, sweetMax - sweetMin);
        this.beamTension = clamp(0.36 + norm * 0.34 + Math.abs(this.balanceOffset) * 0.12, 0.35, 0.74);
        this.overstrainTimer = Math.max(0, this.overstrainTimer - safeDt * 2.5);

        // Sweet spot: smooth spring-damped tow forward
        const springK = 5.0 - cfg.pullResistance * 1.1;
        const damping = 4.4;
        const lateralWiggle = spiritTug * 10 * cfg.pullResistance;
        sp.vyaw += ((toAimYaw * springK + lateralWiggle) - sp.vyaw * damping) * safeDt;
        sp.vpitch += (toAimPitch * springK - sp.vpitch * damping) * safeDt;
      } else {
        this.tensionZone = 'over';
        const overStretch = Math.max(0, (stretchDist - sweetMax) / 14);
        const speedStrain = Math.max(0, (angularSpeed - 150) / 140);
        const balStrain = Math.max(0, (Math.abs(this.balanceOffset) - 0.75) * 1.4);
        this.beamTension = clamp(0.78 + Math.max(overStretch, speedStrain, balStrain) * 0.22, 0.78, 1.0);
        this.overstrainTimer += safeDt;

        // Still pulls slightly but shudders
        const springK = 4.2;
        const damping = 4.8;
        sp.vyaw += (toAimYaw * springK - sp.vyaw * damping) * safeDt;
        sp.vpitch += (toAimPitch * springK - sp.vpitch * damping) * safeDt;
      }

      if (this.overstrainTimer > 0.35) {
        this.releaseFrostBeam();
        this.screenShake = Math.max(this.screenShake, 0.38);
        events.push({ type: 'beam_snap' });
      } else if (this.frostRemaining <= 0) {
        this.releaseFrostBeam();
        this.rowdiness = Math.max(this.rowdiness, 45);
        events.push({ type: 'frost_melted_time' });
      } else {
        sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
        sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -32, 32);

        if (Math.random() < 0.45) {
          this._spawnParticle({
            yaw: sp.yaw + (Math.random() - 0.5) * 4,
            pitch: sp.pitch + (Math.random() - 0.5) * 4,
            vyaw: (Math.random() - 0.5) * 20,
            vpitch: -8 - Math.random() * 14,
            life: 0.35 + Math.random() * 0.25,
            color: this.tensionZone === 'sweet' ? '#34d399' : this.tensionZone === 'over' ? '#fb7185' : '#bae6fd',
            size: 2.2 + Math.random() * 2,
          });
        }

        // Check collision with Värmehinder
        for (const obs of this.obstacles) {
          const dObs = angularDistance(sp.yaw, sp.pitch, obs.yaw, obs.pitch);
          if (dObs < obs.radius + 3.5) {
            obs.meltFlash = 1.0;
            this.stats.meltCount += 1;
            this.releaseFrostBeam();
            this.frostRemaining = 0;
            this.rowdiness = Math.max(this.rowdiness, 52);
            this.screenShake = Math.max(this.screenShake, 0.55);

            // Smooth spring impulse away from obstacle (no hard teleport)
            const awayYaw = shortestAngleDiff(obs.yaw, sp.yaw) || (Math.random() < 0.5 ? 1 : -1);
            const awayPitch = (sp.pitch - obs.pitch) || (Math.random() < 0.5 ? 1 : -1);
            const mag = Math.max(1, Math.hypot(awayYaw, awayPitch));
            sp.vyaw = (awayYaw / mag) * 48;
            sp.vpitch = (awayPitch / mag) * 32;

            for (let p = 0; p < 22; p++) {
              const ang = Math.random() * Math.PI * 2;
              const spd = 25 + Math.random() * 55;
              this._spawnParticle({
                yaw: obs.yaw,
                pitch: obs.pitch,
                vyaw: Math.cos(ang) * spd,
                vpitch: Math.sin(ang) * spd * 0.7,
                life: 0.4 + Math.random() * 0.35,
                color: p % 2 === 0 ? '#fb7185' : '#f97316',
                size: 2.8 + Math.random() * 2.5,
              });
            }

            events.push({ type: 'obstacle_melt', obstacleId: obs.id });
            break;
          }
        }

        // Check if dragged into Swish-portal at (0°, 0°) -> PORTAL!
        if (this.beamLocked) {
          const distToPortal = angularDistance(0, 0, sp.yaw, sp.pitch);
          if (distToPortal <= PORTAL_RADIUS_DEG) {
            this.stagePhase = 'PORTAL';
            this.portalCharges += 1;
            this.releaseFrostBeam();
            this.frostRemaining = 0;
            this.screenShake = 0.65;

            if (this.stage < cfg.totalStages) {
              const completedStage = this.stage;
              const nextStage = this.stage + 1;

              for (let p = 0; p < 30; p++) {
                const ang = (p / 30) * Math.PI * 2;
                const spd = 30 + Math.random() * 55;
                this._spawnParticle({
                  yaw: 0,
                  pitch: 0,
                  vyaw: Math.cos(ang) * spd,
                  vpitch: Math.sin(ang) * spd * 0.75,
                  life: 0.55 + Math.random() * 0.4,
                  color: p % 2 === 0 ? '#34d399' : '#38bdf8',
                  size: 3 + Math.random() * 2.5,
                });
              }

              this._spawnStage(nextStage);
              events.push({
                type: 'stage_complete',
                completedStage,
                nextStage,
                totalStages: cfg.totalStages,
              });
            } else {
              this.status = 'victory';
              sp.state = 'captured';

              const confettiColors = ['#34d399', '#fde047', '#38bdf8', '#fb7185', '#f8fafc'];
              for (let p = 0; p < 60; p++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 20 + Math.random() * 70;
                this._spawnParticle({
                  yaw: 0,
                  pitch: 0,
                  vyaw: Math.cos(ang) * spd,
                  vpitch: Math.sin(ang) * spd * 0.75 + 10,
                  life: 1.2 + Math.random() * 1.1,
                  color: confettiColors[p % confettiColors.length],
                  size: 3 + Math.random() * 3.5,
                  gravity: -18,
                });
              }

              events.push({
                type: 'victory',
                stats: { ...this.stats },
                completedStage: this.stage,
                totalStages: cfg.totalStages,
              });
            }
          }
        }
      }
    } else {
      // HUNT phase: readable arcs with ~0.55s slow window between dashes
      this.stagePhase = 'HUNT';
      const recoveryRate = this.stage >= 3 ? 2.8 : 1.9;
      this.rowdiness = Math.min(100, this.rowdiness + recoveryRate * safeDt);

      if (this.frostRemaining > 0) {
        this.frostRemaining = Math.max(0, this.frostRemaining - safeDt * 0.55);
      }

      const rowdyFactor = 0.28 + (this.rowdiness / 100) * 0.92;
      const stageSpeedScale = this.stage === 1 ? 0.85 : this.stage === 2 ? 1.0 : 1.2;

      sp.state =
        this.rowdiness < FROST_UNLOCK_THRESHOLD
          ? 'frostable'
          : this.rowdiness < 65
          ? 'calming'
          : 'hyper';

      // Arc + 0.55s slow-down window cycle (2.3s total)
      this._huntCycleTimer = (this._huntCycleTimer + safeDt) % 2.3;
      this.huntSlowWindow = this._huntCycleTimer >= 1.75;
      const arcSpeedScale = this.huntSlowWindow ? 0.2 : 1.0;

      sp.wanderPhase += safeDt * (1.1 + (this.rowdiness / 100) * 1.5) * stageSpeedScale * arcSpeedScale;

      const baseYawSpeed = 40 * rowdyFactor * stageSpeedScale * arcSpeedScale;
      const wobble = sp.wobbleTimer > 0 ? Math.sin(sp.wobblePhase) * 14 : 0;
      const desiredVyaw = Math.sin(sp.wanderPhase) * baseYawSpeed + wobble;
      const desiredVpitch = Math.cos(sp.wanderPhase * 1.4) * (17 * rowdyFactor * arcSpeedScale) - sp.pitch * 0.45;

      // Gentle portal shyness
      let shyYaw = 0;
      const distPortal = angularDistance(0, 0, sp.yaw, sp.pitch);
      if (distPortal < PORTAL_RADIUS_DEG + 18) {
        const fromPortal = shortestAngleDiff(0, sp.yaw) || 1;
        shyYaw = Math.sign(fromPortal) * 22;
      }

      // Smooth spring-damped acceleration
      const springBlend = 1 - Math.exp(-safeDt * 4.2);
      sp.vyaw += (desiredVyaw + shyYaw - sp.vyaw) * springBlend;
      sp.vpitch += (desiredVpitch - sp.vpitch) * springBlend;

      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
      sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -28, 28);
    }

    // Spirit spark trail particles
    this._trailTimer -= safeDt;
    if (this._trailTimer <= 0) {
      this._trailTimer = sp.state === 'stealth' ? 0.14 : sp.state === 'hyper' ? 0.04 : 0.075;
      const trailColor =
        sp.state === 'stealth'
          ? 'rgba(186, 230, 253, 0.55)'
          : sp.state === 'towed' || sp.state === 'frostable'
          ? '#38bdf8'
          : sp.state === 'calming'
          ? '#fbbf24'
          : '#fb7185';
      this._spawnParticle({
        yaw: sp.yaw + (Math.random() - 0.5) * 2,
        pitch: sp.pitch + (Math.random() - 0.5) * 2,
        vyaw: -sp.vyaw * 0.1 + (Math.random() - 0.5) * 5,
        vpitch: -sp.vpitch * 0.1 + (Math.random() - 0.5) * 5,
        life: sp.state === 'stealth' ? 0.3 : 0.42 + Math.random() * 0.22,
        color: trailColor,
        size: sp.state === 'stealth' ? 1.8 : 2.2 + Math.random() * 2.0,
      });
    }

    return events;
  }

  _spawnParticle({ yaw, pitch, vyaw, vpitch, life, color, size, gravity = 0 }) {
    if (this.particles.length > 180) {
      this.particles.shift();
    }
    this.particles.push({
      yaw: wrapAngle360(yaw),
      pitch,
      vyaw,
      vpitch,
      life,
      maxLife: life,
      color,
      size,
      gravity,
    });
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vpitch += p.gravity * dt;
      p.yaw = wrapAngle360(p.yaw + p.vyaw * dt);
      p.pitch += p.vpitch * dt;
    }
  }

  getState() {
    return {
      status: this.status,
      stage: this.stage,
      stagePhase: this.stagePhase,
      totalStages: this.config.totalStages,
      portalCharges: this.portalCharges,
      rowdiness: this.rowdiness,
      frostRemaining: this.frostRemaining,
      frostMax: this.frostMax,
      frostRatio: this.frostMax > 0 ? clamp(this.frostRemaining / this.frostMax, 0, 1) : 0,
      stealthLockProgress: this.stealthLockProgress,
      stealthCalm: this.stealthCalm,
      stealthInRange: this.stealthInRange,
      huntSlowWindow: this.huntSlowWindow,
      canLockFrost: this.canLockFrost(),
      beamLocked: this.beamLocked,
      beamTension: this.beamTension,
      tensionZone: this.tensionZone,
      stretchDist: this.stretchDist,
      balanceOffset: this.balanceOffset,
      dartCooldown: this.dartCooldown,
      screenShake: this.screenShake,
      spirit: { ...this.spirit },
      darts: this.darts.map((d) => ({ ...d })),
      obstacles: this.obstacles.map((o) => ({ ...o })),
      particles: this.particles,
      stats: { ...this.stats },
      config: { ...this.config },
    };
  }
}
