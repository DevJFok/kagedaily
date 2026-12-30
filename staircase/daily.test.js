const test = require('node:test');
const assert = require('node:assert/strict');
const daily = require('./daily.js');

// One a–z word per length 3–12 (full Staircase ladder).
function fullLadder(extra) {
  // Lengths 3–12 exactly.
  const base = [
    'cat',        // 3
    'wolf',       // 4
    'tiger',      // 5
    'animal',     // 6
    'leopard',    // 7
    'elephant',   // 8
    'alligator',  // 9
    'chimpanzee', // 10
    'caterpillar', // 11
    'hippopotamus', // 12
  ];
  return new Set(base.concat(extra || []));
}

test('pickDaily chooses a full-ladder category and prefers excluding Entendre pairs', () => {
  const curated = {
    animal: fullLadder(),
    color: fullLadder(['red', 'blue', 'green', 'yellow', 'scarlet']),
    food: fullLadder(['pie', 'soup', 'bread', 'butter', 'pancake']),
    thin: new Set(['cat', 'wolf', 'tiger']), // only 3 lengths — not playable
  };
  const a = daily.pickDaily(curated, '2026-12-08', { a: 'animal', b: 'color' });
  assert.equal(a.category, 'food');
  assert.equal(a.lengths.length, daily.LADDER_RUNGS);
  assert.deepEqual(a.lengths, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(a.scoreB, 'staircase');
});

test('hashDate is stable', () => {
  assert.equal(daily.hashDate('2026-12-08'), daily.hashDate('2026-12-08'));
  assert.notEqual(daily.hashDate('2026-12-08'), daily.hashDate('2026-12-09'));
});

test('lengthsFor omits missing lengths (Color-style gap)', () => {
  // Color-like list: 3,4,7,10 only — must not invent empty 5/6/8/9 rungs.
  const words = ['red', 'blue', 'scarlet', 'chartreuse'];
  assert.deepEqual(daily.lengthsFor(words), [3, 4, 7, 10]);
});

test('lengthsFor skips gaps entirely and ignores non-playable tokens', () => {
  const words = new Set(['cat', 'wolf', 'leopard', '123', 'a-b', '', '  ', 'ok']);
  // 3 (cat/ok), 4 (wolf), 7 (leopard) — no 5 or 6 placeholders.
  assert.deepEqual(daily.lengthsFor(words), [3, 4, 7]);
});

test('missingLadderLengths lists every uncovered 3–12 rung', () => {
  assert.deepEqual(daily.missingLadderLengths(fullLadder()), []);
  assert.deepEqual(
    daily.missingLadderLengths(['cat', 'wolf', 'tiger']),
    [6, 7, 8, 9, 10, 11, 12]
  );
  assert.equal(daily.hasFullLadder(fullLadder()), true);
  assert.equal(daily.hasFullLadder(['cat', 'wolf', 'tiger']), false);
});

test('playableCategories requires a valid answer for every rung 3–12', () => {
  const curated = {
    full: fullLadder(),
    gappy: new Set(['cat', 'wolf', 'tiger', 'leopard', 'elephant']), // missing several
  };
  const playable = daily.playableCategories(curated);
  assert.deepEqual(playable.map((c) => c.name), ['full']);
});

test('pickDaily lengths match lengthsFor for the chosen category', () => {
  const curated = {
    color: fullLadder(['red', 'blue', 'green', 'yellow', 'scarlet', 'aquamarine']),
    furniture: fullLadder([
      'bed', 'sofa', 'chair', 'cabinet', 'bookcase', 'armoire', 'sideboard', 'nightstand',
    ]),
  };
  const pick = daily.pickDaily(curated, '2026-12-08', { a: 'color', b: 'x' });
  assert.equal(pick.category, 'furniture');
  assert.deepEqual(pick.lengths, daily.lengthsFor(curated.furniture));
  assert.deepEqual(pick.lengths, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test('forCategory uses the admin-picked category when playable', () => {
  const curated = {
    color: fullLadder(['red', 'blue', 'green', 'yellow', 'scarlet']),
    food: fullLadder(['pie', 'soup', 'bread', 'butter', 'pancake']),
  };
  const picked = daily.forCategory(curated, '2026-12-09', 'food');
  assert.equal(picked.category, 'food');
  assert.deepEqual(picked.lengths, daily.lengthsFor(curated.food));
  assert.equal(daily.forCategory(curated, '2026-12-09', 'missing'), null);
  // Incomplete ladder is not playable even if named.
  assert.equal(
    daily.forCategory({ thin: new Set(['cat', 'wolf', 'tiger']) }, '2026-12-09', 'thin'),
    null
  );
});

test('parseSchedule reads staircase archive rows', () => {
  const map = daily.parseSchedule([['date', 'category'], ['2026-12-09', 'Color'], ['2026-12-10', 'food']]);
  assert.equal(map['2026-12-09'], 'color');
  assert.equal(map['2026-12-10'], 'food');
});

test('parseSchedule rejects Entendre-shaped archives', () => {
  const map = daily.parseSchedule([
    ['date', 'category_a', 'category_b'],
    ['2026-12-08', 'plants', 'movie title'],
    ['2026-12-09', 'name', 'entertainment'],
  ]);
  assert.equal(Object.keys(map).length, 0);
});

test('resolveDaily prefers admin schedule over the hash pick', () => {
  const curated = {
    animal: fullLadder(),
    color: fullLadder(['red', 'blue', 'green', 'yellow', 'scarlet', 'turquoise', 'chartreuse', 'aquamarine']),
    food: fullLadder(['pie', 'soup', 'bread', 'butter', 'pancake', 'spaghetti', 'blueberry']),
    'female name': fullLadder(['ann', 'mary', 'susan', 'andrea', 'barbara', 'catherine', 'alexandra']),
    plants: fullLadder(['ivy', 'fern', 'lilac', 'bamboo', 'redwood', 'eucalyptus']),
    'movie title': fullLadder(['jaws', 'rocky', 'batman', 'titanic', 'inception', 'casablanca']),
  };
  const exclude = { a: 'plants', b: 'movie title' };

  const schedule = daily.parseSchedule([
    ['date', 'category'],
    ['2026-12-08', 'animal'],
    ['2026-12-09', 'female name'],
  ]);
  const d8 = daily.resolveDaily(curated, '2026-12-08', schedule, exclude);
  assert.equal(d8.daily.category, 'animal');
  assert.equal(d8.scheduled, 'animal');
  assert.equal(d8.missing, false);

  const d9 = daily.resolveDaily(curated, '2026-12-09', schedule, exclude);
  assert.equal(d9.daily.category, 'female name');

  const empty = daily.resolveDaily(curated, '2026-12-08', Object.create(null), exclude);
  assert.ok(empty.daily);
  assert.equal(empty.scheduled, '');
  assert.ok(['animal', 'color', 'food', 'female name'].includes(empty.daily.category));

  const bad = daily.resolveDaily(curated, '2026-12-08', { '2026-12-08': 'missing-cat' }, exclude);
  assert.equal(bad.daily, null);
  assert.equal(bad.missing, true);
  assert.equal(bad.scheduled, 'missing-cat');
});

test('steps above 12 carry on while each length has a word, then stop', () => {
  const full = [];
  for (let n = 3; n <= 14; n++) full.push('a'.repeat(n));
  assert.deepEqual(daily.lengthsFor(full.concat('a'.repeat(16))), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual(daily.lengthsFor(['cat', 'wolf', 'a'.repeat(13)]), [3, 4]);
});

test('Staircase and Word Chain share one theme list and never match on a day', () => {
  const wordChain = require('../word-chain/daily');
  assert.deepEqual(daily.THEMES, wordChain.THEMES);
  assert.equal(daily.THEMES.length, 28);
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10);
    assert.notEqual(daily.autoCategory(d), wordChain.themeForDate(d), d);
    if (d >= '2027-01-12' && d < '2027-02-09') seen.add(wordChain.themeForDate(d));
  }
  assert.equal(seen.size, 28);
});
