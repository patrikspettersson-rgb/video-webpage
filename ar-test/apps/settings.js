/**
 * ar-test/apps/settings.js — "Inställningar" (Jul-OS modular app #3).
 * Swish-anden sabotages the phone by turning ON Flygplansläge, turning OFF Wi-Fi,
 * and cranking DOWN Julstämning. The player flips the controls back to drop the
 * spirit's sabotage static shield while landing 2 Glöggpilar!
 */

export class SettingsApp {
  constructor() {
    this.id = 'settings';
    this.title = 'Inställningar';
    this.icon = '⚙️';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;
    this.onToggleSound = null;
    this.onSystemStatusChange = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.cleared = false;

    // Healthy state: airplane = false, wifi = true, spiritMood (Julstämning) >= 75
    this.airplane = true;
    this.wifi = false;
    this.julstamning = 100;

    this._spiritPhase = 0;
    this._resabotageTimer = 0;

    this._airplaneBtn = null;
    this._wifiBtn = null;
    this._moodSlider = null;
    this._moodBoostBtn = null;
    this._moodValEl = null;
    this._arenaEl = null;
    this._spiritEl = null;
    this._shieldBadgeEl = null;
    this._hitPillEl = null;
    this._hintEl = null;
    this._clearedStampEl = null;
  }

  mount(containerEl, { viewportEl, onFireDart, onToggleSound, onSystemStatusChange }) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;
    this.onToggleSound = onToggleSound;
    this.onSystemStatusChange = onSystemStatusChange;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner settings-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">Jul-OS Systemreglage</div>
          <div class="app-hint" id="settings-hint">Återställ saboterade reglage &amp; skjut anden!</div>
        </div>
        <div class="app-hit-pill" id="settings-hit-pill">0 / 2</div>
      </div>

      <div class="settings-list">
        <div class="setting-row" id="row-airplane">
          <div class="setting-info">
            <span class="setting-ico">✈️</span>
            <div>
              <div class="setting-name">Flygplansläge</div>
              <div class="setting-status" id="status-airplane">Saboterad: PÅ!</div>
            </div>
          </div>
          <button type="button" class="ios-switch" id="toggle-airplane" aria-label="Slå av eller på Flygplansläge">
            <span class="ios-knob"></span>
          </button>
        </div>

        <div class="setting-row" id="row-wifi">
          <div class="setting-info">
            <span class="setting-ico">📶</span>
            <div>
              <div class="setting-name">Wi-Fi (TomteNet)</div>
              <div class="setting-status" id="status-wifi">Saboterad: AV!</div>
            </div>
          </div>
          <button type="button" class="ios-switch" id="toggle-wifi" aria-label="Slå av eller på Wi-Fi">
            <span class="ios-knob"></span>
          </button>
        </div>

        <div class="setting-row setting-row-slider" id="row-julstamning">
          <div class="setting-slider-top">
            <div class="setting-info">
              <span class="setting-ico">🎄</span>
              <div>
                <div class="setting-name">Julstämning</div>
                <div class="setting-status" id="status-julstamning">100% — Max mys!</div>
              </div>
            </div>
            <button type="button" class="mood-max-btn" id="btn-max-julstamning">Maxa 100%</button>
          </div>
          <input id="slider-julstamning" type="range" min="0" max="100" step="5" value="100" aria-label="Julstämning">
        </div>
      </div>

      <div class="settings-arena" id="settings-arena">
        <div class="settings-shield-note" id="settings-shield-note">⚡ Sabotage aktivt — slå tillbaka reglagen!</div>
        <button type="button" class="settings-spirit-target" id="settings-spirit-target" aria-label="Skjut glöggpil på Swish-anden">
          <span class="settings-spirit-shield"></span>
          <span class="chat-spirit-hat">🎅</span>
          <span class="chat-spirit-face">👻</span>
        </button>
      </div>

      <div class="app-cleared-stamp hidden" id="settings-cleared-stamp">✅ Inställningar rensad &amp; låst!</div>
    `;

    this._rowAirplane = wrap.querySelector('#row-airplane');
    this._rowWifi = wrap.querySelector('#row-wifi');
    this._rowMood = wrap.querySelector('#row-julstamning');

    this._statusAirplane = wrap.querySelector('#status-airplane');
    this._statusWifi = wrap.querySelector('#status-wifi');
    this._statusMood = wrap.querySelector('#status-julstamning');

    this._airplaneBtn = wrap.querySelector('#toggle-airplane');
    this._wifiBtn = wrap.querySelector('#toggle-wifi');
    this._moodSlider = wrap.querySelector('#slider-julstamning');
    this._moodBoostBtn = wrap.querySelector('#btn-max-julstamning');

    this._arenaEl = wrap.querySelector('#settings-arena');
    this._spiritEl = wrap.querySelector('#settings-spirit-target');
    this._shieldBadgeEl = wrap.querySelector('#settings-shield-note');
    this._hitPillEl = wrap.querySelector('#settings-hit-pill');
    this._hintEl = wrap.querySelector('#settings-hint');
    this._clearedStampEl = wrap.querySelector('#settings-cleared-stamp');

    this._airplaneBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.cleared) return;
      this.airplane = !this.airplane;
      if (this.onToggleSound) this.onToggleSound(!this.airplane);
      this._syncDom();
    });

    this._wifiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.cleared) return;
      this.wifi = !this.wifi;
      if (this.onToggleSound) this.onToggleSound(this.wifi);
      this._syncDom();
    });

    this._moodSlider.addEventListener('input', () => {
      if (this.cleared) return;
      this.julstamning = Number(this._moodSlider.value);
      if (this.julstamning >= 75 && this.onToggleSound) {
        this.onToggleSound(true);
      }
      this._syncDom();
    });

    this._moodBoostBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.cleared) return;
      this.julstamning = 100;
      if (this.onToggleSound) this.onToggleSound(true);
      this._syncDom();
    });

    const fireInArena = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.cleared || !this.viewportEl) return;
      const vp = this.viewportEl.getBoundingClientRect();
      if (vp.width <= 0 || vp.height <= 0) return;
      const nx = (e.clientX - vp.left) / vp.width;
      const ny = (e.clientY - vp.top) / vp.height;
      if (this.onFireDart) this.onFireDart(nx, ny);
    };

    this._arenaEl.addEventListener('pointerdown', fireInArena);
    this._spiritEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.cleared) return;
      const target = this.getSpiritTargetNorm();
      if (this.onFireDart) this.onFireDart(target.x, target.y);
    });

    this.container.innerHTML = '';
    this.container.appendChild(wrap);
  }

  enter({ requiredHits = 2 }) {
    this.requiredHits = Math.max(1, requiredHits);
    this.hits = 0;
    this.cleared = false;
    this._spiritPhase = 0;
    // Wave 1 sabotage: turn ON Airplane mode, turn OFF Wi-Fi, crank down Julstämning
    this._triggerSabotageWave(1);
  }

  isSabotaged() {
    return this.airplane || !this.wifi || this.julstamning < 75;
  }

  update(dt) {
    if (this.cleared) return;

    const shielded = this.isSabotaged();
    const speed = shielded ? 2.8 : 1.45;
    this._spiritPhase += dt * speed;

    // If player leaves settings restored for too long (> 6.5s) without shooting, spirit re-sabotages one control!
    if (!shielded) {
      this._resabotageTimer += dt;
      if (this._resabotageTimer > 6.5) {
        this._resabotageTimer = 0;
        this._triggerSabotageWave(this.hits + 1);
      }
    } else {
      this._resabotageTimer = 0;
    }

    if (this._spiritEl && this._arenaEl) {
      const rect = this._arenaEl.getBoundingClientRect();
      if (rect.width > 0) {
        const x = rect.width * (0.5 + Math.sin(this._spiritPhase) * 0.32);
        const y = Math.max(36, rect.height * (0.56 + Math.cos(this._spiritPhase * 1.3) * 0.16));
        this._spiritEl.style.left = `${x.toFixed(1)}px`;
        this._spiritEl.style.top = `${y.toFixed(1)}px`;
      }
    }
  }

  getSpiritTargetNorm() {
    if (!this._spiritEl || !this.viewportEl) {
      return { x: 0.5, y: 0.72, radius: 0.13 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._spiritEl.getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.72, radius: 0.13 };
    }
    return {
      x: (rect.left + rect.width * 0.5 - vp.left) / vp.width,
      y: (rect.top + rect.height * 0.5 - vp.top) / vp.height,
      radius: 0.135,
    };
  }

  onDartImpact(normX, normY) {
    if (this.cleared) return { hit: false };

    const target = this.getSpiritTargetNorm();
    const dist = Math.hypot(normX - target.x, normY - target.y);

    if (dist <= target.radius) {
      if (this.isSabotaged()) {
        if (this._spiritEl) {
          this._spiritEl.classList.add('shield-bounce');
          setTimeout(() => this._spiritEl && this._spiritEl.classList.remove('shield-bounce'), 260);
        }
        return {
          hit: false,
          blocked: true,
          reason: '⚡ Sabotage-sköld! Slå av Flygplansläge, slå på Wi-Fi & höj Julstämningen först!',
        };
      }

      this.hits += 1;
      this._resabotageTimer = 0;

      if (this._spiritEl) {
        this._spiritEl.classList.add('hit-flash');
        setTimeout(() => this._spiritEl && this._spiritEl.classList.remove('hit-flash'), 280);
      }

      if (this.hits >= this.requiredHits) {
        this.cleared = true;
        this.airplane = false;
        this.wifi = true;
        this.julstamning = 100;
        this._syncDom();
        return { hit: true, appCleared: true };
      }

      // Wave 2 sabotage after 1st hit!
      this._triggerSabotageWave(2);
      return { hit: true, appCleared: false, triggeredSabotage: true };
    }

    return { hit: false, nearMiss: dist <= target.radius * 1.8 };
  }

  _triggerSabotageWave(wave) {
    if (wave === 1) {
      this.airplane = true;
      this.wifi = false;
      this.julstamning = 20;
    } else {
      this.airplane = true;
      this.wifi = false;
      this.julstamning = 15;
    }
    this._resabotageTimer = 0;
    this._syncDom();
  }

  _syncDom() {
    const airplaneBad = this.airplane;
    const wifiBad = !this.wifi;
    const moodBad = this.julstamning < 75;
    const shielded = this.isSabotaged();

    if (this._airplaneBtn) {
      this._airplaneBtn.classList.toggle('on-warn', this.airplane);
    }
    if (this._wifiBtn) {
      this._wifiBtn.classList.toggle('on-good', this.wifi);
    }
    if (this._moodSlider) {
      this._moodSlider.value = String(this.julstamning);
    }
    if (this._moodBoostBtn) {
      this._moodBoostBtn.classList.toggle('urgent', moodBad);
    }

    if (this._rowAirplane) this._rowAirplane.classList.toggle('sabotaged', airplaneBad);
    if (this._rowWifi) this._rowWifi.classList.toggle('sabotaged', wifiBad);
    if (this._rowMood) this._rowMood.classList.toggle('sabotaged', moodBad);

    if (this._statusAirplane) {
      this._statusAirplane.textContent = airplaneBad ? '⚠️ Saboterad: PÅ (slå AV!)' : '✅ AV (Normal)';
    }
    if (this._statusWifi) {
      this._statusWifi.textContent = wifiBad ? '⚠️ Saboterad: AV (slå PÅ!)' : '✅ Ansluten';
    }
    if (this._statusMood) {
      this._statusMood.textContent = moodBad
        ? `⚠️ Saboterad: ${this.julstamning}% (höj till ≥75%!)`
        : `✅ ${this.julstamning}% — Max julmys!`;
    }

    if (this._shieldBadgeEl) {
      this._shieldBadgeEl.textContent = this.cleared
        ? '✅ Systemet återställt!'
        : shielded
        ? '⚡ Sabotage-sköld aktiv — återställ röda reglage ovan!'
        : '🎯 Skölden nere — skjut glöggpil på anden nu!';
      this._shieldBadgeEl.classList.toggle('vulnerable', !shielded && !this.cleared);
    }

    if (this._spiritEl) {
      this._spiritEl.classList.toggle('shielded', shielded);
      this._spiritEl.classList.toggle('hidden', this.cleared);
    }

    if (this._hitPillEl) {
      this._hitPillEl.textContent = `${this.hits} / ${this.requiredHits}`;
    }
    if (this._hintEl) {
      this._hintEl.textContent = this.cleared
        ? 'Systemet säkrat! Anden har ingenstans kvar att gömma sig...'
        : shielded
        ? 'Slå tillbaka reglagen så andens sköld slocknar!'
        : 'Skölden är borta — sätt en glöggpil på anden!';
    }
    if (this._clearedStampEl) {
      this._clearedStampEl.classList.toggle('hidden', this.cleared === false);
    }

    if (this.onSystemStatusChange) {
      this.onSystemStatusChange({
        airplane: this.airplane,
        wifi: this.wifi,
        julstamning: this.julstamning,
      });
    }
  }

  unmount() {
    if (this.onSystemStatusChange) {
      this.onSystemStatusChange({ airplane: false, wifi: true, julstamning: 100 });
    }
    if (this.container) {
      this.container.innerHTML = '';
    }
  }
}
