/**
 * Levande animerad Swish-ande (ORDER #011) — delad karaktärsmotor för scener och appar.
 * 4 matchade WebP-poser med äkta alpha (idle, laugh, shock, dizzy), mix-blend-mode: normal,
 * mjuk andning, sinus-guppning, lutning, pratbubbla, stjärnstoftspår och pointer-events: none.
 */
import { el, img, assetUrl } from './util.js';

export const SPIRIT_POSES = {
  idle: 'swish-spirit-idle.webp',
  laugh: 'swish-spirit-laugh.webp',
  shock: 'swish-spirit-shock.webp',
  dizzy: 'swish-spirit-dizzy.webp',
};

export function spiritPoseName(mood = 'idle') {
  if (mood === 'hit') return SPIRIT_POSES.shock;
  if (mood === 'shiver') return SPIRIT_POSES.shock;
  if (mood === 'struggle') return SPIRIT_POSES.dizzy;
  if (mood === 'dart' || mood === 'escape') return SPIRIT_POSES.laugh;
  return SPIRIT_POSES[mood] || SPIRIT_POSES.idle;
}

export function spiritPoseUrl(mood = 'idle') {
  return assetUrl(spiritPoseName(mood));
}

export function preloadSpiritPoses() {
  Object.values(SPIRIT_POSES).forEach((name) => img(name));
}

/**
 * Monterar en levande Swish-ande i `container`.
 * Alla passiva ande-element, pratbubblor och partiklar har pointer-events: none.
 */
export function createSpiritActor(container, opts = {}) {
  preloadSpiritPoses();
  const root = el('div', 'spirit-actor' + (opts.className ? ' ' + opts.className : ''));
  root.dataset.mood = opts.mood || 'idle';
  root.style.pointerEvents = 'none';
  if (opts.size) root.style.setProperty('--sp-size', typeof opts.size === 'number' ? `${opts.size}px` : opts.size);

  root.innerHTML = `
    <div class="spirit-particles" aria-hidden="true"></div>
    <div class="spirit-motion">
      <div class="spirit-wrap">
        <img class="spirit-img" src="${spiritPoseUrl(opts.mood || 'idle')}" alt="" draggable="false">
      </div>
    </div>
    <div class="spirit-bubble" hidden></div>`;

  const particlesEl = root.querySelector('.spirit-particles');
  const motionEl = root.querySelector('.spirit-motion');
  const wrapEl = root.querySelector('.spirit-wrap');
  const imgEl = root.querySelector('.spirit-img');
  const bubbleEl = root.querySelector('.spirit-bubble');

  if (container) container.appendChild(root);

  let mood = opts.mood || 'idle';
  let reactTimer = 0;
  let bubbleTimer = 0;
  let talkTimer = 0;
  let alive = true;
  let raf = 0;
  let t0 = performance.now();
  let lastX = null;
  let lastY = null;
  let prevDx = 0;
  let tiltDeg = 0;
  let tiltYDeg = 0;
  let targetTiltYDeg = 0;
  let flipX = false;
  let baseScale = 1;
  let squashAmt = 0;
  let turnSquash = 0;
  let trailAcc = 0;

  const setMood = (nextMood = 'idle') => {
    mood = nextMood;
    root.dataset.mood = mood;
    const url = spiritPoseUrl(mood);
    if (imgEl.getAttribute('src') !== url) imgEl.setAttribute('src', url);
  };

  const spawnDust = (count = 6, spread = 34, biasX = 0, biasY = -10) => {
    if (!alive) return;
    for (let i = 0; i < count; i++) {
      const p = el('span', 'spirit-dust');
      const ang = Math.random() * Math.PI * 2;
      const dist = 10 + Math.random() * spread;
      p.style.setProperty('--dx', `${(Math.cos(ang) * dist + biasX).toFixed(1)}px`);
      p.style.setProperty('--dy', `${(Math.sin(ang) * dist + biasY).toFixed(1)}px`);
      p.style.left = `${50 + (Math.random() - 0.5) * 28}%`;
      p.style.top = `${50 + (Math.random() - 0.5) * 28}%`;
      particlesEl.appendChild(p);
      setTimeout(() => p.remove(), 620);
    }
  };

  const triggerSquash = (amount = 0.5) => {
    squashAmt = Math.max(squashAmt, Math.min(1, amount));
  };

  const react = (type = 'laugh', optsReact = {}) => {
    if (!alive) return;
    clearTimeout(reactTimer);
    if (type === 'laugh' || type === 'shock' || type === 'dizzy' || type === 'idle' || type === 'struggle') {
      setMood(type);
    } else if (type === 'hit') {
      setMood('shock');
      triggerSquash(0.75);
    } else if (type === 'shiver') {
      setMood('shock');
    } else if (type === 'dart') {
      setMood('laugh');
      triggerSquash(0.55);
    }

    wrapEl.classList.remove('sp-react-laugh', 'sp-react-shock', 'sp-react-dizzy', 'sp-react-shiver', 'sp-react-dart', 'sp-talking');
    void wrapEl.offsetWidth;
    const cls = type === 'hit' ? 'sp-react-shock' : `sp-react-${type}`;
    wrapEl.classList.add(cls);
    if (type === 'shock' || type === 'hit' || type === 'dart' || type === 'laugh') {
      spawnDust(type === 'dart' ? 12 : 7, type === 'dart' ? 54 : 36);
    }
    const ms = optsReact.duration || (type === 'shiver' ? 750 : type === 'dart' ? 700 : 620);
    reactTimer = setTimeout(() => {
      if (!alive) return;
      wrapEl.classList.remove(cls);
      if (optsReact.restoreMood) setMood(optsReact.restoreMood);
    }, ms);
  };

  const say = (text, sayOpts = {}) => {
    if (!alive || !text) return;
    clearTimeout(bubbleTimer);
    clearTimeout(talkTimer);
    if (sayOpts.mood) setMood(sayOpts.mood);
    bubbleEl.textContent = text;
    bubbleEl.hidden = false;
    bubbleEl.classList.remove('show');
    void bubbleEl.offsetWidth;
    bubbleEl.classList.add('show');

    wrapEl.classList.add('sp-talking');
    const audio = sayOpts.audio || opts.audio;
    if (sayOpts.voice !== false && !audio?.muted && audio?.playSpiritVoice) {
      audio.playSpiritVoice(sayOpts.voice || 'talk');
    }
    talkTimer = setTimeout(() => {
      if (alive) wrapEl.classList.remove('sp-talking');
    }, 520);

    const dur = sayOpts.duration ?? 2200;
    bubbleTimer = setTimeout(() => {
      if (!alive) return;
      bubbleEl.classList.remove('show');
      bubbleEl.hidden = true;
    }, dur);
  };

  const setPosition = (xPx, yPx, posOpts = {}) => {
    if (lastX !== null) {
      const dx = xPx - lastX;
      const dy = lastY !== null ? yPx - lastY : 0;
      const speed = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.5) {
        tiltDeg = Math.max(-20, Math.min(20, dx * 1.15));
        targetTiltYDeg = Math.max(-26, Math.min(26, dx * 1.8));
        flipX = dx < -1.5 ? true : dx > 1.5 ? false : flipX;
        // Tvärvändning -> elastisk squash-and-stretch + gyllene stjärnstoft
        if (prevDx * dx < -2.2 && Math.abs(dx - prevDx) > 3.2) {
          turnSquash = Math.max(turnSquash, 0.35);
          if (posOpts.trail) spawnDust(4, 26, -dx * 2.5, -dy * 2);
        }
        prevDx = dx;
      }
      if (posOpts.trail && speed > 0.9) {
        trailAcc += speed;
        if (trailAcc >= 16) {
          trailAcc = 0;
          spawnDust(2, 22, -dx * 3.2, -dy * 3.2);
        }
      }
    }
    lastX = xPx;
    lastY = yPx;
    root.style.left = `${xPx.toFixed(1)}px`;
    root.style.top = `${yPx.toFixed(1)}px`;
  };

  const set25D = ({ x, y, scale = 1, alpha = 1, visible = true, squash = 0, trail = true, tiltY = null } = {}) => {
    if (!alive) return;
    root.style.visibility = visible ? 'visible' : 'hidden';
    root.style.opacity = visible ? String(Math.max(0, Math.min(1, alpha))) : '0';
    baseScale = Math.max(0.15, scale);
    if (squash > 0) triggerSquash(squash);
    if (typeof tiltY === 'number') targetTiltYDeg = Math.max(-28, Math.min(28, tiltY));
    if (typeof x === 'number' && typeof y === 'number') {
      setPosition(x, y, { trail: visible && trail });
    }
  };

  const setFlip = (f) => { flipX = Boolean(f); };

  const dartAway = (audio) => {
    if (!alive) return;
    setMood('laugh');
    react('dart', { duration: 750 });
    audio?.playSpiritVoice?.('escape');
    root.classList.add('sp-dart-away');
    spawnDust(14, 62);
  };

  const tick = (now) => {
    if (!alive) return;
    const t = (now - t0) / 1000;
    const bob = Math.sin(t * 2.8) * 5.5;
    const breathX = 1 + Math.sin(t * 3.4) * 0.036;
    const breathY = 1 - Math.sin(t * 3.4) * 0.036;
    const idleTilt = Math.sin(t * 1.9) * 3.8;
    tiltDeg *= 0.90;
    tiltYDeg += (targetTiltYDeg - tiltYDeg) * 0.16;
    targetTiltYDeg *= 0.92;
    turnSquash *= 0.88;
    squashAmt *= 0.86;
    const sq = Math.max(squashAmt, turnSquash);
    const sqX = 1 + Math.sin(t * 24) * sq * 0.24 + sq * 0.12;
    const sqY = 1 - Math.sin(t * 24) * sq * 0.18 - sq * 0.10;
    const dizzyRoll = mood === 'dizzy' ? Math.sin(t * 6.5) * 10 : mood === 'struggle' ? Math.sin(t * 19) * 11 : 0;
    const jitterX = mood === 'struggle' ? Math.sin(t * 38) * 3.5 : 0;
    const totalTilt = tiltDeg + idleTilt + dizzyRoll;
    const sx = (flipX ? -1 : 1) * breathX * baseScale * sqX;
    const sy = breathY * baseScale * sqY;
    motionEl.style.transform = `translate3d(${jitterX.toFixed(2)}px, ${bob.toFixed(2)}px, 0) perspective(600px) rotateY(${tiltYDeg.toFixed(2)}deg) rotate(${totalTilt.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    el: root,
    setMood,
    react,
    say,
    spawnDust,
    setPosition,
    set25D,
    triggerSquash,
    setFlip,
    dartAway,
    hideBubble() { clearTimeout(bubbleTimer); bubbleEl.hidden = true; },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(reactTimer);
      clearTimeout(bubbleTimer);
      clearTimeout(talkTimer);
      root.remove();
    },
  };
}
