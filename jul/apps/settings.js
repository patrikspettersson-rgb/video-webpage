/** Scen 9 — Inställningar (ORDER #011): 3 tydliga, låsbara delmål med kopparkablar, spökhand & levande ande. */
import { createApp } from './common.js';
import { el, assetUrl } from '../util.js';
import { createSpiritActor } from '../spirit.js';

export const NAMES = ['Flygplansläge', 'Bluetooth', 'Wi-Fi', 'Swish-kanal', 'Julfrid'];
export const GOAL = [0, 1, 1, 1, 1];

// Delmål 1 (index 0): [0]
// Delmål 2 (index 1, 2): Bluetooth (1) växlar [1, 2]; Wi-Fi (2) växlar [2]
// Delmål 3 (index 3, 4): Swish-kanal (3) växlar [3, 4]; Julfrid (4) växlar [4]
export const LINKS = [[0], [1, 2], [2], [3, 4], [4]];

const MILESTONE_HINTS = [
  'Delmål 1/3 — Öppna signalvägen: slå AV Flygplansläge',
  'Delmål 2/3 — Slå PÅ Bluetooth & Wi-Fi och knäpp bort handen!',
  'Delmål 3/3 — Slå PÅ Swish-kanal & Julfrid för att låsa in Julfriden!',
];

export function nextHintSwitch(s) {
  if (s.milestone === 0) return s.sw[0] === 1 ? 0 : null;
  if (s.milestone === 1) {
    if (s.hand) return null; // knäpp bort handen först
    if (s.sw[1] === 0 && s.sw[2] === 0) return 1; // Bluetooth tar båda!
    if (s.sw[1] === 0 && s.sw[2] === 1) return 1;
    if (s.sw[1] === 1 && s.sw[2] === 0) return 2;
    return null;
  }
  if (s.milestone === 2) {
    if (s.sw[3] === 0 && s.sw[4] === 0) return 3; // Swish-kanal tar båda!
    if (s.sw[3] === 0 && s.sw[4] === 1) return 3;
    if (s.sw[3] === 1 && s.sw[4] === 0) return 4;
  }
  return null;
}

export function createSettingsState(help = false) {
  return {
    status: 'play',
    t: 0,
    milestone: 0, // 0, 1, 2
    locked: [false, false, false, false, false],
    sw: [1, 0, 0, 0, 0], // Flygplansläge PÅ, övriga AV
    flash: [],
    flashT: 0,
    from: -1,
    help,
    hand: null,
    handSwatted: false,
    stageClicks: 0,
    clicks: 0,
    spiritEvent: null,
  };
}

export function isRowEnabled(s, i) {
  if (s.locked[i] || s.status !== 'play') return false;
  if (s.milestone === 0) return i === 0;
  if (s.milestone === 1) return i === 1 || i === 2;
  return i === 3 || i === 4;
}

export function mount(ctx) {
  let spirit = null;
  let V = null;
  let nisseShown = false;

  return createApp({
    ctx,
    title: '⚙️ Inställningar',
    bg: 'settings-bg.webp',
    extraHead: '<span class="st-prog-badge">Delmål 1/3</span>',
    init: (help) => {
      nisseShown = help;
      return createSettingsState(help);
    },
    reduce(s, a) {
      if (a.type === 'nisse') {
        s.help = true;
        return s;
      }
      if (a.type === 'tap' && s.status === 'play') {
        const i = a.i;
        if (!isRowEnabled(s, i)) return s;
        LINKS[i].forEach((j) => { s.sw[j] ^= 1; });
        s.flash = LINKS[i];
        s.flashT = 0.55;
        s.from = i;
        s.clicks++;
        s.stageClicks++;
        ctx.audio.sfx('spark');

        if (!s.help && s.stageClicks >= 10 && !nisseShown) {
          nisseShown = true;
          V?.softFail?.(); V?.softFail?.(); V?.softFail?.();
        }

        if (s.milestone === 0 && s.sw[0] === 0) {
          s.locked[0] = true;
          s.milestone = 1;
          s.stageClicks = 0;
          s.flash = [0, 1, 2];
          s.flashT = 0.7;
          ctx.audio.sfx('chime', 1);
          s.spiritEvent = { mood: 'shock', react: 'shock', voice: 'hit', text: 'Va?! Mitt Flygplansläge!' };
        } else if (s.milestone === 1) {
          if (s.sw[2] === 1 && !s.handSwatted && !s.hand) {
            s.hand = { x: 1.05 };
            ctx.audio.sfx('warn');
            s.spiritEvent = { mood: 'laugh', react: 'laugh', voice: 'laugh', text: 'Haha, mitt Wi-Fi!' };
          } else if (s.sw[1] === 1 && s.sw[2] === 1 && s.handSwatted) {
            s.locked[1] = true;
            s.locked[2] = true;
            s.milestone = 2;
            s.stageClicks = 0;
            s.flash = [1, 2, 3, 4];
            s.flashT = 0.7;
            ctx.audio.sfx('chime', 2);
            s.spiritEvent = { mood: 'shock', react: 'shock', voice: 'hit', text: 'Aj! Släpp mitt nät!' };
          }
        } else if (s.milestone === 2 && s.sw[3] === 1 && s.sw[4] === 1) {
          s.locked[3] = true;
          s.locked[4] = true;
          s.status = 'win';
          ctx.audio.sfx('chime', 4);
          s.spiritEvent = { mood: 'laugh', react: 'dart', voice: 'escape', text: 'Nej, inte Julfriden!', dart: true };
        }
      }
      if (a.type === 'swat' && s.hand && s.status === 'play') {
        s.hand = null;
        s.handSwatted = true;
        ctx.audio.sfx('snap');
        s.spiritEvent = { mood: 'shock', react: 'shock', voice: 'hit', text: 'Aj! Släpp handen!' };
        if (s.milestone === 1 && s.sw[1] === 1 && s.sw[2] === 1) {
          s.locked[1] = true;
          s.locked[2] = true;
          s.milestone = 2;
          s.stageClicks = 0;
          s.flash = [1, 2, 3, 4];
          s.flashT = 0.7;
          ctx.audio.sfx('chime', 2);
        }
      }
      if (a.type === 'tick') {
        s.t += a.dt;
        s.flashT = Math.max(0, s.flashT - a.dt);
        if (s.hand) {
          s.hand.x -= a.dt * (s.help ? 0.16 : 0.28);
          if (s.hand.x <= 0.68) {
            s.sw[2] = 0; // slår av Wi-Fi — aldrig Game Over!
            s.hand = null;
            ctx.audio.sfx('snap');
            s.spiritEvent = { mood: 'laugh', react: 'laugh', voice: 'laugh', text: 'Hihi! Wi-Fi av igen!' };
          }
        }
      }
      return s;
    },
    setup(view, dispatch) {
      V = view;
      ctx.audio.setPuzzleDucking?.(true);

      const topBar = el('div', 'st-topbar', `
        <div class="st-steps">
          <span class="st-step active" data-step="0">1/3 Signal</span>
          <span class="st-step" data-step="1">2/3 Nät</span>
          <span class="st-step" data-step="2">3/3 Julfrid</span>
        </div>
        <div class="st-hint">${MILESTONE_HINTS[0]}</div>
      `);
      view.body.appendChild(topBar);

      const board = el('div', 'st-board');
      const list = el('div', 'sw-list');
      board.appendChild(list);
      board.insertAdjacentHTML('beforeend', '<svg class="traces" width="100%" height="100%"></svg>');
      view.body.appendChild(board);

      view.topBar = topBar;
      view.board = board;
      view.svg = board.querySelector('svg');
      view.diodes = el('div', 'st-diodes', '<span class="st-diode"></span>'.repeat(5));
      view.body.appendChild(view.diodes);

      view.rows = NAMES.map((n, i) => {
        const r = el('div', 'sw-row glass brass', `
          <span class="sw-label"><i class="sw-dot"></i>${n}</span>
          <span class="sw-right"><span class="sw-done" hidden>✓ Klar</span><span class="tog lever"></span></span>
        `);
        r.addEventListener('click', () => dispatch({ type: 'tap', i }));
        list.appendChild(r);
        return r;
      });

      const hand = el('button', 'hand-wrap', `<img class="hand-img" src="${assetUrl('settings-hand.webp')}" alt="" draggable="false"><span class="hand-pulse">Knäpp bort handen!</span>`);
      hand.type = 'button';
      hand.hidden = true;
      hand.addEventListener('pointerdown', (e) => { e.stopPropagation(); dispatch({ type: 'swat' }); });
      board.appendChild(hand);
      view.hand = hand;

      spirit = createSpiritActor(view.body, { mood: 'idle', audio: ctx.audio, size: 78, className: 'spirit-peek-settings' });
      setTimeout(() => {
        spirit?.say('Rör inte Flygplansläget!', { mood: 'laugh', voice: 'talk', audio: ctx.audio, duration: 2400 });
      }, 280);

      view.cleanup = () => {
        ctx.audio.setPuzzleDucking?.(false);
        spirit?.destroy();
        spirit = null;
      };
    },
    render(s, view) {
      if (s.spiritEvent && spirit) {
        const ev = s.spiritEvent;
        s.spiritEvent = null;
        if (ev.dart) {
          spirit.say(ev.text, { mood: 'laugh', voice: false, audio: ctx.audio, duration: 1500 });
          spirit.dartAway(ctx.audio);
        } else {
          spirit.react(ev.react || ev.mood);
          spirit.say(ev.text, { mood: ev.mood, voice: ev.voice, audio: ctx.audio, duration: 2100 });
        }
      }

      const hintIdx = s.help ? nextHintSwitch(s) : null;
      view.rows.forEach((r, i) => {
        const enabled = isRowEnabled(s, i);
        const lockedDone = s.locked[i];
        const lockedFuture = !enabled && !lockedDone;
        r.classList.toggle('is-done', lockedDone);
        r.classList.toggle('is-future', lockedFuture);
        r.querySelector('.tog').classList.toggle('on', !!s.sw[i]);
        r.querySelector('.sw-done').hidden = !lockedDone;
        r.style.outline = hintIdx === i ? '3px solid #2ecc71' : 'none';
      });

      const airplane = s.sw[0] === 1;
      const peace = s.status === 'win' || (s.locked[3] && s.locked[4]);
      view.board.style.filter = `brightness(${airplane ? 0.62 : 1}) ${peace ? 'sepia(.22) saturate(1.25)' : ''}`;

      view.head.querySelector('.st-prog-badge').textContent = s.status === 'win' ? '3/3 Klar ✓' : `Delmål ${s.milestone + 1}/3`;
      view.topBar.querySelector('.st-hint').textContent = s.status === 'win'
        ? 'Alla 3 delmål klara — Julfriden är låst! ✨'
        : s.hand
          ? '⚠️ Spökhanden smyger mot Wi-Fi — knäpp bort den!'
          : MILESTONE_HINTS[s.milestone];

      view.topBar.querySelectorAll('.st-step').forEach((elStep, idx) => {
        elStep.classList.toggle('done', idx < s.milestone || s.status === 'win');
        elStep.classList.toggle('active', idx === s.milestone && s.status !== 'win');
      });

      [...view.diodes.children].forEach((d, idx) => {
        const on = s.status === 'win' ? true : s.sw[idx] === GOAL[idx] && (idx === 0 ? s.locked[0] : idx <= 2 ? s.milestone >= 1 && s.sw[idx] === 1 : s.sw[idx] === 1);
        d.classList.toggle('on', Boolean(on));
      });

      // Kopparkablar mellan kopplade reglage
      const pairs = [[0, 1], [1, 2], [3, 4]];
      let svg = '';
      for (const [a, b] of pairs) {
        const ra = view.rows[a], rb = view.rows[b];
        if (!ra || !rb) continue;
        const y1 = ra.offsetTop + ra.offsetHeight / 2;
        const y2 = rb.offsetTop + rb.offsetHeight / 2;
        const x = 14 + a * 4;
        const hot = s.flashT > 0 && (s.flash.includes(a) || s.flash.includes(b));
        const activeStage = (a === 0 && s.milestone >= 0) || (a === 1 && s.milestone >= 1) || (a === 3 && s.milestone >= 2);
        svg += `<path d="M ${x} ${y1} L ${x} ${y2}" stroke="${hot ? '#ffe36a' : activeStage ? '#d98a3d88' : '#d98a3d28'}" stroke-width="${hot ? 4.5 : 2.5}" fill="none" ${hot ? 'filter="drop-shadow(0 0 6px #ffe36a)"' : ''}/>`;
        if (hot) svg += `<circle cx="${x}" cy="${y2}" r="5.5" fill="#ffe36a"/>`;
      }
      view.svg.innerHTML = svg;

      if (s.hand && view.rows[2]) {
        view.hand.hidden = false;
        view.hand.style.left = `${Math.round(s.hand.x * view.board.clientWidth)}px`;
        view.hand.style.top = `${Math.max(8, view.rows[2].offsetTop - 26)}px`;
      } else {
        view.hand.hidden = true;
      }
    },
  });
}
