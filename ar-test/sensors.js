/**
 * SensorController — 720p rear camera, 1€-filtered iOS/Android gyroscope,
 * DeviceMotionEvent pedometer (1.5–2.5 Hz vertical rhythm) + shake detector,
 * clean camera shutdown for Act 2, and seamless 2D touch/pointer fallback.
 */

export function wrapAngle360(deg) {
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDiff(fromDeg, toDeg) {
  let diff = ((toDeg - fromDeg + 180) % 360 + 360) % 360 - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * 1€ (One Euro) adaptive low-pass filter:
 * Suppresses micro-jitter when still/slow, follows fast turns with near-zero lag.
 */
class OneEuroFilter {
  constructor(minCutoff = 1.4, beta = 0.06, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this._xPrev = null;
    this._dxPrev = 0;
  }

  reset(value = 0) {
    this._xPrev = value;
    this._dxPrev = 0;
  }

  _alpha(dt, cutoff) {
    const tau = 1 / (2 * Math.PI * Math.max(0.01, cutoff));
    return 1 / (1 + tau / dt);
  }

  filter(x, dt, minCutoff = this.minCutoff, beta = this.beta) {
    if (this._xPrev === null) {
      this._xPrev = x;
      this._dxPrev = 0;
      return x;
    }
    const dx = (x - this._xPrev) / dt;
    const aD = this._alpha(dt, this.dCutoff);
    const edx = aD * dx + (1 - aD) * this._dxPrev;
    const cutoff = minCutoff + beta * Math.abs(edx);
    const aX = this._alpha(dt, cutoff);
    const xHat = aX * x + (1 - aX) * this._xPrev;
    this._xPrev = xHat;
    this._dxPrev = edx;
    return xHat;
  }
}

export class SensorController {
  /**
   * @param {object} options
   * @param {HTMLVideoElement} options.videoEl
   * @param {HTMLElement} options.panTargetEl
   * @param {(info: {mode: string, reason?: string}) => void} [options.onModeChange]
   */
  constructor({ videoEl, panTargetEl, onModeChange }) {
    this.videoEl = videoEl;
    this.panTargetEl = panTargetEl;
    this.onModeChange = onModeChange || (() => {});

    this.mode = '2d'; // 'ar' | '2d'
    this.yaw = 0; // 0..360
    this.pitch = 0; // -35..+35
    this.angularSpeed = 0; // deg/s (smoothed)
    this.gyroSmoothing = 0.55; // 1€ minCutoff control
    this.deadzoneDeg = 0.3;

    this.hasGyro = false;
    this.hasMotion = false;
    this.hasCamera = false;
    this.gyroPermission = 'unknown'; // 'unknown' | 'granted' | 'denied' | 'unsupported'
    this.motionPermission = 'unknown'; // 'unknown' | 'granted' | 'denied' | 'unsupported'
    this.cameraError = null;
    this.cameraStoppedForAct2 = false;

    // Pedometer & accelerometer state (DeviceMotionEvent)
    this.stepCount = 0;
    this.linearAccel = 0; // m/s² instant smoothed magnitude
    this.peakAccel = 0; // decaying peak m/s² for UI debug
    this.vertSignal = 0; // filtered vertical step signal (m/s²)
    this._pendingSteps = 0;
    this._frameMaxAccel = 0;

    this._gravity = null; // { x, y, z } low-pass gravity estimate
    this._vertFiltered = 0;
    this._stepArmed = false;
    this._stepPeakVal = 0;
    this._lastStepTs = 0;
    this._shakeSuppressUntil = 0;
    this.shakeLimitHint = 14; // synced from game config so violent shakes aren't counted as calm steps

    // Raw & calibration state for AR gyro
    this.rawHeading = 0;
    this.rawPitch = 0;
    this._yawOffset = null;
    this._targetYaw = 0;
    this._targetPitch = 0;
    this._dzYaw = 0;
    this._dzPitch = 0;

    // 1€ filters for unwrapped yaw and pitch
    this._yawFilter = new OneEuroFilter(1.5, 0.06, 1.0);
    this._pitchFilter = new OneEuroFilter(1.5, 0.06, 1.0);
    this._unwrappedYaw = 0;

    // Previous frame view for angular velocity
    this._prevYaw = 0;
    this._prevPitch = 0;

    // Pointer-pan state for 2D mode (and AR fallback if device lacks gyro)
    this._isDragging = false;
    this._activePointerId = null;
    this._lastPointerX = 0;
    this._lastPointerY = 0;
    this._keys = new Set();

    // Stream & listener bookkeeping
    this._stream = null;
    this._orientationBound = this._handleOrientation.bind(this);
    this._motionBound = this._handleMotion.bind(this);
    this._listeningOrientation = false;
    this._listeningMotion = false;
    this._gyroCheckTimer = null;

    this._bindPanControls();
  }

  /**
   * Starts AR mode (Act 1).
   * CRITICAL iOS RULE: Both DeviceOrientationEvent.requestPermission() and
   * DeviceMotionEvent.requestPermission() MUST be invoked synchronously inside
   * the user's start click handler before any await.
   */
  async startAR() {
    this.cameraError = null;
    this.cameraStoppedForAct2 = false;
    this._resetMotionTracking();

    // 1. Trigger both iOS permission requests synchronously while user activation is active
    let gyroPermPromise = null;
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      try {
        gyroPermPromise = DeviceOrientationEvent.requestPermission();
      } catch {
        this.gyroPermission = 'denied';
      }
    } else if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      this.gyroPermission = 'granted';
    } else {
      this.gyroPermission = 'unsupported';
    }

    let motionPermPromise = null;
    if (
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function'
    ) {
      try {
        motionPermPromise = DeviceMotionEvent.requestPermission();
      } catch {
        this.motionPermission = 'denied';
      }
    } else if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
      this.motionPermission = 'granted';
    } else {
      this.motionPermission = 'unsupported';
    }

    if (gyroPermPromise || motionPermPromise) {
      const [gyroRes, motionRes] = await Promise.allSettled([
        gyroPermPromise || Promise.resolve(this.gyroPermission),
        motionPermPromise || Promise.resolve(this.motionPermission),
      ]);
      if (gyroPermPromise) {
        this.gyroPermission =
          gyroRes.status === 'fulfilled' && gyroRes.value === 'granted' ? 'granted' : 'denied';
      }
      if (motionPermPromise) {
        this.motionPermission =
          motionRes.status === 'fulfilled' && motionRes.value === 'granted' ? 'granted' : 'denied';
      }
    }

    // 2. Request 720p rear camera (never 4K to avoid mobile overheating)
    const camOk = await this._startCamera();

    if (!camOk) {
      this.mode = '2d';
      this._stopOrientation();
      this._stopMotion();
      this.onModeChange({
        mode: '2d',
        reason: 'Kamera ej tillgänglig — växlade automatiskt till 2D-soffläge.',
      });
      return { mode: '2d', hasCamera: false, hasGyro: false, hasMotion: false };
    }

    this.mode = 'ar';
    this._yawOffset = null;

    if (this.motionPermission === 'granted') {
      this._startMotion();
    } else {
      this.hasMotion = false;
    }

    if (this.gyroPermission === 'granted') {
      this._startOrientation();
      clearTimeout(this._gyroCheckTimer);
      this._gyroCheckTimer = setTimeout(() => {
        if (this.mode === 'ar' && !this.hasGyro) {
          this.onModeChange({
            mode: 'ar',
            reason: 'Inget gyroskop hittades — svep med tummen och använd stegräknarknappen.',
          });
        }
      }, 1500);
    } else {
      this.hasGyro = false;
      this.onModeChange({
        mode: 'ar',
        reason: 'Rörelsesensor nekad — svep med tummen över kamerabilden.',
      });
    }

    this.onModeChange({ mode: 'ar' });
    return { mode: 'ar', hasCamera: true, hasGyro: this.hasGyro, hasMotion: this.hasMotion };
  }

  /**
   * Starts 2D couch mode cleanly (stops camera & motion sensors to save battery/heat).
   */
  start2D(reason = null) {
    clearTimeout(this._gyroCheckTimer);
    this._stopOrientation();
    this._stopMotion();
    this._stopCamera();
    this.cameraStoppedForAct2 = false;
    this._resetMotionTracking();
    this.mode = '2d';
    this._targetYaw = this.yaw;
    this._targetPitch = clamp(this.pitch, -35, 35);
    this.onModeChange({ mode: '2d', reason: reason || undefined });
  }

  /**
   * Cleanly shuts down the 720p camera stream and motion/orientation listeners when
   * entering Act 2 ("Jul-OS") so the phone stays cool while preserving the recorded AR/2D mode.
   */
  stopForAct2() {
    clearTimeout(this._gyroCheckTimer);
    this._stopOrientation();
    this._stopMotion();
    this._stopCamera();
    this.cameraStoppedForAct2 = true;
    this._pendingSteps = 0;
    this._frameMaxAccel = 0;
    if (this.videoEl) {
      this.videoEl.classList.remove('active');
    }
  }

  setShakeLimitHint(limit) {
    this.shakeLimitHint = clamp(Number(limit) || 14, 5, 40);
  }

  /**
   * Returns true when the manual "👣 Smyg ett steg" fallback button should be shown
   * (in 2D couch mode, or whenever DeviceMotion is unavailable/denied/silent).
   */
  needsManualStepButton() {
    return this.mode === '2d' || !this.hasMotion || this.motionPermission !== 'granted';
  }

  /**
   * Consumes pedometer steps and peak linear acceleration accumulated since previous frame.
   */
  consumeMotionFrame() {
    const out = {
      steps: this._pendingSteps,
      maxAccel: this._frameMaxAccel,
      linearAccel: this.linearAccel,
    };
    this._pendingSteps = 0;
    this._frameMaxAccel = 0;
    return out;
  }

  recenter() {
    if (this.mode === 'ar' && this.hasGyro) {
      this._yawOffset = this.rawHeading;
      this._targetYaw = 0;
      this.yaw = 0;
      this._prevYaw = 0;
    } else {
      this._targetYaw = 0;
      this._targetPitch = 0;
      this.yaw = 0;
      this.pitch = 0;
      this._prevYaw = 0;
      this._prevPitch = 0;
    }
    this._dzYaw = this._targetYaw;
    this._dzPitch = this._targetPitch;
    this._unwrappedYaw = 0;
    this._yawFilter.reset(0);
    this._pitchFilter.reset(this.pitch);
    this.angularSpeed = 0;
  }

  update(dt) {
    const safeDt = Math.max(0.001, Math.min(0.1, dt));

    // Decay accelerometer display meters smoothly when idle
    this.peakAccel = Math.max(0, this.peakAccel - safeDt * 5.5);
    this.linearAccel = Math.max(0, this.linearAccel - safeDt * 10);

    if (this.cameraStoppedForAct2) {
      this.angularSpeed = 0;
      return;
    }

    // Keyboard support for desktop testing in 2D (or no-gyro AR)
    if (this.mode === '2d' || !this.hasGyro) {
      const keySpeedYaw = 95;
      const keySpeedPitch = 55;
      if (this._keys.has('ArrowLeft') || this._keys.has('KeyA')) {
        this._targetYaw = wrapAngle360(this._targetYaw - keySpeedYaw * safeDt);
      }
      if (this._keys.has('ArrowRight') || this._keys.has('KeyD')) {
        this._targetYaw = wrapAngle360(this._targetYaw + keySpeedYaw * safeDt);
      }
      if (this._keys.has('ArrowUp') || this._keys.has('KeyW')) {
        this._targetPitch = clamp(this._targetPitch + keySpeedPitch * safeDt, -35, 35);
      }
      if (this._keys.has('ArrowDown') || this._keys.has('KeyS')) {
        this._targetPitch = clamp(this._targetPitch - keySpeedPitch * safeDt, -35, 35);
      }
    }

    // ~0.3° deadzone eliminates stationary sensor micro-jitter
    const dzYawDiff = shortestAngleDiff(this._dzYaw, this._targetYaw);
    const dzPitchDiff = this._targetPitch - this._dzPitch;
    if (Math.hypot(dzYawDiff, dzPitchDiff) >= this.deadzoneDeg) {
      this._dzYaw = this._targetYaw;
      this._dzPitch = this._targetPitch;
    }

    // 1€ adaptive low-pass filtering
    const isArGyro = this.mode === 'ar' && this.hasGyro;
    const minCutoff = isArGyro
      ? 2.8 - this.gyroSmoothing * 2.15
      : 4.5 - this.gyroSmoothing * 2.2;
    const beta = isArGyro ? 0.065 : 0.09;

    const unwrappedTargetYaw =
      this._unwrappedYaw + shortestAngleDiff(wrapAngle360(this._unwrappedYaw), this._dzYaw);
    this._unwrappedYaw = this._yawFilter.filter(unwrappedTargetYaw, safeDt, minCutoff, beta);
    this.yaw = wrapAngle360(this._unwrappedYaw);
    this.pitch = clamp(this._pitchFilter.filter(this._dzPitch, safeDt, minCutoff, beta), -35, 35);

    const stepYaw = shortestAngleDiff(this._prevYaw, this.yaw);
    const stepPitch = this.pitch - this._prevPitch;
    const instantSpeed = Math.hypot(stepYaw, stepPitch) / safeDt;

    const speedBlend = instantSpeed > this.angularSpeed ? 0.45 : 0.16;
    this.angularSpeed = this.angularSpeed + (instantSpeed - this.angularSpeed) * speedBlend;
    if (this.angularSpeed < 0.2) this.angularSpeed = 0;

    this._prevYaw = this.yaw;
    this._prevPitch = this.pitch;
  }

  getDebugInfo() {
    return {
      mode: this.mode,
      hasGyro: this.hasGyro,
      hasMotion: this.hasMotion,
      hasCamera: this.hasCamera,
      gyroPermission: this.gyroPermission,
      motionPermission: this.motionPermission,
      cameraStoppedForAct2: this.cameraStoppedForAct2,
      yaw: this.yaw,
      pitch: this.pitch,
      angularSpeed: this.angularSpeed,
      linearAccel: this.linearAccel,
      peakAccel: this.peakAccel,
      stepCount: this.stepCount,
    };
  }

  _resetMotionTracking() {
    this.stepCount = 0;
    this.linearAccel = 0;
    this.peakAccel = 0;
    this.vertSignal = 0;
    this._pendingSteps = 0;
    this._frameMaxAccel = 0;
    this._gravity = null;
    this._vertFiltered = 0;
    this._stepArmed = false;
    this._stepPeakVal = 0;
    this._lastStepTs = 0;
    this._shakeSuppressUntil = 0;
  }

  async _startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cameraError = 'Ingen kamerastöd i webbläsaren';
      this.hasCamera = false;
      return false;
    }

    this._stopCamera();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      this._stream = stream;
      if (this.videoEl) {
        this.videoEl.srcObject = stream;
        this.videoEl.setAttribute('playsinline', '');
        this.videoEl.muted = true;
        await this.videoEl.play().catch(() => {});
      }
      this.hasCamera = true;
      this.cameraError = null;
      return true;
    } catch (err) {
      this.hasCamera = false;
      this.cameraError = err?.name || 'Nekad';
      return false;
    }
  }

  _stopCamera() {
    if (this._stream) {
      for (const track of this._stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this._stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.hasCamera = false;
  }

  _startOrientation() {
    if (this._listeningOrientation) return;
    window.addEventListener('deviceorientation', this._orientationBound, true);
    this._listeningOrientation = true;
  }

  _stopOrientation() {
    if (!this._listeningOrientation) return;
    window.removeEventListener('deviceorientation', this._orientationBound, true);
    this._listeningOrientation = false;
  }

  _startMotion() {
    if (this._listeningMotion) return;
    window.addEventListener('devicemotion', this._motionBound, true);
    this._listeningMotion = true;
  }

  _stopMotion() {
    if (!this._listeningMotion) return;
    window.removeEventListener('devicemotion', this._motionBound, true);
    this._listeningMotion = false;
  }

  _handleOrientation(e) {
    let heading = null;
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
      heading = wrapAngle360(e.webkitCompassHeading);
    } else if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
      heading = wrapAngle360(360 - e.alpha);
    }

    if (heading === null) return;

    this.hasGyro = true;
    this.rawHeading = heading;

    if (this._yawOffset === null) {
      this._yawOffset = heading;
    }

    this._targetYaw = wrapAngle360(heading - this._yawOffset);

    if (typeof e.beta === 'number' && Number.isFinite(e.beta)) {
      const pitchDeg = clamp(e.beta - 90, -35, 35);
      this.rawPitch = pitchDeg;
      this._targetPitch = pitchDeg;
    }
  }

  /**
   * Processes DeviceMotionEvent to extract:
   * 1) Linear acceleration magnitude (for shake detection > shakeLimit)
   * 2) Vertical rhythmic footstep peaks around 1.5–2.5 Hz (period ~0.38s–0.95s)
   */
  _handleMotion(e) {
    const ag = e.accelerationIncludingGravity;
    const lin = e.acceleration;
    if (!ag && !lin) return;

    const axG = Number.isFinite(ag?.x) ? ag.x : 0;
    const ayG = Number.isFinite(ag?.y) ? ag.y : 0;
    const azG = Number.isFinite(ag?.z) ? ag.z : 0;
    const hasAg = ag && (axG !== 0 || ayG !== 0 || azG !== 0);

    if (!hasAg && !(lin && Number.isFinite(lin.x))) return;

    this.hasMotion = true;

    // Maintain low-pass gravity vector so we know the vertical axis in any phone grip
    if (hasAg) {
      if (!this._gravity) {
        this._gravity = { x: axG, y: ayG, z: azG };
      } else {
        const gAlpha = 0.9;
        this._gravity.x = gAlpha * this._gravity.x + (1 - gAlpha) * axG;
        this._gravity.y = gAlpha * this._gravity.y + (1 - gAlpha) * ayG;
        this._gravity.z = gAlpha * this._gravity.z + (1 - gAlpha) * azG;
      }
    }

    let lx = 0;
    let ly = 0;
    let lz = 0;
    if (lin && Number.isFinite(lin.x) && Number.isFinite(lin.y) && Number.isFinite(lin.z) &&
        (Math.abs(lin.x) + Math.abs(lin.y) + Math.abs(lin.z) > 0.001)) {
      lx = lin.x;
      ly = lin.y;
      lz = lin.z;
    } else if (this._gravity) {
      lx = axG - this._gravity.x;
      ly = ayG - this._gravity.y;
      lz = azG - this._gravity.z;
    }

    const mag = Math.hypot(lx, ly, lz);
    this.linearAccel = mag;
    if (mag > this.peakAccel) this.peakAccel = mag;
    if (mag > this._frameMaxAccel) this._frameMaxAccel = mag;

    const nowMs = performance.now();

    // Suppress false steps right during/after a violent shake
    if (mag >= this.shakeLimitHint) {
      this._shakeSuppressUntil = nowMs + 650;
      this._stepArmed = false;
      this._stepPeakVal = 0;
      return;
    }

    if (nowMs < this._shakeSuppressUntil) return;

    // Project linear acceleration along gravity vector for true vertical step bounce
    let vert = mag;
    if (this._gravity) {
      const gNorm = Math.hypot(this._gravity.x, this._gravity.y, this._gravity.z);
      if (gNorm > 2.0) {
        vert = (lx * this._gravity.x + ly * this._gravity.y + lz * this._gravity.z) / gNorm;
      }
    }

    // Light band smoothing tailored to 1.5–2.5 Hz walking cadence
    this._vertFiltered = this._vertFiltered * 0.62 + vert * 0.38;
    this.vertSignal = this._vertFiltered;

    const STEP_PEAK_MIN = 1.35; // m/s² upward crest
    const STEP_TROUGH_MAX = -0.35; // m/s² downward rebound confirms cyclic step
    const MIN_STEP_INTERVAL_MS = 360; // ~2.75 Hz upper cadence bound
    const MAX_STEP_INTERVAL_MS = 1250; // ~0.8 Hz slow sneak bound

    if (!this._stepArmed) {
      if (this._vertFiltered >= STEP_PEAK_MIN) {
        this._stepArmed = true;
        this._stepPeakVal = this._vertFiltered;
      }
    } else {
      if (this._vertFiltered > this._stepPeakVal) {
        this._stepPeakVal = this._vertFiltered;
      } else if (this._vertFiltered <= STEP_TROUGH_MAX) {
        const dtMs = nowMs - this._lastStepTs;
        if (this._lastStepTs === 0 || dtMs >= MIN_STEP_INTERVAL_MS) {
          if (this._lastStepTs === 0 || dtMs <= MAX_STEP_INTERVAL_MS || this._stepPeakVal >= 1.55) {
            this.stepCount += 1;
            this._pendingSteps += 1;
            this._lastStepTs = nowMs;
          }
        }
        this._stepArmed = false;
        this._stepPeakVal = 0;
      }
    }
  }

  _bindPanControls() {
    const el = this.panTargetEl;
    if (!el) return;

    el.addEventListener('pointerdown', (e) => {
      if (this.cameraStoppedForAct2) return;
      if (this.mode === 'ar' && this.hasGyro) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      this._isDragging = true;
      this._activePointerId = e.pointerId;
      this._lastPointerX = e.clientX;
      this._lastPointerY = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this._isDragging || e.pointerId !== this._activePointerId) return;
      if (this.cameraStoppedForAct2) return;
      if (this.mode === 'ar' && this.hasGyro) return;

      const dx = e.clientX - this._lastPointerX;
      const dy = e.clientY - this._lastPointerY;
      this._lastPointerX = e.clientX;
      this._lastPointerY = e.clientY;

      const degPerPx = 78 / Math.max(320, window.innerWidth);
      this._targetYaw = wrapAngle360(this._targetYaw - dx * degPerPx);
      this._targetPitch = clamp(this._targetPitch + dy * degPerPx * 0.72, -35, 35);
    });

    const endDrag = (e) => {
      if (e.pointerId !== this._activePointerId) return;
      this._isDragging = false;
      this._activePointerId = null;
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(e.code)) {
        this._keys.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => {
      this._keys.delete(e.code);
    });
  }

  destroy() {
    clearTimeout(this._gyroCheckTimer);
    this._stopOrientation();
    this._stopMotion();
    this._stopCamera();
  }
}
