const test = require('node:test');
const assert = require('node:assert/strict');
const {
  orderUpEnabled, scoreFor, validTopic, topicForDate, buildDay, freshRun, stackOf, view, judge,
} = require('../lib/orderupService');
const { gamesFor } = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const seed = require('../data/orderup-topics.json').topics;

const topics = seed.map((t, i) => ({ ...t, seq: i + 1 }));
const day = buildDay(topics[0], '2026-12-24', () => 0.37);
const rightIndex = (run) => stackOf(day, run.placed).filter((i) => i.value > day.items[run.placed + 1].value).length;

test('twenty seed topics, each 21 items with no tied values', () => {
  assert.equal(topics.length, 20);
  topics.forEach((t) => assert.ok(validTopic(t), t.id));
  assert.equal(new Set(topics.map((t) => t.id)).size, 20);
});

test('OrderUp is on for staging only', () => {
  assert.equal(orderUpEnabled({ GCLOUD_PROJECT: 'kagedaily' }), false);
  assert.equal(orderUpEnabled({ GCLOUD_PROJECT: 'swift-implement-516522-s8' }), true);
  assert.ok(!gamesFor({ GCLOUD_PROJECT: 'kagedaily' }).includes('orderup'));
});

test('topics rotate by day', () => {
  assert.notEqual(topicForDate(topics, '2026-12-24').id, topicForDate(topics, '2026-12-25').id);
  assert.equal(topicForDate(topics, '2026-12-24').id, topicForDate(topics, '2027-01-13').id);
});

test('no value is sent before the first placement, and never for the waiting block', () => {
  const v = view(day, freshRun());
  assert.deepEqual(v.stack, [{ name: day.items[0].name, display: null, given: true }]);
  assert.deepEqual(v.next, { name: day.items[1].name });
  const after = judge(day, freshRun(), 1, rightIndex(freshRun())).run;
  const w = view(day, after);
  assert.ok(w.stack.every((b) => b.display));
  assert.deepEqual(Object.keys(w.next), ['name']);
});

test('a perfect game places 20 and scores 210', () => {
  let run = freshRun();
  for (let step = 1; step <= 20; step++) {
    const r = judge(day, run, step, rightIndex(run));
    assert.equal(r.correct, true);
    run = r.run;
  }
  assert.deepEqual([run.placed, run.over, run.won, view(day, run).score], [20, true, true, 210]);
  const values = view(day, run).stack.map((b) => day.items.find((i) => i.name === b.name).value);
  assert.deepEqual(values, values.slice().sort((a, b) => b - a));
});

test('one wrong placement ends the run and reveals that block', () => {
  const wrong = rightIndex(freshRun()) === 0 ? 1 : 0;
  const r = judge(day, freshRun(), 1, wrong);
  assert.equal(r.correct, false);
  assert.equal(r.run.over, true);
  const v = view(day, r.run);
  assert.equal(v.missed.display, day.items[1].display);
  assert.equal(v.next, null);
  assert.equal(judge(day, r.run, 1, rightIndex(freshRun())).run.placed, 0);
});

test('stale or out of range placements are refused', () => {
  assert.equal(judge(day, freshRun(), 2, 0).status, 409);
  assert.equal(judge(day, freshRun(), 1, 2).status, 400);
  assert.equal(judge(day, freshRun(), 1, 0.5).status, 400);
  assert.equal(scoreFor(3), 6);
});

test('a browser cannot post an OrderUp score', async () => {
  const before = process.env.GCLOUD_PROJECT;
  process.env.GCLOUD_PROJECT = 'swift-implement-516522-s8';
  try {
    const r = await submitScore({ commitIfNew: async () => 'added' }, { game_id: 'orderup' }, new Date());
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'unknown game');
  } finally {
    if (before === undefined) delete process.env.GCLOUD_PROJECT; else process.env.GCLOUD_PROJECT = before;
  }
});
