const test = require('node:test');
const assert = require('node:assert');
const facts = require('./facts.json');
const puzzles = require('./puzzles.json');

test('every pair has one fun fact, about one of its two pictures', () => {
  puzzles.packs.forEach((pack) => pack.pairs.forEach((pair) => {
    const [img, text] = facts[pair.id] || [];
    assert.ok(text, pair.id);
    assert.ok([pair.a.src, pair.b.src].some((src) => src.endsWith(`/${img}.jpg`)), pair.id);
  }));
});
