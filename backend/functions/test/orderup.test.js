const test = require('node:test');
const assert = require('node:assert/strict');
const {
  orderUpEnabled, scoreFor, validTopic, topicsForDate, buildDay, freshRun, stackOf, view, judge, checkTopic, dayOver, totalScore,
} = require('../lib/orderupService');
const { gamesFor } = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const seed = require('../data/orderup-topics.json').topics;

const topics = seed.map((t, i) => ({ ...t, seq: i + 1 }));
const day = buildDay(topicsForDate(topics, '2026-12-24'), '2026-12-24', () => 0.37);
const rightIndex = (run, k = 0) => stackOf(day.topics[k], run.rounds[k].placed).filter((i) => i.value > day.topics[k].items[run.rounds[k].placed + 1].value).length;

test('seed topics each have 21 items with no tied values', () => {
  assert.ok(topics.length >= 20);
  topics.forEach((t) => assert.ok(validTopic(t), t.id));
  assert.equal(new Set(topics.map((t) => t.id)).size, topics.length);
});

test('OrderUp runs in the staging and live projects only', () => {
  assert.equal(orderUpEnabled({ GCLOUD_PROJECT: 'kagedaily' }), true);
  assert.equal(orderUpEnabled({ GCLOUD_PROJECT: 'someone-else' }), false);
  assert.equal(orderUpEnabled({ GCLOUD_PROJECT: 'swift-implement-516522-s8' }), true);
  assert.ok(gamesFor({ GCLOUD_PROJECT: 'kagedaily' }).includes('orderup'));
});

test('three different topics a day, taken in turn, unless the admin picks', () => {
  const ids = (d, p) => topicsForDate(topics, d, p).map((t) => t.id);
  assert.equal(new Set(ids('2026-12-24').concat(ids('2026-12-25'))).size, 6);
  const picks = [topics[5].id, topics[1].id, topics[9].id];
  assert.deepEqual(ids('2026-12-24', picks), picks);
  assert.deepEqual(ids('2026-12-24', [picks[0], picks[0], picks[1]]), ids('2026-12-24'));
  assert.equal(topicsForDate(topics.slice(0, 2), '2026-12-24'), null);
});

test('no value is sent before the first placement, and later topics stay hidden', () => {
  const v = view(day, freshRun());
  assert.deepEqual(v.stack, [{ name: day.topics[0].items[0].name, display: null, given: true }]);
  assert.deepEqual(v.next, { name: day.topics[0].items[1].name });
  assert.deepEqual(v.rounds.map((r) => r.title), [null, null, null]);
  const text = JSON.stringify(v);
  assert.ok(!text.includes(day.topics[1].title) && !text.includes(day.topics[2].title));
  const after = judge(day, freshRun(), 0, 1, rightIndex(freshRun())).run;
  assert.ok(view(day, after).stack.every((b) => b.display));
});

test('three perfect topics score 630', () => {
  let run = freshRun();
  for (let k = 0; k < 3; k++) {
    for (let step = 1; step <= 20; step++) {
      const r = judge(day, run, k, step, rightIndex(run, k));
      assert.equal(r.correct, true);
      run = r.run;
    }
  }
  assert.ok(dayOver(run));
  assert.equal(totalScore(run), 630);
});

test('a mistake ends only that topic', () => {
  const wrong = rightIndex(freshRun()) === 0 ? 1 : 0;
  const r = judge(day, freshRun(), 0, 1, wrong);
  assert.equal(r.correct, false);
  assert.equal(dayOver(r.run), false);
  const v = view(day, r.run, 0);
  assert.equal(v.missed.display, day.topics[0].items[1].display);
  assert.equal(view(day, r.run).round, 1);
  assert.equal(judge(day, r.run, 0, 1, 0).status, 409);
  assert.equal(judge(day, r.run, 1, 1, rightIndex(r.run, 1)).correct, true);
});

test('stale or out of range placements are refused', () => {
  assert.equal(judge(day, freshRun(), 0, 2, 0).status, 409);
  assert.equal(judge(day, freshRun(), 1, 1, 0).status, 409);
  assert.equal(judge(day, freshRun(), 0, 1, 2).status, 400);
  assert.equal(judge(day, freshRun(), 0, 1, 0.5).status, 400);
  assert.equal(scoreFor(3), 6);
});

test('an admin topic needs 21 distinct numbered items', () => {
  const ok = checkTopic({ ...topics[0], id: '', title: 'My New Topic' });
  assert.equal(ok.ok, true);
  assert.equal(ok.topic.id, 'my-new-topic');
  assert.equal(checkTopic({ ...topics[0], items: topics[0].items.slice(1) }).ok, false);
  assert.equal(checkTopic({ ...topics[0], items: topics[0].items.map((i, n) => (n ? i : { ...i, value: '' })) }).ok, false);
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

test('a day runs easy to hard and each topic opens with far-apart blocks', () => {
  const svc = require('../lib/orderupService');
  const topics = seed.map((t, i) => ({ ...t, seq: i + 1 }));
  for (let d = 1; d <= 28; d++) {
    const date = '2027-01-' + String(d).padStart(2, '0');
    assert.deepEqual(svc.topicsForDate(topics, date).map(svc.levelOf), [1, 2, 3]);
  }
  const picked = svc.topicsForDate(topics, '2027-01-01', ['planet-moons', 'country-area', 'video-games']);
  assert.deepEqual(picked.map((t) => t.id), ['country-area', 'video-games', 'planet-moons']);
  for (let n = 0; n < 200; n++) {
    const items = topics[n % topics.length].items;
    const ranked = items.map((i) => i.value).sort((a, b) => b - a);
    const order = svc.rampOrder(items).map((i) => ranked.indexOf(i.value));
    assert.equal(new Set(order).size, 21);
    assert.ok(Math.abs(order[0] - order[1]) >= 18);
    assert.ok(Math.min(Math.abs(order[2] - order[0]), Math.abs(order[2] - order[1])) >= 8);
  }
});
