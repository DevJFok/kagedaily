const test = require('node:test');
const assert = require('node:assert/strict');
const clash = require('../lib/themeClash');
const staircase = require('../shared/staircase-daily');
const wordChain = require('../shared/word-chain-daily');

const date = '2027-02-01';
const auto = staircase.autoCategory(date);
const other = wordChain.themeForDate(date);

test('a scheduled theme Word Chain is using is skipped for that day only', () => {
  assert.equal(clash.staircaseScheduled(date, other, ''), '');
  assert.deepEqual(clash.staircaseSchedule({ [date]: other, '2027-02-02': other }, {}),
    wordChain.themeForDate('2027-02-02') === other ? {} : { '2027-02-02': other });
  assert.equal(staircase.autoCategory(date), auto);
});

test('other entries and days already played are left alone', () => {
  assert.equal(clash.staircaseScheduled(date, 'Ocean', 'fish'), 'ocean');
  assert.equal(clash.staircaseScheduled('2026-12-30', 'city', 'city'), 'city');
});

test('another theme is picked when Word Chain takes the automatic one', () => {
  const picked = clash.staircaseSchedule({}, { [date]: auto })[date];
  assert.ok(picked && picked !== auto && staircase.THEMES.includes(picked));
});
