/**
 * ar-test/apps/photos.js — "Bilder" (Jul-OS modular app #1).
 * Grid of 6 illustrated greybox memories from the year.
 * The Swish spirit hides behind one photo at a time (shaking/glowing + peeking hat);
 * shooting the active photo with Glöggpilar (2 hits) clears and locks the app.
 */

const PHOTO_MEMORIES = [
  {
    id: 'julbak',
    month: 'DEC',
    title: 'Julbak & Glögg',
    bg: 'linear-gradient(145deg, #3b1219, #7c2d12)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <circle cx="62" cy="14" r="6" fill="#fde047" opacity="0.85"/>
      <path d="M18 46 Q40 24 62 46 Z" fill="#b45309"/>
      <circle cx="40" cy="28" r="10" fill="#d97706"/>
      <circle cx="36" cy="26" r="1.8" fill="#fef3c7"/>
      <circle cx="44" cy="26" r="1.8" fill="#fef3c7"/>
      <path d="M36 32 Q40 36 44 32" stroke="#fef3c7" stroke-width="2" fill="none" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'fjallen',
    month: 'FEB',
    title: 'Fjällstugan',
    bg: 'linear-gradient(145deg, #0f2942, #1e3a5f)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <polygon points="8,50 30,18 52,50" fill="#334155"/>
      <polygon points="30,18 23,28 37,28" fill="#e2e8f0"/>
      <polygon points="34,50 56,22 76,50" fill="#475569"/>
      <polygon points="56,22 49,31 63,31" fill="#f8fafc"/>
      <rect x="20" y="41" width="14" height="9" rx="1.5" fill="#9a3412"/>
      <rect x="25" y="44" width="4" height="4" fill="#fde047"/>
    </svg>`,
  },
  {
    id: 'midsommar',
    month: 'JUN',
    title: 'Midsommardans',
    bg: 'linear-gradient(145deg, #134e4a, #166534)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <circle cx="64" cy="14" r="8" fill="#fde047"/>
      <rect x="38" y="14" width="4" height="36" fill="#fef08a"/>
      <rect x="22" y="23" width="36" height="3.5" fill="#4ade80"/>
      <circle cx="27" cy="31" r="5" fill="none" stroke="#facc15" stroke-width="2.5"/>
      <circle cx="53" cy="31" r="5" fill="none" stroke="#facc15" stroke-width="2.5"/>
      <rect x="6" y="47" width="68" height="6" rx="3" fill="#22c55e" opacity="0.7"/>
    </svg>`,
  },
  {
    id: 'hostskog',
    month: 'OKT',
    title: 'Höstpromenad',
    bg: 'linear-gradient(145deg, #431407, #78350f)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <rect x="24" y="34" width="5" height="16" fill="#57534e"/>
      <circle cx="26.5" cy="25" r="13" fill="#ea580c"/>
      <rect x="52" y="36" width="4" height="14" fill="#57534e"/>
      <circle cx="54" cy="28" r="10" fill="#f59e0b"/>
      <path d="M38 48 Q42 40 46 48 Z" fill="#dc2626"/>
      <rect x="40.5" y="48" width="3" height="4" fill="#fef3c7"/>
    </svg>`,
  },
  {
    id: 'lucia',
    month: 'DEC',
    title: 'Luciamorgon',
    bg: 'linear-gradient(145deg, #172554, #1e1b4b)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <ellipse cx="40" cy="40" rx="22" ry="7" fill="#166534"/>
      <rect x="26" y="23" width="4" height="15" rx="1" fill="#f8fafc"/>
      <rect x="38" y="19" width="4" height="19" rx="1" fill="#f8fafc"/>
      <rect x="50" y="23" width="4" height="15" rx="1" fill="#f8fafc"/>
      <circle cx="28" cy="19" r="3.2" fill="#fde047"/>
      <circle cx="40" cy="15" r="3.6" fill="#fde047"/>
      <circle cx="52" cy="19" r="3.2" fill="#fde047"/>
    </svg>`,
  },
  {
    id: 'snolykta',
    month: 'JAN',
    title: 'Snölyktan',
    bg: 'linear-gradient(145deg, #0c4a6e, #0f172a)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <circle cx="40" cy="42" r="9" fill="#fde047" opacity="0.45"/>
      <circle cx="30" cy="45" r="6" fill="#e0f2fe"/>
      <circle cx="50" cy="45" r="6" fill="#e0f2fe"/>
      <circle cx="34" cy="36" r="5.5" fill="#bae6fd"/>
      <circle cx="46" cy="36" r="5.5" fill="#bae6fd"/>
      <circle cx="40" cy="29" r="5.2" fill="#f0f9ff"/>
      <circle cx="40" cy="43" r="4" fill="#fb923c"/>
    </svg>`,
  },
];

export class PhotosApp {
  constructor() {
    this.id = 'photos';
    this.title = 'Bilder';
    this.icon = '🖼️';

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.cleared = false;

    this.activeIndex = 0;
    this.hopTimer = 0;
    this.hopInterval = 1.65;
    this.hitFlashTimer = 0;

    this._tileEls = [];
    this._badgeEl = null;
    this._hintEl = null;
    this._clearedBannerEl = null;
  }

  mount(containerEl, { viewportEl, onFireDart }) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner photos-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">Årets kamerarulle</div>
          <div class="app-hint" id="photos-hint">Skjut glöggpil på fotot som skakar &amp; glöder!</div>
        </div>
        <div class="app-hit-pill" id="photos-hit-pill">0 / 2</div>
      </div>
      <div class="photos-grid" id="photos-grid"></div>
      <div class="app-cleared-stamp hidden" id="photos-cleared-stamp">✅ Bilder rensad &amp; låst!</div>
    `;

    const grid = wrap.querySelector('#photos-grid');
    this._tileEls = PHOTO_MEMORIES.map((mem, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `photo-tile-${idx}`;
      btn.className = 'photo-tile';
      btn.style.background = mem.bg;
      btn.innerHTML = `
        <span class="photo-month">${mem.month}</span>
        <div class="photo-art">${mem.svg}</div>
        <span class="photo-caption">${mem.title}</span>
        <div class="photo-spirit-peek" aria-hidden="true">🎅👻</div>
      `;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.cleared) return;
        const norm = this._getTileCenterNorm(idx, e);
        if (this.onFireDart) this.onFireDart(norm.x, norm.y);
      });
      grid.appendChild(btn);
      return btn;
    });

    this._badgeEl = wrap.querySelector('#photos-hit-pill');
    this._hintEl = wrap.querySelector('#photos-hint');
    this._clearedBannerEl = wrap.querySelector('#photos-cleared-stamp');

    this.container.innerHTML = '';
    this.container.appendChild(wrap);
  }

  enter({ requiredHits = 2 }) {
    this.requiredHits = Math.max(1, requiredHits);
    this.hits = 0;
    this.cleared = false;
    this.hopInterval = 1.75;
    this.hopTimer = this.hopInterval;
    this.hitFlashTimer = 0;
    this.activeIndex = Math.floor(Math.random() * PHOTO_MEMORIES.length);
    this._syncDom();
  }

  update(dt) {
    if (this.cleared) return;

    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.hopTimer -= dt;
    if (this.hopTimer <= 0) {
      this._pickNextPhoto();
      this.hopTimer = this.hopInterval;
    }
  }

  getSpiritTargetNorm() {
    if (!this._tileEls[this.activeIndex] || !this.viewportEl) {
      return { x: 0.5, y: 0.45, radius: 0.14 };
    }
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._tileEls[this.activeIndex].getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) {
      return { x: 0.5, y: 0.45, radius: 0.14 };
    }
    return {
      x: (rect.left + rect.width * 0.5 - vp.left) / vp.width,
      y: (rect.top + rect.height * 0.5 - vp.top) / vp.height,
      radius: Math.max(rect.width / vp.width, rect.height / vp.height) * 0.62,
    };
  }

  onDartImpact(normX, normY) {
    if (this.cleared) return { hit: false };

    const target = this.getSpiritTargetNorm();
    const dist = Math.hypot(normX - target.x, normY - target.y);

    if (dist <= target.radius) {
      this.hits += 1;
      this.hitFlashTimer = 0.35;
      this.hopInterval = Math.max(1.25, this.hopInterval - 0.25);

      const hitTile = this._tileEls[this.activeIndex];
      if (hitTile) {
        hitTile.classList.add('hit-flash');
        setTimeout(() => hitTile.classList.remove('hit-flash'), 320);
      }

      if (this.hits >= this.requiredHits) {
        this.cleared = true;
        this._syncDom();
        return { hit: true, appCleared: true };
      }

      this._pickNextPhoto();
      this.hopTimer = this.hopInterval;
      this._syncDom();
      return { hit: true, appCleared: false };
    }

    return { hit: false, nearMiss: dist <= target.radius * 1.75 };
  }

  _pickNextPhoto() {
    const total = PHOTO_MEMORIES.length;
    let next = Math.floor(Math.random() * (total - 1));
    if (next >= this.activeIndex) next += 1;
    this.activeIndex = next;
    this._syncDom();
  }

  _getTileCenterNorm(idx, pointerEvent) {
    if (!this.viewportEl || !this._tileEls[idx]) return { x: 0.5, y: 0.5 };
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._tileEls[idx].getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) return { x: 0.5, y: 0.5 };

    // Aim cleanly at the tapped tile center (or exact tap inside tile)
    const cx = (rect.left + rect.width * 0.5 - vp.left) / vp.width;
    const cy = (rect.top + rect.height * 0.5 - vp.top) / vp.height;
    if (pointerEvent && Number.isFinite(pointerEvent.clientX)) {
      const px = (pointerEvent.clientX - vp.left) / vp.width;
      const py = (pointerEvent.clientY - vp.top) / vp.height;
      return { x: cx * 0.65 + px * 0.35, y: cy * 0.65 + py * 0.35 };
    }
    return { x: cx, y: cy };
  }

  _syncDom() {
    if (!this._tileEls.length) return;
    this._tileEls.forEach((el, idx) => {
      el.classList.toggle('haunted', !this.cleared && idx === this.activeIndex);
    });
    if (this._badgeEl) {
      this._badgeEl.textContent = `${this.hits} / ${this.requiredHits}`;
    }
    if (this._hintEl) {
      this._hintEl.textContent = this.cleared
        ? 'Rensad! Anden flyr tillbaka ut till hemskärmen...'
        : this.hits > 0
        ? 'Snyggt! En glöggpil till innan den byter foto!'
        : 'Tryck på fotot som skakar & glöder för att skjuta!';
    }
    if (this._clearedBannerEl) {
      this._clearedBannerEl.classList.toggle('hidden', !this.cleared);
    }
  }

  unmount() {
    if (this.container) {
      this.container.innerHTML = '';
    }
    this._tileEls = [];
  }
}
