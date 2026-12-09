const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puzzles = require('./puzzles.js');

const ladders = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'guan-yu-ladders.json'), 'utf8')
);

test('guan yu ladders define six shared cards and three full orders', () => {
  assert.equal(Object.keys(ladders.cards).length, 6);
  for (const pack of ['A', 'B', 'C']) {
    const order = ladders.orders[pack].order;
    assert.equal(order.length, 6);
    assert.deepEqual([...order].sort(), Object.keys(ladders.cards).sort());
  }
});

test('guan yu A/B/C subjects load with distinct niche→popular orders', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const a = puzzles.getById('guan-yu-a');
  const b = puzzles.getById('guan-yu-b');
  const c = puzzles.getById('guan-yu-c');
  assert.ok(a && b && c);
  assert.equal(a.images[0].medium, 'Stele rubbing');
  assert.equal(b.images[0].medium, 'Ming silk painting');
  assert.equal(c.images[0].medium, 'Stele rubbing');
  assert.equal(a.images[5].medium, 'Giant public statue');
  assert.equal(b.images[5].medium, 'Giant public statue');
  assert.equal(c.images[5].medium, 'Ukiyo-e woodblock print');
  assert.equal(puzzles.matchGuess(a, '关羽'), true);
  assert.equal(puzzles.matchGuess(a, 'Guan Gong'), true);
  assert.equal(puzzles.matchMedium(a.images[4], 'beijing opera'), true);
  assert.equal(puzzles.matchMedium(a.images[2], 'ukiyo-e'), true);
});

test('guan yu image files exist on disk', () => {
  for (const card of Object.values(ladders.cards)) {
    const file = path.join(__dirname, card.src);
    assert.ok(fs.existsSync(file), file);
  }
});
