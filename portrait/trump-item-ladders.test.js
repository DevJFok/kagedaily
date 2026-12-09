const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puzzles = require('./puzzles.js');

const ladders = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'trump-item-ladders.json'), 'utf8')
);

test('trump item ladders define six shared cards and three full orders', () => {
  assert.equal(Object.keys(ladders.cards).length, 6);
  for (const pack of ['A', 'B', 'C']) {
    const order = ladders.orders[pack].order;
    assert.equal(order.length, 6);
    assert.deepEqual([...order].sort(), Object.keys(ladders.cards).sort());
  }
});

test('trump judgment A is golf → tower → white-house → mar-a-lago → border-wall → maga-hat', () => {
  assert.deepEqual(ladders.orders.A.order, [
    'golf',
    'trump-tower',
    'white-house',
    'mar-a-lago',
    'border-wall',
    'maga-hat',
  ]);
});

test('trump item A/B/C subjects load with distinct association orders', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const a = puzzles.getById('donald-trump-a');
  const b = puzzles.getById('donald-trump-b');
  const c = puzzles.getById('donald-trump-c');
  assert.ok(a && b && c);
  assert.equal(a.images[0].medium, 'Golf course');
  assert.equal(a.images[5].medium, 'Cap');
  assert.equal(a.images[4].medium, 'Barrier');
  assert.equal(b.images[0].medium, 'Cap');
  assert.equal(b.images[5].medium, 'Residence');
  assert.equal(c.images[0].medium, 'Barrier');
  assert.equal(c.images[5].medium, 'Club');
  assert.equal(puzzles.matchGuess(a, 'Donald Trump'), true);
  assert.equal(puzzles.matchGuess(a, 'Trump'), true);
  assert.equal(puzzles.matchMedium(a.images[5], 'maga hat'), true);
  assert.equal(puzzles.matchMedium(a.images[4], 'border wall'), true);
  assert.equal(puzzles.matchMedium(a.images[0], 'golf course'), true);
});

test('trump item image files exist on disk', () => {
  for (const card of Object.values(ladders.cards)) {
    const file = path.join(__dirname, card.src);
    assert.ok(fs.existsSync(file), file);
  }
  assert.equal(fs.existsSync(path.join(__dirname, 'images/trump-items/trump-atlantic-city.jpg')), false);
  assert.equal(fs.existsSync(path.join(__dirname, 'images/trump-items/trump-force-one.jpg')), false);
});
