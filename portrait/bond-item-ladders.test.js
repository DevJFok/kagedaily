const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puzzles = require('./puzzles.js');

const ladders = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'bond-item-ladders.json'), 'utf8')
);

test('bond item ladders define six shared cards and three full orders', () => {
  assert.equal(Object.keys(ladders.cards).length, 6);
  for (const pack of ['A', 'B', 'C']) {
    const order = ladders.orders[pack].order;
    assert.equal(order.length, 6);
    assert.deepEqual([...order].sort(), Object.keys(ladders.cards).sort());
  }
});

test('bond item A/B/C subjects load with distinct least→most association orders', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const a = puzzles.getById('james-bond-a');
  const b = puzzles.getById('james-bond-b');
  const c = puzzles.getById('james-bond-c');
  assert.ok(a && b && c);
  assert.equal(a.images[0].medium, 'Casino');
  assert.equal(b.images[0].medium, 'Casino');
  assert.equal(c.images[0].medium, 'Cocktail');
  assert.equal(a.images[5].medium, 'Sports car');
  assert.equal(b.images[5].medium, 'Sports car');
  assert.equal(c.images[5].medium, 'Handgun');
  assert.equal(puzzles.matchGuess(a, '007'), true);
  assert.equal(puzzles.matchGuess(a, 'James Bond'), true);
  assert.equal(puzzles.matchMedium(a.images[5], 'aston martin db5'), true);
  assert.equal(puzzles.matchMedium(c.images[0], 'vodka martini'), true);
});

test('bond item image files exist on disk', () => {
  for (const card of Object.values(ladders.cards)) {
    const file = path.join(__dirname, card.src);
    assert.ok(fs.existsSync(file), file);
  }
});

test('daily schedule pins Bond judgment A (james-bond-a)', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  assert.equal(data.schedule['2026-12-09'], 'james-bond-a');
  assert.equal(data.schedule['2026-12-10'], 'james-bond-a');
  puzzles.setStore(data);
  const daily = require('./daily.js');
  const resolved = daily.resolveDaily(puzzles, '2026-12-10');
  assert.equal(resolved.subject.id, 'james-bond-a');
  assert.equal(resolved.subject.images[0].medium, 'Casino');
  assert.equal(resolved.subject.images[5].medium, 'Sports car');
});
