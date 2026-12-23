/**
 * Scen 7 — Instagram Live (ORDER #015): Avskalat bild- & gåtspel med 4 klickbara objekt i bilden.
 * Behåller rena vardagsrumsgrafiken (instagram-bg.webp), LIVE-headern, stigande hjärtan,
 * glöggpils-skjutkänslan och 2.5D-ande-poser + musikaliska ljudeffekter.
 *   Fas 1 ('riddle'): 1 luftig gåtbubbla från @swish_anden + 4 klickbara objekt (hotspots) i bilden.
 *   Fas 2 ('shoot'):  Rätt objekt blixtrar i guld och avslöjar anden -> skjut med glöggpilen (3 rundor = vinst!).
 */
import { createApp } from './common.js';
import { rand, el, assetUrl } from '../util.js';
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';

export const IG_HOTSPOTS = [
  { id: 'gran', label: 'Granen', icon: '🎄', x: 0.20, y: 0.48 },
  { id: 'spis', label: 'Öppna spisen', icon: '🔥', x: 0.48, y: 0.46 },
  { id: 'fonster', label: 'Fönstret', icon: '🪟', x: 0.76, y: 0.34 },
  { id: 'fatolj', label: 'Fåtöljen', icon: '🛋️', x: 0.76, y: 0.62 },
];

export const IG_RIDDLES = [
  {
    id: 0,
    target: 'spis',
    riddle: 'Jag slukar ved för att leva, men slocknar direkt om du bjuder på något att dricka. Var gömmer jag mig?',
    soundType: 'hot',
  },
  {
    id: 1,
    target: 'fonster',
    riddle: 'Jag skiljer kyla från värme men låter ändå både månsken och nyfikna blickar gå rakt igenom. Var är jag?',
    soundType: 'shiver',
  },
  {
    id: 2,
    target: 'fatolj',
    riddle: 'Jag har både rygg och två armar, men kan varken klappa händerna eller resa mig upp. Hitta mig!',
    soundType: 'laugh',
  },
  {
    id: 3,
    target: 'gran',
    riddle: 'Jag står stadigt på en fot med stjärna i topp och vaktar hemligheter i prasslande papper.',
    soundType: 'laugh',
  },
];

// Kör 3 rappa rundor per omgång (4:e reservgåtan för gran ligger i IG_RIDDLES)
export const IG_ROUNDS = IG_RIDDLES.slice(0, 3);
const TOTAL_HITS = IG_ROUNDS.length; // 3 rundor = 3 träffar till vinst

const hotspotById = (id) => IG_HOTSPOTS.find((h) => h.id === id) || IG_HOTSPOTS[0];

export function mount(ctx) {
  let stageEl = null, hotspotsEl = null, actorsEl = null, heartsEl = null, fxEl = null, dartLayer = null;
  let viewersEl = null, sendFill = null, hudRightEl = null, bubbleEl = null, toastEl = null;
  let spiritBtn = null, hotspotNodes = new Map();
  let errBox = null;

  const showErr = (host, err) => {
    if (!host || errBox) return;
    errBox = el('div', 'ig-err', `Instagram Live-fel: ${err?.message || err}`);
    host.appendChild(errBox);
  };

  const shootDart = (nx, ny, hitReal) => {
    if (!dartLayer || !stageEl) return;
    const w = stageEl.clientWidth || window.innerWidth || 390;
    const h = stageEl.clientHeight || window.innerHeight || 700;
    const sx = w * 0.5, sy = h * 0.92;
    const ex = nx * w, ey = ny * h;
    const ang = Math.atan2(ey - sy, ex - sx) * (180 / Math.PI) + 90;
    const dart = el('div', 'ig-dart', '🏹');
    dart.style.left = sx + 'px';
    dart.style.top = sy + 'px';
    dart.style.transform = `translate(-50%,-50%) rotate(${ang.toFixed(1)}deg)`;
    dartLayer.appendChild(dart);
    requestAnimationFrame(() => {
      dart.style.transform = `translate(${(ex - sx - 16).toFixed(1)}px, ${(ey - sy - 16).toFixed(1)}px) rotate(${ang.toFixed(1)}deg) scale(0.75)`;
      dart.style.opacity = '0.2';
    });
    setTimeout(() => {
      dart.remove();
      if (hitReal) {
        const burst = el('div', 'ig-burst');
        burst.style.left = ex + 'px';
        burst.style.top = ey + 'px';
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
        const r0 = IG_ROUNDS[0];
        const spot = hotspotById(r0.target);
        return {
          status: 'play',
          t: 0,
          total,
          time: total,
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
              s.glitter.push({ x: s.spiritPos.x + rand(-0.05, 0.05), y: s.spiritPos.y + rand(-0.05, 0.05), t: 0 });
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
            const rd = IG_ROUNDS[s.round];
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
              s.toast = 'Haha, kallt! Tänk en gång till...';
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
              s.round = Math.min(IG_ROUNDS.length - 1, s.round + 1);
              s.phase = 'riddle';
              const nextRd = IG_ROUNDS[s.round];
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
        hotspotsEl = el('div', 'ig-hotspots');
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

        // 4 klickbara objekt direkt på vardagsrumsbilden
        for (const spot of IG_HOTSPOTS) {
          const btn = el('button', 'ig-hotspot', `<span class="ig-hs-icon">${spot.icon}</span><span class="ig-hs-lbl">${spot.label}</span>`);
          btn.type = 'button';
          btn.dataset.hotspot = spot.id;
          btn.style.left = `${(spot.x * 100).toFixed(1)}%`;
          btn.style.top = `${(spot.y * 100).toFixed(1)}%`;
          btn.setAttribute('aria-label', spot.label);
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            dispatch({ type: 'pickHotspot', hotspotId: spot.id });
          });
          hotspotsEl.appendChild(btn);
          hotspotNodes.set(spot.id, btn);
        }

        // Äkta anden (visas & skjuts i fas 'shoot')
        spiritBtn = el('button', 'ig-actor real ig-revealed-spirit');
        spiritBtn.type = 'button';
        spiritBtn.hidden = true;
        spiritBtn.setAttribute('aria-label', 'Swish-anden');
        spiritBtn.innerHTML = `<img src="${assetUrl(spiritPoseName('shock'))}" alt="" draggable="false">`;
        spiritBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          const cur = getState();
          shootDart(cur.spiritPos.x, cur.spiritPos.y, cur.phase === 'shoot');
          dispatch({ type: 'tapSpirit' });
        });
        actorsEl.appendChild(spiritBtn);

        stageEl.append(hotspotsEl, actorsEl, heartsEl, fxEl, dartLayer, hud, hudRightEl, send, toastEl, bubbleEl);
        view.body.appendChild(stageEl);

        viewersEl = hud.querySelector('.vw');
        sendFill = send.querySelector('i');
        view.stageEl = stageEl;
        ctx.audio.playSpiritVoice?.('talk', { delay: 0.15 });
        view.onRestart = () => {
          ctx.audio.playSpiritVoice?.('talk', { delay: 0.15 });
        };

        stageEl.addEventListener('pointerdown', (e) => {
          if (e.target.closest?.('.ig-actor') || e.target.closest?.('.ig-hotspot')) return;
          const r = stageEl.getBoundingClientRect();
          const nx = r.width ? (e.clientX - r.left) / r.width : 0.5;
          const ny = r.height ? (e.clientY - r.top) / r.height : 0.5;
          shootDart(nx, ny, false);
          dispatch({ type: 'miss' });
        });
      },
      render(s) {
        try {
          const w = stageEl.clientWidth || window.innerWidth || 390;
          const h = stageEl.clientHeight || window.innerHeight || 700;
          const rd = IG_ROUNDS[s.round] || IG_ROUNDS[0];

          // Hotspots synliga i 'riddle', dolda i 'shoot'
          hotspotsEl.hidden = s.phase !== 'riddle';
          for (const spot of IG_HOTSPOTS) {
            const btn = hotspotNodes.get(spot.id);
            if (!btn) continue;
            btn.classList.toggle('shake', s.wrongHotspot === spot.id && s.wrongT > 0);
            btn.classList.toggle('flash-gold', s.flashHotspot === spot.id && s.flashT > 0);
            btn.classList.toggle('help-target', s.help && s.phase === 'riddle' && rd.target === spot.id);
          }

          // Avslöjad ande i 'shoot'
          spiritBtn.hidden = s.phase !== 'shoot';
          if (s.phase === 'shoot') {
            const bob = Math.sin(s.t * 4.2) * 5;
            spiritBtn.style.transform = `translate3d(${(s.spiritPos.x * w - 48).toFixed(1)}px, ${(s.spiritPos.y * h - 48 + bob).toFixed(1)}px, 0) scale(1.18)`;
            const mood = s.spiritMoodT > 0 ? s.spiritMood : 'shock';
            const wantSrc = assetUrl(spiritPoseName(mood));
            const imgEl = spiritBtn.querySelector('img');
            if (imgEl && imgEl.getAttribute('src') !== wantSrc) imgEl.setAttribute('src', wantSrc);
          }

          // Endast EN ren, luftig gåtbubbla åt gången
          if (bubbleEl) {
            if (s.phase === 'riddle') {
              bubbleEl.innerHTML = `<span class="ig-riddle-who">@swish_anden · ${s.round + 1}/${IG_ROUNDS.length}</span><span class="ig-riddle-txt">${rd.riddle}</span>`;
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
              s.glitter.map((g) => `<div class="ig-glitter" style="left:${(g.x * 100).toFixed(1)}%;top:${(g.y * 100).toFixed(1)}%;opacity:${(1 - g.t / 0.55).toFixed(2)}"></div>`).join('') +
              s.fx.map((f) => `<div class="ig-fx-item${f.combo ? ' ig-combo' : ''}" style="left:${(f.x * 100).toFixed(1)}%;top:${(f.y * 100 - 8 - f.t * 6).toFixed(1)}%;opacity:${(1 - f.t / 0.85).toFixed(2)}">${f.txt}</div>`).join('');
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
