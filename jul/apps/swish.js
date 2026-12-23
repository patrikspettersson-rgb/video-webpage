/** Scen 10 — Swish (ORDER #012): 3D-lyxkassaskåp (borstad mässing, frostsilver, guld, kupolglas, 3D-tilt & fysisk 3D-låspinne) med oförändrad 2-lagersmatte och ett vred i taget. */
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
  let onOri = null;

  // Steglös realtidsdragning + subtil 3D-lutning & fysisk låspinne-animering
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
    tiltX: 0,
    tiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,
    pinSlide: 0, // 0 = uppe, 1 = fysiskt nedskjuten i nyckelhålet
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
        parts.burst(innerWidth / 2, innerHeight * 0.24, 28, { colors: ['#ffd27a', '#fff', '#3fd783'] });
        showSpiritBubble('Hörru, mässingsbulten är fusk!', 'shock', 'shock', 2200);
      } else if (ev.type === 'layer1Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 42, { colors: ['#ffd27a', '#fff', '#3fd783'] });
        showSpiritBubble('Oj! Valvet öppnar sig!', 'dizzy', 'dizzy', 2000);
      } else if (ev.type === 'layer2Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 56, { colors: ['#3fd783', '#fff', '#ffd27a'] });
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
      if (a.type === 'tick') {
        const dt = a.dt || 0.016;
        if (dragState.spiritMoodTimer > 0) {
          dragState.spiritMoodTimer = Math.max(0, dragState.spiritMoodTimer - dt);
          if (dragState.spiritMoodTimer === 0) dragState.spiritMood = 'idle';
        }
        // Mjuk 3D-tilt och fysisk 3D-bult-glidning
        dragState.tiltX += (dragState.targetTiltX - dragState.tiltX) * Math.min(1, dt * 6);
        dragState.tiltY += (dragState.targetTiltY - dragState.tiltY) * Math.min(1, dt * 6);
        const pinTarget = (s.layer === 1 && s.pinnedRing !== null) ? 1 : 0;
        dragState.pinSlide += (pinTarget - dragState.pinSlide) * Math.min(1, dt * 12);
      }
      const { state, events } = reduceSwish(s, a);
      handleEvents(events);
      return state;
    },
    setup(view, dispatch, getState) {
      V = view;
      ctx.audio.setPuzzleDucking?.(true);
      view.body.classList.add('sw-vault-3d');
      const cv = fullCanvas(view.body);
      cv.c.style.touchAction = 'none';
      cv.c.classList.add('sw-vault-canvas');
      view.cv = cv;

      // Subtil 3D-lutning efter mobilens gyro
      onOri = (e) => {
        if (dragState.active) return;
        if (e.gamma != null) dragState.targetTiltY = clamp(e.gamma / 4, -7, 7);
        if (e.beta != null) dragState.targetTiltX = clamp((42 - e.beta) / 5, -6, 6);
      };
      window.addEventListener('deviceorientation', onOri);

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

        // Klick på fysiska 3D-låspinnen vid kl. 12 i Lager 2
        if (s.layer === 1 && Math.abs(dx) < R * 0.38 && y < cy - R * 0.82 && y > cy - R * 1.56) {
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
        const { cx, cy, R } = getCenterAndRadii();
        const lx = e.clientX - rect.left - cx;
        const ly = e.clientY - rect.top - cy;
        // Subtil 3D-tilt efter fingerdragning
        dragState.targetTiltY = clamp((lx / Math.max(1, R)) * 6, -7, 7);
        dragState.targetTiltX = clamp((-ly / Math.max(1, R)) * 5, -6, 6);

        const cur = Math.atan2(ly, lx);
        const da = wrap(cur - dragState.prevAngle);
        dragState.prevAngle = cur;
        dragState.deltaSteps = clamp(dragState.deltaSteps + da / STEP_RAD, -1.05, 1.05);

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
        dragState.targetTiltX = 0;
        dragState.targetTiltY = 0;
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
        if (onOri) window.removeEventListener('deviceorientation', onOri);
        ctx.audio.setPuzzleDucking?.(false);
        cv.destroy();
      };
      view.onRestart = () => {
        setPos(0);
        wrapEl.style.display = 'none';
        controls.style.display = '';
        nisseOffered = false;
        dragState.spiritMood = 'idle';
        dragState.pinSlide = 0;
      };
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      // Subtil CSS 3D-tilt på hela kassaskåpsytan
      const zoomTilt = s.zooming ? Math.sin(s.zoomT * Math.PI) * 8 : 0;
      view.cv.c.style.transform = `perspective(900px) rotateX(${(dragState.tiltX + zoomTilt).toFixed(2)}deg) rotateY(${dragState.tiltY.toFixed(2)}deg)`;

      // Djup skuggvinjett
      const bgBase = g.createRadialGradient(w / 2, h * 0.41, 20, w / 2, h * 0.41, Math.hypot(w, h) * 0.72);
      bgBase.addColorStop(0, '#0f2419');
      bgBase.addColorStop(0.55, '#07140d');
      bgBase.addColorStop(1, '#020704');
      g.fillStyle = bgBase;
      g.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.41;
      const R = Math.min(w * 0.36, h * 0.235);
      const ease = s.zooming ? 1 - Math.pow(1 - s.zoomT, 2) : 0;
      const camZoom = s.layer === 1 ? 1.55 : 1 + 0.55 * ease;

      // Massivt yttre kassaskåpshus med swish-vault.webp i rik kontrast
      const vault = img('swish-vault.webp');
      if (isReady(vault)) {
        const vr = R * 1.62 * (1 + (camZoom - 1) * 0.35);
        g.save();
        g.beginPath();
        g.arc(cx, cy, Math.min(vr, Math.hypot(w, h)), 0, TAU);
        g.clip();
        g.translate(cx, cy);
        g.rotate(s.t * 0.025 * (s.layer % 2 ? -1 : 1));
        g.globalAlpha = s.phase === 'slide' ? 0.32 : 0.52;
        g.drawImage(vault, -vr, -vr, vr * 2, vr * 2);
        g.restore();
        g.globalAlpha = 1;
      }

      // Djup 3D-skuggvinjett runt kassaskåpshuset
      const housingRim = g.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 1.65);
      housingRim.addColorStop(0, 'rgba(0,0,0,0)');
      housingRim.addColorStop(0.65, 'rgba(4,12,8,0.58)');
      housingRim.addColorStop(1, 'rgba(2,6,4,0.92)');
      g.fillStyle = housingRim;
      g.fillRect(0, 0, w, h);

      // Mörk försänkt valvkammare under ringarna (skapar påtagligt 3D-djup ner mot kärnan)
      const pitGrad = g.createRadialGradient(cx, cy, R * 0.12, cx, cy, R * 1.18);
      pitGrad.addColorStop(0, s.phase === 'slide' ? '#0f4c2c' : '#0b2217');
      pitGrad.addColorStop(0.7, '#040d08');
      pitGrad.addColorStop(1, '#020604');
      g.fillStyle = pitGrad;
      g.beginPath();
      g.arc(cx, cy, R * 1.16, 0, TAU);
      g.fill();

      // Fysiska mässings-kuggdrev nere i skiktet mellan ringarna
      drawDeepPinions(g, cx, cy, R, s);

      // Steglös förhandsrotation under aktiv dragning
      const previewDelta = new Array(3).fill(0);
      if (dragState.active && dragState.moved && Math.abs(dragState.deltaSteps) > 0.001) {
        for (const [idx, dir] of getCoupling(s.layer, s.selectedRing, 1, s.pinnedRing)) {
          previewDelta[idx] = dragState.deltaSteps * dir;
        }
      }

      // 3D-ringarna (eller 3D-valvöppning mellan Lager 1 och Lager 2)
      if (s.zooming) {
        drawVaultRings3D(g, cx, cy, R * (1 + 1.45 * ease), 1 - ease, s, 0, previewDelta);
        drawVaultRings3D(g, cx, cy, R * (0.38 + 0.62 * ease), ease, s, 1, previewDelta);
      } else if (s.phase === 'safe') {
        drawVaultRings3D(g, cx, cy, R, 1, s, s.layer, previewDelta);
      } else {
        g.save();
        g.translate(cx, cy);
        g.rotate(s.t * 2.4);
        g.strokeStyle = '#3fd783cc';
        g.lineWidth = 4;
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(0, 0, R * (0.55 + i * 0.2), i * 1.2, i * 1.2 + Math.PI * 1.3);
          g.stroke();
        }
        g.restore();
      }

      // Välvd 3D-glaskupol i mitten med levande ande bakom glaset
      drawGlassCupola(g, cx, cy, R, s);

      // Gyllene ljusstråle rakt igenom vid upplåsning
      if (s.beamTimer > 0) {
        const a = clamp(s.beamTimer / 0.95, 0, 1);
        g.save();
        g.globalAlpha = a;
        const grad = g.createLinearGradient(cx, cy - R * 1.65, cx, cy);
        grad.addColorStop(0, '#fff');
        grad.addColorStop(0.45, '#ffd27a');
        grad.addColorStop(1, '#3fd783');
        g.strokeStyle = grad;
        g.lineWidth = 14 * a;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 26;
        g.beginPath();
        g.moveTo(cx, cy - R * 1.65);
        g.lineTo(cx, cy);
        g.stroke();
        g.restore();
      }

      if (s.flashTimer > 0) {
        g.save();
        g.fillStyle = `rgba(63, 215, 131, ${0.3 * (s.flashTimer / 0.9)})`;
        g.fillRect(0, 0, w, h);
        g.restore();
      }

      parts.update(g, 0.016);
      updateControls(s);
    },
  });

  function drawDeepPinions(g, cx, cy, R, s) {
    // Små mekaniska mässingsdrev i skiktet mellan ringarna som roterar med systemet
    const pinionSpots = [
      { ang: Math.PI * 0.22, rad: R * 0.86, pr: R * 0.085, src: 0 },
      { ang: -Math.PI * 0.78, rad: R * 0.86, pr: R * 0.085, src: 1 },
      { ang: Math.PI * 0.76, rad: R * 0.58, pr: R * 0.075, src: 1 },
      { ang: -Math.PI * 0.24, rad: R * 0.58, pr: R * 0.075, src: 2 },
    ];
    for (const p of pinionSpots) {
      const px = cx + Math.cos(p.ang) * p.rad;
      const py = cy + Math.sin(p.ang) * p.rad;
      const rot = -(s.visualSteps[p.src] || 0) * STEP_RAD * 2.2;
      g.save();
      g.translate(px, py);
      g.rotate(rot);
      g.fillStyle = '#6f4c14';
      g.strokeStyle = '#d4a64a88';
      g.lineWidth = 1.5;
      for (let t = 0; t < 8; t++) {
        g.rotate(TAU / 8);
        g.fillRect(p.pr * 0.78, -2.5, p.pr * 0.36, 5);
      }
      g.beginPath(); g.arc(0, 0, p.pr * 0.82, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#1b1104';
      g.beginPath(); g.arc(0, 0, p.pr * 0.28, 0, TAU); g.fill();
      g.restore();
    }
  }

  function drawGlassCupola(g, cx, cy, R, s) {
    const domeR = s.phase === 'slide' ? R * 0.54 : R * 0.33;
    // Mjuk ljuskägla inuti kupolen
    g.save();
    const cone = g.createRadialGradient(cx, cy - domeR * 0.25, domeR * 0.05, cx, cy, domeR * 1.15);
    cone.addColorStop(0, s.phase === 'slide' ? 'rgba(125,255,176,0.42)' : 'rgba(255,226,148,0.28)');
    cone.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = cone;
    g.beginPath(); g.arc(cx, cy, domeR * 1.15, 0, TAU); g.fill();

    // Levande Swish-ande inuti kärnan (normal alpha-blend)
    const spiritMood = s.phase === 'slide' ? 'dizzy' : dragState.spiritMoodTimer > 0 ? dragState.spiritMood : (s.layer === 1 ? 'dizzy' : (Math.sin(s.t * 0.9) > 0.3 ? 'laugh' : 'idle'));
    const spImg = img(spiritPoseName(spiritMood));
    const spiritSize = domeR * 1.65;
    const bobY = Math.sin(s.t * 3.1) * 3.5;
    const tilt = s.phase === 'slide' ? Math.sin(s.t * 7) * 0.22 : Math.sin(s.t * 2.0) * 0.08;
    if (isReady(spImg)) {
      g.save();
      g.beginPath(); g.arc(cx, cy, domeR * 0.96, 0, TAU); g.clip();
      g.translate(cx, cy + bobY);
      g.rotate(tilt);
      g.shadowColor = spiritMood === 'dizzy' ? 'rgba(122,220,255,0.85)' : 'rgba(255,210,122,0.8)';
      g.shadowBlur = 16;
      g.drawImage(spImg, -spiritSize / 2, -spiritSize / 2, spiritSize, spiritSize);
      g.restore();
    }

    // Välvd 3D-glaskupol ovanpå anden (spegelblänk + tunn cyan/guld glasrand)
    const glass = g.createRadialGradient(cx - domeR * 0.35, cy - domeR * 0.38, domeR * 0.05, cx, cy, domeR);
    glass.addColorStop(0, 'rgba(255,255,255,0.42)');
    glass.addColorStop(0.32, 'rgba(190,245,255,0.12)');
    glass.addColorStop(0.82, 'rgba(12,48,36,0.14)');
    glass.addColorStop(1, 'rgba(255,224,140,0.45)');
    g.fillStyle = glass;
    g.beginPath(); g.arc(cx, cy, domeR, 0, TAU); g.fill();

    // Skarp välvd glasreflektion
    g.strokeStyle = 'rgba(255,255,255,0.52)';
    g.lineWidth = Math.max(2, domeR * 0.07);
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, domeR * 0.78, -Math.PI * 0.82, -Math.PI * 0.36);
    g.stroke();

    // Mässingsfattning runt glaskupolen
    g.strokeStyle = '#d4a64a';
    g.lineWidth = 3;
    g.shadowColor = '#000'; g.shadowBlur = 10;
    g.beginPath(); g.arc(cx, cy, domeR, 0, TAU); g.stroke();
    g.restore();
  }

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
      hintEl.textContent = 'Lager 1/2 — Rikta alla 3 ädelstensskåror mot kl. 12';
      hintEl.classList.remove('warn');
    } else {
      hintEl.textContent = 'Lager 2/2 — Hjulen går runt! Lås ett hjul vid kl. 12 med bulten';
      hintEl.classList.remove('warn');
    }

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

  function drawVaultRings3D(g, cx, cy, R, alpha, s, layerIdx, previewDelta) {
    if (alpha <= 0.01) return;
    const radii = [R * 1.0, R * 0.72, R * 0.45];
    const widths = [R * 0.21, R * 0.19, R * 0.16];
    const teethCounts = [24, 18, 12];
    // Borstad mässing, frostsilver, polerat guld
    const metals = [
      { dark: '#4a310a', mid: '#a87624', light: '#ffe399', rim: '#f4c762', glow: '#ffd27a' },
      { dark: '#294052', mid: '#789db8', light: '#e8f6ff', rim: '#c4e4fa', glow: '#9ae6ff' },
      { dark: '#5e3906', mid: '#c98a1c', light: '#fff2b2', rim: '#ffd978', glow: '#ffe79e' },
    ];

    g.save();
    g.globalAlpha = alpha;

    // Fast 3D-mässingssikte rakt upp vid kl. 12
    g.save();
    g.translate(cx, cy);
    const triGrad = g.createLinearGradient(-R * 0.09, -R * 1.36, R * 0.09, -R * 1.14);
    triGrad.addColorStop(0, '#fff2b8');
    triGrad.addColorStop(0.5, '#d49a2a');
    triGrad.addColorStop(1, '#6b4408');
    g.fillStyle = triGrad;
    g.shadowColor = '#ffd27a';
    g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(0, -R * 1.13);
    g.lineTo(-R * 0.09, -R * 1.34);
    g.lineTo(R * 0.09, -R * 1.34);
    g.closePath();
    g.fill();
    g.restore();

    for (let i = 0; i < 3; i++) {
      const r = radii[i];
      const lw = widths[i];
      const m = metals[i];
      const stepVal = layerIdx === s.layer ? (s.visualSteps[i] + (previewDelta[i] || 0)) : s.rings[i];
      const shakeOff = s.shakeTimer > 0 && s.shakeRing === i ? Math.sin(s.t * 55) * 0.08 * (s.shakeTimer / 0.45) : 0;
      const rot = stepVal * STEP_RAD + shakeOff;
      const atZero = layerIdx === s.layer && s.rings[i] === 0;
      const isSelected = layerIdx === s.layer && s.selectedRing === i;
      const isLinked = layerIdx === s.layer && s.linkTimer > 0 && s.linkRings.includes(i);
      const isPinned = layerIdx === 1 && s.layer === 1 && s.pinnedRing === i;

      g.save();
      g.globalAlpha = alpha * (isSelected ? 1.0 : 0.84);
      g.translate(cx, cy);
      g.rotate(rot);

      // Djup skugga ner på underliggande lager (skapar påtagligt 3D-djup!)
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.88)';
      g.shadowBlur = 18;
      g.shadowOffsetY = 6;

      // Djupa utskurna metallkuggar
      g.fillStyle = m.mid;
      const nTeeth = teethCounts[i];
      const toothLen = lw * 0.30;
      const toothW = (TAU * r) / (nTeeth * 2.35);
      for (let t = 0; t < nTeeth; t++) {
        const a = (t / nTeeth) * TAU;
        g.save();
        g.rotate(a);
        g.fillRect(r + lw * 0.40, -toothW / 2, toothLen, toothW);
        g.restore();
      }

      // Flerskiktad metallisk 3D-ringgradient
      const ringGrad = g.createLinearGradient(-r, -r, r, r);
      ringGrad.addColorStop(0, m.light);
      ringGrad.addColorStop(0.28, m.mid);
      ringGrad.addColorStop(0.55, m.dark);
      ringGrad.addColorStop(0.82, m.mid);
      ringGrad.addColorStop(1, m.light);
      g.lineWidth = lw;
      g.strokeStyle = ringGrad;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      g.restore();

      // Inre och yttre fasade 3D-kanter (bevel highlights)
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(255,255,255,0.42)';
      g.beginPath(); g.arc(0, 0, r + lw * 0.46, -Math.PI * 0.9, Math.PI * 0.1); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.62)';
      g.beginPath(); g.arc(0, 0, r - lw * 0.46, 0, TAU); g.stroke();

      // Rörligt spegelblänk längs metallen
      const glintAng = Math.sin(s.t * 1.1 + i * 1.4) * 0.9 - Math.PI * 0.4;
      g.strokeStyle = 'rgba(255,250,220,0.55)';
      g.lineWidth = lw * 0.24;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, r, glintAng - 0.18, glintAng + 0.18);
      g.stroke();

      // Varm gyllene fokusring på aktiv ring
      if (isSelected) {
        g.save();
        g.lineWidth = 3.5;
        g.strokeStyle = '#ffd27a';
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 16;
        g.beginPath();
        g.arc(0, 0, r + lw * 0.50, 0, TAU);
        g.stroke();
        g.restore();
      }

      // 6 försänkta indexnitar längs ringen
      for (let st = 0; st < STEPS; st++) {
        const a = TOP + st * STEP_RAD;
        g.fillStyle = st === 0 ? (atZero ? '#3fd783' : '#fff7d4') : 'rgba(10,16,12,0.55)';
        g.beginPath();
        g.arc(Math.cos(a) * r, Math.sin(a) * r, st === 0 ? lw * 0.20 : lw * 0.10, 0, TAU);
        g.fill();
      }

      // Lysande ädelstens-nyckelskåra vid vinkel 0 (smaragdgrön vid kl. 12!)
      g.save();
      const gemGrad = g.createLinearGradient(-lw * 0.24, -r - lw * 0.5, lw * 0.24, -r + lw * 0.5);
      if (atZero) {
        gemGrad.addColorStop(0, '#c2ffe0');
        gemGrad.addColorStop(0.5, '#2ecc71');
        gemGrad.addColorStop(1, '#0b5e2e');
      } else {
        gemGrad.addColorStop(0, '#fff9d6');
        gemGrad.addColorStop(0.5, m.glow);
        gemGrad.addColorStop(1, m.dark);
      }
      g.fillStyle = gemGrad;
      g.shadowColor = atZero ? '#3fd783' : m.glow;
      g.shadowBlur = atZero ? 22 : 10;
      g.beginPath();
      g.roundRect(-lw * 0.23, -r - lw * 0.50, lw * 0.46, lw * 1.0, 5);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.65)';
      g.lineWidth = 1.2;
      g.stroke();

      // Nyckelhål i Lager 2 när ringen står på kl. 12
      if (layerIdx === 1 && s.layer === 1 && atZero && !isPinned) {
        g.fillStyle = '#0f0a00';
        g.beginPath();
        g.arc(0, -r - lw * 0.08, lw * 0.13, 0, TAU);
        g.fill();
        g.fillRect(-lw * 0.05, -r - lw * 0.05, lw * 0.1, lw * 0.22);
      }
      g.restore();

      if (isLinked && !isPinned) {
        g.lineWidth = lw * 0.32;
        g.strokeStyle = `rgba(255, 224, 130, ${0.72 * (s.linkTimer / 0.35)})`;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }

      if (isPinned) {
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 3.5;
        g.beginPath();
        g.arc(0, -r, lw * 0.46, 0, TAU);
        g.stroke();
      }

      g.restore();
    }

    // Lysande energilänk mellan kopplade (olåsta) ringar i djupet
    const activeLinks = s.linkRings.filter((idx) => !(layerIdx === 1 && s.pinnedRing === idx));
    if (layerIdx === s.layer && s.linkTimer > 0 && activeLinks.length >= 2) {
      const la = s.linkTimer / 0.35;
      g.save();
      g.strokeStyle = `rgba(255, 215, 110, ${la})`;
      g.lineWidth = 4;
      g.shadowColor = '#ffd27a';
      g.shadowBlur = 16;
      const minR = Math.min(...activeLinks.map((idx) => radii[idx]));
      const maxR = Math.max(...activeLinks.map((idx) => radii[idx]));
      g.beginPath();
      g.moveTo(cx, cy - maxR);
      g.lineTo(cx - 6, cy - (maxR + minR) / 2);
      g.lineTo(cx + 6, cy - (maxR + minR) / 2);
      g.lineTo(cx, cy - minR);
      g.stroke();
      g.restore();
    }

    // Fysisk 3D-mässingsbult ovanför kl. 12 i Lager 2 som glider ner i nyckelhålet
    if (layerIdx === 1 && s.layer === 1) {
      const canPin = pinnableRings(s).length > 0;
      const slide = dragState.pinSlide;
      if (s.pinnedRing !== null || slide > 0.02) {
        const pr = s.pinnedRing !== null ? radii[s.pinnedRing] : radii[0];
        const boltTop = cy - R * 1.40;
        const boltLen = 18 + (R * 1.40 - pr + 12) * Math.max(0.15, slide);
        g.save();
        const boltGrad = g.createLinearGradient(cx - 8, 0, cx + 8, 0);
        boltGrad.addColorStop(0, '#6e4508');
        boltGrad.addColorStop(0.35, '#fff4be');
        boltGrad.addColorStop(0.68, '#d49a2a');
        boltGrad.addColorStop(1, '#5a3605');
        g.fillStyle = boltGrad;
        g.strokeStyle = '#331d00';
        g.lineWidth = 2;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 18;
        g.beginPath();
        g.roundRect(cx - 7.5, boltTop, 15, boltLen, 7);
        g.fill();
        g.stroke();
        // Kraftigt 3D-bulthuvud
        g.beginPath();
        g.arc(cx, boltTop, 13, 0, TAU);
        g.fill();
        g.stroke();
        g.restore();
      } else if (canPin) {
        const pulse = 0.72 + 0.28 * Math.sin(s.t * 6);
        g.save();
        g.globalAlpha = alpha * pulse;
        const headGrad = g.createRadialGradient(cx - 4, cy - R * 1.40 - 4, 2, cx, cy - R * 1.40, 14);
        headGrad.addColorStop(0, '#fff7cf');
        headGrad.addColorStop(0.6, '#f2b13e');
        headGrad.addColorStop(1, '#7a4b09');
        g.fillStyle = headGrad;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 16;
        g.beginPath();
        g.arc(cx, cy - R * 1.40, 14, 0, TAU);
        g.fill();
        g.fillStyle = '#2a1600';
        g.font = 'bold 12px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('📍', cx, cy - R * 1.40);
        g.restore();
      }
    }

    g.restore();
  }
}
