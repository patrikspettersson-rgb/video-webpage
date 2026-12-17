/**
 * SpiritGame — Pure 360° game physics & state machine for "Ringa in Swish-anden" (Fas 1).
 * Mechanics: Glöggpilar (calm rowdiness), Rimfroststråle (elastic tow),
 * Värmehinder (heat obstacles that melt frost), and 3-stage Swish-portal at yaw = 0°.
 * Strictly decoupled from DOM, sensors, audio, and Canvas rendering.
 */

export const DEFAULT_CONFIG = Object.freeze({
  totalStages: 3,
  dartSpeed: 4.0,      // 1/s -> 0.25s flight time at 4.0
  calmPerHit: 32,      // % rowdiness reduced per glöggpil hit
  frostDuration: 14,   // seconds before frost bubble thaws
  towElasticity: 22,   // max elastic stretch in degrees before high tension/snap
  obstacleCount: 5,    // heat obstacles between spirit and portal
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
    if (partial.dartSpeed !== undefined) next.dartSpeed = clamp(Number(partial.dartSpeed), 2.0, 8.0);
    if (partial.calmPerHit !== undefined) next.calmPerHit = clamp(Number(partial.calmPerHit), 15, 50);
    if (partial.frostDuration !== undefined) next.frostDuration = clamp(Number(partial.frostDuration), 6, 25);
    if (partial.towElasticity !== undefined) next.towElasticity = clamp(Number(partial.towElasticity), 10, 40);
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
    this.portalCharges = 0; // 0..totalStages
    this.rowdiness = 100; // 0..100%
    this.frostRemaining = 0; // seconds remaining
    this.frostMax = this.config.frostDuration;
    this.beamLocked = false;
    this.beamTension = 0; // 0..1
    this.overstrainTimer = 0;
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
      state: 'hyper', // 'hyper' | 'calming' | 'frostable' | 'towed' | 'captured'
      wanderPhase: Math.random() * Math.PI * 2,
      wobblePhase: 0,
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
    this.rowdiness = 100;
    this.frostRemaining = 0;
    this.beamLocked = false;
    this.beamTension = 0;
    this.overstrainTimer = 0;
    this.darts = [];

    // Spawn spirit 95°–140° away from portal (0°)
    const side = Math.random() < 0.5 ? 1 : -1;
    const dist = 95 + Math.random() * 45;
    this.spirit.yaw = wrapAngle360(side * dist);
    this.spirit.pitch = (Math.random() - 0.5) * 18;
    this.spirit.vyaw = -side * 12;
    this.spirit.vpitch = 0;
    this.spirit.state = 'hyper';
    this.spirit.scale = 1;
    this.spirit.hitFlash = 0;

    this._spawnObstaclesForStage(stageNum, side);
  }

  _spawnObstaclesForStage(stageNum, preferredSide = null) {
    const count = this.config.obstacleCount;
    const side = preferredSide || (shortestAngleDiff(0, this.spirit.yaw) >= 0 ? 1 : -1);
    const obstacles = [];

    // Place heat obstacles in a slalom corridor between portal (0°) and spirit (~110°)
    // Keep |yaw| >= 22° so the portal opening itself is clear.
    const minYaw = 24;
    const maxYaw = 105;
    const isTighter = stageNum >= 3;

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      // Alternate slightly around the slalom path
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
    return this.status === 'playing' && this.rowdiness < FROST_UNLOCK_THRESHOLD;
  }

  /**
   * Fires a Glöggpil projectile toward (aimYaw, aimPitch) with ~0.25s flight time.
   */
  fireDart(aimYaw, aimPitch) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    if (this.dartCooldown > 0) return { ok: false, reason: 'cooldown' };

    this.dartCooldown = DART_COOLDOWN_SEC;
    this.stats.dartsFired += 1;

    this.darts.push({
      id: this._nextId++,
      targetYaw: wrapAngle360(aimYaw),
      targetPitch: clamp(aimPitch, -35, 35),
      progress: 0, // 0..1
      hitChecked: false,
    });

    return { ok: true };
  }

  /**
   * Attempts to engage Rimfroststråle lock (used by 2D toggle and AR hold).
   */
  engageFrostBeam() {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    if (this.rowdiness >= FROST_UNLOCK_THRESHOLD && this.frostRemaining <= 0) {
      return { ok: false, reason: 'too_rowdy' };
    }
    if (!this.beamLocked) {
      this.beamLocked = true;
      this.overstrainTimer = 0;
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
      this.overstrainTimer = 0;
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
    this.screenShake = Math.max(0, this.screenShake - safeDt * 2.5);
    this.dartCooldown = Math.max(0, this.dartCooldown - safeDt);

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

    const sp = this.spirit;
    const cfg = this.config;

    sp.hitFlash = Math.max(0, sp.hitFlash - safeDt * 3.0);
    sp.wobblePhase += safeDt * 7.5;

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
          this.screenShake = Math.max(this.screenShake, 0.22);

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

    // 4. Spirit movement & Frost Bubble logic
    if (this.beamLocked) {
      sp.state = 'towed';
      this.frostRemaining = Math.max(0, this.frostRemaining - safeDt);

      // Elastic tether toward player's aim
      const toAimYaw = shortestAngleDiff(sp.yaw, aimYaw);
      const toAimPitch = aimPitch - sp.pitch;
      const stretchDist = Math.hypot(toAimYaw, toAimPitch);

      // Tension increases with stretch distance and rapid flicks
      const stretchRatio = stretchDist / Math.max(8, cfg.towElasticity);
      const speedStrain = Math.max(0, (angularSpeed - 140) / 160);
      this.beamTension = clamp(stretchRatio * 0.72 + speedStrain * 0.45, 0, 1);

      if (this.beamTension >= 0.96 || stretchDist > cfg.towElasticity * 1.65) {
        this.overstrainTimer += safeDt;
      } else {
        this.overstrainTimer = Math.max(0, this.overstrainTimer - safeDt * 2.0);
      }

      // Snap if yanked too hard/fast for > 0.22s
      if (this.overstrainTimer > 0.22) {
        this.releaseFrostBeam();
        this.screenShake = Math.max(this.screenShake, 0.45);
        events.push({ type: 'beam_snap' });
      } else if (this.frostRemaining <= 0) {
        // Frost bubble melted naturally -> spirit stays nearby, rowdiness rises slightly
        this.releaseFrostBeam();
        this.rowdiness = Math.max(this.rowdiness, 45);
        events.push({ type: 'frost_melted_time' });
      } else {
        // Smooth elastic spring pulling spirit toward reticle
        const springK = 5.4;
        const damping = 4.2;
        sp.vyaw += (toAimYaw * springK - sp.vyaw * damping) * safeDt;
        sp.vpitch += (toAimPitch * springK - sp.vpitch * damping) * safeDt;

        sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
        sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -32, 32);

        // Icy frost particles
        if (Math.random() < 0.45) {
          this._spawnParticle({
            yaw: sp.yaw + (Math.random() - 0.5) * 4,
            pitch: sp.pitch + (Math.random() - 0.5) * 4,
            vyaw: (Math.random() - 0.5) * 20,
            vpitch: -8 - Math.random() * 14,
            life: 0.35 + Math.random() * 0.25,
            color: Math.random() < 0.5 ? '#bae6fd' : '#38bdf8',
            size: 2.2 + Math.random() * 2,
          });
        }

        // Check collision with Värmehinder!
        for (const obs of this.obstacles) {
          const dObs = angularDistance(sp.yaw, sp.pitch, obs.yaw, obs.pitch);
          if (dObs < obs.radius + 3.5) {
            obs.meltFlash = 1.0;
            this.stats.meltCount += 1;
            this.releaseFrostBeam();
            this.frostRemaining = 0;
            this.rowdiness = Math.max(this.rowdiness, 52);
            this.screenShake = Math.max(this.screenShake, 0.72);

            // Hop aside a short distance from the obstacle
            const awayYaw = shortestAngleDiff(obs.yaw, sp.yaw) || (Math.random() < 0.5 ? 1 : -1);
            const awayPitch = (sp.pitch - obs.pitch) || (Math.random() < 0.5 ? 1 : -1);
            const mag = Math.max(1, Math.hypot(awayYaw, awayPitch));
            sp.yaw = wrapAngle360(sp.yaw + (awayYaw / mag) * 16);
            sp.pitch = clamp(sp.pitch + (awayPitch / mag) * 12, -28, 28);
            sp.vyaw = (awayYaw / mag) * 26;
            sp.vpitch = (awayPitch / mag) * 18;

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

        // Check if dragged into Swish-portal at (0°, 0°)!
        if (this.beamLocked) {
          const distToPortal = angularDistance(0, 0, sp.yaw, sp.pitch);
          if (distToPortal <= PORTAL_RADIUS_DEG) {
            this.portalCharges += 1;
            this.releaseFrostBeam();
            this.frostRemaining = 0;
            this.screenShake = 0.85;

            if (this.stage < cfg.totalStages) {
              const completedStage = this.stage;
              const nextStage = this.stage + 1;

              // Portal charge burst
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
              // VICTORY (3/3)!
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
      // Free-roaming spirit: speed & energy depend on rowdiness (0..100%) and stage
      // Very slow recovery when left alone
      const recoveryRate = this.stage >= 3 ? 3.2 : 2.2;
      this.rowdiness = Math.min(100, this.rowdiness + recoveryRate * safeDt);

      // Decay frost bubble slowly if unlocked/untethered
      if (this.frostRemaining > 0) {
        this.frostRemaining = Math.max(0, this.frostRemaining - safeDt * 0.55);
      }

      const rowdyFactor = 0.25 + (this.rowdiness / 100) * 0.95; // sluggish when <30%, hyper at 100%
      const stageSpeedScale = this.stage === 1 ? 0.85 : this.stage === 2 ? 1.0 : 1.22;

      sp.state =
        this.rowdiness < FROST_UNLOCK_THRESHOLD
          ? 'frostable'
          : this.rowdiness < 65
          ? 'calming'
          : 'hyper';

      sp.wanderPhase += safeDt * (1.2 + (this.rowdiness / 100) * 1.8) * stageSpeedScale;

      const baseYawSpeed = 42 * rowdyFactor * stageSpeedScale;
      const wobble = this.rowdiness < 50 ? Math.sin(sp.wobblePhase) * 9 : 0;
      const desiredVyaw = Math.sin(sp.wanderPhase) * baseYawSpeed + wobble;
      const desiredVpitch = Math.cos(sp.wanderPhase * 1.43) * (18 * rowdyFactor) - sp.pitch * 0.4;

      // Slight portal shyness when free-roaming so it doesn't wander into 0° by accident
      let shyYaw = 0;
      const distPortal = angularDistance(0, 0, sp.yaw, sp.pitch);
      if (distPortal < PORTAL_RADIUS_DEG + 18) {
        const fromPortal = shortestAngleDiff(0, sp.yaw) || 1;
        shyYaw = Math.sign(fromPortal) * 24;
      }

      const blend = 1 - Math.exp(-safeDt * 3.2);
      sp.vyaw += (desiredVyaw + shyYaw - sp.vyaw) * blend;
      sp.vpitch += (desiredVpitch - sp.vpitch) * blend;

      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
      sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -28, 28);
    }

    // Spirit trail particles
    this._trailTimer -= safeDt;
    if (this._trailTimer <= 0) {
      this._trailTimer = sp.state === 'hyper' ? 0.045 : 0.08;
      const trailColor =
        sp.state === 'towed' || sp.state === 'frostable'
          ? '#38bdf8'
          : sp.state === 'calming'
          ? '#fbbf24'
          : '#fb7185';
      this._spawnParticle({
        yaw: sp.yaw + (Math.random() - 0.5) * 2,
        pitch: sp.pitch + (Math.random() - 0.5) * 2,
        vyaw: -sp.vyaw * 0.12 + (Math.random() - 0.5) * 5,
        vpitch: -sp.vpitch * 0.12 + (Math.random() - 0.5) * 5,
        life: 0.35 + Math.random() * 0.25,
        color: trailColor,
        size: 2.0 + Math.random() * 2.0,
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
      totalStages: this.config.totalStages,
      portalCharges: this.portalCharges,
      rowdiness: this.rowdiness,
      frostRemaining: this.frostRemaining,
      frostMax: this.frostMax,
      frostRatio: this.frostMax > 0 ? clamp(this.frostRemaining / this.frostMax, 0, 1) : 0,
      canLockFrost: this.canLockFrost(),
      beamLocked: this.beamLocked,
      beamTension: this.beamTension,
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
