'use strict';

const ELEMENTS = {
  H:  { n: 1,  name: 'Hydrogen' },
  He: { n: 2,  name: 'Helium' },
  C:  { n: 6,  name: 'Carbon' },
  N:  { n: 7,  name: 'Nitrogen' },
  O:  { n: 8,  name: 'Oxygen' },
  Ne: { n: 10, name: 'Neon' },
  Na: { n: 11, name: 'Sodium' },
  Mg: { n: 12, name: 'Magnesium' },
  Al: { n: 13, name: 'Aluminium', also: ['aluminum'] },
  Si: { n: 14, name: 'Silicon' },
  P:  { n: 15, name: 'Phosphorus' },
  S:  { n: 16, name: 'Sulfur', also: ['sulphur'] },
  Cl: { n: 17, name: 'Chlorine' },
  Ca: { n: 20, name: 'Calcium' },
  Cr: { n: 24, name: 'Chromium' },
  Fe: { n: 26, name: 'Iron' },
  Cu: { n: 29, name: 'Copper' },
  Kr: { n: 36, name: 'Krypton' },
  Ag: { n: 47, name: 'Silver' },
  Sn: { n: 50, name: 'Tin' },
  I:  { n: 53, name: 'Iodine' },
  W:  { n: 74, name: 'Tungsten' },
  Au: { n: 79, name: 'Gold' },
  Pb: { n: 82, name: 'Lead' }
};

const SHAPES = {
  tree: {
    rows: [
      ['Au'],
      ['Ag', 'Ne', 'He'],
      ['H', 'O', 'C', 'S', 'P'],
      ['Na', 'Cl', 'I', 'Mg', 'Fe', 'Cu', 'Sn'],
      ['Pb']
    ],
    clues: {
      Au: 'Makes the star on top sparkle — and exactly what "my true love gave to me" five times.',
      Ag: 'Tinsel on the branches and every second-place medal are made of this.',
      Ne: 'The twinkling lights in storefront windows glow thanks to this noble gas.',
      He: 'This element makes party balloons float and voices go squeaky.',
      H:  'One of the two elements in every snowflake (H₂O).',
      O:  'The other element in that snowflake.',
      C:  'Naughty kids find lumps of this element in their stockings.',
      S:  'Its compounds smell like rotten eggs — one whiff and you\'ll pass on the eggnog.',
      P:  'Its compounds in match heads light the advent candles.',
      Na: 'One half of table salt; explosive on its own, symbol from Latin natrium.',
      Cl: 'The other half of salt — and it also keeps the pool clean.',
      I:  'The single-letter element added to salt to keep thyroids healthy.',
      Mg: 'Old cameras and modern sparklers alike flash with this blinding-white-burning metal.',
      Fe: 'Rudolph\'s red nose needs blood rich in this oxygen-carrier, from Latin ferrum.',
      Cu: 'The wires inside the string of Christmas lights are this metal.',
      Sn: 'The brave little toy soldier of the famous ballet was made of this metal.',
      Pb: 'From Latin plumbum — plum pudding and plumbers both owe their names to it.'
    },
    egg: '17 tiles — chlorine\'s atomic number'
  },
  gift: {
    rows: [
      ['Cr', 'Au', 'Ag'],
      ['H', 'O', 'C', 'N', 'He', 'Ne', 'W'],
      [null, null, 'Na', '_', 'Si', '_', 'Ca', null, null],
      [null, null, 'Fe', '_', 'Cu', '_', 'Sn', null, null],
      [null, null, 'Kr', 'Mg', 'Pb', 'P', 'Al', null, null]
    ],
    clues: {
      Cr: 'Plate a plain ornament with this "chrome" element and it turns mirror-shiny.',
      Au: 'The knot at the centre of the ribbon — and the metal of the star on top of the tree.',
      Ag: 'One loop of the ribbon; also what "silver bells" are named after.',
      H:  'One of the two elements in the frost patterns painted on your window.',
      O:  'The other frost element.',
      C:  'The brown paper packages tied up with string are mostly this element.',
      N:  'The fertiliser that keeps the tree farm green is rich in this.',
      He: 'The gas that floats the giant balloon down the parade.',
      Ne: 'The glow in the "OPEN" sign at the toy shop.',
      W:  'The thin glowing filament inside old-fashioned fairy lights.',
      Na: 'Half the salt sprinkled on the icy front steps.',
      Si: 'Glass baubles are made from sand, which is built around this element.',
      Ca: 'The glass of milk left out for Santa is rich in this.',
      Fe: 'The steel rails of the toy train circling the tree.',
      Cu: 'The lucky penny traditionally stirred into the pudding.',
      Sn: 'The soft metal in the solder joining the lights\' wires.',
      Kr: 'The noble gas sharing its first two letters with Krampus, keeper of the naughty list.',
      Mg: 'The sparkler everyone waves after Christmas dinner burns this blinding-white metal.',
      Pb: 'What vintage tinsel was actually made of, before we knew better.',
      P:  'The red match-head tip that lights the Christmas pudding is rich in this element\'s compounds.',
      Al: 'The foil around the chocolate coins.'
    },
    egg: '21 tiles — scandium\'s atomic number'
  }
};

const $ = id => document.getElementById(id);
const state = { shape: null, mode: 'easy', order: [], idx: 0, wrong: 0, busy: false, tiles: {} };

const snow = (() => {
  const canvas = $('snow');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let raf = 0;
  let last = 0;
  let sprite = null;
  let flakes = [];

  function makeSprite() {
    const s = document.createElement('canvas');
    s.width = s.height = 32;
    const c = s.getContext('2d');
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255, 252, 244, 1)');
    g.addColorStop(0.5, 'rgba(255, 252, 244, 0.45)');
    g.addColorStop(1, 'rgba(255, 252, 244, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    return s;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function seed() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const count = Math.min(150, Math.max(40, Math.round(w * h / 10000)));
    flakes = Array.from({ length: count }, () => {
      const r = 1 + Math.random() * 2.4;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r,
        vy: 12 + r * 10 + Math.random() * 18,
        ph: Math.random() * Math.PI * 2,
        sw: 0.4 + Math.random() * 0.9,
        amp: 12 + Math.random() * 26,
        a: 0.3 + Math.random() * 0.5
      };
    });
  }

  function onResize() {
    resize();
    seed();
  }

  function tick(t) {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.x += Math.sin(t / 1000 * f.sw + f.ph) * f.amp * dt;
      if (f.y > h + 10) {
        f.y = -10;
        f.x = Math.random() * w;
      }
      const d = f.r * 6;
      ctx.globalAlpha = f.a;
      ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(tick);
  }

  function start() {
    if (!ctx || raf || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!sprite) sprite = makeSprite();
    resize();
    seed();
    canvas.classList.add('on');
    window.addEventListener('resize', onResize, { passive: true });
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (!ctx) return;
    cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener('resize', onResize);
    canvas.classList.remove('on');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  return { start, stop };
})();

function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active', 'leaving'));
  $(id).classList.add('active');
}

function swapScreen(id, ready) {
  const current = document.querySelector('.screen.active');
  if (!current) { show(id); ready(); return; }
  current.classList.add('leaving');
  setTimeout(() => {
    show(id);
    ready();
  }, 320);
}

function buildGrid(shape) {
  const grid = $('grid');
  grid.classList.remove('done');
  grid.replaceChildren();
  state.tiles = {};
  const maxW = Math.max(...shape.rows.map(r => r.length));
  grid.style.gridTemplateColumns = `repeat(${maxW}, var(--tile))`;
  grid.style.setProperty('--tile', `min((100vw - ${(maxW - 1) * 4 + 40}px) / ${maxW}, ${maxW > 7 ? 48 : 56}px)`);
  grid.style.setProperty('--done-scale', maxW > 7 ? '1.03' : '1.1');
  let num = 0;
  shape.rows.forEach((row, r) => {
    const off = Math.floor((maxW - row.length) / 2);
    row.forEach((sym, c) => {
      if (sym === '_') {
        const h = document.createElement('div');
        h.className = 'tile hollow';
        h.style.gridRow = r + 1;
        h.style.gridColumn = off + c + 1;
        grid.appendChild(h);
        return;
      }
      if (!sym) return;
      num++;
      const t = document.createElement('div');
      t.className = 'tile blank';
      t.style.gridRow = r + 1;
      t.style.gridColumn = off + c + 1;
      t.style.animationDelay = `${num * 35}ms`;
      t.dataset.symbol = sym;
      const numEl = document.createElement('span');
      numEl.className = 'num';
      numEl.textContent = num;
      t.appendChild(numEl);
      state.tiles[sym] = { el: t, num };
      grid.appendChild(t);
    });
  });
}

function fillTile(sym, revealed) {
  const info = ELEMENTS[sym];
  const { el } = state.tiles[sym];
  el.classList.remove('target', 'blank');
  el.classList.add('filled');
  if (revealed) el.classList.add('revealed');
  const numEl = document.createElement('span');
  numEl.className = 'num';
  numEl.textContent = info.n;
  const symEl = document.createElement('span');
  symEl.className = 'sym';
  symEl.textContent = sym;
  const link = document.createElement('a');
  link.className = 'tile-link';
  link.href = `https://periodic-table.io/element-${info.n}`;
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', `${info.name} (${info.n}) — open on periodic-table.io`);
  link.append(numEl, symEl);
  el.replaceChildren(link);
}

function buildOptions(sym) {
  const wrap = $('options');
  wrap.replaceChildren();
  const pool = Object.keys(SHAPES[state.shape].clues).filter(k => k !== sym);
  const picks = shuffled([sym, ...shuffled(pool).slice(0, 3)]);
  picks.forEach(o => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'opt';
    b.textContent = o;
    b.addEventListener('click', () => {
      $('answer').value = o;
      wrap.querySelectorAll('.opt').forEach(x => x.classList.toggle('selected', x === b));
      submit();
    });
    wrap.appendChild(b);
  });
}

function setOptionsDisabled(disabled) {
  $('options').querySelectorAll('.opt').forEach(b => {
    b.disabled = disabled;
    b.classList.remove('selected');
  });
}

function showClue() {
  const sym = state.order[state.idx];
  state.wrong = 0;
  state.busy = false;
  Object.values(state.tiles).forEach(({ el }) => el.classList.remove('target'));
  state.tiles[sym].el.classList.add('target');
  $('progress').textContent = `${state.idx + 1} of ${state.order.length}`;
  const clueEl = $('clue');
  clueEl.classList.remove('swap');
  void clueEl.offsetWidth;
  clueEl.textContent = `Square ${state.tiles[sym].num}: ${SHAPES[state.shape].clues[sym]}`;
  clueEl.classList.add('swap');
  $('feedback').textContent = '';
  const input = $('answer');
  input.value = '';
  input.disabled = false;
  const easy = state.mode === 'easy';
  input.hidden = easy;
  $('check').hidden = easy;
  $('options').hidden = !easy;
  if (easy) {
    buildOptions(sym);
    const first = $('options').querySelector('.opt');
    if (first) first.focus();
  } else {
    input.focus();
  }
}

function next() {
  state.idx++;
  if (state.idx >= state.order.length) {
    complete();
  } else {
    setTimeout(showClue, 500);
  }
}

function isCorrect(sym, guess) {
  const g = guess.trim().toLowerCase();
  if (!g) return false;
  const info = ELEMENTS[sym];
  return g === sym.toLowerCase() || g === info.name.toLowerCase() ||
    (info.also || []).some(a => g === a);
}

function submit() {
  if (state.busy) return;
  const sym = state.order[state.idx];
  const guess = $('answer').value;
  if (isCorrect(sym, guess)) {
    state.busy = true;
    $('answer').disabled = true;
    setOptionsDisabled(true);
    $('feedback').textContent = '';
    $('feedback').focus();
    fillTile(sym, false);
    next();
  } else {
    state.wrong++;
    if (state.wrong >= 2) {
      state.busy = true;
      $('answer').disabled = true;
      setOptionsDisabled(true);
      const info = ELEMENTS[sym];
      const fb = $('feedback');
      fb.textContent = `It was ${info.name} (${sym})`;
      fb.focus();
      fillTile(sym, true);
      next();
    } else {
      $('feedback').textContent = 'Not quite — try again';
      const sel = $('options').querySelector('.opt.selected');
      if (sel) {
        sel.classList.remove('shake');
        void sel.offsetWidth;
        sel.classList.add('shake');
      }
      setOptionsDisabled(false);
      const input = $('answer');
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      input.select();
    }
  }
}

function complete() {
  const tiles = Object.values(state.tiles);
  tiles.forEach(({ el }) => el.classList.remove('target'));
  $('progress').textContent = '';
  const cb = $('cluebox');
  if (!cb.style.height) {
    cb.style.height = cb.offsetHeight + 'px';
    void cb.offsetHeight;
    requestAnimationFrame(() => {
      cb.classList.add('fade-out');
      cb.style.height = '0px';
    });
  }
  $('answer').disabled = true;
  tiles.forEach(({ el }, i) => {
    el.style.animationDelay = `${i * 45}ms`;
    el.classList.add('celebrate');
  });
  $('grid').classList.add('done');
  setTimeout(() => {
    cb.hidden = true;
    const done = $('doneMsg');
    done.hidden = false;
    done.classList.remove('gone');
    done.classList.add('reveal');
    done.querySelector('h2').focus();
    snow.start();
  }, tiles.length * 45 + 500);
}

function start(shape) {
  snow.stop();
  state.shape = shape;
  state.idx = 0;
  buildGrid(SHAPES[shape]);
  state.order = shuffled(Object.keys(SHAPES[shape].clues));
  const done = $('doneMsg');
  done.hidden = false;
  done.classList.add('gone');
  done.classList.remove('reveal');
  const cb = $('cluebox');
  cb.hidden = false;
  cb.style.height = '';
  cb.classList.remove('gone', 'fade-out');
  swapScreen('quiz', showClue);
}

document.querySelectorAll('.choice').forEach(btn => {
  btn.addEventListener('click', () => start(btn.dataset.shape));
});

document.querySelectorAll('.mode').forEach(btn => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    document.querySelectorAll('.mode').forEach(b => {
      const on = b === btn;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });
});

$('answerForm').addEventListener('submit', e => {
  e.preventDefault();
  submit();
});

// Hidden test shortcut: Ctrl+Shift+X fills the grid and jumps to the end screen.
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x')) {
    e.preventDefault();
    if (!state.shape) return;
    Object.keys(SHAPES[state.shape].clues).forEach(sym => {
      if (state.tiles[sym]) fillTile(sym, true);
    });
    state.idx = state.order.length;
    complete();
  }
});
