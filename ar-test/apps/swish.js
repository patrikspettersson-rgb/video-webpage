/**
 * ar-test/apps/swish.js — "Swish-final" (Jul-OS modular app #4).
 *
 * Unlocks when Bilder, Meddelanden, and Inställningar are cleared and rowdiness === 0%.
 * Cornered Swish-ande has nowhere left to flee; player opens Swish and lands the final
 * hit/lock -> green Swish vortex + confetti -> Victory screen!
 */

export class SwishApp {
  constructor() {
    this.id = 'swish';
    this.title = 'Swish';
    this.icon = '💚';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;

    this.capturing = false;
    this._wobblePhase = 0;

    this._ringBtn = null;
    this._spiritEl = null;
    this._lockBtn = null;
    this._statusEl = null;
  }

  mount(containerEl, { viewportEl, onFireDart }) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner swish-app';
    wrap.innerHTML = `
      <div class="swish-header-card">
        <div class="swish-brand-badge">💚 Swish-final · Fällan upplåst</div>
        <div class="swish-sub" id="swish-status-text">Alla 3 appar rensade &amp; stökighet 0 % — anden har ingenstans kvar att fly!</div>
      </div>

      <div class="swish-vortex-stage" id="swish-vortex-stage">
        <button type="button" class="swish-target-ring" id="swish-target-ring" aria-label="Sätt sista låsningen på Swish-anden">
          <span class="swish-ring-outer"></span>
          <span class="swish-ring-inner"></span>
          <span class="swish-cornered-spirit" id="swish-cornered-spirit">
            <span class="chat-spirit-hat">🎅</span>
            <span class="chat-spirit-face">😵‍💫</span>
          </span>
        </button>
      </div>

      <button type="button" class="swish-lock-cta" id="btn-swish-final-lock">
        💚 Sätt sista träffen &amp; lås Swish-fällan!
      </button>
    `;

    this._ringBtn = wrap.querySelector('#swish-target-ring');
    this._spiritEl = wrap.querySelector('#swish-cornered-spirit');
    this._lockBtn = wrap.querySelector('#btn-swish-final-lock');
    this._statusEl = wrap.querySelector('#swish-status-text');

    const fireFinalLock = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.capturing) return;
      const target = this.getSpiritTargetNorm();
      if (this.onFireDart) this.onFireDart(target.x, target.y);
    };

    this._ringBtn.addEventListener('pointerdown', fireFinalLock);
    this._lockBtn.addEventListener('click', fireFinalLock);

    this.container.innerHTML = '';
    this.container.appendChild(wrap);
  }

  enter() {
    this.capturing = false;
    this._wobblePhase = 0;
    if (this._ringBtn) this._ringBtn.classList.remove('capturing');
    if (this._lockBtn) {
      this._lockBtn.disabled = false;
      this._lockBtn.textContent = '💚 Sätt sista träffen & lås Swish-fällan!';
    }
    if (this._statusEl) {
      this._statusEl.textContent = 'Alla 3 appar rensade & stökighet 0 % — anden har ingenstans kvar att fly!';
    }
  }

  update(dt) {
    this._wobblePhase += dt * (this.capturing ? 14 : 4.2);
    if (this._spiritEl && !this.capturing) {
      const dx = Math.sin(this._wobblePhase) * 10;
      const dy = Math.cos(this._wobblePhase * 1.3) * 7;
      this._spiritEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  }

  getSpiritTargetNorm() {
    if (!this._ringBtn || !this.viewportEl) {
      return { x: 0.5, y: 0.52, radius: 0.22 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._ringBtn.getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.52, radius: 0.22 };
    }
    return {
      x: (rect.left + rect.width * 0.5 - vp.left) / vp.width,
      y: (rect.top + rect.height * 0.5 - vp.top) / vp.height,
      radius: 0.24,
    };
  }

  onDartImpact(normX, normY) {
    if (this.capturing) return { hit: false };

    const target = this.getSpiritTargetNorm();
    const dist = Math.hypot(normX - target.x, normY - target.y);

    if (dist <= target.radius) {
      this.capturing = true;
      if (this._ringBtn) this._ringBtn.classList.add('capturing');
      if (this._lockBtn) {
        this._lockBtn.disabled = true;
        this._lockBtn.textContent = '💚 Fångar i Swish-virveln...';
      }
      if (this._statusEl) {
        this._statusEl.textContent = '✨ Fångad i Swish-fällan! Gör redo för julklappen...';
      }
      return { hit: true, finalSwishCapture: true };
    }

    return { hit: false, nearMiss: true };
  }

  unmount() {
    if (this.container) {
      this.container.innerHTML = '';
    }
  }
}
