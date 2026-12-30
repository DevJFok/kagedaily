const test = require('node:test');
const assert = require('node:assert');
const { RANKS, hintFor, unitsOf } = require('../lib/orderupHints');
const { buildDay, freshRun, view, judge } = require('../lib/orderupService');
const { seeded } = require('../lib/orderupRandom');
const topics = require('../data/orderup-topics.json').topics;

test('the true value is inside the range for every item in every topic', () => {
  const random = seeded(1);
  for (const topic of topics) {
    const ranked = topic.items.slice().sort((a, b) => b.value - a.value);
    const values = new Set(ranked.map((i) => i.value));
    ranked.forEach((item) => [2, 5, 9, 14].forEach((ranks) => {
      for (let n = 0; n < 40; n++) {
        const { low, high, text } = hintFor(topic.items, item, ranks, random);
        const where = `${topic.id} ${item.name} ${ranks}: ${text}`;
        assert.ok(low === null || (low < item.value && !values.has(low)), where);
        assert.ok(high === null || (high > item.value && !values.has(high)), where);
        const inside = ranked.filter((i) => (low === null || i.value > low) && (high === null || i.value < high));
        assert.strictEqual(inside.length, ranks + 1, where);
        assert.ok(low === null ? text.startsWith('Under ') : high === null ? text.startsWith('Over ') : text.startsWith('Somewhere in '), where);
      }
    }));
  }
});

test('the written limits read back as the limits, in the topic units', () => {
  const sizes = { trillion: 1e12, billion: 1e9, million: 1e6 };
  const random = seeded(2);
  for (const topic of topics) {
    for (const item of topic.items) {
      const { low, high, text } = hintFor(topic.items, item, 5, random);
      const { scale } = unitsOf(item);
      const found = [...text.matchAll(/([\d,]*\d(?:\.\d+)?)( trillion| billion| million)?/g)].slice(0, low === null || high === null ? 1 : 2);
      const last = found[found.length - 1][2];
      const read = found.map((m) => Number(m[1].replace(/,/g, '')) * (sizes[(m[2] || (Number(m[1].replace(/,/g, '')) < 1000 && last) || '').trim()] || 1) / scale);
      [low, high].filter((x) => x !== null).forEach((x, i) => assert.ok(Math.abs(read[i] - x) <= Math.abs(x) * 1e-9, `${topic.id}: ${text} vs ${x}`));
    }
  }
});

test('a new day fixes the hints, sends only the next one, and shows the free value', () => {
  const day = buildDay([topics[0]], '2027-03-01', seeded(3));
  const items = day.topics[0].items;
  assert.ok(!items[0].hint);
  assert.strictEqual(items.filter((i) => i.hint).length, RANKS.filter((r) => r !== null).length * 5);
  let run = freshRun();
  const first = view(day, run);
  assert.strictEqual(first.next.hint, items[1].hint);
  assert.strictEqual(first.stack[0].display, items[0].display);
  const sent = JSON.stringify(first);
  items.slice(1).forEach((i) => assert.ok(!sent.includes(`"${i.display}"`)));
  items.slice(2).forEach((i) => i.hint && i.hint !== items[1].hint && assert.ok(!sent.includes(i.hint)));
  run = judge(day, run, 0, 1, 0).run;
  assert.strictEqual(view(day, run).next.hint, items[2].hint);
});

test('a day opened before hints stays as it was', () => {
  const day = buildDay([topics[0]], '2027-03-01', seeded(3));
  day.topics[0].items.forEach((i) => delete i.hint);
  const first = view(day, freshRun());
  assert.ok(!first.next.hint);
  assert.strictEqual(first.stack[0].display, null);
});
