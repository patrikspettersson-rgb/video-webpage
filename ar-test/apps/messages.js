/**
 * ar-test/apps/messages.js — "Meddelanden — Stoppa skoj-SMS:et" (Jul-OS modular app #2).
 *
 * Christmas chat where Swish-anden attempts to send a prank SMS:
 *   "Avboka min julswish — skicka pengarna till tomten!"
 * with a visible send-meter charging up (`msgTimerSec`, default 8 s per attempt).
 * The player must BOTH press "🛑 Avbryt / Blockera" on the prank draft before it sends
 * AND hit the spirit with 2 Glöggpilar as it peeks out behind moving chat bubbles -> cleared!
 */

const SPIRIT_TAUNTS = [
  'Haha! Snart ryker din julswish rakt till Tomtens glöggkassa! 🍷😈',
  'Kolla inte bakom chattbubblorna... jag skriver för fullt! 👀📱',
  'Om mätaren når 100 % avbokas hela julklappen! 🎅💨',
  'Försök stoppa mitt SMS OCH träffa mig samtidigt då! 👻✨',
];

export class MessagesApp {
  constructor() {
    this.id = 'messages';
    this.title = 'Meddelanden';
    this.icon = '💬';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;
    this.onWarningBeep = null;
    this.onPrankBlocked = null;
    this.onQuestComplete = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.prankBlocked = false;
    this.cleared = false;

    this.msgTimerSec = 8;
    this.sendElapsed = 0;
    this._lastBeepSecond = null;

    this._bubbles = [];
    this._tauntCursor = 0;
    this._msgSpawnTimer = 0;
    this._peekRow = 1;
    this._peekSwitchTimer = 0;
    this._spiritPhase = 0;
    this._spiritOffsetX = 0;

    this._stageEl = null;
    this._listEl = null;
    this._spiritEl = null;
    this._hitPillEl = null;
    this._hintEl = null;
    this._prankCardEl = null;
    this._prankTimerEl = null;
    this._prankFillEl = null;
    this._blockBtnEl = null;
    this._safeDraftBtnEl = null;
    this._clearedStampEl = null;
  }

  mount(
    containerEl,
    { viewportEl, onFireDart, onWarningBeep, onPrankBlocked, onQuestComplete }
  ) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;
    this.onWarningBeep = onWarningBeep;
    this.onPrankBlocked = onPrankBlocked;
    this.onQuestComplete = onQuestComplete;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner messages-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">💬 Familjens Julchatt</div>
          <div class="app-hint" id="messages-hint">Stoppa bus-utkastet &amp; sätt 2 glöggpilar på anden!</div>
        </div>
        <div class="app-hit-pill" id="messages-hit-pill">🛑 0/1 · 🎯 0/2</div>
      </div>

      <div class="chat-arena" id="messages-arena">
        <div class="chat-list" id="messages-list"></div>
        <button type="button" class="chat-spirit-target" id="messages-spirit-target" aria-label="Skjut glöggpil på Swish-anden">
          <span class="chat-spirit-hat">🎅</span>
          <span class="chat-spirit-face">👻</span>
        </button>
      </div>

      <div class="sms-drafts-tray">
        <button type="button" class="sms-safe-draft" id="btn-safe-draft">
          <span>🎄 Utkast: "God Jul &amp; tack för allt!"</span>
          <span class="safe-draft-tag">Snällt SMS ✓</span>
        </button>

        <div class="sms-prank-card" id="sms-prank-card">
          <div class="sms-prank-top">
            <span class="sms-prank-badge" id="sms-prank-badge">⚠️ BUS-SMS LADDAS...</span>
            <span class="sms-prank-timer" id="sms-prank-timer">8.0 s</span>
          </div>
          <div class="sms-prank-quote">
            ”Avboka min julswish — skicka pengarna till tomten!”
          </div>
          <div class="sms-meter-track">
            <div class="sms-meter-fill" id="sms-prank-fill"></div>
          </div>
          <button type="button" class="sms-block-btn" id="btn-block-prank-sms">
            🛑 Avbryt / Blockera
          </button>
        </div>
      </div>

      <div class="app-cleared-stamp hidden" id="messages-cleared-stamp">✅ Bus-SMS stoppat &amp; chatten låst!</div>
    `;

    this._stageEl = wrap.querySelector('#messages-arena');
    this._listEl = wrap.querySelector('#messages-list');
    this._spiritEl = wrap.querySelector('#messages-spirit-target');
    this._hitPillEl = wrap.querySelector('#messages-hit-pill');
    this._hintEl = wrap.querySelector('#messages-hint');

    this._prankCardEl = wrap.querySelector('#sms-prank-card');
    this._prankBadgeEl = wrap.querySelector('#sms-prank-badge');
    this._prankTimerEl = wrap.querySelector('#sms-prank-timer');
    this._prankFillEl = wrap.querySelector('#sms-prank-fill');
    this._blockBtnEl = wrap.querySelector('#btn-block-prank-sms');
    this._safeDraftBtnEl = wrap.querySelector('#btn-safe-draft');
    this._clearedStampEl = wrap.querySelector('#messages-cleared-stamp');

    this._safeDraftBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.cleared) return;
      if (this._hintEl && !this.prankBlocked) {
        this._hintEl.textContent = '🎄 Det är ett snällt jul-SMS — tryck 🛑 på det röda bus-utkastet nedan!';
      }
    });

    this._blockBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.cleared || this.prankBlocked) return;

      this.prankBlocked = true;
      if (this.onPrankBlocked) this.onPrankBlocked();
      this._pushBubble('🛡️ Bus-SMS blockerat! Swishen är räddad!', 'ally');

      if (this.hits >= this.requiredHits) {
        this.cleared = true;
        this._syncDom();
        if (this.onQuestComplete) {
          this.onQuestComplete(this.id);
        }
        return;
      }

      this._syncDom();
    });

    const fireAtEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.cleared || !this.viewportEl) return;
      const vp = this.viewportEl.getBoundingClientRect();
      if (vp.width <= 0 || vp.height <= 0) return;
      const nx = (e.clientX - vp.left) / vp.width;
      const ny = (e.clientY - vp.top) / vp.height;
      if (this.onFireDart) this.onFireDart(nx, ny);
    };

    this._stageEl.addEventListener('pointerdown', fireAtEvent);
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

  enter({ requiredHits = 2, config = {} }) {
    this.requiredHits = Math.max(1, requiredHits);
    this.msgTimerSec = Math.max(4, Number(config.msgTimerSec) || 8);
    this.hits = 0;
    this.prankBlocked = false;
    this.cleared = false;
    this.sendElapsed = 0;
    this._lastBeepSecond = null;

    this._bubbles = [];
    this._msgSpawnTimer = 2.4;
    this._peekSwitchTimer = 1.45;
    this._spiritPhase = 0;

    if (this._listEl) this._listEl.innerHTML = '';
    this._pushBubble('Nisse: Se upp! Anden skriver ett falskt avboknings-SMS! 📱', 'ally');
    this._pushBubble(this._nextTaunt(), 'spirit');
    this._peekRow = 1;
    this._syncDom();
  }

  setConfig(config = {}) {
    if (config.msgTimerSec !== undefined) {
      this.msgTimerSec = Math.max(4, Number(config.msgTimerSec) || 8);
    }
  }

  update(dt, timeSec) {
    if (this.cleared) return;

    // 1. Update prank SMS send-meter countdown unless already blocked!
    if (!this.prankBlocked) {
      this.sendElapsed += dt;
      const remaining = Math.max(0, this.msgTimerSec - this.sendElapsed);
      const pct = Math.min(100, (this.sendElapsed / this.msgTimerSec) * 100);

      if (this._prankFillEl) {
        this._prankFillEl.style.width = `${pct.toFixed(1)}%`;
      }
      if (this._prankTimerEl) {
        this._prankTimerEl.textContent = `${remaining.toFixed(1)} s`;
      }
      if (this._prankCardEl) {
        this._prankCardEl.classList.toggle('urgent', remaining <= 3.0);
      }

      // Warning beeps during the final 3 seconds
      if (remaining <= 3.0 && remaining > 0.05) {
        const secBucket = Math.ceil(remaining);
        if (secBucket !== this._lastBeepSecond) {
          this._lastBeepSecond = secBucket;
          if (this.onWarningBeep) this.onWarningBeep(1 - remaining / 3.0);
        }
      }

      // If player didn't stop the prank SMS in time, it "sends" and starts a new attempt!
      if (this.sendElapsed >= this.msgTimerSec) {
        this.sendElapsed = 0;
        this._lastBeepSecond = null;
        if (this.onWarningBeep) this.onWarningBeep(1.0);
        this._pushBubble('😈 Haha! Bus-SMS ivägskickat — nu laddar jag ett till!!', 'spirit');
        if (this._hintEl) {
          this._hintEl.textContent = '⚠️ För sent! Stoppa nästa bus-utkast med 🛑 Avbryt / Blockera!';
        }
      }
    }

    // 2. Periodically add teasing bubbles
    this._msgSpawnTimer -= dt;
    if (this._msgSpawnTimer <= 0) {
      this._msgSpawnTimer = 2.5;
      this._pushBubble(this._nextTaunt(), 'spirit');
    }

    // 3. Switch which bubble row the spirit peeks behind
    this._peekSwitchTimer -= dt;
    if (this._peekSwitchTimer <= 0) {
      this._peekSwitchTimer = this.hits > 0 ? 1.3 : 1.6;
      const count = Math.max(1, this._bubbles.length);
      this._peekRow = (this._peekRow + 1) % count;
    }

    // 4. Slide bubbles & position peeking spirit
    const speed = this.hits >= this.requiredHits ? 1.1 : this.hits > 0 ? 2.4 : 1.85;
    this._spiritPhase += dt * speed;
    this._spiritOffsetX = Math.sin(this._spiritPhase);

    this._bubbles.forEach((b, idx) => {
      const drift = Math.sin(timeSec * 2.0 + idx * 1.4) * 12;
      b.el.style.transform = `translateX(${drift.toFixed(1)}px)`;
      b.el.classList.toggle('spirit-behind', idx === this._peekRow);
    });

    this._positionSpiritDom();
  }

  getSpiritTargetNorm() {
    if (!this._spiritEl || !this.viewportEl) {
      return { x: 0.5, y: 0.42, radius: 0.135 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._spiritEl.getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.42, radius: 0.135 };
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
      if (this._spiritEl) {
        this._spiritEl.classList.add('hit-flash');
        setTimeout(() => this._spiritEl && this._spiritEl.classList.remove('hit-flash'), 280);
      }

      if (this.hits >= this.requiredHits && this.prankBlocked) {
        this.cleared = true;
        this._pushBubble('😱 Aj glöggkrydda!! Okej jag ger upp chatten!!', 'spirit');
        this._syncDom();
        return { hit: true, appCleared: true };
      }

      if (this.hits >= this.requiredHits && !this.prankBlocked) {
        this._pushBubble('😵‍💫 Du träffade mig, men mitt bus-SMS rullar fortfarande!!', 'spirit');
        this._syncDom();
        return { hit: true, appCleared: false, awaitingPuzzle: true };
      }

      this._pushBubble('😠 Nära ögat! Du hinner aldrig stoppa mig!', 'spirit');
      this._peekRow = this._bubbles.length - 1;
      this._spiritPhase += 1.3;
      this._positionSpiritDom();
      this._syncDom();
      return { hit: true, appCleared: false };
    }

    return { hit: false, nearMiss: dist <= target.radius * 1.8 };
  }

  _nextTaunt() {
    const t = SPIRIT_TAUNTS[this._tauntCursor % SPIRIT_TAUNTS.length];
    this._tauntCursor += 1;
    return t;
  }

  _pushBubble(text, sender) {
    if (!this._listEl) return;
    const div = document.createElement('div');
    div.className = `chat-bubble ${sender === 'ally' ? 'from-ally' : 'from-spirit'}`;
    div.textContent = text;
    this._listEl.appendChild(div);
    this._bubbles.push({ el: div, sender });

    // Keep max 3 compact bubbles so prank SMS draft box always fits comfortably on 390x844
    while (this._bubbles.length > 3) {
      const removed = this._bubbles.shift();
      removed.el.remove();
      if (this._peekRow > 0) this._peekRow -= 1;
    }
    this._peekRow = Math.min(this._peekRow, Math.max(0, this._bubbles.length - 1));
  }

  _positionSpiritDom() {
    if (!this._spiritEl || !this._stageEl || !this._bubbles.length) return;
    const idx = Math.min(this._peekRow, this._bubbles.length - 1);
    const bubbleEl = this._bubbles[idx]?.el;
    if (!bubbleEl) return;

    const stageRect = this._stageEl.getBoundingClientRect();
    const bRect = bubbleEl.getBoundingClientRect();
    if (stageRect.width <= 0) return;

    const centerX = stageRect.width * (0.5 + this._spiritOffsetX * 0.31);
    const topY = Math.max(22, bRect.top - stageRect.top - 12);
    this._spiritEl.style.left = `${centerX.toFixed(1)}px`;
    this._spiritEl.style.top = `${topY.toFixed(1)}px`;
  }

  _syncDom() {
    if (this._hitPillEl) {
      const smsIcon = this.prankBlocked ? '✅' : '🛑';
      this._hitPillEl.textContent = `${smsIcon} ${this.prankBlocked ? 1 : 0}/1 · 🎯 ${this.hits}/${this.requiredHits}`;
    }

    if (this._prankCardEl) {
      this._prankCardEl.classList.toggle('blocked', this.prankBlocked);
      if (this.prankBlocked) {
        this._prankCardEl.classList.remove('urgent');
      }
    }
    if (this._prankBadgeEl) {
      this._prankBadgeEl.textContent = this.prankBlocked
        ? '✅ BUS-UTKAST BLOCKERAT'
        : '⚠️ BUS-SMS LADDAS...';
    }
    if (this._prankTimerEl && this.prankBlocked) {
      this._prankTimerEl.textContent = 'STOPPAT';
    }
    if (this._blockBtnEl) {
      this._blockBtnEl.disabled = this.prankBlocked;
      this._blockBtnEl.textContent = this.prankBlocked
        ? '✅ Bus-utkast avbrutet & blockerat'
        : '🛑 Avbryt / Blockera';
    }

    if (this._hintEl) {
      if (this.cleared) {
        this._hintEl.textContent = 'Chatten säkrad! Anden pilar vidare över hemskärmen...';
      } else if (!this.prankBlocked && this.hits >= this.requiredHits) {
        this._hintEl.textContent = '🛑 Snygga träffar! Tryck nu "Avbryt / Blockera" på bus-SMS:et!';
      } else if (this.prankBlocked) {
        const left = Math.max(0, this.requiredHits - this.hits);
        this._hintEl.textContent = `✅ SMS stoppat! Träffa anden med ${left} glöggpil${left === 1 ? '' : 'ar'} till!`;
      } else {
        this._hintEl.textContent = 'Tryck "🛑 Avbryt / Blockera" på bus-utkastet & skjut anden!';
      }
    }

    if (this._clearedStampEl) {
      this._clearedStampEl.classList.toggle('hidden', !this.cleared);
    }
    if (this._spiritEl) {
      this._spiritEl.classList.toggle('hidden', this.cleared);
    }
  }

  unmount() {
    if (this.container) {
      this.container.innerHTML = '';
    }
    this._bubbles = [];
  }
}
