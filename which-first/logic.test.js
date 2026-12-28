'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const daily = require('./daily');
const scoring = require('./scoring');
const data = require('./puzzles.json');

test('at least two weeks of packs, five pairs each, with every picture and credit', () => {
  const credits = require('./images/credits.json');
  assert.ok(data.packs.length >= 14);
  for (const pack of data.packs) {
    assert.equal(pack.pairs.length, 5, pack.id);
    for (const pair of pack.pairs) {
      for (const side of [pair.a, pair.b]) {
        assert.ok(fs.existsSync(path.join(__dirname, side.src)), pack.id + ' ' + side.src);
        assert.ok(credits[side.src] && credits[side.src].ad_use_ok, 'credit for ' + side.src);
      }
    }
  }
});

test('the earlier picture is never on the same side all five rounds', () => {
  let left = 0, total = 0;
  for (let d = 1; d <= 60; d++) {
    for (const pack of data.packs) {
      const sides = daily.arrange(pack, 'day ' + d).pairs.map((p) => scoring.expectedAnswer(p));
      assert.equal(new Set(sides).size, 2, pack.id + ' day ' + d);
      left += sides.filter((s) => s === 'a').length;
      total += sides.length;
    }
  }
  assert.ok(left / total > 0.4 && left / total < 0.6);
});

test('packs take turns', () => {
  const seen = new Set();
  for (let i = 0; i < data.packs.length; i++) {
    seen.add(daily.pickByDay(data.packs, new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).id);
  }
  assert.equal(seen.size, data.packs.length);
});

test('years-apart choices include the answer once', () => {
  for (const gap of [0, 1, 3, 4, 8, 57, 1930]) {
    for (let seed = 0; seed < 3; seed++) {
      const c = scoring.gapChoices(gap, seed);
      assert.equal(new Set(c).size, 3, gap + ' ' + seed);
      assert.equal(c.filter((n) => n === gap).length, 1);
    }
  }
  assert.equal(scoring.scoreFromResults([{ correct: true, gapCorrect: true }, { correct: false, gapCorrect: true }]).score, 85);
});

test('one wrong pick ends the run, and a clean run ends at round five', () => {
  assert.equal(scoring.endsGame({ correct: false }, 0), true);
  assert.equal(scoring.endsGame({ correct: true }, 0), false);
  assert.equal(scoring.endsGame({ correct: true }, scoring.ROUNDS - 1), true);
  const clean = Array.from({ length: 5 }, (_, i) => ({ correct: true, gapCorrect: i === 4 ? true : undefined }));
  assert.equal(scoring.scoreFromResults(clean).score, 200);
});
