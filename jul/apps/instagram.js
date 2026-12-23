/**
 * Scen 7 — Instagram Live (ORDER #012): Interaktivt live-flöde ("Svara & avslöja anden").
 * Behåller rena vardagsrumsgrafiken (instagram-bg.webp), LIVE-headern, stigande hjärtan,
 * glöggpils-skjutkänslan och 4 ande-poser + Pixie-röst.
 * 3 rappa avslöjande-rundor:
 *   Fas 1 ('CLUE'): Anden gömmer sig bakom fejk-kloner och chattar kaxigt medan @tomten/@julmor ger ledtråd.
 *                   Spelaren svarar via 3 snabbsvarsknappar ovanför chatten.
 *   Fas 2 ('SHOOT'): Rätt svar avslöjar anden helt lysande — skjut med glöggpilen (totalt 4 träffar -> vinst!).
 */
import { createApp } from './common.js';
import { rand, el, assetUrl } from '../util.js';
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';

export const IG_ROUNDS = [
  {
    id: 0,
    hitsNeeded: 1,
    anchor: { x: 0.26, y: 0.44 },
    soundType: 'laugh',
    soundHint: '🔊 fnittrar prasslande…',
    spiritChat: ['@swish_anden', 'Här luktar det barr och allt som prasslar ligger runt mina fötter 🎁'],
    clueChat: ['@tomten', 'Ledtråd: Leta där stjärnan lyser allra högst upp!'],
    options: [
      { id: 'tree', label: '🔦 Lys på granen', reply: 'Lyser på granen! 🔦', correct: true },
      { id: 'fire', label: '🔥 Kolla öppna spisen', reply: 'Kollar öppna spisen! 🔥', correct: false },
      { id: 'window', label: '🪟 Kika mot fönstret', reply: 'Kikar mot fönstret! 🪟', correct: false },
    ],
  },
  {
    id: 1,
    hitsNeeded: 1,
    anchor: { x: 0.52, y: 0.48 },
    soundType: 'hot',
    soundHint: '🔊 flämtar: oij vad hett!',
    spiritChat: ['@swish_anden', 'Puh, det sprakar hett under tomteluvan — snart smälter ju glittret!'],
    clueChat: ['@julmor', 'Ledtråd: Precis där tomten torkar sina blöta stövlar!'],
    options: [
      { id: 'fire', label: '🔥 Kolla öppna spisen', reply: 'Kollar öppna spisen! 🔥', correct: true },
      { id: 'sofa', label: '🛋️ Lyft fåtöljkudden', reply: 'Lyfter fåtöljkudden! 🛋️', correct: false },
      { id: 'tree', label: '🔦 Lys på granen', reply: 'Lyser på granen! 🔦', correct: false },
    ],
  },
  {
    id: 2,
    hitsNeeded: 2,
    anchor: { x: 0.74, y: 0.36 },
    soundType: 'shiver',
    soundHint: '🔊 huttrar: brrr!',
    spiritChat: ['@swish_anden', 'Frosten ritar silverblommor bredvid mig och månen kikar rakt in!'],
    clueChat: ['@tomten', 'Ledtråd: Sikta där snöflingorna knackar utifrån!'],
    options: [
      { id: 'window', label: '🪟 Kika mot fönstret', reply: 'Kikar mot fönstret! 🪟', correct: true },
      { id: 'fire', label: '🔥 Kolla öppna spisen', reply: 'Kollar öppna spisen! 🔥', correct: false },
      { id: 'sofa', label: '🛋️ Lyft fåtöljkudden', reply: 'Lyfter fåtöljkudden! 🛋️', correct: false },
    ],
  },
];

const TOTAL_HITS = IG_ROUNDS.reduce((a, r) => a + r.hitsNeeded, 0); // 4 träffar totalt

const CLONE_ANCHORS = [
  { x: 0.76, y: 0.60 },
  { x: 0.24, y: 0.30 },
  { x: 0.72, y: 0.38 },
  { x: 0.32, y: 0.60 },
];

const WRONG_CHAT = [
  ['@nisse', 'Haha fel gömställe! Läs tomtens tips!'],
  ['@julmor', 'Nästan! Kolla ledtråden i chatten!'],
  ['@nisse', 'Fel knapp — testa tipset ovanför!'],
];

const HIT_CHAT = [
  ['@tomten', 'Mitt i prick! 🎯'],
  ['@julmor', 'Snyggt glöggskott! ✨'],
  ['@nisse', 'Rakt på Swish-anden! 💥'],
];

function makeEntity(anchor, real, kind = '') {
  return {
    ax: anchor.x,
    ay: anchor.y,
    x: anchor.x,
    y: anchor.y,
    vx: rand(-0.07, 0.07),
    vy: rand(-0.05, 0.05),
    phase: rand(0, Math.PI * 2),
    real,
    kind,
  };
}

function buildRoundEntities(roundIdx) {
  const rd = IG_ROUNDS[Math.min(roundIdx, IG_ROUNDS.length - 1)];
  const real = makeEntity(rd.anchor, true);
  const clones = [
    makeEntity(CLONE_ANCHORS[roundIdx % CLONE_ANCHORS.length], false, 'shades'),
    makeEntity(CLONE_ANCHORS[(roundIdx + 1) % CLONE_ANCHORS.length], false, 'hat2'),
  ];
  return { real, clones };
}

export function mount(ctx) {
  let stageEl = null, actorsEl = null, heartsEl = null, fxEl = null, dartLayer = null;
  let viewersEl = null, sendFill = null, hudRightEl = null, chatEl = null, repliesEl = null, listenBtn = null, bannerEl = null;
  let actorNodes = [], chatKey = '', replyKey = '', layoutId = 0, builtLayoutId = -1;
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
        layoutId++;
        const r0 = IG_ROUNDS[0];
        return {
          status: 'play',
          t: 0,
          total,
          time: total,
          round: 0,
          phase: 'CLUE', // 'CLUE' | 'SHOOT'
          roundHits: 0,
          hits: 0,
          totalHits: TOTAL_HITS,
          pen: 0,
          send: 0,
          help: Boolean(help),
          spiritMood: 'laugh',
          spiritMoodT: 0,
          voiceWaveT: 1.25,
          lastVoiceType: r0.soundType,
          chat: [[r0.spiritChat[0], r0.spiritChat[1], r0.soundHint], r0.clueChat],
          viewers: 1240,
          hearts: [],
          glitter: [],
          fx: [],
          layoutId,
          ...buildRoundEntities(0),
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
          if (a.type === 'listen' && s.status === 'play') {
            const rd = IG_ROUNDS[s.round];
            if (rd) {
              ctx.audio.unlock?.();
              ctx.audio.playSpiritVoice?.(rd.soundType);
              s.lastVoiceType = rd.soundType;
              s.voiceWaveT = 1.25;
              s.spiritMood = rd.soundType === 'shiver' ? 'shiver' : 'laugh';
              s.spiritMoodT = 0.9;
            }
            return s;
          }
          if (a.type === 'tick') {
            const dt = Math.min(0.05, a.dt || 0.016);
            s.t += dt;
            if (s.spiritMoodT > 0) s.spiritMoodT = Math.max(0, s.spiritMoodT - dt);
            if (s.voiceWaveT > 0) s.voiceWaveT = Math.max(0, s.voiceWaveT - dt);
            s.time -= dt;
            for (const e of [s.real, ...s.clones]) {
              const spd = s.phase === 'SHOOT' && e.real ? 1.1 : 0.7;
              e.x += e.vx * dt * spd;
              e.y += e.vy * dt * spd;
              if (Math.abs(e.x - e.ax) > 0.09 || e.x < 0.16 || e.x > 0.84) e.vx *= -1;
              if (Math.abs(e.y - e.ay) > 0.07 || e.y < 0.24 || e.y > 0.62) e.vy *= -1;
              e.x = Math.min(0.84, Math.max(0.16, e.x));
              e.y = Math.min(0.62, Math.max(0.24, e.y));
            }
            if (s.phase === 'SHOOT' && Math.random() < dt * 8) {
              s.glitter.push({ x: s.real.x + rand(-0.05, 0.05), y: s.real.y + rand(-0.05, 0.05), t: 0 });
            }
            s.glitter = s.glitter.filter((g) => (g.t += dt) < 0.55);
            if (Math.random() < dt * 3) s.hearts.push({ x: rand(0.78, 0.94), y: 0.86, v: rand(0.14, 0.25), p: rand(0, 6) });
            for (const hh of s.hearts) hh.y -= hh.v * dt;
            s.hearts = s.hearts.filter((hh) => hh.y > 0.18);
            s.viewers += Math.round(rand(-2, 7));
            s.fx = s.fx.filter((f) => (f.t += dt) < 0.85);
            s.send = Math.min(100, Math.max(0, (1 - s.time / s.total) * 100 + s.pen));
            if (s.send >= 100 || s.time <= 0) {
              s.status = 'lose';
              s.loseMsg = 'Sändningen gick ut — anden hann skicka!';
            }
          }
          if (a.type === 'reply' && s.status === 'play' && s.phase === 'CLUE') {
            ctx.audio.unlock?.();
            const rd = IG_ROUNDS[s.round];
            const opt = rd?.options.find((o) => o.id === a.optionId);
            if (!opt) return s;
            s.chat.push(['@du', opt.reply]);
            while (s.chat.length > 3) s.chat.shift();
            ctx.audio.sfx('chat');
            if (opt.correct) {
              s.phase = 'SHOOT';
              s.roundHits = 0;
              s.spiritMood = 'shock';
              s.spiritMoodT = 1.2;
              ctx.audio.sfx('glitter');
              ctx.audio.playSpiritVoice?.('shock');
              for (let i = 0; i < 8; i++) {
                s.hearts.push({ x: rand(0.25, 0.88), y: rand(0.65, 0.9), v: rand(0.18, 0.34), p: rand(0, 6) });
              }
              s.fx.push({ x: s.real.x, y: s.real.y, t: 0, txt: 'AVSLÖJAD! SKJUT! 🎯', combo: true });
            } else {
              s.pen += 12;
              ctx.audio.sfx('hurt');
              s.chat.push(WRONG_CHAT[(Math.random() * WRONG_CHAT.length) | 0]);
              while (s.chat.length > 3) s.chat.shift();
              s.fx.push({ x: 0.5, y: 0.42, t: 0, txt: 'Fel gömställe! Läs tipset!' });
            }
          }
          if (a.type === 'tapActor' && s.status === 'play') {
            ctx.audio.unlock?.();
            ctx.audio.sfx('dart');
            if (s.phase !== 'SHOOT') {
              s.fx.push({ x: 0.5, y: 0.44, t: 0, txt: 'Svara i chatten först! 💬' });
              return s;
            }
            if (a.real) {
              s.hits++;
              s.roundHits++;
              s.spiritMood = s.hits >= s.totalHits ? 'dizzy' : 'shock';
              s.spiritMoodT = 0.85;
              ctx.audio.sfx('glitter');
              ctx.audio.playSpiritVoice?.(s.hits >= s.totalHits ? 'dizzy' : 'hit');
              s.fx.push({ x: s.real.x, y: s.real.y, t: 0, txt: `✨ ${s.hits}/${s.totalHits}` });
              s.chat.push(HIT_CHAT[(Math.random() * HIT_CHAT.length) | 0]);
              while (s.chat.length > 3) s.chat.shift();
              ctx.audio.sfx('chat');

              const rd = IG_ROUNDS[s.round];
              if (s.hits >= s.totalHits) {
                s.status = 'win';
                ctx.audio.sfx('chime', 3);
              } else if (s.roundHits >= rd.hitsNeeded) {
                s.round = Math.min(IG_ROUNDS.length - 1, s.round + 1);
                s.phase = 'CLUE';
                s.roundHits = 0;
                layoutId++;
                s.layoutId = layoutId;
                Object.assign(s, buildRoundEntities(s.round));
                const nextRd = IG_ROUNDS[s.round];
                s.voiceWaveT = 1.25;
                s.lastVoiceType = nextRd.soundType;
                s.chat.push([nextRd.spiritChat[0], nextRd.spiritChat[1], nextRd.soundHint], nextRd.clueChat);
                while (s.chat.length > 3) s.chat.shift();
                ctx.audio.playSpiritVoice?.(nextRd.soundType, { delay: 0.18 });
              } else {
                s.real.ax = s.real.x < 0.5 ? 0.72 : 0.28;
                s.real.x = s.real.ax;
              }
            } else {
              s.pen += 8;
              ctx.audio.sfx('hurt');
              s.fx.push({ x: 0.5, y: 0.44, t: 0, txt: 'Det var en klon! 💨' });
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
        stageEl = el('div', 'ig-stage');
        actorsEl = el('div', 'ig-actors');
        heartsEl = el('div', 'ig-hearts');
        fxEl = el('div', 'ig-fx');
        dartLayer = el('div', 'ig-darts');
        const hud = el('div', 'ig-live', '<span class="live-badge">LIVE</span><span class="viewers">👁 <b class="vw">1 240</b> tittare</span>');
        hudRightEl = el('div', 'ig-hud-right', `⏱ 30.0 s   🎯 0/${TOTAL_HITS}`);
        const send = el('div', 'ig-send', '<div class="lbl" style="color:#fff">AVSLÖJA & KAPA LIVE-SÄNDNINGEN</div><div class="bar"><i></i></div>');
        bannerEl = el('div', 'ig-phase-banner', 'Runda 1/3 — Lyssna & svara i chatten!');
        const dockEl = el('div', 'ig-dock');
        listenBtn = el('button', 'ig-listen-btn', '<span class="ig-listen-wave">🔊<i></i><i></i></span> Lyssna efter anden');
        listenBtn.type = 'button';
        listenBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          dispatch({ type: 'listen' });
        });
        repliesEl = el('div', 'ig-replies');
        chatEl = el('div', 'ig-chat ig-chat-interactive');
        dockEl.append(listenBtn, repliesEl, chatEl);
        stageEl.append(actorsEl, heartsEl, fxEl, dartLayer, hud, hudRightEl, send, bannerEl, dockEl);
        view.body.appendChild(stageEl);

        viewersEl = hud.querySelector('.vw');
        sendFill = send.querySelector('i');
        view.stageEl = stageEl;
        ctx.audio.playSpiritVoice?.(IG_ROUNDS[0].soundType, { delay: 0.15 });
        view.onRestart = () => {
          chatKey = '';
          replyKey = '';
          builtLayoutId = -1;
          ctx.audio.playSpiritVoice?.(IG_ROUNDS[0].soundType, { delay: 0.15 });
        };

        stageEl.addEventListener('pointerdown', (e) => {
          if (e.target.closest?.('.ig-actor') || e.target.closest?.('.ig-reply') || e.target.closest?.('.ig-listen-btn')) return;
          const r = stageEl.getBoundingClientRect();
          const nx = r.width ? (e.clientX - r.left) / r.width : 0.5;
          const ny = r.height ? (e.clientY - r.top) / r.height : 0.5;
          shootDart(nx, ny, false);
          dispatch({ type: 'miss' });
        });

        view.buildActors = (s) => {
          preloadSpiritPoses();
          builtLayoutId = s.layoutId;
          actorsEl.innerHTML = '';
          actorNodes = [];
          const mk = (ent, real, idx) => {
            const b = el('button', 'ig-actor' + (real ? ' real' : ' decoy ' + (ent.kind || '')));
            b.type = 'button';
            b.dataset.real = real ? '1' : '0';
            b.dataset.idx = String(idx);
            b.setAttribute('aria-label', real ? 'Äkta ande' : 'Klon');
            b.innerHTML = `<img src="${assetUrl(real ? spiritPoseName('idle') : 'instagram-decoy.webp')}" alt="" draggable="false">`;
            b.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              const cur = getState();
              const target = real ? cur.real : cur.clones[idx];
              shootDart(target?.x ?? 0.5, target?.y ?? 0.5, real && cur.phase === 'SHOOT');
              dispatch({ type: 'tapActor', real, idx });
            });
            actorsEl.appendChild(b);
            actorNodes.push({ node: b, real, idx });
          };
          s.clones.forEach((c, idx) => mk(c, false, idx));
          mk(s.real, true, -1);
        };

        view.buildReplies = (s) => {
          const rd = IG_ROUNDS[s.round];
          const rk = `${s.round}:${s.phase}:${s.help ? 1 : 0}`;
          if (rk === replyKey) return;
          replyKey = rk;
          repliesEl.innerHTML = '';
          if (!rd || s.phase !== 'CLUE') {
            repliesEl.hidden = true;
            if (listenBtn) listenBtn.hidden = true;
            return;
          }
          repliesEl.hidden = false;
          if (listenBtn) listenBtn.hidden = false;
          for (const opt of rd.options) {
            const btn = el('button', 'ig-reply' + (s.help && opt.correct ? ' help-correct' : ''), opt.label);
            btn.type = 'button';
            btn.dataset.optId = opt.id;
            btn.dataset.correct = opt.correct ? '1' : '0';
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              dispatch({ type: 'reply', optionId: opt.id });
            });
            repliesEl.appendChild(btn);
          }
        };
      },
      render(s, view) {
        try {
          if (builtLayoutId !== s.layoutId) view.buildActors(s);
          view.buildReplies(s);

          const w = stageEl.clientWidth || window.innerWidth || 390;
          const h = stageEl.clientHeight || window.innerHeight || 700;
          for (const item of actorNodes) {
            const ent = item.real ? s.real : s.clones[item.idx];
            if (!ent) continue;
            const bob = Math.sin(s.t * 3.2 + (ent.phase || 0)) * 6;
            const scale = item.real && s.phase === 'SHOOT' ? 1.18 : 1;
            item.node.style.transform = `translate3d(${(ent.x * w - 48).toFixed(1)}px, ${(ent.y * h - 48 + bob).toFixed(1)}px, 0) scale(${scale})`;
            if (item.real) {
              const mood = s.spiritMoodT > 0 ? s.spiritMood : (s.phase === 'SHOOT' ? 'shock' : 'laugh');
              const wantSrc = assetUrl(spiritPoseName(mood));
              const imgEl = item.node.querySelector('img');
              if (imgEl && imgEl.getAttribute('src') !== wantSrc) imgEl.setAttribute('src', wantSrc);
              item.node.classList.toggle('ig-hidden-spirit', s.phase === 'CLUE');
              item.node.classList.toggle('ig-revealed-spirit', s.phase === 'SHOOT');
            } else {
              item.node.style.opacity = s.phase === 'SHOOT' ? '0.32' : '0.92';
            }
          }

          if (listenBtn) {
            listenBtn.classList.toggle('speaking', s.voiceWaveT > 0);
          }

          if (bannerEl) {
            const rdNum = s.round + 1;
            bannerEl.textContent = s.phase === 'CLUE'
              ? `Runda ${rdNum}/${IG_ROUNDS.length} — Lyssna & svara i chatten för att avslöja anden!`
              : `🎯 Anden avslöjad! Skjut med glöggpilen!`;
            bannerEl.classList.toggle('shoot', s.phase === 'SHOOT');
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
          const waveFlag = s.voiceWaveT > 0 ? '1' : '0';
          const key = waveFlag + '|' + s.chat.map((c) => c[0] + ':' + c[1] + ':' + (c[2] || '')).join('|');
          if (chatEl && key !== chatKey) {
            chatKey = key;
            chatEl.innerHTML = s.chat.map(([u, m, sh]) => {
              const soundSpan = sh
                ? `<span class="ig-sound-tag${s.voiceWaveT > 0 ? ' active' : ''}">${sh}</span> `
                : '';
              return `<div><b>${u}</b>${soundSpan}${m}</div>`;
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
