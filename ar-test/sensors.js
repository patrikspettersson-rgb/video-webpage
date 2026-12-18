/**
 * SensorController — Camera (720p), iOS/Android gyroscope filtering,
 * angular speed measurement, recenter, and seamless 2D touch/pointer fallback.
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
    this.yaw = 0; // 0..360, trap sits at 0
    this.pitch = 0; // -35..+35
    this.angularSpeed = 0; // deg/s (smoothed)
    this.gyroSmoothing = 0.55; // 0.1..1.0 (controls 1€ minCutoff)
    this.deadzoneDeg = 0.3;

    this.hasGyro = false;
    this.hasCamera = false;
    this.gyroPermission = 'unknown'; // 'unknown' | 'granted' | 'denied' | 'unsupported'
    this.cameraError = null;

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

    // Camera stream & orientation listener bookkeeping
    this._stream = null;
    this._orientationBound = this._handleOrientation.bind(this);
    this._listeningOrientation = false;
    this._gyroCheckTimer = null;

    this._bindPanControls();
  }

  /**
   * Starts AR mode.
   * CRITICAL iOS RULE: DeviceOrientationEvent.requestPermission() MUST be invoked
   * synchronously inside the user's click handler before any unrelated await.
   */
  async startAR() {
    this.cameraError = null;

    // 1. Request iOS DeviceOrientation permission synchronously inside click gesture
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

    if (gyroPermPromise) {
      try {
        const res = await gyroPermPromise;
        this.gyroPermission = res === 'granted' ? 'granted' : 'denied';
      } catch {
        this.gyroPermission = 'denied';
      }
    }

    // 2. Request 720p rear camera (never 4K to avoid mobile overheating)
    const camOk = await this._startCamera();

    if (!camOk) {
      // Seamless silent fallback to 2D couch mode
      this.mode = '2d';
      this._stopOrientation();
      this.onModeChange({
        mode: '2d',
        reason: 'Kamera ej tillgänglig — växlade automatiskt till 2D-soffläge.',
      });
      return { mode: '2d', hasCamera: false, hasGyro: false };
    }

    this.mode = 'ar';
    this._yawOffset = null; // Auto-calibrate trap straight ahead on first gyro reading

    if (this.gyroPermission === 'granted') {
      this._startOrientation();
      // If no gyro reading arrives within 1.5s (e.g., desktop webcam), inform gently
      // while allowing touch/mouse drag over the live camera feed.
      clearTimeout(this._gyroCheckTimer);
      this._gyroCheckTimer = setTimeout(() => {
        if (this.mode === 'ar' && !this.hasGyro) {
          this.onModeChange({
            mode: 'ar',
            reason: 'Inget gyroskop hittades — svep med tummen för att styra vyn.',
          });
        }
      }, 1500);
    } else {
      this.hasGyro = false;
      this.onModeChange({
        mode: 'ar',
        reason: 'Gyroskop nekat — svep med tummen över kamerabilden.',
      });
    }

    this.onModeChange({ mode: 'ar' });
    return { mode: 'ar', hasCamera: true, hasGyro: this.hasGyro };
  }

  /**
   * Starts 2D couch mode cleanly (stops camera to save battery/heat).
   */
  start2D(reason = null) {
    clearTimeout(this._gyroCheckTimer);
    this._stopOrientation();
    this._stopCamera();
    this.mode = '2d';
    this._targetYaw = this.yaw;
    this._targetPitch = clamp(this.pitch, -35, 35);
    this.onModeChange({ mode: '2d', reason: reason || undefined });
  }

  setGyroSmoothing(val) {
    this.gyroSmoothing = clamp(Number(val) || 0.55, 0.1, 1.0);
  }

  /**
   * Sets current facing direction as 0° (Swish trap straight ahead).
   */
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

  /**
   * Call once per animation frame. Smooths sensor data with 1€ filter + deadzone and updates angularSpeed.
   * @param {number} dt Delta time in seconds
   */
  update(dt) {
    const safeDt = Math.max(0.001, Math.min(0.1, dt));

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

    // Small deadzone (~0.3°) to eliminate stationary sensor micro-jitter
    const dzYawDiff = shortestAngleDiff(this._dzYaw, this._targetYaw);
    const dzPitchDiff = this._targetPitch - this._dzPitch;
    if (Math.hypot(dzYawDiff, dzPitchDiff) >= this.deadzoneDeg) {
      this._dzYaw = this._targetYaw;
      this._dzPitch = this._targetPitch;
    }

    // 1€ adaptive filtering: higher gyroSmoothing -> lower minCutoff (calmer when still),
    // while beta keeps fast turns responsive without lag.
    const isArGyro = this.mode === 'ar' && this.hasGyro;
    const minCutoff = isArGyro
      ? 2.8 - this.gyroSmoothing * 2.15 // 0.65 .. 2.58 Hz
      : 4.5 - this.gyroSmoothing * 2.2; // crisp 2D touch/keyboard feel
    const beta = isArGyro ? 0.065 : 0.09;

    const unwrappedTargetYaw = this._unwrappedYaw + shortestAngleDiff(wrapAngle360(this._unwrappedYaw), this._dzYaw);
    this._unwrappedYaw = this._yawFilter.filter(unwrappedTargetYaw, safeDt, minCutoff, beta);
    this.yaw = wrapAngle360(this._unwrappedYaw);
    this.pitch = clamp(this._pitchFilter.filter(this._dzPitch, safeDt, minCutoff, beta), -35, 35);

    // Measure actual angular speed (deg/s) for Stealth calm-hand & Tow tension mechanics
    const stepYaw = shortestAngleDiff(this._prevYaw, this.yaw);
    const stepPitch = this.pitch - this._prevPitch;
    const instantSpeed = Math.hypot(stepYaw, stepPitch) / safeDt;

    // Fast rise, smooth decay so sudden flicks spike angularSpeed cleanly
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
      hasCamera: this.hasCamera,
      gyroPermission: this.gyroPermission,
      cameraError: this.cameraError,
      yaw: this.yaw,
      pitch: this.pitch,
      rawHeading: this.rawHeading,
      angularSpeed: this.angularSpeed,
    };
  }

  async _startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cameraError = 'Ingen kamerastöd i webbläsaren';
      this.hasCamera = false;
      return false;
    }

    this._stopCamera();

    try {
      // Strictly 720p rear camera to prevent thermal throttling & keep 60 FPS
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

  _handleOrientation(e) {
    // iOS Safari exposes webkitCompassHeading (0..360 clockwise).
    // Android / standard W3C uses alpha (counter-clockwise) -> 360 - alpha.
    let heading = null;
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
      heading = wrapAngle360(e.webkitCompassHeading);
    } else if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
      heading = wrapAngle360(360 - e.alpha);
    }

    if (heading === null) return;

    this.hasGyro = true;
    this.rawHeading = heading;

    // Auto-calibrate 0° straight ahead on first valid sensor event
    if (this._yawOffset === null) {
      this._yawOffset = heading;
    }

    this._targetYaw = wrapAngle360(heading - this._yawOffset);

    // Portrait upright phone has beta ~ 90° facing horizon; >90° tilts up, <90° tilts down
    if (typeof e.beta === 'number' && Number.isFinite(e.beta)) {
      const pitchDeg = clamp(e.beta - 90, -35, 35);
      this.rawPitch = pitchDeg;
      this._targetPitch = pitchDeg;
    }
  }

  _bindPanControls() {
    const el = this.panTargetEl;
    if (!el) return;

    el.addEventListener('pointerdown', (e) => {
      // Allow touch/mouse pan in 2D mode, or in AR mode when no gyroscope is present
      if (this.mode === 'ar' && this.hasGyro) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      this._isDragging = true;
      this._activePointerId = e.pointerId;
      this._lastPointerX = e.clientX;
      this._lastPointerY = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture not supported
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this._isDragging || e.pointerId !== this._activePointerId) return;
      if (this.mode === 'ar' && this.hasGyro) return;

      const dx = e.clientX - this._lastPointerX;
      const dy = e.clientY - this._lastPointerY;
      this._lastPointerX = e.clientX;
      this._lastPointerY = e.clientY;

      // Sensitivity calibrated to viewport width (~75° per full screen swipe)
      const degPerPx = 78 / Math.max(320, window.innerWidth);
      // Natural panorama drag: swiping thumb left rotates view right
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
    this._stopCamera();
  }
}
