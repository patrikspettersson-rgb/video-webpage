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
  let tiltDeg = 0;
  let flipX = false;

  const setMood = (nextMood = 'idle') => {
    mood = nextMood;
    root.dataset.mood = mood;
    const url = spiritPoseUrl(mood);
    if (imgEl.getAttribute('src') !== url) imgEl.setAttribute('src', url);
  };

  const spawnDust = (count = 6, spread = 34) => {
    if (!alive) return;
    for (let i = 0; i < count; i++) {
      const p = el('span', 'spirit-dust');
      const ang = Math.random() * Math.PI * 2;
      const dist = 12 + Math.random() * spread;
      p.style.setProperty('--dx', `${(Math.cos(ang) * dist).toFixed(1)}px`);
      p.style.setProperty('--dy', `${(Math.sin(ang) * dist - 10).toFixed(1)}px`);
      p.style.left = `${50 + (Math.random() - 0.5) * 28}%`;
      p.style.top = `${50 + (Math.random() - 0.5) * 28}%`;
      particlesEl.appendChild(p);
      setTimeout(() => p.remove(), 620);
    }
  };

  const react = (type = 'laugh', optsReact = {}) => {
    if (!alive) return;
    clearTimeout(reactTimer);
    if (type === 'laugh' || type === 'shock' || type === 'dizzy' || type === 'idle') {
      setMood(type);
    } else if (type === 'hit') {
      setMood('shock');
    } else if (type === 'shiver') {
      setMood('shock');
    } else if (type === 'dart') {
      setMood('laugh');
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
    if (sayOpts.voice !== false && audio?.playSpiritVoice) {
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

  const setPosition = (xPx, yPx) => {
    if (lastX !== null) {
      const dx = xPx - lastX;
      if (Math.abs(dx) > 0.6) {
        tiltDeg = Math.max(-14, Math.min(14, dx * 0.9));
        flipX = dx < -1.5 ? true : dx > 1.5 ? false : flipX;
      }
    }
    lastX = xPx;
    root.style.left = `${xPx.toFixed(1)}px`;
    root.style.top = `${yPx.toFixed(1)}px`;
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
    const bob = Math.sin(t * 2.8) * 5;
    const breathX = 1 + Math.sin(t * 3.4) * 0.032;
    const breathY = 1 - Math.sin(t * 3.4) * 0.032;
    const idleTilt = Math.sin(t * 1.9) * 3.5;
    tiltDeg *= 0.92;
    const totalTilt = tiltDeg + idleTilt;
    const sx = (flipX ? -1 : 1) * breathX;
    motionEl.style.transform = `translate3d(0, ${bob.toFixed(2)}px, 0) rotate(${totalTilt.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${breathY.toFixed(4)})`;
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
