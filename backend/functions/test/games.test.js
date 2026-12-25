const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { REGISTRY } = require('../lib/games');
const { text } = require('../../../scripts/build-games');

test('the pages\u2019 game list matches the registry', () => {
  assert.equal(fs.readFileSync(path.join(__dirname, '../../../assets/games.js'), 'utf8'), text());
});

test('game ids are unique and live games can be shown', () => {
  assert.equal(new Set(REGISTRY.map((g) => g.id)).size, REGISTRY.length);
  REGISTRY.filter((g) => g.status === 'live').forEach((g) => {
    ['logo', 'colour', 'blurb', 'tagline', 'played_key', 'scores_key'].forEach((k) => assert.ok(g[k], g.id + ' ' + k));
  });
});
