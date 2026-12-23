export const $ = (sel, root = document) => root.querySelector(sel);
export function el(tag, cls = '', html = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);

export function shake(node) {
  node.classList.remove('shake');
  void node.offsetWidth;
  node.classList.add('shake');
  if (navigator.vibrate) navigator.vibrate(60);
}

/** Fullskärms-canvas som följer storleken (DPR-skalad). Returnerar {c, g, w, h}. */
export function fullCanvas(parent) {
  const c = el('canvas', 'fill');
  parent.appendChild(c);
  const o = { c, g: c.getContext('2d'), w: 0, h: 0 };
  const fit = () => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    o.w = parent.clientWidth || window.innerWidth;
    o.h = parent.clientHeight || window.innerHeight;
    c.width = o.w * d;
    c.height = o.h * d;
    o.g.setTransform(d, 0, 0, d, 0, 0);
  };
  fit();
  o.fit = fit;
  window.addEventListener('resize', fit);
  // Vyn kan bli synlig/ändra storlek efter skapandet (t.ex. app som monteras i DOM efteråt).
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => fit()); ro.observe(parent); }
  const raf = requestAnimationFrame(fit);
  o.destroy = () => { window.removeEventListener('resize', fit); ro?.disconnect(); cancelAnimationFrame(raf); };
  return o;
}

const IMGS = new Map();
/** URL till en fil i jul/assets/. */
export const assetUrl = (name) => new URL('./assets/' + name, import.meta.url).href;
/** Cachad bildladdning; returnerar Image (kan vara ofärdig — kolla .complete / isReady). */
export function img(name) {
  let i = IMGS.get(name);
  if (!i) {
    i = new Image();
    i.decoding = 'async';
    i.src = assetUrl(name);
    IMGS.set(name, i);
  }
  return i;
}
export const isReady = (i) => !!i && i.complete && i.naturalWidth > 0;

/**
 * Ritar en självlysande WebP-sprite (mix-blend screen + mjuk radial glöd, aldrig fyrkantiga kanter).
 * Faller tillbaka på ritade formen om bilden inte hunnit laddas.
 */
export function drawSprite(g, name, x, y, size, t = 0, opt = {}) {
  const im = img(name);
  if (!isReady(im)) { opt.fallback?.(); return false; }
  const a = opt.alpha ?? 1;
  const bob = opt.bob === false ? 0 : Math.sin(t * 3) * size * 0.04;
  const rot = opt.rot ?? (opt.bob === false ? 0 : Math.sin(t * 2) * 0.06);
  const ar = im.naturalWidth / im.naturalHeight;
  const w = size * 2 * (ar > 1 ? 1 : ar), h = w / ar;
  g.save();
  g.globalAlpha = a;
  g.translate(x, y + bob);
  const glow = g.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 1.7);
  glow.addColorStop(0, (opt.glow || '#7dffb0') + '66');
  glow.addColorStop(1, '#0000');
  g.fillStyle = glow;
  g.beginPath(); g.arc(0, 0, size * 1.7, 0, 7); g.fill();
  g.rotate(rot);
  if (opt.flip) g.scale(-1, 1);
  if (opt.sx || opt.sy) g.scale(opt.sx ?? 1, opt.sy ?? 1);
  g.globalCompositeOperation = opt.blend ?? 'screen';
  if (opt.round) { g.beginPath(); g.arc(0, 0, Math.min(w, h) / 2, 0, 7); g.clip(); }
  g.drawImage(im, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}

/** Swish-anden: äkta alpha-WebP-sprite (normal blend), ritad SVG-figur som reserv. */
export function drawSpiritArt(g, x, y, r, t, opt = {}) {
  const pose = opt.pose || 'swish-spirit-idle.webp';
  const ok = drawSprite(g, pose, x, y - r * 0.1, r * 1.5, t, {
    alpha: opt.alpha,
    glow: opt.color,
    blend: 'source-over',
    flip: opt.flip,
    sx: opt.sx,
    sy: opt.sy,
  });
  if (!ok) drawSpirit(g, x, y, r, t, opt);
}

/** Ritar den lilla Swish-anden (glödande grön/vit siluett). */
export function drawSpirit(g, x, y, r, t, opt = {}) {
  g.save();
  g.translate(x, y);
  g.globalAlpha = opt.alpha ?? 1;
  const glow = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2);
  glow.addColorStop(0, (opt.color || '#7dffb0') + 'aa');
  glow.addColorStop(1, '#0000');
  g.fillStyle = glow;
  g.beginPath(); g.arc(0, 0, r * 2, 0, 7); g.fill();
  const wob = Math.sin(t * 6) * r * 0.08;
  g.fillStyle = opt.body || '#f4fff8';
  g.beginPath();
  g.moveTo(-r * 0.8, r * 0.9 + wob);
  g.quadraticCurveTo(-r * 1.1, -r * 0.2, -r * 0.6, -r * 0.7);
  g.quadraticCurveTo(0, -r * 1.3, r * 0.6, -r * 0.7);
  g.quadraticCurveTo(r * 1.1, -r * 0.2, r * 0.8, r * 0.9 - wob);
  for (let i = 0; i < 4; i++) g.quadraticCurveTo(r * (0.55 - i * 0.37), r * (1.35 + (i % 2) * 0.1), r * (0.8 - (i + 1) * 0.4), r * 0.9 + (i % 2 ? wob : -wob));
  g.closePath();
  g.fill();
  // ögon
  const blink = opt.wink && Math.sin(t * 3) > 0.7;
  g.fillStyle = '#10301f';
  g.beginPath(); g.ellipse(-r * 0.28, -r * 0.2, r * 0.1, r * 0.14, 0, 0, 7); g.fill();
  if (blink) { g.fillRect(r * 0.18, -r * 0.2, r * 0.22, r * 0.04); }
  else { g.beginPath(); g.ellipse(r * 0.28, -r * 0.2, r * 0.1, r * 0.14, 0, 0, 7); g.fill(); }
  g.beginPath(); g.arc(0, r * 0.1, r * 0.17, 0, Math.PI); g.fill();
  // tomteluva
  g.fillStyle = '#d63a3a';
  g.beginPath(); g.moveTo(-r * 0.6, -r * 0.7); g.lineTo(r * 0.1, -r * 1.5); g.lineTo(r * 0.6, -r * 0.7); g.closePath(); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(r * 0.1, -r * 1.5, r * 0.15, 0, 7); g.fill();
  if (opt.shades) { g.fillStyle = '#111'; g.fillRect(-r * 0.5, -r * 0.32, r, r * 0.25); }
  if (opt.hat2) { g.fillStyle = '#3b6fd6'; g.beginPath(); g.moveTo(-r * 0.6, -r * 0.7); g.lineTo(-r * 0.2, -r * 1.55); g.lineTo(r * 0.6, -r * 0.7); g.fill(); }
  g.restore();
}

/** Snöfall i flera parallax-lager. */
export class Snow {
  constructor(n = 120) {
    this.f = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
  }
  draw(g, w, h, dt, wind = 0) {
    g.fillStyle = '#fff';
    for (const s of this.f) {
      s.y += dt * (0.04 + s.z * 0.12);
      s.x += dt * (0.01 + wind) * (0.3 + s.z);
      if (s.y > 1.02) { s.y = -0.02; s.x = Math.random(); }
      if (s.x > 1.02) s.x = -0.02;
      g.globalAlpha = 0.35 + s.z * 0.6;
      g.beginPath();
      g.arc(s.x * w, s.y * h, 0.8 + s.z * 2.4, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}

/** Enkel partikelhantering (glitter/konfetti). */
export class Particles {
  constructor() { this.p = []; }
  burst(x, y, n, o = {}) {
    const cols = o.colors || ['#ffd27a', '#fff', '#7dffb0', '#ff7a7a', '#7ab8ff'];
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), s = rand(o.min || 80, o.max || 380);
      this.p.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 0), life: rand(0.6, 1.4), t: 0, c: cols[i % cols.length], s: rand(2, o.size || 5), g: o.g ?? 300 });
    }
  }
  update(g, dt) {
    this.p = this.p.filter((q) => (q.t += dt) < q.life);
    for (const q of this.p) {
      q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      g.globalAlpha = 1 - q.t / q.life;
      g.fillStyle = q.c;
      g.fillRect(q.x, q.y, q.s, q.s);
    }
    g.globalAlpha = 1;
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
