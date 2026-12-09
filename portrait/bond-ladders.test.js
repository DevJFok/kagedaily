const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puzzles = require('./puzzles.js');

const ladders = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'bond-ladders.json'), 'utf8')
);

test('bond ladders define six shared cards and three full orders', () => {
  assert.equal(Object.keys(ladders.cards).length, 6);
  for (const pack of ['A', 'B', 'C']) {
    const order = ladders.orders[pack].order;
    assert.equal(order.length, 6);
    assert.deepEqual([...order].sort(), Object.keys(ladders.cards).sort());
  }
});

test('bond A/B/C subjects load with distinct niche→popular orders', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const a = puzzles.getById('james-bond-a');
  const b = puzzles.getById('james-bond-b');
  const c = puzzles.getById('james-bond-c');
  assert.ok(a && b && c);
  assert.equal(a.images[0].medium, 'Portrait photograph');
  assert.equal(b.images[0].medium, 'Book cover illustration');
  assert.equal(c.images[0].medium, 'Newspaper advertisement');
  assert.equal(a.images[5].medium, 'Live-action film still');
  assert.equal(b.images[5].medium, 'Live-action film still');
  assert.equal(c.images[5].medium, 'Live-action film still');
  assert.equal(puzzles.matchGuess(a, '007'), true);
  assert.equal(puzzles.matchMedium(a.images[4], 'animated title sequence'), true);
  assert.equal(puzzles.matchMedium(a.images[2], 'tv still'), true);
});

test('bond image files exist on disk', () => {
  for (const card of Object.values(ladders.cards)) {
    const file = path.join(__dirname, card.src);
    assert.ok(fs.existsSync(file), file);
  }
});
