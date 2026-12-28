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

test('two different topics a day, taken in turn, unless the admin picks', () => {
  const ids = (d, p) => topicsForDate(topics, d, p).map((t) => t.id);
  assert.equal(new Set(ids('2026-12-24').concat(ids('2026-12-25'))).size, 4);
  const picks = [topics[5].id, topics[1].id];
  assert.deepEqual(ids('2026-12-24', picks), picks);
  assert.deepEqual(ids('2026-12-24', [picks[0], picks[0]]), ids('2026-12-24'));
  assert.equal(topicsForDate(topics.slice(0, 1), '2026-12-24'), null);
});

test('no value is sent before the first placement, and later topics stay hidden', () => {
  const v = view(day, freshRun());
  assert.deepEqual(v.stack, [{ name: day.topics[0].items[0].name, display: null, given: true, icon: v.stack[0].icon }]);
  assert.deepEqual(v.next, { name: day.topics[0].items[1].name, icon: v.next.icon });
  assert.deepEqual(v.rounds.map((r) => r.title), [null, null]);
  const text = JSON.stringify(v);
  assert.ok(!text.includes(day.topics[1].title));
  const after = judge(day, freshRun(), 0, 1, rightIndex(freshRun())).run;
  assert.ok(view(day, after).stack.every((b) => b.display));
});

test('two perfect topics score 420', () => {
  let run = freshRun();
  for (let k = 0; k < 2; k++) {
    for (let step = 1; step <= 20; step++) {
      const r = judge(day, run, k, step, rightIndex(run, k));
      assert.equal(r.correct, true);
      run = r.run;
    }
  }
  assert.ok(dayOver(run));
  assert.equal(totalScore(run), 420);
});

// A wrong slot for the next block: any position other than the right one.
const wrongIndex = (run, k = 0) => (rightIndex(run, k) === 0 ? 1 : 0);

test('a miss on the first placement is forgiven once per topic and earns nothing', () => {
  const first = judge(day, freshRun(), 0, 1, wrongIndex(freshRun()));
  assert.equal(first.correct, false);
  assert.deepEqual(first.slip, { name: day.topics[0].items[1].name, display: day.topics[0].items[1].display, correct_index: rightIndex(freshRun()), icon: first.slip.icon });
  assert.deepEqual(first.run.rounds[0], { placed: 1, over: false, won: false, forgiven: true });
  assert.equal(totalScore(first.run), 0);
  assert.equal(view(day, first.run, 0).stack.length, 2);
  const second = judge(day, first.run, 0, 2, rightIndex(first.run));
  assert.equal(totalScore(second.run), 2);
  let run = first.run;
  for (let step = 2; step <= 20; step++) run = judge(day, run, 0, step, rightIndex(run)).run;
  assert.equal(totalScore(run), 209);
  assert.equal(judge(day, run, 1, 1, wrongIndex(run, 1)).run.rounds[1].forgiven, true);
});

test('a later mistake ends only that topic and says where the block belonged', () => {
  const one = judge(day, freshRun(), 0, 1, rightIndex(freshRun())).run;
  const r = judge(day, one, 0, 2, wrongIndex(one));
  assert.equal(r.correct, false);
  assert.equal(r.slip, null);
  assert.equal(dayOver(r.run), false);
  const v = view(day, r.run, 0);
  assert.equal(v.missed.display, day.topics[0].items[2].display);
  assert.equal(v.missed.correct_index, rightIndex(one));
  assert.equal(v.rounds[0].source_url, day.topics[0].source_url);
  assert.equal(v.rounds[1].source_url, null);
  assert.equal(view(day, r.run).round, 1);
  assert.equal(judge(day, r.run, 0, 2, 0).status, 409);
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
    const levels = svc.topicsForDate(topics, date).map(svc.levelOf);
    assert.equal(levels[0], 1);
    assert.ok(levels[1] > 1);
  }
  const picked = svc.topicsForDate(topics, '2027-01-01', ['planet-moons', 'country-area']);
  assert.deepEqual(picked.map((t) => t.id), ['country-area', 'planet-moons']);
  for (let n = 0; n < 200; n++) {
    const items = topics[n % topics.length].items;
    const ranked = items.map((i) => i.value).sort((a, b) => b - a);
    const order = svc.rampOrder(items).map((i) => ranked.indexOf(i.value));
    assert.equal(new Set(order).size, 21);
    assert.ok(Math.abs(order[0] - order[1]) >= 18);
    assert.ok(Math.min(Math.abs(order[2] - order[0]), Math.abs(order[2] - order[1])) >= 8);
  }
});

test('the fun fact is sent only once a topic is finished, and every topic has one', () => {
  const facts = require('../lib/orderupFacts');
  for (const t of require('../data/orderup-topics.json').topics) assert.ok(facts[t.id], t.id);
  assert.equal(view(day, freshRun()).fact, null);
  const one = judge(day, freshRun(), 0, 1, rightIndex(freshRun())).run;
  const over = judge(day, one, 0, 2, wrongIndex(one)).run;
  assert.equal(view(day, over, 0).fact, facts[day.topics[0].topic_id]);
});
