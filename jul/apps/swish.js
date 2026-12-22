/** Scen 10 — Swish: 2-lagers djupzoomande kassaskåp med kuggkoppling, låspinne & final. */
import { createApp } from './common.js';
import { fullCanvas, drawSpiritArt, el, clamp, Particles, img, isReady } from '../util.js';
import {
  STEPS,
  createSwishState,
  reduceSwish,
  pinnableRings,
  nextOptimalStep,
} from './swish-engine.js';

const TOP = -Math.PI / 2;
const TAU = Math.PI * 2;
const STEP_RAD = TAU / STEPS;
const SNAP_DRAG_RAD = 0.50; // ~28.6° fingerdrag per klicksteg
const RING_NAMES = ['Yttre', 'Mitten', 'Inre'];
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

export function mount(ctx) {
  const parts = new Particles();
  let slider = null;
  let controls = null;
  let hintEl = null;
  let pinBtn = null;
  let turnLBtn = null;
  let turnRBtn = null;
  let ringBtns = [];
  let V = null;
  let nisseOffered = false;

  const handleEvents = (events) => {
    for (const ev of events) {
      if (ev.type === 'sfx') ctx.audio.sfx(ev.name);
      else if (ev.type === 'offerNisse' && !nisseOffered) {
        nisseOffered = true;
        V?.softFail(); V?.softFail(); V?.softFail();
      } else if (ev.type === 'pinBurst') {
        parts.burst(innerWidth / 2, innerHeight * 0.24, 16, { colors: ['#ffd27a', '#fff', '#3fd783'] });
      } else if (ev.type === 'layer1Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 36, { colors: ['#ffd27a', '#fff', '#3fd783'] });
      } else if (ev.type === 'layer2Clear') {
        parts.burst(innerWidth / 2, innerHeight * 0.4, 48, { colors: ['#3fd783', '#fff', '#ffd27a'] });
      } else if (ev.type === 'win') {
        ctx.audio.setMode?.('calm'); // varm xmas-calm tillbaka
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
      const { state, events } = reduceSwish(s, a);
      handleEvents(events);
      return state;
    },
    setup(view, dispatch, getState) {
      V = view;
      const cv = fullCanvas(view.body);
      cv.c.style.touchAction = 'none';
      view.cv = cv;

      // Stämningsfull ledtråd högst upp
      hintEl = el('div', 'sw-hint');
      view.body.appendChild(hintEl);

      // Kompakt kontrollrad nedanför kassaskåpet
      controls = el('div', 'sw-controls', `
        <div class="sw-tabs">
          <button type="button" class="sw-tab" data-ring="0">Yttre</button>
          <button type="button" class="sw-tab" data-ring="1">Mitten</button>
          <button type="button" class="sw-tab" data-ring="2">Inre</button>
        </div>
        <div class="sw-actions">
          <button type="button" class="sw-brass sw-turn-l">↺ Vrid</button>
          <button type="button" class="sw-pin-btn" hidden>📍 Lås pinne (kl. 12)</button>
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
      pinBtn.addEventListener('click', () => dispatch({ type: 'togglePin' }));

      // Direkt fingerdrag på Canvas
      let dragRing = -1;
      let dragAngle = 0;
      let dragPid = null;

      const getCenterAndRadii = () => {
        const w = cv.c.clientWidth || innerWidth;
        const h = cv.c.clientHeight || innerHeight;
        const cx = w / 2;
        const cy = h * 0.40;
        const R = Math.min(w * 0.36, h * 0.24);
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
        if (s.layer === 1 && Math.abs(dx) < R * 0.34 && y < cy - R * 0.88 && y > cy - R * 1.48) {
          if (s.pinnedRing !== null || pinnableRings(s).length > 0) {
            dispatch({ type: 'togglePin' });
            return;
          }
        }

        // Välj ring baserat på avstånd från centrum
        let ring = 0;
        if (dist < R * 0.56) ring = 2;
        else if (dist < R * 0.88) ring = 1;
        else ring = 0;

        dragRing = ring;
        dragPid = e.pointerId;
        dragAngle = Math.atan2(dy, dx);
        dispatch({ type: 'selectRing', ring });
        try { cv.c.setPointerCapture(e.pointerId); } catch {}
      });

      cv.c.addEventListener('pointermove', (e) => {
        if (dragRing < 0 || e.pointerId !== dragPid) return;
        const s = getState();
        if (s.phase !== 'safe' || s.zooming) return;
        const rect = cv.c.getBoundingClientRect();
        const { cx, cy } = getCenterAndRadii();
        const cur = Math.atan2(e.clientY - rect.top - cy, e.clientX - rect.left - cx);
        let diff = wrap(cur - dragAngle);
        while (diff >= SNAP_DRAG_RAD) {
          dispatch({ type: 'turn', ring: dragRing, dir: 1 });
          dragAngle = wrap(dragAngle + SNAP_DRAG_RAD);
          diff -= SNAP_DRAG_RAD;
        }
        while (diff <= -SNAP_DRAG_RAD) {
          dispatch({ type: 'turn', ring: dragRing, dir: -1 });
          dragAngle = wrap(dragAngle - SNAP_DRAG_RAD);
          diff += SNAP_DRAG_RAD;
        }
      });

      const endDrag = (e) => {
        if (e.pointerId !== dragPid) return;
        dragRing = -1;
        dragPid = null;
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
        // litet sista motryck: sista 15 % går trögt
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

      view.cleanup = () => cv.destroy();
      view.onRestart = () => {
        setPos(0);
        wrapEl.style.display = 'none';
        controls.style.display = '';
        nisseOffered = false;
      };
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.fillStyle = '#06110c';
      g.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.40;
      const R = Math.min(w * 0.36, h * 0.24);
      const ease = s.zooming ? 1 - Math.pow(1 - s.zoomT, 2) : 0;
      const camZoom = s.layer === 1 ? 2.3 : 1 + 1.3 * ease;

      // Mjukt nedtonad swish-vault.webp som djup yttre kassaskåpsram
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

      // Gyllene/smaragdgrön aura bakom ringarna
      const bgGrad = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R * 1.45);
      bgGrad.addColorStop(0, s.phase === 'slide' ? 'rgba(63,215,131,0.34)' : 'rgba(255,210,122,0.16)');
      bgGrad.addColorStop(1, 'rgba(6,17,12,0)');
      g.fillStyle = bgGrad;
      g.beginPath();
      g.arc(cx, cy, R * 1.45, 0, TAU);
      g.fill();

      // Swish-anden i kassaskåpskärnan i mitten
      const spiritR = s.phase === 'slide' ? R * 0.42 : R * 0.28;
      drawSpiritArt(g, cx, cy, spiritR, s.t * (s.phase === 'slide' ? 2.2 : 1), {
        alpha: s.phase === 'slide' ? 0.95 : (s.layer === 1 ? 0.9 : 0.55),
      });

      // Rita aktiva kugghjulsringar (och zoom-övergång Lager 1 -> Lager 2)
      if (s.zooming) {
        // Utgående Lager 1 glider isär som kameralins (1x -> 2.3x)
        drawVaultRings(g, cx, cy, R * (1 + 1.3 * ease), 1 - ease, s, 0);
        // Inkommande Lager 2 zoomar in mot 1.0x
        drawVaultRings(g, cx, cy, R * (0.43 + 0.57 * ease), ease, s, 1);
      } else if (s.phase === 'safe') {
        drawVaultRings(g, cx, cy, R, 1, s, s.layer);
      } else {
        // Final: blixtrande Swish-virvel runt anden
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

      // Gyllene ljusstråle rakt igenom alla 3 skåror kl. 12 vid Lager 1-lösning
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

      // Puls i guld/grönt vid Lager 2-lösning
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
      hintEl.textContent = 'Anden är fångad! Dra för att ta emot ➜';
      hintEl.classList.remove('warn');
      return;
    }

    slider.style.display = 'none';
    controls.style.display = '';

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
      btn.textContent = `${isPinned ? '📍 ' : atZero ? '✓ ' : ''}${RING_NAMES[idx]}`;
    });

    turnLBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'turn' && opt.dir < 0));
    turnRBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'turn' && opt.dir > 0));

    if (s.layer === 1 && !s.zooming) {
      pinBtn.hidden = false;
      const canPinAny = pinnableRings(s).length > 0;
      if (s.pinnedRing !== null) {
        pinBtn.disabled = false;
        pinBtn.textContent = `🔓 Lossa pinne (${RING_NAMES[s.pinnedRing]})`;
        pinBtn.classList.toggle('pinned', true);
        pinBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'unpin'));
      } else {
        pinBtn.disabled = !canPinAny;
        pinBtn.textContent = '📍 Lås pinne (kl. 12)';
        pinBtn.classList.toggle('pinned', false);
        pinBtn.classList.toggle('help-glow', Boolean(opt && opt.kind === 'pin'));
      }
    } else {
      pinBtn.hidden = true;
    }
  }

  function drawVaultRings(g, cx, cy, R, alpha, s, layerIdx) {
    if (alpha <= 0.01) return;
    const radii = [R * 1.0, R * 0.72, R * 0.45];
    const widths = [R * 0.21, R * 0.19, R * 0.17];
    const teethCounts = [24, 18, 12];
    const palettes = [
      { ring: '#1f5e3b', rim: '#d4a64a', glow: '#ffd27a' }, // Yttre: julgrön/mässing
      { ring: '#1f4f73', rim: '#a8dcfa', glow: '#9ae6ff' }, // Mitten: frostsilver/blå
      { ring: '#734b12', rim: '#ffd27a', glow: '#ffe79e' }, // Inre: Swish-kärna/guld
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
      const stepVal = layerIdx === s.layer ? s.visualSteps[i] : s.rings[i];
      const shakeOff = s.shakeTimer > 0 && s.shakeRing === i ? Math.sin(s.t * 55) * 0.08 * (s.shakeTimer / 0.45) : 0;
      const rot = stepVal * STEP_RAD + shakeOff;
      const atZero = layerIdx === s.layer && s.rings[i] === 0;
      const isSelected = layerIdx === s.layer && s.selectedRing === i;
      const isLinked = layerIdx === s.layer && s.linkTimer > 0 && s.linkRings.includes(i);
      const isPinned = layerIdx === 1 && s.layer === 1 && s.pinnedRing === i;

      g.save();
      g.translate(cx, cy);
      g.rotate(rot);

      // Kuggtänder runt ringen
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

      // Ringkropp
      g.lineWidth = lw;
      g.strokeStyle = pal.ring;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();

      // Ytter- & innerkant i metall
      g.lineWidth = isSelected ? 3 : 1.5;
      g.strokeStyle = isSelected ? '#fff' : pal.rim;
      g.beginPath();
      g.arc(0, 0, r + lw * 0.46, 0, TAU);
      g.stroke();

      // 6 diskreta stegmarkeringar
      for (let st = 0; st < STEPS; st++) {
        const a = TOP + st * STEP_RAD;
        g.fillStyle = st === 0 ? (atZero ? '#3fd783' : '#fff') : 'rgba(255,255,255,0.28)';
        g.beginPath();
        g.arc(Math.cos(a) * r, Math.sin(a) * r, st === 0 ? lw * 0.22 : lw * 0.1, 0, TAU);
        g.fill();
      }

      // Glödande nyckelskåra vid vinkel 0 (roterar med ringen)
      g.save();
      const slotCol = atZero ? '#3fd783' : pal.glow;
      g.fillStyle = slotCol;
      g.shadowColor = slotCol;
      g.shadowBlur = atZero ? 18 : 10;
      g.beginPath();
      g.roundRect(-lw * 0.22, -r - lw * 0.52, lw * 0.44, lw * 1.04, 4);
      g.fill();
      g.restore();

      // Kuggblixt / energilänk när ringen påverkades
      if (isLinked) {
        g.lineWidth = lw * 0.35;
        g.strokeStyle = `rgba(255, 224, 130, ${0.75 * (s.linkTimer / 0.35)})`;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }

      // Låspinne-markör på själva ringen om låst
      if (isPinned) {
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(0, -r, lw * 0.42, 0, TAU);
        g.stroke();
      }

      g.restore();
    }

    // Kuggblixt-linje mellan kopplade ringar vid kl. 12-sidan
    if (layerIdx === s.layer && s.linkTimer > 0 && s.linkRings.length >= 2) {
      const la = s.linkTimer / 0.35;
      g.save();
      g.strokeStyle = `rgba(255, 215, 110, ${la})`;
      g.lineWidth = 3.5;
      g.shadowColor = '#ffd27a';
      g.shadowBlur = 14;
      const minR = Math.min(...s.linkRings.map((idx) => radii[idx]));
      const maxR = Math.max(...s.linkRings.map((idx) => radii[idx]));
      g.beginPath();
      g.moveTo(cx, cy - maxR);
      g.lineTo(cx - 5, cy - (maxR + minR) / 2);
      g.lineTo(cx + 5, cy - (maxR + minR) / 2);
      g.lineTo(cx, cy - minR);
      g.stroke();
      g.restore();
    }

    // Klickbar mässings-låspinne vid kl. 12 i Lager 2
    if (layerIdx === 1 && s.layer === 1) {
      const canPin = pinnableRings(s).length > 0;
      if (s.pinnedRing !== null) {
        const pr = radii[s.pinnedRing];
        g.save();
        g.fillStyle = '#ffd27a';
        g.strokeStyle = '#4a2e00';
        g.lineWidth = 2;
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 14;
        // Sprint som går ner från kl. 12 in i låst ring
        g.beginPath();
        g.roundRect(cx - 5, cy - R * 1.28, 10, R * 1.28 - pr + 10, 5);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(cx, cy - R * 1.30, 11, 0, TAU);
        g.fill();
        g.stroke();
        g.restore();
      } else if (canPin) {
        // Lysande klickbar låspinne-ikon ovanför kl. 12
        const pulse = 0.7 + 0.3 * Math.sin(s.t * 6);
        g.save();
        g.globalAlpha = alpha * pulse;
        g.fillStyle = '#ffd27a';
        g.shadowColor = '#ffd27a';
        g.shadowBlur = 14;
        g.beginPath();
        g.arc(cx, cy - R * 1.30, 11, 0, TAU);
        g.fill();
        g.fillStyle = '#2a1600';
        g.font = 'bold 12px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('📍', cx, cy - R * 1.30);
        g.restore();
      }
    }

    g.restore();
  }
}
