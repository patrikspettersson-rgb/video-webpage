/**
 * ar-test/apps/messages.js — "Meddelanden" (Jul-OS modular app #2).
 * Mischievous Christmas SMS chat where Swish-anden spits out teasing messages
 * and peeks out from behind sliding chat bubbles. Hit with 2 Glöggpilar to clear!
 */

const SPIRIT_TAUNTS = [
  'Jag swishar hela julklappsbudgeten till Tomtens glöggfond!! 🍷😈',
  'Vem vill ha extra russin i alla paket?! 👻🎁',
  'Haha, du siktar långsammare än en snögubbe i tö! ⛄',
  'Nu gömmer jag mig bakom familjechatten! 💬✨',
  'Ingen får julklappen förrän ni tar mig! 🦌💨',
  'Kolla inte bakom den här bubblan... 👀🎅',
];

export class MessagesApp {
  constructor() {
    this.id = 'messages';
    this.title = 'Meddelanden';
    this.icon = '💬';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.cleared = false;

    this._bubbles = [];
    this._tauntCursor = 0;
    this._msgSpawnTimer = 0;
    this._peekRow = 1;
    this._peekSwitchTimer = 0;
    this._spiritPhase = 0;
    this._spiritOffsetX = 0; // -1..+1 horizontal slide along active bubble

    this._stageEl = null;
    this._spiritEl = null;
    this._hitPillEl = null;
    this._hintEl = null;
    this._clearedStampEl = null;
  }

  mount(containerEl, { viewportEl, onFireDart }) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner messages-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">🎅 Familjens Julchatt</div>
          <div class="app-hint" id="messages-hint">Träffa anden när den kikar fram bakom bubblorna!</div>
        </div>
        <div class="app-hit-pill" id="messages-hit-pill">0 / 2</div>
      </div>
      <div class="chat-arena" id="messages-arena">
        <div class="chat-list" id="messages-list"></div>
        <button type="button" class="chat-spirit-target" id="messages-spirit-target" aria-label="Skjut glöggpil på Swish-anden">
          <span class="chat-spirit-hat">🎅</span>
          <span class="chat-spirit-face">👻</span>
        </button>
      </div>
      <div class="chat-input-mock">
        <span class="chat-typing" id="messages-typing">👻 Swish-anden skriver bus-SMS...</span>
        <span class="chat-send-ico">🍷</span>
      </div>
      <div class="app-cleared-stamp hidden" id="messages-cleared-stamp">✅ Meddelanden rensad &amp; låst!</div>
    `;

    this._stageEl = wrap.querySelector('#messages-arena');
    this._listEl = wrap.querySelector('#messages-list');
    this._spiritEl = wrap.querySelector('#messages-spirit-target');
    this._hitPillEl = wrap.querySelector('#messages-hit-pill');
    this._hintEl = wrap.querySelector('#messages-hint');
    this._typingEl = wrap.querySelector('#messages-typing');
    this._clearedStampEl = wrap.querySelector('#messages-cleared-stamp');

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

  enter({ requiredHits = 2 }) {
    this.requiredHits = Math.max(1, requiredHits);
    this.hits = 0;
    this.cleared = false;
    this._bubbles = [];
    this._msgSpawnTimer = 1.6;
    this._peekSwitchTimer = 1.45;
    this._spiritPhase = 0;

    if (this._listEl) this._listEl.innerHTML = '';
    this._pushBubble('Nisse: Hjälp! Anden kapade SMS-tråden! 📱', 'ally');
    this._pushBubble(this._nextTaunt(), 'spirit');
    this._pushBubble(this._nextTaunt(), 'spirit');
    this._peekRow = 1;
    this._syncDom();
  }

  update(dt, timeSec) {
    if (this.cleared) return;

    // Periodically spit out new mischievous SMS bubbles
    this._msgSpawnTimer -= dt;
    if (this._msgSpawnTimer <= 0) {
      this._msgSpawnTimer = 1.85;
      this._pushBubble(this._nextTaunt(), 'spirit');
    }

    // Switch which bubble row the spirit peeks behind
    this._peekSwitchTimer -= dt;
    if (this._peekSwitchTimer <= 0) {
      this._peekSwitchTimer = this.hits > 0 ? 1.25 : 1.55;
      const count = Math.max(1, this._bubbles.length);
      this._peekRow = (this._peekRow + 1) % count;
    }

    // Oscillate bubbles and move peeking spirit with brief readable pauses at peaks
    const speed = this.hits > 0 ? 2.55 : 1.95;
    this._spiritPhase += dt * speed;
    this._spiritOffsetX = Math.sin(this._spiritPhase);

    this._bubbles.forEach((b, idx) => {
      const drift = Math.sin(timeSec * 2.1 + idx * 1.4) * 14;
      b.el.style.transform = `translateX(${drift.toFixed(1)}px)`;
      b.el.classList.toggle('spirit-behind', idx === this._peekRow);
    });

    this._positionSpiritDom();
  }

  getSpiritTargetNorm() {
    if (!this._spiritEl || !this.viewportEl) {
      return { x: 0.5, y: 0.45, radius: 0.13 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._spiritEl.getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.45, radius: 0.13 };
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
      this.hits += 1;
      if (this._spiritEl) {
        this._spiritEl.classList.add('hit-flash');
        setTimeout(() => this._spiritEl && this._spiritEl.classList.remove('hit-flash'), 280);
      }

      if (this.hits >= this.requiredHits) {
        this.cleared = true;
        this._pushBubble('😱 Aj glöggkrydda!! Jag drar härifrån!!', 'spirit');
        this._syncDom();
        return { hit: true, appCleared: true };
      }

      this._pushBubble('😠 Nära ögat! Försök ta mig nu då!', 'spirit');
      this._peekRow = this._bubbles.length - 1;
      this._spiritPhase += 1.4;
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

    // Keep max 4 visible bubbles so layout stays compact on 390x844 mobile screens
    while (this._bubbles.length > 4) {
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
    const topY = Math.max(12, bRect.top - stageRect.top - 16);
    this._spiritEl.style.left = `${centerX.toFixed(1)}px`;
    this._spiritEl.style.top = `${topY.toFixed(1)}px`;
  }

  _syncDom() {
    if (this._hitPillEl) {
      this._hitPillEl.textContent = `${this.hits} / ${this.requiredHits}`;
    }
    if (this._hintEl) {
      this._hintEl.textContent = this.cleared
        ? 'Chatten säkrad! Anden flyr ut till hemskärmen...'
        : this.hits > 0
        ? 'En träff till för att jaga ut anden ur chatten!'
        : 'Tryck på anden där den kikar fram bakom bubblorna!';
    }
    if (this._typingEl) {
      this._typingEl.textContent = this.cleared
        ? '✅ Swish-anden har lämnat chatten'
        : '👻 Swish-anden skriver bus-SMS...';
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
