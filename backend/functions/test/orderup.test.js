const test = require('node:test');
const assert = require('node:assert/strict');
const {
  orderUpEnabled, scoreFor, pointsFor, readyTopics, validTopic, topicsForDate, buildDay, freshRun, stackOf, view, judge, checkTopic, dayOver, totalScore,
} = require('../lib/orderupService');
const { gamesFor } = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const seed = require('../lib/orderupPool').seedTopics();

const topics = seed.map((t, i) => ({ ...t, seq: i + 1 }));
const day = buildDay(topicsForDate(topics, '2026-12-24'), '2026-12-24', () => 0.37);
// A day opened before the lives rules: two topics, no rules field.
const oldDay = buildDay(readyTopics(topics).slice(0, 2), '2026-12-20', () => 0.37);
delete oldDay.rules;
const oldRun = () => freshRun(2, false);
const rightIndex = (run, k = 0, d = day) => stackOf(d.topics[k], run.rounds[k].placed).filter((i) => i.value > d.topics[k].items[run.rounds[k].placed + 1].value).length;
// A wrong slot for the next block: any position other than the right one.
const wrongIndex = (run, k = 0, d = day) => (rightIndex(run, k, d) === 0 ? 1 : 0);
// Plays the lives game from a list of right (true) and wrong (false) placements.
const play = (moves) => moves.reduce((state, ok, n) => {
  const out = judge(day, state.run, 0, n + 1, ok ? rightIndex(state.run) : wrongIndex(state.run));
  assert.equal(out.status, 200);
  return out;
}, { run: freshRun() });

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

test('one topic a day, taken in turn, unless the admin picks', () => {
  const ids = (d, p) => topicsForDate(topics, d, p).map((t) => t.id);
  assert.equal(ids('2026-12-24').length, 1);
  assert.notEqual(ids('2026-12-24')[0], ids('2026-12-25')[0]);
  assert.deepEqual(ids('2026-12-24', [topics[5].id]), [topics[5].id]);
  assert.deepEqual(ids('2026-12-24', [topics[5].id, topics[1].id]), [topics[5].id]); // a pick saved with two
  assert.equal(topicsForDate([], '2026-12-24'), null);
  assert.equal(day.rules, 'lives');
});

test('no hint, and no value on any block before the first placement', () => {
  const v = view(day, freshRun());
  const [given, next] = day.topics[0].items;
  assert.deepEqual(v.stack, [{ name: given.name, display: null, given: true, icon: v.stack[0].icon }]);
  assert.deepEqual(v.next, { name: next.name, icon: v.next.icon });
  assert.ok(day.topics[0].items.every((i) => !('hint' in i)));
  // A day saved while hints were on still shows none.
  const old = { ...day, topics: day.topics.map((t) => ({ ...t, items: t.items.map((i) => ({ ...i, hint: 'Somewhere' })) })) };
  assert.doesNotMatch(JSON.stringify(view(old, freshRun())), /Somewhere/);
  assert.equal(view(old, freshRun()).stack[0].display, null);
  assert.deepEqual([v.lives, v.max_lives, v.round_no, v.points_each, v.day_score], [5, 5, 1, 2, 0]);
  assert.equal(v.rounds[0].title, null);
  const after = judge(day, freshRun(), 0, 1, rightIndex(freshRun())).run;
  assert.ok(view(day, after).stack.every((b) => b.display));
});

test('a perfect stack scores 100: 2, 4, 6 then 8 points by round of five', () => {
  assert.deepEqual([1, 5, 6, 10, 11, 15, 16, 20].map(pointsFor), [2, 2, 4, 4, 6, 6, 8, 8]);
  const out = play(Array(20).fill(true));
  assert.ok(dayOver(out.run));
  assert.equal(totalScore(out.run), 100);
  const v = view(day, out.run);
  assert.deepEqual([v.lives, v.correct_count, v.won, v.missed], [5, 20, true, null]);
});

test('a miss costs a life, the block goes to its place and play goes on', () => {
  const out = play([false]);
  assert.equal(out.correct, false);
  assert.deepEqual(out.slip, { name: day.topics[0].items[1].name, display: day.topics[0].items[1].display, correct_index: rightIndex(freshRun()), icon: out.slip.icon });
  assert.equal(out.run.rounds[0].lives, 4);
  assert.equal(out.run.rounds[0].over, false);
  assert.equal(totalScore(out.run), 0);
  assert.equal(view(day, out.run).stack.length, 2);
  assert.equal(totalScore(play([false, true]).run), 2);
  // A missed block still counts toward the round.
  assert.equal(totalScore(play([false, false, true, true, true, true]).run), 2 * 3 + 4);
});

test('the game ends at no lives, and nothing more can be placed', () => {
  const out = play([true, false, false, false, false, false]);
  assert.equal(out.run.rounds[0].over, true);
  assert.equal(out.run.rounds[0].won, false);
  assert.ok(dayOver(out.run));
  assert.equal(totalScore(out.run), 2);
  assert.equal(judge(day, out.run, 0, 7, 0).correct, null);
  const v = view(day, out.run);
  assert.equal(v.next, null);
  assert.equal(v.rounds[0].title, day.topics[0].title);
});

test('3 right in a row earns a life back, never above 5', () => {
  const two = play([false, true, true]);
  assert.equal(two.life, false);
  const three = play([false, true, true, true]);
  assert.equal(three.life, true);
  assert.equal(three.run.rounds[0].lives, 5);
  assert.equal(three.run.rounds[0].streak, 0); // starts again after a gain
  assert.equal(play([false, false, true, true, true, true, true]).run.rounds[0].lives, 4);
  assert.equal(play([false, false, true, true, true, true, true, true]).run.rounds[0].lives, 5);
  assert.equal(play([false, true, true, false, true, true]).run.rounds[0].lives, 3); // a miss restarts it
  const full = play([true, true, true]);
  assert.equal(full.life, false);
  assert.equal(full.run.rounds[0].lives, 5);
  assert.equal(full.run.rounds[0].streak, 0);
});

test('a day opened before the lives rules keeps its two topics and old scoring', () => {
  const first = judge(oldDay, oldRun(), 0, 1, wrongIndex(oldRun(), 0, oldDay));
  assert.deepEqual(first.run.rounds[0], { placed: 1, over: false, won: false, forgiven: true });
  let run = first.run;
  for (let step = 2; step <= 20; step++) run = judge(oldDay, run, 0, step, rightIndex(run, 0, oldDay)).run;
  assert.equal(totalScore(run), 48);
  const miss = judge(oldDay, judge(oldDay, run, 1, 1, rightIndex(run, 1, oldDay)).run, 1, 2, 9);
  assert.ok(miss.status === 200 || miss.status === 400);
  const v = view(oldDay, run, 0);
  assert.equal(v.topics, 2);
  assert.equal(v.lives, undefined);
  for (let step = 1; step <= 20; step++) run = judge(oldDay, run, 1, step, rightIndex(run, 1, oldDay)).run;
  assert.equal(totalScore(run), 98);
  assert.equal(scoreFor(20), 50);
});

test('stale or out of range placements are refused', () => {
  assert.equal(judge(day, freshRun(), 0, 2, 0).status, 409);
  assert.equal(judge(day, freshRun(), 1, 1, 0).status, 409);
  assert.equal(judge(day, freshRun(), 0, 1, 2).status, 400);
  assert.equal(judge(day, freshRun(), 0, 1, 0.5).status, 400);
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

test('days alternate easy and harder, and each topic opens with far-apart blocks', () => {
  const svc = require('../lib/orderupService');
  const topics = seed.map((t, i) => ({ ...t, seq: i + 1 }));
  for (let d = 1; d <= 28; d++) {
    const date = '2027-01-' + String(d).padStart(2, '0');
    const levels = svc.topicsForDate(topics, date).map(svc.levelOf);
    assert.equal(levels.length, 1);
  }
  const week = [0, 1, 2, 3].map((n) => svc.levelOf(svc.topicsForDate(topics, '2027-01-0' + (4 + n))[0]));
  assert.equal(week.filter((l) => l === 1).length, 2);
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
  for (const t of require('../lib/orderupPool').seedTopics()) assert.ok(facts[t.id], t.id);
  assert.equal(view(day, freshRun()).fact, null);
  const over = play(Array(5).fill(false)).run;
  assert.equal(view(day, over, 0).fact, facts[day.topics[0].topic_id]);
});
