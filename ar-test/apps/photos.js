/**
 * ar-test/apps/photos.js — "Bilder — Hitta buset i årets foton" (Jul-OS modular app #1).
 *
 * Grid of 6 greybox year-memory slots (prepared for real recipient WebP photos in Fas 2).
 * The Swish spirit hides inside one photo at a time:
 *   - Covered by an icy frost patch ("frostfläck") that must be quickly wiped away with a
 *     finger swipe to reveal the spirit, OR shaking with comical photo-prank mischief!
 *   - Land 2 Glöggpilar on the right photo before the spirit switches picture -> app cleared & locked.
 */

const DEFAULT_PHOTO_MEMORIES = [
  {
    id: 'spokfoto',
    month: 'NYSS',
    title: 'Spökkameran!',
    imageUrl: null, // Ready for recipient photo override in Fas 2
    bg: 'linear-gradient(145deg, #0f2942, #064e3b)',
    svg: `<svg viewBox="0 0 80 60" aria-hidden="true">
      <rect x="14" y="10" width="52" height="40" rx="5" fill="#0f172a" stroke="#34d399" stroke-width="2"/>
      <circle cx="40" cy="30" r="11" fill="#38bdf8" opacity="0.85"/>
      <path d="M29 22 Q40 8 51 22 Z" fill="#dc2626"/>
      <circle cx="36" cy="29" r="1.8" fill="#0f172a"/>
      <circle cx="44" cy="29" r="1.8" fill="#0f172a"/>
    </svg>`,
  },
  {
    id: 'julbak',
    month: 'DEC',
    title: 'Julbak & Glögg',
    imageUrl: null,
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
    imageUrl: null,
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
    imageUrl: null,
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
    imageUrl: null,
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
    imageUrl: null,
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
];

export class PhotosApp {
  constructor(customPhotos = null) {
    this.id = 'photos';
    this.title = 'Bilder';
    this.icon = '🖼️';

    this.photos = Array.isArray(customPhotos) && customPhotos.length === 6
      ? customPhotos
      : DEFAULT_PHOTO_MEMORIES;

    this.container = null;
    this.viewportEl = null;
    this.onFireDart = null;
    this.onFrostWipe = null;

    this.requiredHits = 2;
    this.hits = 0;
    this.cleared = false;

    this.activeIndex = 0;
    this.mischiefMode = 'frost'; // 'frost' | 'prank'
    this.frostLevel = 1.0; // 1.0 = thick frost patch -> 0 = revealed!
    this.hopTimer = 0;

    this._wipingPointerId = null;
    this._lastWipeX = 0;
    this._lastWipeY = 0;
    this._wipeSoundCooldown = 0;
    this._revealedDuringStroke = false;

    this._tileEls = [];
    this._frostEls = [];
    this._badgeEl = null;
    this._hintEl = null;
    this._clearedBannerEl = null;
  }

  mount(containerEl, { viewportEl, onFireDart, onFrostWipe }) {
    this.container = containerEl;
    this.viewportEl = viewportEl;
    this.onFireDart = onFireDart;
    this.onFrostWipe = onFrostWipe;

    const wrap = document.createElement('div');
    wrap.className = 'julos-app-inner photos-app';
    wrap.innerHTML = `
      <div class="app-subheader">
        <div>
          <div class="app-subtitle">📸 Årets kamerarulle</div>
          <div class="app-hint" id="photos-hint">Svep bort frostfläcken &amp; skjut 2 glöggpilar!</div>
        </div>
        <div class="app-hit-pill" id="photos-hit-pill">0 / 2</div>
      </div>
      <div class="photos-grid" id="photos-grid"></div>
      <div class="app-cleared-stamp hidden" id="photos-cleared-stamp">✅ Bilder rensad &amp; låst!</div>
    `;

    const grid = wrap.querySelector('#photos-grid');
    this._frostEls = [];

    this._tileEls = this.photos.map((mem, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `photo-tile-${idx}`;
      btn.dataset.photoSlot = mem.id;
      btn.className = 'photo-tile';
      btn.style.background = mem.bg;

      const mediaMarkup = mem.imageUrl
        ? `<img src="${mem.imageUrl}" alt="${mem.title}" class="photo-real-img" draggable="false">`
        : mem.svg;

      btn.innerHTML = `
        <span class="photo-month">${mem.month}</span>
        <div class="photo-art">${mediaMarkup}</div>
        <span class="photo-caption">${mem.title}</span>
        <div class="photo-prank-doodle" aria-hidden="true">🦌🔴</div>
        <div class="photo-spirit-peek" aria-hidden="true">🎅👻</div>
        <div class="photo-frost-overlay" id="photo-frost-${idx}">
          <span class="frost-icon">❄️</span>
          <span class="frost-label">Svep bort frost!</span>
        </div>
      `;

      const frostEl = btn.querySelector('.photo-frost-overlay');
      this._frostEls.push(frostEl);

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.cleared) return;

        // If tapping the frosted active tile, start frost-wiping stroke instead of wasting a blocked dart!
        if (idx === this.activeIndex && this.frostLevel > 0) {
          this._wipingPointerId = e.pointerId;
          this._lastWipeX = e.clientX;
          this._lastWipeY = e.clientY;
          this._revealedDuringStroke = false;
          try {
            btn.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
          // Initial touch rub melts a bit right away
          this._meltFrost(0.32);
          return;
        }

        // Otherwise fire a Glöggpil straight at this photo!
        const norm = this._getTileCenterNorm(idx, e);
        if (this.onFireDart) this.onFireDart(norm.x, norm.y);
      });

      btn.addEventListener('pointermove', (e) => {
        if (this.cleared) return;
        if (idx !== this.activeIndex || this.frostLevel <= 0) return;
        // Support both captured swipe on the tile and sweeping finger across the grid
        if (this._wipingPointerId !== null && e.pointerId !== this._wipingPointerId) return;
        if (this._wipingPointerId === null && e.buttons === 0 && e.pointerType === 'mouse') return;

        const dx = this._lastWipeX ? e.clientX - this._lastWipeX : 12;
        const dy = this._lastWipeY ? e.clientY - this._lastWipeY : 12;
        this._lastWipeX = e.clientX;
        this._lastWipeY = e.clientY;

        const distPx = Math.hypot(dx, dy);
        if (distPx > 1) {
          this._meltFrost(distPx / 48);
        }
      });

      const endWipe = (e) => {
        if (e.pointerId === this._wipingPointerId) {
          this._wipingPointerId = null;
          this._revealedDuringStroke = false;
        }
      };
      btn.addEventListener('pointerup', endWipe);
      btn.addEventListener('pointercancel', endWipe);

      grid.appendChild(btn);
      return btn;
    });

    // Also allow starting a swipe anywhere on the grid and sweeping across the frosted tile
    grid.addEventListener('pointermove', (e) => {
      if (this.cleared || this.frostLevel <= 0) return;
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      const activeTile = this._tileEls[this.activeIndex];
      if (!activeTile) return;
      const rect = activeTile.getBoundingClientRect();
      if (
        e.clientX >= rect.left - 8 &&
        e.clientX <= rect.right + 8 &&
        e.clientY >= rect.top - 8 &&
        e.clientY <= rect.bottom + 8
      ) {
        const dx = this._lastWipeX ? e.clientX - this._lastWipeX : 10;
        const dy = this._lastWipeY ? e.clientY - this._lastWipeY : 10;
        this._lastWipeX = e.clientX;
        this._lastWipeY = e.clientY;
        this._meltFrost(Math.min(0.45, Math.hypot(dx, dy) / 52));
      }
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
    this._wipingPointerId = null;
    this._wipeSoundCooldown = 0;

    // First round always starts with a frost patch on one of the year photos so frost-wipe is front & center!
    this.activeIndex = 1 + Math.floor(Math.random() * (this.photos.length - 1));
    this._setupRoundState('frost');
  }

  update(dt) {
    if (this.cleared) return;

    this._wipeSoundCooldown = Math.max(0, this._wipeSoundCooldown - dt);
    this.hopTimer -= dt;
    if (this.hopTimer <= 0) {
      // Spirit hops to another photo! Alternate between frost patch and comical photo-prank shake
      const nextMode = this.mischiefMode === 'frost' ? 'prank' : 'frost';
      this._pickNextPhoto(nextMode);
    }
  }

  _meltFrost(delta) {
    if (this.frostLevel <= 0 || delta <= 0) return;
    const prev = this.frostLevel;
    this.frostLevel = Math.max(0, this.frostLevel - delta);

    if (this.onFrostWipe && this._wipeSoundCooldown <= 0) {
      this._wipeSoundCooldown = 0.09;
      this.onFrostWipe(1 - this.frostLevel);
    }

    if (prev > 0 && this.frostLevel <= 0) {
      this.frostLevel = 0;
      this._revealedDuringStroke = true;
      // Give generous shooting window right after wiping away the frost!
      this.hopTimer = 3.1;
    }

    this._syncDom();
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
      if (this.frostLevel > 0) {
        return {
          hit: false,
          blocked: true,
          reason: '❄️ Frostfläck i vägen — svep bort frosten med fingret först!',
        };
      }

      this.hits += 1;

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

      // After hit 1 (frost round), spirit hops to a new photo with comical prank/shake (or frost on subsequent rounds)
      const nextMode = this.hits % 2 === 1 ? 'prank' : 'frost';
      this._pickNextPhoto(nextMode);
      return { hit: true, appCleared: false };
    }

    return { hit: false, nearMiss: dist <= target.radius * 1.75 };
  }

  _setupRoundState(mode) {
    this.mischiefMode = mode;
    if (mode === 'frost') {
      this.frostLevel = 1.0;
      this.hopTimer = 4.6; // plenty of time to spot frost & swipe it off
    } else {
      this.frostLevel = 0;
      this.hopTimer = 2.4; // lively shaking prank photo
    }
    this._syncDom();
  }

  _pickNextPhoto(nextMode) {
    const total = this.photos.length;
    let next = Math.floor(Math.random() * (total - 1));
    if (next >= this.activeIndex) next += 1;
    this.activeIndex = next;
    this._setupRoundState(nextMode);
  }

  _getTileCenterNorm(idx, pointerEvent) {
    if (!this.viewportEl || !this._tileEls[idx]) return { x: 0.5, y: 0.5 };
    const vp = this.viewportEl.getBoundingClientRect();
    const rect = this._tileEls[idx].getBoundingClientRect();
    if (vp.width <= 0 || vp.height <= 0) return { x: 0.5, y: 0.5 };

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
      const isTarget = !this.cleared && idx === this.activeIndex;
      const isFrosted = isTarget && this.frostLevel > 0;
      const isRevealed = isTarget && this.frostLevel <= 0;
      const isPrank = isRevealed && this.mischiefMode === 'prank';

      el.classList.toggle('frosted-target', isFrosted);
      el.classList.toggle('haunted', isRevealed);
      el.classList.toggle('prank-mode', isPrank);

      const frostEl = this._frostEls[idx];
      if (frostEl) {
        if (isFrosted) {
          frostEl.style.opacity = String(0.32 + this.frostLevel * 0.68);
          frostEl.classList.remove('hidden');
        } else {
          frostEl.style.opacity = '0';
          frostEl.classList.add('hidden');
        }
      }
    });

    if (this._badgeEl) {
      this._badgeEl.textContent = `🎯 ${this.hits} / ${this.requiredHits}`;
    }

    if (this._hintEl) {
      if (this.cleared) {
        this._hintEl.textContent = 'Foton säkrade! Anden pilar ut på hemskärmen...';
      } else if (this.frostLevel > 0) {
        this._hintEl.textContent = '❄️ Svep snabbt med fingret över frostfläcken för att avslöja anden!';
      } else if (this.mischiefMode === 'prank') {
        this._hintEl.textContent = '🦌 Bus-klotter! Skjut glöggpil på det skakande fotot innan den byter!';
      } else {
        this._hintEl.textContent = '🎯 Anden avslöjad! Tryck på fotot för att skjuta glöggpil!';
      }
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
    this._frostEls = [];
  }
}
