/** Scen 10 — Swish (ORDER #011): Ett vred i taget, steglös kassaskåpsdragning, tydlig låspinne & levande ande. */
import { createApp } from './common.js';
import { fullCanvas, el, clamp, Particles, img, isReady } from '../util.js';
import { spiritPoseName, preloadSpiritPoses } from '../spirit.js';
import {
  STEPS,
  createSwishState,
  reduceSwish,
  getCoupling,
  pinnableRings,
  nextOptimalStep,
} from './swish-engine.js';

const TOP = -Math.PI / 2;
const TAU = Math.PI * 2;
const STEP_RAD = TAU / STEPS;
const RING_NAMES = ['Yttre', 'Mitten', 'Inre'];
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

export function mount(ctx) {
  preloadSpiritPoses();
  const parts = new Particles();
  let slider = null;
  let controls = null;
  let hintEl = null;
  let couplingEl = null;
  let spiritBubEl = null;
  let spiritBubTimer = 0;
  let pinBtn = null;
  let turnLBtn = null;
  let turnRBtn = null;
  let ringBtns = [];
  let V = null;
  let nisseOffered = false;

  // Steglös realtidsdragning för ett aktivt vred åt gången
  const dragState = {
    active: false,
    pid: null,
    startX: 0,
    startY: 0,
    prevAngle: 0,
    moved: false,
    deltaSteps: 0,
    tapRing: -1,
    spiritMood: 'idle',
    spiritMoodTimer: 0,
  };

  const showSpiritBubble = (text, mood = 'shock', voice = 'shock', ms = 2200) => {
    if (!spiritBubEl) return;
    clearTimeout(spiritBubTimer);
    dragState.spiritMood = mood;
    dragState.spiritMoodTimer = ms / 1000;
    spiritBubEl.textContent = text;
    spiritBubEl.hidden = false;
    spiritBubEl.classList.remove('show');
    void spiritBubEl.offsetWidth;
    spiritBubEl.classList.add('show');
    if (voice) ctx.audio.playSpiritVoice?.(voice);
    spiritBubTimer = setTimeout(() => {
      if (spiritBubEl) spiritBubEl.hidden = true;
    }, ms);
  };

  const handleEvents = (events) => {
    for (const ev of events) {
      if (ev.type === 'sfx') ctx.audio.sfx(ev.name);
      else if (ev.type === 'offerNisse' && !nisseOffered) {
        nisseOffered = true;
        V?.softFail(); V?.softFail(); V?.softFail();
      } else if (ev.type === 'pinBurst') {
        parts.burst(innerWidth / 2, innerHeight * 0.24, 22, { colors: ['#ffd27a', '#fff', '#3fd783'] });
        showSpiritBubble('Hörru, pinnen är fusk!', 'shock', 'shock', 2200);
      } else if (ev.type === 'layer1Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 36, { colors: ['#ffd27a', '#fff', '#3fd783'] });
        showSpiritBubble('Oj! Nu snurrar allt!', 'dizzy', 'dizzy', 2000);
      } else if (ev.type === 'layer2Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 48, { colors: ['#3fd783', '#fff', '#ffd27a'] });
        showSpiritBubble('Whoooa… jag är helt yr!', 'dizzy', 'dizzy', 2400);
      } else if (ev.type === 'win') {
        ctx.audio.setPuzzleDucking?.(false);
        ctx.audio.setMode?.('calm');
      }
    }
  };

  return createApp({
    ctx,
    title: '💚 Swish — Kassaskåpet',
    init: (help) => {
      nisseOffered = help;
      return createSwishState(help);
    },
    reduce(s, a) {
      if (a.type === 'tick' && dragState.spiritMoodTimer > 0) {
        dragState.spiritMoodTimer = Math.max(0, dragState.spiritMoodTimer - (a.dt || 0));
        if (dragState.spiritMoodTimer === 0) dragState.spiritMood = 'idle';
      }
      const { state, events } = reduceSwish(s, a);
      handleEvents(events);
      return state;
    },
    setup(view, dispatch, getState) {
      V = view;
      ctx.audio.setPuzzleDucking?.(true);
      const cv = fullCanvas(view.body);
      cv.c.style.touchAction = 'none';
      view.cv = cv;

      hintEl = el('div', 'sw-hint');
      couplingEl = el('div', 'sw-coupling');
      spiritBubEl = el('div', 'sw-spirit-bubble');
      spiritBubEl.hidden = true;
      view.body.append(hintEl, couplingEl, spiritBubEl);

      controls = el('div', 'sw-controls', `
        <div class="sw-tabs">
          <button type="button" class="sw-tab" data-ring="0">Yttre</button>
          <button type="button" class="sw-tab" data-ring="1">Mitten</button>
          <button type="button" class="sw-tab" data-ring="2">Inre</button>
        </div>
        <div class="sw-actions">
          <button type="button" class="sw-brass sw-turn-l">↺ Vrid</button>
          <button type="button" class="sw-pin-btn" hidden>📍 Lås vid kl. 12</button>
          <button type="button" class="sw-brass sw-turn-r">↻ Vrid</button>
        </div>
      `);
      view.body.appendChild(controls);

      ringBtns = [...controls.querySelectorAll('.sw-tab')];
      turnLBtn = controls.querySelector('.sw-turn-l');
      turnRBtn = controls.querySelector('.sw-turn-r');
      pinBtn = controls.querySelector('.sw-pin-btn');

      ringBtns.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          ctx.audio.sfx('tap');
          dispatch({ type: 'selectRing', ring: idx });
        });
      });
      turnLBtn.addEventListener('click', () => dispatch({ type: 'turn', dir: -1 }));
      turnRBtn.addEventListener('click', () => dispatch({ type: 'turn', dir: 1 }));
      pinBtn.addEventListener('click', () => {
        const s = getState();
        const target = s.rings[s.selectedRing] === 0 ? s.selectedRing : pinnableRings(s)[0];
        dispatch({ type: 'togglePin', ring: s.pinnedRing !== null ? s.pinnedRing : target });
      });

      const getCenterAndRadii = () => {
        const w = cv.c.clientWidth || innerWidth;
        const h = cv.c.clientHeight || innerHeight;
        const cx = w / 2;
        const cy = h * 0.41;
        const R = Math.min(w * 0.36, h * 0.235);
        return { cx, cy, R };
      };

      cv.c.addEventListener('pointerdown', (e) => {
        const s = getState();
        if (s.phase !== 'safe' || s.zooming) return;
        const rect = cv.c.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const { cx, cy, R } = getCenterAndRadii();
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);

        // Klick på låspinnen vid kl. 12 i Lager 2
        if (s.layer === 1 && Math.abs(dx) < R * 0.36 && y < cy - R * 0.85 && y > cy - R * 1.52) {
          if (s.pinnedRing !== null || pinnableRings(s).length > 0) {
            const target = s.rings[s.selectedRing] === 0 ? s.selectedRing : pinnableRings(s)[0];
            dispatch({ type: 'togglePin', ring: s.pinnedRing !== null ? s.pinnedRing : target });
            return;
          }
        }

        let tappedRing = 0;
        if (dist < R * 0.56) tappedRing = 2;
        else if (dist < R * 0.88) tappedRing = 1;
        else tappedRing = 0;

        dragState.active = true;
        dragState.pid = e.pointerId;
        dragState.startX = e.clientX;
        dragState.startY = e.clientY;
        dragState.prevAngle = Math.atan2(dy, dx);
        dragState.moved = false;
        dragState.deltaSteps = 0;
        dragState.tapRing = tappedRing;
        try { cv.c.setPointerCapture(e.pointerId); } catch {}
      });

      cv.c.addEventListener('pointermove', (e) => {
        if (!dragState.active || e.pointerId !== dragState.pid) return;
        const s = getState();
        if (s.phase !== 'safe' || s.zooming) return;
        if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) >= 8) {
          dragState.moved = true;
        }
        const rect = cv.c.getBoundingClientRect();
        const { cx, cy } = getCenterAndRadii();
        const cur = Math.atan2(e.clientY - rect.top - cy, e.clientX - rect.left - cx);
        const da = wrap(cur - dragState.prevAngle);
        dragState.prevAngle = cur;
        dragState.deltaSteps = clamp(dragState.deltaSteps + da / STEP_RAD, -1.05, 1.05);

        // Helt 60°-steg med mjuk motståndskänsla — hoppar aldrig över flera hack
        if (dragState.deltaSteps >= 0.78) {
          dispatch({ type: 'turn', ring: s.selectedRing, dir: 1 });
          dragState.deltaSteps -= 1;
        } else if (dragState.deltaSteps <= -0.78) {
          dispatch({ type: 'turn', ring: s.selectedRing, dir: -1 });
          dragState.deltaSteps += 1;
        }
      });

      const endDrag = (e) => {
        if (!dragState.active || e.pointerId !== dragState.pid) return;
        const s = getState();
        if (!dragState.moved && dragState.tapRing >= 0 && s.phase === 'safe' && !s.zooming) {
          ctx.audio.sfx('tap');
          dispatch({ type: 'selectRing', ring: dragState.tapRing });
        } else if (dragState.moved && s.phase === 'safe' && !s.zooming) {
          if (dragState.deltaSteps >= 0.36) dispatch({ type: 'turn', ring: s.selectedRing, dir: 1 });
          else if (dragState.deltaSteps <= -0.36) dispatch({ type: 'turn', ring: s.selectedRing, dir: -1 });
        }
        dragState.active = false;
        dragState.pid = null;
        dragState.deltaSteps = 0;
        dragState.tapRing = -1;
      };
      cv.c.addEventListener('pointerup', endDrag);
      cv.c.addEventListener('pointercancel', endDrag);

      // Befintlig elastisk grön Swish-dragning vid upplåst kassaskåp
      const wrapEl = el('div', '', '<div class="sl-track"><div class="sl-fill"></div><div class="sl-knob">➜</div><div class="sl-txt">Dra för att fånga &amp; ta emot →</div></div>');
      Object.assign(wrapEl.style, { position: 'absolute', left: '0', right: '0', bottom: 'calc(env(safe-area-inset-bottom,0px) + 30px)', padding: '0 24px', display: 'none', zIndex: '12' });
      const css = el('style', '', `.sl-track{position:relative;height:64px;border-radius:32px;background:#0c4a2a;border:2px solid #3fd783;overflow:hidden}.sl-fill{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#1fa15a,#3fd783);width:64px}.sl-knob{position:absolute;left:4px;top:4px;width:52px;height:52px;border-radius:50%;background:#fff;color:#1fa15a;font-size:26px;display:flex;align-items:center;justify-content:center;font-weight:800;box-shadow:0 4px 14px #0006;touch-action:none}.sl-txt{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:700;pointer-events:none;padding-left:40px}`);
      view.body.append(css, wrapEl);
      slider = wrapEl;
      const knob = wrapEl.querySelector('.sl-knob'), fill = wrapEl.querySelector('.sl-fill'), track = wrapEl.querySelector('.sl-track');
      let drag = false, x0 = 0, pos = 0, raf = 0;
      const max = () => track.clientWidth - 60;
      const setPos = (p) => { pos = clamp(p, 0, max()); knob.style.left = 4 + pos + 'px'; fill.style.width = pos + 60 + 'px'; };
      knob.addEventListener('pointerdown', (e) => { drag = true; x0 = e.clientX - pos; try { knob.setPointerCapture(e.pointerId); } catch {} cancelAnimationFrame(raf); });
      knob.addEventListener('pointermove', (e) => {
        if (!drag) return;
        let raw = e.clientX - x0;
        const m = max();
        const lim = m * 0.85;
        if (raw > lim) raw = lim + (raw - lim) * 0.45;
        setPos(raw);
        if (pos >= m * 0.97) {
          drag = false;
          ctx.audio.sfx('fanfare');
          dispatch({ type: 'caught' });
        }
      });
      const release = () => {
        if (!drag) return;
        drag = false;
        const back = () => { setPos(pos * 0.82 - 1); if (pos > 0.5) raf = requestAnimationFrame(back); else setPos(0); };
        back();
      };
      knob.addEventListener('pointerup', release);
      knob.addEventListener('pointercancel', release);

      view.cleanup = () => {
        clearTimeout(spiritBubTimer);
        ctx.audio.setPuzzleDucking?.(false);
        cv.destroy();
      };
      view.onRestart = () => {
        setPos(0);
        wrapEl.style.display = 'none';
        controls.style.display = '';
        nisseOffered = false;
        dragState.spiritMood = 'idle';
      };
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.fillStyle = '#06110c';
      g.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.41;
      const R = Math.min(w * 0.36, h * 0.235);
      const ease = s.zooming ? 1 - Math.pow(1 - s.zoomT, 2) : 0;
      const camZoom = s.layer === 1 ? 2.3 : 1 + 1.3 * ease;

      const vault = img('swish-vault.webp');
      if (isReady(vault)) {
        const vr = R * 1.48 * (1 + (camZoom - 1) * 0.45);
        g.save();
        g.beginPath();
        g.arc(cx, cy, Math.min(vr, Math.hypot(w, h)), 0, TAU);
        g.clip();
        g.translate(cx, cy);
        g.rotate(s.t * 0.03 * (s.layer % 2 ? -1 : 1));
        g.globalAlpha = s.phase === 'slide' ? 0.18 : 0.26;
        g.drawImage(vault, -vr, -vr, vr * 2, vr * 2);
        g.restore();
        g.globalAlpha = 1;
      }

      const bgGrad = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R * 1.45);
      bgGrad.addColorStop(0, s.phase === 'slide' ? 'rgba(63,215,131,0.34)' : 'rgba(255,210,122,0.18)');
      bgGrad.addColorStop(1, 'rgba(6,17,12,0)');
      g.fillStyle = bgGrad;
      g.beginPath();
      g.arc(cx, cy, R * 1.45, 0, TAU);
      g.fill();

      // Levande Swish-ande i mittenkärnan bakom glaset (normal alpha-blend, ej screen!)
      const spiritMood = s.phase === 'slide' ? 'dizzy' : dragState.spiritMoodTimer > 0 ? dragState.spiritMood : (s.layer === 1 ? 'dizzy' : (Math.sin(s.t * 0.9) > 0.3 ? 'laugh' : 'idle'));
      const spImg = img(spiritPoseName(spiritMood));
      const spiritSize = s.phase === 'slide' ? R * 0.86 : R * 0.56;
      const bobY = Math.sin(s.t * 3.1) * 4;
      const tilt = s.phase === 'slide' ? Math.sin(s.t * 7) * 0.22 : Math.sin(s.t * 2.0) * 0.08;
      if (isReady(spImg)) {
        g.save();
        g.translate(cx, cy + bobY);
        g.rotate(tilt);
        g.globalAlpha = s.phase === 'slide' ? 0.98 : (s.layer === 1 ? 0.95 : 0.78);
        g.shadowColor = spiritMood === 'dizzy' ? 'rgba(122,220,255,0.85)' : 'rgba(255,210,122,0.8)';
        g.shadowBlur = 18;
        g.drawImage(spImg, -spiritSize / 2, -spiritSize / 2, spiritSize, spiritSize);
        g.restore();
      }

      // Steglös förhandsrotation under aktiv dragning
      const previewDelta = new Array(3).fill(0);
      if (dragState.active && dragState.moved && Math.abs(dragState.deltaSteps) > 0.001) {
        for (const [idx, dir] of getCoupling(s.layer, s.selectedRing, 1, s.pinnedRing)) {
          previewDelta[idx] = dragState.deltaSteps * dir;
        }
      }

      if (s.zooming) {
        drawVaultRings(g, cx, cy, R * (1 + 1.3 * ease), 1 - ease, s, 0, previewDelta);
        drawVaultRings(g, cx, cy, R * (0.43 + 0.57 * ease), ease, s, 1, previewDelta);
      } else if (s.phase === 'safe') {
        drawVaultRings(g, cx, cy, R, 1, s, s.layer, previewDelta);
      } else {
        g.save();
        g.translate(cx, cy);
        g.rotate(s.t * 2.6);
        g.strokeStyle = '#3fd783aa';
        g.lineWidth = 4;
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(0, 0, R * (0.55 + i * 0.2), i * 1.2, i * 1.2 + Math.PI * 1.3);
          g.stroke();
        }
        g.restore();
      }

      if (s.beamTimer > 0) {
        const a = clamp(s.beamTimer / 0.95, 0, 1);
        g.save();
        g.globalAlpha = a;
        const grad = g.createLinearGradient(cx, cy - R * 1.6, cx, cy);
        grad.addColorStop(0, '#fff');
        grad.addColorStop(0.5, '#ffd27a');
        grad.addColorStop(1, '#3fd783');
        g.strokeStyle = grad;
        g.lineWidth = 10 * a;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 22;
        g.beginPath();
        g.moveTo(cx, cy - R * 1.65);
        g.lineTo(cx, cy);
        g.stroke();
        g.restore();
      }

      if (s.flashTimer > 0) {
        g.save();
        g.fillStyle = `rgba(63, 215, 131, ${0.28 * (s.flashTimer / 0.9)})`;
        g.fillRect(0, 0, w, h);
        g.restore();
      }

      parts.update(g, 0.016);
      updateControls(s);
    },
  });

  function updateControls(s) {
    if (s.phase === 'slide') {
      slider.style.display = 'block';
      controls.style.display = 'none';
      couplingEl.hidden = true;
      hintEl.textContent = 'Anden är fångad! Dra för att ta emot ➜';
      hintEl.classList.remove('warn');
      return;
    }

    slider.style.display = 'none';
    controls.style.display = '';
    couplingEl.hidden = false;

    if (s.notice && s.noticeTimer > 0) {
      hintEl.textContent = s.notice;
      hintEl.classList.toggle('warn', s.shakeTimer > 0);
    } else if (s.layer === 0) {
      hintEl.textContent = 'Lager 1/2 — Rikta alla 3 skåror mot kl. 12';
      hintEl.classList.remove('warn');
    } else {
      hintEl.textContent = 'Lager 2/2 — Hjulen går runt! Lås ett hjul vid kl. 12 med pinnen';
      hintEl.classList.remove('warn');
    }

    // Live kopplingsindikator
    const coup = getCoupling(s.layer, s.selectedRing, 1, s.pinnedRing);
    const drivenTxt = coup.map(([idx, d]) => `${RING_NAMES[idx]}${d < 0 ? ' (bakåt)' : ''}`).join(' + ') || 'Ingen';
    const lockPrefix = s.layer === 1 && s.pinnedRing !== null ? `🔒 ${RING_NAMES[s.pinnedRing]} låst • ` : '';
    couplingEl.textContent = `${lockPrefix}Aktiv: ${RING_NAMES[s.selectedRing]} → vrider ${drivenTxt}`;

    const opt = s.help ? nextOptimalStep(s) : null;

    ringBtns.forEach((btn, idx) => {
      const atZero = s.rings[idx] === 0;
      const isPinned = s.layer === 1 && s.pinnedRing === idx;
      const isSelected = s.selectedRing === idx;
      const isHelp = opt && opt.kind === 'turn' && opt.ring === idx;
      btn.classList.toggle('active', isSelected);
      btn.classList.toggle('aligned', atZero);
      btn.classList.toggle('pinned', isPinned);
      btn.classList.toggle('help-glow', Boolean(isHelp));
      btn.textContent = `${isPinned ? '🔒 ' : atZero ? '✓ ' : ''}${RING_NAMES[idx]}`;
    });

    turnLBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'turn' && opt.dir < 0));
    turnRBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'turn' && opt.dir > 0));

    if (s.layer === 1 && !s.zooming) {
      pinBtn.hidden = false;
      const pList = pinnableRings(s);
      if (s.pinnedRing !== null) {
        pinBtn.disabled = false;
        pinBtn.textContent = `🔓 Lossa ${RING_NAMES[s.pinnedRing]}`;
        pinBtn.classList.toggle('pinned', true);
        pinBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'unpin'));
      } else {
        const target = s.rings[s.selectedRing] === 0 ? s.selectedRing : pList[0];
        pinBtn.disabled = pList.length === 0;
        pinBtn.textContent = target !== undefined ? `📍 Lås ${RING_NAMES[target]} vid kl. 12` : '📍 Lås vid kl. 12';
        pinBtn.classList.toggle('pinned', false);
        pinBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'pin'));
      }
    } else {
      pinBtn.hidden = true;
    }
  }

  function drawVaultRings(g, cx, cy, R, alpha, s, layerIdx, previewDelta) {
    if (alpha <= 0.01) return;
    const radii = [R * 1.0, R * 0.72, R * 0.45];
    const widths = [R * 0.21, R * 0.19, R * 0.17];
    const teethCounts = [24, 18, 12];
    const palettes = [
      { ring: '#1f5e3b', rim: '#d4a64a', glow: '#ffd27a' },
      { ring: '#1f4f73', rim: '#a8dcfa', glow: '#9ae6ff' },
      { ring: '#734b12', rim: '#ffd27a', glow: '#ffe79e' },
    ];

    g.save();
    g.globalAlpha = alpha;

    // Fast gyllene låskolv/sikte rakt upp vid kl. 12
    g.save();
    g.translate(cx, cy);
    g.fillStyle = '#ffd27a';
    g.shadowColor = '#ffd27a';
    g.shadowBlur = 12;
    g.beginPath();
    g.moveTo(0, -R * 1.15);
    g.lineTo(-R * 0.08, -R * 1.32);
    g.lineTo(R * 0.08, -R * 1.32);
    g.closePath();
    g.fill();
    g.restore();

    for (let i = 0; i < 3; i++) {
      const r = radii[i];
      const lw = widths[i];
      const pal = palettes[i];
      const stepVal = layerIdx === s.layer ? (s.visualSteps[i] + (previewDelta[i] || 0)) : s.rings[i];
      const shakeOff = s.shakeTimer > 0 && s.shakeRing === i ? Math.sin(s.t * 55) * 0.08 * (s.shakeTimer / 0.45) : 0;
      const rot = stepVal * STEP_RAD + shakeOff;
      const atZero = layerIdx === s.layer && s.rings[i] === 0;
      const isSelected = layerIdx === s.layer && s.selectedRing === i;
      const isLinked = layerIdx === s.layer && s.linkTimer > 0 && s.linkRings.includes(i);
      const isPinned = layerIdx === 1 && s.layer === 1 && s.pinnedRing === i;

      g.save();
      // Tydlig fokusmarkering: aktiv ring lyser varmt guld, övriga två tonas ner en aning
      g.globalAlpha = alpha * (isSelected ? 1.0 : 0.78);
      g.translate(cx, cy);
      g.rotate(rot);

      g.fillStyle = pal.rim;
      const nTeeth = teethCounts[i];
      const toothLen = lw * 0.28;
      const toothW = (TAU * r) / (nTeeth * 2.4);
      for (let t = 0; t < nTeeth; t++) {
        const a = (t / nTeeth) * TAU;
        g.save();
        g.rotate(a);
        g.fillRect(r + lw * 0.42, -toothW / 2, toothLen, toothW);
        g.restore();
      }

      g.lineWidth = lw;
      g.strokeStyle = pal.ring;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();

      // Varm gyllene fokusring på aktiv ring
      g.save();
      g.lineWidth = isSelected ? 4 : 1.5;
      g.strokeStyle = isSelected ? '#ffd27a' : pal.rim;
      if (isSelected) {
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 16;
      }
      g.beginPath();
      g.arc(0, 0, r + lw * 0.48, 0, TAU);
      g.stroke();
      g.restore();

      for (let st = 0; st < STEPS; st++) {
        const a = TOP + st * STEP_RAD;
        g.fillStyle = st === 0 ? (atZero ? '#3fd783' : '#fff') : 'rgba(255,255,255,0.28)';
        g.beginPath();
        g.arc(Math.cos(a) * r, Math.sin(a) * r, st === 0 ? lw * 0.22 : lw * 0.1, 0, TAU);
        g.fill();
      }

      // Glödande nyckelskåra vid vinkel 0 + lysande nyckelhål i Lager 2 när ringen står på 0
      g.save();
      const slotCol = atZero ? '#3fd783' : pal.glow;
      g.fillStyle = slotCol;
      g.shadowColor = slotCol;
      g.shadowBlur = atZero ? 18 : 10;
      g.beginPath();
      g.roundRect(-lw * 0.22, -r - lw * 0.52, lw * 0.44, lw * 1.04, 4);
      g.fill();
      if (layerIdx === 1 && s.layer === 1 && atZero && !isPinned) {
        g.fillStyle = '#1b1000';
        g.beginPath();
        g.arc(0, -r - lw * 0.08, lw * 0.13, 0, TAU);
        g.fill();
        g.fillRect(-lw * 0.05, -r - lw * 0.05, lw * 0.1, lw * 0.22);
      }
      g.restore();

      if (isLinked && !isPinned) {
        g.lineWidth = lw * 0.35;
        g.strokeStyle = `rgba(255, 224, 130, ${0.75 * (s.linkTimer / 0.35)})`;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }

      if (isPinned) {
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 3.5;
        g.beginPath();
        g.arc(0, -r, lw * 0.44, 0, TAU);
        g.stroke();
      }

      g.restore();
    }

    // Kopplingsblixt-linje mellan påverkade (olåsta) ringar
    const activeLinks = s.linkRings.filter((idx) => !(layerIdx === 1 && s.pinnedRing === idx));
    if (layerIdx === s.layer && s.linkTimer > 0 && activeLinks.length >= 2) {
      const la = s.linkTimer / 0.35;
      g.save();
      g.strokeStyle = `rgba(255, 215, 110, ${la})`;
      g.lineWidth = 3.5;
      g.shadowColor = '#ffd27a';
      g.shadowBlur = 14;
      const minR = Math.min(...activeLinks.map((idx) => radii[idx]));
      const maxR = Math.max(...activeLinks.map((idx) => radii[idx]));
      g.beginPath();
      g.moveTo(cx, cy - maxR);
      g.lineTo(cx - 5, cy - (maxR + minR) / 2);
      g.lineTo(cx + 5, cy - (maxR + minR) / 2);
      g.lineTo(cx, cy - minR);
      g.stroke();
      g.restore();
    }

    // Synlig 3D-mässingsbult vid kl. 12 i Lager 2
    if (layerIdx === 1 && s.layer === 1) {
      const canPin = pinnableRings(s).length > 0;
      if (s.pinnedRing !== null) {
        const pr = radii[s.pinnedRing];
        g.save();
        const boltGrad = g.createLinearGradient(cx - 6, 0, cx + 6, 0);
        boltGrad.addColorStop(0, '#9c6812');
        boltGrad.addColorStop(0.45, '#fff1b5');
        boltGrad.addColorStop(1, '#a87018');
        g.fillStyle = boltGrad;
        g.strokeStyle = '#3d2400';
        g.lineWidth = 2;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 16;
        g.beginPath();
        g.roundRect(cx - 6, cy - R * 1.32, 12, R * 1.32 - pr + 12, 6);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(cx, cy - R * 1.33, 12, 0, TAU);
        g.fill();
        g.stroke();
        g.restore();
      } else if (canPin) {
        const pulse = 0.72 + 0.28 * Math.sin(s.t * 6);
        g.save();
        g.globalAlpha = alpha * pulse;
        g.fillStyle = '#ffd27a';
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 14;
        g.beginPath();
        g.arc(cx, cy - R * 1.33, 12, 0, TAU);
        g.fill();
        g.fillStyle = '#2a1600';
        g.font = 'bold 12px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('📍', cx, cy - R * 1.33);
        g.restore();
      }
    }

    g.restore();
  }
}
