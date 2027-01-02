const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('./tutorial');

const store = (o) => ({ length: Object.keys(o).length, key: (i) => Object.keys(o)[i], getItem: (k) => (k in o ? o[k] : null) });

test('every guide picture exists', () => {
  for (const pages of Object.values(T.GUIDES)) {
    for (const p of pages) if (p.img) assert.ok(fs.existsSync(path.join(__dirname, 'tutorial', p.img + '.webp')), p.img);
  }
});

test('opens only for someone new to the game, and not over a room invite', () => {
  assert.equal(T.gameFromPath('/word-chain/'), 'word-chain');
  assert.equal(T.isNewPlayer('word-chain', store({}), ''), true);
  assert.equal(T.isNewPlayer('word-chain', store({ staircase_played: '[]' }), ''), true);
  assert.equal(T.isNewPlayer('word-chain', store({ word_chain_played: '[]' }), ''), false);
  assert.equal(T.isNewPlayer('word-chain', store({ 'kd_tutorial_word-chain': '1' }), ''), false);
  assert.equal(T.isNewPlayer('word-chain', store({}), '?room=12345'), false);
});

test('each picture shows with notes, then clean, and scoring comes last', () => {
  for (const game of Object.keys(T.GUIDES)) {
    const pages = T.pagesFor(game);
    pages.forEach((p, i) => {
      if (p.img && !p.clean) {
        for (const note of p.start ? [] : p.notes) {
          assert.ok(note.text && ['above', 'below', 'left', 'right'].includes(note.side), game);
          assert.ok(note.side === 'above' || note.side === 'below' || note.y > 0, game);
          assert.ok(note.x[0] >= 0 && note.x[1] <= 375 && note.x[1] > note.x[0], game);
        }
        if (!p.once) assert.deepEqual(pages[i + 1], { img: p.img, clean: true });
      }
    });
    assert.equal(pages[pages.length - 1].title, 'Scoring', game);
  }
});

test('every game starts by explaining all four start buttons', () => {
  for (const game of ['word-chain', 'staircase', 'madehere', 'orderup']) {
    const first = T.pagesFor(game)[0];
    assert.equal(first.img, game + '-start');
    assert.equal(first.notes.length, 4, game);
  }
});

test('Staircase scoring examples match the scoring rules', () => {
  const S = require('../staircase/scoring.js');
  const page = T.GUIDES.staircase.at(-1);
  assert.deepEqual(page.examples.map((x) => x.points), [S.BASE_POINTS, S.BASE_POINTS + S.RARE_BONUS]);
  assert.ok(page.foot.includes(S.MAX_SCORE + ' at most'));
});

test('MadeHere scoring picture matches what a pin earns', () => {
  const S = require('../madehere/scoring.js');
  const page = T.GUIDES.madehere.at(-1);
  // Each pin is out of 10: the one-pin curve, halved.
  for (const pin of page.pins) assert.equal(pin.points, Math.round((S.distanceScore(pin.km) + (pin.km <= 25 ? 3 : 0)) / 2), pin.km + ' km');
});

test('OrderUp scoring picture adds up to 100', () => {
  const page = T.GUIDES.orderup.at(-1);
  const R = require('../backend/functions/lib/orderupService').ROUND_POINTS;
  assert.deepEqual(page.blocks.map((b) => b.points).reverse(), R[0]);
  assert.equal(R.flat().reduce((t, n) => t + n, 0), 100);
});

test('each of the four games has its own short first-visit page', () => {
  assert.deepEqual(Object.keys(T.INTROS).sort(), ['madehere', 'orderup', 'staircase', 'word-chain']);
  for (const p of Object.values(T.INTROS)) assert.ok(p.lead && p.foot && p.art);
});

test('each game’s guide pictures are listed once for loading ahead of time', () => {
  assert.deepEqual(T.picturesFor('madehere'), [...new Set(T.GUIDES.madehere.map((p) => p.img).filter(Boolean))]);
});
