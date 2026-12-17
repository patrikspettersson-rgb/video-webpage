/**
 * SpiritGame — Pure 360° game physics & state machine for "Ringa in Swish-anden".
 * Strictly decoupled from DOM, sensors, audio, and Canvas rendering so the engine
 * can later run authoritatively over WebSockets for multiplayer.
 */

export const DEFAULT_CONFIG = Object.freeze({
  totalPhases: 2,
  herdRadius: 42,
  panicSpeed: 115,
  maxSpeed: 48,
  trapRadius: 22,
  pullStrength: 26,
});

export const BARRIER_EXCLUSION_DEG = 14;
export const MAX_BARRIERS = 2;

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
    this._nextBarrierId = 1;
    this.reset('2d');
  }

  getConfig() {
    return { ...this.config };
  }

  setConfig(partial) {
    const next = { ...this.config };
    if (partial.totalPhases !== undefined) next.totalPhases = clamp(Math.round(Number(partial.totalPhases)), 1, 4);
    if (partial.herdRadius !== undefined) next.herdRadius = clamp(Number(partial.herdRadius), 20, 75);
    if (partial.panicSpeed !== undefined) next.panicSpeed = clamp(Number(partial.panicSpeed), 40, 260);
    if (partial.maxSpeed !== undefined) next.maxSpeed = clamp(Number(partial.maxSpeed), 18, 95);
    if (partial.trapRadius !== undefined) next.trapRadius = clamp(Number(partial.trapRadius), 10, 38);
    if (partial.pullStrength !== undefined) next.pullStrength = clamp(Number(partial.pullStrength), 10, 60);
    this.config = next;
    // Keep current phase within bounds if user lowers totalPhases live
    if (this.phase > this.config.totalPhases && this.status === 'playing') {
      this.phase = this.config.totalPhases;
    }
  }

  resetConfig() {
    this.config = { ...DEFAULT_CONFIG };
  }

  reset(initialMode = '2d') {
    this.status = 'idle'; // 'idle' | 'playing' | 'victory'
    this.phase = 1;
    this.captureProgress = 0; // 0..100
    this.beamLocked = false;
    this.beamTension = 0; // 0..1
    this.inTrapZone = false;
    this.screenShake = 0; // 0..1

    this.barriers = [];
    this.particles = [];

    this.spirit = {
      yaw: 105,
      pitch: 4,
      vyaw: 0,
      vpitch: 0,
      state: 'idle', // 'idle' | 'herded' | 'panic' | 'trapped' | 'capturing' | 'captured'
      panicTimer: 0,
      panicCooldown: 0,
      wanderPhase: Math.random() * Math.PI * 2,
      tugTimer: 0,
      tugYaw: 0,
      tugPitch: 0,
      scale: 1,
      statusFlash: 0,
    };

    this._modesSeen = new Set();
    if (initialMode) this._modesSeen.add(initialMode);

    this.stats = {
      elapsedSec: 0,
      barriersPlaced: 0,
      panicCount: 0,
      bounces: 0,
      modeLabel: initialMode === 'ar' ? 'AR' : '2D',
    };

    this._trailTimer = 0;
  }

  start(mode = '2d') {
    this.reset(mode);
    this.status = 'playing';
    this._spawnSpiritAwayFromTrap(90, 140);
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

  _spawnSpiritAwayFromTrap(minDeg = 95, maxDeg = 155) {
    const side = Math.random() < 0.5 ? 1 : -1;
    const dist = minDeg + Math.random() * (maxDeg - minDeg);
    this.spirit.yaw = wrapAngle360(side * dist);
    this.spirit.pitch = (Math.random() - 0.5) * 18;
    this.spirit.vyaw = -side * 10;
    this.spirit.vpitch = 0;
    this.spirit.state = 'idle';
    this.spirit.panicTimer = 0;
    this.spirit.scale = 1;
  }

  /**
   * Checks whether a barrier can be placed at the given yaw without blocking the trap opening (±14°).
   */
  canPlaceBarrierAt(yaw) {
    return Math.abs(shortestAngleDiff(0, wrapAngle360(yaw))) >= BARRIER_EXCLUSION_DEG;
  }

  /**
   * Places a movable light barrier at `yaw`. Max 2 barriers; a 3rd moves the oldest.
   */
  placeBarrier(yaw) {
    if (this.status !== 'playing') {
      return { ok: false, reason: 'not_playing' };
    }
    const normYaw = wrapAngle360(yaw);
    if (!this.canPlaceBarrierAt(normYaw)) {
      this.screenShake = Math.max(this.screenShake, 0.25);
      return { ok: false, reason: 'trap_blocked' };
    }

    let movedOldest = false;
    if (this.barriers.length >= MAX_BARRIERS) {
      this.barriers.shift();
      movedOldest = true;
    }

    const barrier = {
      id: this._nextBarrierId++,
      yaw: normYaw,
      hitFlash: 1.0,
      createdAt: this.stats.elapsedSec,
    };
    this.barriers.push(barrier);
    this.stats.barriersPlaced += 1;

    // Festive golden string-light sparkle burst along the new barrier
    for (let i = 0; i < 16; i++) {
      this._spawnParticle({
        yaw: normYaw + (Math.random() - 0.5) * 3,
        pitch: -30 + (i / 15) * 60 + (Math.random() - 0.5) * 3,
        vyaw: (Math.random() - 0.5) * 26,
        vpitch: (Math.random() - 0.5) * 16,
        life: 0.45 + Math.random() * 0.35,
        color: i % 2 === 0 ? '#fde047' : '#67e8f9',
        size: 2.5 + Math.random() * 2.5,
      });
    }

    return { ok: true, movedOldest, barrier };
  }

  /**
   * Advances simulation by `dt` seconds.
   * @param {number} dt
   * @param {{ aimYaw: number, aimPitch: number, angularSpeed: number, beamHeld: boolean }} input
   * @returns {Array<{type: string, [key: string]: any}>} Simulation events for audio/UI
   */
  update(dt, input) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    const events = [];

    // Update particles even on victory screen for confetti & trails
    this._updateParticles(safeDt);

    // Decay barrier hit flash & screen shake
    for (const b of this.barriers) {
      b.hitFlash = Math.max(0, b.hitFlash - safeDt * 2.4);
    }
    this.screenShake = Math.max(0, this.screenShake - safeDt * 2.6);

    if (this.status === 'victory') {
      // Gently suck captured spirit into trap core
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
    const beamHeld = Boolean(input.beamHeld);

    const sp = this.spirit;
    const cfg = this.config;
    const phaseBoost = 1 + (this.phase - 1) * 0.22; // Phase 2+ is ~22% quicker per phase
    const effectiveMaxSpeed = cfg.maxSpeed * phaseBoost;

    sp.panicCooldown = Math.max(0, sp.panicCooldown - safeDt);
    sp.statusFlash = Math.max(0, sp.statusFlash - safeDt * 2.0);
    sp.wanderPhase += safeDt * (1.35 + (this.phase - 1) * 0.35);

    const aimToSpiritYaw = shortestAngleDiff(aimYaw, sp.yaw);
    const aimToSpiritPitch = sp.pitch - aimPitch;
    const aimDist = Math.hypot(aimToSpiritYaw, aimToSpiritPitch);

    const distToTrapBefore = angularDistance(0, 0, sp.yaw, sp.pitch);
    const wasInTrap = this.inTrapZone;
    this.inTrapZone = distToTrapBefore <= cfg.trapRadius;

    if (!wasInTrap && this.inTrapZone && !this.beamLocked) {
      events.push({ type: 'trap_enter' });
    }

    // Engage proton beam lock if player holds button while spirit is inside trap zone
    if (beamHeld && !this.beamLocked && this.inTrapZone) {
      this.beamLocked = true;
      sp.panicTimer = 0;
      sp.tugTimer = 0.2;
      events.push({ type: 'beam_lock' });
    } else if (!beamHeld && this.beamLocked) {
      this.beamLocked = false;
      this.beamTension = 0;
    }

    const prevYaw = sp.yaw;

    // --------------------------------------------------------
    // BRANCH A: Active Proton Beam Tug-of-War
    // --------------------------------------------------------
    if (this.beamLocked && beamHeld) {
      sp.state = 'capturing';

      // Periodic directional tugs from the spirit trying to wrench free
      sp.tugTimer -= safeDt;
      if (sp.tugTimer <= 0) {
        sp.tugTimer = 0.55 + Math.random() * 0.5;
        const angle = Math.random() * Math.PI * 2;
        const tugMag = (26 + (this.phase - 1) * 10) * (0.8 + Math.random() * 0.4);
        sp.tugYaw = Math.cos(angle) * tugMag;
        sp.tugPitch = Math.sin(angle) * tugMag * 0.65;
      }

      const lockRadius = 26;
      const maxBreakRadius = 46;
      const toTrapYaw = shortestAngleDiff(sp.yaw, 0);
      const toTrapPitch = 0 - sp.pitch;

      if (aimDist <= lockRadius) {
        const lockQuality = clamp(1 - (aimDist / lockRadius) * 0.42, 0.58, 1.0);
        this.captureProgress = Math.min(100, this.captureProgress + cfg.pullStrength * lockQuality * safeDt);
        this.beamTension = clamp(0.28 + (aimDist / lockRadius) * 0.52, 0.28, 0.85);
        this.screenShake = Math.max(this.screenShake, 0.16 + this.beamTension * 0.36);

        // Beam tethers spirit toward trap center while it fights back
        const pullForce = 2.6;
        sp.vyaw += (sp.tugYaw * 2.1 + toTrapYaw * pullForce - sp.vyaw * 3.4) * safeDt;
        sp.vpitch += (sp.tugPitch * 2.1 + toTrapPitch * pullForce - sp.vpitch * 3.4) * safeDt;
      } else if (aimDist <= maxBreakRadius) {
        // Off-target strain: beam sputters & progress slowly slips
        this.captureProgress = Math.max(0, this.captureProgress - 11 * safeDt);
        this.beamTension = 1.0;
        this.screenShake = Math.max(this.screenShake, 0.68);
        sp.vyaw += (sp.tugYaw * 2.8 - sp.vyaw * 2.2) * safeDt;
        sp.vpitch += (sp.tugPitch * 2.8 - sp.vpitch * 2.2) * safeDt;
      } else {
        // Aim drifted way too far — proton beam breaks
        this.beamLocked = false;
        this.beamTension = 0;
        sp.state = 'idle';
        events.push({ type: 'beam_break' });
      }

      // Clamp tug velocity so spirit stays energetic but trackable
      const vMag = Math.hypot(sp.vyaw, sp.vpitch);
      const maxTugSpeed = effectiveMaxSpeed * 0.92;
      if (vMag > maxTugSpeed) {
        sp.vyaw = (sp.vyaw / vMag) * maxTugSpeed;
        sp.vpitch = (sp.vpitch / vMag) * maxTugSpeed;
      }

      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
      sp.pitch = clamp(sp.pitch + sp.vpitch * safeDt, -30, 30);

      // Keep tethered within extended trap leash during capture; if yanked too far, break
      const distAfter = angularDistance(0, 0, sp.yaw, sp.pitch);
      if (distAfter > cfg.trapRadius * 1.95 && this.beamLocked) {
        this.beamLocked = false;
        this.beamTension = 0;
        events.push({ type: 'beam_break' });
      }

      // Crackling proton sparks around spirit
      if (Math.random() < 0.65) {
        this._spawnParticle({
          yaw: sp.yaw + (Math.random() - 0.5) * 4,
          pitch: sp.pitch + (Math.random() - 0.5) * 4,
          vyaw: (Math.random() - 0.5) * 55,
          vpitch: (Math.random() - 0.5) * 45,
          life: 0.25 + Math.random() * 0.2,
          color: Math.random() < 0.5 ? '#fde047' : '#34d399',
          size: 2.2 + Math.random() * 2.4,
        });
      }

      // Check 100% completion of current phase!
      if (this.captureProgress >= 100) {
        if (this.phase < cfg.totalPhases) {
          this.phase += 1;
          this.captureProgress = 0;
          this.beamLocked = false;
          this.beamTension = 0;
          this.screenShake = 0.95;

          // Burst of breakout sparks at trap
          for (let i = 0; i < 28; i++) {
            const ang = (i / 28) * Math.PI * 2;
            const spd = 35 + Math.random() * 55;
            this._spawnParticle({
              yaw: sp.yaw,
              pitch: sp.pitch,
              vyaw: Math.cos(ang) * spd,
              vpitch: Math.sin(ang) * spd * 0.7,
              life: 0.5 + Math.random() * 0.4,
              color: i % 2 === 0 ? '#fb7185' : '#fde047',
              size: 3 + Math.random() * 2.5,
            });
          }

          // Spirit escapes out into the 360° room for the next phase!
          const escapeSide = Math.random() < 0.5 ? 1 : -1;
          sp.vyaw = escapeSide * effectiveMaxSpeed * 2.1;
          sp.vpitch = (Math.random() - 0.5) * 28;
          sp.panicTimer = 1.15;
          sp.panicCooldown = 1.5;
          sp.state = 'panic';
          sp.statusFlash = 1.0;

          events.push({
            type: 'phase_breakout',
            phase: this.phase,
            totalPhases: cfg.totalPhases,
          });
        } else {
          // VICTORY!
          this.captureProgress = 100;
          this.beamLocked = false;
          this.beamTension = 0;
          this.status = 'victory';
          sp.state = 'captured';
          this.screenShake = 0.65;

          // Festive victory confetti burst around the trap
          const confettiColors = ['#34d399', '#fde047', '#38bdf8', '#fb7185', '#f8fafc'];
          for (let i = 0; i < 55; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 18 + Math.random() * 68;
            this._spawnParticle({
              yaw: sp.yaw,
              pitch: sp.pitch,
              vyaw: Math.cos(ang) * spd,
              vpitch: Math.sin(ang) * spd * 0.75 + 10,
              life: 1.1 + Math.random() * 1.1,
              color: confettiColors[i % confettiColors.length],
              size: 3 + Math.random() * 3.5,
              gravity: -18,
            });
          }

          events.push({ type: 'victory', stats: { ...this.stats } });
        }
      }
    } else {
      // --------------------------------------------------------
      // BRANCH B: Free-roaming / Herding / Panic / Barrier Bounce
      // --------------------------------------------------------
      // Gentle decay of partial capture progress when beam isn't held
      if (this.captureProgress > 0) {
        this.captureProgress = Math.max(0, this.captureProgress - 14 * safeDt);
      }

      const panicRadius = Math.min(26, cfg.herdRadius * 0.62);

      // Check for PANIC trigger (sweeping too fast directly near the spirit)
      if (
        sp.panicTimer <= 0 &&
        sp.panicCooldown <= 0 &&
        aimDist < panicRadius &&
        angularSpeed >= cfg.panicSpeed
      ) {
        sp.panicTimer = 1.2;
        sp.panicCooldown = 1.65;
        sp.state = 'panic';
        sp.statusFlash = 1.0;
        this.stats.panicCount += 1;
        this.screenShake = Math.max(this.screenShake, 0.55);

        // Dart rapidly away from aim vector with slight cheeky offset
        let dirYaw = aimToSpiritYaw;
        let dirPitch = aimToSpiritPitch;
        const mag = Math.hypot(dirYaw, dirPitch);
        if (mag < 1) {
          const randAng = Math.random() * Math.PI * 2;
          dirYaw = Math.cos(randAng);
          dirPitch = Math.sin(randAng);
        } else {
          dirYaw /= mag;
          dirPitch /= mag;
        }

        const juke = (Math.random() - 0.5) * 0.65;
        const cosJ = Math.cos(juke);
        const sinJ = Math.sin(juke);
        const burstYaw = dirYaw * cosJ - dirPitch * sinJ;
        const burstPitch = dirYaw * sinJ + dirPitch * cosJ;

        const panicBurstSpeed = effectiveMaxSpeed * 1.95;
        sp.vyaw = burstYaw * panicBurstSpeed;
        sp.vpitch = clamp(burstPitch * panicBurstSpeed * 0.55, -36, 36);

        for (let i = 0; i < 14; i++) {
          this._spawnParticle({
            yaw: sp.yaw,
            pitch: sp.pitch,
            vyaw: (Math.random() - 0.5) * 65,
            vpitch: (Math.random() - 0.5) * 45,
            life: 0.35 + Math.random() * 0.25,
            color: '#fb7185',
            size: 2.5 + Math.random() * 2.5,
          });
        }

        events.push({ type: 'panic' });
      }

      if (sp.panicTimer > 0) {
        // Panicking — fast darting with mild damping
        sp.panicTimer = Math.max(0, sp.panicTimer - safeDt);
        sp.state = 'panic';
        sp.vyaw *= Math.exp(-safeDt * 1.35);
        sp.vpitch *= Math.exp(-safeDt * 1.8);
        // Gentle pull back toward comfortable pitch band
        sp.vpitch += -sp.pitch * 0.7 * safeDt;
      } else if (aimDist < cfg.herdRadius) {
        // Calm herding — smooth, predictable push away from reticle!
        sp.state = this.inTrapZone ? 'trapped' : 'herded';

        let awayYaw = aimToSpiritYaw;
        let awayPitch = aimToSpiritPitch;
        const mag = Math.hypot(awayYaw, awayPitch);
        if (mag < 0.8) {
          awayYaw = sp.vyaw >= 0 ? 1 : -1;
          awayPitch = 0;
        } else {
          awayYaw /= mag;
          awayPitch /= mag;
        }

        const proximityFactor = clamp(1 - aimDist / cfg.herdRadius, 0.18, 1.0);
        const targetSpeed = effectiveMaxSpeed * (0.45 + proximityFactor * 0.58);
        const desiredVyaw = awayYaw * targetSpeed;
        // Blend subtle vertical centering toward horizon (pitch 0) so herding into the trap feels intuitive
        const desiredVpitch = awayPitch * targetSpeed * 0.55 - sp.pitch * 0.45;

        const blend = 1 - Math.exp(-safeDt * 6.5);
        sp.vyaw += (desiredVyaw - sp.vyaw) * blend;
        sp.vpitch += (desiredVpitch - sp.vpitch) * blend;
      } else {
        // Idle wandering
        sp.state = this.inTrapZone ? 'trapped' : 'idle';
        const wanderVyaw = Math.sin(sp.wanderPhase) * (effectiveMaxSpeed * 0.24);
        const wanderVpitch = Math.cos(sp.wanderPhase * 1.37) * 9 - sp.pitch * 0.35;

        // Slight trap shyness when wandering near the trap un-herded
        let shyYaw = 0;
        let shyPitch = 0;
        const trapDist = angularDistance(0, 0, sp.yaw, sp.pitch);
        if (trapDist > cfg.trapRadius * 0.65 && trapDist < cfg.trapRadius + 16) {
          const fromTrapYaw = shortestAngleDiff(0, sp.yaw);
          const fromTrapPitch = sp.pitch;
          const m = Math.max(1, Math.hypot(fromTrapYaw, fromTrapPitch));
          shyYaw = (fromTrapYaw / m) * 14;
          shyPitch = (fromTrapPitch / m) * 8;
        }

        const blend = 1 - Math.exp(-safeDt * 2.5);
        sp.vyaw += (wanderVyaw + shyYaw - sp.vyaw) * blend;
        sp.vpitch += (wanderVpitch + shyPitch - sp.vpitch) * blend;
      }

      // Gentle magnetic damping inside trap zone so player gets a fair moment to press Proton Beam
      if (this.inTrapZone && sp.panicTimer <= 0) {
        sp.vyaw *= Math.exp(-safeDt * 1.6);
        sp.vpitch *= Math.exp(-safeDt * 1.6);
      }

      // Integrate position
      sp.yaw = wrapAngle360(sp.yaw + sp.vyaw * safeDt);
      sp.pitch += sp.vpitch * safeDt;

      // Soft bounce on vertical pitch limits (-32°..+32°)
      if (sp.pitch > 32) {
        sp.pitch = 32;
        sp.vpitch = -Math.abs(sp.vpitch) * 0.7;
      } else if (sp.pitch < -32) {
        sp.pitch = -32;
        sp.vpitch = Math.abs(sp.vpitch) * 0.7;
      }

      // Check collisions against placed light barriers
      const bounceEvent = this._resolveBarrierCollisions(prevYaw);
      if (bounceEvent) {
        events.push(bounceEvent);
      }
    }

    // Update trap zone state after movement
    const distToTrapAfter = angularDistance(0, 0, sp.yaw, sp.pitch);
    this.inTrapZone = distToTrapAfter <= cfg.trapRadius;
    if (this.inTrapZone && sp.state !== 'capturing' && sp.state !== 'panic') {
      sp.state = 'trapped';
    }

    // Spawn gentle spirit trail particles
    this._trailTimer -= safeDt;
    if (this._trailTimer <= 0) {
      this._trailTimer = sp.state === 'panic' ? 0.03 : 0.065;
      const trailColor =
        sp.state === 'panic'
          ? '#fb7185'
          : sp.state === 'trapped' || sp.state === 'capturing'
          ? '#34d399'
          : sp.state === 'herded'
          ? '#fbbf24'
          : '#38bdf8';
      this._spawnParticle({
        yaw: sp.yaw + (Math.random() - 0.5) * 2.2,
        pitch: sp.pitch + (Math.random() - 0.5) * 2.2,
        vyaw: -sp.vyaw * 0.12 + (Math.random() - 0.5) * 6,
        vpitch: -sp.vpitch * 0.12 + (Math.random() - 0.5) * 6,
        life: 0.35 + Math.random() * 0.25,
        color: trailColor,
        size: 2.0 + Math.random() * 2.2,
      });
    }

    return events;
  }

  _resolveBarrierCollisions(prevYaw) {
    const sp = this.spirit;
    const barrierHalfThickness = 3.6;

    for (const barrier of this.barriers) {
      const dPrev = shortestAngleDiff(barrier.yaw, prevYaw);
      const dCurr = shortestAngleDiff(barrier.yaw, sp.yaw);

      // Ignore barriers far away on opposite side of sphere
      if (Math.abs(dPrev) > 45 && Math.abs(dCurr) > 45) continue;

      const crossed = dPrev * dCurr <= 0 && Math.abs(dPrev - dCurr) < 40;
      const grazingInward = Math.abs(dCurr) < barrierHalfThickness && dCurr * sp.vyaw < 0;

      if (crossed || grazingInward) {
        const bounceSide = dPrev >= 0 ? 1 : -1;
        sp.yaw = wrapAngle360(barrier.yaw + bounceSide * (barrierHalfThickness + 0.6));

        const minBounce = 26;
        const nextSpeed = Math.max(minBounce, Math.abs(sp.vyaw) * 0.92);
        sp.vyaw = bounceSide * nextSpeed;

        // Slight inward pitch leveling on bounce to make funneling toward trap feel crisp
        sp.vpitch *= 0.85;
        barrier.hitFlash = 1.0;
        this.stats.bounces += 1;
        this.screenShake = Math.max(this.screenShake, 0.22);

        for (let i = 0; i < 12; i++) {
          this._spawnParticle({
            yaw: barrier.yaw + bounceSide * 1.5,
            pitch: sp.pitch + (Math.random() - 0.5) * 6,
            vyaw: bounceSide * (18 + Math.random() * 38),
            vpitch: (Math.random() - 0.5) * 42,
            life: 0.32 + Math.random() * 0.25,
            color: i % 2 === 0 ? '#fde047' : '#ffffff',
            size: 2.4 + Math.random() * 2.2,
          });
        }

        return { type: 'barrier_bounce', barrierId: barrier.id };
      }
    }
    return null;
  }

  _spawnParticle({ yaw, pitch, vyaw, vpitch, life, color, size, gravity = 0 }) {
    if (this.particles.length > 160) {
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

  /**
   * Returns a read-only snapshot suitable for rendering or network sync.
   */
  getState() {
    return {
      status: this.status,
      phase: this.phase,
      totalPhases: this.config.totalPhases,
      captureProgress: this.captureProgress,
      beamLocked: this.beamLocked,
      beamTension: this.beamTension,
      inTrapZone: this.inTrapZone,
      screenShake: this.screenShake,
      spirit: { ...this.spirit },
      barriers: this.barriers.map((b) => ({ ...b })),
      particles: this.particles,
      stats: { ...this.stats },
      config: { ...this.config },
    };
  }
}
