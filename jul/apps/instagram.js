/**
 * Scen 7 — Instagram Live (ORDER #016):
 * Pixelklistrade SVG-konturmarkeringar direkt längs de 4 verkliga objekten i jul/assets/instagram-bg.webp
 * (exakt object-fit: cover-kompensation via computeCoverTransform) + kunskaps-/uteslutningsfrågor
 * där samma gömställe kan återkomma med en ny, oanvänd ledtråd.
 *   Fas 1 ('riddle'): 1 ren gåtbubbla från @swish_anden + 4 integrerade SVG-konturglöder i rummet.
 *   Fas 2 ('shoot'):  Konturerna tonas ner helt och anden hoppar fram vid objektet -> skjut glöggpilen!
 */
import { createApp } from './common.js';
import { rand, el, assetUrl } from '../util.js';
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const IG_BG_WIDTH = 756;
export const IG_BG_HEIGHT = 1344;

/**
 * Uppmätta från jul/assets/instagram-bg.webp (756×1344 px).
 * Alla 4 objekt och deras träffpunkter ligger synliga även i stående 9:19.5 (390×844) cover-utsnitt.
 */
export const IG_HOTSPOTS = [
  {
    id: 'fonster',
    label: 'Fönstret',
    x: 0.175,
    y: 0.350,
    polygon: [
      [0.005, 0.206],
      [0.245, 0.232],
      [0.245, 0.472],
      [0.005, 0.478],
    ],
  },
  {
    id: 'fatolj',
    label: 'Fåtöljen',
    x: 0.185,
    y: 0.580,
    polygon: [
      [0.005, 0.480],
      [0.118, 0.476],
      [0.150, 0.495],
      [0.162, 0.526],
      [0.286, 0.538],
      [0.298, 0.562],
      [0.290, 0.655],
      [0.258, 0.688],
      [0.240, 0.662],
      [0.005, 0.688],
    ],
  },
  {
    id: 'gran',
    label: 'Granen',
    x: 0.515,
    y: 0.485,
    polygon: [
      [0.517, 0.335],
      [0.550, 0.392],
      [0.588, 0.440],
      [0.625, 0.502],
      [0.656, 0.562],
      [0.605, 0.586],
      [0.515, 0.598],
      [0.415, 0.586],
      [0.365, 0.562],
      [0.402, 0.502],
      [0.442, 0.442],
      [0.485, 0.392],
    ],
  },
  {
    id: 'spis',
    label: 'Öppna spisen',
    x: 0.840,
    y: 0.545,
    polygon: [
      [0.768, 0.422],
      [0.995, 0.418],
      [0.995, 0.660],
      [0.788, 0.644],
      [0.788, 0.488],
      [0.768, 0.454],
    ],
  },
];

export const IG_QUESTION_POOL = {
  fonster: [
    {
      id: 'fonster-1',
      target: 'fonster',
      riddle: 'Mitt gömställe är tillverkat av upphettad kiselsand som kylts ner till ett genomskinligt, fast ämne.',
      soundType: 'shiver',
    },
    {
      id: 'fonster-2',
      target: 'fonster',
      riddle: 'Här skiljs varm inneluft från vinterkyla av en yta som kan få kondens – men släpper igenom både månsken och blickar.',
      soundType: 'shiver',
    },
  ],
  spis: [
    {
      id: 'spis-1',
      target: 'spis',
      riddle: 'Här pågår en exoterm förbränning där trä omvandlas till koldioxid, vattenånga och strålningsvärme.',
      soundType: 'hot',
    },
    {
      id: 'spis-2',
      target: 'spis',
      riddle: 'Mitt gömställe är murat i eldfast material och kopplat till en vertikal rökkanal upp genom taket.',
      soundType: 'hot',
    },
  ],
  gran: [
    {
      id: 'gran-1',
      target: 'gran',
      riddle: 'Jag gömmer mig i en barrväxt ur släktet Picea som bildar kåda och behåller klorofyllet i minusgrader.',
      soundType: 'laugh',
    },
    {
      id: 'gran-2',
      target: 'gran',
      riddle: 'Mitt gömställe har vaxade barr som minskar avdunstning, sköter fotosyntes på sommaren och saknar rötter här inne.',
      soundType: 'laugh',
    },
  ],
  fatolj: [
    {
      id: 'fatolj-1',
      target: 'fatolj',
      riddle: 'Jag vilar i en stoppad konstruktion av ram, fjädring och textil – byggd för att avlasta ryggraden för en person.',
      soundType: 'laugh',
    },
    {
      id: 'fatolj-2',
      target: 'fatolj',
      riddle: 'Det här objektet har ryggstöd och två armstöd men saknar helt hjul, motor och glas.',
      soundType: 'laugh',
    },
  ],
};

export const IG_RIDDLES = Object.values(IG_QUESTION_POOL).flat();

/**
 * Exakt matematisk kompensation för CSS `background-size: cover; background-position: center`
 * (motsvarar `object-fit: cover`). Omvandlar normaliserade bildkoordinater [0..1] till scenpixlar.
 */
export function computeCoverTransform(stageW, stageH, imgW = IG_BG_WIDTH, imgH = IG_BG_HEIGHT) {
  const sw = Math.max(1, Number(stageW) || 1);
  const sh = Math.max(1, Number(stageH) || 1);
  const iw = Math.max(1, Number(imgW) || IG_BG_WIDTH);
  const ih = Math.max(1, Number(imgH) || IG_BG_HEIGHT);
  const scale = Math.max(sw / iw, sh / ih);
  const renderedW = iw * scale;
  const renderedH = ih * scale;
  const offsetX = (sw - renderedW) / 2;
  const offsetY = (sh - renderedH) / 2;
  return {
    stageW: sw,
    stageH: sh,
    imgW: iw,
    imgH: ih,
    scale,
    renderedW,
    renderedH,
    offsetX,
    offsetY,
    viewBox: `0 0 ${sw} ${sh}`,
    transform: `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)}) scale(${scale.toFixed(6)})`,
    toStage: (nx, ny) => ({
      x: offsetX + nx * renderedW,
      y: offsetY + ny * renderedH,
    }),
    toNorm: (px, py) => ({
      x: (px - offsetX) / renderedW,
      y: (py - offsetY) / renderedH,
    }),
  };
}

function shuffled(arr, rng) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Bygger 3 rundor där minst ett gömställe återkommer i två olika rundor,
 * alltid med en ny, oanvänd kunskapsfråga från objektets frågepool.
 */
export function buildInstagramRounds(rng = Math.random) {
  const safeRng = typeof rng === 'function' ? rng : Math.random;
  const ids = IG_HOTSPOTS.map((h) => h.id);
  const repeatId = ids[Math.min(ids.length - 1, Math.floor(safeRng() * ids.length))];
  const others = ids.filter((id) => id !== repeatId);
  const otherId = others[Math.min(others.length - 1, Math.floor(safeRng() * others.length))];

  const patterns = [
    [repeatId, otherId, repeatId],
    [repeatId, repeatId, otherId],
    [otherId, repeatId, repeatId],
  ];
  const order = patterns[Math.min(patterns.length - 1, Math.floor(safeRng() * patterns.length))];

  const queues = new Map();
  for (const id of ids) {
    queues.set(id, shuffled(IG_QUESTION_POOL[id] || [], safeRng));
  }
  const usedIds = new Set();

  return order.map((targetId) => {
    const pool = queues.get(targetId) || [];
    let q = pool.find((item) => !usedIds.has(item.id));
    if (!q) q = (IG_QUESTION_POOL[targetId] || IG_RIDDLES)[0];
    usedIds.add(q.id);
    return { ...q };
  });
}

export const IG_ROUNDS = buildInstagramRounds(() => 0.12);
const TOTAL_HITS = 3;

const hotspotById = (id) => IG_HOTSPOTS.find((h) => h.id === id) || IG_HOTSPOTS[0];

export function mount(ctx) {
  let stageEl = null, svgEl = null, worldG = null, actorsEl = null, heartsEl = null, fxEl = null, dartLayer = null;
  let viewersEl = null, sendFill = null, hudRightEl = null, bubbleEl = null, toastEl = null;
  let spiritBtn = null;
  const objNodes = new Map();
  let errBox = null;
  let imgW = IG_BG_WIDTH, imgH = IG_BG_HEIGHT;
  let cover = computeCoverTransform(390, 800, imgW, imgH);
  let ro = null;

  const showErr = (host, err) => {
    if (!host || errBox) return;
    errBox = el('div', 'ig-err', `Instagram Live-fel: ${err?.message || err}`);
    host.appendChild(errBox);
  };

  const syncCover = () => {
    if (!stageEl || !svgEl) return;
    const w = stageEl.clientWidth || window.innerWidth || 390;
    const h = stageEl.clientHeight || window.innerHeight || 800;
    cover = computeCoverTransform(w, h, imgW, imgH);
    svgEl.setAttribute('viewBox', cover.viewBox);
    svgEl.setAttribute('width', String(cover.stageW));
    svgEl.setAttribute('height', String(cover.stageH));
    if (worldG) worldG.setAttribute('data-cover-transform', cover.transform);
    for (const spot of IG_HOTSPOTS) {
      const node = objNodes.get(spot.id);
      if (!node) continue;
      const pts = spot.polygon
        .map(([nx, ny]) => {
          const p = cover.toStage(nx, ny);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
      node.hit.setAttribute('points', pts);
      node.glow.setAttribute('points', pts);
      node.contour.setAttribute('points', pts);
    }
  };

  const shootDart = (px, py, hitReal) => {
    if (!dartLayer || !stageEl) return;
    const w = stageEl.clientWidth || window.innerWidth || 390;
    const h = stageEl.clientHeight || window.innerHeight || 700;
    const sx = w * 0.5, sy = h * 0.92;
    const ang = Math.atan2(py - sy, px - sx) * (180 / Math.PI) + 90;
    const dart = el('div', 'ig-dart', '🏹');
    dart.style.left = sx + 'px';
    dart.style.top = sy + 'px';
    dart.style.transform = `translate(-50%,-50%) rotate(${ang.toFixed(1)}deg)`;
    dartLayer.appendChild(dart);
    requestAnimationFrame(() => {
      dart.style.transform = `translate(${(px - sx - 16).toFixed(1)}px, ${(py - sy - 16).toFixed(1)}px) rotate(${ang.toFixed(1)}deg) scale(0.75)`;
      dart.style.opacity = '0.2';
    });
    setTimeout(() => {
      dart.remove();
      if (hitReal) {
        const burst = el('div', 'ig-burst');
        burst.style.left = px + 'px';
        burst.style.top = py + 'px';
        dartLayer.appendChild(burst);
        setTimeout(() => burst.remove(), 380);
      }
    }, 150);
  };

  try {
    return createApp({
      ctx,
      title: '📷 Instagram Live',
      bg: 'instagram-bg.webp',
      fullBody: true,
      init(help) {
        const total = help ? 38 : 30;
        const rounds = buildInstagramRounds(Math.random);
        const spot = hotspotById(rounds[0].target);
        return {
          status: 'play',
          t: 0,
          total,
          time: total,
          rounds,
          round: 0,
          phase: 'riddle', // 'riddle' | 'shoot'
          hits: 0,
          totalHits: TOTAL_HITS,
          pen: 0,
          send: 0,
          help: Boolean(help),
          spiritMood: 'laugh',
          spiritMoodT: 0,
          spiritPos: { x: spot.x, y: spot.y },
          wrongHotspot: null,
          wrongT: 0,
          flashHotspot: null,
          flashT: 0,
          toast: '',
          toastT: 0,
          viewers: 1240,
          hearts: [],
          glitter: [],
          fx: [],
        };
      },
      reduce(s, a) {
        try {
          if (a.type === 'nisse') {
            s.help = true;
            s.time += 6;
            s.total += 6;
            return s;
          }
          if (a.type === 'tick') {
            const dt = Math.min(0.05, a.dt || 0.016);
            s.t += dt;
            if (s.spiritMoodT > 0) s.spiritMoodT = Math.max(0, s.spiritMoodT - dt);
            if (s.wrongT > 0) {
              s.wrongT = Math.max(0, s.wrongT - dt);
              if (s.wrongT === 0) s.wrongHotspot = null;
            }
            if (s.flashT > 0) {
              s.flashT = Math.max(0, s.flashT - dt);
              if (s.flashT === 0) s.flashHotspot = null;
            }
            if (s.toastT > 0) {
              s.toastT = Math.max(0, s.toastT - dt);
              if (s.toastT === 0) s.toast = '';
            }
            if (s.phase === 'shoot' && Math.random() < dt * 8) {
              s.glitter.push({ x: s.spiritPos.x + rand(-0.04, 0.04), y: s.spiritPos.y + rand(-0.04, 0.04), t: 0 });
            }
            s.glitter = s.glitter.filter((g) => (g.t += dt) < 0.55);
            if (Math.random() < dt * 3) s.hearts.push({ x: rand(0.78, 0.94), y: 0.86, v: rand(0.14, 0.25), p: rand(0, 6) });
            for (const hh of s.hearts) hh.y -= hh.v * dt;
            s.hearts = s.hearts.filter((hh) => hh.y > 0.18);
            s.viewers += Math.round(rand(-2, 7));
            s.fx = s.fx.filter((f) => (f.t += dt) < 0.85);
            s.time -= dt;
            s.send = Math.min(100, Math.max(0, (1 - s.time / s.total) * 100 + s.pen));
            if (s.send >= 100 || s.time <= 0) {
              s.status = 'lose';
              s.loseMsg = 'Sändningen gick ut — anden hann skicka!';
            }
          }
          if (a.type === 'pickHotspot' && s.status === 'play' && s.phase === 'riddle') {
            ctx.audio.unlock?.();
            const rd = s.rounds[s.round];
            if (!rd) return s;
            if (a.hotspotId === rd.target) {
              const spot = hotspotById(rd.target);
              s.phase = 'shoot';
              s.flashHotspot = rd.target;
              s.flashT = 0.45;
              s.wrongHotspot = null;
              s.toast = '';
              s.toastT = 0;
              s.spiritPos = { x: spot.x, y: spot.y };
              s.spiritMood = 'shock';
              s.spiritMoodT = 1.2;
              ctx.audio.sfx('glitter');
              ctx.audio.playSpiritVoice?.('shock');
              for (let i = 0; i < 8; i++) {
                s.hearts.push({ x: rand(0.22, 0.88), y: rand(0.62, 0.9), v: rand(0.18, 0.34), p: rand(0, 6) });
              }
              s.fx.push({ x: spot.x, y: spot.y, t: 0, txt: 'AVSLÖJAD! SKJUT! 🎯', combo: true });
            } else {
              s.pen += 10;
              s.wrongHotspot = a.hotspotId;
              s.wrongT = 0.42;
              s.toast = 'Haha, kallt! Läs ledtråden igen...';
              s.toastT = 1.8;
              ctx.audio.sfx('tap');
              ctx.audio.playSpiritVoice?.('laugh');
            }
          }
          if (a.type === 'tapSpirit' && s.status === 'play' && s.phase === 'shoot') {
            ctx.audio.unlock?.();
            ctx.audio.sfx('dart');
            s.hits++;
            s.spiritMood = s.hits >= s.totalHits ? 'dizzy' : 'shock';
            s.spiritMoodT = 0.85;
            ctx.audio.sfx('glitter');
            ctx.audio.playSpiritVoice?.(s.hits >= s.totalHits ? 'dizzy' : 'hit');
            s.fx.push({ x: s.spiritPos.x, y: s.spiritPos.y, t: 0, txt: `✨ ${s.hits}/${s.totalHits}` });

            if (s.hits >= s.totalHits) {
              s.status = 'win';
              ctx.audio.sfx('chime', 3);
            } else {
              s.round = Math.min(s.rounds.length - 1, s.round + 1);
              s.phase = 'riddle';
              const nextRd = s.rounds[s.round];
              const nextSpot = hotspotById(nextRd.target);
              s.spiritPos = { x: nextSpot.x, y: nextSpot.y };
              ctx.audio.playSpiritVoice?.('talk', { delay: 0.16 });
            }
          }
          if (a.type === 'miss' && s.status === 'play') {
            ctx.audio.sfx('dart');
          }
        } catch (err) {
          showErr(stageEl, err);
        }
        return s;
      },
      setup(view, dispatch, getState) {
        preloadSpiritPoses();
        stageEl = el('div', 'ig-stage');

        // Responsivt transparent SVG-lager ovanpå instagram-bg.webp med exact object-fit: cover-kompensation
        svgEl = document.createElementNS(SVG_NS, 'svg');
        svgEl.setAttribute('class', 'ig-svg');
        svgEl.setAttribute('aria-label', 'Rumsobjekt');
        worldG = document.createElementNS(SVG_NS, 'g');
        worldG.setAttribute('class', 'ig-svg-world');
        svgEl.appendChild(worldG);

        for (const spot of IG_HOTSPOTS) {
          const g = document.createElementNS(SVG_NS, 'g');
          g.setAttribute('class', 'ig-obj');
          g.setAttribute('data-hotspot', spot.id);
          g.setAttribute('role', 'button');
          g.setAttribute('tabindex', '0');
          g.setAttribute('aria-label', spot.label);

          const glow = document.createElementNS(SVG_NS, 'polygon');
          glow.setAttribute('class', 'ig-glow');

          const contour = document.createElementNS(SVG_NS, 'polygon');
          contour.setAttribute('class', 'ig-contour');

          const hit = document.createElementNS(SVG_NS, 'polygon');
          hit.setAttribute('class', 'ig-hit');

          g.append(glow, contour, hit);
          const pick = (e) => {
            e.stopPropagation();
            dispatch({ type: 'pickHotspot', hotspotId: spot.id });
          };
          g.addEventListener('click', pick);
          g.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              pick(e);
            }
          });

          worldG.appendChild(g);
          objNodes.set(spot.id, { g, glow, contour, hit });
        }

        actorsEl = el('div', 'ig-actors');
        heartsEl = el('div', 'ig-hearts');
        fxEl = el('div', 'ig-fx');
        dartLayer = el('div', 'ig-darts');
        const hud = el('div', 'ig-live', '<span class="live-badge">LIVE</span><span class="viewers">👁 <b class="vw">1 240</b> tittare</span>');
        hudRightEl = el('div', 'ig-hud-right', `⏱ 30.0 s   🎯 0/${TOTAL_HITS}`);
        const send = el('div', 'ig-send', '<div class="lbl" style="color:#fff">AVSLÖJA & KAPA LIVE-SÄNDNINGEN</div><div class="bar"><i></i></div>');
        toastEl = el('div', 'ig-toast');
        toastEl.hidden = true;
        bubbleEl = el('div', 'ig-riddle-bubble');

        // Äkta anden (visas & skjuts i fas 'shoot')
        spiritBtn = el('button', 'ig-actor real ig-revealed-spirit');
        spiritBtn.type = 'button';
        spiritBtn.hidden = true;
        spiritBtn.setAttribute('aria-label', 'Swish-anden');
        spiritBtn.innerHTML = `<img src="${assetUrl(spiritPoseName('shock'))}" alt="" draggable="false">`;
        spiritBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          const cur = getState();
          const sp = cover.toStage(cur.spiritPos.x, cur.spiritPos.y);
          shootDart(sp.x, sp.y, cur.phase === 'shoot');
          dispatch({ type: 'tapSpirit' });
        });
        actorsEl.appendChild(spiritBtn);

        stageEl.append(svgEl, actorsEl, heartsEl, fxEl, dartLayer, hud, hudRightEl, send, toastEl, bubbleEl);
        view.body.appendChild(stageEl);

        viewersEl = hud.querySelector('.vw');
        sendFill = send.querySelector('i');
        view.stageEl = stageEl;

        // Läs av verklig naturalWidth/naturalHeight om bilden laddar i webbläsare
        const probe = new Image();
        probe.onload = () => {
          if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
            imgW = probe.naturalWidth;
            imgH = probe.naturalHeight;
            syncCover();
          }
        };
        probe.src = assetUrl('instagram-bg.webp');

        syncCover();
        const onResize = () => syncCover();
        window.addEventListener('resize', onResize);
        window.addEventListener('orientationchange', onResize);
        if (typeof ResizeObserver === 'function') {
          ro = new ResizeObserver(onResize);
          ro.observe(stageEl);
        }
        view.cleanup = () => {
          window.removeEventListener('resize', onResize);
          window.removeEventListener('orientationchange', onResize);
          ro?.disconnect();
        };

        ctx.audio.playSpiritVoice?.('talk', { delay: 0.15 });
        view.onRestart = () => {
          ctx.audio.playSpiritVoice?.('talk', { delay: 0.15 });
        };

        stageEl.addEventListener('pointerdown', (e) => {
          if (e.target.closest?.('.ig-actor') || e.target.closest?.('.ig-obj')) return;
          const r = stageEl.getBoundingClientRect();
          const px = r.width ? e.clientX - r.left : (stageEl.clientWidth || 390) * 0.5;
          const py = r.height ? e.clientY - r.top : (stageEl.clientHeight || 700) * 0.5;
          shootDart(px, py, false);
          dispatch({ type: 'miss' });
        });
      },
      render(s) {
        try {
          const w = stageEl.clientWidth || window.innerWidth || 390;
          const h = stageEl.clientHeight || window.innerHeight || 700;
          if (w !== cover.stageW || h !== cover.stageH) syncCover();
          const rd = s.rounds[s.round] || s.rounds[0];

          // SVG-konturer aktiva i 'riddle', nedtonade (pointer-events: none) i 'shoot'
          svgEl.classList.toggle('shoot', s.phase !== 'riddle');
          for (const spot of IG_HOTSPOTS) {
            const node = objNodes.get(spot.id);
            if (!node) continue;
            node.g.classList.toggle('is-wrong', s.wrongHotspot === spot.id && s.wrongT > 0);
            node.g.classList.toggle('is-flash', s.flashHotspot === spot.id && s.flashT > 0);
            node.g.classList.toggle('is-help', Boolean(s.help && s.phase === 'riddle' && rd && rd.target === spot.id));
          }

          // Avslöjad ande exakt på objektets bildkoordinat (object-fit: cover-kompenserad)
          spiritBtn.hidden = s.phase !== 'shoot';
          if (s.phase === 'shoot') {
            const sp = cover.toStage(s.spiritPos.x, s.spiritPos.y);
            const sx = Math.max(46, Math.min(w - 46, sp.x));
            const sy = Math.max(64, Math.min(h - 90, sp.y));
            const bob = Math.sin(s.t * 4.2) * 5;
            spiritBtn.style.transform = `translate3d(${(sx - 48).toFixed(1)}px, ${(sy - 48 + bob).toFixed(1)}px, 0) scale(1.18)`;
            const mood = s.spiritMoodT > 0 ? s.spiritMood : 'shock';
            const wantSrc = assetUrl(spiritPoseName(mood));
            const imgEl = spiritBtn.querySelector('img');
            if (imgEl && imgEl.getAttribute('src') !== wantSrc) imgEl.setAttribute('src', wantSrc);
          }

          // Endast EN ren, lättläst gåtbubbla åt gången
          if (bubbleEl) {
            if (s.phase === 'riddle') {
              bubbleEl.innerHTML = `<span class="ig-riddle-who">@swish_anden · ${s.round + 1}/${s.rounds.length}</span><span class="ig-riddle-txt">${rd.riddle}</span>`;
              bubbleEl.classList.remove('shoot');
            } else {
              bubbleEl.innerHTML = `<span class="ig-riddle-who">🎯 Avslöjad!</span><span class="ig-riddle-txt">Tryck på anden för att skjuta glöggpilen!</span>`;
              bubbleEl.classList.add('shoot');
            }
          }

          if (toastEl) {
            toastEl.hidden = !(s.toast && s.toastT > 0);
            if (!toastEl.hidden) toastEl.textContent = s.toast;
          }

          if (hudRightEl) hudRightEl.textContent = `⏱ ${Math.max(0, s.time).toFixed(1)} s   🎯 ${s.hits}/${s.totalHits}`;
          if (viewersEl) viewersEl.textContent = String(s.viewers).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          if (sendFill) sendFill.style.width = (s.send || 0) + '%';
          if (heartsEl) {
            heartsEl.innerHTML = s.hearts.map((hh) =>
              `<div class="ig-heart" style="left:${(hh.x * 100 + Math.sin(s.t * 3 + hh.p) * 2.5).toFixed(1)}%;top:${(hh.y * 100).toFixed(1)}%;opacity:${Math.min(1, (hh.y - 0.18) * 3).toFixed(2)}">❤️</div>`
            ).join('');
          }
          if (fxEl) {
            fxEl.innerHTML =
              s.glitter.map((g) => {
                const gp = cover.toStage(g.x, g.y);
                return `<div class="ig-glitter" style="left:${gp.x.toFixed(1)}px;top:${gp.y.toFixed(1)}px;opacity:${(1 - g.t / 0.55).toFixed(2)}"></div>`;
              }).join('') +
              s.fx.map((f) => {
                const fp = cover.toStage(f.x, f.y);
                const fxX = Math.max(76, Math.min(w - 76, fp.x));
                const fxY = Math.max(84, fp.y - 28 - f.t * 36);
                return `<div class="ig-fx-item${f.combo ? ' ig-combo' : ''}" style="left:${fxX.toFixed(1)}px;top:${fxY.toFixed(1)}px;opacity:${(1 - f.t / 0.85).toFixed(2)}">${f.txt}</div>`;
              }).join('');
          }
        } catch (err) {
          showErr(stageEl, err);
        }
      },
    });
  } catch (err) {
    const fallback = el('div', 'app');
    showErr(fallback, err);
    return { el: fallback, getState: () => ({ status: 'error' }), dispatch: () => {}, destroy: () => fallback.remove() };
  }
}
