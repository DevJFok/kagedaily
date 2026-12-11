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

test('presidents pack uses trump judgment A card order', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  const trump = pack.subjects[0];
  assert.equal(trump.id, 'donald-trump');
  const expected = ladders.orders.A.order.map((key) => ladders.cards[key].src);
  assert.deepEqual(trump.images.map((img) => img.src), expected);
  assert.equal(puzzles.matchGuess(trump, 'Donald Trump'), true);
  assert.equal(puzzles.matchGuess(trump, 'Trump'), true);
});

test('trump item image files exist on disk', () => {
  for (const card of Object.values(ladders.cards)) {
    const file = path.join(__dirname, card.src);
    assert.ok(fs.existsSync(file), file);
  }
});
