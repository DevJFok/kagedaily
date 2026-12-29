const test = require('node:test');
const assert = require('node:assert');
const S = require('./season.js');

test('Christmas runs 1 December to 1 January, both days included', () => {
  assert.equal(S.seasonFor('2026-11-30'), 'base');
  assert.equal(S.seasonFor('2026-12-01'), 'xmas');
  assert.equal(S.seasonFor('2026-12-31'), 'xmas');
  assert.equal(S.seasonFor('2027-01-01'), 'xmas');
  assert.equal(S.seasonFor('2027-01-02'), 'base');
});

test('the live site has no preview switch', () => {
  assert.equal(S.canPreview('kagedaily.com'), false);
  assert.equal(S.canPreview('www.kagedaily.com'), false);
  assert.equal(S.canPreview('kagedaily.web.app'), false);
  assert.equal(S.canPreview('staging.kagedaily.com'), true);
});
