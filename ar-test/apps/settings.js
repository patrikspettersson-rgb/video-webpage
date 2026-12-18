/**
 * ar-test/apps/settings.js — "Inställningar — Kopplat reglage-pussel" (Jul-OS modular app #3).
 *
 * Fast, clever coupled switch puzzle with 4 Christmas system toggles:
 *   1. ✈️ Flygplansläge — Target: AV  (Coupled: flipping this also flips Wi-Fi!)
 *   2. 📶 Wi-Fi         — Target: PÅ  (Coupled: flipping this also flips Swish-kanal!)
 *   3. 💚 Swish-kanal   — Target: PÅ  (Coupled: flipping this also flips Julfrid!)
 *   4. 🕯️ Julfrid       — Target: PÅ  (Independent fine-tune switch)
 *
 * Because the coupling matrix is upper-triangular over GF(2) (det = 1), EVERY state is
 * uniquely solvable, and the starting puzzle takes 3 clicks in the optimal order (3–5 clicks
 * naturally). Simultaneously, Swish-anden pops up to sabotage -> land 2 Glöggpilar on the
 * spirit AND turn all 4 switches GREEN -> app cleared & locked!
 */

const SWITCH_DEFS = [
  {
    key: 'airplane',
    ico: '✈️',
    name: 'Flygplansläge',
    targetVal: false, // Goal: AV
    targetLabel: 'AV',
    coupledKey: 'wifi',
    coupledHint: '🔗 Kopplad → påverkar Wi-Fi',
  },
  {
    key: 'wifi',
    ico: '📶',
    name: 'Wi-Fi',
    targetVal: true, // Goal: PÅ
    targetLabel: 'PÅ',
    coupledKey: 'swishChannel',
    coupledHint: '🔗 Kopplad → påverkar Swish-kanal',
  },
  {
    key: 'swishChannel',
    ico: '💚',
    name: 'Swish-kanal',
    targetVal: true, // Goal: PÅ
    targetLabel: 'PÅ',
    coupledKey: 'julfrid',
    coupledHint: '🔗 Kopplad → påverkar Julfrid',
  },
  {
    key: 'julfrid',
    ico: '🕯️',
    name: 'Julfrid',
    targetVal: true, // Goal: PÅ
    targetLabel: 'PÅ',
    coupledKey: null,
    coupledHint: '✨ Fristående reglage',
  },
];

export class SettingsApp {
  constructor() {
    this.id = 'settings';
    this.title = 'Inställningar';
    this.icon = '⚙️';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;
    this.onCoupledToggle = null;
    this.onSabotageBuzz = null;
    this.onSystemStatusChange = null;
    this.onQuestComplete = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.cleared = false;

    // Switch states
    this.state = {
      airplane: true,      // Red (goal: false / AV)
      wifi: true,          // Green (goal: true / PÅ, flips when airplane is toggled!)
      swishChannel: false, // Red (goal: true / PÅ)
      julfrid: false,      // Red (goal: true / PÅ)
    };
    this.clickCount = 0;

    this._spiritPhase = 0;
    this._sabotageTimer = 0;
    this._sabotageInterval = 9.5;

    this._rowRefs = {};
    this._arenaEl = null;
    this._spiritEl = null;
    this._sabotageNoteEl = null;
    this._hitPillEl = null;
    this._hintEl = null;
    this._clearedStampEl = null;
  }

  mount(
    containerEl,
    {
      viewportEl,
      onFireDart,
      onCoupledToggle,
      onSabotageBuzz,
      onSystemStatusChange,
      onQuestComplete,
    }
  ) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;
    this.onCoupledToggle = onCoupledToggle;
    this.onSabotageBuzz = onSabotageBuzz;
    this.onSystemStatusChange = onSystemStatusChange;
    this.onQuestComplete = onQuestComplete;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner settings-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">⚙️ Kopplat reglage-pussel</div>
          <div class="app-hint" id="settings-hint">Få alla 4 reglage gröna &amp; sätt 2 glöggpilar!</div>
        </div>
        <div class="app-hit-pill" id="settings-hit-pill">🟢 1/4 · 🎯 0/2</div>
      </div>

      <div class="settings-list" id="settings-list"></div>

      <div class="settings-arena" id="settings-arena">
        <div class="settings-shield-note" id="settings-sabotage-note">👻 Skjut anden innan den petar på reglagen!</div>
        <button type="button" class="settings-spirit-target" id="settings-spirit-target" aria-label="Skjut glöggpil på Swish-anden">
          <span class="chat-spirit-hat">🎅</span>
          <span class="chat-spirit-face" id="settings-spirit-face">👻</span>
        </button>
      </div>

      <div class="app-cleared-stamp hidden" id="settings-cleared-stamp">✅ Alla 4 reglage gröna &amp; Inställningar låst!</div>
    `;

    const listEl = wrap.querySelector('#settings-list');
    this._rowRefs = {};

    SWITCH_DEFS.forEach((def) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.id = `row-${def.key}`;
      row.innerHTML = `
        <div class="setting-info">
          <span class="setting-ico">${def.ico}</span>
          <div>
            <div class="setting-name">${def.name} <span class="setting-goal">(mål: ${def.targetLabel})</span></div>
            <div class="setting-status" id="status-${def.key}">${def.coupledHint}</div>
          </div>
        </div>
        <div class="setting-right">
          <span class="setting-state-pill" id="pill-${def.key}">AV</span>
          <button type="button" class="ios-switch" id="toggle-${def.key}" aria-label="Slå om ${def.name}">
            <span class="ios-knob"></span>
          </button>
        </div>
      `;

      const btn = row.querySelector(`#toggle-${def.key}`);
      const pill = row.querySelector(`#pill-${def.key}`);
      const status = row.querySelector(`#status-${def.key}`);

      const handleFlip = (e) => {
        e.stopPropagation();
        if (this.cleared) return;
        this._flipSwitchWithCoupling(def.key);
      };

      btn.addEventListener('click', handleFlip);
      row.addEventListener('click', handleFlip);

      listEl.appendChild(row);
      this._rowRefs[def.key] = { row, btn, pill, status, def };
    });

    this._arenaEl = wrap.querySelector('#settings-arena');
    this._spiritEl = wrap.querySelector('#settings-spirit-target');
    this._spiritFaceEl = wrap.querySelector('#settings-spirit-face');
    this._sabotageNoteEl = wrap.querySelector('#settings-sabotage-note');
    this._hitPillEl = wrap.querySelector('#settings-hit-pill');
    this._hintEl = wrap.querySelector('#settings-hint');
    this._clearedStampEl = wrap.querySelector('#settings-cleared-stamp');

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
    this.clickCount = 0;
    this._spiritPhase = 0;
    this._sabotageTimer = 0;

    // Exact 3-click puzzle start:
    // Click 1: Flygplansläge -> flips Flygplansläge (AV ✅) & Wi-Fi (AV ⚠️)
    // Click 2: Wi-Fi         -> flips Wi-Fi (PÅ ✅) & Swish-kanal (PÅ ✅)
    // Click 3: Julfrid       -> flips Julfrid (PÅ ✅) -> All 4 GREEN!
    this.state = {
      airplane: true,
      wifi: true,
      swishChannel: false,
      julfrid: false,
    };

    this._syncDom();
  }

  _isRowGreen(key) {
    const def = SWITCH_DEFS.find((d) => d.key === key);
    return def ? this.state[key] === def.targetVal : false;
  }

  countGreen() {
    return SWITCH_DEFS.filter((d) => this.state[d.key] === d.targetVal).length;
  }

  allGreen() {
    return this.countGreen() === SWITCH_DEFS.length;
  }

  _flipSwitchWithCoupling(key) {
    const def = SWITCH_DEFS.find((d) => d.key === key);
    if (!def) return;

    this.clickCount += 1;
    this.state[key] = !this.state[key];

    let coupledChanged = false;
    if (def.coupledKey) {
      this.state[def.coupledKey] = !this.state[def.coupledKey];
      coupledChanged = true;
      const neighborRef = this._rowRefs[def.coupledKey];
      if (neighborRef?.row) {
        neighborRef.row.classList.remove('coupled-flash');
        void neighborRef.row.offsetWidth;
        neighborRef.row.classList.add('coupled-flash');
      }
    }

    const greenCount = this.countGreen();
    if (this.onCoupledToggle) {
      this.onCoupledToggle({ isCoupled: coupledChanged, greenCount });
    }

    if (this.allGreen() && this.hits >= this.requiredHits) {
      this.cleared = true;
      this._syncDom();
      if (this.onQuestComplete) {
        this.onQuestComplete(this.id);
      }
      return;
    }

    this._syncDom();
  }

  update(dt) {
    if (this.cleared) return;

    const spiritDazed = this.hits >= this.requiredHits;
    const speed = spiritDazed ? 0.9 : 1.95;
    this._spiritPhase += dt * speed;

    // While spirit still needs Glöggpil hits, it periodically tries to poke/sabotage one switch
    if (!spiritDazed) {
      this._sabotageTimer += dt;
      const rem = Math.max(0, this._sabotageInterval - this._sabotageTimer);
      if (this._sabotageNoteEl) {
        if (rem <= 2.5) {
          this._sabotageNoteEl.textContent = `⚠️ Anden petar på reglagen om ${rem.toFixed(1)} s — skjut den!`;
          this._sabotageNoteEl.classList.remove('vulnerable');
        } else {
          this._sabotageNoteEl.textContent = '👻 Skjut 2 glöggpilar på anden & gör alla 4 reglage gröna!';
          this._sabotageNoteEl.classList.toggle('vulnerable', this.allGreen());
        }
      }

      if (this._sabotageTimer >= this._sabotageInterval) {
        this._sabotageTimer = 0;
        // Flip julfrid (or swishChannel) to keep the puzzle lively if player waits too long
        const pickKey = this._isRowGreen('julfrid') ? 'julfrid' : 'swishChannel';
        this.state[pickKey] = !this.state[pickKey];
        const ref = this._rowRefs[pickKey];
        if (ref?.row) {
          ref.row.classList.remove('coupled-flash');
          void ref.row.offsetWidth;
          ref.row.classList.add('coupled-flash');
        }
        if (this.onSabotageBuzz) this.onSabotageBuzz();
        this._syncDom();
      }
    } else if (this._sabotageNoteEl) {
      this._sabotageNoteEl.textContent = '😵‍💫 Anden är yr! Slå om sista reglagen till grönt!';
      this._sabotageNoteEl.classList.add('vulnerable');
    }

    if (this._spiritEl && this._arenaEl) {
      const rect = this._arenaEl.getBoundingClientRect();
      if (rect.width > 0) {
        const x = rect.width * (0.5 + Math.sin(this._spiritPhase) * 0.32);
        const y = Math.max(38, rect.height * (0.58 + Math.cos(this._spiritPhase * 1.3) * 0.16));
        this._spiritEl.style.left = `${x.toFixed(1)}px`;
        this._spiritEl.style.top = `${y.toFixed(1)}px`;
      }
    }
  }

  getSpiritTargetNorm() {
    if (!this._spiritEl || !this.viewportEl) {
      return { x: 0.5, y: 0.76, radius: 0.135 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._spiritEl.getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.76, radius: 0.135 };
    }
    return {
      x: (rect.left + rect.width * 0.5 - vp.left) / vp.width,
      y: (rect.top + rect.height * 0.5 - vp.top) / vp.height,
      radius: 0.14,
    };
  }

  onDartImpact(normX, normY) {
    if (this.cleared) return { hit: false };

    const target = this.getSpiritTargetNorm();
    const dist = Math.hypot(normX - target.x, normY - target.y);

    if (dist <= target.radius) {
      this.hits = Math.min(this.requiredHits, this.hits + 1);
      // Reset spirit sabotage timer when hit!
      this._sabotageTimer = 0;

      if (this._spiritEl) {
        this._spiritEl.classList.add('hit-flash');
        setTimeout(() => this._spiritEl && this._spiritEl.classList.remove('hit-flash'), 280);
      }

      if (this.hits >= this.requiredHits && this.allGreen()) {
        this.cleared = true;
        this._syncDom();
        return { hit: true, appCleared: true };
      }

      this._syncDom();
      return {
        hit: true,
        appCleared: false,
        awaitingPuzzle: this.hits >= this.requiredHits && !this.allGreen(),
      };
    }

    return { hit: false, nearMiss: dist <= target.radius * 1.8 };
  }

  _syncDom() {
    const greenCount = this.countGreen();
    const spiritDazed = this.hits >= this.requiredHits;

    SWITCH_DEFS.forEach((def) => {
      const ref = this._rowRefs[def.key];
      if (!ref) return;
      const val = this.state[def.key];
      const isGreen = val === def.targetVal;

      ref.row.classList.toggle('row-green', isGreen);
      ref.row.classList.toggle('sabotaged', !isGreen);

      // Visual switch position: ON = knob right, OFF = knob left; color = green if matches target, red/amber if wrong!
      ref.btn.classList.toggle('pos-on', val);
      ref.btn.classList.toggle('state-good', isGreen);
      ref.btn.classList.toggle('state-bad', !isGreen);

      ref.pill.textContent = isGreen ? `✅ ${val ? 'PÅ' : 'AV'}` : `⚠️ ${val ? 'PÅ' : 'AV'}`;
      ref.pill.classList.toggle('pill-good', isGreen);
      ref.status.textContent = def.coupledHint;
    });

    if (this._spiritFaceEl) {
      this._spiritFaceEl.textContent = spiritDazed ? '😵‍💫' : '👻';
    }
    if (this._spiritEl) {
      this._spiritEl.classList.toggle('hidden', this.cleared);
    }

    if (this._hitPillEl) {
      this._hitPillEl.textContent = `🟢 ${greenCount}/4 · 🎯 ${this.hits}/${this.requiredHits}`;
    }

    if (this._hintEl) {
      if (this.cleared) {
        this._hintEl.textContent = 'Alla 4 reglage gröna! Swish-fällan låses upp...';
      } else if (greenCount === 4 && !spiritDazed) {
        const left = Math.max(0, this.requiredHits - this.hits);
        this._hintEl.textContent = `✅ Alla 4 gröna! Sätt ${left} glöggpil${left === 1 ? '' : 'ar'} till på anden!`;
      } else if (spiritDazed && greenCount < 4) {
        this._hintEl.textContent = '🎯 Anden träffad! Knäck reglage-ordningen så alla 4 blir gröna!';
      } else {
        this._hintEl.textContent = 'Tips: Uppifrån och ner (Flygplan → Wi-Fi → Julfrid) löser kopplingen!';
      }
    }

    if (this._clearedStampEl) {
      this._clearedStampEl.classList.toggle('hidden', !this.cleared);
    }

    if (this.onSystemStatusChange) {
      this.onSystemStatusChange({
        airplane: this.state.airplane,
        wifi: this.state.wifi,
        swishChannel: this.state.swishChannel,
      });
    }
  }

  unmount() {
    if (this.onSystemStatusChange) {
      this.onSystemStatusChange({ airplane: false, wifi: true, swishChannel: true });
    }
    if (this.container) {
      this.container.innerHTML = '';
    }
    this._rowRefs = {};
  }
}
