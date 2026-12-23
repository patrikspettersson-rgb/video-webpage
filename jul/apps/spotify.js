/**
 * Scen 6 — Spotify (ORDER #012): 3D-vinyllabyrint från A (ytterspår) till B (centrum).
 * Behåller spotify-bg.webp, lutad 3D-vinyl (spotify-vinyl.webp), 3D-guldkula, lugn gyro-dödzon/utjämning
 * (+ 2D-tumspak), levande Swish-ande + Pixie-röst samt xmas-calm.mp3-koppling (audio.setSag).
 */
import { createApp } from './common.js';
import { fullCanvas, clamp, img, isReady, drawSprite } from '../util.js';
import { createSpiritActor, spiritPoseName, preloadSpiritPoses } from '../spirit.js';

const DEAD_DEG = 3; // dödzon i grader
const BG_W = 756, BG_H = 1344; // spotify-bg.webp
const TILT_X = 42 * Math.PI / 180, SQ = Math.cos(TILT_X);
const PLATTER = { x: 378, y: 660, r: 262 };
const TAU = Math.PI * 2;

// 3-ringars labyrint i normaliserad vinylradie (0..1)
export const WALLS = [
  { r: 0.68, gateAng: -Math.PI * 0.25, gateHalf: 0.26, bass: false }, // Spår 1 -> Spår 2
  { r: 0.42, gateAng: Math.PI * 0.72, gateHalf: 0.30, bass: true },   // Spår 2 -> Spår 3 (rytmisk basport)
  { r: 0.20, gateAng: -Math.PI * 0.62, gateHalf: 0.36, bass: false }, // Spår 3 -> Mål B
];
const OUTER_R = 0.92;
const GOAL_R = 0.16;
const BALL_R = 0.055;
const START_POS = { x: Math.cos(Math.PI * 0.58) * 0.80, y: Math.sin(Math.PI * 0.58) * 0.80 };

// Två skivskrap-fält som bromsar kulan och får musiken att svaja lätt
const SCRATCH_ZONES = [
  { r: 0.80, ang: -Math.PI * 0.78, halfAng: 0.22, halfR: 0.08 },
  { r: 0.55, ang: Math.PI * 0.16, halfAng: 0.24, halfR: 0.08 },
];

const SPIRIT_LINES = ['Hittar du in till mitten då?', 'Akta basporten! 😏', 'Snurrar det i huvudet?!'];

const normAng = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

/** Gyro (grader) -> -1..1 med 3° dödzon. */
export function gyroToTilt(deg) {
  const a = Math.abs(deg);
  if (a <= DEAD_DEG) return 0;
  return clamp(Math.sign(deg) * (a - DEAD_DEG) / 26, -1, 1);
}

/** Rytmisk basport på Port 2: ~2,5 s öppen, ~1,2 s stängd (alltid öppen med Nisse-hjälp). */
export function isBassGateOpen(t, help) {
  if (help) return true;
  const cyc = t % 3.7;
  return cyc < 2.5;
}

export function trackIndexFromRadius(r) {
  if (r <= GOAL_R) return 4; // Mål B
  if (r <= WALLS[2].r) return 3;
  if (r <= WALLS[1].r) return 3;
  if (r <= WALLS[0].r) return 2;
  return 1;
}

function inScratchZone(x, y) {
  const r = Math.hypot(x, y);
  const a = Math.atan2(y, x);
  for (const z of SCRATCH_ZONES) {
    if (Math.abs(r - z.r) <= z.halfR && Math.abs(normAng(a - z.ang)) <= z.halfAng) return true;
  }
  return false;
}

export function mount(ctx) {
  let cv;
  let onOri;
  return createApp({
    ctx,
    title: '🎵 Spotify — Vinyllabyrinten',
    bg: 'spotify-bg.webp',
    fullBody: true,
    init: (help) => ({
      status: 'play',
      t: 0,
      bx: START_POS.x,
      by: START_POS.y,
      vx: 0,
      vy: 0,
      tiltX: 0,
      tiltY: 0,
      tiltRawX: 0,
      tiltRawY: 0,
      track: 1,
      help: Boolean(help),
      scratching: false,
      bassOpen: true,
      windWarn: 0,
      windNext: 5.5,
      windDir: 1,
      windSent: false,
      spiritFlash: 0,
      rpm: 33,
    }),
    reduce(s, a) {
      switch (a.type) {
        case 'nisse':
          return { ...s, help: true, bassOpen: true };
        case 'tilt':
          s.tiltRawX = clamp(a.v ?? a.vx ?? 0, -1, 1);
          if (a.vy !== undefined) s.tiltRawY = clamp(a.vy, -1, 1);
          return s;
        case 'tick': {
          const dt = Math.min(0.05, a.dt || 0.016);
          s.t += dt;
          if (!s.help && s.t >= 30) s.help = true; // Nisse-hjälp efter 30 s

          // Lugn lågpassutjämning av gyro/tumspak
          const smooth = 1 - Math.exp(-dt * 5.2);
          s.tiltX += (s.tiltRawX - s.tiltX) * smooth;
          s.tiltY += (s.tiltRawY - s.tiltY) * smooth;

          s.bassOpen = isBassGateOpen(s.t, s.help);
          s.scratching = inScratchZone(s.bx, s.by);

          // Acceleration från lutning + mild friktion (extra segt på skivskrap-fält)
          const accel = 1.65;
          const damp = s.scratching ? 6.2 : 2.6;
          s.vx += s.tiltX * accel * dt;
          s.vy += s.tiltY * accel * dt;

          // Förvarnad, mild vindknuff från Swish-anden på Spår 2
          const curTrack = trackIndexFromRadius(Math.hypot(s.bx, s.by));
          if (curTrack === 2 && !s.help) {
            s.windNext -= dt;
            if (s.windNext <= 1.0 && s.windWarn <= 0 && !s.windSent) {
              s.windWarn = 1.0;
              s.windDir = ((s.t * 10) | 0) % 2 ? 1 : -1;
              ctx.audio.sfx('warn');
            }
            if (s.windWarn > 0) {
              s.windWarn = Math.max(0, s.windWarn - dt);
              if (s.windWarn <= 0 && !s.windSent) {
                s.windSent = true;
                // Tangentiell mild vindknuff längs Spår 2
                const ang = Math.atan2(s.by, s.bx);
                s.vx += -Math.sin(ang) * 0.42 * s.windDir;
                s.vy += Math.cos(ang) * 0.42 * s.windDir;
                s.spiritFlash = 0.45;
                ctx.audio.sfx('thump');
                ctx.audio.playSpiritVoice?.('laugh');
              }
            }
            if (s.windNext <= -4.5) {
              s.windNext = 5.5;
              s.windSent = false;
            }
          } else {
            s.windWarn = Math.max(0, s.windWarn - dt);
          }

          s.vx -= s.vx * damp * dt;
          s.vy -= s.vy * damp * dt;
          const maxV = s.scratching ? 0.35 : 0.92;
          const sp = Math.hypot(s.vx, s.vy);
          if (sp > maxV) { s.vx = (s.vx / sp) * maxV; s.vy = (s.vy / sp) * maxV; }

          const prevR = Math.hypot(s.bx, s.by);
          let nx = s.bx + s.vx * dt;
          let ny = s.by + s.vy * dt;
          let nr = Math.hypot(nx, ny);
          const ang = Math.atan2(ny, nx);

          // Yttre mässingsräcke — kulan ramlar aldrig av skivan
          if (nr > OUTER_R - BALL_R) {
            const clampedR = OUTER_R - BALL_R;
            nx = Math.cos(ang) * clampedR;
            ny = Math.sin(ang) * clampedR;
            const ux = Math.cos(ang), uy = Math.sin(ang);
            const vn = s.vx * ux + s.vy * uy;
            if (vn > 0) {
              s.vx -= 1.35 * vn * ux;
              s.vy -= 1.35 * vn * uy;
            }
            nr = clampedR;
          }

          // Fysiska mässingsväggar mellan spåren (med 3 portar inåt)
          for (const w of WALLS) {
            const open = !w.bass || s.bassOpen;
            const inGate = open && Math.abs(normAng(ang - w.gateAng)) <= w.gateHalf;
            if (inGate) continue;
            const crosses = (prevR >= w.r && nr - BALL_R < w.r) || (prevR <= w.r && nr + BALL_R > w.r);
            if (crosses || Math.abs(nr - w.r) < BALL_R) {
              const side = prevR >= w.r ? 1 : -1;
              const targetR = w.r + side * BALL_R;
              nx = Math.cos(ang) * targetR;
              ny = Math.sin(ang) * targetR;
              const ux = Math.cos(ang), uy = Math.sin(ang);
              const vn = s.vx * ux + s.vy * uy;
              if (vn * side < 0) {
                s.vx -= 1.3 * vn * ux;
                s.vy -= 1.3 * vn * uy;
              }
              nr = targetR;
            }
          }

          s.bx = nx;
          s.by = ny;
          s.track = trackIndexFromRadius(nr);
          s.spiritFlash = Math.max(0, s.spiritFlash - dt);
          s.rpm += ((s.scratching ? 24 : 33) - s.rpm) * dt * 3;

          // Mål B nått!
          if (nr <= GOAL_R) {
            s.status = 'win';
            ctx.audio.sfx('chime', 3);
            ctx.audio.playSpiritVoice?.('shock');
          }
        }
      }
      return s;
    },
    setup(view, dispatch) {
      preloadSpiritPoses();
      cv = fullCanvas(view.body);
      view.cv = cv;
      ctx.audio.setMode?.('calm');
      const peekSpirit = createSpiritActor(view.body, { mood: 'laugh', audio: ctx.audio, size: 74, className: 'spirit-peek-spotify' });
      let peekIdx = 0;
      const peekTimer = setInterval(() => {
        peekSpirit.react('laugh');
        peekSpirit.say(SPIRIT_LINES[peekIdx++ % SPIRIT_LINES.length], { mood: 'laugh', voice: 'talk', audio: ctx.audio, duration: 2200 });
      }, 4800);
      view.peekSpirit = peekSpirit;

      let joy = null;
      onOri = (e) => {
        if (joy !== null) return;
        const gx = e.gamma != null ? gyroToTilt(e.gamma) : 0;
        const gy = e.beta != null ? gyroToTilt(e.beta - 42) : 0;
        dispatch({ type: 'tilt', vx: gx, vy: gy });
      };
      window.addEventListener('deviceorientation', onOri);

      // 2D-tumspak (dra i valfri riktning för att luta skivan)
      const p0 = { x: 0, y: 0 };
      cv.c.addEventListener('pointerdown', (e) => {
        p0.x = e.clientX;
        p0.y = e.clientY;
        joy = { x: 0, y: 0 };
        cv.c.setPointerCapture?.(e.pointerId);
      });
      cv.c.addEventListener('pointermove', (e) => {
        if (!joy) return;
        joy.x = clamp((e.clientX - p0.x) / 72, -1, 1);
        joy.y = clamp((e.clientY - p0.y) / 72, -1, 1);
        dispatch({ type: 'tilt', vx: joy.x, vy: joy.y });
      });
      const up = () => { joy = null; dispatch({ type: 'tilt', vx: 0, vy: 0 }); };
      cv.c.addEventListener('pointerup', up);
      cv.c.addEventListener('pointercancel', up);

      view.cleanup = () => {
        clearInterval(peekTimer);
        peekSpirit.destroy();
        window.removeEventListener('deviceorientation', onOri);
        cv.destroy();
        ctx.audio.setSag(0);
        ctx.audio.setMode?.('chase');
      };
      view.onRestart = () => ctx.audio.setSag(0);
    },
    render(s, view) {
      const { g, w, h } = view.cv;
      g.clearRect(0, 0, w, h);

      const k = Math.max(w / BG_W, h / BG_H);
      const ox = (w - BG_W * k) / 2, oy = (h - BG_H * k) / 2;
      const cx = ox + PLATTER.x * k, cy = oy + PLATTER.y * k, R = PLATTER.r * k;

      if (s.spiritFlash > 0 || (s.windWarn > 0 && ((s.t * 10) | 0) % 2)) {
        g.fillStyle = s.spiritFlash > 0 ? 'rgba(255,196,74,0.2)' : 'rgba(255,107,107,0.12)';
        g.fillRect(0, 0, w, h);
      }

      const vin = img('spotify-vinyl.webp');
      const sq = SQ - Math.abs(s.tiltY) * 0.05;
      const rotZ = s.tiltX * 0.11;

      g.save();
      g.translate(cx, cy);
      g.rotate(rotZ);
      g.scale(1, sq);

      // 3D-skivans tjocklek/kant
      const T = R * 0.1;
      for (let i = T; i >= 1; i -= 1.5) {
        g.fillStyle = i > T * 0.6 ? '#07070b' : i > T * 0.3 ? '#15151d' : '#232330';
        g.beginPath(); g.arc(0, i, R * 0.97, 0, TAU); g.fill();
      }

      // Snurrande vinyltextur
      g.save();
      g.rotate(s.t * (s.rpm / 33) * 2.2);
      if (isReady(vin)) g.drawImage(vin, -R * 0.98, -R * 0.98, R * 1.96, R * 1.96);
      else { g.fillStyle = '#111'; g.beginPath(); g.arc(0, 0, R * 0.95, 0, TAU); g.fill(); }
      g.restore();

      // Skivskrap-fält (markerade röda/amber varningsbågar)
      for (const z of SCRATCH_ZONES) {
        g.save();
        g.strokeStyle = 'rgba(255,95,72,0.52)';
        g.lineWidth = z.halfR * 1.9 * R;
        g.setLineDash([6, 5]);
        g.beginPath();
        g.arc(0, 0, z.r * R, z.ang - z.halfAng, z.ang + z.halfAng);
        g.stroke();
        g.restore();
      }

      // Mål B — glödande gyllene centrumetikett med Swish-anden i mitten
      const goalGrad = g.createRadialGradient(0, 0, R * 0.02, 0, 0, GOAL_R * R * 1.15);
      goalGrad.addColorStop(0, '#fff7c8');
      goalGrad.addColorStop(0.55, '#f2b13e');
      goalGrad.addColorStop(1, '#7a4b09');
      g.fillStyle = goalGrad;
      g.beginPath(); g.arc(0, 0, GOAL_R * R * 1.1, 0, TAU); g.fill();
      g.strokeStyle = '#3fd783';
      g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, GOAL_R * R * 1.1, 0, TAU); g.stroke();
      drawSprite(g, spiritPoseName(s.status === 'win' ? 'shock' : 'laugh'), 0, 0, GOAL_R * R * 0.9, s.t, { glow: '#ffd27a', blend: 'source-over' });

      // Start A-markering på ytterspåret
      g.save();
      g.fillStyle = 'rgba(46,204,113,0.9)';
      g.shadowColor = '#2ecc71'; g.shadowBlur = 12;
      g.beginPath(); g.arc(START_POS.x * R, START_POS.y * R, R * 0.068, 0, TAU); g.fill();
      g.fillStyle = '#062010';
      g.font = `900 ${Math.max(12, R * 0.085) | 0}px sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('A', START_POS.x * R, START_POS.y * R);
      g.restore();

      // Nisse-hjälp: lysande spårlinje genom portarna in mot B
      if (s.help) {
        g.save();
        g.strokeStyle = 'rgba(63,215,131,0.75)';
        g.lineWidth = 4;
        g.setLineDash([8, 6]);
        g.beginPath();
        g.moveTo(s.bx * R, s.by * R);
        for (const wl of WALLS) {
          if (Math.hypot(s.bx, s.by) > wl.r) {
            g.lineTo(Math.cos(wl.gateAng) * wl.r * R, Math.sin(wl.gateAng) * wl.r * R);
          }
        }
        g.lineTo(0, 0);
        g.stroke();
        g.restore();
      }

      // Yttre mässingsräcke
      g.save();
      g.strokeStyle = '#d4a64a';
      g.lineWidth = Math.max(5, R * 0.028);
      g.shadowColor = '#000'; g.shadowBlur = 8;
      g.beginPath(); g.arc(0, 0, OUTER_R * R, 0, TAU); g.stroke();
      g.restore();

      // 3 inre mässingsväggar med gyllene portar & vägvisarpilar
      for (const wl of WALLS) {
        const wr = wl.r * R;
        const open = !wl.bass || s.bassOpen;
        g.save();
        g.strokeStyle = wl.bass && !open ? '#ff6b6b' : '#e0b356';
        g.lineWidth = Math.max(5, R * 0.026);
        g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 6;
        g.beginPath();
        if (open) {
          g.arc(0, 0, wr, wl.gateAng + wl.gateHalf, wl.gateAng - wl.gateHalf + TAU);
        } else {
          g.arc(0, 0, wr, 0, TAU);
        }
        g.stroke();

        // Portmarkering & gyllene inåtpil
        const gx = Math.cos(wl.gateAng) * wr;
        const gy = Math.sin(wl.gateAng) * wr;
        g.fillStyle = open ? '#ffd27a' : '#ff4d4d';
        g.shadowColor = open ? '#ffd27a' : '#ff4d4d';
        g.shadowBlur = 14;
        g.translate(gx, gy);
        g.rotate(wl.gateAng + Math.PI); // pekar inåt mot centrum B
        const arr = R * 0.055;
        g.beginPath();
        g.moveTo(arr, 0);
        g.lineTo(-arr * 0.6, -arr * 0.7);
        g.lineTo(-arr * 0.6, arr * 0.7);
        g.closePath();
        g.fill();
        g.restore();
      }

      // Kulans kontaktskugga på vinylen
      const kr = Math.max(12, R * BALL_R * 1.15);
      g.fillStyle = '#000a';
      g.beginPath(); g.ellipse(s.bx * R + kr * 0.2, s.by * R + kr * 0.15, kr * 1.05, kr * 0.65, 0, 0, TAU); g.fill();
      g.restore();

      // 3D-guldkulan i skärmplan ovanför vinylen
      const lx = s.bx * R, ly = s.by * R * sq;
      const bxs = cx + Math.cos(rotZ) * lx - Math.sin(rotZ) * ly;
      const bys = cy + Math.sin(rotZ) * lx + Math.cos(rotZ) * ly - kr * 0.55;
      const halo = g.createRadialGradient(bxs, bys, kr * 0.3, bxs, bys, kr * 2.6);
      halo.addColorStop(0, s.scratching ? '#ff6b6b88' : '#ffd27a88');
      halo.addColorStop(1, '#0000');
      g.fillStyle = halo; g.beginPath(); g.arc(bxs, bys, kr * 2.6, 0, TAU); g.fill();

      const ball = g.createRadialGradient(bxs - kr * 0.35, bys - kr * 0.4, kr * 0.1, bxs, bys, kr);
      ball.addColorStop(0, '#fff6c8'); ball.addColorStop(0.35, '#ffd24a'); ball.addColorStop(0.8, '#a8700f'); ball.addColorStop(1, '#5a3503');
      g.fillStyle = ball; g.beginPath(); g.arc(bxs, bys, kr, 0, TAU); g.fill();

      // Tydlig progression upptill: A -> B: Spår 1/3 -> 2/3 -> 3/3 -> Mål B!
      const progLabel = s.track >= 4 ? 'Mål B nått! 🎉' : `A → B: Spår ${s.track}/3 → Mål B!`;
      g.save();
      g.fillStyle = 'rgba(8,18,14,0.82)';
      const pw = Math.min(w - 28, 320);
      const px = (w - pw) / 2, py = h * 0.08 + 18;
      if (g.roundRect) { g.beginPath(); g.roundRect(px, py, pw, 44, 14); g.fill(); }
      else g.fillRect(px, py, pw, 44);
      g.strokeStyle = '#ffd27a66'; g.lineWidth = 1.5;
      if (g.roundRect) { g.beginPath(); g.roundRect(px, py, pw, 44, 14); g.stroke(); }
      g.fillStyle = '#ffe9a8'; g.textAlign = 'center'; g.font = '800 14px sans-serif';
      g.fillText(progLabel, w / 2, py + 19);
      g.fillStyle = '#c8f7dc'; g.font = '600 11px sans-serif';
      g.fillText(s.bassOpen ? 'Luta mobilen (eller dra med tummen) mot portarna' : '⏳ Basport 2 stängd — vänta ett ögonblick…', w / 2, py + 35);
      g.restore();

      if (s.windWarn > 0) {
        g.fillStyle = '#ffd27a'; g.textAlign = 'center'; g.font = '800 20px sans-serif';
        g.fillText('💨 ANDE-VIND PÅ SPÅR 2!', w / 2, cy - R * SQ - 18);
      }
      if (s.scratching) {
        g.fillStyle = '#ff8570'; g.textAlign = 'center'; g.font = '800 14px sans-serif';
        g.fillText('📀 Skivskrap — bromsar!', w / 2, cy + R * SQ + 26);
      }

      // Ljudkoppling: xmas-calm.mp3 svajar lätt vid skivskrap
      ctx.audio.setSag(s.status === 'play' && s.scratching ? 0.65 : 0);
    },
  });
}
