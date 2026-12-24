/**
 * Instagram — ORDER #020: Grafisk Harry Potter-frågesport i äkta Insta-flödeslayout.
 * 12 st 2×2-bildkort (3×A, 3×B, 3×C, 3×D). 2 omgångar × 3 unika slumpade frågor.
 * 3/3 rätt -> glitter & flykt -> nästa app (Candy Crush).
 * Miss i Omgång 1 -> Omgång 2 med 3 nya oanvända frågor.
 * Miss även i Omgång 2 -> anden skämtar i glitterregn & drar ändå vidare -> onAppWin().
 */
import { el, assetUrl } from '../util.js';
import { createSpiritActor } from '../spirit.js';

export const HP_QUIZ_CARDS = [
  { img: 'hp-quiz-01.webp', answer: 1, label: 'B. Hufflepuff', q: 'Vilket elevhem grundades av Helga och har lojalitet, tålamod och rättvisa som motto?' },
  { img: 'hp-quiz-02.webp', answer: 1, label: 'B. Gyllene kvick', q: 'Fångar sökaren denna i quidditch får laget 150 poäng och matchen avslutas direkt!' },
  { img: 'hp-quiz-03.webp', answer: 2, label: 'C. Katt', q: 'Vad var Hermiones smarta husdjur Krumben för slags djur?' },
  { img: 'hp-quiz-04.webp', answer: 3, label: 'D. Marodörkartan', q: "Vilket föremål aktiveras med orden 'Jag svär högtidligen att jag inte har något gott i sinnet'?" },
  { img: 'hp-quiz-05.webp', answer: 1, label: 'B. Hogwarts Express', q: "Vad kliver eleverna ombord på från perrong 9¾ vid King's Cross?" },
  { img: 'hp-quiz-06.webp', answer: 2, label: 'C. Trehövdad hund', q: 'Vad var Fluffy som vaktade falluckan till De vises sten och somnade av harpmusik?' },
  { img: 'hp-quiz-07.webp', answer: 0, label: 'A. Fenix', q: 'Vad är Fawkes – Dumbledores fågel med läkande tårar som återföds ur aska?' },
  { img: 'hp-quiz-08.webp', answer: 2, label: 'C. Ollivanders', q: "I vilken berömd butik i Diagongränden säger man att 'trollstaven väljer trollkarlen'?" },
  { img: 'hp-quiz-09.webp', answer: 0, label: 'A. Kronhjort', q: 'Vilken skepnad tar Harrys lysande Patronus när han jagar bort dementorer?' },
  { img: 'hp-quiz-10.webp', answer: 0, label: 'A. Alruna', q: 'Vilken växt på professor Sprouts örtlära kräver hörselkåpor för att inte svimma av skriket?' },
  { img: 'hp-quiz-11.webp', answer: 3, label: 'D. Medaljong', q: 'Vilken horrokrux bar Salazar Slytherins märke och hamnade runt Dolores Umbridges hals?' },
  { img: 'hp-quiz-12.webp', answer: 3, label: 'D. Kristallkula', q: 'Vad stirrar eleverna in i på professor Trelawneys lektioner i spådomskonst?' },
];

const NONSENSE_COMMENTS = [
  ['@dobby_free', 'Har nån sett en udda strumpa?'],
  ['@draco_m', 'Sluta tagga mig i det här'],
  ['@neville_l', 'Har nån sett paddan Trevor?!'],
  ['@weasley_twins', 'Färska kräk-kolor i bion 🍬'],
  ['@hagrid_keeper', 'Helt ofarlig drake, jag lovar'],
  ['@moaning_m', 'Ingen frågar nånsin mig...'],
  ['@luna_l', 'Akta er för narglar i mobilen ✨'],
  ['@snape_potions', 'Tio poäng avdrag för långsamt klick.'],
];

const CELL_LETTERS = ['A', 'B', 'C', 'D'];

export function buildHpQuizDeck(rng = Math.random) {
  const deck = HP_QUIZ_CARDS.map((c, idx) => ({ ...c, id: idx + 1 }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function mount({ audio, onAppWin, rng = Math.random, timings = {} }) {
  const T = {
    nextMs: timings.nextMs ?? 900,
    wrongMs: timings.wrongMs ?? 1700,
    retryMs: timings.retryMs ?? 1400,
    winMs: timings.winMs ?? 900,
    pityMs: timings.pityMs ?? 1600,
    swipeMs: timings.swipeMs ?? 160,
  };

  const deck = buildHpQuizDeck(rng);
  const state = {
    attempt: 1,
    qIdx: 0,
    score: 0,
    likes: 1247,
    locked: false,
    status: 'play',
    deck,
    roundCards: deck.slice(0, 3),
    lastCorrect: null,
  };

  const root = el('div', 'app ig-app');
  root.style.backgroundImage = `url(${assetUrl('instagram-bg.webp')})`;
  root.innerHTML = `
    <div class="ig-feed">
      <header class="ig-header">
        <div class="ig-user">
          <img class="ig-avatar" src="${assetUrl('swish-spirit.webp')}" alt="@swish_anden" draggable="false">
          <div class="ig-user-meta">
            <span class="ig-handle">@swish_anden</span>
            <span class="ig-loc">Hogwarts • Direkt</span>
          </div>
        </div>
        <div class="ig-badges">
          <span class="ig-pill ig-round-pill">Omgång 1/2</span>
          <span class="ig-pill ig-score-pill">0/3 rätt</span>
        </div>
      </header>

      <div class="ig-post-wrap">
        <div class="ig-post">
          <img class="ig-post-img" src="" alt="Harry Potter Quiz" draggable="false">
          <div class="ig-grid-2x2" role="group" aria-label="Välj A, B, C eller D">
            <button type="button" class="ig-cell" data-idx="0" aria-label="A"><span class="ig-cell-tag"></span></button>
            <button type="button" class="ig-cell" data-idx="1" aria-label="B"><span class="ig-cell-tag"></span></button>
            <button type="button" class="ig-cell" data-idx="2" aria-label="C"><span class="ig-cell-tag"></span></button>
            <button type="button" class="ig-cell" data-idx="3" aria-label="D"><span class="ig-cell-tag"></span></button>
          </div>
        </div>
        <div class="ig-fx-layer" aria-hidden="true"></div>
      </div>

      <div class="ig-actions">
        <div class="ig-action-icons" aria-hidden="true">
          <span class="ig-ico-heart">♡</span>
          <span>💬</span>
          <span>✈️</span>
        </div>
        <div class="ig-likes">1 247 gilla-markeringar</div>
      </div>

      <div class="ig-question-box">
        <span class="ig-q-author">@swish_anden</span>
        <p class="ig-q-text"></p>
      </div>

      <div class="ig-banner-msg" hidden></div>

      <div class="ig-nonsense" aria-live="off"></div>
    </div>
  `;

  const feedEl = root.querySelector('.ig-feed');
  const postWrap = root.querySelector('.ig-post-wrap');
  const postEl = root.querySelector('.ig-post');
  const imgEl = root.querySelector('.ig-post-img');
  const cells = [...root.querySelectorAll('.ig-cell')];
  const roundPill = root.querySelector('.ig-round-pill');
  const scorePill = root.querySelector('.ig-score-pill');
  const heartIco = root.querySelector('.ig-ico-heart');
  const likesEl = root.querySelector('.ig-likes');
  const qTextEl = root.querySelector('.ig-q-text');
  const bannerEl = root.querySelector('.ig-banner-msg');
  const nonsenseEl = root.querySelector('.ig-nonsense');
  const fxLayer = root.querySelector('.ig-fx-layer');

  const spirit = createSpiritActor(root, { mood: 'idle', audio, size: 78, className: 'spirit-peek-ig' });
  let alive = true;
  const timers = new Set();
  const wait = (ms, fn) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (alive) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  function spawnFxBurst(mode = 'hearts') {
    const count = mode === 'glitter' ? 22 : 10;
    for (let i = 0; i < count; i++) {
      const node = el('span', mode === 'glitter' ? 'ig-glitter-drop' : 'ig-rise-fx');
      if (mode === 'glitter') {
        node.style.left = `${8 + Math.random() * 84}%`;
        node.style.top = `${-6 + Math.random() * 25}%`;
        node.style.setProperty('--gx', `${(Math.random() - 0.5) * 90}px`);
        node.style.setProperty('--gy', `${180 + Math.random() * 140}px`);
        node.style.animationDelay = `${(Math.random() * 0.25).toFixed(2)}s`;
      } else {
        node.textContent = i % 2 === 0 ? '❤️' : '⭐';
        node.style.left = `${15 + Math.random() * 70}%`;
        node.style.bottom = `${10 + Math.random() * 35}%`;
      }
      fxLayer.appendChild(node);
      wait(1100, () => node.remove());
    }
  }

  function renderCard() {
    const card = state.roundCards[state.qIdx];
    roundPill.textContent = `Omgång ${state.attempt}/2`;
    scorePill.textContent = `${state.score}/3 rätt`;
    imgEl.src = assetUrl(card.img);
    imgEl.alt = `Fråga ${state.qIdx + 1}: ${card.q}`;
    qTextEl.textContent = card.q;
    likesEl.textContent = `${state.likes.toLocaleString('sv-SE')} gilla-markeringar`;
    heartIco.textContent = '♡';
    heartIco.classList.remove('liked');

    cells.forEach((btn) => {
      btn.className = 'ig-cell';
      btn.disabled = false;
      btn.querySelector('.ig-cell-tag').textContent = '';
    });

    const poolIdx = ((state.attempt - 1) * 3 + state.qIdx) * 2;
    const c1 = NONSENSE_COMMENTS[poolIdx % NONSENSE_COMMENTS.length];
    const c2 = NONSENSE_COMMENTS[(poolIdx + 1) % NONSENSE_COMMENTS.length];
    nonsenseEl.innerHTML = `
      <div class="ig-comment"><b>${c1[0]}</b> ${c1[1]}</div>
      <div class="ig-comment"><b>${c2[0]}</b> ${c2[1]}</div>
    `;
  }

  function finishRound() {
    if (state.score === 3) {
      state.status = 'win';
      spawnFxBurst('glitter');
      audio?.sfx?.('glitter');
      audio?.playSpiritVoice?.('escape');
      spirit.setMood('escape');
      spirit.react('dart');
      spirit.say('3/3 rätt! ✨', { mood: 'escape', voice: 'escape', audio, duration: 1000 });
      wait(T.winMs, () => onAppWin?.());
      return;
    }

    if (state.attempt === 1) {
      state.status = 'retry-wait';
      bannerEl.hidden = false;
      bannerEl.textContent = 'Nästan! Nya chansen — 3 nya frågor! ✨';
      spirit.setMood('laugh');
      spirit.react('laugh');
      wait(T.retryMs, () => {
        bannerEl.hidden = true;
        state.attempt = 2;
        state.qIdx = 0;
        state.score = 0;
        state.roundCards = state.deck.slice(3, 6);
        state.locked = false;
        state.status = 'play';
        spirit.setMood('idle');
        renderCard();
      });
      return;
    }

    // Omgång 2 misslyckad (< 3 rätt): anden drar ändå vidare till Candy Crush!
    state.status = 'win';
    spawnFxBurst('glitter');
    audio?.sfx?.('glitter');
    audio?.playSpiritVoice?.('laugh');
    spirit.setMood('laugh');
    spirit.react('laugh');
    spirit.say('Haha, nära nog — jag drar ändå vidare till nästa app! ✨', { mood: 'escape', audio, duration: 1550 });
    bannerEl.hidden = false;
    bannerEl.textContent = 'Haha, nära nog — vidare till Candy Crush! ✨';
    wait(Math.min(700, Math.floor(T.pityMs * 0.45)), () => {
      spirit.setMood('escape');
      spirit.react('dart');
    });
    wait(T.pityMs, () => onAppWin?.());
  }

  function advanceQuestion() {
    postEl.classList.add('ig-swipe-next');
    wait(T.swipeMs, () => {
      postEl.classList.remove('ig-swipe-next');
      if (state.qIdx < 2) {
        state.qIdx += 1;
        state.locked = false;
        spirit.setMood('idle');
        renderCard();
      } else {
        finishRound();
      }
    });
  }

  function handleAnswer(idx) {
    if (!alive || state.locked || state.status !== 'play') return;
    state.locked = true;
    const card = state.roundCards[state.qIdx];
    const isCorrect = idx === card.answer;
    state.lastCorrect = isCorrect;
    cells.forEach((b) => { b.disabled = true; });

    if (isCorrect) {
      state.score += 1;
      state.likes += 42;
      scorePill.textContent = `${state.score}/3 rätt`;
      likesEl.textContent = `${state.likes.toLocaleString('sv-SE')} gilla-markeringar`;
      heartIco.textContent = '❤️';
      heartIco.classList.add('liked');

      const chosen = cells[idx];
      chosen.classList.add('is-correct');
      chosen.querySelector('.ig-cell-tag').textContent = '✓ Rätt!';

      audio?.sfx?.('hit');
      audio?.playSpiritVoice?.('hit');
      spirit.setMood('shock');
      spirit.react('shock');
      spirit.spawnDust(10, 42);
      spawnFxBurst('hearts');
      wait(T.nextMs, advanceQuestion);
    } else {
      const chosen = cells[idx];
      const rightBtn = cells[card.answer];
      chosen.classList.add('is-wrong');
      chosen.querySelector('.ig-cell-tag').textContent = `✗ ${CELL_LETTERS[idx]}`;
      rightBtn.classList.add('is-reveal');
      rightBtn.querySelector('.ig-cell-tag').textContent = '✨ Rätt svar';

      audio?.sfx?.('glitter');
      audio?.playSpiritVoice?.('laugh');
      spirit.setMood('laugh');
      spirit.react('laugh');
      spirit.spawnDust(14, 54);
      spirit.say(`Haha! Det var ${card.label} ✨`, { mood: 'laugh', audio, duration: Math.max(900, T.wrongMs - 100) });
      spawnFxBurst('glitter');
      wait(T.wrongMs, advanceQuestion);
    }
  }

  cells.forEach((btn) => {
    btn.addEventListener('click', () => handleAnswer(Number(btn.dataset.idx)));
  });

  renderCard();

  return {
    el: root,
    getState: () => ({
      attempt: state.attempt,
      qIdx: state.qIdx,
      score: state.score,
      status: state.status,
      locked: state.locked,
      currentCard: state.roundCards[state.qIdx],
      roundCards: state.roundCards,
      deck: state.deck,
      lastCorrect: state.lastCorrect,
    }),
    dispatch(action) {
      if (action?.type === 'answer') handleAnswer(action.idx);
    },
    destroy() {
      alive = false;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      spirit.destroy();
      root.remove();
    },
  };
}
